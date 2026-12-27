// A program of Studio: the objects are the XML of F&O, and the engine is the one of the playground.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compile, viewTable } from '../src/engine/engine.ts';
import { practiceData } from '../src/engine/practice/rows.ts';
import { DataTypes, engineFiles, problemsOf, type Problem, type Source } from '../src/studio/engine-files.ts';
import { ObjectFile } from '../src/studio/object-file.ts';
import { runFiles, type Run } from './helpers.ts';
import { add, CLASS_CODE, loanObjects, TABLE_CODE } from './studio-helpers.ts';

const sources = (...files: ObjectFile[]): Source[] => files.map((file) => ({ id: `id of ${file.name}`, name: file.name, file }));

function runIt(all: Source[], name: string): Run {
  const { files } = engineFiles(all);
  return runFiles(files, `id of ${name}`);
}

/** What Build says about the objects: "object path: message". */
function problems(all: Source[]): string[] {
  const { files, problems: own } = engineFiles(all);
  return [...own, ...problemsOf(compile(files).diagnostics, files, all)].map(({ id, path, line, message }: Problem) => `${id.slice(6)} ${path ?? `line ${line}`}: ${message}`);
}

test('the program with a data type, an enum, a table and a class runs', () => {
  const { id, status, table, demo } = loanObjects();
  const all = sources(demo, id, status, table);
  assert.deepEqual(problems(all), []);
  const run = runIt(all, 'CustLoanDemo');
  assert.deepEqual(run.errors, []);
  assert.deepEqual(run.log, ['L-001: US-001, Open', 'L-002: US-002, Returned', 'L-001 exists: true']);

  // The Data panel shows the rows, with the label of the data type.
  const { files } = engineFiles(all);
  const view = viewTable(compile(files), 'CustLoanTable', { ...practiceData(), ...run.changes }, 10)!;
  assert.equal(view.total, 2);
  assert.equal(view.columns.find((c) => c.name === 'LoanId')!.label, 'Loan');
});

test('the code of the objects is what somebody has typed', () => {
  const { table, demo } = loanObjects();
  assert.equal(table.code, TABLE_CODE.replace('}\n\n}', '}\n}'));
  assert.equal(demo.code, CLASS_CODE.replace('}\n\n}', '}\n}'));
  assert.deepEqual(table.methodNames, ['find', 'exist']);
  assert.equal(table.setCode('public class CustLoanTable extends common\n{\n    void half()\n    {\n'), 'a { or a } is missing');
  assert.equal(table.setCode('info("no class");'), 'it has no class');
  assert.deepEqual(table.methodNames, ['find', 'exist']);
});

test('the length of a data type counts in the code and in a table', () => {
  const { id, table, status } = loanObjects();
  id.set('', 'StringSize', '3');
  const demo = ObjectFile.create('AxClass', 'Demo', {
    code: `class Demo\n{\n    public static void main(Args _args)\n    {\n        CustLoanId loanId = 'ABCDE';\n        CustLoanTable custLoanTable;\n        custLoanTable.LoanId = 'VWXYZ';\n        info(loanId);\n        info(custLoanTable.LoanId);\n    }\n}\n`,
  });
  assert.deepEqual(runIt(sources(demo, id, table, status), 'Demo').log, ['ABC', 'VWX']);
});

test('a data type takes its length and its label from the one that it extends', () => {
  const [base, middle, last] = ['BaseId', 'MiddleId', 'LastId'].map((name) => ObjectFile.create('AxEdt', name, { type: 'AxEdtString' }));
  base.set('', 'StringSize', '15');
  base.set('', 'Label', 'Base');
  middle.set('', 'Extends', 'BaseId');
  last.set('', 'Extends', 'middleid');
  last.set('', 'Label', 'Last');
  const types = new DataTypes(sources(last, middle, base));
  assert.deepEqual([types.of('LastId'), types.of('MIDDLEID'), types.of('CustAccount'), types.of('NoYesId'), types.of('Nothing')], [{ type: 'str 15', label: 'Last' }, { type: 'str 15', label: 'Base' }, { type: 'str 20', label: '' }, { type: 'enum NoYes', label: '' }, undefined]);
});

test('a wrong data type says what is wrong, and only what uses it has to wait', () => {
  const edt = (name: string, type: string, values: Record<string, string>): ObjectFile => {
    const file = ObjectFile.create('AxEdt', name, { type });
    for (const [tag, value] of Object.entries(values)) file.set('', tag, value);
    return file;
  };
  const all = sources(
    ObjectFile.create('AxClass', 'Fine', { code: 'class Fine\n{\n    public static void main(Args _args)\n    {\n        info("fine");\n    }\n}\n' }),
    ObjectFile.create('AxClass', 'User', { code: 'class User\n{\n    OneId id;\n}\n' }),
    edt('OneId', 'AxEdtString', { Extends: 'TwoId' }),
    edt('TwoId', 'AxEdtString', { Extends: 'OneId' }),
    edt('LostId', 'AxEdtString', { Extends: 'WHSLicensePlateId' }),
    edt('WrongId', 'AxEdtInt', { Extends: 'CustAccount' }),
    edt('NoEnum', 'AxEdtEnum', {}),
    edt('OtherEnum', 'AxEdtEnum', { EnumType: 'Colours' }),
  );
  assert.deepEqual(problems(all), [
    'TwoId : TwoId extends OneId, which has a mistake itself or leads back to TwoId.',
    'OneId : OneId extends TwoId, which has a mistake itself or leads back to OneId.',
    'LostId : The data type WHSLicensePlateId does not exist in this solution. If it belongs to Dynamics 365, it is not supported yet.',
    'WrongId : WrongId is an int, but CustAccount is a str. Both have to be the same.',
    'NoEnum : NoEnum needs an enum. Choose one as its Enum Type.',
    'OtherEnum : The enum Colours does not exist in this solution. If it belongs to Dynamics 365, it is not supported yet.',
    'User line 3: The type OneId does not exist in this project. If it belongs to Dynamics 365, it is not supported yet.',
  ]);
  assert.deepEqual(runIt(all, 'Fine').log, ['fine']);
});

test('a mistake in the design leads to its node', () => {
  const { id, status, table } = loanObjects();
  const field = add(table, '', 'Fields', 'String', { Name: 'Extra', ExtendedDataType: 'InventDimId' });
  const index = add(table, '', 'Indexes', 'Index', { Name: 'EmptyIdx' });
  const twice = add(status, '', 'EnumValues', 'Element', { Name: 'Again', Value: '1' });
  assert.deepEqual(problems(sources(id, status, table)), [
    `CustLoanStatus ${twice}: Two elements have the value 1.`,
    `CustLoanTable ${field}: The type InventDimId does not exist in this project. If it belongs to Dynamics 365, it is not supported yet.`,
    `CustLoanTable ${index}: The index EmptyIdx has no fields.`,
  ]);
});

test('what somebody has not chosen yet is an error at its node', () => {
  const { id, status, table } = loanObjects();
  const field = add(table, '', 'Fields', 'Enum', { Name: 'Kind' });
  const index = add(table, '', 'Indexes', 'Index', { Name: 'KindIdx' });
  const part = add(table, index, 'Fields', 'Field', {});
  assert.deepEqual(problems(sources(id, status, table)), [
    `CustLoanTable ${field}: The field Kind needs an enum. Choose one as its Enum Type.`,
    `CustLoanTable ${part}: Choose the Data Field that stands here in the index KindIdx.`,
  ]);
  table.set(field, 'EnumType', 'CustLoanStatus');
  table.set(part, 'DataField', 'Kind');
  assert.deepEqual(problems(sources(id, status, table)), []);
});

test('the data types of one solution are gone in the next one', () => {
  const { id, status, table, demo } = loanObjects();
  assert.deepEqual(problems(sources(id, status, table, demo)), []);
  assert.match(problems(sources(ObjectFile.create('AxClass', 'User', { code: 'class User\n{\n    CustLoanId id;\n}\n' }))).join(), /The type CustLoanId does not exist/);
});
