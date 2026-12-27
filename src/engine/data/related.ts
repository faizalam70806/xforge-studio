// The rows that belong together over a relation, while a program runs.

import { decCompare, type Dec } from '../decimal.ts';
import { compareText, say, truthOf, unsupported, type Context, type Rec, type Value } from '../runtime.ts';
import { DATAAREAID, RECID, SYSTEM_FIELDS, TABLEID, type DeleteRule, type RelationCode, type TableCode } from '../tables.ts';
import { classOfTable, fieldName, fieldText, isKind, newRecord, realTable, rowsOf, type Row } from './store.ts';

function same(a: Value, b: Value): boolean {
  if (typeof a === 'string') return compareText(a, b as string) === 0;
  return typeof a === 'object' && a !== null && 'm' in a ? decCompare(a, b as Dec) === 0 : a === b;
}
const matches = (row: Row, fixed: [number, Value][]): boolean => fixed.every(([at, value]) => same(row[at], value));

const isEnum = (table: TableCode, at: number): boolean => at >= SYSTEM_FIELDS.length && table.fields[at - SYSTEM_FIELDS.length].type.startsWith('enum');
/** A field without a value belongs to no row. The first element of an enum is a value. */
const isEmpty = (table: TableCode, row: Row, at: number): boolean => !isEnum(table, at) && !truthOf(row[at]);

const rowsIn = ({ program, state: { data } }: Context, cls: number): Row[] => {
  const table = program.classes[cls].table!;
  return [...(data.tables[table.root]?.values() ?? [])].filter((row) => isKind(table, row));
};

/** Asks the related tables for the values of a record: all of them, or only for one field. */
export function hasRelated(context: Context, rec: Rec, field?: number): boolean {
  const { program, state } = context;
  const table = realTable(program, rec);
  const { f } = rec;
  const wrong = (table.relations ?? []).filter(({ cls, on, fixed, otherFixed }) => {
    if (field !== undefined && !on.some(([mine]) => mine === field)) return false;
    if (on.some(([mine]) => isEmpty(table, f, mine)) || !matches(f, fixed)) return false;
    const company = (table.company && f[DATAAREAID]) || state.company;
    return !rowsIn(context, cls).some((row) => (!program.classes[cls].table!.company || row[DATAAREAID] === company) && matches(row, otherFixed) && on.every(([mine, its]) => same(f[mine], row[its])));
  });
  for (const { cls, on } of wrong) {
    const names = on.map(([mine]) => (mine < SYSTEM_FIELDS.length ? fieldName(table, mine) : table.fields[mine - SYSTEM_FIELDS.length].label));
    say(context, 'warning', `The table ${program.classes[cls].name} has no record for ${names.map((name, i) => `${name} ${fieldText(f[on[i][0]])}`).join(', ')}.`);
  }
  return !wrong.length;
}

/** The rows of the other table that belong to this one. */
function belonging(context: Context, table: TableCode, row: Row, { cls, on, fixed, otherFixed, company }: RelationCode): Row[] {
  if (on.some(([, its]) => isEmpty(table, row, its)) || !matches(row, otherFixed)) return [];
  return rowsIn(context, cls).filter((r) => (!company || r[DATAAREAID] === row[DATAAREAID]) && matches(r, fixed) && on.every(([mine, its]) => same(r[mine], row[its])));
}

const storedRow = (context: Context, rec: Rec): Row => rowsOf(context, rec).get(rec.f[RECID] as bigint) ?? rec.f;

/** The rows with these rules, without those that a cascade is deleting already. */
function under(context: Context, table: TableCode, row: Row, rules: DeleteRule[], path: Value[] = []): { cls: number; rows: Row[] }[] {
  return (table.deletes ?? []).flatMap((d) => {
    const rows = rules.includes(d.rule) ? belonging(context, table, row, d).filter((r) => r[RECID] !== row[RECID] && !path.includes(r[RECID])) : [];
    return rows.length ? [{ cls: d.cls, rows }] : [];
  });
}

const tableOfRow = ({ program }: Context, cls: number, row: Row): number => (program.classes[cls].table!.kinds ? classOfTable(program, row[TABLEID] as number) : cls);

/** Says which rows stop a delete. */
export function canDelete(context: Context, rec: Rec): boolean {
  const { program } = context;
  const table = realTable(program, rec);
  if (!table.deletes || !rec.f[RECID] || rec.b.temp) return true;
  const row = storedRow(context, rec);
  const stops = under(context, table, row, ['Restricted', 'CascadeRestricted']);
  if (stops.length && rec.b.skipActions) unsupported('validateDelete after skipDeleteActions(true) for a record that others belong to');
  for (const { cls, rows } of stops) {
    say(context, 'warning', `This record of ${table.name} cannot be deleted. ${rows.length === 1 ? 'A record' : `${rows.length} records`} of ${program.classes[cls].name} ${rows.length === 1 ? 'belongs' : 'belong'} to it.`);
  }
  if (!stops.length) restrictedBelow(context, table, row, [row[RECID]]);
  return !stops.length;
}

/** No source says what a cascade does when it comes to a row that others hold with Restricted. */
function restrictedBelow(context: Context, table: TableCode, row: Row, path: Value[]): void {
  for (const { cls, rows } of under(context, table, row, ['Cascade', 'CascadeRestricted'], path)) for (const r of rows) {
    const child = context.program.classes[tableOfRow(context, cls, r)].table!;
    const [stop] = under(context, child, r, ['Restricted'], path);
    if (stop) unsupported(`a cascade from ${table.name} to ${child.name}, where records of ${context.program.classes[stop.cls].name} hold it with Restricted`);
    restrictedBelow(context, child, r, [...path, r[RECID]]);
  }
}

/** The records that have to go before this one does. */
export function cascadeOf(context: Context, rec: Rec): Rec[] {
  const { program, state } = context;
  const table = realTable(program, rec);
  if (!table.deletes || rec.b.skipActions || rec.b.temp) return [];
  const row = storedRow(context, rec);
  const { cascade } = rec.b;
  // Microsoft's page says that such a record is not deleted from X++ "if validateDelete returns false", and also that delete cascades.
  if (!cascade && under(context, table, row, ['CascadeRestricted']).length) unsupported(`delete of a record that others belong to with Cascade+Restricted. Call validateDelete before it`);
  const path = [...(cascade ?? []), row[RECID]];
  if (!cascade) restrictedBelow(context, table, row, path);
  return under(context, table, row, ['Cascade', 'CascadeRestricted'], path).flatMap(({ cls, rows }) => rows.map((r) => {
    const other = newRecord(program, tableOfRow(context, cls, r));
    other.f = r.slice();
    other.b = { orig: r, update: state.data.transaction, cascade: path };
    return other;
  }));
}

/** The next record that has to go, or an empty one. The method delete of another one can have deleted it already, or changed it. */
export function nextRelated(context: Context, rec: Rec): Rec {
  const { program } = context;
  for (let next = rec.b.related?.shift(); next; next = rec.b.related!.shift()) {
    const row = rowsOf(context, next).get(next.f[RECID] as bigint);
    if (!row) continue;
    next.f = row.slice();
    next.b.orig = row;
    return next;
  }
  return newRecord(program, program.classes.findIndex((c) => c.name === 'Common'));
}
