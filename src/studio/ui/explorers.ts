// The Solution Explorer and the Application Explorer.

import { SYSTEM_CLASSES } from '../../engine/builtins.ts';
import { WRITTEN_CLASSES } from '../../engine/system/files.ts';
import { EXTENDED, typeName } from '../../engine/types.ts';
import { h, icon, iconButton, type IconName } from '../../ui/dom.ts';
import type { MenuEntry } from '../../ui/overlay.ts';
import { count } from '../archive.ts';
import type { Project, Solution, StoredObject } from '../solution.ts';
import { EDTS, ENUMS, TABLES } from '../system-objects.ts';
import { Tree, type TreeNode } from './tree.ts';

const OBJECT_ICONS: Record<StoredObject['kind'], IconName> = { AxTable: 'table', AxEdt: 'type', AxEnum: 'enum', AxClass: 'class', AxForm: 'form', AxMenuItemDisplay: 'link', AxTableExtension: 'table', AxFormExtension: 'form', AxQuery: 'view', AxSecurityRole: 'key', AxSecurityDuty: 'key', AxSecurityPrivilege: 'key', File: 'text' };

export interface SolutionHost {
  solution(): Solution | undefined;
  expanded: Set<string>;
  errors(id: string): number;
  viewChanged(): void;
  chosen(): void;
  open(object: StoredObject): void;
  solutionMenu(): MenuEntry[];
  projectMenu(project: Project): MenuEntry[];
  objectMenu(object: StoredObject): MenuEntry[];
  /** solution, or the id of a project or an object. Gives back why the name does not work. */
  rename(id: string, name: string): string | undefined;
  remove(id: string): void;
  newSolution(): void;
}

export class SolutionExplorer {
  readonly element: HTMLElement;
  private readonly host: SolutionHost;
  private readonly tree: Tree;

  constructor(host: SolutionHost) {
    this.host = host;
    const objectOf = (id: string): StoredObject | undefined => host.solution()?.get(id);
    this.tree = new Tree({
      label: 'Solution Explorer',
      expanded: host.expanded,
      roots: () => this.roots(),
      chosen: () => host.chosen(),
      open: ({ id }) => {
        const object = objectOf(id);
        if (object) host.open(object);
        return object !== undefined;
      },
      menu: ({ id }) => {
        const project = host.solution()?.project(id);
        const object = objectOf(id);
        return id === 'solution' ? host.solutionMenu() : project ? host.projectMenu(project) : object ? host.objectMenu(object) : [];
      },
      canRename: ({ id }) => id === 'solution' || host.solution()?.project(id) !== undefined || ![undefined, 'File'].includes(objectOf(id)?.kind),
      rename: ({ id }, name) => host.rename(id, name),
      remove: ({ id }) => host.remove(id),
      viewChanged: () => host.viewChanged(),
      empty: () => h('div', { class: 'tree-empty' }, h('p', {}, 'No solution is open.'), h('button', { type: 'button', class: 'key small', onclick: () => host.newSolution() }, icon('plus'), 'New solution')),
    });
    this.element = h('section', { class: 'solution-explorer', 'aria-label': 'Solution Explorer' }, h('h2', { class: 'part-title' }, 'Solution Explorer'), this.tree.element);
  }

  private roots(): TreeNode[] {
    const { host } = this;
    const solution = host.solution();
    if (!solution) return [];
    const { name, projects, startup } = solution.info;
    const ofProject = (project: Project): TreeNode => {
      const objects = solution.of(project.id);
      return {
        id: project.id, text: project.name, note: `(${project.model})`, icon: 'project', isStrong: project.id === startup,
        title: `Project ${project.name}, model ${project.model}${project.id === startup ? '. Start looks here' : ''}`,
        errors: host.expanded.has(project.id) ? 0 : objects.reduce((n, o) => n + host.errors(o.id), 0),
        children: () => [
          {
            id: `reference:${project.id}/References`, text: 'References', icon: 'book', title: 'What the project can use without having it',
            children: () => ['Practice tables', 'Data types and enums of the system', 'Classes of the system'].map((text) => ({ id: `reference:${project.id}/${text}`, text, icon: 'files' })),
          },
          ...objects.map((o): TreeNode => ({ id: o.id, text: o.name, icon: OBJECT_ICONS[o.kind], errors: host.errors(o.id), isStrong: project.startup === o.id, title: project.startup === o.id ? 'Start runs this one' : undefined })),
        ],
      };
    };
    return [{ id: 'solution', text: `Solution ${name}`, note: `(${count(projects.length, 'project')})`, icon: 'files', children: () => projects.map(ofProject) }];
  }

  render(): void {
    this.tree.render();
  }

  get chosen(): string | undefined {
    return this.tree.chosen?.id;
  }

  /** The project that somebody stands in. */
  get projectId(): string | undefined {
    const id = this.chosen;
    const solution = this.host.solution();
    if (id === undefined || !solution) return undefined;
    return solution.project(id)?.id ?? solution.get(id)?.project ?? solution.info.projects.find((p) => id.includes(p.id))?.id;
  }

  choose(id: string, isSilent = false): void {
    const solution = this.host.solution();
    const project = solution?.get(id)?.project;
    if (project === undefined && !solution?.project(id)) return;
    this.tree.reveal(id, ['solution', ...(project === undefined ? [] : [project])], { focus: false, isSilent });
  }

  startRename(): void {
    this.tree.startRename();
  }

  focus(): void {
    this.tree.focus();
  }
}

export interface ApplicationHost {
  solution(): Solution | undefined;
  expanded: Set<string>;
  viewChanged(): void;
  chosen(): void;
  /** The id of an own object, or @ and the name of a practice table. */
  open(id: string): void;
  menu(id: string): MenuEntry[];
  close(): void;
}

/** All objects by their type: those of the solution, and those that come with XFORGE. */
export class ApplicationExplorer {
  readonly element: HTMLElement;
  private readonly host: ApplicationHost;
  private readonly tree: Tree;
  private readonly search = h('input', { type: 'search', placeholder: 'Search all objects', 'aria-label': 'Search all objects', oninput: () => this.render() });

  constructor(host: ApplicationHost) {
    this.host = host;
    const canOpen = (id: string): boolean => id.startsWith('@') || (host.solution()?.get(id) ?? undefined) !== undefined;
    this.tree = new Tree({
      label: 'Application Explorer',
      expanded: host.expanded,
      roots: () => this.roots(),
      chosen: () => host.chosen(),
      open: ({ id }) => {
        if (!canOpen(id)) return false;
        host.open(id);
        return true;
      },
      menu: ({ id }) => (canOpen(id) ? host.menu(id) : []),
      viewChanged: () => host.viewChanged(),
      empty: () => h('p', { class: 'tree-empty' }, 'No object has this name.'),
    });
    this.search.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'Enter') this.tree.focus();
      else if (e.key === 'Escape') {
        this.search.value = '';
        this.render();
      } else return;
      e.preventDefault();
    });
    this.element = h(
      'section',
      { class: 'application-explorer', 'aria-label': 'Application Explorer' },
      h('h2', { class: 'part-title' }, 'Application Explorer', iconButton('close', 'Close the Application Explorer', () => host.close())),
      h('div', { class: 'search' }, icon('search'), this.search),
      this.tree.element,
    );
  }

  private groups(): { text: string; nodes: TreeNode[] }[] {
    const own = (kind: StoredObject['kind']): TreeNode[] =>
      [...(this.host.solution()?.objects.values() ?? [])].filter((o) => o.kind === kind).map((o) => ({ id: o.id, text: o.name, icon: OBJECT_ICONS[kind], isStrong: true }));
    const system = (names: string[], prefix: string, sign: IconName, note?: (name: string) => string): TreeNode[] => names.map((name) => ({ id: prefix + name, text: name, icon: sign, note: note?.(name) }));
    const types = new Map(EXTENDED.map((t) => [t.name, typeName(t.type)]));
    const classes = [...new Set([...SYSTEM_CLASSES.values(), ...WRITTEN_CLASSES.values()])];
    return [
      { text: 'Base Enums', nodes: [...own('AxEnum'), ...system(ENUMS, 'enum:', 'enum')] },
      { text: 'Classes', nodes: [...own('AxClass'), ...system(classes, 'class:', 'class')] },
      { text: 'Display Menu Items', nodes: own('AxMenuItemDisplay') },
      { text: 'Extended Data Types', nodes: [...own('AxEdt'), ...system(EDTS, 'edt:', 'type', (name) => types.get(name) ?? '')] },
      ...(own('AxFormExtension').length ? [{ text: 'Form Extensions', nodes: own('AxFormExtension') }] : []),
      { text: 'Forms', nodes: own('AxForm') },
      { text: 'Queries', nodes: own('AxQuery') },
      { text: 'Security Duties', nodes: own('AxSecurityDuty') },
      { text: 'Security Privileges', nodes: own('AxSecurityPrivilege') },
      { text: 'Security Roles', nodes: own('AxSecurityRole') },
      ...(own('AxTableExtension').length ? [{ text: 'Table Extensions', nodes: own('AxTableExtension') }] : []),
      { text: 'Tables', nodes: [...own('AxTable'), ...system(TABLES, '@', 'table')] },
    ].map(({ text, nodes }) => ({ text, nodes: nodes.sort((a, b) => a.text.localeCompare(b.text, 'en')) }));
  }

  private roots(): TreeNode[] {
    const wanted = this.search.value.trim().toLowerCase();
    if (!wanted) return this.groups().map(({ text, nodes }) => ({ id: `group:${text}`, text, icon: 'folder', note: String(nodes.length), children: () => nodes }));
    // What begins with the words comes first.
    const rank = (node: TreeNode): number => (node.text.toLowerCase().startsWith(wanted) ? 0 : 1);
    return this.groups().flatMap(({ nodes }) => nodes).filter((n) => n.text.toLowerCase().includes(wanted)).sort((a, b) => rank(a) - rank(b) || a.text.localeCompare(b.text, 'en')).slice(0, 300);
  }

  render(): void {
    this.tree.render();
  }

  get chosen(): string | undefined {
    const id = this.tree.chosen?.id;
    return id?.startsWith('group:') ? undefined : id;
  }

  focus(): void {
    this.search.focus();
  }
}
