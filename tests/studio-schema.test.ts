// The schema explorer of Studio: its files, the search, the paths and the finished selects.
// Source of the tables: https://github.com/microsoft/CDM (CC BY 4.0), one fixed commit of March 2022.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { practiceData } from '../src/engine/practice/rows.ts';
import { knownTables, selectClass, writeSelect, type KnownTable } from '../src/studio/joins.ts';
import { engineFiles, type Source } from '../src/studio/engine-files.ts';
import type { ObjectFile } from '../src/studio/object-file.ts';
import { byName, SCHEMA, SchemaFiles, type FieldsFile, type TableDetails, type TablesFile } from '../src/studio/schema.ts';
import { askedField, HUB, searchFields, TableWorld } from '../src/studio/table-world.ts';
import { cdmTables, fetchCdm } from './cdm.ts';
import { runFiles } from './helpers.ts';
import { schemaFiles } from './schema-files.ts';
import { table } from './studio-helpers.ts';

const FOLDER = new URL(`../public/${SCHEMA}`, import.meta.url);
const json = <T>(name: string): T => JSON.parse(readFileSync(new URL(`${name}.json`, FOLDER), 'utf8')) as T;
const files = new SchemaFiles(async (name) => json(name));
const tables = await files.tables();
const world = new TableWorld(tables, knownTables([]));
const source = (file: ObjectFile): Source => ({ id: file.name, name: file.name, file });

const skip = fetchCdm() ?? false;
const cdm = skip ? [] : cdmTables();

test('the files in the repo are those that the script writes', { skip }, () => {
  const wanted = schemaFiles(cdm);
  assert.deepEqual((readdirSync(FOLDER, { recursive: true }) as string[]).filter((f) => f.endsWith('.json')).sort(), [...wanted.keys()].sort());
  for (const [name, text] of wanted) assert.ok(readFileSync(new URL(name, FOLDER), 'utf8') === text, name);
});

test('every table, field, label, data type and relation of the source comes out of the files again', { skip }, async () => {
  assert.equal(cdm.length, 6023);
  assert.equal(tables.all.length, 6023);
  const fields = new Map<string, Set<string>>();
  let [fieldCount, relationCount] = [0, 0];
  for (const t of cdm) {
    const found = (await files.details(t.name))!;
    assert.deepEqual(
      found.fields.map(([name, type, label = '', required]) => ({ name, type, label, isRequired: required === 1 })),
      t.fields, t.name);
    assert.deepEqual(found.relations.map(([name, to]) => ({ name, table: to })), t.relations, t.name);
    assert.equal(found.extends, t.extends);
    const own = tables.get(t.name)!;
    assert.deepEqual([own.name, own.label], [t.name, t.label]);
    assert.equal(own.place.join('').replaceAll(' ', '').toLowerCase(), t.folder.replaceAll('/', '').toLowerCase());
    assert.deepEqual(new Set(tables.targets(t.name)), new Set(t.relations.map((r) => r.table)));
    fieldCount += t.fields.length;
    relationCount += t.relations.length;
    for (const { name } of t.fields) (fields.get(name.toLowerCase()) ?? fields.set(name.toLowerCase(), new Set()).get(name.toLowerCase())!).add(t.name);
  }
  assert.deepEqual([fieldCount, relationCount], [66_304, 22_460]);
  const list = json<FieldsFile>('fields');
  assert.equal(list.names.length, fields.size);
  for (const [i, name] of list.names.entries()) {
    const wanted = fields.get(name.toLowerCase())!;
    assert.equal(list.counts[i], wanted.size, name);
    assert.deepEqual(new Set((await files.tablesWith(name))!.tables), wanted, name);
  }
});

test('the files say where they come from, and nobody has to load much at once', () => {
  const head = json<TablesFile>('tables');
  assert.match(head.source, /^https:\/\/github\.com\/microsoft\/CDM\/tree\/c61b84d402a0/);
  assert.equal(head.licence, 'https://creativecommons.org/licenses/by/4.0/');
  assert.match(head.changes, /^Made from the tables of the Common Data Model of Microsoft/);
  for (const name of readdirSync(new URL('tables/', FOLDER))) {
    const text = readFileSync(new URL(`tables/${name}`, FOLDER), 'utf8');
    assert.ok(text.length < 17_000 || (JSON.parse(text) as TableDetails[]).length === 1, `${name} has ${text.length} letters`);
  }
});

test('each file is loaded once, and again after an error', async () => {
  const asked: string[] = [];
  let isOnline = false;
  const own = new SchemaFiles(async (name) => {
    asked.push(name);
    if (!isOnline) throw new TypeError('Failed to fetch');
    return json(name);
  });
  await assert.rejects(own.details('CustTable'), /Failed to fetch/);
  isOnline = true;
  asked.length = 0;
  const [a, b] = await Promise.all([own.details('CustTable'), own.details('custtable')]);
  assert.equal(a, b);
  assert.deepEqual(asked.map((n) => n.replace(/\d+/, 'n')), ['tables', 'links', 'tables/n']);
  assert.equal(await own.details('NoSuchTable'), undefined);
});

test('the search for tables puts what somebody means first', () => {
  const first = (query: string, n = 1): string[] => world.search(query).slice(0, n).map((h) => h.table.name);
  assert.deepEqual(first('custtable'), ['CustTable']);
  assert.deepEqual(first('cust table'), ['CustTable']);
  assert.deepEqual(first(' SALESLINE '), ['SalesLine']);
  // By the label: the source calls SalesLine "Order lines".
  assert.ok(first('order lines', 3).includes('SalesLine'));
  // The start of a word counts more than the middle of one, and a table that many others point to more than others.
  assert.deepEqual(first('invent', 2), ['InventTable', 'InventDim']);
  assert.deepEqual(world.search('xyzxyz'), []);
  assert.deepEqual(world.search('  '), []);
});

test('the search for fields knows how many tables have them', async () => {
  const list = await files.fields();
  // 363 tables write it ItemId, 19 itemId and 7 ItemID. For X++ that is the same name.
  assert.deepEqual(searchFields(list, 'itemid')[0], { name: 'ItemId', count: 389 });
  assert.deepEqual(searchFields(list, 'item id')[0], { name: 'ItemId', count: 389 });
  assert.ok(searchFields(list, 'groupid').some((f) => f.name === 'ItemGroupId'));
  assert.equal((await files.tablesWith('ITEMID'))!.field, 'ItemId');
  assert.equal((await files.tablesWith('ItemId'))!.tables.length, 389);
  assert.equal(await files.tablesWith('constructor'), undefined);
  assert.equal(await files.tablesWith('_nothing').catch(() => undefined), undefined);
});

test('a question for a field is understood', () => {
  for (const q of ['which tables have ItemId?', 'Which tables have the field ItemId', 'tables with ItemId', 'what tables contain ItemId ?']) assert.equal(askedField(q), 'ItemId', q);
  for (const q of ['ItemId', 'table', 'sales table', 'tables']) assert.equal(askedField(q), undefined, q);
});

test('the neighbours of a table: well-known ones first, CompanyInfo at the end, and each one once', () => {
  const targets = world.targets('SalesLine');
  assert.equal(targets.at(-1), HUB);
  assert.equal(new Set(targets).size, targets.length);
  assert.deepEqual(new Set(targets), new Set([...tables.targets('SalesLine')]));
  assert.ok(targets.slice(0, 12).includes('InventTable'));
  assert.equal(world.pointing('CustGroup')[0], 'CustTable');
});

/** The length of the shortest chain, counted another way: all tables that n steps reach, from both ends, until they meet. */
function distance(a: string, b: string): number | undefined {
  const links = new Map<string, Set<string>>(tables.all.map((t) => [t.name, new Set()]));
  for (const t of tables.all) for (const to of tables.targets(t.name)) if (to !== t.name) links.get(t.name)!.add(to), links.get(to)!.add(t.name);
  if (a !== HUB && b !== HUB) for (const other of links.get(HUB)!) links.get(other)!.delete(HUB), links.get(HUB)!.delete(other);
  let [left, right] = [new Set([a]), new Set([b])];
  for (let n = 0; n < 40; n++) {
    if ([...left].some((x) => right.has(x))) return n;
    const grow = (set: Set<string>): Set<string> => new Set([...set, ...[...set].flatMap((x) => [...links.get(x)!])]);
    if (n % 2) right = grow(right);
    else left = grow(left);
  }
  return undefined;
}

test('the path from SalesLine to CustGroup is one step, and the one from SalesLine to VendGroup is not', () => {
  assert.deepEqual(world.paths('SalesLine', 'CustGroup').map((p) => p.map((s) => [s.from, s.to, s.isForward])), [[['SalesLine', 'CustGroup', true]]]);
  assert.deepEqual(world.paths('salesline', 'salesline'), []);
  assert.deepEqual(world.paths('SalesLine', 'NoSuchTable'), []);
  const [best] = world.paths('SalesLine', 'VendGroup');
  assert.equal(best.length, distance('SalesLine', 'VendGroup'));
  assert.ok(best.length > 1);
});

test('paths are as short as a second way to count says, and every step is a link of the source', () => {
  const names = tables.all.map((t) => t.name);
  // Always the same tables, spread over the whole list, and some that everybody knows.
  const pairs = Array.from({ length: 60 }, (_, i) => [names[(i * 997) % names.length], names[(i * 1613 + 7) % names.length]]);
  pairs.push(['SalesLine', 'VendTable'], ['CustTrans', 'LedgerJournalTrans'], ['PurchLine', 'CustGroup'], ['DirPartyTable', 'SalesTable'], ['WHSWorkTable', 'CustTable'], ['CustTable', HUB], [HUB, 'VendGroup']);
  let unconnected = 0;
  for (const [a, b] of pairs) {
    const paths = world.paths(a, b);
    const wanted = distance(a, b);
    for (const path of paths) {
      assert.equal(path[0].from, a);
      assert.equal(path.at(-1)!.to, b);
      path.forEach((s, i) => {
        assert.ok(s.isForward ? tables.targets(s.from).includes(s.to) : tables.targets(s.to).includes(s.from), `${s.from} ${s.to}`);
        if (i) assert.equal(s.from, path[i - 1].to);
      });
    }
    const usesHub = paths[0]?.slice(1).some((s) => s.from === HUB);
    if (usesHub) assert.equal(wanted, undefined, `${a} to ${b} has a way without ${HUB}`);
    else if (wanted !== undefined) assert.ok(paths.length > 0 && paths.every((p) => p.length === wanted), `${a} to ${b}`);
    if (!paths.length) unconnected++;
  }
  assert.ok(unconnected < pairs.length / 2);
});

const fields = { Code: 'String', Item: 'String ItemId', Kind: 'Enum NoYes', Class: 'Integer' };
const loans = (...more: Parameters<typeof table>[2] & {}): Source[] => [
  table('MyLoan', fields, [{ to: 'InventTable', on: { Item: 'ItemId' } }, { to: 'MyLoan', on: { Code: 'Code' }, name: 'Parent' }]),
  table('MyLoanLine', { Loan: 'String', Item: 'String ItemId', Kind: 'Enum NoYes' }, [
    { to: 'MyLoan', on: { Loan: 'Code', Kind: 'NoYes::Yes' } }, { to: 'MyLoan', on: { Item: 'Item', '1': 'Class' }, name: 'Second' }, ...more,
  ]),
].map(source);
const own = loans({ to: 'ProjTable', on: { Loan: 'ProjId' } }, { to: 'Nowhere', on: { Loan: 'A' } });
const ownWorld = new TableWorld(tables, knownTables(own));

test('own tables are found, stand first, and belong to the map', () => {
  assert.equal(ownWorld.search('my')[0].table.name, 'MyLoan');
  assert.equal(ownWorld.search('MyLoanLine')[0].known!.id, 'MyLoanLine');
  assert.deepEqual(ownWorld.pointing('InventTable').slice(0, 1), ['MyLoan']);
  // A related table that nobody knows cannot be a neighbour.
  assert.deepEqual(new Set(ownWorld.targets('MyLoanLine')), new Set(['MyLoan', 'ProjTable']));
  assert.deepEqual(ownWorld.paths('MyLoanLine', 'InventTable')[0].map((s) => s.to), ['MyLoan', 'InventTable']);
  assert.ok(ownWorld.paths('MyLoanLine', 'CustGroup').length > 0);
});

test('fields of a join are only there when they are known', () => {
  assert.deepEqual(ownWorld.joins('MyLoan', 'InventTable').map((j) => j.conditions), [[{ field: 'Item', other: 'ItemId' }]]);
  // ProjTable is no practice table, so a program could not read it here.
  assert.deepEqual(ownWorld.joins('MyLoanLine', 'ProjTable'), []);
  assert.deepEqual(world.joins('SalesLine', 'InventDim'), []);
  assert.deepEqual(world.joins('SalesLine', 'SalesTable').map((j) => j.conditions), [[{ field: 'SalesId', other: 'SalesId' }]]);
  const [path] = world.paths('SalesLine', 'InventDim');
  assert.equal(world.stepsOf(path), undefined);
});

test('the select reads like X++ that somebody writes', () => {
  const [path] = world.paths('CustTable', 'PaymTerm');
  assert.equal(writeSelect(world.known.get('custtable')!, world.stepsOf(path)!, (n) => world.known.get(n.toLowerCase())), `CustTable custTable;
PaymTerm paymTerm;

while select custTable
    join paymTerm
        where paymTerm.PaymTermId == custTable.PaymTermId
{
    info(strFmt("%1, %2", custTable.AccountNum, paymTerm.PaymTermId));
}`);
});

test('every finished select of the practice tables and of own tables compiles, runs and finds the rows', () => {
  let selects = 0;
  let empty = 0;
  const fill = `class Fill
{
    public static void rows()
    {
        MyLoan myLoan;
        MyLoanLine myLoanLine;
        InventTable inventTable;

        select firstonly inventTable;
        ttsbegin;
        myLoan.Code = 'L1';
        myLoan.Item = inventTable.ItemId;
        myLoan.Class = 1;
        myLoan.insert();
        myLoanLine.Loan = 'L1';
        myLoanLine.Item = inventTable.ItemId;
        myLoanLine.Kind = NoYes::Yes;
        myLoanLine.insert();
        ttscommit;
    }
}`;
  const check = (w: TableWorld, start: KnownTable, steps: Parameters<typeof writeSelect>[1], sources: Source[]): void => {
    const select = writeSelect(start, steps, (n) => w.known.get(n.toLowerCase()));
    const text = selectClass('RunSelect', select);
    const run = { id: 'run', name: 'run', kind: 'class' as const, text: sources.length ? text.replace('(Args _args)\n    {\n', '$&        Fill::rows();\n') : text };
    const result = runFiles([...engineFiles(sources).files, ...(sources.length ? [{ id: 'fill', name: 'fill', kind: 'class' as const, text: fill }] : []), run], 'run', {}, [], { data: practiceData() });
    assert.deepEqual([result.errors, result.failure], [[], undefined], select);
    selects++;
    if (!result.log.length) empty++;
  };
  const runnable = loans();
  const mine = new TableWorld(tables, knownTables(runnable));
  for (const [w, sources] of [[world, []], [mine, runnable]] as const) {
    for (const t of w.known.values()) {
      for (const join of t.joins) {
        check(w, t, [{ join, isForward: true }], [...sources]);
        check(w, w.known.get(join.to.toLowerCase())!, [{ join, isForward: false }], [...sources]);
      }
    }
  }
  const [chain] = mine.paths('MyLoanLine', 'InventTable');
  check(mine, mine.known.get('myloanline')!, mine.stepsOf(chain)!, runnable);
  // Several chains have two steps. The one that can run here comes first.
  const [first, second] = mine.paths('SalesLine', 'PaymTerm');
  assert.deepEqual([first.map((s) => s.to), second.length], [['CustTable', 'PaymTerm'], 2]);
  check(mine, mine.known.get('salesline')!, mine.stepsOf(first)!, runnable);
  // 15 joins between the practice tables, 19 with the own ones, each in both directions.
  assert.equal(selects, 2 * 15 + 2 * 19 + 2);
  assert.equal(empty, 0);
});

test('the names in the files are sorted as the page needs them', () => {
  const names = tables.all.map((t) => t.name);
  assert.deepEqual(names, names.toSorted(byName));
});
