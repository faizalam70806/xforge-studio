// The Properties window: what the chosen node says about itself, and one plain sentence about the property somebody stands on.

import { h } from '../../ui/dom.ts';

export interface PropertyRow {
  tag: string;
  name: string;
  value: string;
  help: string;
  /** What one can choose from. isOpen: other texts are fine too. */
  choices?: { values: string[]; isOpen?: boolean };
  isReadOnly?: boolean;
  isNumber?: boolean;
  /** The file says something here, so it is not the usual value. */
  isSet?: boolean;
}

export interface PropertySheet {
  /** Stays the same while the same node is chosen. */
  id: string;
  title: string;
  what: string;
  rows: PropertyRow[];
  /** Gives back why the value does not work. */
  set(tag: string, value: string): string | undefined;
}

export class Properties {
  readonly element: HTMLElement;
  private readonly head = h('div', { class: 'props-head' });
  private readonly list = h('div', { class: 'props-list', role: 'group', 'aria-label': 'Properties of the chosen node' });
  private readonly helpName = h('strong');
  private readonly helpText = h('span');
  private readonly help = h('div', { class: 'props-help', role: 'status' }, this.helpName, this.helpText);
  private sheet: PropertySheet | undefined;
  /** The lines of the sheet. They stay while they look the same, so that a click on the next field finds it. */
  private lines: { look: string; element: HTMLElement; use(row: PropertyRow): void }[] = [];
  /** The property that somebody stood on last, so that the next field begins there too. */
  private current = 'Name';

  constructor() {
    this.element = h('section', { class: 'props', 'aria-label': 'Properties' }, h('h2', { class: 'part-title' }, 'Properties'), this.head, this.list, this.help);
  }

  show(sheet: PropertySheet | undefined): void {
    const input = document.activeElement instanceof HTMLElement && this.list.contains(document.activeElement) ? document.activeElement : undefined;
    const isSame = sheet !== undefined && this.sheet?.id === sheet.id;
    const { scrollTop } = this.list;
    this.sheet = sheet;
    this.head.replaceChildren(...(sheet ? [h('strong', {}, sheet.title), h('span', {}, sheet.what)] : [h('span', {}, 'Choose something in one of the trees.')]));
    const old = isSame ? this.lines : [];
    this.lines = (sheet?.rows ?? []).map((row, i) => {
      const look = JSON.stringify([i, row.tag, row.name, row.choices, row.isReadOnly, row.isNumber]);
      const line = old.find((l) => l.look === look) ?? { look, ...this.row(row, i) };
      line.use(row);
      return line;
    });
    const isNew = this.lines.length !== this.list.children.length || this.lines.some(({ element }, i) => this.list.children[i] !== element);
    if (isNew) this.list.replaceChildren(...this.lines.map((l) => l.element));
    this.list.scrollTop = isSame ? scrollTop : 0;
    const row = sheet?.rows.find((r) => r.tag === this.current) ?? sheet?.rows[0];
    this.explain(row);
    if (input && isSame && isNew) this.control(this.current)?.focus({ preventScroll: true });
  }

  /** Goes to a property. Without a name, to the one from before. */
  focus(tag = this.current): void {
    const control = this.control(tag) ?? this.list.querySelector<HTMLElement>('input, select');
    control?.focus();
    if (control instanceof HTMLInputElement) control.select();
  }

  private control(tag: string): HTMLElement | null {
    return this.list.querySelector<HTMLElement>(`[data-tag="${CSS.escape(tag)}"]`);
  }

  private explain(row: PropertyRow | undefined, problem?: string): void {
    this.help.classList.toggle('problem', problem !== undefined);
    this.helpName.textContent = row?.name ?? '';
    this.helpText.textContent = problem ?? row?.help ?? '';
  }

  private row(row: PropertyRow, at: number): { element: HTMLElement; use(row: PropertyRow): void } {
    const id = `prop-${at}`;
    const { tag, choices, isReadOnly } = row;
    const isClosed = choices && !choices.isOpen && !isReadOnly;
    const control = isClosed
      ? h('select', { id, 'data-tag': tag }, ...choices.values.map((v) => h('option', { value: v }, v)))
      : h('input', { id, 'data-tag': tag, readonly: isReadOnly, spellcheck: 'false', autocomplete: 'off', inputmode: row.isNumber ? 'numeric' : undefined, list: choices && !isReadOnly ? `${id}-choices` : undefined });
    /** What the file says. */
    let written = '';
    const commit = (): void => {
      if (control.value === written || isReadOnly) return;
      const problem = this.sheet?.set(tag, control.value);
      control.toggleAttribute('aria-invalid', problem !== undefined);
      if (problem) this.explain(row, problem);
    };
    control.addEventListener('focus', () => {
      this.current = tag;
      if (!control.hasAttribute('aria-invalid')) this.explain(row);
    });
    control.addEventListener('change', commit);
    control.addEventListener('blur', () => {
      if (!control.hasAttribute('aria-invalid')) return;
      control.value = written;
      control.removeAttribute('aria-invalid');
    });
    control.addEventListener('keydown', (e) => {
      const { key } = e as KeyboardEvent;
      if (key === 'Enter') commit();
      else if (key === 'Escape') {
        control.value = written;
        control.removeAttribute('aria-invalid');
        this.explain(row);
      } else if ((key === 'ArrowDown' || key === 'ArrowUp') && !choices) {
        const all = [...this.list.querySelectorAll<HTMLElement>('[data-tag]')];
        all[all.indexOf(control) + (key === 'ArrowDown' ? 1 : -1)]?.focus();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    });
    const element = h(
      'div',
      { class: 'prop', onpointerdown: (e: PointerEvent) => e.target !== control && (setTimeout(() => control.focus())) },
      h('label', { for: id, title: row.name }, row.name),
      control,
      !isClosed && choices && !isReadOnly ? h('datalist', { id: `${id}-choices` }, ...choices.values.map((v) => h('option', { value: v }))) : undefined,
    );
    const use = (now: PropertyRow): void => {
      row = now;
      element.classList.toggle('is-set', Boolean(now.isSet));
      // The file can write yes for Yes, or a value that no list has.
      const known = isClosed ? choices.values.find((v) => v.toLowerCase() === now.value.toLowerCase()) : undefined;
      if (isClosed && known === undefined && ![...(control as HTMLSelectElement).options].some((o) => o.value === now.value)) control.prepend(h('option', { value: now.value }, now.value));
      const value = known ?? now.value;
      // Somebody can be typing in this field while something else changes.
      if (value === written && control === document.activeElement) return;
      written = value;
      control.value = value;
    };
    return { element, use };
  }
}
