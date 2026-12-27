// The Output window: what Build and Start have done, line by line.

import { h } from '../../ui/dom.ts';

export class Output {
  readonly element = h('div', { class: 'output', role: 'log' });

  constructor() {
    this.clear();
  }

  clear(): void {
    this.element.replaceChildren(h('p', { class: 'panel-empty' }, 'Build, Synchronize and Start write here what they do.'));
  }

  start(): void {
    this.element.replaceChildren();
  }

  line(text: string, kind: 'head' | 'error' | 'good' | 'sql' | 'plain' = 'plain'): void {
    this.element.querySelector('.panel-empty')?.remove();
    this.element.append(h('p', { class: `output-${kind}` }, text));
    this.element.parentElement!.scrollTop = this.element.scrollHeight;
  }
}
