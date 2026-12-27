// What the engine gets from the design of a form: one data source, the columns of one grid, groups of fields and buttons.
// Everything else that would make the form run in another way than in F&O stops it.

import type { FormButton, FormDesign, FormField } from '../engine/forms.ts';
import { controlName } from './form-shapes.ts';
import type { Problem, Source } from './engine-files.ts';
import type { ObjectFile, Path } from './object-file.ts';

export interface FormParts {
  design: FormDesign;
  /** The controls behind the fields and buttons of the design, in the same order. */
  fields: Path[];
  buttons: Path[];
  problems: Problem[];
}

interface Place {
  grid?: 'main' | 'other';
  /** Inside of FastTabs. */
  isFast?: boolean;
  /** The tab page or group that the fields belong to. */
  group?: Path;
  isPage?: boolean;
}

export const menuItem = (sources: Source[], name: string): Source | undefined => sources.find((s) => s.file.kind === 'AxMenuItemDisplay' && s.name.toLowerCase() === name.toLowerCase());
const isForm = (sources: Source[], name: string): boolean => sources.some((s) => s.file.kind === 'AxForm' && s.name.toLowerCase() === name.toLowerCase());
const ELSEWHERE = 'If it belongs to Dynamics 365, it is not supported yet.';

/** What a menu item still needs. */
export function menuItemProblem(sources: Source[], file: ObjectFile): { tag: string; message: string } | undefined {
  const [object, type] = [file.value('', 'Object'), file.value('', 'ObjectType').toLowerCase()];
  if (type !== 'form' && type !== 'class') return { tag: 'ObjectType', message: `Not supported yet: a menu item that opens an object of the kind ${file.value('', 'ObjectType')}.` };
  if (!object) return { tag: 'Object', message: `The menu item ${file.name} opens nothing yet. Choose its Object.` };
  const isThere = type === 'form' ? isForm(sources, object) : sources.some((s) => s.file.kind === 'AxClass' && s.name.toLowerCase() === object.toLowerCase());
  return isThere ? undefined : { tag: 'Object', message: `The ${type} ${object} does not exist in this solution. ${ELSEWHERE}` };
}

export function formParts(id: string, file: ObjectFile, sources: Source[]): FormParts {
  const problems: Problem[] = [];
  const wrong = (path: Path, tag: string, message: string): void => void problems.push({ id, path, tag, message });
  const value = (path: Path, tag: string): string => file.value(path, tag);
  const [first, second] = file.list('', 'DataSources');
  const [source, table] = first ? [value(first, 'Name'), value(first, 'Table')] : ['', ''];
  if (first && !table) wrong(first, 'Table', `Choose the Table of the data source ${source}.`);
  if (second) wrong(second, 'Name', 'Not supported yet: a form with more than one data source. Without this one, the form can start.');

  const tableFile = sources.find((s) => s.file.kind === 'AxTable' && s.name.toLowerCase() === table.toLowerCase())?.file;
  const ofTable = new Map(tableFile?.list('', 'Fields').map((p) => [tableFile.value(p, 'Name').toLowerCase(), p]));
  const ofSource = new Map(first ? file.list(first, 'Fields').map((p) => [value(p, 'DataField').toLowerCase(), p]) : []);
  const { controls } = file;
  const grids = controls.filter((p) => file.typeOf(p) === 'AxFormGridControl' && file.isYes(p, 'Visible'));
  const main = grids.find((p) => value(p, 'Style') !== 'List') ?? grids[0];
  const isMaster = /^DetailsMaster/i.test(value('Design/0', 'Pattern'));

  const columns = new Map<string, { field: FormField; path: Path }>();
  const groups = new Map<Path, { title: string; isClosed: boolean; fields: string[] }>();
  const buttons: { button: FormButton; path: Path }[] = [];

  const bound = (path: Path, place: Place): void => {
    const [name, field] = [value(path, 'Name'), value(path, 'DataField')];
    if (value(path, 'DataMethod')) return wrong(path, 'DataMethod', `Not supported yet: the control ${name} shows a method, not a field.`);
    if (!field) return wrong(path, 'DataField', `Choose the Data Field of ${name}. A control without one is not supported yet.`);
    const from = value(path, 'DataSource') || source;
    if (from.toLowerCase() !== source.toLowerCase()) {
      if (!file.sourceNames.some((n) => n.toLowerCase() === from.toLowerCase())) wrong(path, 'DataSource', `The form has no data source ${from}.`);
      return;
    }
    const [inTable, inSource] = [ofTable.get(field.toLowerCase()), ofSource.get(field.toLowerCase())];
    if (place.grid === 'other' || (isMaster && !place.grid && !place.isFast) || (inSource && !file.isYes(inSource, 'Visible'))) return;
    const known = columns.get(field.toLowerCase());
    if (!known) {
      const isLocked = !file.isYes(path, 'AllowEdit') || (inSource !== undefined && !file.isYes(inSource, 'AllowEdit')) || (inTable !== undefined && !tableFile!.isYes(inTable, 'AllowEdit') && !tableFile!.isYes(inTable, 'AllowEditOnCreate'));
      columns.set(field.toLowerCase(), { path, field: { name: field, label: value(path, 'Label'), edit: !inTable || tableFile!.isYes(inTable, 'AllowEdit'), hidden: !place.grid, ...(isLocked ? { locked: true } : {}) } });
    } else if (place.grid) known.field.hidden = false;
    if (place.grid) return;
    const key = place.group ?? '';
    const title = value(key || 'Design/0', 'Caption') || (key ? value(key, 'Name') : 'Details');
    if (!groups.has(key)) groups.set(key, { title, isClosed: value(key, 'FastTabExpanded') === 'No', fields: [] });
    groups.get(key)!.fields.push(field);
  };

  const press = (path: Path, isMenu: boolean): void => {
    const [name, text] = [value(path, 'Name'), value(path, 'Text')];
    if (!isMenu) return void buttons.push({ path, button: { name, text } });
    const wanted = value(path, 'MenuItemName');
    if (value(path, 'MenuItemType') !== 'Display') return wrong(path, 'MenuItemType', `Not supported yet: a button for an ${value(path, 'MenuItemType').toLowerCase()} menu item.`);
    if (!wanted) return wrong(path, 'MenuItemName', `Choose the Menu Item Name of ${name}.`);
    const item = menuItem(sources, wanted)?.file;
    if (!item) return wrong(path, 'MenuItemName', `The display menu item ${wanted} does not exist in this solution. ${ELSEWHERE}`);
    if (item.value('', 'ObjectType') !== 'Form') return wrong(path, 'MenuItemName', 'Not supported yet: a button for a menu item that runs a class.');
    const problem = menuItemProblem(sources, item);
    if (problem) return wrong(path, 'MenuItemName', problem.message);
    buttons.push({ path, button: { name, text: text || item.value('', 'Label') || name, form: item.value('', 'Object') } });
  };

  const visit = (path: Path, place: Place): void => {
    for (const p of file.list(path, 'Controls')) {
      const type = file.typeOf(p);
      if (type && file.shapeOf(p)?.properties.some((x) => x.tag === 'Visible') && !file.isYes(p, 'Visible')) continue;
      if (type === 'AxFormGridControl') visit(p, { grid: p === main ? 'main' : 'other' });
      else if (type === 'AxFormTabControl') visit(p, { ...place, isFast: place.isFast || value(p, 'Style') === 'FastTabs' });
      else if (type === 'AxFormTabPageControl') visit(p, { ...place, group: p, isPage: true });
      else if (type === 'AxFormGroupControl') visit(p, place.isPage ? place : { ...place, group: p });
      else if (/^AxForm(ActionPane|ActionPaneTab|ButtonGroup)Control$/.test(type)) visit(p, place);
      else if (type === 'AxFormButtonControl' || type === 'AxFormMenuFunctionButtonControl') press(p, type !== 'AxFormButtonControl');
      else if (file.shapeOf(p)?.properties.some((x) => x.tag === 'DataField')) bound(p, place);
      // The form has its own buttons for new, delete and close. A quick filter and a text change nothing in the data.
      else if (type && type !== 'AxFormCommandButtonControl' && type !== 'AxFormStaticTextControl') wrong(p, 'Name', `Not supported yet: a control of the kind ${controlName(type)}.`);
    }
  };
  visit('Design/0', {});

  const own = [...columns.values()];
  return {
    design: {
      caption: value('Design/0', 'Caption') || file.name, table, ...(source.toLowerCase() === table.toLowerCase() ? {} : { source }),
      edit: !first || file.isYes(first, 'AllowEdit'), create: !first || file.isYes(first, 'AllowCreate'), delete: !first || file.isYes(first, 'AllowDelete'),
      fields: own.map((c) => c.field), buttons: buttons.map((b) => b.button), groups: [...groups.values()], ...(problems.length ? { stop: problems[0].message } : {}),
    },
    fields: own.map((c) => c.path), buttons: buttons.map((b) => b.path), problems,
  };
}
