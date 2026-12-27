// The dialogs of Studio: a few fields with a check, the list of new items, and a question with two answers.

import { h, icon, type IconName } from '../../ui/dom.ts';

export interface DialogField {
  key: string;
  label: string;
  value: string;
  help?: string;
  choices?: { value: string; label: string }[];
}

/** Why something does not work, or what comes next: while the dialog is open, nothing behind it can have the focus. */
export type Answer = string | (() => void) | undefined;

interface FormOptions {
  title: string;
  text?: string;
  fields: DialogField[];
  confirm: string;
  done(values: Record<string, string>): Answer;
  /** Somebody types. */
  typed?(values: Record<string, string>, key: string, set: (key: string, value: string) => void): void;
  /** What stands above the fields. */
  above?: HTMLElement;
  /** Enter says yes at once. Without it and without a field, Enter means Cancel. */
  isUsual?: boolean;
}

export function askForm(options: FormOptions): void {
  const { title, text, fields, confirm, above } = options;
  const controls = new Map(fields.map((field) => [field.key, field.choices
    ? h('select', {}, ...field.choices.map(({ value, label }) => h('option', { value, selected: value === field.value }, label)))
    : h('input', { value: field.value, spellcheck: 'false', autocomplete: 'off' })]));
  const values = (): Record<string, string> => Object.fromEntries([...controls].map(([key, c]) => [key, c.value.trim()]));
  const problem = h('p', { class: 'dialog-problem', role: 'alert' });
  const form = h(
    'form',
    { method: 'dialog' },
    h('h2', {}, title),
    text !== undefined && h('p', {}, text),
    above,
    ...fields.map(({ key, label, help }) => h('label', { class: 'question-field' }, h('span', {}, label), controls.get(key)!, help !== undefined && h('small', {}, help))),
    problem,
    h('div', { class: 'dialog-buttons' }, h('button', { type: 'button', class: 'key', onclick: () => dialog.close() }, 'Cancel'), h('button', { type: 'submit', class: 'key strong' }, confirm)),
  );
  const dialog = h('dialog', { class: 'dialog studio-dialog', 'aria-label': title }, form);
  for (const [key, control] of controls) control.addEventListener('input', () => {
    problem.textContent = '';
    options.typed?.(values(), key, (other, value) => (controls.get(other)!.value = value));
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const answer = options.done(values());
    if (typeof answer !== 'string') {
      dialog.close();
      return answer?.();
    }
    problem.textContent = answer;
    [...controls.values()][0]?.focus();
  });
  // Enter is the answer in a list too. The space bar opens it.
  form.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !(e.target instanceof HTMLSelectElement)) return;
    e.preventDefault();
    form.requestSubmit();
  });
  // The browser gives the focus back to what had it before.
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  const first = [...controls.values()][0];
  if (options.isUsual) form.querySelector<HTMLElement>('.strong')!.focus();
  else if (above === undefined) first?.focus();
  if (first instanceof HTMLInputElement) first.select();
}

export interface NewItem {
  label: string;
  help: string;
  icon: IconName;
  /** What the first one is called, without its number. */
  name: string;
}

/** Add New Item: what to make, and its name. */
export function askNewItem<T extends NewItem>(items: T[], freeName: (start: string) => string, add: (item: T, name: string) => Answer): void {
  let chosen = items[0];
  let isTyped = false;
  const help = h('p', { class: 'new-help', role: 'status' }, chosen.help);
  let setName: ((name: string) => void) | undefined;
  const choose = (item: T): void => {
    chosen = item;
    help.textContent = item.help;
    if (!isTyped) setName?.(freeName(item.name));
  };
  const list = h('div', { class: 'new-items', role: 'radiogroup', 'aria-label': 'What to add' }, ...items.map((item, i) =>
    h('label', {}, h('input', { type: 'radio', name: 'new-item', checked: i === 0, onchange: () => choose(item) }), icon(item.icon), h('span', {}, item.label))));
  askForm({
    title: 'Add New Item',
    above: h('div', {}, list, help),
    fields: [{ key: 'name', label: 'Name', value: freeName(chosen.name) }],
    confirm: 'Add',
    typed: () => (isTyped = true),
    done: ({ name }) => add(chosen, name),
  });
  const input = document.querySelector<HTMLInputElement>('.studio-dialog .question-field input')!;
  setName = (name) => (input.value = name);
  list.addEventListener('dblclick', () => document.querySelector<HTMLFormElement>('.studio-dialog form')!.requestSubmit());
  // Enter in the list goes on to the name.
  list.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    input.focus();
    input.select();
  });
  list.querySelector('input')!.focus();
}

export function confirmStep(title: string, text: string, confirm: string, run: () => void): void {
  askForm({ title, text, fields: [], confirm, done: () => run });
}
