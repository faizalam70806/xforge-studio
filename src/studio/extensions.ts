// Extensions of tables: Loan.Fleet adds to the table Loan. The engine and Synchronize get the table with everything that belongs to it,
// and what is wrong with a part goes back to the object that it comes from.

import type { Problem, Source } from './engine-files.ts';
import type { Path } from './object-file.ts';

export const TABLE_PARTS = ['Fields', 'FieldGroups', 'Indexes', 'Relations'];

/** Loan.Fleet: Loan. */
export const targetOf = (name: string): string => name.split('.')[0];

export interface Whole {
  /** The same objects, but each table has the parts of its extensions behind its own. */
  sources: Source[];
  problems: Problem[];
  /** Where a problem belongs. */
  home(problem: Problem): Problem;
}

export function withExtensions(sources: Source[]): Whole {
  const extensions = sources.filter((s) => s.file.kind === 'AxTableExtension');
  if (!extensions.length) return { sources, problems: [], home: (p) => p };
  const places = new Map<string, { id: string; path: Path }>();
  const of = (name: string): Source[] => extensions.filter((s) => targetOf(s.name).toLowerCase() === name.toLowerCase());
  const whole = sources.map((source): Source => {
    const own = source.file.kind === 'AxTable' ? of(source.name) : [];
    if (!own.length) return source;
    for (const tag of TABLE_PARTS) {
      let at = source.file.list('', tag).length;
      for (const { id, file } of own) for (const path of file.list('', tag)) places.set(`${source.id} ${tag}/${at++}`, { id, path });
    }
    return { ...source, file: source.file.plus(own.map((s) => s.file), TABLE_PARTS) };
  });
  const tables = new Set(sources.filter((s) => s.file.kind === 'AxTable').map((s) => s.name.toLowerCase()));
  const problems = extensions.filter((s) => !tables.has(targetOf(s.name).toLowerCase())).map((s): Problem => ({
    id: s.id, path: '', tag: 'Name', message: `The table ${targetOf(s.name)} does not exist in this solution. An extension of a table that comes with XFORGE or with Dynamics 365 is not supported yet.`,
  }));
  return {
    sources: whole, problems,
    home: (problem) => {
      const [, part, rest] = /^(\w+\/\d+)(.*)$/.exec(problem.path ?? '') ?? [];
      const place = part && places.get(`${problem.id} ${part}`);
      return place ? { ...problem, id: place.id, path: place.path + rest } : problem;
    },
  };
}
