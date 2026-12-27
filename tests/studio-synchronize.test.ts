// Synchronize: the SQL for the tables of a solution, and what happens to the rows that are there.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StoredTable } from '../src/engine/data/store.ts';
import { compile, startScript } from '../src/engine/engine.ts';
import { ProjectRows } from '../src/store/rows.ts';
import { SolutionDatabase } from '../src/studio/database.ts';
import { DataTypes, type Source } from '../src/studio/engine-files.ts';
import { ObjectFile } from '../src/studio/object-file.ts';
import { databaseTable, planFor, plansFor, type DatabaseTable, type Plan } from '../src/studio/synchronize.ts';
import { add, loanObjects } from './studio-helpers.ts';
import { fetchXppTools, realFiles } from './xpptools.ts';

const sources = (...files: ObjectFile[]): Source[] => files.map((file) => ({ id: `id of ${file.name}`, name: file.name, file }));
const inDatabase = (name: string, all: Source[]): DatabaseTable => databaseTable(all.find((s) => s.name === name)!, new DataTypes(all), all) as DatabaseTable;
const change = (all: Source[], before: DatabaseTable): Plan | undefined => planFor(before, inDatabase('CustLoanTable', all));

function loans(): { all: Source[]; table: ObjectFile; id: ObjectFile } {
  const { id, status, table, demo } = loanObjects();
  return { all: sources(id, status, table, demo), table, id };
}

/** Runs the statements in the T-SQL of XFORGE. */
function inSql(sql: string[]): string[] {
  const said: string[] = [];
  const script = startScript(compile([]), sql.join(';\nGO\n'), { nextRecId: 1n, tables: {} }, { show: (item) => void (item.k !== 'grid' && said.push(JSON.stringify(item))), now: () => 0, random: () => 0, company: 'dat', user: 'Admin' });
  for (const _ of script.steps);
  return said.filter((s) => /"error"|Msg|unsupported/i.test(s));
}

test('a new table is a CREATE TABLE with the columns of the system and its indexes', () => {
  const { all } = loans();
  const { plans, same, notes } = plansFor({}, all, all);
  assert.deepEqual([plans.length, same, notes], [1, 0, []]);
  assert.deepEqual(plans[0].sql, [
    `CREATE TABLE CUSTLOANTABLE (
    LOANID nvarchar(20) NOT NULL DEFAULT (''),
    CUSTACCOUNT nvarchar(20) NOT NULL DEFAULT (''),
    LOANDATE datetime NOT NULL DEFAULT ('1900-01-01 00:00:00.000'),
    STATUS int NOT NULL DEFAULT (0),
    DATAAREAID nvarchar(4) NOT NULL DEFAULT ('dat'),
    RECVERSION int NOT NULL DEFAULT (1),
    PARTITION bigint NOT NULL DEFAULT (5637144576),
    RECID bigint NOT NULL,
    CHECK (RECID <> 0)
)`,
    'CREATE UNIQUE INDEX I_LOANIDX ON CUSTLOANTABLE (PARTITION, DATAAREAID, LOANID)',
    'CREATE UNIQUE INDEX I_RECID ON CUSTLOANTABLE (RECID)',
  ]);
  assert.deepEqual(inSql(plans[0].sql), []);
  assert.equal(inSql([...plans[0].sql, ...plans[0].sql.slice(0, 1)]).length, 1);
  // A second time there is nothing to do.
  assert.deepEqual(plansFor({ custloantable: plans[0].after! }, all, all), { plans: [], notes: [], same: 1 });
});

test('the properties of the table decide about the columns and indexes of the system', () => {
  const { all, table } = loans();
  table.set('', 'SaveDataPerCompany', 'No');
  table.set('', 'CreatedBy', 'Yes');
  table.set('', 'ModifiedDateTime', 'Yes');
  table.set('', 'ClusteredIndex', 'LoanIdx');
  const now = inDatabase('CustLoanTable', all);
  assert.deepEqual(now.columns.slice(4).map((c) => c.name), ['MODIFIEDDATETIME', 'CREATEDBY', 'RECVERSION', 'PARTITION', 'RECID']);
  assert.equal(planFor(undefined, now)!.sql[1], 'CREATE UNIQUE CLUSTERED INDEX I_LOANIDX ON CUSTLOANTABLE (PARTITION, LOANID)');
  // "Chooses the index … and appends the RecId column to create a unique index": Microsoft, Indexes Overview.
  table.set('Indexes/0', 'AllowDuplicates', 'Yes');
  assert.deepEqual(inDatabase('CustLoanTable', all).indexes[0], { name: 'I_LOANIDX', unique: true, clustered: true, columns: ['PARTITION', 'LOANID', 'RECID'] });
  table.removeAt('Indexes/0');
  assert.deepEqual(inDatabase('CustLoanTable', all).indexes, [{ name: 'I_RECID', unique: true, clustered: false, columns: ['PARTITION', 'RECID'] }]);
});

test('a change of the design is an ALTER TABLE', () => {
  const { all, table, id } = loans();
  const before = inDatabase('CustLoanTable', all);
  add(table, '', 'Fields', 'String', { Name: 'Order', StringSize: '60' });
  id.set('', 'StringSize', '30');
  const longer = change(all, before)!;
  assert.deepEqual(longer.sql, ['ALTER TABLE CUSTLOANTABLE ALTER COLUMN LOANID nvarchar(30) NOT NULL', "ALTER TABLE CUSTLOANTABLE ADD [ORDER] nvarchar(60) NOT NULL DEFAULT ('')"]);
  assert.deepEqual(longer.words, ['the column LOANID was nvarchar(20) and is nvarchar(30) now', 'the column ORDER is new']);
  assert.deepEqual(longer.lost, []);
  assert.deepEqual(inSql([...planFor(undefined, before)!.sql, ...longer.sql]), []);

  // A shorter key column: its index makes room first. A field of another type is a new column.
  id.set('', 'StringSize', '10');
  table.removeAt('Fields/3');
  table.removeAt('Fields/2');
  add(table, '', 'Fields', 'Integer', { Name: 'LoanDate' });
  const other = change(all, before)!;
  assert.deepEqual(other.sql, [
    'DROP INDEX I_LOANIDX ON CUSTLOANTABLE',
    'ALTER TABLE CUSTLOANTABLE DROP COLUMN LOANDATE',
    'ALTER TABLE CUSTLOANTABLE DROP COLUMN STATUS',
    'ALTER TABLE CUSTLOANTABLE ALTER COLUMN LOANID nvarchar(10) NOT NULL',
    "ALTER TABLE CUSTLOANTABLE ADD [ORDER] nvarchar(60) NOT NULL DEFAULT ('')",
    'ALTER TABLE CUSTLOANTABLE ADD LOANDATE int NOT NULL DEFAULT (0)',
    'CREATE UNIQUE INDEX I_LOANIDX ON CUSTLOANTABLE (PARTITION, DATAAREAID, LOANID)',
  ]);
  assert.deepEqual(inSql([...planFor(undefined, before)!.sql, ...other.sql]), []);
  assert.deepEqual(other.lost, ['LOANDATE', 'STATUS']);
  assert.deepEqual(other.words, ['the column STATUS is gone', 'the column LOANID was nvarchar(20) and is nvarchar(10) now', 'the column ORDER is new', 'the column LOANDATE was datetime and is int now']);
});

test('a property without an effect on the database changes nothing', () => {
  const { all, table } = loans();
  const before = inDatabase('CustLoanTable', all);
  table.set('', 'Label', 'Loans');
  table.set('Fields/1', 'Mandatory', 'Yes');
  table.set('Relations/0', 'OnDelete', 'Cascade');
  assert.equal(change(all, before), undefined);
});

test('tables of a variable have no table in the database, and those of an inheritance are not supported yet', () => {
  const { all, table } = loans();
  const before = { custloantable: inDatabase('CustLoanTable', all) };
  table.set('', 'TableType', 'TempDB');
  const { plans, notes } = plansFor(before, all, all);
  assert.deepEqual(plans.map((p) => p.sql), [['DROP TABLE CUSTLOANTABLE']]);
  assert.deepEqual(notes, ['CustLoanTable is TempDB. Its rows belong to a variable, so there is nothing to synchronize']);
  table.set('', 'TableType', 'Regular');
  const child = ObjectFile.create('AxTable', 'CustLoanSpecial');
  child.set('', 'Extends', 'CustLoanTable');
  const both = [...all, ...sources(child)];
  assert.deepEqual(plansFor({}, both, both).notes.map((n) => n.slice(0, 45)), ['Not supported yet: the SQL for CustLoanTable,', 'Not supported yet: the SQL for CustLoanSpecia']);
});

test('the database takes a change with its rows, or refuses it and says why', async () => {
  const { all, table, id } = loans();
  const rows = new ProjectRows();
  const database = new SolutionDatabase(undefined, rows);
  const synchronize = async (now = all): Promise<{ refused: string[]; losing: number[] }> => {
    const { changes } = await database.changes('one', now, now);
    await database.take('one', changes);
    return { refused: changes.flatMap((c) => c.refused), losing: changes.map((c) => c.losing) };
  };
  const stored = async (): Promise<StoredTable> => (await rows.of('one')).tables.custloantable;
  assert.deepEqual(await synchronize(), { refused: [], losing: [0] });

  const fields = ['RecId', 'TableId', 'DataAreaId', 'RecVersion', 'CreatedDateTime', 'CreatedBy', 'ModifiedDateTime', 'ModifiedBy', 'LoanId', 'CustAccount', 'LoanDate', 'Status'];
  const types = ['int64', 'int', 'str:4', 'int', 'utcdatetime', 'str:20', 'utcdatetime', 'str:20', 'str:20', 'str:20', 'date', 'enum:CustLoanStatus'];
  const row = (recId: bigint, loan: string, account: string, status: number): StoredTable['rows'][number] => [recId, 1, 'dat', 1, 0, '', 0, '', loan, account, 45000, status];
  await rows.merge('one', { nextRecId: 9n, tables: { custloantable: { fields, types, rows: [row(1n, 'Loan-1', 'US-1', 0), row(2n, 'Loan-2', 'us-1', 1)] } } });

  // One customer, two loans: a unique index over the customer cannot work.
  const index = add(table, '', 'Indexes', 'Index', { Name: 'CustIdx', AllowDuplicates: 'No' });
  add(table, index, 'Fields', 'Field', { DataField: 'CustAccount' });
  id.set('', 'StringSize', '5');
  assert.deepEqual((await synchronize()).refused, [
    'CustLoanTable.LOANID cannot be nvarchar(5): 2 rows have a longer value, such as Loan-1. Make the value shorter first, or give the column its length back',
    'CustLoanTable: the unique index I_CUSTIDX is not possible, because more than one row has CUSTACCOUNT us-1. Change or delete one of them first, or set Allow Duplicates to Yes',
  ]);
  assert.equal((await database.changes('one', all, all)).changes.length, 1);
  table.set(index, 'AllowDuplicates', 'Yes');
  id.set('', 'StringSize', '6');
  assert.deepEqual(await synchronize(), { refused: [], losing: [0] });

  // Only the row with a status loses something.
  table.removeAt('Fields/3');
  assert.deepEqual(await synchronize(), { refused: [], losing: [1] });
  assert.deepEqual((await stored()).fields.slice(8), ['LoanId', 'CustAccount', 'LoanDate']);
  assert.deepEqual((await stored()).rows[1].slice(8), ['Loan-2', 'us-1', 45000]);

  const before = await database.empty('one', 'CustLoanTable');
  assert.equal((await stored()).rows.length, 0);
  await rows.set('one', before);
  assert.deepEqual(await synchronize(all.filter((s) => s.name !== 'CustLoanTable')), { refused: [], losing: [2] });
  assert.equal(await stored(), undefined);
  assert.deepEqual((await database.changes('one', [], [])).changes, []);
});

test('the SQL for real tables of F&O is right for the T-SQL of XFORGE', { skip: fetchXppTools() }, () => {
  const all = realFiles('AxTable', 'AxEdt', 'AxEnum').flatMap(({ bytes }): Source[] => {
    const file = ObjectFile.read(bytes.toString('utf8'));
    return file ? [{ id: file.name, name: file.name, file }] : [];
  });
  // Tables with a data type of Microsoft that XFORGE does not know have an error in Build, so nobody synchronizes them.
  const types = new DataTypes(all);
  const known = all.filter(({ file }) => file.kind === 'AxTable' && file.list('', 'Fields').every((p) => !file.value(p, 'ExtendedDataType') || types.of(file.value(p, 'ExtendedDataType'))));
  const { plans } = plansFor({}, all, known);
  assert.ok(plans.length >= 15, `${plans.length} tables`);
  for (const { sql, name } of plans) assert.deepEqual(inSql(sql), [], name);
});
