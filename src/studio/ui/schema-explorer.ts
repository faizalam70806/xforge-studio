// The schema explorer: a tab with the tables of F&O. Search, a page for each table, the map, and the path between two tables.

import { h, icon, iconButton } from '../../ui/dom.ts';
import { conditionTexts, writeSelect, type KnownTable } from '../joins.ts';
import { LICENCE, SOURCE, STATE, type SchemaFiles, type TableDetails } from '../schema.ts';
import { askedField, HUB, searchFields, type Hit, type PathStep, type TableWorld } from '../table-world.ts';
import { SchemaMap } from './schema-map.ts';
import { badge, selectBox, words as wordsOf, type Select } from './schema-parts.ts';

/** What the tab shows. */
export type Place =
  | { view: 'find'; query: string }
  | { view: 'field'; name: string }
  | { view: 'table' | 'map'; name: string }
  | { view: 'path'; name: string; to: string };

export interface SchemaHost {
  files: SchemaFiles;
  /** With the tables of the open solution as they are now. */
  world(): Promise<TableWorld>;
  /** Makes a class in the open solution. Nothing when no solution is open. */
  addClass(): ((select: Select) => void) | undefined;
  /** Opens an own table or a practice table in the designer. */
  open(table: KnownTable): void;
  placeChanged(place: Place): void;
}

const STARTS = ['CustTable', 'VendTable', 'InventTable', 'SalesTable', 'PurchTable', 'LedgerJournalTrans', 'ProjTable', 'InventDim'];
/** So many rows come at once. */
const ROWS = 100;
const count = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
const link = (href: string, text: string): HTMLElement => h('a', { href, target: '_blank', rel: 'noopener' }, text);

export class SchemaExplorer {
  readonly element: HTMLElement;
  private readonly host: SchemaHost;
  private readonly map: SchemaMap;
  private readonly body = h('div', { class: 'schema-body', tabindex: -1 });
  private readonly search = h('input', {
    type: 'search', placeholder: 'A table, a label or a field, such as ItemId', 'aria-label': 'Search the tables and fields', autocomplete: 'off', spellcheck: 'false',
    oninput: () => this.go({ view: 'find', query: this.search.value }, this.place.view === 'find'),
  });
  private readonly backKey = iconButton('back', 'Back (Alt+Left)', () => this.move(-1));
  private readonly nextKey = iconButton('next', 'Forward (Alt+Right)', () => this.move(1));
  private past: Place[] = [{ view: 'find', query: '' }];
  private at = 0;
  /** Only the last drawing counts, when an older one waited longer for its files. */
  private drawing = 0;
  private readonly scrolls = new WeakMap<Place, number>();
  private shown: Place | undefined;
  /** Whether somebody wants to see the select on the page of a table. */
  private isSelectOpen = false;

  constructor(host: SchemaHost, start?: Place) {
    this.host = host;
    if (start) this.past = [start];
    this.map = new SchemaMap({ go: (name) => this.go({ view: 'map', name }), open: (name) => this.go({ view: 'table', name }) });
    this.search.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.search.value) this.go({ view: 'find', query: (this.search.value = '') }, this.place.view === 'find');
      else if (e.key === 'ArrowDown') this.body.querySelector<HTMLElement>('.schema-row')?.focus();
      else if (e.key === 'Enter') {
        // The rows belong to the words in the field only when they are drawn.
        void this.drawn.then(() => {
          const row = this.body.querySelector<HTMLElement>('.schema-row');
          row?.focus();
          row?.click();
        });
      } else return;
      e.preventDefault();
    });
    this.body.addEventListener('keydown', (e) => this.rowKey(e));
    this.element = h(
      'section', { class: 'schema', 'aria-label': 'Schema explorer', onkeydown: (e: KeyboardEvent) => this.key(e) },
      h('div', { class: 'schema-bar' }, this.backKey, this.nextKey, h('div', { class: 'search' }, icon('search'), this.search),
        h('button', { type: 'button', class: 'key small', title: 'The shortest chain between two tables', 'aria-label': 'Find a path', onclick: () => this.go({ view: 'path', name: this.current ?? '', to: '' }) }, icon('link'), h('span', {}, 'Find a path'))),
      this.body,
      h('p', { class: 'schema-source' },
        'Source: ', link(SOURCE, 'Common Data Model'), ' by Microsoft, ', link(LICENCE, 'CC BY 4.0'), `, shortened. State of ${STATE}: a real version can differ.`),
    );
    this.render();
  }

  get place(): Place {
    return this.past[this.at];
  }

  /** The table that somebody looks at. */
  private get current(): string | undefined {
    return 'name' in this.place && this.place.view !== 'field' ? this.place.name : undefined;
  }

  focus(): void {
    if (this.place.view === 'find') this.search.focus();
    else this.body.focus({ preventScroll: true });
  }

  go(place: Place, isSame = false): void {
    if (isSame) this.past[this.at] = place;
    else {
      this.scrolls.set(this.place, this.body.scrollTop);
      this.past = [...this.past.slice(0, this.at + 1), place].slice(-100);
      this.at = this.past.length - 1;
    }
    this.show();
  }

  private move(by: number): void {
    if (!this.past[this.at + by]) return;
    this.scrolls.set(this.place, this.body.scrollTop);
    this.at += by;
    this.show();
  }

  private show(): void {
    this.host.placeChanged(this.place);
    const hadFocus = this.body.contains(document.activeElement);
    void this.render().then(() => {
      const { place } = this;
      if (place.view === 'path' && !(place.name && place.to)) return [...this.body.querySelectorAll<HTMLInputElement>('.path-form input')].find((i) => !i.value)?.focus();
      if (!hadFocus) return;
      if (place.view === 'map') this.map.focus();
      else if (!this.body.contains(document.activeElement)) this.body.focus({ preventScroll: true });
    });
  }

  private drawn: Promise<void> = Promise.resolve();
  /** Draws the place again, for example after a change of the own tables. */
  render(): Promise<void> {
    return (this.drawn = this.draw());
  }

  private async draw(): Promise<void> {
    const number = ++this.drawing;
    const { place } = this;
    this.backKey.disabled = this.at === 0;
    this.nextKey.disabled = this.at === this.past.length - 1;
    const query = place.view === 'find' ? place.query : '';
    if (this.search.value !== query) this.search.value = query;
    const wait = setTimeout(() => number === this.drawing && this.body.replaceChildren(h('p', { class: 'schema-none', role: 'status' }, 'Loading the tables…')), 200);
    try {
      const world = await this.host.world();
      const content = await this.contentOf(place, world);
      if (number !== this.drawing) return;
      const top = this.shown === place ? this.body.scrollTop : (this.scrolls.get(place) ?? 0);
      this.shown = place;
      this.body.replaceChildren(...content);
      if (place.view === 'map') this.map.show(world, world.get(place.name)!);
      this.body.scrollTop = top;
    } catch (e) {
      if (number !== this.drawing) return;
      console.error(e);
      this.body.replaceChildren(h('div', { class: 'schema-start' },
        h('h2', {}, 'This part is not on your computer yet'),
        h('p', {}, 'The tables load from the internet when you open them for the first time. After that they are here without internet too.'),
        h('button', { type: 'button', class: 'key strong', onclick: () => void this.render() }, 'Try again')));
    } finally {
      clearTimeout(wait);
    }
  }

  private async contentOf(place: Place, world: TableWorld): Promise<Node[]> {
    if (place.view === 'find') return place.query.trim() ? this.results(place.query, world) : this.start(world);
    if (place.view === 'field') return this.fieldPage(place.name, world);
    if (place.view === 'path') return this.pathPage(place.name, place.to, world);
    const hit = world.get(place.name);
    if (!hit) return [h('div', { class: 'schema-start' }, h('h2', {}, `${place.name} is not there`), h('p', {}, 'The source does not have a table with this name, and your solution does not have one either.'))];
    if (place.view === 'map') {
      const { name } = hit.table;
      const hasKnown = [...world.targets(name).map((other) => world.joins(name, other)), ...world.pointing(name).map((other) => world.joins(other, name))].some((j) => j.length);
      return [this.head(hit, 'map'), this.map.element, ...(hasKnown ? [h('p', { class: 'schema-hint map-hint' }, 'A line in colour: the fields of this join are known. Its X++ select is on the page of the table.')] : [])];
    }
    return [this.head(hit, 'table'), ...(await this.tablePage(hit, world))];
  }

  // ---- search

  private start(world: TableWorld): Node[] {
    const own = [...world.known.values()].filter((t) => t.id);
    const list = (names: string[]): HTMLElement => h('div', { class: 'schema-list' }, ...names.map((n) => world.get(n)).filter((t) => t !== undefined).map((t) => this.tableRow(t)));
    return [h('div', { class: 'schema-page' },
      h('h2', {}, 'The tables of Dynamics 365 F&O'),
      h('p', {}, `${world.tables.all.length.toLocaleString('en')} tables with their fields, data types and related tables. Search by the name of a table, by its label or by a field. You can also ask: which tables have ItemId? The source does not have every table of F&O.`),
      ...(own.length ? [h('h3', {}, 'Tables of your solution'), list(own.map((t) => t.name))] : []),
      h('h3', {}, 'Good ones to start with'),
      list(STARTS))];
  }

  private async results(query: string, world: TableWorld): Promise<Node[]> {
    const asked = askedField(query);
    if (asked) return this.fieldPage(asked, world);
    const tables = world.search(query);
    // Without internet the tables are still here, but maybe not the long list of fields.
    const list = await this.host.files.fields().catch(() => undefined);
    const fields = list ? searchFields(list, query) : [];
    if (list && !tables.length && !fields.length) return [h('p', { class: 'schema-none', role: 'status' }, `No table and no field fits "${query.trim()}". The source does not have every table of F&O.`)];
    const fieldRow = ({ name, count: n }: { name: string; count: number }): HTMLElement =>
      h('button', { type: 'button', class: 'schema-row', onclick: () => this.go({ view: 'field', name }) }, icon('field'), h('span', { class: 'schema-name' }, name), h('span', { class: 'schema-note' }, `in ${count(n, 'table')}`));
    const part = <T>(title: string, all: T[], row: (x: T) => HTMLElement): HTMLElement =>
      h('section', {}, h('h3', {}, title, h('small', {}, all.length.toLocaleString('en'))), all.length ? this.longList(all, row, 40) : h('p', { class: 'schema-none' }, 'None'));
    // Somebody who writes a whole name of a field means the field.
    const isField = fields[0]?.name.toLowerCase() === query.replace(/\s+/g, '').toLowerCase() && tables[0]?.table.name.toLowerCase() !== fields[0].name.toLowerCase();
    const parts = [part('Tables', tables, (t) => this.tableRow(t)), list ? part('Fields', fields, fieldRow) : h('section', {}, h('h3', {}, 'Fields'), h('p', { class: 'schema-none' }, 'The list of fields is not on your computer yet. It loads from the internet once.'))];
    return [h('div', { class: 'schema-page schema-halves' }, ...(isField ? parts.reverse() : parts))];
  }

  private async fieldPage(field: string, world: TableWorld): Promise<Node[]> {
    const found = await this.host.files.tablesWith(field);
    const own = [...world.known.values()].filter((t) => t.id && t.fields.some((f) => f.name.toLowerCase() === field.toLowerCase())).map((t) => t.name);
    const names = [...new Set([...own, ...(found?.tables ?? [])])].sort((a, b) => Number(own.includes(b)) - Number(own.includes(a)) || world.tables.weight(b) - world.tables.weight(a));
    if (!names.length) return [h('p', { class: 'schema-none', role: 'status' }, `No table has a field with the name ${field}.`)];
    return [h('div', { class: 'schema-page' },
      h('h2', {}, `${count(names.length, 'table has', 'tables have')} ${found?.field ?? field}`),
      h('p', {}, 'Tables that many others point to come first.'),
      this.longList(names.map((n) => world.get(n)!), (t) => this.tableRow(t)))];
  }

  private tableRow({ table, known }: Hit, choose = () => this.go({ view: 'table', name: table.name })): HTMLElement {
    return h('button', { type: 'button', class: 'schema-row', onclick: choose },
      icon('table'), h('span', { class: 'schema-text' }, h('span', { class: 'schema-name' }, ...wordsOf(table.name)), badge(known), h('span', { class: 'schema-note' }, table.label)));
  }

  /** A list that shows its first rows, and the others after a click. */
  private longList<T>(all: T[], row: (x: T) => HTMLElement, first = ROWS): HTMLElement {
    const list = h('div', { class: 'schema-list' });
    const fill = (): void => {
      const from = list.childElementCount;
      list.append(...all.slice(from, from + (from ? ROWS * 5 : first)).map(row));
    };
    fill();
    if (all.length <= first) return list;
    const more = h('button', { type: 'button', class: 'key small', onclick: () => {
      const from = list.childElementCount;
      fill();
      (list.children[from] as HTMLElement).focus();
      if (list.childElementCount >= all.length) more.remove();
      else more.textContent = words();
    } });
    const words = (): string => `Show ${Math.min(ROWS * 5, all.length - list.childElementCount).toLocaleString('en')} more`;
    more.textContent = words();
    return h('div', {}, list, more);
  }

  // ---- a table

  private head({ table, known }: Hit, view: Place['view']): HTMLElement {
    const { name, label, place } = table;
    const words = [label, place.join(', ')].filter(Boolean).join('. ');
    const choice = (own: 'table' | 'map' | 'path', text: string): HTMLElement =>
      h('button', { type: 'button', 'aria-pressed': String(view === own), onclick: () => view !== own && this.go(own === 'path' ? { view: 'path', name, to: '' } : { view: own, name }) }, text);
    return h('div', { class: 'schema-head' },
      h('div', {}, h('h2', {}, h('span', {}, ...wordsOf(name)), badge(known)), h('p', {}, words || 'A table of your solution')),
      h('div', { class: 'choice', role: 'group', 'aria-label': 'What to show' }, choice('table', 'Table'), choice('map', 'Map'), choice('path', 'Path')));
  }

  private async tablePage({ table, known }: Hit, world: TableWorld): Promise<Node[]> {
    const { name } = table;
    const details = await this.host.files.details(name);
    const [targets, pointing] = [world.targets(name), world.pointing(name)];
    // The name of a relation says something only when it is not that of the table.
    const relations = (other: string): string => {
      const names = details?.relations.filter(([, to]) => to === other).map(([relation]) => relation) ?? [];
      return names.some((n) => n !== other) ? `${names.length === 1 ? 'Relation' : 'Relations'} ${names.join(', ')}` : '';
    };
    const related = (title: string, names: string[], note: (other: string) => string): HTMLElement =>
      h('section', {}, h('h3', {}, title, h('small', {}, String(names.length))),
        names.length ? this.longList(names.map((n) => world.get(n)!), (t) => {
          const row = this.tableRow(t);
          const text = note(t.table.name);
          if (text) row.lastElementChild!.append(h('span', { class: 'schema-by' }, text));
          return row;
        }, 15) : h('p', { class: 'schema-none' }, 'None'));
    return [
      ...(known ? [this.here(known, details !== undefined, world)] : []),
      h('div', { class: 'schema-columns' },
        details ? this.fieldTable(details, world) : this.knownFields(known!),
        h('div', { class: 'schema-related' },
          related(`${name} points to`, targets, relations),
          related(`These point to ${name}`, pointing, () => ''),
          details && h('p', { class: 'schema-hint' }, 'The source names the related tables, but not the fields of the joins. You find those in the Application Explorer of a real environment.'))),
    ];
  }

  /** What somebody can do with a table that is really here. */
  private here(known: KnownTable, isInSource: boolean, world: TableWorld): HTMLElement {
    const find = (name: string): KnownTable | undefined => world.known.get(name.toLowerCase());
    const selects = [...world.known.values()].flatMap((t) => t.joins).filter((j) => world.joins(j.from, j.to).includes(j)).flatMap((join): Select[] => {
      const isForward = join.from.toLowerCase() === known.name.toLowerCase();
      if (!isForward && join.to.toLowerCase() !== known.name.toLowerCase()) return [];
      const other = find(isForward ? join.to : join.from)!.name;
      const sameTable = [...world.known.values()].flatMap((t) => t.joins).filter((j) => j !== join && j.from === join.from && j.to === join.to).length > 0;
      return [{ label: sameTable ? `${other} (${join.name})` : other, name: `${known.name}With${other}`, text: writeSelect(known, [{ join, isForward }], find) }];
    });
    const words = known.id
      ? 'This table belongs to your solution, so the fields of its joins are known.'
      : `You can use ${known.name} here. It is a practice table with ${count(known.fields.length, 'field')}, fewer than the real one, and the fields of its joins are known.`;
    return h('section', { class: 'schema-here' },
      h('div', { class: 'schema-here-head' }, h('p', {}, words), h('button', { type: 'button', class: 'key small', onclick: () => this.host.open(known) }, icon('table'), 'Open the design')),
      selects.length > 0 && h('details', { open: this.isSelectOpen, ontoggle: (e: Event) => (this.isSelectOpen = (e.target as HTMLDetailsElement).open) },
        h('summary', {}, `The finished X++ select with ${selects.length > 1 ? 'another table' : selects[0].label}`),
        selectBox(selects, this.host.addClass())),
      known.id !== undefined && isInSource && h('p', { class: 'schema-hint' }, `F&O has a table with this name too. Below are the fields of that one.`));
  }

  private grid(title: string, rows: { name: string; type: string; label: string; isRequired: boolean }[], hint: Node | undefined): HTMLElement {
    const filter = h('input', { type: 'search', placeholder: 'Filter', 'aria-label': 'Filter the fields' });
    const body = h('tbody');
    // The source has a label for every fifth field only.
    const hasLabels = rows.some((r) => r.label);
    const fill = (): void => {
      const wanted = filter.value.trim().toLowerCase();
      const shown = rows.filter((r) => [r.name, r.type, r.label].some((x) => x.toLowerCase().includes(wanted)));
      body.replaceChildren(...shown.map((r) => h('tr', {},
        h('th', { scope: 'row' }, h('button', { type: 'button', title: `Which tables have ${r.name}?`, onclick: () => this.go({ view: 'field', name: r.name }) }, ...wordsOf(r.name)), r.isRequired && h('span', { class: 'schema-required', title: 'This field cannot be empty', 'aria-label': 'cannot be empty' }, '*')),
        h('td', {}, ...wordsOf(r.type)), hasLabels && h('td', {}, r.label))),
      ...(shown.length ? [] : [h('tr', {}, h('td', { colspan: 3, class: 'schema-none' }, 'No field fits.'))]));
    };
    filter.addEventListener('input', fill);
    fill();
    return h('section', { class: 'schema-fields' },
      h('div', { class: 'schema-fields-head' }, h('h3', {}, title, h('small', {}, String(rows.length))), rows.length > 15 && filter),
      h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Name'), h('th', { scope: 'col' }, 'Data type'), hasLabels && h('th', { scope: 'col' }, 'Label'))), body), hint);
  }

  private fieldTable({ fields, extends: parent }: TableDetails, world: TableWorld): HTMLElement {
    const rows = fields.map(([name, type, label = '', required]) => ({ name, type, label, isRequired: required === 1 }));
    const parts: (Node | string)[] = [];
    if (parent) {
      const isThere = world.get(parent) !== undefined;
      parts.push(h('p', { class: 'schema-hint' }, 'It extends ', isThere ? h('button', { type: 'button', class: 'schema-link', onclick: () => this.go({ view: 'table', name: parent }) }, parent) : parent, ' and has the fields of that table too.'));
    }
    if (rows.some((r) => r.isRequired)) parts.push(h('p', { class: 'schema-hint' }, '* cannot be empty.'));
    if (rows.some((r) => r.type === 'integer')) parts.push(h('p', { class: 'schema-hint' }, 'An enum is only an integer in the source. RecId and the other fields of the system are not in it.'));
    return this.grid('Fields', rows, parts.length ? h('div', {}, ...parts) : undefined);
  }

  private knownFields({ fields }: KnownTable): HTMLElement {
    return this.grid('Fields', fields.map((f) => ({ name: f.name, type: f.type, label: f.label, isRequired: f.mandatory })), undefined);
  }

  // ---- the path between two tables

  private async pathPage(from: string, to: string, world: TableWorld): Promise<Node[]> {
    const names = h('datalist', { id: 'schema-names' });
    const field = (label: string, value: string): HTMLInputElement => h('input', {
      type: 'text', value, list: 'schema-names', 'aria-label': label, placeholder: 'Name of a table', autocomplete: 'off', spellcheck: 'false',
      oninput: (e: Event) => names.replaceChildren(...world.search((e.target as HTMLInputElement).value).slice(0, 12).map((t) => h('option', { value: t.table.name }, t.table.label))),
    });
    const [a, b] = [field('From', from), field('To', to)];
    const find = (): void => {
      // Only a whole name counts. A table that the source does not have must not turn into another one.
      const nameOf = (input: HTMLInputElement): string => world.get(input.value.trim())?.table.name ?? input.value.trim();
      this.go({ view: 'path', name: nameOf(a), to: nameOf(b) }, !(from && to));
    };
    const form = h('form', { class: 'path-form', onsubmit: (e: Event) => (e.preventDefault(), find()) },
      h('label', {}, 'From', a),
      iconButton('sync', 'Swap the two tables', () => this.go({ view: 'path', name: b.value.trim(), to: a.value.trim() }, true)),
      h('label', {}, 'To', b),
      h('button', { type: 'submit', class: 'key strong' }, 'Show the path'), names);
    const hit = from ? world.get(from) : undefined;
    const result = h('div', { class: 'path-result' });
    if (from && to) {
      const missing = [from, to].find((n) => !world.get(n));
      const paths = missing ? [] : world.paths(from, to);
      if (missing) {
        const similar = world.search(missing).slice(0, 6);
        const choose = (name: string): void => this.go({ view: 'path', name: from === missing ? name : from, to: from === missing ? to : name }, true);
        result.append(h('p', { class: 'schema-none', role: 'status' }, `There is no table with the name ${missing}. The source does not have every table of F&O.${similar.length ? ' These names are similar:' : ''}`),
          h('div', { class: 'schema-list' }, ...similar.map((t) => this.tableRow(t, () => choose(t.table.name)))));
      }
      else if (hit!.table.name === world.get(to)!.table.name) result.append(h('p', { class: 'schema-none' }, 'Choose two different tables.'));
      else if (!paths.length) result.append(h('p', { class: 'schema-none' }, `The source has no chain between ${from} and ${to}.`));
      else await this.showPath(result, paths, 0, world);
    } else result.append(h('p', { class: 'schema-none' }, 'Choose two tables, such as SalesLine and VendGroup. The path shows the tables between them.'));
    return [hit ? this.head(hit, 'path') : h('div', { class: 'schema-head' }, h('h2', {}, 'Path between two tables')), form, result];
  }

  private async showPath(result: HTMLElement, paths: PathStep[][], at: number, world: TableWorld): Promise<void> {
    const path = paths[at];
    const relationsOf = async ({ from, to, isForward, joins }: PathStep): Promise<Node[]> => {
      if (joins.length) return conditionTexts(joins[0]).map((text) => h('code', {}, text));
      const [child, parent] = isForward ? [from, to] : [to, from];
      const names = (await this.host.files.details(child))?.relations.filter(([, table]) => table === parent).map(([name]) => name) ?? [];
      return names.length ? [h('span', {}, `${names.length === 1 ? 'Relation' : 'Relations'} ${names.join(', ')}`)] : [];
    };
    const notes = await Promise.all(path.map(relationsOf));
    const known = (name: string): KnownTable | undefined => world.known.get(name.toLowerCase());
    const steps = world.stepsOf(path);
    const usesHub = path.slice(1).some((s) => s.from === HUB);
    const other = async (next: number): Promise<void> => {
      await this.showPath(result, paths, next, world);
      result.querySelector<HTMLElement>('.path-other')?.focus();
    };
    result.replaceChildren(
      h('div', { class: 'path-words' },
        h('p', { role: 'status' }, path.length === 1 ? `${path[0].from} and ${path[0].to} are connected directly.` : `${count(path.length, 'step')}, over ${path.slice(1).map((s) => s.from).join(' and ')}.`),
        paths.length > 1 && h('button', { type: 'button', class: 'key small path-other', onclick: () => void other((at + 1) % paths.length) }, `Another way (${at + 1} of ${paths.length}${paths.length === 20 ? ' or more' : ''})`)),
      h('ol', { class: 'path-chain' }, ...[path[0].from, ...path.map((s) => s.to)].map((name, i) => h('li', {},
        i > 0 && h('div', { class: 'path-step' }, h('span', { class: 'path-arrow', 'aria-hidden': 'true' }, path[i - 1].isForward ? '↓' : '↑'), h('span', {}, `${path[i - 1].isForward ? path[i - 1].from : path[i - 1].to} points to ${path[i - 1].isForward ? path[i - 1].to : path[i - 1].from}`), ...notes[i - 1]),
        this.tableRow(world.get(name)!)))),
      steps
        ? h('section', { class: 'schema-here' }, h('p', {}, 'All these tables are here, so this select runs:'),
          selectBox([{ label: '', name: `${path[0].from}To${path.at(-1)!.to}`, text: writeSelect(known(path[0].from)!, steps, known) }], this.host.addClass()))
        : h('p', { class: 'schema-hint' }, 'The source names the related tables, but not the fields of the joins, so there is no finished select here. In a real environment you find the fields in the Relations of the table.'),
      ...(usesHub ? [h('p', { class: 'schema-hint' }, `Almost every table points to ${HUB}, because its rows belong to a company. There is no other way between these two, and this one says little.`)] : []),
    );
  }

  // ---- keys

  /** The arrow keys go through the rows. */
  private rowKey(e: KeyboardEvent): void {
    const { activeElement } = document;
    if (!(activeElement instanceof HTMLElement) || !activeElement.classList.contains('schema-row') || e.altKey || !/^(Arrow(Up|Down)|Home|End)$/.test(e.key)) return;
    e.preventDefault();
    const rows = [...this.body.querySelectorAll<HTMLElement>('.schema-row')];
    const at = rows.indexOf(activeElement);
    if (e.key === 'ArrowUp' && at === 0 && this.place.view === 'find') return this.search.focus();
    rows[e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : at + (e.key === 'ArrowUp' ? -1 : 1)]?.focus();
  }

  private key(e: KeyboardEvent): void {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    // The browser would leave the page.
    e.preventDefault();
    this.move(e.key === 'ArrowLeft' ? -1 : 1);
  }
}
