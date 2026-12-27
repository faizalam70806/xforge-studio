// A tree for the Application Explorer, the Solution Explorer and the design of an object.
// Everything works with the mouse and with the keyboard: the arrows, Enter, F2, Delete, and the menu key.

import { h, icon, iconButton, type IconName } from '../../ui/dom.ts';
import { showMenu, showMenuAt, type MenuEntry } from '../../ui/overlay.ts';

export interface TreeNode {
  /** Different from all others in the tree, also after it was drawn again. */
  id: string;
  text: string;
  icon?: IconName;
  /** A few quiet words behind the text. */
  note?: string;
  title?: string;
  isStrong?: boolean;
  /** How many errors are in it. */
  errors?: number;
  /** What is inside. A node with this can open, even when nothing is in it yet. */
  children?: () => TreeNode[];
}

export interface TreeHost {
  label: string;
  expanded: Set<string>;
  roots(): TreeNode[];
  /** Somebody stands on a node now. */
  chosen(node: TreeNode): void;
  /** Enter, or two clicks. False: the node opens or closes in the tree. */
  open(node: TreeNode): boolean;
  menu(node: TreeNode): MenuEntry[];
  canRename?(node: TreeNode): boolean;
  /** Gives back why the name does not work. */
  rename?(node: TreeNode, name: string): string | undefined;
  remove?(node: TreeNode): void;
  /** The open nodes have changed. */
  viewChanged(): void;
  /** What to say when there is nothing. */
  empty?(): HTMLElement | string;
}

export class Tree {
  readonly element: HTMLElement;
  private readonly host: TreeHost;
  private nodes = new Map<string, { node: TreeNode; parent?: string; level: number }>();
  /** The rows stay the same elements, or a click that also ends some typing would go nowhere. */
  private rows = new Map<string, { element: HTMLElement; look: string }>();
  private selected: string | undefined;
  private renaming: string | undefined;
  private typed = '';
  private typedAt = 0;

  constructor(host: TreeHost) {
    this.host = host;
    this.element = h('div', { class: 'tree', role: 'tree', 'aria-label': host.label });
    this.element.addEventListener('keydown', (e) => this.key(e));
  }

  get chosen(): TreeNode | undefined {
    return this.selected === undefined ? undefined : this.nodes.get(this.selected)?.node;
  }

  // ---- drawing

  render(): void {
    const { host, element } = this;
    // A name that somebody is typing must not go away because something else has changed.
    if (this.renaming !== undefined) return;
    const hadFocus = element.contains(document.activeElement);
    const order = [...this.nodes.keys()];
    this.nodes = new Map();
    const rows: HTMLElement[] = [];
    const draw = (list: TreeNode[], level: number, parent?: string): void => {
      list.forEach((node, i) => {
        this.nodes.set(node.id, { node, parent, level });
        rows.push(this.row(node, level, i + 1, list.length));
        if (node.children && host.expanded.has(node.id)) draw(node.children(), level + 1, node.id);
      });
    };
    draw(host.roots(), 1);
    if (this.selected !== undefined && !this.nodes.has(this.selected)) this.selected = this.near(order);
    const { scrollTop } = element;
    for (const id of [...this.rows.keys()]) if (!this.nodes.has(id)) this.rows.delete(id);
    if (rows.length) {
      const wanted = new Set<ChildNode>(rows);
      for (const child of [...element.childNodes]) if (!wanted.has(child)) child.remove();
      rows.forEach((row, i) => element.childNodes[i] === row || element.insertBefore(row, element.childNodes[i] ?? null));
    } else element.replaceChildren(host.empty?.() ?? '');
    element.scrollTop = scrollTop;
    this.mark();
    if (hadFocus && !element.contains(document.activeElement)) this.rowOf(this.selected)?.focus({ preventScroll: true });
  }

  /** The node was deleted. What stood beside it, or around it, comes next. */
  private near(order: string[]): string | undefined {
    const at = order.indexOf(this.selected!);
    for (const id of [...order.slice(at + 1, at + 2), ...order.slice(0, Math.max(0, at)).reverse(), ...order.slice(at + 1)]) if (this.nodes.has(id)) return id;
    return undefined;
  }

  private row(node: TreeNode, level: number, at: number, size: number): HTMLElement {
    const { host } = this;
    const { id, text, note, errors = 0, title } = node;
    const known = this.rows.get(id);
    const isOpen = node.children && host.expanded.has(id);
    const hasMenu = host.menu(node).length > 0;
    const look = JSON.stringify([level, at, size, text, note, node.icon, title, node.isStrong, errors, isOpen, hasMenu]);
    if (known?.look === look) return known.element;
    const row = known?.element ?? this.emptyRow(id);
    this.rows.set(id, { element: row, look });
    row.className = `row${node.isStrong ? ' strong' : ''}${errors ? ' has-errors' : ''}`;
    row.style.setProperty('--level', String(level - 1));
    const attributes = { 'aria-level': level, 'aria-posinset': at, 'aria-setsize': size, 'aria-expanded': isOpen, title };
    for (const [name, value] of Object.entries(attributes)) {
      if (value === undefined) row.removeAttribute(name);
      else row.setAttribute(name, String(value));
    }
    row.replaceChildren(
      h('span', { class: 'twist' }, node.children && icon('chevron')),
      node.icon ? icon(node.icon) : '',
      h('span', { class: 'row-name' }, text, note ? h('span', { class: 'row-note' }, note) : undefined),
      errors > 0 ? h('span', { class: 'count', title: errors === 1 ? '1 error' : `${errors} errors` }, String(errors)) : '',
    );
    if (hasMenu) {
      const more = iconButton('more', `More for ${text}`, (e) => (this.choose(id), showMenuAt(host.menu(this.nodes.get(id)!.node), e.currentTarget as Element)), 'row-more');
      more.tabIndex = -1;
      row.append(more);
    }
    return row;
  }

  private emptyRow(id: string): HTMLElement {
    let isTouch = false;
    return h('div', {
      role: 'treeitem', tabindex: -1, 'data-id': id,
      onclick: (e: MouseEvent) => {
        isTouch = (e as PointerEvent).pointerType === 'touch';
        if ((e.target as Element).closest('input')) return;
        this.choose(id);
        if (e.detail < 2 && (e.target as Element).closest('.twist')) this.toggle(id);
        // A finger opens with one touch, as on every phone.
        else if (isTouch && e.detail < 2 && !(e.target as Element).closest('.row-more')) this.open(id);
      },
      ondblclick: (e: MouseEvent) => isTouch || (e.target as Element).closest('.twist, .row-more, input') || this.open(id),
      oncontextmenu: (e: MouseEvent) => {
        e.preventDefault();
        this.choose(id);
        this.showMenu(id, e);
      },
    });
  }

  private rowOf(id: string | undefined): HTMLElement | undefined {
    return id === undefined ? undefined : this.rows.get(id)?.element;
  }

  private mark(): void {
    const rows = [...this.element.querySelectorAll<HTMLElement>('.row')];
    const at = Math.max(0, rows.findIndex((row) => row.dataset.id === this.selected));
    rows.forEach((row, i) => {
      const isChosen = row.dataset.id === this.selected;
      row.classList.toggle('active', isChosen);
      row.setAttribute('aria-selected', String(isChosen));
      row.tabIndex = i === at ? 0 : -1;
    });
  }

  // ---- moving

  /** Goes to a node. isSilent: nobody has to show its properties. */
  choose(id: string, options: { focus?: boolean; isSilent?: boolean } = {}): void {
    const { focus = true, isSilent = false } = options;
    const found = this.nodes.get(id);
    if (!found) return;
    this.selected = id;
    this.mark();
    const row = this.rowOf(id);
    if (focus) row?.focus();
    row?.scrollIntoView({ block: 'nearest' });
    if (!isSilent) this.host.chosen(found.node);
  }

  /** Opens all that is around a node, and goes to it. */
  reveal(id: string, around: string[], options: { focus?: boolean; isSilent?: boolean } = {}): void {
    for (const one of around) this.host.expanded.add(one);
    this.host.viewChanged();
    this.render();
    this.choose(id, options);
  }

  focus(): void {
    (this.rowOf(this.selected) ?? this.element.querySelector<HTMLElement>('.row'))?.focus();
  }

  private open(id: string): void {
    const node = this.nodes.get(id)?.node;
    if (node && !this.host.open(node)) this.toggle(id);
  }

  private toggle(id: string, isOpen = !this.host.expanded.has(id)): void {
    if (!this.nodes.get(id)?.node.children) return;
    if (isOpen) this.host.expanded.add(id);
    else this.host.expanded.delete(id);
    this.host.viewChanged();
    this.render();
  }

  private showMenu(id: string, at?: MouseEvent): void {
    const entries = this.host.menu(this.nodes.get(id)!.node);
    if (!entries.length) return;
    // The menu key has no place of its own, so the menu comes at the row.
    if (at && (at.clientX || at.clientY) && at.button === 2) return showMenu(entries, at.clientX, at.clientY);
    const box = this.rowOf(id)!.querySelector('.row-name')!.getBoundingClientRect();
    showMenu(entries, box.left, box.bottom + 2);
  }

  private key(e: KeyboardEvent): void {
    if ((e.target as Element).closest('input')) return;
    const id = this.selected ?? this.element.querySelector<HTMLElement>('.row')?.dataset.id;
    const found = id === undefined ? undefined : this.nodes.get(id);
    if (!found || id === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
    const { node, parent } = found;
    const ids = [...this.nodes.keys()];
    const at = ids.indexOf(id);
    const isOpen = this.host.expanded.has(id);
    const go = (to: string | undefined): void => void (to !== undefined && this.choose(to));
    if (e.key === 'ArrowDown') go(ids[at + 1]);
    else if (e.key === 'ArrowUp') go(ids[at - 1]);
    else if (e.key === 'Home') go(ids[0]);
    else if (e.key === 'End') go(ids.at(-1));
    else if (e.key === 'ArrowRight') {
      if (node.children && !isOpen) this.toggle(id, true);
      else if (node.children && this.nodes.get(ids[at + 1])?.parent === id) go(ids[at + 1]);
    } else if (e.key === 'ArrowLeft') {
      if (node.children && isOpen) this.toggle(id, false);
      else go(parent);
    } else if (e.key === 'Enter') this.open(id);
    else if (e.key === ' ') this.choose(id);
    else if (e.key === 'F2') this.startRename(id);
    else if (e.key === 'Delete' && this.host.remove) this.host.remove(node);
    else if (e.key === 'F10' && e.shiftKey) this.showMenu(id);
    // The browser makes a contextmenu event out of the menu key. Not every one does.
    else if (e.key === 'ContextMenu') this.showMenu(id);
    else if (e.key.length === 1 && /\S/.test(e.key)) go(this.byLetters(e.key, ids, at));
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  /** Typing goes to the next node that begins like that. */
  private byLetters(letter: string, ids: string[], at: number): string | undefined {
    const now = performance.now();
    this.typed = now - this.typedAt < 700 ? this.typed + letter.toLowerCase() : letter.toLowerCase();
    this.typedAt = now;
    const from = this.typed.length > 1 ? at : at + 1;
    return [...ids.slice(from), ...ids.slice(0, from)].find((id) => this.nodes.get(id)!.node.text.toLowerCase().startsWith(this.typed));
  }

  // ---- a new name

  startRename(id = this.selected): void {
    const node = id === undefined ? undefined : this.nodes.get(id)?.node;
    if (!node || !this.host.canRename?.(node)) return;
    const row = this.rowOf(id)!;
    const input = h('input', { class: 'name-input', value: node.text, 'aria-label': `New name for ${node.text}`, spellcheck: 'false', autocomplete: 'off' });
    const problem = h('span', { class: 'name-problem', role: 'alert' });
    this.renaming = id;
    // After that, the row is drawn again in any case.
    this.rows.get(id!)!.look = '';
    row.classList.add('editing');
    row.querySelector('.row-name')!.replaceChildren(input, problem);
    const end = (isDone: boolean): void => {
      if (this.renaming === undefined) return;
      const name = input.value.trim();
      const reason = isDone && name !== node.text ? this.host.rename!(node, name) : undefined;
      if (reason) return void (problem.textContent = reason);
      this.renaming = undefined;
      this.render();
      this.rowOf(this.selected)?.focus();
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') end(true);
      else if (e.key === 'Escape') end(false);
      else return;
      e.preventDefault();
    });
    input.addEventListener('blur', () => {
      if (this.renaming === undefined) return;
      const reason = input.value.trim() !== node.text ? this.host.rename!(node, input.value.trim()) : undefined;
      // Whoever goes away with a name that does not work keeps the old one.
      this.renaming = undefined;
      if (reason) problem.textContent = reason;
      this.render();
    });
    input.focus();
    input.select();
  }
}
