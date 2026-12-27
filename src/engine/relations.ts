// The relations of tables: what validateField and validateWrite ask, and what happens to the rows that belong to a deleted one.
// https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/dev-ref/application-explorer-aot-properties
// https://learn.microsoft.com/en-us/previous-versions/dynamicsax-2012/developer/how-to-create-delete-actions

import type { FileUnit, ProjectSymbols } from './checker.ts';
import { ancestors, derivesFrom, findField, type ClassSymbol } from './classes.ts';
import { findElement } from './enums.ts';
import type { Value } from './runtime.ts';
import type { SourceFile } from './source.ts';
import { endOfLine, type DeleteRule, type RelationCode, type RelationDesign, type TableCode } from './tables.ts';
import { sameType, typeName, type Type } from './types.ts';

/** delete() calls this when a record has others that go with it. Each of them goes through its own method delete. */
export const CASCADE: SourceFile = {
  id: 'system:cascade',
  name: 'cascade',
  text: `public static class PlaygroundCascade
{
    public static void run(Common _record)
    {
        Common related = _record.playgroundRelated();

        while (related.RecId)
        {
            related.delete();
            related = _record.playgroundRelated();
        }

        _record.playgroundRemove();
    }
}
`,
};

const isCascade = (rule?: DeleteRule): boolean => rule !== undefined && rule !== 'Restricted';
export const hasCascade = (units: FileUnit[]): boolean => units.some(({ table }) => table?.relations?.some((r) => isCascade(r.onDelete)) || table?.deletes?.some((d) => isCascade(d.rule)));

/** A relation that is right, with the tables that it connects. */
interface Linked {
  child: ClassSymbol;
  parent: ClassSymbol;
  code: Omit<RelationCode, 'cls'>;
  validate: boolean;
  rule?: DeleteRule;
}
const LINKED = new WeakMap<ProjectSymbols, Linked[]>();

const lower = (text: string): string => text.toLowerCase();
const unitOf = (symbols: ProjectSymbols, cls: ClassSymbol): FileUnit => symbols.units.find((u) => u.id === cls.file)!;

/** Where the condition with this number stands in the line of its relation. */
function conditionAt(text: string, line: number, number: number): number {
  let at = text.indexOf('"conditions":[', line);
  for (let i = 0; i <= number; i++) at = text.indexOf('{', at + 1);
  return at;
}

/** What needs the fields of all tables. A relation with a mistake has no effect. */
export function checkRelations(symbols: ProjectSymbols): void {
  const all: Linked[] = [];
  LINKED.set(symbols, all);
  const byName = new Map<RelationDesign, Linked>();
  const tables = [...symbols.classes.values()].filter((c) => c.table);
  for (const child of tables) {
    const { relations, relationAt } = child.table!;
    const names = new Set<string>();
    relations?.forEach((r, i) => {
      const linked = link(symbols, child, r, relationAt![i], names);
      if (!linked) return;
      all.push(linked);
      byName.set(r, linked);
    });
  }
  for (const parent of tables) parent.table!.deletes?.forEach((d, i) => {
    const { bag } = unitOf(symbols, parent);
    const at = parent.table!.deleteAt![i];
    const report = (message: string): void => bag.add('name', message, at, endOfLine(bag.file.text, at));
    const child = symbols.classes.get(lower(d.table));
    if (!child?.table || child.name === 'Common') return report(noTable(d.table));
    const own = (child.table.relations ?? []).filter((r) => ancestors(parent).some((c) => lower(c.name) === lower(r.table)));
    const found = d.relation ? own.filter((r) => lower(r.name) === lower(d.relation)) : own;
    if (!found.length) return report(d.relation && own.length ? `The table ${child.name} has no relation ${d.relation} to ${parent.name}.` : `The table ${child.name} has no relation to ${parent.name}, so nobody knows which of its rows belong to a deleted one.`);
    if (found.length > 1) return report(`The table ${child.name} has more than one relation to ${parent.name}. Choose one as the Relation of this delete action.`);
    const linked = byName.get(found[0]);
    // What is wrong with the relation stands at the relation.
    if (!linked) return;
    if (linked.rule && linked.rule !== d.rule) return bag.unsupported(`a delete action ${d.rule} for a relation whose On Delete is ${linked.rule}`, at, endOfLine(bag.file.text, at));
    linked.rule = d.rule;
  });
  // Whoever uses a table also needs those that a check or a delete asks.
  for (const { child, parent, validate, rule } of all) {
    if (validate) unitOf(symbols, child).uses.add(parent.file);
    if (!rule) continue;
    const kinds = tables.filter((t) => derivesFrom(t, parent));
    for (const t of kinds) for (const c of tables) if (derivesFrom(c, child)) unitOf(symbols, t).uses.add(c.file);
    if (isCascade(rule)) for (const t of kinds) unitOf(symbols, t).uses.add(CASCADE.id);
  }
}

const noTable = (name: string): string => `The table ${name} does not exist in this project. If it belongs to Dynamics 365, it is not supported yet.`;

function link(symbols: ProjectSymbols, child: ClassSymbol, r: RelationDesign, line: number, names: Set<string>): Linked | undefined {
  const { bag } = unitOf(symbols, child);
  const report = (message: string, condition?: number): undefined => {
    const at = condition === undefined ? line : conditionAt(bag.file.text, line, condition);
    bag.add('name', message, at, endOfLine(bag.file.text, line));
  };
  if (!r.name) return report('This relation has no name.');
  if (names.has(lower(r.name))) return report(`There are two relations with the name ${r.name}.`);
  names.add(lower(r.name));
  const parent = symbols.classes.get(lower(r.table));
  if (!parent?.table || parent.name === 'Common') return report(noTable(r.table));
  if (parent.table.type !== 'Regular') return report(`The rows of ${parent.name} belong to a variable, so no other table can have a relation to it.`);
  if (parent.table.view) return void bag.unsupported('a relation to a view', line, endOfLine(bag.file.text, line));
  const code: Linked['code'] = { on: [], fixed: [], otherFixed: [], company: child.table!.company && parent.table.company };
  let ok = true;
  r.conditions.forEach(({ field, other, value }, i) => {
    const wrong = (message: string): void => void (report(message, i), (ok = false));
    const fields: { index: number; type: Type }[] = [];
    for (const [cls, name] of [[child, field], [parent, other]] as const) {
      if (name === undefined) continue;
      const found = findField(cls, name);
      if (!found) return wrong(`The table ${cls.name} has no field ${name}.`);
      if (found.type.k === 'error') return void (ok = false);
      fields.push(found);
    }
    const [mine, its] = fields;
    if (value !== undefined) {
      const fixed = fixedValue(symbols, mine.type, value);
      if (fixed === undefined) return wrong(`${field ?? other} has the type ${typeName(mine.type)}, and ${value || 'nothing'} is no value for it. Write a number${mine.type.k === 'enum' ? `, or an element such as ${mine.type.name}::${symbols.enums.get(lower(mine.type.name))?.elements[0]?.name ?? 'None'}` : ''}.`);
      (field === undefined ? code.otherFixed : code.fixed).push([mine.index, fixed]);
    } else if (!sameType(mine.type, its.type)) wrong(`${child.name}.${field} has the type ${typeName(mine.type)}, but ${parent.name}.${other} has the type ${typeName(its.type)}. Both need the same one.`);
    else code.on.push([mine.index, its.index]);
  });
  if (!ok) return undefined;
  if (!code.on.length) return report(`The relation ${r.name} needs a condition of the kind Normal: a field of ${child.name} and one of ${parent.name} that have the same value.`);
  return { child, parent, code, validate: r.validate, rule: child.table!.type === 'Regular' ? r.onDelete : undefined };
}

function fixedValue({ enums }: ProjectSymbols, type: Type, text: string): Value | undefined {
  const [name, element] = text.includes('::') ? text.split('::').map((x) => x.trim()) : [type.k === 'enum' ? type.name : '', text.trim()];
  if (/^-?\d+$/.test(text.trim())) return type.k === 'int64' ? BigInt(text) : type.k === 'int' || type.k === 'enum' ? Number(text) : undefined;
  if (type.k !== 'enum' || lower(name) !== lower(type.name)) return undefined;
  const info = enums.get(lower(name));
  return info && findElement(info, element)?.value;
}

/** For the running program. */
export function relationCode(symbols: ProjectSymbols, cls: ClassSymbol): Pick<TableCode, 'relations' | 'deletes'> {
  const all = LINKED.get(symbols) ?? [];
  if (!all.length) return {};
  const above = ancestors(cls);
  const relations = all.flatMap(({ child, parent, code, validate }) => (validate && above.includes(child) ? [{ ...code, cls: parent.index }] : []));
  const deletes = all.flatMap(({ child, parent, code, rule }) => (rule && above.includes(parent) ? [{ ...code, cls: child.index, rule }] : []));
  return { ...(relations.length ? { relations } : {}), ...(deletes.length ? { deletes } : {}) };
}
