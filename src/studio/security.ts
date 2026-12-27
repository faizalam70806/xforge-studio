// Roles, duties and privileges: their nodes, what Build checks, and what a role can open.
// The names and the order of the nodes come from the 57 security files of XppTools.

import type { Problem, Source } from './engine-files.ts';
import type { ObjectKind, Path } from './object-file.ts';
import type { Input, List, Property, Shape } from './shapes.ts';

const texts = (what: string): Property[] => [
  { tag: 'Name', input: 'name', help: `The name of the ${what}.`, works: true },
  { tag: 'Label', input: 'text', help: 'What an administrator sees.' },
  { tag: 'Description', input: 'text', help: 'A longer explanation.' },
];
const reference = (what: string, input: Input): Shape => ({ what, title: 'Name', properties: [{ tag: 'Name', input, help: `The ${what} that belongs here.`, works: true }], lists: [], order: ['Name'] });
const PRIVILEGES: List = { tag: 'Privileges', title: 'Privileges', help: 'What somebody may do, one step each.', item: 'AxSecurityPrivilegeReference', news: [{ label: 'Privilege', name: '' }] };
export const RIGHTS = ['Read', 'Update', 'Create', 'Correct', 'Delete'];

export const SECURITY_SHAPES: Record<string, Shape> = {
  AxSecurityRole: {
    what: 'security role', title: 'Name', properties: texts('role'),
    lists: [{ tag: 'Duties', title: 'Duties', help: 'What people with this role have to do.', item: 'AxSecurityDutyReference', news: [{ label: 'Duty', name: '' }] }, PRIVILEGES],
    order: ['Name', 'Description', 'Label', 'DirectAccessPermissions', 'Duties', 'Privileges', 'SubRoles'],
  },
  AxSecurityDuty: { what: 'security duty', title: 'Name', properties: texts('duty'), lists: [PRIVILEGES], order: ['Name', 'Description', 'Label', 'Privileges'] },
  AxSecurityPrivilege: {
    what: 'security privilege', title: 'Name', properties: texts('privilege'),
    lists: [{ tag: 'EntryPoints', title: 'Entry Points', help: 'The menu items that the privilege opens.', item: 'AxSecurityEntryPointReference', news: [{ label: 'Entry Point', name: '', start: { ObjectType: 'MenuItemDisplay' } }] }],
    order: ['Name', 'Description', 'Label', 'DataEntityPermissions', 'DirectAccessPermissions', 'EntryPoints', 'FormControlOverrides'],
  },
  AxSecurityDutyReference: reference('duty', 'duty'),
  AxSecurityPrivilegeReference: reference('privilege', 'privilege'),
  AxSecurityEntryPointReference: {
    what: 'entry point', title: 'ObjectName',
    properties: [
      { tag: 'Name', input: 'text', help: 'The name of the entry. It follows the object.' },
      { tag: 'ObjectName', input: 'menuItem', help: 'The menu item that opens.', works: true },
      { tag: 'ObjectType', input: ['MenuItemDisplay', 'MenuItemAction', 'MenuItemOutput', 'ServiceOperation'], help: 'What kind of object it is. Studio knows display menu items.', works: true },
    ],
    lists: [{ tag: 'Grant', title: 'Grant', help: 'What people may do there.', news: [] }],
    order: ['Name', 'Grant', 'ObjectName', 'ObjectType', 'Forms'], empty: ['Forms'],
  },
  Grant: { what: 'grant', title: 'Read', properties: RIGHTS.map((tag): Property => ({ tag, input: ['', 'Allow', 'Deny'], help: `Allow lets people ${tag.toLowerCase()} rows there.`, works: true })), lists: [], isDirect: true, order: ['Correct', 'Create', 'Delete', 'Read', 'Update'] },
};

/** These have names of their own kind. The code has no word for them alone. */
export const APART = new Set<string>(['AxMenuItemDisplay', 'AxSecurityRole', 'AxSecurityDuty', 'AxSecurityPrivilege']);

const named = (sources: Source[], kind: ObjectKind, name: string): Source | undefined => sources.find((s) => s.file.kind === kind && s.name.toLowerCase() === name.toLowerCase());
const LISTS: [string, ObjectKind, string][] = [['Duties', 'AxSecurityDuty', 'duty'], ['Privileges', 'AxSecurityPrivilege', 'privilege']];

/** What is wrong with a role, a duty or a privilege. */
export function securityProblems({ id, file }: Source, sources: Source[]): Problem[] {
  const missing = (path: Path, tag: string, kind: ObjectKind, word: string): Problem[] => {
    const name = file.value(path, tag);
    if (name && named(sources, kind, name)) return [];
    return [{ id, path, tag, message: name ? `The ${word} ${name} does not exist in this solution. If it belongs to Dynamics 365, it is not supported yet.` : `Choose the ${word} that belongs here.` }];
  };
  return [
    ...(file.kind === 'AxSecurityPrivilege' ? [] : LISTS).flatMap(([tag, kind, word]) => file.list('', tag).flatMap((p) => missing(p, 'Name', kind, word))),
    ...(file.kind === 'AxSecurityPrivilege' ? file.list('', 'EntryPoints') : []).flatMap((p) => (file.value(p, 'ObjectType') === 'MenuItemDisplay' ? missing(p, 'ObjectName', 'AxMenuItemDisplay', 'display menu item') : [])),
  ];
}

export interface Access {
  menuItem: string;
  rights: string[];
  /** The names from the role to the privilege. */
  way: string[];
}

/** What somebody with this role, duty or privilege can open. */
export function accessOf({ file, name }: Source, sources: Source[], way: string[] = []): Access[] {
  if (file.kind === 'AxSecurityPrivilege') {
    return file.list('', 'EntryPoints').filter((p) => file.value(p, 'ObjectName')).map((p) => ({ menuItem: file.value(p, 'ObjectName'), rights: RIGHTS.filter((r) => file.value(`${p}/Grant/0`, r) === 'Allow'), way: [...way, name] }));
  }
  return LISTS.flatMap(([tag, kind]) => file.list('', tag).flatMap((p) => {
    const next = named(sources, kind, file.value(p, 'Name'));
    return next ? accessOf(next, sources, way.length || file.kind !== 'AxSecurityRole' ? [...way, name] : []) : [];
  }));
}
