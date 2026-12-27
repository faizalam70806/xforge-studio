// Extensions of tables and forms: Loan.Fleet adds to the table Loan. The engine and Synchronize get the table or form with everything that belongs to it,
// and what is wrong with a part goes back to the object that it comes from.

import type { Problem, Source } from './engine-files.ts';
import type { ObjectFile, Path } from './object-file.ts';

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
  const extensions = sources.filter((s) => s.file.kind.endsWith('Extension'));
  if (!extensions.length) return { sources, problems: [], home: (p) => p };
  const places = new Map<string, { id: string; path: Path }>();
  const of = (name: string, kind: string): Source[] => extensions.filter((s) => s.file.kind === kind && targetOf(s.name).toLowerCase() === name.toLowerCase());
  const problems: Problem[] = [];
  const whole = sources.map((source): Source => {
    const added = source.file.kind === 'AxForm' ? of(source.name, 'AxFormExtension') : [];
    if (added.length) {
      const { file, from, lost } = source.file.withControls(added.map((s) => s.file));
      const idOf = (f: ObjectFile): string => added.find((s) => s.file === f)?.id ?? source.id;
      for (const [path, place] of from) places.set(`${source.id} ${path}`, { id: idOf(place.file), path: place.path });
      problems.push(...lost.map((l): Problem => ({ id: idOf(l.file), path: l.path, tag: l.tag, message: `The form ${source.name} has no control ${l.name}.` })));
      return { ...source, file };
    }
    const own = source.file.kind === 'AxTable' ? of(source.name, 'AxTableExtension') : [];
    if (!own.length) return source;
    for (const tag of TABLE_PARTS) {
      let at = source.file.list('', tag).length;
      for (const { id, file } of own) for (const path of file.list('', tag)) places.set(`${source.id} ${tag}/${at++}`, { id, path });
    }
    return { ...source, file: source.file.plus(own.map((s) => s.file), TABLE_PARTS) };
  });
  for (const { id, name, file } of extensions) {
    const [kind, word] = file.kind === 'AxFormExtension' ? ['AxForm', 'form'] : ['AxTable', 'table'];
    if (sources.some((s) => s.file.kind === kind && s.name.toLowerCase() === targetOf(name).toLowerCase())) continue;
    problems.push({ id, path: '', tag: 'Name', message: `The ${word} ${targetOf(name)} does not exist in this solution. An extension of a ${word} that comes with ${word === 'table' ? 'XFORGE or with ' : ''}Dynamics 365 is not supported yet.` });
  }
  return {
    sources: whole, problems,
    home: (problem) => {
      const control = places.get(`${problem.id} ${problem.path}`);
      if (control) return { ...problem, ...control };
      const [, part, rest] = /^(\w+\/\d+)(.*)$/.exec(problem.path ?? '') ?? [];
      const place = part && places.get(`${problem.id} ${part}`);
      return place ? { ...problem, id: place.id, path: place.path + rest } : problem;
    },
  };
}
