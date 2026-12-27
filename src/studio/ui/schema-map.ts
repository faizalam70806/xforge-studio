// The map of the schema explorer: the chosen table in the middle, on its left those that point to it, on its right those that it points to.

import { h, icon } from '../../ui/dom.ts';
import type { Hit, TableWorld } from '../table-world.ts';
import { badge, words as wordsOf } from './schema-parts.ts';

/** So many related tables stand around the chosen one. The others come on request. */
export const AROUND = 12;

export interface MapHost {
  /** Somebody goes on to this table. */
  go(name: string): void;
  /** The page of the table in the middle. */
  open(name: string): void;
}

/** How many tables stand on each side: half and half, and a short side leaves its places to the other one. */
export function sides(left: number, right: number): [number, number] {
  const half = AROUND / 2;
  if (left < half) return [left, Math.min(right, AROUND - left)];
  if (right < half) return [Math.min(left, AROUND - right), right];
  return [half, half];
}

const SVG = 'http://www.w3.org/2000/svg';

export class SchemaMap {
  readonly element: HTMLElement;
  private readonly host: MapHost;
  private readonly lines = document.createElementNS(SVG, 'svg');
  /** Where the chosen table stood before, so that it can come from there. */
  private from: DOMRect | undefined;

  constructor(host: MapHost) {
    this.host = host;
    this.lines.setAttribute('class', 'map-lines');
    this.lines.setAttribute('aria-hidden', 'true');
    this.element = h('div', { class: 'schema-map', onkeydown: (e: KeyboardEvent) => this.key(e) });
    new ResizeObserver(() => this.draw()).observe(this.element);
  }

  show(world: TableWorld, { table, known }: Hit): void {
    const [incoming, outgoing] = [world.pointing(table.name), world.targets(table.name)];
    const [left, right] = sides(incoming.length, outgoing.length);
    const middle = h(
      'button', { type: 'button', class: 'map-table map-middle', title: `Open the page of ${table.name}`, onclick: () => this.host.open(table.name) },
      h('span', { class: 'map-name' }, icon('table'), h('span', {}, ...wordsOf(table.name)), badge(known)),
      table.label && h('span', { class: 'map-label' }, table.label),
      h('span', { class: 'map-open' }, 'Open its page'),
    );
    this.element.replaceChildren(
      this.lines,
      this.side(world, table.name, incoming, left, 'in'),
      h('div', { class: 'map-centre' }, middle),
      this.side(world, table.name, outgoing, right, 'out'),
    );
    this.draw();
    if (this.from && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const now = middle.getBoundingClientRect();
      middle.animate([{ transform: `translate(${this.from.x - now.x}px, ${this.from.y - now.y}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.9,.3,1)' });
    }
    this.from = undefined;
  }

  focus(): void {
    this.element.querySelector<HTMLElement>('.map-middle')?.focus({ preventScroll: true });
  }

  private side(world: TableWorld, name: string, all: string[], size: number, way: 'in' | 'out'): HTMLElement {
    const list = h('ul', { class: 'map-list' });
    const range = h('span', { class: 'map-range', role: 'status' });
    let first = 0;
    const fill = (): void => {
      list.replaceChildren(...all.slice(first, first + size).map((other) => {
        const { table, known } = world.get(other)!;
        const isKnown = (way === 'in' ? world.joins(other, name) : world.joins(name, other)).length > 0;
        const button = h(
          'button', { type: 'button', class: `map-table${isKnown ? ' is-known' : ''}`, title: `Go on to ${other}${isKnown ? '. The fields of this join are known' : ''}` },
          h('span', { class: 'map-name' }, h('span', {}, ...wordsOf(other)), badge(known)), table.label && h('span', { class: 'map-label' }, table.label),
        );
        button.addEventListener('click', () => {
          this.from = button.getBoundingClientRect();
          this.host.go(other);
        });
        return h('li', {}, button);
      }));
      range.textContent = all.length > size ? `${first + 1} to ${Math.min(first + size, all.length)} of ${all.length}` : '';
      this.draw();
    };
    const more = h('button', {
      type: 'button', class: 'key small',
      onclick: () => {
        first = first + size < all.length ? first + size : 0;
        fill();
        more.textContent = words();
      },
    });
    const words = (): string => (first + size >= all.length ? 'Back to the first ones' : `Show ${Math.min(size, all.length - first - size)} others`);
    more.textContent = words();
    fill();
    return h(
      'section', { class: `map-side map-${way}` },
      h('h3', {}, way === 'in' ? 'These point to it' : 'It points to these'),
      all.length ? list : h('p', { class: 'schema-none' }, way === 'in' ? 'No table points to it.' : 'It points to no table.'),
      all.length > size && h('div', { class: 'map-more' }, more, range),
    );
  }

  /** The lines go from the table that points to the other one. */
  private draw(): void {
    const { element, lines } = this;
    // The places without the movement of the table in the middle.
    const placeOf = ({ offsetLeft: left, offsetTop: top, offsetWidth, offsetHeight: height }: HTMLElement) => ({ left, right: left + offsetWidth, middle: top + height / 2, height });
    const centre = element.querySelector<HTMLElement>('.map-middle');
    if (!centre?.offsetWidth) return;
    const middle = placeOf(centre);
    lines.setAttribute('viewBox', `0 0 ${element.clientWidth} ${element.clientHeight}`);
    lines.style.height = `${element.clientHeight}px`;
    const paths: SVGPathElement[] = [];
    for (const way of ['in', 'out'] as const) {
      const tables = [...element.querySelectorAll<HTMLElement>(`.map-${way} .map-table`)];
      tables.forEach((table, i) => {
        const own = placeOf(table);
        const spread = (i - (tables.length - 1) / 2) * Math.min(7, (middle.height - 16) / tables.length);
        const [ax, ay, bx, by] = way === 'in' ? [own.right, own.middle, middle.left, middle.middle + spread] : [middle.right, middle.middle + spread, own.left, own.middle];
        // On a small screen the tables stand under each other, and the words say enough.
        if (bx - ax < 24) return;
        const half = (bx - ax) / 2;
        const path = document.createElementNS(SVG, 'path');
        path.setAttribute('d', `M${ax} ${ay}C${ax + half} ${ay} ${bx - half} ${by} ${bx - 1} ${by}M${bx - 7} ${by - 4}L${bx - 1} ${by}L${bx - 7} ${by + 4}`);
        if (table.classList.contains('is-known')) path.setAttribute('class', 'is-known');
        paths.push(path);
      });
    }
    lines.replaceChildren(...paths);
  }

  /** The arrow keys go to the table that stands there. */
  private key(e: KeyboardEvent): void {
    const { activeElement } = document;
    if (!activeElement?.classList.contains('map-table') || e.altKey || e.ctrlKey || e.metaKey) return;
    const of = (part: string): HTMLElement[] => [...this.element.querySelectorAll<HTMLElement>(`${part} .map-table`)];
    const columns = [of('.map-in'), of('.map-centre'), of('.map-out')];
    const at = columns.findIndex((c) => c.includes(activeElement as HTMLElement));
    const row = columns[at].indexOf(activeElement as HTMLElement);
    let next: HTMLElement | undefined;
    if (e.key === 'ArrowUp') next = columns[at][row - 1];
    else if (e.key === 'ArrowDown') next = columns[at][row + 1];
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const column = columns[at + (e.key === 'ArrowLeft' ? -1 : 1)];
      next = column?.[Math.min(row, column.length - 1)];
      // From the middle, the nearest one in height.
      if (at === 1 && column) next = column[Math.floor((column.length - 1) / 2)];
    } else return;
    e.preventDefault();
    next?.focus();
  }
}
