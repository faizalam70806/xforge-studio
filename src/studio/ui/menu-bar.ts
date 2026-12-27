// The menus at the top. Alt or F10 is for the browser, so one goes there with Tab, and from menu to menu with the arrows.

import { h } from '../../ui/dom.ts';
import { showMenu, type MenuEntry } from '../../ui/overlay.ts';

export function menuBar(menus: Record<string, () => MenuEntry[]>): HTMLElement {
  const names = Object.keys(menus);
  /** The menu that is open now, or was until this click. */
  let open: string | undefined;
  const show = (name: string): void => {
    const button = buttons[names.indexOf(name)];
    const box = button.getBoundingClientRect();
    button.focus();
    showMenu(menus[name](), box.left, box.bottom + 3);
    open = name;
    for (const b of buttons) b.setAttribute('aria-expanded', String(b === button));
    const menu = document.querySelector<HTMLElement>('.menu')!;
    const watch = new MutationObserver(() => {
      if (menu.isConnected) return;
      watch.disconnect();
      if (open === name) open = undefined;
      button.setAttribute('aria-expanded', 'false');
    });
    watch.observe(document.body, { childList: true });
    menu.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      show(names[(names.indexOf(name) + (e.key === 'ArrowLeft' ? -1 : 1) + names.length) % names.length]);
    });
  };
  let wasOpen: string | undefined;
  const buttons = names.map((name, i) =>
    h('button', {
      type: 'button', role: 'menuitem', 'aria-haspopup': 'menu', 'aria-expanded': 'false', tabindex: i ? -1 : 0,
      // The click outside closes the menu first. A second click on its name must not open it again.
      onpointerdown: () => (wasOpen = open),
      onclick: () => (wasOpen === name ? (wasOpen = undefined) : show(name)),
      onpointerenter: () => open !== undefined && open !== name && show(name),
      onkeydown: (e: KeyboardEvent) => {
        if (e.key === 'ArrowDown') show(name);
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          const next = buttons[(i + (e.key === 'ArrowLeft' ? -1 : 1) + buttons.length) % buttons.length];
          buttons.forEach((b) => (b.tabIndex = b === next ? 0 : -1));
          next.focus();
        } else return;
        e.preventDefault();
        e.stopPropagation();
      },
    }, name),
  );
  return h('div', { class: 'menu-bar', role: 'menubar', 'aria-label': 'Menus' }, ...buttons);
}
