// A solution: its projects and their objects. It keeps what somebody has changed, so that Undo can bring it back.

import { APART } from './security.ts';
import { practiceNames } from './system-objects.ts';
import type { Source } from './engine-files.ts';
import { DesignProblem, ObjectFile, type ObjectKind } from './object-file.ts';

export interface Project {
  id: string;
  name: string;
  /** The model whose folder the files go to. */
  model: string;
  /** The class that Start runs. */
  startup?: string;
}

export interface StoredSolution {
  id: string;
  kind: 'Solution';
  name: string;
  projects: Project[];
  /** The project that Start looks at. */
  startup: string;
  /** When somebody has opened it last. */
  opened: number;
}

export interface StoredObject {
  id: string;
  solution: string;
  project: string;
  /** File: something in the folder of a model that Studio keeps and does not open. */
  kind: ObjectKind | 'File';
  name: string;
  xml: string;
  /** The text of the code editor, while it cannot go into the XML. */
  draft?: string;
  /** Where the file stands in its .zip, when that is another place than usual. */
  path?: string;
  bytes?: Uint8Array<ArrayBuffer>;
}

export type Stored = StoredSolution | StoredObject;
export interface Change {
  put: Stored[];
  remove: string[];
}

interface Step {
  changes: { before?: StoredObject; after?: StoredObject }[];
  info?: { before: StoredSolution; after: StoredSolution };
}

export const newId = (): string => crypto.randomUUID();
export const isObject = (stored: Stored): stored is StoredObject => stored.kind !== 'Solution';

export const newSolution = (name: string, model = modelName(name)): StoredSolution => {
  const project: Project = { id: newId(), name, model };
  return { id: newId(), kind: 'Solution', name, projects: [project], startup: project.id, opened: Date.now() };
};

/** A model is a folder, so its name has only letters and digits. */
export const modelName = (name: string): string => name.replace(/[^\w]+/g, '').replace(/^(?=\d|$)/, 'Model') || 'Model';

export class Solution {
  info: StoredSolution;
  readonly objects: Map<string, StoredObject>;
  /** Gets each change. isRemote: another tab has made it, so nobody has to store it. */
  onChange: (change: Change, isRemote: boolean) => void = () => undefined;
  private readonly read = new Map<string, { xml: string; file: ObjectFile }>();
  private done: Step[] = [];
  private undone: Step[] = [];

  constructor(info: StoredSolution, objects: StoredObject[]) {
    this.info = info;
    this.objects = new Map(objects.map((o) => [o.id, o]));
  }

  // ---- reading

  get(id: string | undefined): StoredObject | undefined {
    return id === undefined ? undefined : this.objects.get(id);
  }

  project(id: string): Project | undefined {
    return this.info.projects.find((p) => p.id === id);
  }

  /** The objects of a project, by type and name. */
  of(project: string): StoredObject[] {
    return [...this.objects.values()].filter((o) => o.project === project).sort((a, b) => a.name.localeCompare(b.name, 'en'));
  }

  /** The object as nodes and properties. Only for reading: edit changes it. */
  file(id: string): ObjectFile | undefined {
    const object = this.objects.get(id);
    if (!object || object.kind === 'File') return undefined;
    let known = this.read.get(id);
    if (known?.xml !== object.xml) {
      const file = ObjectFile.read(object.xml);
      if (!file) return undefined;
      this.read.set(id, (known = { xml: object.xml, file }));
    }
    return known!.file;
  }

  codeOf(id: string): string {
    const object = this.objects.get(id);
    return object?.draft ?? (this.file(id)?.hasCode ? this.file(id)!.code : '');
  }

  /** What the engine gets. */
  get sources(): Source[] {
    return [...this.objects.values()].flatMap(({ id, name, draft }) => {
      const file = this.file(id);
      return file ? [{ id, name, file, draft }] : [];
    });
  }

  /** The label files in English, which the engine reads too. */
  get labels(): { id: string; name: string; text: string }[] {
    return [...this.objects.values()].flatMap(({ id, bytes, name }) => {
      const label = /^(\w+)\.en-us\.label\.txt$/i.exec(name)?.[1];
      return label && bytes ? [{ id, name: label, text: new TextDecoder().decode(bytes) }] : [];
    });
  }

  find(name: string): StoredObject | undefined {
    // The code has no word for a menu item or a role alone, so one can have the name of a form.
    return [...this.objects.values()].find((o) => o.kind !== 'File' && !APART.has(o.kind) && o.name.toLowerCase() === name.toLowerCase());
  }

  /** Code calls all objects by their names, so each name can be there only once. */
  demandFree(name: string, kind: ObjectKind | 'File', except?: string): void {
    const isApart = APART.has(kind);
    const same = isApart ? [...this.objects.values()].find((o) => o.kind === kind && o.name.toLowerCase() === name.toLowerCase()) : this.find(name);
    if (same && same.id !== except) throw new DesignProblem(`The solution has an object with the name ${same.name} already.`);
    if (!isApart && practiceNames.has(name.toLowerCase())) throw new DesignProblem(`${name} comes with XFORGE. Choose another name.`);
  }

  // ---- changing

  add(project: string, file: ObjectFile): StoredObject {
    this.demandFree(file.name, file.kind);
    const after: StoredObject = { id: newId(), solution: this.info.id, project, kind: file.kind, name: file.name, xml: file.xml };
    this.apply({ changes: [{ after }] });
    return after;
  }

  /** Changes the design of an object. Nothing happens when the change throws. */
  edit<T>(id: string, change: (file: ObjectFile) => T): T {
    const before = this.objects.get(id)!;
    const file = ObjectFile.read(before.xml)!;
    const result = change(file);
    if (file.xml !== before.xml) this.apply({ changes: [{ before, after: { ...before, xml: file.xml } }] });
    return result;
  }

  /** Takes over what somebody types. Gives back why the text cannot go into the XML yet: until then it stays beside it. */
  setCode(id: string, text: string): string | undefined {
    const before = this.objects.get(id);
    const file = before && ObjectFile.read(before.xml);
    if (!file?.hasCode) return undefined;
    const problem = file.setCode(text);
    const { draft: _, ...rest } = before!;
    // The code editor has its own Undo, so this is no step.
    const after: StoredObject = { ...rest, xml: problem ? before!.xml : file.xml, ...(problem || file.code !== text ? { draft: text } : {}) };
    if (after.xml !== before!.xml || after.draft !== before!.draft) this.put([after]);
    return problem;
  }

  rename(id: string, name: string): void {
    const before = this.objects.get(id)!;
    if (name === before.name) return;
    this.demandFree(name, before.kind, id);
    const file = ObjectFile.read(before.xml)!;
    file.rename(name);
    const { path: _, draft, ...rest } = before;
    if (draft !== undefined) throw new DesignProblem(`Solve the mistakes in the code of ${before.name} first.`);
    this.apply({ changes: [{ before, after: { ...rest, name: file.name, xml: file.xml } }] });
  }

  remove(id: string): void {
    const before = this.objects.get(id);
    if (before) this.apply({ changes: [{ before }] });
  }

  addProject(name: string, model: string): Project {
    this.demandProject(name);
    const project: Project = { id: newId(), name, model };
    this.setInfo({ projects: [...this.info.projects, project] });
    return project;
  }

  private demandProject(name: string, except?: string): void {
    if (!/^[\w][\w .-]*$/.test(name)) throw new DesignProblem('Give the project a name with letters, digits, blanks, dots and _.');
    if (this.info.projects.some((p) => p.id !== except && p.name.toLowerCase() === name.toLowerCase())) throw new DesignProblem(`The solution has a project with the name ${name} already.`);
  }

  setProject(id: string, values: Partial<Omit<Project, 'id'>>): void {
    if (values.name !== undefined) this.demandProject(values.name, id);
    if (values.model !== undefined && !/^[A-Za-z_]\w*$/.test(values.model)) throw new DesignProblem('The name of a model has only letters, digits and _.');
    this.setInfo({ projects: this.info.projects.map((p) => (p.id === id ? { ...p, ...values } : p)) });
  }

  removeProject(id: string): void {
    const projects = this.info.projects.filter((p) => p.id !== id);
    if (!projects.length) throw new DesignProblem('A solution needs a project.');
    const after = { ...this.info, projects, startup: this.info.startup === id ? projects[0].id : this.info.startup };
    this.apply({ changes: this.of(id).map((before) => ({ before })), info: { before: this.info, after } });
  }

  setInfo(values: Partial<Pick<StoredSolution, 'name' | 'projects' | 'startup'>>): void {
    this.apply({ changes: [], info: { before: this.info, after: { ...this.info, ...values } } });
  }

  // ---- steps

  get canUndo(): boolean {
    return this.done.length > 0;
  }

  get canRedo(): boolean {
    return this.undone.length > 0;
  }

  private apply(step: Step): void {
    this.done.push(step);
    if (this.done.length > 200) this.done.shift();
    this.undone = [];
    this.go(step, false);
  }

  /** Gives back the objects that have changed. */
  undo(): string[] {
    const step = this.done.pop();
    if (!step) return [];
    this.undone.push(step);
    return this.go(step, true);
  }

  redo(): string[] {
    const step = this.undone.pop();
    if (!step) return [];
    this.done.push(step);
    return this.go(step, false);
  }

  private go({ changes, info }: Step, isBack: boolean): string[] {
    const put: Stored[] = [];
    const remove: string[] = [];
    for (const change of changes) {
      const [from, to] = isBack ? [change.after, change.before] : [change.before, change.after];
      if (to) put.push(this.withCodeOfNow(from, to));
      else if (from) remove.push(from.id);
    }
    if (info) put.push(isBack ? info.before : info.after);
    this.put(put, remove);
    return [...put, ...remove].map((x) => (typeof x === 'string' ? x : x.id));
  }

  /** The code that somebody has typed since that step stays. */
  private withCodeOfNow(from: StoredObject | undefined, to: StoredObject): StoredObject {
    const now = this.objects.get(to.id);
    if (!now || !from || now.xml === from.xml || now.name !== to.name) return to;
    const file = ObjectFile.read(to.xml)!;
    const code = this.codeOf(to.id);
    const { draft: _, ...rest } = to;
    const problem = file.hasCode ? file.setCode(code) : undefined;
    return { ...rest, xml: file.xml, ...(problem || (file.hasCode && file.code !== code) ? { draft: code } : {}) };
  }

  private put(put: Stored[], remove: string[] = []): void {
    this.take({ put, remove }, false);
  }

  /** Takes over a change, from here or from another tab. */
  take({ put, remove }: Change, isRemote: boolean): void {
    const mine = put.filter((x) => (isObject(x) ? x.solution : x.id) === this.info.id);
    const gone = remove.filter((id) => this.objects.has(id));
    for (const x of mine) {
      if (isObject(x)) this.objects.set(x.id, x);
      else this.info = x;
    }
    for (const id of gone) {
      this.objects.delete(id);
      this.read.delete(id);
    }
    if (mine.length || gone.length) this.onChange({ put: mine, remove: gone }, isRemote);
  }
}
