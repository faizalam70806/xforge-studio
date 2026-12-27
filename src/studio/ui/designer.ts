// The design of one object as a tree: the tab "CustLoanTable [Design]".

import { h, type IconName } from '../../ui/dom.ts';
import type { MenuEntry } from '../../ui/overlay.ts';
import type { Problem } from '../engine-files.ts';
import { around, designOf, type DesignNode } from '../design.ts';
import { DesignProblem, listOf, parentOf, type ObjectFile, type Path } from '../object-file.ts';
import type { Access } from '../security.ts';
import type { New } from '../shapes.ts';
import { Tree, type TreeNode } from './tree.ts';

export interface DesignerHost {
  file(): ObjectFile | undefined;
  isReadOnly: boolean;
  problems(): Problem[];
  /** For a role, a duty or a privilege: what it opens. */
  access(): Access[] | undefined;
  /** Changes the object. Nothing comes back when that did not work, and somebody has read why. */
  edit<T>(change: (file: ObjectFile) => T): T | undefined;
  /** Throws a DesignProblem when the name does not work. */
  rename(path: Path, name: string): void;
  viewCode(method?: string): void;
  newMethod(): void;
  /** Puts the code of an event handler on the clipboard. */
  copy(code: string): void;
  /** Goes to the Properties window, to this property. */
  properties(tag?: string): void;
  /** Another node, or something new about the same one. */
  chosen(): void;
  expanded: Set<string>;
  viewChanged(): void;
}

/** The icon of an entry says to which list it belongs. */
const ICONS: Record<string, IconName> = {
  AxTable: 'table', AxEdt: 'type', AxEnum: 'enum', AxClass: 'class', AxForm: 'form', AxMenuItemDisplay: 'link', AxTableExtension: 'table', AxFormExtension: 'form', AxQuery: 'view', AxSecurityRole: 'key', AxSecurityDuty: 'key', AxSecurityPrivilege: 'key', EntryPoints: 'link', Duties: 'key', Privileges: 'key', Grant: 'check', Ranges: 'element', FormControl: 'element', DataSources: 'table', Design: 'form', Controls: 'element', Fields: 'field', FieldGroups: 'group', Indexes: 'key', Relations: 'relation', Constraints: 'link', EnumValues: 'element', Methods: 'method', TableReferences: 'relation', Events: 'event',
};
/** These lists have an order that counts, so their entries can move. */
const SORTED = new Set(['EnumValues', 'Fields']);

export class Designer {
  readonly element: HTMLElement;
  private readonly host: DesignerHost;
  private readonly tree: Tree;
  /** The nodes of the last drawing, by their keys. */
  private nodes = new Map<string, DesignNode>();
  private readonly id: string;

  constructor(id: string, host: DesignerHost) {
    this.id = id;
    this.host = host;
    this.tree = new Tree({
      label: 'Design',
      expanded: host.expanded,
      roots: () => this.roots(),
      chosen: () => host.chosen(),
      open: (node) => this.open(this.nodeOf(node)),
      menu: (node) => this.menu(this.nodeOf(node)),
      canRename: (node) => this.canRename(this.nodeOf(node)),
      rename: (node, name) => this.rename(this.nodeOf(node), name),
      remove: (node) => this.remove(this.nodeOf(node)),
      viewChanged: () => host.viewChanged(),
    });
    this.element = h('div', { class: 'designer' }, host.isReadOnly && h('p', { class: 'designer-note' }, 'This object comes with XFORGE. You can look at it and use it, and it stays as it is.'), this.tree.element);
    host.expanded.add(this.treeId(''));
    this.render();
    this.tree.choose(this.treeId(''), { focus: false, isSilent: true });
  }

  private treeId = (key: string): string => `${this.id}/${key}`;
  private nodeOf = (node: TreeNode): DesignNode => this.nodes.get(node.id)!;

  render(): void {
    this.tree.render();
  }

  private roots(): TreeNode[] {
    const file = this.host.file();
    this.nodes = new Map();
    if (!file) return [];
    const convert = (node: DesignNode): TreeNode => {
      const id = this.treeId(node.key);
      this.nodes.set(id, node);
      const children = node.children?.map(convert);
      const isEmptyList = node.list !== undefined && !children?.length;
      const sign = node.key === '' ? file.kind : node.key.includes('#Events/') ? 'Events' : node.path === undefined ? undefined : listOf(node.path);
      return {
        id, text: node.text, note: node.note, title: node.help, errors: node.errors, isStrong: node.key === '',
        icon: sign === undefined ? 'folder' : (ICONS[sign] ?? 'field'),
        children: isEmptyList || !children ? undefined : () => children,
      };
    };
    return [convert(designOf(file, this.host.problems(), this.host.access()))];
  }

  /** The path of the chosen entry, or its list. */
  get chosen(): DesignNode | undefined {
    const node = this.tree.chosen;
    return node && this.nodes.get(node.id);
  }

  focus(): void {
    this.tree.focus();
  }

  /** Goes to an entry and opens all around it. */
  reveal(key: Path, options: { focus?: boolean } = {}): void {
    const root = this.nodes.get(this.treeId(''));
    const file = this.host.file();
    if (!root || !file) return;
    const outside = around(designOf(file), key);
    if (outside) this.tree.reveal(this.treeId(key), outside.map(this.treeId), options);
  }

  // ---- what one can do with a node

  private open(node: DesignNode): boolean {
    if (node.handler) {
      this.host.copy(node.handler);
      return true;
    }
    if (node.method === undefined) return false;
    this.host.viewCode(node.method);
    return true;
  }

  private canRename({ key, path, method }: DesignNode): boolean {
    const file = this.host.file();
    if (this.host.isReadOnly || !file || path === undefined || method !== undefined) return false;
    return key === '' || file.shapeOf(path)?.title === 'Name' && listOf(path) !== 'Constraints';
  }

  private rename({ path }: DesignNode, name: string): string | undefined {
    try {
      this.host.rename(path!, name);
      return undefined;
    } catch (e) {
      if (e instanceof DesignProblem) return e.message;
      throw e;
    }
  }

  startRename(): void {
    this.tree.startRename();
  }

  /** Removes the chosen entry. */
  removeChosen(): void {
    if (this.chosen) this.remove(this.chosen);
  }

  private remove({ path, method }: DesignNode): void {
    if (this.host.isReadOnly || !path || method !== undefined) return;
    this.host.edit((file) => file.removeAt(path));
  }

  private add(path: Path, tag: string, kind: New): void {
    const made = this.host.edit((file) => {
      const number = tag === 'EnumValues' ? file.nextValue() : 0;
      const own = file.addTo(path, tag, kind);
      if (number > 0) file.set(own, 'Value', String(number));
      return own;
    });
    if (made === undefined) return;
    this.reveal(made);
    // First its name, then all the rest in the Properties window.
    if (kind.name) this.tree.startRename();
    else this.host.properties(this.host.file()!.properties(made).known[0]?.tag);
  }

  private menu(node: DesignNode): MenuEntry[] {
    const { host } = this;
    const file = host.file();
    if (!file) return [];
    const { path, list, method, key } = node;
    const look: MenuEntry = { label: 'Properties', keys: 'F4', isApart: true, run: () => host.properties() };
    if (method !== undefined) return [{ label: 'View code', icon: 'class', keys: 'Enter', run: () => host.viewCode(method) }];
    if (node.handler) return [{ label: 'Copy event handler method', icon: 'class', keys: 'Enter', run: () => host.copy(node.handler!) }];
    const entries: MenuEntry[] = [];
    if (!host.isReadOnly) {
      const place = list ?? (path === undefined ? undefined : { path, tag: file.shapeOf(path)?.isDirect ? file.shapeOf(path)!.lists[0].tag : '' });
      if (list?.tag === 'Methods') entries.push({ label: 'New Method', icon: 'plus', run: () => host.newMethod() });
      for (const kind of (place && file.listShape(place.path, place.tag)?.news) ?? []) entries.push({ label: `New ${kind.label}`, icon: 'plus', run: () => this.add(place!.path, place!.tag, kind) });
    }
    if ((key === '' || list?.tag === 'Methods') && file.hasCode) entries.push({ label: 'View code', icon: 'class', keys: 'F7', run: () => host.viewCode() });
    if (path === undefined) return entries;
    if (!host.isReadOnly && path) {
      const all = file.list(parentOf(path), listOf(path));
      const move = (by: 1 | -1): void => {
        const to = host.edit((f) => f.move(path, by));
        if (to !== undefined) this.reveal(to);
      };
      if (SORTED.has(listOf(path))) {
        if (path !== all[0]) entries.push({ label: 'Move up', isApart: entries.length > 0, run: () => move(-1) });
        if (path !== all.at(-1)) entries.push({ label: 'Move down', isApart: entries.length > 0 && path === all[0], run: () => move(1) });
      }
      if (this.canRename(node)) entries.push({ label: 'Rename', keys: 'F2', isApart: true, run: () => this.tree.startRename() });
      entries.push({ label: 'Delete', icon: 'bin', keys: 'Del', run: () => this.remove(node) });
    }
    if (key === '' && this.canRename(node)) entries.push({ label: 'Rename', keys: 'F2', isApart: true, run: () => this.tree.startRename() });
    return [...entries, { ...look, isApart: key !== '' && entries.length > 0 }];
  }
}
