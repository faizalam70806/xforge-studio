// The tables whose joins are known, those of the open solution and the practice tables, and the X++ select for them.
// The source of the F&O tables does not name the fields of a join, so there is no select for the others.

import { PRACTICE_NAMES } from '../engine/practice/tables.ts';
import { RELATIONS } from '../engine/practice/relations.ts';
import type { FieldDesign, RelationDesign } from '../engine/tables.ts';
import { RESERVED } from '../engine/words.ts';
import { DataTypes, relationDesign, tableFields, type Source } from './engine-files.ts';
import { practiceTable } from './system-objects.ts';

/** A row of the table "from" belongs to one of the table "to". */
export interface Join {
  from: string;
  to: string;
  name: string;
  /** field is one of "from", other is one of "to". One of them can have a fixed value instead. */
  conditions: RelationDesign['conditions'];
}

export interface KnownTable {
  name: string;
  label: string;
  /** The object in the solution. A practice table has none. */
  id?: string;
  fields: FieldDesign[];
  joins: Join[];
}

export function knownTables(sources: Source[]): KnownTable[] {
  const types = new DataTypes(sources);
  const own = sources.filter(({ file }) => file.kind === 'AxTable').map(({ id, name, file }): KnownTable => ({
    id, name, label: file.value('', 'Label'), fields: tableFields(id, file, types),
    joins: file.list('', 'Relations').map((path) => relationDesign(file, path)).filter((r) => r.table).map((r) => ({ from: name, to: r.table, name: r.name, conditions: r.conditions.filter((c) => (c.field || c.other) && (c.value || (c.field && c.other))) })),
  }));
  const names = new Set(own.map((t) => t.name.toLowerCase()));
  const practice = PRACTICE_NAMES.filter((name) => !names.has(name.toLowerCase())).map((name): KnownTable => {
    const file = practiceTable(name)!;
    return {
      name, label: file.value('', 'Label'), fields: tableFields(name, file, types),
      joins: RELATIONS.filter(([, , many]) => many === name).map(([one, key, many, reference]) => ({ from: many, to: one, name: one, conditions: [{ field: reference, other: key }] })),
    };
  });
  return [...own, ...practice];
}

/** A step from one table to the next one, along a join or against it. */
export interface Step {
  join: Join;
  isForward: boolean;
}

/** The condition in words of X++: CustTable.AccountNum == SalesTable.CustAccount. */
export const conditionTexts = ({ from, to, conditions }: Join, [a, b] = [from, to]): string[] =>
  conditions.map(({ field, other, value }) => (field && other ? `${b}.${other} == ${a}.${field}` : field ? `${a}.${field} == ${value}` : `${b}.${other} == ${value}`));

/** Writes the select over all tables of a chain. The caller knows that every step has a condition. */
export function writeSelect(first: KnownTable, steps: Step[], tables: (name: string) => KnownTable | undefined): string {
  const used = new Set<string>();
  const nameFor = (table: string): string => {
    let name = table[0].toLowerCase() + table.slice(1);
    if (RESERVED.has(name.toLowerCase())) name += 'Record';
    // The same table twice needs two records.
    const start = name;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${start}${n}`;
    used.add(name.toLowerCase());
    return name;
  };
  const records = [{ table: first.name, name: nameFor(first.name) }];
  const lines: string[] = [];
  for (const { join, isForward } of steps) {
    const before = records.at(-1)!;
    const next = { table: isForward ? join.to : join.from, name: nameFor(isForward ? join.to : join.from) };
    records.push(next);
    const [from, to] = isForward ? [before.name, next.name] : [next.name, before.name];
    // X++ reads better when the new record stands on the left.
    const conditions = conditionTexts(join, [from, to]).map((text) => (isForward || !text.startsWith(`${to}.`) ? text : text.split(' == ').reverse().join(' == ')));
    lines.push(`    join ${next.name}`, `        where ${conditions.join(`\n        && `)}`);
  }
  const shown = records.map(({ table, name }) => `${name}.${tables(table)?.fields[0]?.name ?? 'RecId'}`);
  return [
    ...records.map(({ table, name }) => `${tables(table)?.name ?? table} ${name};`),
    '',
    `while select ${records[0].name}`,
    ...lines,
    '{',
    `    info(strFmt("${shown.map((_, i) => `%${i + 1}`).join(', ')}", ${shown.join(', ')}));`,
    '}',
  ].join('\n');
}

/** A class that Start can run. */
export const selectClass = (name: string, select: string): string =>
  `internal final class ${name}\n{\n    /// <summary>\n    /// The program starts here.\n    /// </summary>\n    public static void main(Args _args)\n    {\n${select.replace(/^(?=.)/gm, '        ')}\n    }\n\n}\n`;
