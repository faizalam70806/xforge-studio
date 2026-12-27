// One object of F&O: the XML file that Visual Studio writes. Whoever reads it sees nodes, properties and code.
// A change goes into the XML itself. What this program does not know stays in the file as it is.

import { cleanCode, indented, joinCode, splitCode } from '../store/fo-files.ts';
import { isClassName, renameClass } from '../store/workspace.ts';
import { cdata } from '../store/xml.ts';
import { newForm, newFormExtension, newMenuItem, newQuery, type FormSource, type Pattern } from './form-patterns.ts';
import { joinForm, splitForm, type Method, type Part } from './form-code.ts';
import { SHAPES, type List, type New, type Property, type Shape } from './shapes.ts';
import { find, insert, makeNode, nodesOf, readTree, remove, setRaw, setText, textOf, typeOf, writeNode, writeTree, type Node, type Tree } from './xml-tree.ts';

export type ObjectKind = 'AxTable' | 'AxEdt' | 'AxEnum' | 'AxClass' | 'AxForm' | 'AxMenuItemDisplay' | 'AxTableExtension' | 'AxFormExtension' | 'AxQuery' | 'AxSecurityRole' | 'AxSecurityDuty' | 'AxSecurityPrivilege';
export const KINDS: ObjectKind[] = ['AxEnum', 'AxEdt', 'AxTable', 'AxClass', 'AxForm', 'AxMenuItemDisplay', 'AxTableExtension', 'AxFormExtension', 'AxQuery', 'AxSecurityRole', 'AxSecurityDuty', 'AxSecurityPrivilege'];

/** Where a node is: the list and the number in it, from the object to the inside. The object itself has an empty path. */
export type Path = string;
export const pathOf = (parent: Path, list: string, at: number): Path => `${parent && `${parent}/`}${list}/${at}`;
/** Relations/0/Constraints/1 is in Relations/0. */
export const parentOf = (path: Path): Path => path.split('/').slice(0, -2).join('/');
export const listOf = (path: Path): string => path.split('/').at(-2) ?? '';

/** How far inside a node is. The design of a form is one element, no list. */
const depthOf = (path: Path): number => (path ? path.split('/').length - path.split('/').filter((p) => SINGLE.has(p)).length : 0);
/** These are one element each, no lists. The others have a number, so these have the number 0. */
export const SINGLE = new Set(['Design', 'FormControl', 'Grant']);
const DECLARATION = 'classDeclaration';

/** Something that somebody has to put right first. The message is for the person at the keyboard. */
export class DesignProblem extends Error {}

/** An extension has the name of its object in front: Loan.Fleet. */
const demandName = (kind: ObjectKind, name: string): void => {
  if (isObjectName(kind, name)) return;
  throw new DesignProblem(kind.endsWith('Extension') ? `${name || 'An empty text'} cannot be a name. An extension is called like its object, a dot and a word of its own, such as Loan.Fleet.` : `${name || 'An empty text'} cannot be a name. Use letters, digits and _, and start with a letter.`);
};
const isObjectName = (kind: ObjectKind, name: string): boolean => {
  const parts = name.split('.');
  return parts.length === (kind.endsWith('Extension') ? 2 : 1) && parts.every(isClassName);
};

const STANDARD_GROUPS = ['AutoReport', 'AutoLookup', 'AutoIdentification', 'AutoSummary', 'AutoBrowse'];

export class ObjectFile {
  private readonly tree: Tree;

  private constructor(tree: Tree) {
    this.tree = tree;
  }

  /** Gives back nothing when this is no object that Studio opens. */
  static read(xml: string): ObjectFile | undefined {
    const tree = readTree(xml);
    if (!tree || !KINDS.includes(tree.root.name as ObjectKind)) return undefined;
    const file = new ObjectFile(tree);
    return isObjectName(file.kind, file.name) ? file : undefined;
  }

  /** A new object, as Visual Studio starts one. type is the kind of a data type, such as AxEdtString, or the pattern of a form. */
  static create(kind: ObjectKind, name: string, options: { type?: string; code?: string; source?: FormSource } = {}): ObjectFile {
    demandName(kind, name);
    if (kind === 'AxForm') return ObjectFile.read(newForm(name, options.type as Pattern, options.source))!;
    if (kind === 'AxMenuItemDisplay') return ObjectFile.read(newMenuItem(name))!;
    if (kind === 'AxFormExtension') return ObjectFile.read(newFormExtension(name))!;
    if (kind === 'AxQuery') return ObjectFile.read(newQuery(name))!;
    const first = options.type ? ` xmlns=""\n\ti:type="${options.type}"` : '';
    const file = new ObjectFile(readTree(`<?xml version="1.0" encoding="utf-8"?>\n<${kind} xmlns:i="http://www.w3.org/2001/XMLSchema-instance"${first}>\n\t<Name>${name}</Name>\n</${kind}>`)!);
    const { root } = file.tree;
    if (file.hasCode) {
      const source = file.add(root, makeNode(file.tree, 'SourceCode', 1), 0);
      setRaw(insertInto(file.tree, source, 'Declaration', 1), file.section(file.emptyDeclaration));
      insertInto(file.tree, source, 'Methods', 1);
      if (options.code) file.setCode(options.code);
    }
    if (kind === 'AxEnum') setText(file.add(root, makeNode(file.tree, 'UseEnumValue', 1), 0), 'No');
    if (kind === 'AxTable') setText(insertInto(file.tree, file.add(root, makeNode(file.tree, 'SubscriberAccessLevel', 1), 0), 'Read', 1), 'Allow');
    const { lists, order } = file.shape(root)!;
    // An extension has all its lists, also those that Studio only keeps.
    for (const tag of kind === 'AxTableExtension' ? order.slice(1) : kind.startsWith('AxSecurity') ? order.filter((o) => !['Name', 'Description', 'Label'].includes(o)) : lists.map((l) => l.tag)) file.add(root, makeNode(file.tree, tag, 1), 0);
    if (kind === 'AxEdt') file.add(root, makeNode(file.tree, 'Relations', 1), 0);
    if (kind === 'AxTable') for (const group of STANDARD_GROUPS) {
      const path = file.addTo('', 'FieldGroups', { label: '', name: '' }, group);
      if (group === 'AutoIdentification') file.set(path, 'AutoPopulate', 'Yes');
    }
    return file;
  }

  get xml(): string {
    return writeTree(this.tree);
  }

  /** A form with the controls of its extensions, and where each control comes from. Only for reading. */
  withControls(others: ObjectFile[]): { file: ObjectFile; from: Map<Path, { file: ObjectFile; path: Path }>; lost: { file: ObjectFile; path: Path; tag: string; name: string }[] } {
    const file = new ObjectFile(readTree(this.xml)!);
    const { tree } = file;
    const places = new Map<Node, { file: ObjectFile; path: Path }>(file.controls.map((path) => [file.node(path)!, { file: this, path }]));
    const lost: { file: ObjectFile; path: Path; tag: string; name: string }[] = [];
    for (const other of others.map((o) => new ObjectFile(readTree(o.xml)!))) {
      const own = others.find((o) => o.name === other.name)!;
      for (const path of other.controls) places.set(other.node(path)!, { file: own, path });
      for (const path of other.list('', 'Controls')) {
        const node = find(other.node(path), 'FormControl');
        if (!node) continue;
        const named = (name: string): Path | undefined => file.controls.find((p) => file.value(p, 'Name').toLowerCase() === name.toLowerCase());
        const [parent, sibling] = [other.value(path, 'Parent'), other.value(path, 'PreviousSibling')];
        const into = parent ? named(parent) : 'Design/0';
        if (into === undefined || (sibling && !named(sibling))) {
          lost.push({ file: own, path, tag: into === undefined ? 'Parent' : 'PreviousSibling', name: into === undefined ? parent : sibling });
          continue;
        }
        const list = find(file.node(into), 'Controls') ?? file.add(file.node(into)!, makeNode(tree, 'Controls', depthOf(into) + 1), depthOf(into));
        const all = nodesOf(list);
        const position = other.value(path, 'PositionType');
        const before = position === 'Begin' ? all[0] : sibling ? all[all.indexOf(file.node(named(sibling)!)!) + 1] : undefined;
        node.name = 'AxFormControl';
        node.open = node.open.replace('<FormControl', '<AxFormControl');
        node.close = node.close.replace('</FormControl', '</AxFormControl');
        insert(tree, list, node, depthOf(into) + 1, before);
      }
    }
    return { file, from: new Map(file.controls.map((path) => [path, places.get(file.node(path)!)!])), lost };
  }

  /** This object with the entries of others behind its own. Only for reading. */
  plus(others: ObjectFile[], tags: string[]): ObjectFile {
    const all = new ObjectFile(readTree(this.xml)!);
    const { tree } = all;
    for (const tag of tags) {
      const list = find(tree.root, tag) ?? all.add(tree.root, makeNode(tree, tag, 1), 0);
      for (const other of others) for (const node of nodesOf(find(other.tree.root, tag))) insert(tree, list, node, 1);
    }
    return all;
  }

  get kind(): ObjectKind {
    return this.tree.root.name as ObjectKind;
  }

  get name(): string {
    return this.value('', 'Name');
  }

  // ---- nodes

  private node(path: Path): Node | undefined {
    const parts = path ? path.split('/') : [];
    let node: Node | undefined = this.tree.root;
    for (let i = 0; i < parts.length; i += 2) node = SINGLE.has(parts[i]) ? find(node, parts[i]) : nodesOf(parts[i] === 'Methods' ? find(find(node, 'SourceCode'), 'Methods') : find(node, parts[i]))[Number(parts[i + 1])];
    return node;
  }

  has(path: Path): boolean {
    return this.node(path) !== undefined;
  }

  private shape(node: Node): Shape | undefined {
    return SHAPES[typeOf(node)] ?? SHAPES[node.name];
  }

  shapeOf(path: Path): Shape | undefined {
    const node = this.node(path);
    return node && this.shape(node);
  }

  /** The value of i:type, such as AxTableFieldString. */
  typeOf(path: Path): string {
    const node = this.node(path);
    return node ? typeOf(node) : '';
  }

  /** The paths of the entries in a list. */
  list(path: Path, tag: string): Path[] {
    const node = this.node(path);
    if (SINGLE.has(tag)) return find(node, tag) ? [pathOf(path, tag, 0)] : [];
    const list = tag === 'Methods' ? find(find(node, 'SourceCode'), 'Methods') : find(node, tag);
    return nodesOf(list).map((_, i) => pathOf(path, tag, i));
  }

  // ---- properties

  /** The value in the file, or nothing when the file leaves it out. */
  written(path: Path, tag: string): string | undefined {
    const found = find(this.node(path), tag);
    if (!found) return undefined;
    // Blanks at the ends of a text for people are part of it.
    return this.shapeOf(path)?.properties.find((p) => p.tag === tag)?.input === 'text' ? textOf(found) : textOf(found).trim();
  }

  value(path: Path, tag: string): string {
    return this.written(path, tag) ?? this.shapeOf(path)?.properties.find((p) => p.tag === tag)?.standard ?? '';
  }

  isYes(path: Path, tag: string): boolean {
    return this.value(path, tag).toLowerCase() === 'yes';
  }

  /** The properties of a node, and what else the file says about it. */
  properties(path: Path): { known: Property[]; others: string[] } {
    const node = this.node(path);
    const shape = node && this.shape(node);
    if (!node || !shape) return { known: [], others: [] };
    const type = typeOf(node);
    const known = shape.properties.filter((p) => !p.types || p.types.includes(type));
    const lists = new Set([...shape.lists.map((l) => l.tag), 'SourceCode', 'Source', ...(node.name === 'AxFormControl' || node.name === 'FormControl' ? ['Type'] : [])]);
    const others = nodesOf(node).map((n) => n.name).filter((tag) => !lists.has(tag) && !known.some((p) => p.tag === tag));
    return { known, others: others.filter((tag) => !nodesOf(find(node, tag)).length && textOf(find(node, tag)!).trim() !== '') };
  }

  /** The standard value and an empty one leave the file. */
  set(path: Path, tag: string, value: string): void {
    const node = this.node(path);
    const property = node && this.shape(node)?.properties.find((p) => p.tag === tag);
    if (!node || !property) return;
    const text = property.input === 'text' ? value : value.trim();
    if (property.input === 'name') demandName(path ? 'AxClass' : this.kind, text);
    if (property.input === 'number' && !/^-?\d*$/.test(text)) throw new DesignProblem(`${text} is not a whole number.`);
    if (tag === 'Name' && listOf(path)) this.demandFree(path, text);
    const now = find(node, tag);
    if ((now && textOf(now)) === text) return;
    const depth = depthOf(path);
    if (text === '' || text === property.standard) {
      if (now) remove(node, now);
    } else setText(now ?? this.add(node, makeNode(this.tree, tag, depth + 1), depth), text);
  }

  private demandFree(path: Path, name: string): void {
    const same = this.namesakes(parentOf(path), listOf(path)).find((other) => other !== path && this.value(other, 'Name').toLowerCase() === name.toLowerCase());
    if (same !== undefined && listOf(path) !== 'Constraints') throw new DesignProblem(`There is a ${this.shapeOf(path)!.what} with the name ${name} already.`);
  }

  /** Puts a new element where the file has it. */
  private add(parent: Node, node: Node, depth: number): Node {
    const { order, isApart } = this.shape(parent)!;
    if (isApart) apart(node);
    const at = order.indexOf(node.name);
    const before = nodesOf(parent).find((n) => order.indexOf(n.name) > at);
    insert(this.tree, parent, node, depth, before);
    return node;
  }

  // ---- lists

  listShape(path: Path, tag: string): List | undefined {
    return this.shapeOf(path)?.lists.find((l) => l.tag === tag);
  }

  /** Adds an entry and gives back its path. */
  addTo(path: Path, tag: string, kind: New, name = this.freeName(path, tag, kind.name)): Path {
    const parent = this.node(path)!;
    const depth = depthOf(path);
    const list = find(parent, tag) ?? this.add(parent, makeNode(this.tree, tag, depth + 1), depth);
    const { item: known, isApart } = this.listShape(path, tag)!;
    const item = known!;
    const at = nodesOf(list).length;
    // An extension has an element around its control that says where the control goes.
    const isAround = item === 'AxFormExtensionControl';
    const node = makeNode(this.tree, item, depth + 2, isAround ? undefined : kind.type);
    if (isApart) apart(node);
    insert(this.tree, list, node, depth + 1);
    // An empty element must have its two tags before something goes in.
    setRaw(node, this.tree.line + this.tree.step.repeat(depth + 2));
    const own = pathOf(path, tag, at);
    if (isAround) {
      setText(this.add(node, makeNode(this.tree, 'Name', depth + 3), depth + 2), `FormExtensionControl${Math.random().toString(36).slice(2, 11)}1`);
      const control = this.add(node, makeNode(this.tree, 'FormControl', depth + 3, kind.type), depth + 2);
      setRaw(control, this.tree.line + this.tree.step.repeat(depth + 3));
      this.startControl(control, kind.type!, depth + 3);
      const inside = pathOf(own, 'FormControl', 0);
      this.set(inside, 'Name', name);
      if (this.shape(control)!.lists.length) this.add(control, makeNode(this.tree, 'Controls', depth + 4), depth + 3);
      return inside;
    }
    const shape = this.shape(node)!;
    if (item === 'AxFormControl') this.startControl(node, kind.type!, depth + 2);
    if (shape.order.includes('Name') && name) this.set(own, 'Name', name);
    const source = item === 'AxFormControl' ? this.value('Design/0', 'DataSource') || this.sourceNames[0] : undefined;
    if (source && shape.properties.some((p) => p.tag === 'DataSource') && kind.type !== 'AxFormActionPaneControl') this.set(own, 'DataSource', source);
    for (const [property, value] of Object.entries(kind.start ?? {})) this.set(own, property, value);
    for (const inner of [...shape.lists.map((l) => l.tag), ...(shape.empty ?? [])]) this.add(node, makeNode(this.tree, inner, depth + 3), depth + 2);
    return own;
  }

  freeName(path: Path, tag: string, start: string): string {
    if (!start) return '';
    const taken = new Set(this.namesakes(path, tag).map((p) => this.value(p, 'Name').toLowerCase()));
    let n = 1;
    while (taken.has(`${start}${n}`.toLowerCase())) n++;
    return `${start}${n}`;
  }

  /** The nodes that must have other names: the entries of the same list, but all controls of a form. */
  private namesakes(path: Path, tag: string): Path[] {
    return tag === 'Controls' || tag === 'FormControl' ? this.controls : this.list(path, tag);
  }

  /** All controls of a form, from the outside to the inside. */
  get controls(): Path[] {
    const inside = (path: Path): Path[] => this.list(path, 'Controls').flatMap((p) => [p, ...inside(p)]);
    if (this.kind === 'AxFormExtension') return this.list('', 'Controls').flatMap((p) => this.list(p, 'FormControl')).flatMap((p) => [p, ...inside(p)]);
    return inside('Design/0');
  }

  /** The names of the data sources of a form. */
  get sourceNames(): string[] {
    return this.list('', 'DataSources').map((p) => this.value(p, 'Name'));
  }

  /** What each control has besides its properties. */
  private startControl(node: Node, type: string, depth: number): void {
    const { tree } = this;
    setText(this.add(node, makeNode(tree, 'Type', depth + 1), depth), type.replace(/^AxForm|Control$/g, ''));
    const none = this.add(node, makeNode(tree, 'FormControlExtension', depth + 1), depth);
    none.open = `<FormControlExtension${tree.line}${tree.step.repeat(depth + 2)}i:nil="true" />`;
    if (type === 'AxFormComboBoxControl') this.add(node, makeNode(tree, 'Items', depth + 1), depth);
  }

  /** The next number for an element of an enum. */
  nextValue(): number {
    return Math.max(-1, ...this.list('', 'EnumValues').map((p) => Number(this.value(p, 'Value')))) + 1;
  }

  removeAt(path: Path): void {
    const node = this.node(path);
    if (!node || !path) return;
    if (listOf(path) === 'Design') throw new DesignProblem('Every form has a design. Delete the controls inside of it.');
    if (listOf(path) === 'Grant') throw new DesignProblem('Every entry point has a grant. Change what it allows.');
    // Without its control, the element around it says nothing.
    if (listOf(path) === 'FormControl') return this.removeAt(parentOf(path));
    const parent = this.node(parentOf(path));
    remove(listOf(path) === 'Methods' ? find(find(parent, 'SourceCode'), 'Methods')! : find(parent, listOf(path))!, node);
  }

  /** Moves an entry up or down. Gives back its new path. */
  move(path: Path, by: 1 | -1): Path {
    const paths = this.list(parentOf(path), listOf(path));
    const to = paths[paths.indexOf(path) + by];
    const [a, b] = [this.node(path), to === undefined ? undefined : this.node(to)];
    if (!a || !b) return path;
    const list = find(this.node(parentOf(path)), listOf(path))!;
    const [i, j] = [list.parts.indexOf(a), list.parts.indexOf(b)];
    [list.parts[i], list.parts[j]] = [b, a];
    return to;
  }

  // ---- code

  get hasCode(): boolean {
    return this.kind === 'AxClass' || this.kind === 'AxTable' || this.kind === 'AxForm';
  }

  private get source(): Node | undefined {
    return find(this.tree.root, 'SourceCode');
  }

  private get methods(): Node[] {
    return nodesOf(find(this.source, 'Methods'));
  }

  /** The class with its methods, as the code editor shows it. */
  get code(): string {
    if (this.kind === 'AxForm') return this.formCode;
    const declaration = find(this.source, 'Declaration');
    return joinCode(declaration ? textOf(declaration) : '', this.methods.map((m) => textOf(find(m, 'Source') ?? m)), this.emptyDeclaration);
  }

  /** Puts code into the file. Gives back why that does not work: the file keeps its old code then. */
  setCode(code: string): string | undefined {
    if (cleanCode(code) === cleanCode(this.code)) return undefined;
    if (this.kind === 'AxForm') return this.setFormCode(code);
    const parts = splitCode(code);
    if (typeof parts === 'string') return parts;
    if (parts.length > 1) return 'it has more than one class';
    const [{ name, declaration, methods }] = parts;
    if (name.toLowerCase() !== this.name.toLowerCase()) return `its class has the name ${name}`;
    const { tree } = this;
    const { root } = tree;
    const source = this.source ?? this.add(root, makeNode(tree, 'SourceCode', 1), 0);
    const earlier = splitCode(this.code);
    const texts = new Set(typeof earlier === 'string' ? [] : earlier.flatMap((c) => [cleanCode(c.declaration), ...c.methods.map((m) => cleanCode(m.source))]));
    const isSame = this.sameAs(texts);
    const old = find(source, 'Declaration');
    const text = cleanCode(declaration);
    if (!isSame(old, text)) {
      const node = old ?? makeNode(tree, 'Declaration', 2);
      if (!old) insert(tree, source, node, 1, nodesOf(source)[0]);
      setRaw(node, this.section(text));
    }
    this.putMethods(find(source, 'Methods') ?? insertInto(tree, source, 'Methods', 1), methods, isSame, 2);
    return undefined;
  }

  /** What nobody has changed stays as it is written, with its empty lines. */
  private sameAs(texts: Set<string>): (node: Node | undefined, now: string) => boolean {
    return (node, now) => {
      const written = node ? cleanCode(textOf(node)) : this.emptyDeclaration;
      return written === now || (texts.has(now) && packed(written) === packed(now));
    };
  }

  /** Puts methods into a list of the file. depth is that of the list. */
  private putMethods(list: Node, methods: Method[], isSame: (node: Node | undefined, now: string) => boolean, depth: number): void {
    const { tree } = this;
    const before = nodesOf(list);
    const left = new Set(before);
    const after = methods.map((method) => {
      const own = [...left].filter((n) => textOf(find(n, 'Name') ?? n).trim().toLowerCase() === method.name.toLowerCase());
      const now = cleanCode(method.source);
      const known = own.find((n) => isSame(find(n, 'Source'), now)) ?? own[0];
      if (known) left.delete(known);
      return { node: known, name: method.name, now };
    });
    for (const node of left) remove(list, node);
    // Methods in another order go in one after the other. Usually, only a new one has to find its place.
    const stays = before.filter((n) => !left.has(n));
    if (after.filter((m) => m.node).some((m, i) => m.node !== stays[i])) for (const node of stays) remove(list, node);
    after.reduceRight<Node | undefined>((next, method) => {
      const isNew = !method.node;
      method.node ??= makeNode(tree, 'Method', depth + 1);
      if (isNew || !list.parts.includes(method.node)) insert(tree, list, method.node, depth, next);
      return method.node;
    }, undefined);
    for (const { node, name: own, now } of after) {
      const part = find(node, 'Source');
      const title = find(node, 'Name') ?? insertInto(tree, node!, 'Name', depth + 1);
      if (textOf(title).trim() !== own) setText(title, own);
      if (!part || !isSame(part, now)) setRaw(part ?? insertInto(tree, node!, 'Source', depth + 1), this.section(own === DECLARATION ? now : `${now}\n`));
    }
  }

  // ---- the code of a form

  /** The data sources, fields and controls that have methods. */
  private get parts(): Part[] {
    const methods = (node: Node): Method[] => nodesOf(find(node, 'Methods')).map((m) => ({ name: textOf(find(m, 'Name') ?? m).trim(), source: textOf(find(m, 'Source') ?? m) }));
    const word = (node: Node, tag: string): string => textOf(find(node, tag) ?? node).trim();
    const own = (part: Part): Part[] => (part.methods.length || part.inside.length ? [part] : []);
    return [
      ...nodesOf(find(this.source, 'DataSources')).flatMap((n) => own({
        kind: 'DataSource', name: word(n, 'Name'), methods: methods(n), inside: nodesOf(find(n, 'Fields')).flatMap((f) => own({ kind: 'DataField', name: word(f, 'DataField'), methods: methods(f), inside: [] })),
      })),
      ...nodesOf(find(this.source, 'DataControls')).flatMap((n) => own({ kind: word(n, 'Type'), name: word(n, 'Name'), methods: methods(n), inside: [] })),
    ];
  }

  private get formCode(): string {
    const sources = this.methods.map((m) => ({ name: textOf(find(m, 'Name') ?? m).trim(), source: textOf(find(m, 'Source') ?? m) }));
    return joinForm(sources.find((m) => m.name === DECLARATION)?.source ?? '', sources.filter((m) => m.name !== DECLARATION).map((m) => m.source), this.parts, this.emptyDeclaration);
  }

  private setFormCode(code: string): string | undefined {
    const now = splitForm(code);
    if (typeof now === 'string') return now;
    if (now.name.toLowerCase() !== this.name.toLowerCase()) return `its class has the name ${now.name}`;
    const { tree } = this;
    const earlier = splitForm(this.code);
    const all = (parts: Part[]): Method[] => parts.flatMap((p) => [...p.methods, ...all(p.inside)]);
    const isSame = this.sameAs(new Set(typeof earlier === 'string' ? [] : [cleanCode(earlier.declaration), ...[...earlier.methods, ...all(earlier.parts)].map((m) => cleanCode(m.source))]));
    const source = this.source ?? this.add(tree.root, makeNode(tree, 'SourceCode', 1), 0);
    const list = (tag: string): Node => {
      const known = find(source, tag);
      return known ?? apart(insertInto(tree, source, tag, 1));
    };
    this.putMethods(list('Methods'), [{ name: DECLARATION, source: now.declaration }, ...now.methods], isSame, 2);
    /** Gives each part its methods. One without methods goes, but not one that the file has always had without them. */
    const put = (into: Node, parts: Part[], [item, title]: [string, string], depth: number, by: number): void => {
      const left = nodesOf(into);
      for (const part of parts) {
        const at = left.findIndex((n) => textOf(find(n, title) ?? n).trim().toLowerCase() === part.name.toLowerCase());
        const node = at < 0 ? insertInto(tree, into, item, depth) : left.splice(at, 1)[0];
        if (at < 0) {
          setText(insertInto(tree, node, title, depth + 1), part.name);
          if (item === 'Control') setText(insertInto(tree, node, 'Type', depth + 1), part.kind);
        }
        const methods = part.methods.map((m) => ({ ...m, source: indented(m.source, by) }));
        this.putMethods(find(node, 'Methods') ?? insertInto(tree, node, 'Methods', depth + 1), methods, (n, text) => isSame(n, text) || isSame(n, cleanCode(indented(text, 4))), depth + 2);
        if (part.inside.length || find(node, 'Fields')) put(find(node, 'Fields') ?? insertInto(tree, node, 'Fields', depth + 1), part.inside, ['Field', 'DataField'], depth + 2, by + 4);
      }
      for (const node of left) if (nodesOf(find(node, 'Methods')).length || nodesOf(find(node, 'Fields')).length) remove(into, node);
    };
    put(list('DataSources'), now.parts.filter((p) => p.kind === 'DataSource'), ['DataSource', 'Name'], 2, 8);
    put(list('DataControls'), now.parts.filter((p) => p.kind !== 'DataSource'), ['Control', 'Name'], 2, 8);
    return undefined;
  }

  /** Code in the form in which Visual Studio writes it. */
  private section(text: string): string {
    return cdata(`\n${text}\n`).replaceAll('\n', this.tree.line);
  }

  private get emptyDeclaration(): string {
    if (this.kind === 'AxForm') return `[Form]\npublic class ${this.name} extends FormRun\n{\n}`;
    return `public class ${this.name}${this.kind === 'AxTable' ? ' extends common' : ''}\n{\n}`;
  }

  /** The names of the methods, in the order of the file. */
  get methodNames(): string[] {
    return this.methods.map((m) => textOf(find(m, 'Name') ?? m).trim());
  }

  /** Changes the name of the object, and of its class. */
  rename(to: string): void {
    const from = this.name;
    const code = this.hasCode ? renameClass(this.code, from, to) : '';
    const hasCode = this.hasCode && find(this.source, 'Declaration') !== undefined;
    this.set('', 'Name', to);
    if (hasCode) this.setCode(code);
  }

  /** The XML of one node, for a test. */
  xmlOf(path: Path): string {
    const node = this.node(path);
    return node ? writeNode(node) : '';
  }
}

/** Inside of an element with a namespace, this one has none. */
function apart(node: Node): Node {
  if (!/\sxmlns=/.test(node.open)) node.open = node.open.replace(/^<[\w.]+/, '$& xmlns=""');
  return node;
}

const packed = (text: string): string => text.replace(/\s+/g, '');

function insertInto(tree: Tree, parent: Node, name: string, depth: number): Node {
  const node = makeNode(tree, name, depth + 1);
  insert(tree, parent, node, depth);
  return node;
}
