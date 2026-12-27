// What the window shows about an object: the nodes of its design, and the properties of one node.

import { EVENTS, FORM_EVENTS } from '../engine/system/handlers.ts';
import { targetOf } from './extensions.ts';
import { RIGHTS, type Access } from './security.ts';
import { controlName } from './form-shapes.ts';
import { codeType, type DataTypes, type Problem } from './engine-files.ts';
import { listOf, parentOf, pathOf, type ObjectFile, type Path, SINGLE } from './object-file.ts';
import { spaced, type Input, type Property } from './shapes.ts';
import { EDTS, enumElements, ENUMS, practiceTable, SYSTEM_FIELD_NAMES, TABLES } from './system-objects.ts';
import type { Solution } from './solution.ts';

/** One line of the design tree. A list has an empty path of its own, so it goes by its parent and its tag. */
export interface DesignNode {
  /** Different from all others of the object. */
  key: string;
  text: string;
  note?: string;
  help?: string;
  /** For an entry, or for the object itself. */
  path?: Path;
  /** For a list: whose it is, and which one. */
  list?: { path: Path; tag: string };
  method?: string;
  /** For an event: a method that listens to it, ready for a class. */
  handler?: string;
  errors: number;
  children?: DesignNode[];
}

/** The events of a table, by name. */
export const TABLE_EVENTS = Object.entries(EVENTS)
  .flatMap(([method, { before, after }]) => [{ name: `on${before}`, help: `Comes before ${method}.` }, { name: `on${after}`, help: `Comes after ${method}.` }])
  .sort((a, b) => (a.name < b.name ? -1 : 1));

const KINDS: Record<string, string> = {
  AxTableFieldInt: 'Integer', AxEdtInt: 'Integer', AxTableRelationForeignKey: 'Foreign Key Relation',
  AxTableRelationConstraintField: 'Normal', AxTableRelationConstraintFixed: 'Fixed', AxTableRelationConstraintRelatedFixed: 'Related Fixed',
};
/** AxTableFieldString: String. */
export const kindName = (type: string): string => KINDS[type] ?? (type.startsWith('AxForm') ? controlName(type) : undefined) ?? type.replace(/^AxEdt|^AxTableField/, '');

/** What stands behind the name of an entry. */
function noteOf(file: ObjectFile, path: Path): string {
  const value = (tag: string): string => file.value(path, tag);
  switch (listOf(path)) {
    case 'Fields':
      if (parentOf(path)) return '';
      return [value('ExtendedDataType') || value('EnumType') || kindName(file.typeOf(path)), file.isYes(path, 'Mandatory') && 'mandatory'].filter(Boolean).join(', ');
    case 'Indexes':
      return file.isYes(path, 'AllowDuplicates') ? '' : 'unique';
    case 'Relations':
      return value('RelatedTable') !== value('Name') ? value('RelatedTable') : '';
    case 'DeleteActions':
      return [value('Table') !== value('Name') && value('Table'), value('DeleteAction')].filter(Boolean).join(', ');
    case 'Grant':
      return RIGHTS.filter((r) => value(r) === 'Allow').join(', ') || 'nothing';
    case 'Ranges':
      return value('Value');
    case 'DataSources':
      return value('Table') !== value('Name') ? value('Table') : '';
    case 'FormControl':
    case 'Controls':
      return !file.typeOf(path) && file.kind === 'AxFormExtension' ? '' : [kindName(file.typeOf(path)), value('DataField') || value('DataMethod') || value('MenuItemName') || (/^(TabPage|Group)$/.test(kindName(file.typeOf(path)).replace(' ', '')) && value('Caption'))].filter(Boolean).join(', ');
    case 'Design':
      return value('Pattern');
    case 'EnumValues':
      return value('Value');
    default:
      return '';
  }
}

/** The name of an entry, as the tree shows it. */
export function titleOf(file: ObjectFile, path: Path): string {
  const value = (tag: string): string => file.value(path, tag);
  if (listOf(path) === 'Constraints') {
    const own = value('Field') ? `${targetOf(file.name)}.${value('Field')}` : value('Value') || value('ValueStr');
    const other = value('RelatedField') ? `${file.value(parentOf(path), 'RelatedTable') || '?'}.${value('RelatedField')}` : value('ValueStr') || value('Value');
    return own || other ? `${own || '?'} == ${other || '?'}` : 'New condition';
  }
  if (listOf(path) === 'Design' || listOf(path) === 'Grant') return listOf(path);
  if (file.kind === 'AxFormExtension' && listOf(path) === 'Controls' && !parentOf(path)) return `In ${value('Parent') || 'the design'}`;
  if (listOf(path) === 'TableReferences') return value('Table') || value('RelatedField') ? `${value('Table') || '?'}.${value('RelatedField') || '?'}` : 'New table reference';
  const { title, what } = file.shapeOf(path)!;
  return value(title) || `New ${what}`;
}

const handlerCode = (attribute: string, method: string): string =>
  `    /// <summary>\n    ///\n    /// </summary>\n    /// <param name="sender"></param>\n    /// <param name="e"></param>\n    [${attribute}]\n    public static void ${method}\n    {\n    }\n`;

/** The events of a form, of one of its data sources or of a button. */
function formEvents(file: ObjectFile, path: Path): DesignNode {
  const own = path ? file.value(path, 'Name') : '';
  const attribute = !path ? 'FormEventHandler' : listOf(path) === 'DataSources' ? 'FormDataSourceEventHandler' : 'FormControlEventHandler';
  const { by, type, sender, args, methods } = FORM_EVENTS[attribute];
  const children = Object.entries(methods).flatMap(([method, { before, after }]) => [[before, `Comes before ${method}.`], [after, `Comes after ${method}.`]]).flatMap(([event, help]): DesignNode[] => (event ? [{
    key: `${path}#Events/${event}`, text: `On${event}`, help, errors: 0,
    handler: handlerCode(`${attribute}(${by}(${file.name}${own ? `, ${own}` : ''}), ${type}::${event})`, `${own || file.name}_On${event}(${sender} sender, ${args} e)`),
  }] : []));
  return { key: `${path}#Events`, text: 'Events', help: 'What a class can listen to without a change of the form.', errors: 0, children: children.sort((a, b) => (a.text < b.text ? -1 : 1)) };
}

/** The design of an object as a tree. */
export function designOf(file: ObjectFile, problems: Problem[] = [], access?: Access[]): DesignNode {
  const errorsIn = (path: Path): number => problems.filter((p) => p.path !== undefined && (p.path === path || path === '' || p.path.startsWith(`${path}/`))).length;
  const list = (path: Path, tag: string, title: string, help: string): DesignNode => {
    const children = file.list(path, tag).map(entry);
    return { key: `${path}#${tag}`, text: title, help, list: { path, tag }, errors: children.reduce((n, c) => n + c.errors, 0), children };
  };
  const entry = (path: Path): DesignNode => {
    const shape = file.shapeOf(path)!;
    const [first] = shape.lists;
    return {
      key: path, path, text: titleOf(file, path), note: noteOf(file, path), errors: errorsIn(path),
      children: !first ? (/^AxForm(MenuFunction)?ButtonControl$/.test(file.typeOf(path)) ? [formEvents(file, path)] : undefined) : shape.isDirect ? file.list(path, first.tag).map(entry) : shape.lists.map((l) => (SINGLE.has(l.tag) ? { ...entry(pathOf(path, l.tag, 0)), help: l.help } : list(path, l.tag, l.title, l.help))).concat(listOf(path) === 'DataSources' && file.kind === 'AxForm' ? [formEvents(file, path)] : []),
    };
  };
  const root = entry('');
  root.note = file.kind === 'AxEdt' ? kindName(file.typeOf('')) : undefined;
  if (file.hasCode) {
    const methods = file.methodNames.map((name, i): DesignNode => ({ key: pathOf('', 'Methods', i), text: name, path: pathOf('', 'Methods', i), method: name, errors: 0 })).filter((m) => file.kind !== 'AxForm' || m.text !== 'classDeclaration');
    root.children = [...(root.children ?? []), { key: '#Methods', text: 'Methods', help: 'The methods of the object. Their code is in the code editor.', list: { path: '', tag: 'Methods' }, errors: 0, children: methods }];
  }
  if (access) root.children!.push({
    key: '#Access', text: 'Opens', help: 'What somebody can open with it, and over which duty and privilege. Nothing in the file, only a view.', errors: 0,
    children: access.map(({ menuItem, rights, way }, i): DesignNode => ({ key: `#Access/${i}`, text: menuItem, note: `${rights.join(', ') || 'nothing'}, over ${way.join(' and ')}`, errors: 0 })),
  });
  if (file.kind === 'AxForm') root.children!.push(formEvents(file, ''));
  if (file.kind === 'AxTable') {
    const events = TABLE_EVENTS.map(({ name, help }): DesignNode => ({
      key: `#Events/${name}`, text: name, help, errors: 0, handler: handlerCode(`DataEventHandler(tableStr(${file.name}), DataEventType::${name.slice(2)})`, `${file.name}_${name}(Common sender, DataEventArgs e)`),
    }));
    root.children!.push({ key: '#Events', text: 'Events', help: 'What a class can listen to without a change of the table.', errors: 0, children: events });
  }
  return root;
}

/** The nodes around a node, from the outside to the inside. */
export function around(root: DesignNode, key: string): string[] | undefined {
  if (root.key === key) return [];
  for (const child of root.children ?? []) {
    const found = around(child, key);
    if (found) return [root.key, ...found];
  }
  return undefined;
}

// ---- properties

export interface Choices {
  values: string[];
  /** Other texts are fine too. */
  isOpen?: boolean;
}

const own = (solution: Solution | undefined, kind: string): string[] => (solution ? [...solution.objects.values()].filter((o) => o.kind === kind).map((o) => o.name) : []);
const byName = (names: string[]): string[] => [...new Set(names)].sort((a, b) => a.localeCompare(b, 'en'));

/** A table of the solution, or one that comes with XFORGE. */
export function tableNamed(solution: Solution | undefined, name: string): ObjectFile | undefined {
  const found = solution?.find(name);
  return found?.kind === 'AxTable' ? solution!.file(found.id) : practiceTable(name);
}

/** The fields of a table, with those of the tables that it extends. */
function fieldsOf(solution: Solution | undefined, table: ObjectFile | undefined): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  // An extension can use everything that its table has.
  const first = table?.kind === 'AxTableExtension' ? tableNamed(solution, targetOf(table.name)) ?? table : table;
  for (let t = first; t && !seen.has(t.name); t = tableNamed(solution, t.value('', 'Extends'))) {
    seen.add(t.name);
    const extensions = own(solution, 'AxTableExtension').filter((n) => targetOf(n).toLowerCase() === t!.name.toLowerCase()).map((n) => solution!.file(solution!.find(n)!.id)!);
    for (const f of [t, ...extensions]) names.push(...f.list('', 'Fields').map((p) => f.value(p, 'Name')));
  }
  return names;
}

/** What a property can have. */
export function choicesOf(solution: Solution | undefined, types: DataTypes, file: ObjectFile, path: Path, { input, tag }: Property): Choices | undefined {
  const related = (): ObjectFile | undefined => tableNamed(solution, file.value(path, 'Table') || file.value(parentOf(path), 'RelatedTable') || file.value(path, 'RelatedTable'));
  // An extension uses what its form has.
  const target = file.kind === 'AxFormExtension' ? solution?.find(targetOf(file.name)) : undefined;
  const form = (): ObjectFile => (target?.kind === 'AxForm' && solution!.file(target.id)) || file;
  const extended = file;
  const kinds: Partial<Record<Input & string, () => Choices>> = {
    yes: () => ({ values: ['No', 'Yes'] }),
    true: () => ({ values: ['false', 'true'] }),
    edt: () => {
      const base = codeType(file.typeOf(path));
      const names = byName([...own(solution, 'AxEdt'), ...EDTS]).filter((n) => n !== file.name || path !== '');
      return { values: base ? names.filter((n) => types.of(n)?.type.split(' ')[0] === base) : names, isOpen: true };
    },
    enum: () => ({ values: byName([...own(solution, 'AxEnum'), ...ENUMS]), isOpen: true }),
    table: () => ({ values: byName([...own(solution, 'AxTable'), ...TABLES]), isOpen: true }),
    field: () => ({ values: ['', ...fieldsOf(solution, file), ...(tag === 'DataField' || tag === 'Field' ? SYSTEM_FIELD_NAMES : [])] }),
    dataSource: () => ({ values: ['', ...form().sourceNames] }),
    control: () => ({ values: ['', ...form().controls.map((p) => form().value(p, 'Name'))] }),
    parentControl: () => ({ values: ['', ...form().controls.filter((p) => form().shapeOf(p)?.lists.length).map((p) => form().value(p, 'Name'))] }),
    dataField: () => {
      const file = form();
      const source = file.list('', 'DataSources').find((p) => file.value(p, 'Name').toLowerCase() === (extended.value(path, 'DataSource') || file.sourceNames[0] || '').toLowerCase());
      return { values: ['', ...fieldsOf(solution, source === undefined ? undefined : tableNamed(solution, file.value(source, 'Table'))), ...(source ? SYSTEM_FIELD_NAMES : [])] };
    },
    form: () => ({ values: byName(['', ...own(solution, /^class$/i.test(file.value(path, 'ObjectType')) ? 'AxClass' : 'AxForm')]), isOpen: true }),
    duty: () => ({ values: byName(['', ...own(solution, 'AxSecurityDuty')]), isOpen: true }),
    privilege: () => ({ values: byName(['', ...own(solution, 'AxSecurityPrivilege')]), isOpen: true }),
    menuItem: () => ({ values: byName(['', ...own(solution, 'AxMenuItemDisplay')]), isOpen: true }),
    index: () => ({ values: ['', ...file.list('', 'Indexes').map((p) => file.value(p, 'Name'))] }),
    queryField: () => ({ values: ['', ...fieldsOf(solution, tableNamed(solution, file.value(parentOf(path), 'Table'))), ...SYSTEM_FIELD_NAMES] }),
    // A relation of one of the two tables that leads to the other one.
    queryRelation: () => {
      const pair = [parentOf(path), parentOf(parentOf(path))].map((p) => file.value(p, 'Table'));
      const names = pair.flatMap((name, i) => {
        const table = tableNamed(solution, name);
        return table?.list('', 'Relations').filter((p) => table.value(p, 'RelatedTable').toLowerCase() === pair[1 - i].toLowerCase()).map((p) => table.value(p, 'Name')) ?? [];
      });
      return { values: ['', ...new Set(names)], isOpen: true };
    },
    relatedField: () => ({ values: ['', ...fieldsOf(solution, related()), ...(related() ? SYSTEM_FIELD_NAMES : [])] }),
    relationToThis: () => ({ values: ['', ...(related()?.list('', 'Relations').filter((p) => related()!.value(p, 'RelatedTable').toLowerCase() === file.name.toLowerCase()).map((p) => related()!.value(p, 'Name')) ?? [])] }),
    relatedIndex: () => ({ values: ['', ...(related()?.list('', 'Indexes').map((p) => related()!.value(p, 'Name')) ?? [])] }),
  };
  return typeof input === 'string' ? kinds[input]?.() : { values: input };
}

export const NO_EFFECT = 'Kept in the file, no effect here.';

/** What the window says about a property. */
export const helpOf = ({ help, works }: Property): string => (works ? help : `${help} ${NO_EFFECT}`);

export { enumElements, spaced };

/** Sets a property, and what Visual Studio sets along with it. */
export function setProperty(file: ObjectFile, path: Path, tag: string, value: string): void {
  // The name of a condition follows its field, and that of a delete action its table, until somebody gives it another one.
  const name = file.value(path, 'Name');
  const follows = (listOf(path) === 'Constraints' && (tag === 'Field' || tag === 'RelatedField') && name === file.value(path, tag))
    || (tag === 'Table' && listOf(path) === 'DataSources' && (name === file.value(path, tag) || /^DataSource\d+$/.test(name)))
    || (tag === 'Table' && listOf(path) === 'DeleteActions' && (name === file.value(path, tag) || /^DeleteAction\d+$/.test(name)));
  file.set(path, tag, value);
  if (follows && value) file.set(path, 'Name', value);
  // The ranges and relations of a query have the name of what they are about.
  if (value && ((tag === 'Field' && listOf(path) === 'Ranges') || tag === 'JoinRelationName' || (tag === 'ObjectName' && listOf(path) === 'EntryPoints'))) file.set(path, 'Name', value);
  // Overview_CustGroup: the group, then the field.
  if (tag === 'DataField' && value && listOf(path) === 'Controls' && /^Form\w+Control\d+$/.test(name)) {
    const wanted = `${file.value(parentOf(path), 'Name') || 'Design'}_${value}`;
    if (!file.controls.some((p) => file.value(p, 'Name').toLowerCase() === wanted.toLowerCase())) file.set(path, 'Name', wanted);
  }
}
