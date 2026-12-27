// What the Properties window shows for each thing that somebody can choose.

import { EXTENDED, typeName } from '../engine/types.ts';
import { choicesOf, enumElements, helpOf, kindName, NO_EFFECT, spaced, titleOf } from './design.ts';
import type { DataTypes } from './engine-files.ts';
import type { ObjectFile, Path } from './object-file.ts';
import type { Project, Solution } from './solution.ts';
import { ENUMS } from './system-objects.ts';
import type { PropertyRow, PropertySheet } from './ui/properties.ts';

export interface NodeOf {
  id: string;
  path: Path;
  file: ObjectFile;
  solution: Solution | undefined;
  types: DataTypes;
  /** Without it, nobody can change the node. */
  set?: (tag: string, value: string) => string | undefined;
}

/** The properties of an object, or of a node of its design. */
export function nodeSheet({ id, path, file, solution, types, set }: NodeOf): PropertySheet | undefined {
  const shape = file.shapeOf(path);
  if (!shape) return undefined;
  const method = shape.what === 'method' ? file.methodNames[Number(path.split('/')[1])] : undefined;
  const type = file.typeOf(path);
  const { known, others } = file.properties(path);
  const rows = known.map((p): PropertyRow => {
    const written = file.written(path, p.tag);
    return {
      tag: p.tag, name: spaced(p.tag), value: file.value(path, p.tag), help: helpOf(p), isReadOnly: !set, isNumber: p.input === 'number',
      choices: choicesOf(solution, types, file, path, p), isSet: written !== undefined && written !== '' && written !== p.standard,
    };
  });
  if (method !== undefined) rows.push({ tag: 'Name', name: 'Name', value: method, isReadOnly: true, help: 'The name of the method. Change it in the code.' });
  if (type && shape.what !== 'index') rows.splice(rows[0]?.tag === 'Name' ? 1 : rows.length, 0, { tag: 'i:type', name: 'Type', value: kindName(type), isReadOnly: true, help: 'What kind it is. It stays as it was made: for another kind, make a new one.' });
  for (const tag of others) rows.push({ tag, name: spaced(tag), value: file.written(path, tag) ?? '', isReadOnly: true, isSet: true, help: `Studio does not know this one, and keeps it as it is. ${NO_EFFECT}` });
  return { id: `${id}/${path}`, title: method ?? titleOf(file, path), what: shape.what, rows, set: (tag, value) => set?.(tag, value) };
}

export function solutionSheet(solution: Solution, rename: (name: string) => string | undefined): PropertySheet {
  const { info } = solution;
  return {
    id: info.id, title: info.name, what: 'solution',
    rows: [
      { tag: 'Name', name: 'Name', value: info.name, help: 'The name of the solution. The exported .zip gets it too.' },
      { tag: 'startup', name: 'Startup Project', value: solution.project(info.startup)!.name, help: 'The project whose class runs when you press Start.', choices: { values: info.projects.map((p) => p.name) } },
    ],
    set: (tag, value) => (tag === 'Name' ? rename(value) : void solution.setInfo({ startup: info.projects.find((p) => p.name === value)!.id })),
  };
}

export function projectSheet(solution: Solution, project: Project, set: (values: Partial<Omit<Project, 'id'>>) => string | undefined): PropertySheet {
  const classes = solution.of(project.id).filter((o) => o.kind === 'AxClass');
  return {
    id: project.id, title: project.name, what: 'project',
    rows: [
      { tag: 'Name', name: 'Name', value: project.name, help: 'The name of the project in this solution.' },
      { tag: 'Model', name: 'Model', value: project.model, help: 'The part of F&O that the objects belong to. The exported files go into a folder with this name.' },
      { tag: 'Startup', name: 'Startup Object', value: solution.get(project.startup)?.name ?? '', help: 'The class that Start runs. Without one, Start takes the open class, or the only one with a main method.', choices: { values: ['', ...classes.map((o) => o.name)] } },
    ],
    set: (tag, value) => set(tag === 'Name' ? { name: value } : tag === 'Model' ? { model: value } : { startup: classes.find((o) => o.name === value)?.id }),
  };
}

/** Something that has no design to open, such as a class of the system. The id is its name, with its kind in front. */
export function systemSheet(id: string): PropertySheet {
  const [, kind, name] = /^(?:(\w+):)?(?:.*\/)?(.*)$/.exec(id)!;
  const row = (title: string, value: string, help: string): PropertyRow => ({ tag: title, name: title, value, help, isReadOnly: true });
  const rows = [row('Name', name, 'The name, as the code writes it.')];
  let what = 'folder';
  if (kind === 'enum' && ENUMS.includes(name)) {
    what = 'base enum';
    rows.push(row('Elements', enumElements(name).join(', '), `The elements of the enum, such as ${name}::${enumElements(name)[0]}.`));
  } else if (kind === 'edt') {
    what = 'data type';
    const type = EXTENDED.find((t) => t.name === name)?.type;
    if (type) rows.push(row('Type', typeName(type), 'What a value is made of. The number is the length of a text.'));
  } else if (kind === 'class') {
    what = 'class of the system';
    rows[0].help = 'Your code can use this class. Type its name in the code editor to see its methods.';
  } else if (kind === 'reference') {
    what = 'comes with XFORGE';
    rows[0].help = 'What the project can use without having it. The Application Explorer shows what is in it.';
  } else rows[0].help = 'All objects of this kind: your own ones, in bold, and those that come with XFORGE.';
  return { id, title: name, what, rows, set: () => undefined };
}
