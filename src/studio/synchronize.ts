// Synchronize: compares the design of the tables with the database of the solution, and says in SQL what changes.
// The database has a copy of each table as it was at the last time. The rows are in the storage of the browser.
//
// Sources. Which columns the system adds: https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/dev-ref/system-tables
// and the property Save Data Per Company of https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/dev-ref/application-explorer-aot-properties
// Which index the system adds: https://learn.microsoft.com/en-us/previous-versions/dynamicsax-2012/developer/indexes-overview
// Types, start values and the names of indexes follow tables of real databases. No page of Microsoft shows the whole statement.

import type { StoredTable } from '../engine/data/store.ts';
import { decToText, type Dec } from '../engine/decimal.ts';
import type { Value } from '../engine/runtime.ts';
import { RESERVED } from '../engine/sql/parser.ts';
import { DataTypes, tableFields, type Source } from './engine-files.ts';
import { withExtensions } from './extensions.ts';
import type { ObjectFile } from './object-file.ts';

export interface Column {
  name: string;
  /** As in SQL: nvarchar(20) */
  type: string;
  /** What a row has before somebody gives it a value. Without it, that is NULL. */
  start?: string;
}

export interface DatabaseIndex {
  name: string;
  unique: boolean;
  clustered: boolean;
  columns: string[];
}

export interface DatabaseTable {
  /** The name of the object. The database writes it in capitals. */
  name: string;
  columns: Column[];
  indexes: DatabaseIndex[];
}

/** The tables of the database, by their names in lower case. */
export type Schema = Record<string, DatabaseTable>;

const RECID: Column = { name: 'RECID', type: 'bigint', start: '-' };
const DAY = "'1900-01-01 00:00:00.000'";
const TYPES: Record<string, Omit<Column, 'name'>> = {
  int: { type: 'int', start: '0' }, enum: { type: 'int', start: '0' }, int64: { type: 'bigint', start: '0' }, real: { type: 'numeric(32, 6)', start: '0' },
  date: { type: 'datetime', start: DAY }, utcdatetime: { type: 'datetime', start: DAY },
  guid: { type: 'uniqueidentifier', start: "'00000000-0000-0000-0000-000000000000'" }, container: { type: 'varbinary(max)' }, str: { type: 'nvarchar(max)' },
};
const text = (length: number, start = ''): Omit<Column, 'name'> => ({ type: `nvarchar(${length})`, start: `'${start}'` });

/** The type of a field in the code, such as str 20 or enum NoYes, as a column. */
function columnType(type: string): Omit<Column, 'name'> | undefined {
  const [word, more] = type.split(' ');
  return word === 'str' && Number(more) > 0 ? text(Number(more)) : TYPES[word];
}

/** What the database needs for a table, or why it has none. */
export function databaseTable(source: Source, types: DataTypes, sources: Source[]): DatabaseTable | string {
  const { id, name, file } = source;
  const kind = file.value('', 'TableType');
  if (kind !== 'Regular') return `${name} is ${kind}. Its rows belong to a variable, so there is nothing to synchronize`;
  const isBase = sources.some((s) => s.file.kind === 'AxTable' && s.file.value('', 'Extends').toLowerCase() === name.toLowerCase());
  if (isBase || file.value('', 'Extends')) return `Not supported yet: the SQL for ${name}, because it belongs to tables that extend each other. Its rows work without it`;
  const columns = tableFields(id, file, types).map(({ name: field, type }): Column => {
    const known = /^(str \d+|str|int|int64|real|date|utcdatetime|guid|container)$/.test(type) ? type : types.of(type)?.type ?? 'enum';
    return { name: field.toUpperCase(), ...columnType(known)! };
  });
  const has = (property: string): boolean => file.isYes('', property);
  const company = has('SaveDataPerCompany');
  const add = (is: boolean, column: string, type: Omit<Column, 'name'>): void => void (is && columns.push({ name: column, ...type }));
  add(has('ModifiedDateTime'), 'MODIFIEDDATETIME', TYPES.date);
  add(has('ModifiedBy'), 'MODIFIEDBY', text(20, '?'));
  add(has('CreatedDateTime'), 'CREATEDDATETIME', TYPES.date);
  add(has('CreatedBy'), 'CREATEDBY', text(20, '?'));
  add(company, 'DATAAREAID', text(4, 'dat'));
  columns.push({ name: 'RECVERSION', type: 'int', start: '1' }, { name: 'PARTITION', type: 'bigint', start: '5637144576' }, RECID);
  return { name, columns, indexes: indexesOf(file, company ? ['PARTITION', 'DATAAREAID'] : ['PARTITION']) };
}

function indexesOf(file: ObjectFile, first: string[]): DatabaseIndex[] {
  const clustered = file.value('', 'ClusteredIndex').toLowerCase();
  const list = file.list('', 'Indexes').map((p): DatabaseIndex => {
    const name = file.value(p, 'Name');
    const fields = file.list(p, 'Fields').map((f) => file.value(f, 'DataField').toUpperCase());
    return { name: `I_${name.toUpperCase()}`, unique: !file.isYes(p, 'AllowDuplicates'), clustered: name.toLowerCase() === clustered, columns: [...first, ...fields.filter((f) => !first.includes(f))] };
  });
  // Every table needs a unique index: the first one gets the RecId for it, or the system adds one.
  if (!list.some((x) => x.unique) && list.length) list[0] = { ...list[0], unique: true, columns: [...list[0].columns.filter((c) => c !== 'RECID'), 'RECID'] };
  if (!list.length) list.push({ name: 'I_RECID', unique: true, clustered: false, columns: [...first, 'RECID'] });
  else if (file.isYes('', 'CreateRecIdIndex')) list.push({ name: 'I_RECID', unique: true, clustered: false, columns: ['RECID'] });
  return list;
}

/** The change of one table. */
export interface Plan {
  kind: 'create' | 'alter' | 'drop';
  name: string;
  sql: string[];
  /** The same in words, for a person: "the column NOTE is new". */
  words: string[];
  /** Columns whose values go away. */
  lost: string[];
  after?: DatabaseTable;
}

const quoted = (name: string): string => (RESERVED.has(name) ? `[${name}]` : name);
const isSame = (a: object, b: object): boolean => JSON.stringify(a) === JSON.stringify(b);
const written = ({ name, type, start }: Column): string => `${quoted(name)} ${type} ${start === undefined ? 'NULL' : `NOT NULL${start === '-' ? '' : ` DEFAULT (${start})`}`}`;
const isText = (type: string): boolean => type.startsWith('nvarchar');
/** How many characters fit: nvarchar(max) has no end. */
const lengthOf = (type: string): number => Number(/\((\d+)\)/.exec(type)?.[1] ?? Infinity);

export function planFor(before: DatabaseTable | undefined, after: DatabaseTable | undefined): Plan | undefined {
  const { name } = (after ?? before)!;
  const table = quoted(name.toUpperCase());
  const createIndex = (x: DatabaseIndex): string => `CREATE ${x.unique ? 'UNIQUE ' : ''}${x.clustered ? 'CLUSTERED ' : ''}INDEX ${x.name} ON ${table} (${x.columns.map(quoted).join(', ')})`;
  if (!after) return { kind: 'drop', name, sql: [`DROP TABLE ${table}`], words: ['the table is gone'], lost: before!.columns.map((c) => c.name) };
  if (!before) {
    const lines = [...after.columns.map(written), 'CHECK (RECID <> 0)'];
    return { kind: 'create', name, sql: [`CREATE TABLE ${table} (\n    ${lines.join(',\n    ')}\n)`, ...after.indexes.map(createIndex)], words: ['the table is new'], lost: [], after };
  }
  const plan: Plan = { kind: 'alter', name, sql: [], words: [], lost: [], after };
  const old = new Map(before.columns.map((c) => [c.name, c]));
  const now = new Map(after.columns.map((c) => [c.name, c]));
  const isKept = (c: Column): boolean => old.has(c.name) && (old.get(c.name)!.type === c.type || (isText(old.get(c.name)!.type) && isText(c.type)));
  const isLonger = (c: Column): boolean => isKept(c) && lengthOf(c.type) > lengthOf(old.get(c.name)!.type);
  const changed = new Set(after.columns.filter((c) => old.has(c.name) && old.get(c.name)!.type !== c.type && !isLonger(c)).map((c) => c.name));
  // An index stands in the way of a change of its columns, but not of a longer text. So it goes first and comes back last.
  const stays = (x: DatabaseIndex): boolean => after.indexes.some((y) => isSame(x, y)) && !x.columns.some((c) => changed.has(c));
  for (const x of before.indexes) if (!stays(x)) plan.sql.push(`DROP INDEX ${x.name} ON ${table}`);
  for (const c of before.columns) {
    const next = now.get(c.name);
    if (next && isKept(next)) continue;
    plan.sql.push(`ALTER TABLE ${table} DROP COLUMN ${quoted(c.name)}`);
    plan.lost.push(c.name);
    if (!next) plan.words.push(`the column ${c.name} is gone`);
  }
  for (const c of after.columns) {
    const was = old.get(c.name);
    if (!was || !isKept(c)) plan.sql.push(`ALTER TABLE ${table} ADD ${written(c)}`);
    else if (was.type !== c.type) plan.sql.push(`ALTER TABLE ${table} ALTER COLUMN ${quoted(c.name)} ${c.type} ${c.start === undefined ? 'NULL' : 'NOT NULL'}`);
    if (!was) plan.words.push(`the column ${c.name} is new`);
    else if (was.type !== c.type) plan.words.push(`the column ${c.name} was ${was.type} and is ${c.type} now`);
  }
  for (const x of after.indexes) if (!before.indexes.some((y) => isSame(x, y)) || x.columns.some((c) => changed.has(c))) plan.sql.push(createIndex(x));
  for (const x of after.indexes) {
    const was = before.indexes.find((y) => y.name === x.name);
    if (!was) plan.words.push(`the index ${x.name} is new`);
    else if (!isSame(was, x)) plan.words.push(`the index ${x.name} has changed`);
  }
  for (const x of before.indexes) if (!after.indexes.some((y) => y.name === x.name)) plan.words.push(`the index ${x.name} is gone`);
  return plan.sql.length ? plan : undefined;
}

// ---- the rows that are there

const placeOf = (rows: StoredTable, column: string): number => rows.fields.findIndex((f) => f.toUpperCase() === column);
function shown(value: Value): string {
  if (typeof value === 'object' && value !== null) return 'm' in value ? decToText(value as Dec) : '…';
  return String(value ?? '');
}

/** Why the database refuses the change: rows that a unique index does not allow, or texts that do not fit any more. */
export function refusals(before: DatabaseTable | undefined, { after, name }: Plan, rows: StoredTable | undefined): string[] {
  if (!before || !after || !rows?.rows.length) return [];
  const list: string[] = [];
  for (const { name: column, type } of after.columns) {
    const was = before.columns.find((c) => c.name === column);
    if (!was || !isText(type) || !isText(was.type) || lengthOf(type) >= lengthOf(was.type)) continue;
    const at = placeOf(rows, column);
    const long = rows.rows.filter((r) => at >= 0 && String(r[at]).length > lengthOf(type));
    if (long.length) list.push(`${name}.${column} cannot be ${type}: ${long.length === 1 ? 'one row has' : `${long.length} rows have`} a longer value, such as ${shown(long[0][at])}. Make the value shorter first, or give the column its length back`);
  }
  for (const x of after.indexes) {
    if (!x.unique || before.indexes.some((y) => isSame(x, y)) || x.columns.includes('RECID')) continue;
    const places = x.columns.map((c) => placeOf(rows, c));
    const seen = new Set<string>();
    for (const row of rows.rows) {
      const values = places.map((at) => (at < 0 ? '' : shown(row[at])));
      const key = JSON.stringify(values).toLowerCase();
      if (seen.has(key)) {
        const own = x.columns.flatMap((c, i) => (['PARTITION', 'DATAAREAID'].includes(c) ? [] : [`${c} ${values[i] || "''"}`]));
        list.push(`${name}: the unique index ${x.name} is not possible, because more than one row has ${own.join(', ')}. Change or delete one of them first, or set Allow Duplicates to Yes`);
        break;
      }
      seen.add(key);
    }
  }
  return list;
}

/** How many values go away with a change. A value that nobody has given does not count. */
export function losses({ kind, lost }: Plan, rows: StoredTable | undefined): number {
  if (!rows) return 0;
  if (kind === 'drop') return rows.rows.length;
  const places = lost.map((c) => placeOf(rows, c)).filter((at) => at >= 0);
  return rows.rows.filter((row) => places.some((at) => row[at] !== '' && row[at] !== 0 && row[at] !== 0n && !/^0?$/.test(shown(row[at])))).length;
}

/** The rows without the columns that are gone. Nothing for a table that is gone. */
export function rowsAfter({ kind, lost }: Plan, rows: StoredTable): StoredTable | undefined {
  if (kind === 'drop') return undefined;
  const keep = rows.fields.flatMap((f, i) => (lost.includes(f.toUpperCase()) ? [] : [i]));
  return { fields: keep.map((i) => rows.fields[i]), types: keep.map((i) => rows.types[i]), rows: rows.rows.map((row) => keep.map((i) => row[i])) };
}

/** Everything that Synchronize would do now. Tables that are not in wanted stay as they are, except those that the solution does not have any more. */
export function plansFor(schema: Schema, given: Source[], some: Source[]): { plans: Plan[]; notes: string[]; same: number } {
  const { sources } = withExtensions(given);
  const wanted = some.map((s) => sources.find((x) => x.id === s.id) ?? s);
  const types = new DataTypes(sources);
  const result: { plans: Plan[]; notes: string[]; same: number } = { plans: [], notes: [], same: 0 };
  const tables = new Set(sources.filter((s) => s.file.kind === 'AxTable').map((s) => s.name.toLowerCase()));
  for (const source of wanted) {
    if (source.file.kind !== 'AxTable') continue;
    const before = schema[source.name.toLowerCase()];
    const after = databaseTable(source, types, sources);
    if (typeof after === 'string') result.notes.push(after);
    const plan = typeof after !== 'string' || before ? planFor(before, typeof after === 'string' ? undefined : after) : undefined;
    if (plan) result.plans.push(plan);
    else if (typeof after !== 'string') result.same++;
  }
  for (const [key, before] of Object.entries(schema)) if (!tables.has(key)) result.plans.push(planFor(before, undefined)!);
  return result;
}
