// The four themes, and the ways to change from one to another.

import { h } from './dom.ts';
import type { Theme } from './view-state.ts';

export const THEMES: { theme: Theme; name: string; sign: 'sun' | 'moon' | 'flame' | 'anchor' }[] = [
  { theme: 'light', name: 'White', sign: 'sun' }, { theme: 'dark', name: 'Dark', sign: 'moon' }, { theme: 'red', name: 'Red', sign: 'flame' }, { theme: 'navy', name: 'Navy', sign: 'anchor' },
];

export class Themes {
  readonly choice: HTMLElement;
  /** A phone has no room for the choice. There, one button goes from theme to theme. */
  readonly next: HTMLButtonElement;
  private readonly dark = matchMedia('(prefers-color-scheme: dark)');
  private readonly state: { theme: 'system' | Theme };
  private readonly store: () => void;
  private readonly used: (theme: Theme) => void;

  /** store: somebody has chosen. used: the editor needs the theme too. */
  constructor(state: { theme: 'system' | Theme }, store: () => void, used: (theme: Theme) => void) {
    this.state = state;
    this.store = store;
    this.used = used;
    this.choice = h('div', { class: 'themes', role: 'radiogroup', 'aria-label': 'Theme' }, ...THEMES.map(({ theme, name }) =>
      h('label', { title: `${name} theme`, 'data-choice': theme }, h('input', { type: 'radio', name: 'theme', value: theme, 'aria-label': name, onchange: () => this.use(theme) }), h('span', {}))));
    this.next = h('button', { type: 'button', class: 'next-theme', onclick: () => this.use(this.after) }, h('span', {}));
    this.dark.addEventListener('change', () => this.apply());
  }

  get theme(): Theme {
    if (this.state.theme !== 'system') return this.state.theme;
    return this.dark.matches ? 'dark' : 'light';
  }

  private get after(): Theme {
    return THEMES[(THEMES.findIndex(({ theme }) => theme === this.theme) + 1) % THEMES.length].theme;
  }

  use(theme: Theme): void {
    this.state.theme = theme;
    this.store();
    this.apply();
  }

  apply(): void {
    const { theme } = this;
    const page = document.documentElement;
    // All colours change at once, also those that fade when the mouse is on them.
    page.classList.add('no-fade');
    page.dataset.theme = theme;
    setTimeout(() => page.classList.remove('no-fade'), 60);
    for (const input of this.choice.querySelectorAll('input')) input.checked = input.value === theme;
    const nameOf = (one: Theme): string => THEMES.find((t) => t.theme === one)!.name.toLowerCase();
    this.next.dataset.choice = theme;
    this.next.title = this.next.ariaLabel = `Change from the ${nameOf(theme)} to the ${nameOf(this.after)} theme`;
    // The browser of a phone paints its own bar in this colour.
    document.querySelector<HTMLMetaElement>('meta[name=theme-color]')!.content = getComputedStyle(page).getPropertyValue('--body').trim();
    this.used(theme);
  }
}
