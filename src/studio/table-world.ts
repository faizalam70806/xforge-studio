// All tables that the schema explorer knows: those of F&O, the practice tables and those of the open solution. Search, neighbours and paths.

import { conditionTexts, type Join, type KnownTable, type Step } from './joins.ts';
import type { FieldsFile, Table, Tables } from './schema.ts';

/** Almost every table points to it, because it has a DataAreaId. A path over it would say nothing. */
export const HUB = 'CompanyInfo';

export interface PathStep {
  from: string;
  to: string;
  /** True when "from" points to "to". */
  isForward: boolean;
  /** The joins between the two, when their fields are known. */
  joins: Join[];
}

export interface Hit {
  table: Table;
  known?: KnownTable;
}

/** Which of the texts fits, and how well: 0 is the best. */
function rank(query: string, name: string, label = ''): number | undefined {
  const joined = query.replace(/\s+/g, '');
  const lower = name.toLowerCase();
  if (lower === joined) return 0;
  if (lower.startsWith(joined)) return 1;
  for (let at = lower.indexOf(joined); at >= 0; at = lower.indexOf(joined, at + 1)) if (/[A-Z]/.test(name[at]) || /[^a-z]/i.test(name[at - 1])) return 2;
  const words = label.toLowerCase();
  const start = words.indexOf(query);
  if (start === 0 || (start > 0 && words[start - 1] === ' ')) return words === query ? 1 : 3;
  if (lower.includes(joined)) return 4;
  return start > 0 ? 5 : undefined;
}

/** The first word of a name: Sales of SalesLine. */
const familyOf = (name: string): string => /^[A-Z]*[a-z0-9]*/.exec(name)![0];

const cleaned = (query: string): string => query.trim().toLowerCase().replace(/\s+/g, ' ');

/** "Which tables have ItemId?" asks for a field. */
export const askedField = (query: string): string | undefined => /^(?:(?:which|what|all)\s+)?tables?\s+(?:that\s+)?(?:have|has|with|contain|containing)\s+(?:an?\s+|the\s+)?(?:field\s+)?(\w+)\s*\??$/i.exec(query.trim())?.[1];

export interface FieldHit {
  name: string;
  count: number;
}

export function searchFields({ names, counts }: FieldsFile, query: string): FieldHit[] {
  const wanted = cleaned(query);
  if (!wanted) return [];
  return names
    .map((name, i) => ({ name, count: counts[i], rank: rank(wanted, name) }))
    .filter((f) => f.rank !== undefined)
    .sort((a, b) => a.rank! - b.rank! || b.count - a.count)
    .map(({ name, count }) => ({ name, count }));
}

export class TableWorld {
  readonly tables: Tables;
  readonly known: Map<string, KnownTable>;

  constructor(tables: Tables, known: KnownTable[]) {
    this.tables = tables;
    this.known = new Map(known.map((t) => [t.name.toLowerCase(), t]));
  }

  get(name: string): Hit | undefined {
    const known = this.known.get(name.toLowerCase());
    const table = this.tables.get(name) ?? (known && { name: known.name, label: known.label, place: [] });
    return table && { table, known };
  }

  get isOwn(): (name: string) => boolean {
    return (name) => this.known.get(name.toLowerCase())?.id !== undefined;
  }

  /**
   * First those with known joins, then those that many others point to. One of the same family, such as SalesTable for SalesLine,
   * counts four times. CompanyInfo is the last one.
   */
  private important(from: string, names: Iterable<string>): string[] {
    const family = familyOf(from);
    const value = (name: string): number => {
      if (name === HUB) return -1;
      if (this.isOwn(name)) return 1e9;
      return (this.joins(from, name).length || this.joins(name, from).length ? 1e6 : 0) + this.tables.weight(name) * (familyOf(name) === family ? 4 : 1);
    };
    const values = new Map([...names].map((n) => [n, value(n)]));
    return [...values.keys()].sort((a, b) => values.get(b)! - values.get(a)!);
  }

  /** The tables that this one points to, the most important ones first. */
  targets(name: string): string[] {
    const own = this.known.get(name.toLowerCase())?.joins.map((j) => this.get(j.to)?.table.name).filter((n) => n !== undefined) ?? [];
    return this.important(name, new Set([...own, ...this.tables.targets(name)]));
  }

  /** The tables that point to this one. */
  pointing(name: string): string[] {
    const key = name.toLowerCase();
    const own = [...this.known.values()].filter((t) => t.joins.some((j) => j.to.toLowerCase() === key)).map((t) => this.get(t.name)!.table.name);
    return this.important(name, new Set([...own, ...this.tables.pointing(name)]));
  }

  /** What is known about the fields between two tables, in the direction from the first one to the second one. */
  joins(from: string, to: string): Join[] {
    if (!this.known.has(to.toLowerCase())) return [];
    return this.known.get(from.toLowerCase())?.joins.filter((j) => j.to.toLowerCase() === to.toLowerCase() && conditionTexts(j).length) ?? [];
  }

  search(query: string): Hit[] {
    const wanted = cleaned(query);
    if (!wanted) return [];
    const names = new Set([...this.known.values()].filter((t) => !this.tables.get(t.name)).map((t) => t.name));
    return [...[...names].map((n) => this.get(n)!.table), ...this.tables.all]
      .map((table) => ({ table, rank: rank(wanted, table.name, table.label), weight: this.isOwn(table.name) ? Infinity : this.tables.weight(table.name) }))
      .filter((t) => t.rank !== undefined)
      .sort((a, b) => a.rank! - b.rank! || (a.weight === b.weight ? 0 : b.weight - a.weight))
      .map(({ table }) => this.get(table.name)!);
  }

  /**
   * The shortest chains between two tables. Links count in both directions. Chains with a finished select come first,
   * then those that go one way only, then those over well-known tables. No chain goes over CompanyInfo, unless there is no other one.
   */
  paths(start: string, end: string, most = 20): PathStep[][] {
    const [a, b] = [this.get(start)?.table.name, this.get(end)?.table.name];
    if (!a || !b || a === b) return [];
    const found = this.chains(a, b, true);
    return (found.length ? found : this.chains(a, b, false)).slice(0, most).map((names) => names.slice(1).map((to, i) => this.step(names[i], to)));
  }

  private step(from: string, to: string): PathStep {
    const isForward = this.targets(from).includes(to);
    return { from, to, isForward, joins: isForward ? this.joins(from, to) : this.joins(to, from) };
  }

  private chains(start: string, end: string, isWithoutHub: boolean): string[][] {
    const near = new Map<string, string[]>();
    const around = (name: string): string[] => near.get(name) ?? near.set(name, [...new Set([...this.targets(name), ...this.pointing(name)])]).get(name)!;
    const distance = new Map([[start, 0]]);
    let layer = [start];
    while (layer.length && !distance.has(end)) {
      const next: string[] = [];
      for (const name of layer) {
        if (isWithoutHub && name === HUB && name !== start) continue;
        for (const other of around(name)) if (!distance.has(other)) distance.set(other, distance.get(name)! + 1), next.push(other);
      }
      layer = next;
    }
    if (!distance.has(end)) return [];
    // From the end back to the start, always one step nearer.
    let chains: string[][] = [[end]];
    for (let d = distance.get(end)! - 1; d >= 0; d--) {
      chains = chains.flatMap((chain) => around(chain[0]).filter((n) => distance.get(n) === d && !(isWithoutHub && n === HUB && n !== start)).map((n) => [n, ...chain])).slice(0, 5000);
    }
    const weight = (chain: string[]): number => chain.slice(1, -1).reduce((sum, name) => sum + this.tables.weight(name), 0);
    return chains
      .map((chain) => {
        const steps = chain.slice(1).map((to, i) => this.step(chain[i], to));
        return { chain, unknown: steps.filter((s) => !s.joins.length).length ? 1 : 0, turns: steps.filter((s, i) => i > 0 && s.isForward !== steps[i - 1].isForward).length, weight: weight(chain) };
      })
      .sort((x, y) => x.unknown - y.unknown || x.turns - y.turns || y.weight - x.weight)
      .map((c) => c.chain);
  }

  /** The steps of a chain for the select, when all of them are known. */
  stepsOf(path: PathStep[]): Step[] | undefined {
    return path.every((s) => s.joins.length) ? path.map((s) => ({ join: s.joins[0], isForward: s.isForward })) : undefined;
  }
}
