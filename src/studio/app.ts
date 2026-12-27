// Puts the parts of XFORGE Studio together.

import { Debugger } from '../debugger.ts';
import type { Go, Stop, StoredData } from '../engine/engine.ts';
import { PRACTICE_NAMES } from '../engine/practice/tables.ts';
import type { Diagnostic, Fix, SourceFile } from '../engine/source.ts';
import { startOffline } from '../offline/page.ts';
import { Database, Saver } from '../store/db.ts';
import type { FoFile } from '../store/fo-files.ts';
import { ProjectRows } from '../store/rows.ts';
import { Workspace } from '../store/workspace.ts';
import { readZip, writeZip, ZipProblem, type Entry } from '../store/zip.ts';
import { CODE_COLOURS } from '../ui/code-colours.ts';
import { DataView } from '../ui/data-view.ts';
import { addTaps, h, icon, iconButton, isMac, press, splitter } from '../ui/dom.ts';
import { createEditor, isMobileBrowser, type CodeEditor } from '../ui/editor.ts';
import { logo } from '../ui/logo.ts';
import { showReport, showToast, type MenuEntry } from '../ui/overlay.ts';
import { showPalette, type PaletteItem } from '../ui/palette.ts';
import { duration, Panel, type PanelView } from '../ui/panel.ts';
import { FormWindows } from '../ui/form-window.ts';
import { askQuestion } from '../ui/question.ts';
import { THEMES, Themes } from '../ui/theme.ts';
import { Language, Runner } from '../worker/client.ts';
import type { Outcome } from '../worker/protocol.ts';
import { count, exportSolution, fromPlayground, ImportProblem, importSolution, type Imported } from './archive.ts';
import { SolutionDatabase, type Change } from './database.ts';
import { StudioDatabase } from './db.ts';
import { setProperty, titleOf } from './design.ts';
import { DataTypes, engineFiles, problemsOf, tableFields, type EngineFiles, type Problem, type Source } from './engine-files.ts';
import { ITEMS } from './items.ts';
import { knownTables, selectClass } from './joins.ts';
import { accessOf } from './security.ts';
import type { FormSource, Pattern } from './form-patterns.ts';
import { DesignProblem, ObjectFile, type Path } from './object-file.ts';
import { SCHEMA, SchemaFiles } from './schema.ts';
import { nodeSheet, projectSheet, solutionSheet, systemSheet } from './sheets.ts';
import { isObject, modelName, newSolution, Solution, type Project, type Stored, type StoredObject, type StoredSolution } from './solution.ts';
import { practiceTable } from './system-objects.ts';
import { TableWorld } from './table-world.ts';
import { ApplicationExplorer, SolutionExplorer } from './ui/explorers.ts';
import { askForm, askNewItem, confirmStep } from './ui/dialogs.ts';
import { Designer } from './ui/designer.ts';
import { menuBar } from './ui/menu-bar.ts';
import { Output } from './ui/output.ts';
import { Properties, type PropertySheet } from './ui/properties.ts';
import { SchemaExplorer, type Place } from './ui/schema-explorer.ts';
import { loadStudioView, saveStudioView } from './view.ts';

const CHECK_DELAY = 250;
const ctrl = isMac ? '⌘' : 'Ctrl+';
const VIEWS = { output: 'Output', errors: 'Error List', log: 'Infolog', debug: 'Variables', data: 'Data' };
/** On a small screen, these come one at a time. */
const PARTS = { explorer: 'Objects', solution: 'Solution', editor: 'Editor', props: 'Properties', results: 'Results' };
type Part = keyof typeof PARTS;
type RunMode = 'usual' | 'step' | 'plain';

/** An error for the panel. With a path, it stands at a node of the design. */
interface ShownError extends Diagnostic {
  place?: string;
  path?: Path;
  tag?: string;
}

/** An object that comes with XFORGE has its name for an id. */
export const PRACTICE = '@';
/** The tab of the schema explorer. It belongs to no object, so it stays when another solution opens. */
const SCHEMA_TAB = 'schema:';

export class Studio {
  private readonly root: HTMLElement;
  private readonly db: StudioDatabase | undefined;
  private readonly saver: Saver<Stored> | undefined;
  private readonly rows: ProjectRows;
  private readonly database: SolutionDatabase;
  private readonly view = loadStudioView();
  private readonly expanded = new Set(this.view.expanded);
  private readonly themes = new Themes(this.view, () => this.storeView(), (theme) => {
    this.codeEditor?.setTheme(theme);
    for (const [name, colour] of Object.entries(CODE_COLOURS[theme])) this.root.style.setProperty(`--code-${name}`, `#${colour}`);
  });
  private readonly language = new Language();
  private readonly runner = new Runner();
  private solution: Solution | undefined;

  private codeEditor: CodeEditor | undefined;
  private readonly designers = new Map<string, Designer>();
  private readonly debug: Debugger;
  private readonly output = new Output();
  private readonly dataView: DataView;
  private readonly panel: Panel;
  private readonly properties = new Properties();
  private readonly solutionExplorer: SolutionExplorer;
  private readonly applicationExplorer: ApplicationExplorer;
  private schema: SchemaExplorer | undefined;
  private world: { files: SourceFile[]; world: TableWorld } | undefined;
  private readonly schemaFiles = new SchemaFiles(async (name) => {
    const response = await fetch(`${import.meta.env.BASE_URL}${SCHEMA}${name}.json`);
    if (!response.ok) throw new Error(`${name}: ${response.status}`);
    return response.json();
  });
  /** Which part the Properties window is about. */
  private subject: 'editor' | 'solution' | 'explorer' = 'solution';

  private engine: EngineFiles | undefined;
  private problems: Problem[] = [];
  private checkTimer: ReturnType<typeof setTimeout> | undefined;
  private checkNumber = 0;
  private runTimer: ReturnType<typeof setTimeout> | undefined;
  private isStarting = false;
  private cursorLine = 1;
  /** What each project was when Build has looked at it last. */
  private readonly built = new Map<string, string>();

  private readonly tabBar = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Open objects' });
  private readonly editorHost = h('div', { class: 'editor-host' });
  private readonly start = h('div', { class: 'editor-empty' });
  private readonly windows = new FormWindows();
  private readonly startWord = h('span', {}, 'Start');
  private readonly buildButton = h('button', { type: 'button', class: 'key build', title: `Build the solution (${ctrl}Shift+B)`, onclick: () => void this.build() }, icon('build'), 'Build');
  private readonly syncButton = h('button', { type: 'button', class: 'key sync', title: 'Synchronize the tables of the solution with the database', onclick: () => void this.synchronize() }, icon('sync'), h('span', {}, 'Synchronize'));
  private readonly startButton = h('button', { type: 'button', class: 'key run', title: 'Start the program (F5)', onclick: () => this.run() }, icon('play'), this.startWord);
  private readonly stepButton = h('button', { type: 'button', class: 'key step', title: 'Start and go step by step (F10)', 'aria-label': 'Start and go step by step', onclick: () => this.step('over') }, icon('over'));
  private readonly stopButton = h('button', { type: 'button', class: 'key stop', title: 'Stop the program (Shift+F5)', 'aria-label': 'Stop', disabled: true, onclick: () => this.runner.stop() }, icon('stop'));
  private readonly targetText = h('span', { class: 'target' });
  private readonly statusText = h('span', { class: 'status-text', role: 'status' }, 'Ready');
  private readonly cursorText = h('span', { class: 'status-cursor' });
  private readonly savedText = h('span', { class: 'status-saved' });
  private readonly partTabs = h('div', { class: 'parts', role: 'tablist', 'aria-label': 'Parts of the window' });

  static async start(root: HTMLElement): Promise<void> {
    let db: StudioDatabase | undefined;
    try {
      db = await StudioDatabase.open();
    } catch (e) {
      console.error(e);
    }
    const studio = new Studio(root, db);
    const isCopied = await studio.receive();
    if (!isCopied) await studio.reopen();
    await studio.loadEditor();
    await startOffline([...(isMobileBrowser() ? [] : ['desktop']), 'studio'], (use) =>
      showToast('A new version of XFORGE Studio is ready', { label: 'Use it now', run: () => void (studio.saver?.flush() ?? Promise.resolve()).then(use) }),
    ).catch(console.error);
  }

  private constructor(root: HTMLElement, db: StudioDatabase | undefined) {
    this.root = root;
    this.db = db;
    this.saver = db && new Saver<Stored>(db, (state) => this.showSaved(state));
    this.rows = new ProjectRows(db);
    this.database = new SolutionDatabase(db, this.rows);
    db?.onRemoteChange((message) => {
      if (message.t === 'data') {
        this.rows.forget(message.solution);
        this.refreshData();
      } else if (this.solution && message.change.remove.includes(this.solution.info.id)) void this.close();
      else this.solution?.take(message.change, true);
    });

    this.solutionExplorer = new SolutionExplorer({
      solution: () => this.solution,
      expanded: this.expanded,
      errors: (id) => this.problems.filter((p) => p.id === id).length,
      viewChanged: () => this.storeView(),
      chosen: () => this.look('solution'),
      open: (object) => this.openObject(object),
      solutionMenu: () => this.solutionMenu(),
      projectMenu: (project) => this.projectMenu(project),
      objectMenu: (object) => this.objectMenu(object),
      rename: (id, name) => this.rename(id, name),
      remove: (id) => this.removeAsked(id),
      newSolution: () => this.newSolution(),
    });
    this.applicationExplorer = new ApplicationExplorer({
      solution: () => this.solution,
      expanded: this.expanded,
      viewChanged: () => this.storeView(),
      chosen: () => this.look('explorer'),
      open: (id) => this.openAny(id),
      menu: (id) => (id.startsWith(PRACTICE) ? this.practiceMenu(id) : this.objectMenu(this.solution!.get(id)!)),
      close: () => this.toggleExplorer(false),
    });
    this.dataView = new DataView({
      tables: async () => [{ label: 'Tables of this solution', names: this.ownTables() }, { label: 'Practice tables', names: PRACTICE_NAMES }],
      view: async (table) => {
        const { nextRecId, tables } = await this.rows.of(this.dataId);
        return this.language.view(this.files, table, { nextRecId, tables });
      },
      isChanged: () => this.rows.isChanged(this.dataId),
      reset: () => void this.resetRows(),
    });
    this.debug = new Debugger({
      runner: this.runner,
      language: this.language,
      breaks: this.view.breaks,
      store: () => this.storeView(),
      sources: () => this.files,
      fileName: (id) => this.nameOf(id),
      editorOf: () => this.codeEditor,
      open: (file) => this.activeTab?.id === file && this.activeTab.part === 'code' ? undefined : this.openCode(file),
      resumed: () => this.setRunning(true),
    });
    this.panel = new Panel({
      names: VIEWS,
      hint: 'Press Start to run the startup object. What it says with info, warning and error appears here.',
      content: { output: this.output.element, debug: this.debug.view.element, data: this.dataView.element },
      shown: () => this.refreshData(),
      fileName: (id) => this.nameOf(id),
      goTo: (at) => this.goTo(at as ShownError),
      fix: (d, fix) => this.fix(d, fix),
    });
    this.panel.show('output', true);

    this.drawFrame();
    this.themes.apply();
    this.showSaved(db ? 'saved' : 'none');
    addTaps();
    addEventListener('keydown', (e) => this.key(e), true);
    addEventListener('pagehide', () => void this.saver?.flush());
    document.addEventListener('visibilitychange', () => document.hidden && void this.saver?.flush());
  }

  // ---- the frame

  private drawFrame(): void {
    const { root, view } = this;
    const draw = (): void => {
      root.style.setProperty('--left', `clamp(180px, ${view.left}px, 34vw)`);
      root.style.setProperty('--right', `clamp(230px, ${view.right}px, 40vw)`);
      root.style.setProperty('--tree', `clamp(90px, ${view.tree}px, 100vh - 330px)`);
      root.style.setProperty('--panel', `clamp(90px, ${view.panel}px, 100vh - 280px)`);
      root.classList.toggle('has-explorer', view.explorer);
      this.applicationExplorer.element.hidden = !view.explorer;
      this.storeView();
    };
    const size = (key: 'left' | 'right' | 'tree' | 'panel', label: string, direction: 'vertical' | 'horizontal', sign: 1 | -1, max: () => number): HTMLElement =>
      splitter({ label, direction, sign, get: () => view[key], set: (value) => ((view[key] = Math.round(Math.max(90, Math.min(value, max())))), draw()) });
    const separator = (): HTMLElement => h('span', { class: 'tool-gap' });
    this.partTabs.append(...(Object.keys(PARTS) as Part[]).map((part) => h('button', { type: 'button', role: 'tab', 'data-part': part, onclick: () => this.showPart(part) }, PARTS[part])));
    root.replaceChildren(
      h(
        'header',
        {},
        h('div', { class: 'studio-name' }, logo(), h('span', {}, 'Studio')),
        menuBar(this.menus()),
        h('div', { class: 'header-end' }, this.themes.choice, this.themes.next, h('a', { class: 'key small', href: import.meta.env.BASE_URL, title: 'The simple page: write X++ and run it' }, 'Playground')),
      ),
      h(
        'div',
        { class: 'tools', role: 'toolbar', 'aria-label': 'Tools' },
        iconButton('undo', `Undo (${ctrl}Z)`, () => this.undo()),
        iconButton('redo', `Redo (${ctrl}Y)`, () => this.redo()),
        separator(),
        h('div', { class: 'keys' }, this.buildButton, this.syncButton, this.startButton, this.stepButton, this.stopButton),
        this.targetText,
      ),
      h('button', { type: 'button', class: 'rail', 'aria-expanded': 'false', onclick: () => this.toggleExplorer(true) }, 'Application Explorer'),
      this.applicationExplorer.element,
      size('left', 'Width of the Application Explorer', 'vertical', 1, () => innerWidth * 0.34),
      h('main', {}, this.tabBar, h('div', { class: 'stage' }, this.editorHost), size('panel', 'Height of the results', 'horizontal', -1, () => innerHeight - 280), this.panel.element),
      size('right', 'Width of the Solution Explorer', 'vertical', -1, () => innerWidth * 0.4),
      h('aside', {}, this.solutionExplorer.element, size('tree', 'Height of the Solution Explorer', 'horizontal', 1, () => innerHeight - 330), this.properties.element),
      h('footer', {}, this.statusText, this.cursorText, h('span', { class: 'legal' }, 'A learning tool, not Microsoft\'s compiler, and not affiliated with Microsoft.'), this.savedText),
      this.partTabs,
    );
    this.editorHost.append(this.start, this.debug.bar, ...this.windows.parts);
    new ResizeObserver(() => this.keepTab()).observe(this.tabBar);
    this.showPart('solution');
    draw();
  }

  /** A small screen shows only this part. */
  private showPart(part: Part): void {
    this.root.dataset.part = part;
    if (part === 'explorer' && !this.view.explorer) this.toggleExplorer(true, false);
    for (const tab of this.partTabs.children) tab.setAttribute('aria-selected', String((tab as HTMLElement).dataset.part === part));
    if (part === 'results') this.panel.show(this.panel.view, true);
  }

  private toggleExplorer(isOpen: boolean, hasFocus = true): void {
    this.view.explorer = isOpen;
    this.root.classList.toggle('has-explorer', isOpen);
    this.applicationExplorer.element.hidden = !isOpen;
    this.storeView();
    if (!hasFocus) return;
    if (isOpen) this.applicationExplorer.focus();
    else this.root.querySelector<HTMLElement>('.rail')!.focus();
  }

  private storeView(): void {
    this.view.expanded = [...this.expanded];
    saveStudioView(this.view);
  }

  private showSaved(state: 'saving' | 'saved' | 'failed' | 'none'): void {
    const text = { saving: 'Saving…', saved: 'Saved in this browser', failed: 'Not saved: the browser refuses to store the files', none: 'Not saved: this browser window does not store files' }[state];
    this.savedText.replaceChildren(icon('drive'), text);
    this.savedText.classList.toggle('problem', state === 'failed' || state === 'none');
  }

  private async loadEditor(): Promise<void> {
    const look = async <K extends 'hint' | 'call' | 'same'>(id: string, offset: number, what: K) => (await this.language.look(this.files, id, offset, what))[what];
    this.codeEditor = await createEditor({
      changed: (id, text) => {
        this.debug.edited(id);
        this.solution?.setCode(id, text);
      },
      cursor: (line, col) => {
        this.cursorLine = line;
        this.cursorText.textContent = `Line ${line}, column ${col}`;
      },
      toggleBreak: (id, line) => void this.debug.toggle(id, line),
      breaksMoved: (id, lines) => this.debug.setLines(id, lines, true),
      suggest: (id, offset) => this.language.suggest(this.files, id, offset),
      hint: async (id, offset) => {
        const hint = await this.debug.withValue(id, this.codeOf(id), offset, await look(id, offset, 'hint'));
        // Behind the code, the file for the engine has the design. The editor does not show that.
        return hint?.place && hint.place.start >= this.codeOf(hint.place.file).length ? { ...hint, place: undefined } : hint;
      },
      call: (id, offset) => look(id, offset, 'call'),
      same: async (id, offset) => (await look(id, offset, 'same')) ?? [],
      rename: (id, offset, to) => this.renameSymbol(id, offset, to),
      format: (text) => this.language.format(text),
      textOf: (id) => this.codeOf(id),
      goTo: (id, line, col) => this.openCode(id, line, col),
    });
    this.editorHost.prepend(this.codeEditor.element);
    this.codeEditor.element.hidden = true;
    this.themes.apply();
    this.showActive();
    void this.check();
  }

  // ---- solutions

  /** The playground sends a project along in the address: #project=... */
  private async receive(): Promise<boolean> {
    const id = /^#project=([\w-]+)$/.exec(location.hash)?.[1];
    if (!id) return false;
    history.replaceState(null, '', location.pathname);
    try {
      const workspace = new Workspace(await (await Database.open()).load(), []);
      const project = workspace.get(id);
      if (!project) {
        showToast('This project is not saved in the browser, so Studio cannot copy it');
        return false;
      }
      const files = workspace.files(id).map((f): FoFile => ({ kind: f.kind as FoFile['kind'], name: f.name, text: f.text ?? '' }));
      const made = fromPlayground(project.name, files);
      await this.takeIn(made);
      const words = `Copied ${count(made.objects.length, 'object')} from the playground. The project there stays as it is.`;
      if (made.left.length) showReport(`Opened ${project.name}`, `${words} These could not come along:`, made.left);
      else showToast(words);
      return true;
    } catch (e) {
      console.error(e);
      showToast('This project did not open. It is still in the playground');
      return false;
    }
  }

  private async takeIn({ info, objects }: Imported): Promise<void> {
    await this.db?.save({ put: [info, ...objects], remove: [] });
    await this.open(info, objects);
  }

  private async solutions(): Promise<StoredSolution[]> {
    return ((await this.db?.solutions()) ?? []).sort((a, b) => b.opened - a.opened);
  }

  /** Opens what was open the last time. */
  private async reopen(): Promise<void> {
    const found = (await this.solutions()).find((s) => s.id === this.view.solution);
    if (found) await this.open(found);
    else {
      this.renderAll();
      await this.drawStart();
    }
  }

  private async open(info: StoredSolution, objects?: StoredObject[]): Promise<void> {
    const isSame = this.view.solution === info.id;
    await this.leave();
    const solution = new Solution({ ...info, opened: Date.now() }, objects ?? (await this.db?.objects(info.id)) ?? []);
    this.solution = solution;
    this.saver?.add({ put: [solution.info], remove: [] });
    solution.onChange = (change, isRemote) => {
      if (!isRemote) this.saver?.add(change);
      this.changed(change.put.filter(isObject), change.remove);
    };
    if (!isSame) Object.assign(this.view, { solution: info.id, tabs: this.view.tabs.filter((tab) => tab === SCHEMA_TAB), active: undefined });
    this.view.tabs = this.view.tabs.filter((tab) => this.exists(tab));
    if (!this.view.active || !this.view.tabs.includes(this.view.active)) this.view.active = isSame ? this.view.tabs.at(-1) : undefined;
    this.dataView.choose('');
    this.expanded.add('solution');
    for (const p of info.projects) this.expanded.add(p.id);
    this.storeView();
    this.renderAll();
    this.solutionExplorer.choose(this.active?.id ?? info.startup);
    this.look('solution');
    void this.check();
  }

  /** Puts away all that belongs to the open solution. */
  private async leave(): Promise<void> {
    this.runner.stop();
    await this.saver?.flush();
    for (const tab of this.view.tabs) this.forget(tab);
    this.solution = undefined;
    this.engine = undefined;
    this.problems = [];
    this.built.clear();
    this.output.clear();
    this.panel.clear();
    this.panel.showErrors([]);
  }

  private async close(): Promise<void> {
    await this.leave();
    Object.assign(this.view, { solution: undefined, tabs: this.view.tabs.filter((tab) => tab === SCHEMA_TAB), active: undefined });
    this.storeView();
    this.renderAll();
    await this.drawStart();
    this.start.querySelector<HTMLElement>('button')?.focus();
  }

  /** What stands in the middle while no solution or no object is open. */
  private async drawStart(): Promise<void> {
    if (this.solution) {
      this.start.replaceChildren(
        h('h2', {}, this.solution.info.name),
        h('p', {}, this.solution.objects.size ? 'Open an object from the Solution Explorer on the right.' : 'This solution is empty. Add its first object.'),
        h('div', { class: 'empty-keys' }, h('button', { type: 'button', class: 'key strong', onclick: () => this.newItem() }, icon('plus'), 'Add new item')),
      );
      return;
    }
    const all = await this.solutions();
    this.start.replaceChildren(
      h('h2', {}, 'Practise X++ development'),
      h('p', { class: 'start-text' }, 'Design tables, data types and enums, write X++ and run it, with the windows and names that you know from Visual Studio. No Dynamics 365 environment is needed.'),
      h('div', { class: 'empty-keys' },
        h('button', { type: 'button', class: 'key strong', onclick: () => this.newSolution() }, icon('plus'), 'New solution'),
        h('button', { type: 'button', class: 'key', onclick: () => this.import() }, icon('upload'), 'Import a .zip'),
        h('button', { type: 'button', class: 'key', onclick: () => this.openSchema() }, icon('search'), 'Explore the F&O tables')),
      ...(all.length ? [h('h3', {}, 'Your solutions'), h('ul', { class: 'start-list' }, ...all.map((s) => h('li', {}, h('button', { type: 'button', onclick: () => void this.open(s) }, icon('project'), h('span', {}, s.name), h('small', {}, new Date(s.opened).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' }))))))] : []),
      h('p', { class: 'start-legal' }, 'XFORGE Studio is a learning tool. It is not Microsoft\'s compiler and not affiliated with Microsoft.'),
    );
  }

  private newSolution(): void {
    let isModelTyped = false;
    askForm({
      title: 'New solution',
      text: 'A solution holds your projects. The first project gets the same name.',
      fields: [
        { key: 'name', label: 'Name', value: 'MySolution' },
        { key: 'model', label: 'Model', value: 'MySolution', help: 'The part of F&O that your objects belong to. Its files go into a folder with this name.' },
      ],
      confirm: 'Create',
      typed: ({ name }, key, set) => {
        if (key === 'model') isModelTyped = true;
        else if (!isModelTyped) set('model', modelName(name));
      },
      done: ({ name, model }) => {
        if (!/^\w[\w .-]*$/.test(name)) return 'Give the solution a name with letters, digits, blanks, dots and _.';
        if (!/^[A-Za-z_]\w*$/.test(model)) return 'The name of a model has only letters, digits and _.';
        return () => void this.open(newSolution(name, model), []).then(() => this.solutionExplorer.focus());
      },
    });
  }

  private async chooseSolution(): Promise<void> {
    const all = await this.solutions();
    if (!all.length) return showToast('There is no solution in this browser yet', { label: 'New solution', run: () => this.newSolution() });
    askForm({
      title: 'Open solution',
      fields: [{ key: 'id', label: 'Solution', value: this.solution?.info.id ?? all[0].id, choices: all.map((s) => ({ value: s.id, label: s.name })) }],
      confirm: 'Open',
      done: ({ id }) => {
        return () => void this.open(all.find((s) => s.id === id)!).then(() => this.solutionExplorer.focus());
      },
    });
  }

  private deleteSolution(): void {
    const { info, objects } = this.solution!;
    confirmStep(`Delete ${info.name}?`, `The solution goes away with its ${count(objects.size, 'object')} and the rows of its tables. Nothing can bring it back, except a .zip that you have exported.`, 'Delete', () => {
      void this.close().then(() => this.db?.removeSolution(info.id)).then(() => this.drawStart());
    });
  }

  // ---- in and out

  private import(): void {
    const input = h('input', { type: 'file', accept: '.zip,application/zip' });
    input.addEventListener('change', () => input.files?.[0] && void this.importFile(input.files[0]));
    input.click();
  }

  private async importFile(file: File): Promise<void> {
    try {
      const made = importSolution(await readZip(new Uint8Array(await file.arrayBuffer())), file.name.replace(/\.\w+$/, ''));
      await this.takeIn(made);
      const words = `Imported ${count(made.objects.length, 'file')} into the solution ${made.info.name}`;
      if (made.left.length) showReport(`Imported ${made.info.name}`, 'These stayed out:', made.left);
      else showToast(words);
    } catch (e) {
      if (!(e instanceof ImportProblem || e instanceof ZipProblem)) console.error(e);
      showToast(e instanceof ImportProblem || e instanceof ZipProblem ? e.message : 'This file did not open. Is it a .zip with XML files of F&O?');
    }
  }

  private async export(only?: string): Promise<void> {
    const entries: Entry[] = exportSolution(this.solution!, only);
    const name = `${only === undefined ? this.solution!.info.name : this.solution!.project(only)!.name}.zip`;
    const url = URL.createObjectURL(new Blob([await writeZip(entries)], { type: 'application/zip' }));
    h('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    this.output.line(`Exported ${name} with ${count(entries.length - 2, 'file')} of the model`);
    showToast(`Exported ${name}. The rows of the tables do not go along`);
  }

  // ---- changes

  /** An object, or the solution itself, is not what it was. */
  private changed(put: StoredObject[], remove: string[]): void {
    this.engine = undefined;
    for (const id of remove) {
      for (const tab of this.view.tabs.filter((t) => t.endsWith(`:${id}`))) this.closeTab(tab);
      if (this.view.breaks[id]) this.debug.setLines(id, []);
    }
    for (const { id } of put) {
      if (this.solution!.file(id)?.hasCode) this.codeEditor?.setText(id, this.codeOf(id));
      this.designers.get(id)?.render();
    }
    this.solutionExplorer.render();
    if (this.view.explorer) this.applicationExplorer.render();
    this.renderTabs();
    this.showTarget();
    if (!this.view.active) void this.drawStart();
    if (this.view.active === SCHEMA_TAB) void this.schema?.render();
    this.showSheet();
    this.checkSoon();
  }

  /** Tries a change. Somebody reads why it does not work. */
  private attempt<T>(change: () => T): T | undefined {
    try {
      return change();
    } catch (e) {
      if (!(e instanceof DesignProblem)) throw e;
      showToast(e.message);
      return undefined;
    }
  }

  private undo(): void {
    this.showStep(this.solution?.undo());
  }

  private redo(): void {
    this.showStep(this.solution?.redo());
  }

  private showStep(ids: string[] | undefined): void {
    if (!ids?.length) return showToast('There is nothing more to bring back. The code editor has an Undo of its own');
    const id = ids.find((x) => this.solution!.get(x));
    if (id && this.active?.id !== id && this.solution!.file(id)) this.solutionExplorer.choose(id);
  }

  private rename(id: string, name: string): string | undefined {
    try {
      const solution = this.solution!;
      if (id === 'solution') {
        if (!name) return 'Give the solution a name.';
        solution.setInfo({ name });
      } else if (solution.project(id)) solution.setProject(id, { name });
      else solution.rename(id, name);
      return undefined;
    } catch (e) {
      if (e instanceof DesignProblem) return e.message;
      throw e;
    }
  }

  private removeAsked(id: string): void {
    const solution = this.solution!;
    const object = solution.get(id);
    if (object) {
      solution.remove(id);
      return showToast(`Deleted ${object.name}`, { label: 'Undo', run: () => this.undo() });
    }
    const project = solution.project(id);
    if (!project) return;
    this.attempt(() => {
      solution.removeProject(id);
      showToast(`Removed the project ${project.name}`, { label: 'Undo', run: () => this.undo() });
    });
  }

  /** F2 in the code. Names of the design change in the design. */
  private async renameSymbol(id: string, offset: number, to: string): Promise<string | undefined> {
    const { files } = this;
    const result = await this.language.rename(files, id, to, offset);
    if (!result.ok) return result.reason;
    if (result.uses.some((u) => u.start >= this.codeOf(u.file).length)) return 'This name is part of a design too. Change it there, and then in the code.';
    if (files !== this.files) return 'The code has changed in the meantime. Try it again.';
    const solution = this.solution!;
    const uses = Map.groupBy(result.uses, (u) => u.file);
    const file = result.isClass ? solution.find(result.old) : undefined;
    if (file) {
      const problem = this.rename(file.id, to);
      if (problem) return problem;
    }
    for (const [own, places] of uses) {
      const edits = places.map(({ start, end }) => ({ start, end, text: to }));
      // The new name of an object has changed its code already.
      if (own === file?.id) edits.splice(0, edits.length, ...edits.filter((e) => this.codeOf(own).slice(e.start, e.end).toLowerCase() === result.old.toLowerCase()));
      if (own === this.active?.id && this.codeEditor?.apply) this.codeEditor.apply(edits);
      else {
        solution.setCode(own, edits.sort((x, y) => y.start - x.start).reduce((t, e) => t.slice(0, e.start) + e.text + t.slice(e.end), this.codeOf(own)));
        this.codeEditor?.setText(own, this.codeOf(own));
      }
    }
    showToast(`Changed ${result.old} to ${to} in ${count(result.uses.length, 'place')}`);
    return undefined;
  }

  // ---- new objects

  private get project(): Project | undefined {
    const { solution } = this;
    if (!solution) return undefined;
    return solution.project(this.solutionExplorer.projectId ?? '') ?? solution.project(solution.get(this.active?.id)?.project ?? '') ?? solution.project(solution.info.startup);
  }

  private newItem(project = this.project): void {
    const { solution } = this;
    if (!solution || !project) return this.newSolution();
    const free = (start: string): string => {
      let n = 1;
      while (solution.find(`${start}${n}`)) n++;
      return `${start}${n}`;
    };
    askNewItem(ITEMS, free, ({ kind, type, code }, name) => {
      try {
        const made = solution.add(project.id, ObjectFile.create(kind, name, { type, code: code?.(name) }));
        return () => this.openObject(made);
      } catch (e) {
        if (e instanceof DesignProblem) return e.message;
        throw e;
      }
    });
  }

  /** A form over a table, with a menu item that opens it. */
  private newFormFor(table: StoredObject, pattern: Pattern): void {
    const solution = this.solution!;
    this.attempt(() => {
      const file = solution.file(table.id)!;
      const types = new DataTypes(solution.sources);
      const fields = tableFields(table.id, file, types).flatMap(({ name, type }): FormSource['fields'] => {
        const path = file.list('', 'Fields').find((p) => file.value(p, 'Name') === name);
        const kind = path && file.typeOf(path).replace('AxTableField', '');
        const isCheck = /\bNoYes$/i.test(types.of(type)?.type ?? type);
        const control = { String: 'String', Int: 'Integer', Int64: 'Int64', Real: 'Real', Date: 'Date', UtcDateTime: 'DateTime', Enum: isCheck ? 'CheckBox' : 'ComboBox' }[kind ?? ''];
        return control ? [{ name, kind: control }] : [];
      });
      let name = `${table.name}Form`;
      for (let n = 2; solution.find(name); n++) name = `${table.name}Form${n}`;
      const caption = file.value('', 'Label') || table.name;
      const form = solution.add(table.project, ObjectFile.create('AxForm', name, { type: pattern, source: { table: table.name, caption, fields } }));
      const item = ObjectFile.create('AxMenuItemDisplay', name);
      item.set('', 'Label', caption);
      item.set('', 'Object', name);
      solution.add(table.project, item);
      this.openObject(form);
    });
  }

  /** Loan.Fleet, in the project of the table. */
  private createExtension({ name, project, kind }: StoredObject): void {
    const solution = this.solution!;
    this.attempt(() => {
      const model = solution.project(project)!.model;
      let own = `${name}.${model}`;
      for (let n = 2; solution.find(own); n++) own = `${name}.${model}${n}`;
      this.openObject(solution.add(project, ObjectFile.create(kind === 'AxForm' ? 'AxFormExtension' : 'AxTableExtension', own)));
    });
  }

  private newProject(): void {
    askForm({
      title: 'Add new project',
      fields: [{ key: 'name', label: 'Name', value: 'Project2' }, { key: 'model', label: 'Model', value: this.project?.model ?? 'Model', help: 'Its files go into the folder of this model.' }],
      confirm: 'Add',
      done: ({ name, model }) => {
        try {
          const made = this.solution!.addProject(name, model);
          this.expanded.add(made.id);
          this.solutionExplorer.choose(made.id);
          return () => this.solutionExplorer.focus();
        } catch (e) {
          if (e instanceof DesignProblem) return e.message;
          throw e;
        }
      },
    });
  }

  private newMethod(id: string): void {
    const solution = this.solution!;
    const code = this.codeOf(id);
    const names = new Set(solution.file(id)!.methodNames.map((n) => n.toLowerCase()));
    let n = 1;
    while (names.has(`method${n}`)) n++;
    const at = code.lastIndexOf('}');
    if (at < 0) return this.openCode(id);
    const before = code.slice(0, at).replace(/\s+$/, '');
    const text = `${before}\n${before.endsWith('{') ? '' : '\n'}    public void method${n}()\n    {\n    }\n\n`;
    solution.setCode(id, text + code.slice(at));
    this.codeEditor?.setText(id, this.codeOf(id));
    this.openCode(id, before.split('\n').length + (before.endsWith('{') ? 1 : 2), 17);
  }

  // ---- tabs

  private get activeTab(): { part: 'design' | 'code'; id: string } | undefined {
    const [, part, id] = /^(design|code):(.*)$/.exec(this.view.active ?? '') ?? [];
    return part ? { part: part as 'design' | 'code', id } : undefined;
  }

  private get active(): { part: 'design' | 'code'; id: string } | undefined {
    return this.activeTab;
  }

  private fileOf(id: string): ObjectFile | undefined {
    return id.startsWith(PRACTICE) ? practiceTable(id.slice(1)) : this.solution?.file(id);
  }

  private nameOf(id: string): string {
    return this.fileOf(id)?.name ?? this.solution?.get(id)?.name ?? 'a deleted object';
  }

  private codeOf(id: string): string {
    return id.startsWith(PRACTICE) ? (this.fileOf(id)?.code ?? '') : (this.solution?.codeOf(id) ?? '');
  }

  private exists(tab: string): boolean {
    if (tab === SCHEMA_TAB) return true;
    const file = this.fileOf(tab.slice(tab.indexOf(':') + 1));
    return file !== undefined && (tab.startsWith('design:') ? file.kind !== 'AxClass' : file.hasCode);
  }

  /** Two clicks or Enter: the design, and for a class its code. */
  private openObject({ id, kind }: Pick<StoredObject, 'id' | 'kind'>): void {
    if (kind === 'AxClass') this.openCode(id);
    else if (kind === 'File') showToast('XFORGE Studio keeps this file and exports it again. It cannot show it yet');
    else this.openDesign(id);
  }

  private openAny(id: string): void {
    const file = this.fileOf(id);
    if (file) this.openObject({ id, kind: file.kind });
  }

  private openDesign(id: string, path?: Path, tag?: string): void {
    this.showTab(`design:${id}`);
    const designer = this.designers.get(id);
    if (path !== undefined) designer?.reveal(path);
    if (tag) this.properties.focus(tag);
    else designer?.focus();
  }

  private openCode(id: string, line?: number, col = 1): void {
    this.showTab(`code:${id}`);
    if (line) this.codeEditor?.goTo(line, col);
    this.codeEditor?.focus();
  }

  /** Opens the code at a method. */
  private openMethod(id: string, method?: string): void {
    const at = method === undefined ? -1 : new RegExp(`^(?![ \\t]*//).*\\b${method}\\s*\\(`, 'im').exec(this.codeOf(id))?.index ?? -1;
    if (at < 0) return this.openCode(id);
    this.openCode(id, this.codeOf(id).slice(0, at).split('\n').length, 5);
  }

  private showTab(tab: string): void {
    const { view } = this;
    if (!view.tabs.includes(tab)) view.tabs.push(tab);
    view.active = tab;
    this.storeView();
    this.showPart('editor');
    this.renderTabs();
    this.showActive();
  }

  private showActive(): void {
    const { active } = this;
    const isCode = active?.part === 'code';
    const isSchema = this.view.active === SCHEMA_TAB;
    this.start.hidden = active !== undefined || isSchema;
    this.root.classList.toggle('has-schema', isSchema);
    if (isSchema && this.schema) void this.schema.render();
    else if (isSchema) this.addSchema();
    if (this.schema) this.schema.element.hidden = !isSchema;
    if (this.codeEditor) this.codeEditor.element.hidden = !isCode;
    for (const [id, designer] of this.designers) designer.element.hidden = isCode || id !== active?.id;
    this.cursorText.textContent = '';
    if (!active) {
      this.subject = 'solution';
      if (!isSchema) void this.drawStart();
    } else {
      if (isCode && this.codeEditor) {
        this.codeEditor.show(active.id, this.codeOf(active.id), { readOnly: active.id.startsWith(PRACTICE) });
        this.markErrors(active.id);
        this.debug.draw(active.id);
      } else if (!isCode && !this.designers.has(active.id)) this.addDesigner(active.id);
      if (!active.id.startsWith(PRACTICE)) this.solutionExplorer.choose(active.id, true);
      this.subject = 'editor';
    }
    this.showSheet();
    this.showTarget();
  }

  private addSchema(): void {
    this.schema = new SchemaExplorer({
      files: this.schemaFiles,
      world: async () => {
        const tables = await this.schemaFiles.tables();
        const { files } = this;
        if (this.world?.files !== files) this.world = { files, world: new TableWorld(tables, knownTables(this.sources)) };
        return this.world.world;
      },
      addClass: () => (this.solution && this.project ? ({ name, text }) => this.addClass(name, text) : undefined),
      open: ({ id, name }) => this.openDesign(id ?? PRACTICE + name),
      placeChanged: (place) => {
        this.view.schema = place;
        this.storeView();
      },
    }, this.view.schema);
    this.editorHost.append(this.schema.element);
  }

  private openSchema(place?: Place): void {
    this.showTab(SCHEMA_TAB);
    if (place) this.schema!.go(place);
    this.schema!.focus();
  }

  /** Makes a runnable class and opens it. */
  private addClass(start: string, text: string): void {
    const solution = this.solution!;
    let name = start;
    for (let n = 2; solution.find(name); n++) name = `${start}${n}`;
    this.attempt(() => this.openObject(solution.add(this.project!.id, ObjectFile.create('AxClass', name, { code: selectClass(name, text) }))));
  }

  private addDesigner(id: string): void {
    const isReadOnly = id.startsWith(PRACTICE);
    const designer = new Designer(id, {
      file: () => this.fileOf(id),
      isReadOnly,
      problems: () => this.problems.filter((p) => p.id === id),
      edit: (change) => this.attempt(() => this.solution!.edit(id, change)),
      rename: (path, name) => (path === '' ? this.solution!.rename(id, name) : this.solution!.edit(id, (f) => f.set(path, 'Name', name))),
      viewCode: (method) => this.openMethod(id, method),
      access: () => (/^AxSecurity/.test(this.fileOf(id)?.kind ?? '') ? accessOf(this.sources.find((s) => s.id === id)!, this.sources) : undefined),
      newMethod: () => this.newMethod(id),
      copy: (code) => void navigator.clipboard.writeText(code).then(() => showToast('Copied. Paste the method into a class.'), () => showToast('The browser did not allow it.')),
      properties: (tag) => this.focusProperties(tag),
      chosen: () => this.look('editor'),
      expanded: this.expanded,
      viewChanged: () => this.storeView(),
    });
    this.designers.set(id, designer);
    this.editorHost.append(designer.element);
  }

  private forget(tab: string): void {
    if (tab === SCHEMA_TAB) return;
    const id = tab.slice(tab.indexOf(':') + 1);
    if (tab.startsWith('code:')) return void this.codeEditor?.close(id);
    this.designers.get(id)?.element.remove();
    this.designers.delete(id);
  }

  private closeTab(tab: string): void {
    const { view } = this;
    const at = view.tabs.indexOf(tab);
    if (at < 0) return;
    view.tabs.splice(at, 1);
    this.forget(tab);
    if (view.active === tab) {
      view.active = view.tabs[Math.min(at, view.tabs.length - 1)];
      this.showActive();
    }
    this.storeView();
    this.renderTabs();
  }

  private renderTabs(): void {
    const { view, tabBar } = this;
    const hadFocus = tabBar.contains(document.activeElement);
    tabBar.replaceChildren(...view.tabs.map((tab) => {
      const [part, id] = [tab.slice(0, tab.indexOf(':')), tab.slice(tab.indexOf(':') + 1)];
      const file = this.fileOf(id);
      const name = tab === SCHEMA_TAB ? 'Schema explorer' : part === 'design' ? `${this.nameOf(id)} [Design]` : `${this.nameOf(id)}.xpp`;
      const isActive = tab === view.active;
      const errors = this.problems.filter((p) => p.id === id && (p.path !== undefined) === (part === 'design')).length;
      return h(
        'div',
        { class: `tab${isActive ? ' active' : ''}${errors ? ' has-errors' : ''}`, onauxclick: (e: MouseEvent) => e.button === 1 && this.closeTab(tab) },
        h('button', {
          type: 'button', role: 'tab', 'aria-selected': String(isActive), tabindex: isActive ? 0 : -1,
          onclick: () => this.showTab(tab),
          onkeydown: (e: KeyboardEvent) => this.tabKey(e, tab),
        }, icon(tab === SCHEMA_TAB ? 'search' : part === 'code' ? 'class' : file?.kind === 'AxTable' || file?.kind === 'AxTableExtension' ? 'table' : file?.kind === 'AxEnum' ? 'enum' : file?.kind === 'AxForm' || file?.kind === 'AxFormExtension' ? 'form' : file?.kind === 'AxMenuItemDisplay' ? 'link' : file?.kind === 'AxQuery' ? 'view' : file?.kind.startsWith('AxSecurity') ? 'key' : 'type'), name),
        iconButton('close', `Close ${name}`, () => this.closeTab(tab)),
      );
    }));
    this.keepTab();
    if (hadFocus) tabBar.querySelector<HTMLElement>('[aria-selected=true]')?.focus();
  }

  /** With many tabs, the active one stays on the screen. */
  private keepTab(): void {
    this.tabBar.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  private tabKey(e: KeyboardEvent, tab: string): void {
    const { tabs } = this.view;
    if (e.key === 'Delete') this.closeTab(tab);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') this.showTab(tabs[(tabs.indexOf(tab) + (e.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length]);
    else return;
    e.preventDefault();
    this.tabBar.querySelector<HTMLElement>('[aria-selected=true]')?.focus();
  }

  private renderAll(): void {
    this.solutionExplorer.render();
    this.applicationExplorer.render();
    this.renderTabs();
    this.showActive();
    this.refreshData();
  }

  // ---- properties

  /** Somebody stands in another tree now. */
  private look(subject: Studio['subject']): void {
    this.subject = subject;
    this.showSheet();
  }

  private showSheet(): void {
    this.properties.show(this.sheet());
  }

  private sheet(): PropertySheet | undefined {
    const { solution, active, subject } = this;
    const ofNode = (id: string, path: Path): PropertySheet | undefined => {
      const file = this.fileOf(id);
      const isPractice = id.startsWith(PRACTICE);
      return file && nodeSheet({
        id, path, file, solution, types: this.types,
        set: isPractice ? undefined : (tag, value) => {
          if (path === '' && tag === 'Name') return this.rename(id, value);
          try {
            solution!.edit(id, (f) => setProperty(f, path, tag, value));
            return undefined;
          } catch (e) {
            if (e instanceof DesignProblem) return e.message;
            throw e;
          }
        },
      });
    };
    if (subject === 'explorer') {
      const chosen = this.applicationExplorer.chosen;
      if (chosen === undefined) return undefined;
      return this.fileOf(chosen) ? ofNode(chosen, '') : systemSheet(chosen);
    }
    if (subject === 'editor' && active) {
      const path = active.part === 'design' ? this.designers.get(active.id)?.chosen?.path : '';
      return ofNode(active.id, path ?? '');
    }
    const chosen = this.solutionExplorer.chosen;
    if (!solution || chosen === undefined) return undefined;
    if (chosen === 'solution') return solutionSheet(solution, (name) => this.rename('solution', name));
    const project = solution.project(chosen);
    if (project) return projectSheet(solution, project, (values) => {
      try {
        solution.setProject(project.id, values);
        return undefined;
      } catch (e) {
        if (e instanceof DesignProblem) return e.message;
        throw e;
      }
    });
    const object = solution.get(chosen);
    return object ? (ofNode(chosen, '') ?? systemSheet(object.name)) : systemSheet(chosen);
  }

  private focusProperties(tag?: string): void {
    this.showPart('props');
    this.properties.focus(tag);
  }

  // ---- the engine

  private get types(): DataTypes {
    return new DataTypes(this.solution?.sources ?? []);
  }

  private get sources(): Source[] {
    return this.solution?.sources ?? [];
  }

  /** What the engine gets. Made once for each change. */
  private get files(): SourceFile[] {
    this.engine ??= engineFiles(this.sources, this.solution?.labels);
    return this.engine.files;
  }

  private checkSoon(): void {
    this.checkNumber++;
    clearTimeout(this.checkTimer);
    this.checkTimer = setTimeout(() => void this.check(), CHECK_DELAY);
  }

  private async check(): Promise<Problem[]> {
    const number = ++this.checkNumber;
    const { files, sources } = this;
    const own = this.engine!.problems;
    const found = files.length ? await this.language.check(files) : [];
    const problems = [...own, ...this.draftProblems(), ...problemsOf(found, files, sources)];
    if (number === this.checkNumber) this.showProblems(problems);
    return problems;
  }

  /** Code that the engine understands, but the file of the object cannot take. */
  private draftProblems(): Problem[] {
    return this.sources.flatMap(({ id, name, file, draft }) => {
      const reason = draft === undefined ? undefined : ObjectFile.read(file.xml)!.setCode(draft);
      return reason && !/\{ or a \}/.test(reason) ? [{ id, line: 1, col: 1, message: `The file of ${name} cannot take this code: ${reason}. It has one class with the name ${name}.` }] : [];
    });
  }

  private showProblems(problems: Problem[]): void {
    const count = (list: Problem[]): string => list.map((p) => `${p.id}/${p.path ?? ':'}`).join();
    const isOther = count(problems) !== count(this.problems);
    this.problems = problems;
    this.panel.showErrors(problems.map((p) => this.shown(p)));
    if (this.active?.part === 'code') this.markErrors(this.active.id);
    if (!isOther) return;
    this.solutionExplorer.render();
    for (const designer of this.designers.values()) designer.render();
    this.renderTabs();
  }

  private shown({ id, message, path, tag, line = 1, col = 1, diagnostic }: Problem): ShownError {
    const file = path === undefined ? undefined : this.fileOf(id);
    const where = file && path ? `${file.shapeOf(path)?.what ?? 'node'} ${titleOf(file, path)}` : 'Design';
    const base: Diagnostic = diagnostic ?? { file: id, message, start: 0, end: 0, line, col, endLine: line, endCol: col + 1, code: 'name' };
    return { ...base, file: id, message, path, tag, place: file ? where[0].toUpperCase() + where.slice(1) : undefined };
  }

  private markErrors(id: string): void {
    this.codeEditor?.setErrors(id, this.problems.filter((p) => p.id === id && p.path === undefined).map((p) => this.shown(p)));
  }

  private goTo(at: ShownError): void {
    if (at.path !== undefined) this.openDesign(at.file, at.path, at.tag);
    else if (this.fileOf(at.file)?.hasCode) this.openCode(at.file, at.line, at.col);
    else this.openAny(at.file);
  }

  private fix(d: Diagnostic, fix: Fix): void {
    this.openCode(d.file, d.line, d.col);
    this.codeEditor?.apply?.(fix.edits);
  }

  // ---- Build

  /** What Build has to look at again after a change. All objects see each other. */
  private get stamp(): string {
    return JSON.stringify(this.files.map((f) => [f.name, f.kind, f.text]));
  }

  /** Checks a project, or all of them. */
  private async build(only?: Project, isFresh = false): Promise<void> {
    const { solution } = this;
    if (!solution || this.runner.running) return;
    void this.saver?.flush();
    this.showPart('results');
    this.showPanel('output');
    this.output.start();
    const projects = only ? [only] : solution.info.projects;
    const { stamp } = this;
    const from = performance.now();
    const wanted = projects.filter((p) => isFresh || this.built.get(p.id) !== stamp);
    const problems = wanted.length ? await this.check() : this.problems;
    let failed = 0;
    for (const project of wanted) {
      const objects = solution.of(project.id);
      this.output.line(`${isFresh ? 'Rebuild' : 'Build'} started: project ${project.name}, model ${project.model}, ${count(objects.filter((o) => o.kind !== 'File').length, 'object')}`, 'head');
      const own = problems.filter((p) => objects.some((o) => o.id === p.id));
      for (const p of own) {
        const { place, line } = this.shown(p);
        this.output.line(`${this.nameOf(p.id)}, ${place ? place[0].toLowerCase() + place.slice(1) : `line ${line}`}: ${p.message}`, 'error');
      }
      this.output.line(own.length ? `${project.name} has ${count(own.length, 'error')}` : `${project.name} has no errors`, own.length ? 'error' : 'good');
      if (own.length) failed++;
      else this.built.set(project.id, stamp);
    }
    const rest = projects.length - wanted.length;
    const parts = [`${wanted.length - failed} succeeded`, `${failed} failed`, `${rest} had no change`];
    this.output.line(`Build: ${parts.join(', ')}. It took ${duration(performance.now() - from)}`, 'head');
    if (failed) this.showPanel('errors');
    this.statusText.textContent = failed ? 'Build failed' : 'Build succeeded';
  }

  private clean(projects: Project[]): void {
    for (const { id } of projects) this.built.delete(id);
    this.showPart('results');
    this.showPanel('output');
    this.output.start();
    for (const { name } of projects) this.output.line(`${name}: the result of the last build is gone. The next build looks at every object again`, 'good');
  }

  // ---- Synchronize

  /** What is different between the design of these tables and the database. A table with errors has to wait. */
  private async databaseChanges(wanted: (source: Source) => boolean): Promise<{ changes: Change[]; notes: string[]; same: number; broken: Source[] }> {
    const problems = await this.check();
    const isBroken = (s: Source): boolean => problems.some((p) => p.id === s.id && p.path !== undefined);
    const tables = this.sources.filter((s) => s.file.kind === 'AxTable' && wanted(s));
    return { ...(await this.database.changes(this.solution!.info.id, this.sources, tables.filter((s) => !isBroken(s)))), broken: tables.filter(isBroken) };
  }

  /** Brings the database up to date and shows the SQL. then runs when nothing stands in the way. */
  private async synchronize(only?: Project, then?: () => void, isSure = false): Promise<void> {
    const { solution } = this;
    if (!solution || this.runner.running) return;
    void this.saver?.flush();
    const from = performance.now();
    const { changes, notes, same, broken } = await this.databaseChanges((s) => !only || solution.get(s.id)?.project === only.id);
    if (solution !== this.solution) return;
    const losing = changes.filter((c) => c.losing && !c.refused.length);
    if (losing.length && !isSure) {
      return askForm({
        title: 'Some values go away', fields: [], confirm: 'Synchronize', text: 'Undo brings the design back, but not the values.', done: () => () => void this.synchronize(only, then, true),
        above: h('ul', { class: 'dialog-list' }, ...losing.map((c) => h('li', {}, c.kind === 'drop' ? `The table ${c.name} is not in the solution any more. It has ${count(c.losing, 'row')}` : `${c.name}: ${c.lost.join(', ')} in ${count(c.losing, 'row')}`))),
      });
    }
    this.showPart('results');
    this.showPanel('output');
    this.output.start();
    this.output.line(`Synchronize started: ${only ? `project ${only.name}` : `solution ${solution.info.name}`}`, 'head');
    for (const { name } of broken) this.output.line(`${name} has errors in its design, so the database keeps what it has. Build shows them`, 'error');
    for (const { refused, sql, kind, losing: rows, name } of changes) {
      if (refused.length) for (const reason of refused) this.output.line(reason, 'error');
      else {
        for (const statement of sql) this.output.line(statement, 'sql');
        if (rows) this.output.line(kind === 'drop' ? `The rows of ${name} are deleted` : `Values of ${name} are gone in ${count(rows, 'row')}`);
      }
    }
    if (changes.some((c) => !c.refused.length && c.sql.some((s) => s.includes(' DROP COLUMN ')))) this.output.line('In SQL Server itself, the start value of a column has to go before the column: DROP CONSTRAINT with the name that the server gave it');
    for (const note of notes) this.output.line(note);
    let isKept = true;
    await this.database.take(solution.info.id, changes).catch((e: unknown) => {
      console.error(e);
      isKept = false;
      this.showSaved('failed');
    });
    const done = (kind: Change['kind']): number => changes.filter((c) => c.kind === kind && !c.refused.length).length;
    const failed = broken.length + changes.filter((c) => c.refused.length).length;
    this.output.line(`Synchronize: ${count(done('create'), 'table')} created, ${done('alter')} changed, ${done('drop')} dropped, ${same} had no change, ${failed} failed. It took ${duration(performance.now() - from)}`, 'head');
    if (!isKept) this.output.line('The browser could not store this. It lasts until the page closes', 'error');
    this.statusText.textContent = failed ? 'Synchronize failed' : 'Synchronized';
    this.refreshData();
    if (!changes.some((c) => c.refused.length)) then?.();
  }

  /** Start needs the tables in the database as they are in the design. */
  private async isSynchronized(mode: RunMode): Promise<boolean> {
    if (!this.sources.some((s) => s.file.kind === 'AxTable')) return true;
    const late = (await this.databaseChanges(() => true)).changes.filter((c) => c.kind !== 'drop');
    if (!late.length) return true;
    this.statusText.textContent = 'Not synchronized';
    askForm({
      title: 'Not synchronized', fields: [], confirm: 'Synchronize and start', isUsual: true,
      text: 'The database does not know the design of these tables yet. In Dynamics 365, a program can stop with an SQL error then.',
      above: h('ul', { class: 'dialog-list' }, ...late.map((c) => h('li', {}, `${c.name}: ${c.words.join(', ')}`))),
      done: () => () => void this.synchronize(undefined, () => this.run(mode)),
    });
    return false;
  }

  private async emptyTable(name: string): Promise<void> {
    const id = this.dataId;
    const before = await this.database.empty(id, name);
    this.refreshData();
    showToast(`${name} has no rows any more`, { label: 'Undo', run: () => void this.rows.set(id, before).then(() => this.refreshData()) });
  }

  // ---- Start

  private isRunnable(object: StoredObject | undefined): boolean {
    if (object?.kind === 'AxForm' || object?.kind === 'AxMenuItemDisplay') return true;
    if (object?.kind !== 'AxClass') return false;
    return this.solution!.file(object.id)!.methodNames.some((n) => n.toLowerCase() === 'main') || /\bextends\s+SysTestCase\b/i.test(this.codeOf(object.id));
  }

  /** What Start runs: the startup object, else the open class, else the only one that can start. */
  private get target(): StoredObject | undefined {
    const { solution } = this;
    const project = solution?.project(solution.info.startup);
    if (!solution || !project) return undefined;
    const chosen = solution.get(project.startup);
    if (chosen) return chosen;
    const open = solution.get(this.active?.id);
    if (open?.project === project.id && this.isRunnable(open)) return open;
    // A form can start too, but a class with main is what a project usually starts with.
    const all = solution.of(project.id).filter((o) => this.isRunnable(o));
    const classes = all.filter((o) => o.kind === 'AxClass');
    return [classes, all].find((list) => list.length === 1)?.[0];
  }

  private showTarget(): void {
    const { target, solution } = this;
    const project = solution?.project(solution.info.startup);
    this.targetText.replaceChildren(...(target ? [h('strong', {}, target.name), h('span', {}, `in ${project!.name}`)] : []));
    this.targetText.title = target ? 'This runs when you press Start' : '';
    this.buildButton.disabled = this.syncButton.disabled = !solution;
    if (!this.runner.running) this.startButton.disabled = this.stepButton.disabled = !solution;
  }

  private step(go: Go): void {
    if (this.debug.isPaused || this.debug.isStepping) this.debug.go(go);
    else if (go !== 'out') this.run('step');
  }

  private run(mode: RunMode = 'usual'): void {
    if (this.debug.isPaused || this.debug.isStepping) return this.debug.go('run');
    const { solution, target } = this;
    if (!solution || this.runner.running || this.isStarting) return;
    if (!target) {
      this.showPanel();
      this.panel.start();
      this.showPart('results');
      const can = solution.of(solution.info.startup).filter((o) => this.isRunnable(o));
      return this.panel.finish({ kind: 'nothing', reason: can.length ? `Choose what to start: right click ${can[0].name} or another one in the Solution Explorer, and then Set as startup object` : 'There is nothing to start yet. Add a Runnable Class (Job): it has a main method' });
    }
    this.isStarting = true;
    void this.saver?.flush();
    void this.isSynchronized(mode).then((is) => {
      if (is && this.solution === solution) return this.begin(solution, target, mode);
      this.isStarting = false;
    }, (e: unknown) => {
      this.isStarting = false;
      throw e;
    });
  }

  private begin(solution: Solution, target: StoredObject, mode: RunMode): void {
    this.showPanel();
    this.panel.start();
    this.panel.hasVariables(false);
    this.showPart('results');
    this.output.line(`Start ${target.name}`, 'head');
    this.setRunning(true);
    void this.startRun(solution, this.behind(target), mode);
  }

  /** A menu item stands for the form or class that it opens. */
  private behind(target: StoredObject): string {
    const object = target.kind === 'AxMenuItemDisplay' ? this.solution!.file(target.id)!.value('', 'Object') : '';
    return (object && this.solution!.find(object)?.id) || target.id;
  }

  private async startRun(solution: Solution, id: string, mode: RunMode): Promise<void> {
    const { files } = this;
    const data = await this.rows.of(solution.info.id);
    const breaks = mode === 'plain' ? [] : this.debug.breaksIn(files);
    this.debug.start(files);
    this.isStarting = false;
    this.runner.run(files, id, data, {
      log: (update) => this.panel.log(update),
      ask: (question, stopped) => (question.kind === 'form' ? this.windows.show(question, stopped) : askQuestion(question, stopped)),
      paused: (stop) => (this.windows.hide(), this.paused(stop)),
      finished: (outcome, changes) => void this.finished(solution.info.id, outcome, changes),
    }, mode === 'step' || breaks.length ? { step: mode === 'step', breaks } : undefined);
  }

  private paused(stop: Stop): void {
    this.setRunning(false);
    this.startWord.textContent = 'Continue';
    this.stopButton.disabled = false;
    this.root.classList.add('paused');
    const isFirst = this.debug.paused(stop);
    this.panel.hasVariables(true);
    if (isFirst) this.showPanel('debug');
    this.statusText.textContent = `Paused. ${this.debug.where}`;
  }

  private setRunning(isRunning: boolean): void {
    clearTimeout(this.runTimer);
    this.startButton.disabled = this.stepButton.disabled = isRunning || !this.solution;
    this.startButton.classList.toggle('down', isRunning);
    this.stopButton.disabled = !isRunning;
    if (isRunning) this.runTimer = setTimeout(() => (this.root.classList.add('running'), (this.statusText.textContent = 'Running…')), 150);
    else this.root.classList.remove('running');
  }

  private async finished(solution: string, outcome: Outcome, changes?: StoredData): Promise<void> {
    this.windows.clear();
    const stopHadFocus = document.activeElement === this.stopButton;
    this.setRunning(false);
    if (stopHadFocus) this.startButton.focus();
    this.root.classList.remove('paused');
    this.startWord.textContent = 'Start';
    const left = outcome.kind === 'failed' ? outcome.left : undefined;
    this.debug.ended(left);
    if (this.panel.view === 'debug') this.panel.show('log', true);
    this.panel.hasVariables(Boolean(left?.calls.some((c) => c.variables.length)));
    const names = [...this.ownTables(), ...PRACTICE_NAMES];
    const tables = Object.keys(changes?.tables ?? {}).map((key) => names.find((n) => n.toLowerCase() === key) ?? 'DirPartyTable');
    this.panel.finish(outcome, tables);
    if (outcome.kind === 'errors') void this.check();
    const words = { done: 'Finished in', stopped: 'Stopped after', failed: 'Ended by an error after' };
    const text = 'ms' in outcome ? `${words[outcome.kind]} ${duration(outcome.ms)}` : 'Not started';
    this.statusText.textContent = text;
    this.output.line(text, outcome.kind === 'done' ? 'good' : 'error');
    if (changes?.files) this.output.line('The program has written text files. XFORGE Studio does not keep them yet', 'error');
    if (!changes) return;
    try {
      await this.rows.merge(solution, { ...changes, files: undefined });
    } catch (e) {
      console.error(e);
      this.showSaved('failed');
    }
    this.refreshData();
  }

  // ---- rows

  /** Without a solution, the Data window shows the practice rows. */
  private get dataId(): string {
    return this.solution?.info.id ?? '';
  }

  private ownTables(): string[] {
    return this.sources.filter(({ file }) => file.kind === 'AxTable' && file.value('', 'TableType') === 'Regular' && !file.isYes('', 'Abstract')).map((s) => s.name).sort();
  }

  private refreshData(): void {
    if (this.panel?.view === 'data') void this.dataView.refresh();
  }

  private async resetRows(): Promise<void> {
    const id = this.dataId;
    const before = await this.rows.reset(id);
    this.refreshData();
    showToast('The practice rows are back, and your own tables are empty', { label: 'Undo', run: () => void this.rows.set(id, before).then(() => this.refreshData()) });
  }

  private showData(table: string): void {
    this.dataView.choose(table);
    this.showView('data');
  }

  /** The schema explorer covers the results until there is something new in them. */
  private showPanel(view?: PanelView): void {
    this.root.classList.remove('has-schema');
    if (view) this.panel.show(view);
  }

  private showView(view: PanelView): void {
    this.showPart('results');
    this.showPanel(view);
    this.root.querySelector<HTMLElement>(`#view-${view}`)?.focus();
  }

  // ---- menus

  private menus(): Record<string, () => MenuEntry[]> {
    const has = (): boolean => this.solution !== undefined;
    const when = (is: boolean, ...entries: MenuEntry[]): MenuEntry[] => (is ? entries : []);
    return {
      File: () => [
        { label: 'New solution…', icon: 'plus', run: () => this.newSolution() },
        { label: 'Open solution…', icon: 'folder', keys: `${ctrl}O`, run: () => void this.chooseSolution() },
        ...when(has(), { label: 'Add new item…', keys: `${ctrl}Shift+A`, isApart: true, run: () => this.newItem() }, { label: 'Add new project…', run: () => this.newProject() }, { label: 'Save', keys: `${ctrl}S`, isApart: true, run: () => void this.save() }),
        { label: 'Import a .zip…', icon: 'upload', isApart: true, run: () => this.import() },
        ...when(has(), { label: 'Export the solution', icon: 'download', run: () => void this.export() }, { label: 'Close the solution', isApart: true, run: () => void this.close() }, { label: 'Delete the solution…', icon: 'bin', run: () => this.deleteSolution() }),
      ],
      Edit: () => [
        { label: 'Undo', icon: 'undo', keys: `${ctrl}Z`, disabled: !this.solution?.canUndo, run: () => this.undo() },
        { label: 'Redo', icon: 'redo', keys: `${ctrl}Y`, disabled: !this.solution?.canRedo, run: () => this.redo() },
        ...when(this.active?.part === 'code' && !this.active.id.startsWith(PRACTICE), { label: 'Put the code in order', icon: 'wand', keys: 'Shift+Alt+F', isApart: true, run: () => (this.codeEditor?.focus(), this.codeEditor?.format?.()) }),
        { label: 'Find an object or a command…', icon: 'search', keys: `${ctrl}P`, isApart: true, run: () => this.find() },
      ],
      View: () => [
        ...when(this.active !== undefined && this.exists(`code:${this.active.id}`), { label: 'Code', keys: 'F7', run: () => this.openCode(this.active!.id) }),
        ...when(this.active !== undefined && this.exists(`design:${this.active.id}`), { label: 'Designer', keys: 'Shift+F7', run: () => this.openDesign(this.active!.id) }),
        { label: 'Solution Explorer', isApart: this.active !== undefined, keys: `${ctrl}Alt+L`, run: () => this.focusSolution() },
        { label: 'Application Explorer', run: () => (this.showPart('explorer'), this.toggleExplorer(true)) },
        { label: 'Properties', keys: 'F4', run: () => this.focusProperties() },
        { label: 'Schema explorer', icon: 'search', run: () => this.openSchema() },
        ...(['output', 'errors', 'log', 'data'] as const).map((view, i): MenuEntry => ({ label: VIEWS[view], isApart: i === 0, run: () => this.showView(view) })),
        ...THEMES.map(({ theme, name, sign }, i): MenuEntry => ({ label: `${name} theme`, icon: theme === this.themes.theme ? 'check' : sign, isApart: i === 0, run: () => this.themes.use(theme) })),
      ],
      Build: () => {
        const all = this.solution?.info.projects ?? [];
        const { project } = this;
        return [
          { label: 'Build solution', icon: 'build', keys: `${ctrl}Shift+B`, disabled: !has(), run: () => void this.build() },
          { label: 'Rebuild solution', disabled: !has(), run: () => void this.build(undefined, true) },
          { label: 'Clean solution', disabled: !has(), run: () => this.clean(all) },
          ...(project ? [
            { label: `Build ${project.name}`, isApart: true, run: () => void this.build(project) },
            { label: `Rebuild ${project.name}`, run: () => void this.build(project, true) },
            { label: `Clean ${project.name}`, run: () => this.clean([project]) },
          ] : []),
        ];
      },
      Debug: () => [
        { label: this.debug.isPaused ? 'Continue' : 'Start debugging', icon: 'play', keys: 'F5', disabled: !has(), run: () => this.run() },
        { label: 'Start without debugging', keys: `${ctrl}F5`, disabled: !has() || this.debug.isPaused, run: () => this.run('plain') },
        { label: 'Stop debugging', icon: 'stop', keys: 'Shift+F5', disabled: !this.runner.running, run: () => this.runner.stop() },
        { label: 'Step into', icon: 'into', keys: 'F11', isApart: true, disabled: !has(), run: () => this.step('into') },
        { label: 'Step over', icon: 'over', keys: 'F10', disabled: !has(), run: () => this.step('over') },
        { label: 'Step out', icon: 'out', keys: 'Shift+F11', disabled: !this.debug.isPaused, run: () => this.step('out') },
        { label: 'Toggle breakpoint', icon: 'pin', keys: 'F9', isApart: true, disabled: this.active?.part !== 'code', run: () => this.breakAtCursor() },
        { label: 'Delete all breakpoints', disabled: !this.debug.hasBreaks(), run: () => this.debug.removeAll() },
      ],
      'Dynamics 365': () => [
        { label: 'Application Explorer', icon: 'folder', run: () => (this.showPart('explorer'), this.toggleExplorer(true)) },
        { label: 'Schema explorer: the tables of F&O', icon: 'search', run: () => this.openSchema() },
        ...when(has(), { label: 'Synchronize database', icon: 'sync', isApart: true, run: () => void this.synchronize() }),
        ...when(this.project !== undefined, { label: 'Model of the project…', isApart: true, run: () => this.changeModel(this.project!) }, { label: 'Export the project', icon: 'download', run: () => void this.export(this.project!.id) }),
        { label: 'Import a model from a .zip…', icon: 'upload', run: () => this.import() },
        ...when(has(), { label: 'Bring back the practice rows…', isApart: true, run: () => void this.resetRows() }),
      ],
    };
  }

  private solutionMenu(): MenuEntry[] {
    return [
      { label: 'Build solution', icon: 'build', keys: `${ctrl}Shift+B`, run: () => void this.build() },
      { label: 'Rebuild solution', run: () => void this.build(undefined, true) },
      { label: 'Clean solution', run: () => this.clean(this.solution!.info.projects) },
      { label: 'Add new project…', icon: 'plus', isApart: true, run: () => this.newProject() },
      { label: 'Export the solution', icon: 'download', isApart: true, run: () => void this.export() },
      { label: 'Rename', keys: 'F2', isApart: true, run: () => this.solutionExplorer.startRename() },
      { label: 'Properties', keys: 'F4', run: () => this.focusProperties() },
    ];
  }

  private projectMenu(project: Project): MenuEntry[] {
    const { info } = this.solution!;
    return [
      { label: 'Build', icon: 'build', run: () => void this.build(project) },
      { label: 'Rebuild', run: () => void this.build(project, true) },
      { label: 'Clean', run: () => this.clean([project]) },
      { label: 'Synchronize with database', icon: 'sync', isApart: true, run: () => void this.synchronize(project) },
      { label: 'Add new item…', icon: 'plus', keys: `${ctrl}Shift+A`, isApart: true, run: () => this.newItem(project) },
      ...(info.startup === project.id ? [] : [{ label: 'Set as startup project', icon: 'play', isApart: true, run: () => this.solution!.setInfo({ startup: project.id }) } as const]),
      { label: 'Export project', icon: 'download', isApart: true, run: () => void this.export(project.id) },
      { label: 'Rename', keys: 'F2', isApart: true, run: () => this.solutionExplorer.startRename() },
      ...(info.projects.length > 1 ? [{ label: 'Remove', icon: 'bin', keys: 'Del', run: () => this.removeAsked(project.id) } as const] : []),
      { label: 'Properties', keys: 'F4', run: () => this.focusProperties() },
    ];
  }

  private objectMenu(object: StoredObject): MenuEntry[] {
    const { id, kind, project } = object;
    const remove: MenuEntry = { label: 'Delete', icon: 'bin', keys: 'Del', run: () => this.removeAsked(id) };
    if (kind === 'File') return [remove];
    const isStartup = this.solution!.project(project)?.startup === id;
    return [
      ...(kind === 'AxClass' ? [] : [{ label: 'Open the designer', icon: 'table', keys: 'Enter', run: () => this.openDesign(id) } as const]),
      ...(this.fileOf(id)?.hasCode ? [{ label: 'View code', icon: 'class', keys: kind === 'AxClass' ? 'Enter' : 'F7', run: () => this.openCode(id) } as const] : []),
      ...(kind === 'AxTable' && this.ownTables().includes(object.name) ? [{ label: 'Show the rows', icon: 'view', run: () => this.showData(object.name) } as const, { label: 'Delete all rows', run: () => void this.emptyTable(object.name) }] : []),
      ...(kind === 'AxTable' || kind === 'AxForm' ? [{ label: 'Create extension', icon: 'plus', isApart: true, run: () => this.createExtension(object) } as const] : []),
      ...(kind === 'AxTable' ? [{ label: 'New form: Simple List', icon: 'form', isApart: true, run: () => this.newFormFor(object, 'SimpleList') } as const, { label: 'New form: Details Master', icon: 'form', run: () => this.newFormFor(object, 'DetailsMaster') } as const] : []),
      ...(kind === 'AxTable' ? [{ label: 'Show in the schema explorer', icon: 'search', run: () => this.openSchema({ view: 'table', name: object.name }) } as const] : []),
      ...(this.isRunnable(object) ? [
        isStartup ? { label: 'Do not start with this one', isApart: true, run: () => this.solution!.setProject(project, { startup: undefined }) }
        : { label: 'Set as startup object', icon: 'play', isApart: true, run: () => this.setStartup(object) } as const,
      ] : []),
      { label: 'Rename', keys: 'F2', isApart: true, run: () => (this.focusSolution(), this.solutionExplorer.choose(id), this.solutionExplorer.startRename()) },
      remove,
      { label: 'Properties', keys: 'F4', isApart: true, run: () => this.focusProperties() },
    ];
  }

  private practiceMenu(id: string): MenuEntry[] {
    return [
      { label: 'Open the designer', icon: 'table', keys: 'Enter', run: () => this.openDesign(id) },
      { label: 'View code', icon: 'class', run: () => this.openCode(id) },
      { label: 'Show the rows', icon: 'view', run: () => this.showData(id.slice(1)) },
      { label: 'Show in the schema explorer', icon: 'search', run: () => this.openSchema({ view: 'table', name: id.slice(1) }) },
    ];
  }

  private setStartup({ id, project }: StoredObject): void {
    const solution = this.solution!;
    solution.setProject(project, { startup: id });
    if (solution.info.startup !== project) solution.setInfo({ startup: project });
  }

  private changeModel(project: Project): void {
    askForm({
      title: 'Model of the project',
      text: `The files of ${project.name} go into the folder of this model.`,
      fields: [{ key: 'model', label: 'Model', value: project.model }],
      confirm: 'Change',
      done: ({ model }) => {
        try {
          this.solution!.setProject(project.id, { model });
          return undefined;
        } catch (e) {
          if (e instanceof DesignProblem) return e.message;
          throw e;
        }
      },
    });
  }

  private async save(): Promise<void> {
    await this.saver?.flush();
    if (this.solution) showToast(`${this.solution.info.name} is saved in this browser`, { label: 'Export it as a .zip', run: () => void this.export() });
  }

  private find(start = ''): void {
    const { solution } = this;
    showPalette({
      files: () => [
        ...[...(solution?.objects.values() ?? [])].filter((o) => o.kind !== 'File').map((o): PaletteItem => ({ label: o.name, detail: solution!.project(o.project)?.name, icon: o.kind === 'AxTable' ? 'table' : o.kind === 'AxEnum' ? 'enum' : o.kind === 'AxEdt' ? 'type' : 'class', run: () => this.openObject(o) })),
        ...PRACTICE_NAMES.map((name): PaletteItem => ({ label: name, detail: 'Practice tables', icon: 'table', run: () => this.openDesign(PRACTICE + name) })),
      ],
      // The menus know all commands, and leave out what does not work now.
      commands: () => Object.entries(this.menus()).flatMap(([menu, entries]) => entries().filter((e) => !e.disabled).map(({ label, icon: sign, keys, run }): PaletteItem => ({ label, detail: menu, icon: sign, keys, run }))),
    }, start);
  }

  // ---- keys

  private focusSolution(): void {
    this.showPart('solution');
    this.solutionExplorer.focus();
  }

  private breakAtCursor(): void {
    if (this.active?.part === 'code' && !this.active.id.startsWith(PRACTICE)) void this.debug.toggle(this.active.id, this.cursorLine);
  }

  /** F6 goes from window to window, as in Visual Studio. */
  private nextWindow(by: 1 | -1): void {
    const windows: [HTMLElement, () => void][] = [
      [this.root.querySelector('main')!.querySelector('.stage')!, () => this.focusEditor()],
      [this.panel.element, () => this.panel.element.querySelector<HTMLElement>('.panel-tabs [aria-selected=true]')!.focus()],
      [this.solutionExplorer.element, () => this.solutionExplorer.focus()],
      [this.properties.element, () => this.properties.focus()],
      ...(this.view.explorer ? [[this.applicationExplorer.element, () => this.applicationExplorer.focus()] as [HTMLElement, () => void]] : []),
    ];
    const at = windows.findIndex(([element]) => element.contains(document.activeElement));
    windows[(at + by + windows.length) % windows.length][1]();
  }

  private focusEditor(): void {
    const { active } = this;
    if (active?.part === 'code') this.codeEditor?.focus();
    else if (active) this.designers.get(active.id)?.focus();
    else this.start.querySelector<HTMLElement>('button')?.focus();
  }

  private key(e: KeyboardEvent): void {
    if (document.querySelector('dialog[open], .menu')) return;
    const command = e.ctrlKey || e.metaKey;
    const only = command && !e.shiftKey && !e.altKey;
    const letter = e.key.toLowerCase();
    const isPlain = !command && !e.altKey && !e.shiftKey;
    const target = e.target as Element;
    const isTyping = target.closest('input, select, textarea, [contenteditable], .monaco-editor, .touch-editor') !== null;
    if (e.key === 'F5') {
      if (e.shiftKey) this.runner.stop();
      else this.run(command ? 'plain' : 'usual');
    } else if (e.key === 'F10' && isPlain) this.step('over');
    else if (e.key === 'F11' && !command && !e.altKey) this.step(e.shiftKey ? 'out' : 'into');
    else if (e.key === 'F9' && isPlain) this.breakAtCursor();
    else if (e.key === 'F7' && !command && !e.altKey) this.otherPart(e.shiftKey ? 'design' : 'code');
    else if (e.key === 'F4' && isPlain) this.focusProperties();
    else if (e.key === 'F6' && !command && !e.altKey) this.nextWindow(e.shiftKey ? -1 : 1);
    else if (letter === 'b' && command && e.shiftKey) {
      press(this.buildButton);
      void this.build();
    } else if (letter === 'a' && command && e.shiftKey) this.newItem();
    else if (letter === 'l' && command && e.altKey) this.focusSolution();
    else if (letter === 's' && only) void this.save();
    else if (letter === 'o' && only) void this.chooseSolution();
    else if (letter === 'p' && command && !e.altKey) this.find(e.shiftKey ? '> ' : '');
    else if (e.key === 'F1') this.find('> ');
    else if (letter === 'z' && command && !e.altKey && !isTyping) (e.shiftKey ? this.redo() : this.undo());
    else if (letter === 'y' && only && !isTyping) this.redo();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  /** F7 and Shift+F7: for the object of the tab, or for the one in the Solution Explorer. */
  private otherPart(part: 'design' | 'code'): void {
    const isInTree = this.solutionExplorer.element.contains(document.activeElement);
    const id = (isInTree ? this.solution?.get(this.solutionExplorer.chosen)?.id : undefined) ?? this.active?.id;
    if (id === undefined || !this.exists(`${part}:${id}`)) return;
    if (part === 'code') this.openCode(id);
    else this.openDesign(id);
  }
}
