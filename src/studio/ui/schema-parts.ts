// Small pieces that the pages and the map of the schema explorer share.

import { h } from '../../ui/dom.ts';
import { colourLine, XPP_GRAMMAR } from '../../ui/grammar.ts';
import { copyButton } from '../../ui/panel.ts';
import type { KnownTable } from '../joins.ts';

/** A long name can go on in the next line where a new word begins. */
export const words = (name: string): Node[] => name.split(/(?<=[a-z0-9])(?=[A-Z])/).flatMap((word, i) => [...(i ? [h('wbr')] : []), document.createTextNode(word)]);

/** Says that a table can be used here. */
export const badge = (known?: KnownTable): HTMLElement | undefined =>
  known && h('span', { class: `schema-badge${known.id ? ' is-own' : ''}`, title: known.id ? 'A table of your solution' : 'A practice table: it comes with XFORGE and has rows' }, known.id ? 'Yours' : 'Practice');

export interface Select {
  /** What the select is for, such as the name of the other table. */
  label: string;
  /** The name of the class that would hold it. */
  name: string;
  text: string;
}

/** X++ in colours, with a key to copy it, and one to make a class of it. */
export function selectBox(selects: Select[], add: ((select: Select) => void) | undefined): HTMLElement {
  let chosen = selects[0];
  const code = h('code');
  const names = h('div', { class: 'schema-joins', role: 'group', 'aria-label': 'Join with' }, ...(selects.length > 1 ? selects : []).map((s) => h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => show(s) }, s.label)));
  const show = (select: Select): void => {
    chosen = select;
    selects.forEach((s, i) => names.children[i]?.setAttribute('aria-pressed', String(s === select)));
    let state = 'root';
    code.replaceChildren(...select.text.split('\n').flatMap((line) => {
      const read = colourLine(XPP_GRAMMAR, line, state);
      state = read.state;
      return [...read.pieces.map(({ text, kind }) => (kind ? h('span', { class: `c-${kind}` }, text) : text)), '\n'];
    }));
  };
  show(chosen);
  return h(
    'div', { class: 'schema-select' },
    selects.length > 1 && names,
    h('pre', { tabindex: 0, 'aria-label': 'X++ select' }, code),
    h('div', { class: 'schema-keys' },
      add && h('button', { type: 'button', class: 'key small strong', title: 'Makes a runnable class with this select in your solution', onclick: () => add(chosen) }, 'Add as a class'),
      copyButton('Copy', 'Copies the X++ select', () => chosen.text)),
  );
}
