// Queries of Studio. What Query, its data sources and ranges do is tested in tests/docs.test.ts.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compile } from '../src/engine/engine.ts';
import { practiceData } from '../src/engine/practice/rows.ts';
import { setProperty } from '../src/studio/design.ts';
import { engineFiles, problemsOf, type Source } from '../src/studio/engine-files.ts';
import { ObjectFile } from '../src/studio/object-file.ts';
import { runFiles } from './helpers.ts';
import { add } from './studio-helpers.ts';

const sources = (...files: ObjectFile[]): Source[] => files.map((file) => ({ id: `id of ${file.name}`, name: file.name, file }));
const job = (body: string): ObjectFile => ObjectFile.create('AxClass', 'Demo', { code: `class Demo\n{\n    public static void main(Args _args)\n    {\n${body}\n    }\n}\n` });
function problems(all: Source[]): string[] {
  const { files, problems: own } = engineFiles(all);
  return [...own, ...problemsOf(compile(files).diagnostics, files, all)].map(({ id, path, line, message }) => `${id.slice(6)} ${path ?? `line ${line}`}: ${message}`);
}
const run = (all: Source[]): { log: string[]; failure: unknown } => {
  const { log, failure } = runFiles(engineFiles(all).files, 'id of Demo', {}, [], { data: practiceData() });
  return { log, failure };
};

function customers(value: string): { file: ObjectFile; source: string; range: string } {
  const file = ObjectFile.create('AxQuery', 'CustGroupQuery');
  const source = add(file, '', 'DataSources', 'Data Source', { Name: 'Customers', Table: 'CustTable' });
  const range = add(file, source, 'Ranges', 'Range', { Field: 'AccountNum', Value: value });
  return { file, source, range };
}
const COUNT = `        QueryRun queryRun = new QueryRun(queryStr(CustGroupQuery));
        while (queryRun.next())
        {
            CustTable custTable = queryRun.get(tableNum(CustTable));
            info(custTable.AccountNum);
        }
        Query query = new Query(queryStr(CustGroupQuery));
        info(strFmt('%1 %2', query.dataSourceCount(), query.dataSourceNo(1).name()));
        info(queryStr(CustGroupQuery));`;
const SELECT = (where: string): string => `        CustTable custTable;\n        while select custTable ${where} { info(custTable.AccountNum); }`;

test('a query runs with its range, as a select with the same condition', () => {
  const [first, second] = run(sources(job(SELECT('')))).log;
  const all = sources(job(COUNT), customers(`${first},${second}`).file);
  assert.deepEqual(problems(all), []);
  const expected = run(sources(job(SELECT(`where custTable.AccountNum == '${first}' || custTable.AccountNum == '${second}'`))));
  assert.equal(expected.log.length, 2);
  assert.deepEqual(run(all), { log: [...expected.log, '1 Customers', 'CustGroupQuery'], failure: undefined });
});

test('a joined data source follows a relation of the tables', () => {
  const { file, source } = customers('');
  const orders = add(file, source, 'DataSources', 'Data Source', { Name: 'Orders', Table: 'SalesTable', JoinMode: 'ExistsJoin' });
  const missing = problems(sources(file));
  assert.match(missing.join('\n'), new RegExp(`^CustGroupQuery ${orders}: Choose the relation between CustTable and SalesTable`));
  const relation = add(file, orders, 'Relations', 'Relation', {});
  setProperty(file, relation, 'JoinRelationName', 'CustAccount');
  assert.equal(file.value(relation, 'Name'), 'CustAccount');
  assert.deepEqual(problems(sources(file)), []);
  const loop = '        QueryRun queryRun = new QueryRun(queryStr(CustGroupQuery));\n        while (queryRun.next())\n        {\n            CustTable custTable = queryRun.get(tableNum(CustTable));\n            info(custTable.AccountNum);\n        }';
  const expected = run(sources(job('        CustTable custTable;\n        SalesTable salesTable;\n        while select custTable exists join salesTable where salesTable.CustAccount == custTable.AccountNum { info(custTable.AccountNum); }')));
  assert.ok(expected.log.length > 0);
  assert.deepEqual(run(sources(job(loop), file)), expected);
});

test('what is wrong with a query stands at its node, and the code that uses it does not start', () => {
  const { file, source, range } = customers('x');
  file.set(range, 'Field', 'Colour');
  assert.match(problems(sources(file)).join('\n'), new RegExp(`^CustGroupQuery ${range}: .*Colour`));
  file.set(range, 'Field', '');
  assert.match(problems(sources(file)).join('\n'), new RegExp(`^CustGroupQuery ${range}: Choose the Field`));
  file.removeAt(range);
  file.set(source, 'Table', '');
  const all = problems(sources(job(COUNT), file)).join('\n');
  assert.match(all, /Choose the Table of the data source Customers/);
  assert.match(all, /Demo line \d+: .*queryStr/);
});
