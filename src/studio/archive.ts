// A solution as a .zip file: the XML files in the folders of a model, and one small file that says which project has which object.

import { writeModel, type FoFile } from '../store/fo-files.ts';
import type { Entry } from '../store/zip.ts';
import { ObjectFile } from './object-file.ts';
import { modelName, newId, newSolution, type Project, type Solution, type StoredObject, type StoredSolution } from './solution.ts';

/** Without an object of F&O in it. */
export class ImportProblem extends Error {}

export interface Imported {
  info: StoredSolution;
  objects: StoredObject[];
  /** What did not come along, in plain words. */
  left: string[];
}

const LIST = 'xforge-solution.json';
const NOTE = 'READ ME.txt';
const TEXT = `These files come from XFORGE Studio, a learning tool. It is not Microsoft's compiler and not affiliated with Microsoft.
Each .xml file has the form that Visual Studio writes for an object of Dynamics 365 F&O.

To use them in F&O:
1. Copy the folders AxClass, AxEdt, AxEnum, AxForm, AxFormExtension, AxMenuItemDisplay, AxQuery, AxSecurityDuty, AxSecurityPrivilege, AxSecurityRole, AxTable and AxTableExtension into the folder of your own model.
2. In Visual Studio, refresh the models, add the objects to your project, build it and synchronize the database.

To open them in XFORGE Studio again, choose File, Import, and take the whole .zip file.
${LIST} is only for XFORGE Studio. It says which project has which object.
`;

interface Listed {
  format: 1;
  name: string;
  startup: string;
  projects: { name: string; model: string; startup?: string; files: string[]; drafts?: Record<string, string> }[];
}

const usualPath = (model: string, { kind, name }: Pick<StoredObject, 'kind' | 'name'>): string => `${model}/${model}/${kind}/${name}.xml`;

/** The files of the whole solution, or of one project. */
export function exportSolution(solution: Solution, only?: string): Entry[] {
  const { info } = solution;
  const bytesOf = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text);
  const entries: Entry[] = [];
  const projects = info.projects.filter((p) => only === undefined || p.id === only).map((project): Listed['projects'][number] => {
    const objects = solution.of(project.id).map((o) => ({ ...o, path: o.path ?? usualPath(project.model, o) })).sort((a, b) => (a.path < b.path ? -1 : 1));
    for (const { path, bytes, xml } of objects) entries.push({ path, bytes: bytes ?? bytesOf(xml) });
    const drafts = objects.flatMap(({ path, draft }) => (draft === undefined ? [] : [[path, draft]]));
    const startup = objects.find((o) => o.id === project.startup)?.path;
    return { name: project.name, model: project.model, ...(startup ? { startup } : {}), files: objects.map((o) => o.path), ...(drafts.length ? { drafts: Object.fromEntries(drafts) } : {}) };
  });
  const first = projects.some((p) => p.name === solution.project(info.startup)?.name) ? solution.project(info.startup)!.name : projects[0].name;
  const list: Listed = { format: 1, name: only === undefined ? info.name : projects[0].name, startup: first, projects };
  return [{ path: LIST, bytes: bytesOf(`${JSON.stringify(list, null, 2)}\n`) }, { path: NOTE, bytes: bytesOf(TEXT) }, ...entries];
}

const textOf = (bytes: Uint8Array): string | undefined => {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return undefined;
  }
};

function readList(entries: Entry[]): { list: Listed; folder: string } | undefined {
  const found = entries.find(({ path }) => path === LIST || path.endsWith(`/${LIST}`));
  try {
    const list = found && (JSON.parse(textOf(found.bytes) ?? '') as Listed);
    return list?.format === 1 && Array.isArray(list.projects) && list.projects.length ? { list, folder: found!.path.slice(0, -LIST.length) } : undefined;
  } catch {
    return undefined;
  }
}

/** Makes a solution out of the files of a .zip, from Studio or from the folder of a model. */
export function importSolution(entries: Entry[], fallback: string): Imported {
  const known = readList(entries);
  const files = known ? entries.map((e) => ({ ...e, path: e.path.slice(known.folder.length) })) : entries;
  const list: Listed = known?.list ?? modelsOf(files, fallback);
  const info = newSolution(String(list.name || fallback));
  const objects: StoredObject[] = [];
  const byPath = new Map(files.map((e) => [e.path, e.bytes]));
  const lost: string[] = [];
  info.projects = list.projects.map(({ name, model, files: paths, startup, drafts }): Project => {
    const project: Project = { id: newId(), name: String(name), model: modelName(String(model)) };
    for (const path of paths) {
      const bytes = byPath.get(path);
      if (!bytes) {
        lost.push(path);
        continue;
      }
      byPath.delete(path);
      const xml = /\.xml$/i.test(path) ? textOf(bytes) : undefined;
      const file = xml === undefined ? undefined : ObjectFile.read(xml);
      const base = { id: newId(), solution: info.id, project: project.id };
      const object: StoredObject = file ? { ...base, kind: file.kind, name: file.name, xml: xml! } : { ...base, kind: 'File', name: path.split('/').at(-1)!, xml: '', bytes };
      const draft = drafts?.[path];
      if (typeof draft === 'string') object.draft = draft;
      if (path !== usualPath(project.model, object)) object.path = path;
      if (path === startup) project.startup = object.id;
      objects.push(object);
    }
    return project;
  });
  info.startup = (info.projects.find((p) => p.name === list.startup) ?? info.projects[0]).id;
  if (!objects.some((o) => o.kind !== 'File')) throw new ImportProblem('This .zip file has no table, data type, enum or class of Dynamics 365 F&O.');
  const outside = [...byPath.keys()].filter((path) => path !== LIST && path !== NOTE);
  return {
    info,
    objects,
    left: [
      ...(lost.length ? [`${count(lost.length, 'file')} that the list of the solution names, but the .zip file does not have`] : []),
      ...(outside.length ? [`${count(outside.length, 'file')} outside of the folders of a model`] : []),
    ],
  };
}

export const count = (n: number, word: string): string => (n === 1 ? `one ${word}` : `${n.toLocaleString('en')} ${word}s`);

/** Each model of the files becomes a project. */
function modelsOf(files: Entry[], name: string): Listed {
  const models = new Map<string, { model: string; files: string[] }>();
  for (const { path } of files) {
    const parts = path.split('/');
    const at = parts.findIndex((part, i) => /^Ax[A-Z]/.test(part) && i < parts.length - 1);
    const isDescriptor = parts.at(-2) === 'Descriptor' && /\.xml$/i.test(path);
    if (at < 0 && !isDescriptor) continue;
    // A descriptor stands beside the folder of its model: Package/Descriptor/Model.xml.
    const folder = isDescriptor ? [...parts.slice(0, -2), parts.at(-1)!.replace(/\.xml$/i, '')] : parts.slice(0, at);
    const key = folder.join('/');
    const entry = models.get(key) ?? { model: folder.at(-1) ?? name, files: [] };
    entry.files.push(path);
    models.set(key, entry);
  }
  const names = new Set<string>();
  const projects = [...models.values()].filter((m) => m.files.some((f) => !/\/Descriptor\//.test(f))).map(({ model, files: own }) => {
    let free = model;
    for (let n = 2; names.has(free.toLowerCase()); n++) free = `${model} ${n}`;
    names.add(free.toLowerCase());
    return { name: free, model: modelName(model), files: own };
  });
  if (!projects.length) throw new ImportProblem('This .zip file has no table, data type, enum or class of Dynamics 365 F&O.');
  return { format: 1, name, startup: projects[0].name, projects };
}

/** Copies a project of the playground. Its files stay as they are. */
export function fromPlayground(name: string, files: FoFile[]): Imported {
  const info = newSolution(name);
  const [project] = info.projects;
  const { entries, left } = writeModel(project.model, files);
  const objects = entries.filter(({ path }) => !path.endsWith(`/${NOTE}`)).map(({ path, text }): StoredObject => {
    // F&O writes no empty line at the end of an object.
    const file = ObjectFile.read(text.trimEnd());
    const base = { id: newId(), solution: info.id, project: project.id };
    return file
      ? { ...base, kind: file.kind, name: file.name, xml: file.xml }
      : { ...base, kind: 'File', name: path.split('/').at(-1)!, xml: '', bytes: new TextEncoder().encode(text), path: `${project.model}/${path}` };
  });
  return { info, objects, left };
}
