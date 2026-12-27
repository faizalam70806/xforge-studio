// Roles, duties and privileges of Studio.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { designOf, setProperty } from '../src/studio/design.ts';
import { engineFiles, type Source } from '../src/studio/engine-files.ts';
import { ObjectFile } from '../src/studio/object-file.ts';
import { accessOf } from '../src/studio/security.ts';
import { add } from './studio-helpers.ts';

const sources = (...files: ObjectFile[]): Source[] => files.map((file) => ({ id: `${file.kind} ${file.name}`, name: file.name, file }));
const problems = (all: Source[]): string[] => engineFiles(all).problems.map(({ id, path, message }) => `${id} ${path}: ${message}`);

test('a role opens the menu items of its duties and privileges', () => {
  const form = ObjectFile.create('AxForm', 'Cars', { type: 'SimpleList' });
  const item = ObjectFile.create('AxMenuItemDisplay', 'Cars');
  item.set('', 'Object', 'Cars');
  const [view, maintain] = [['CarsView', ['Read']], ['CarsMaintain', ['Read', 'Update', 'Create', 'Delete']]].map(([name, rights]) => {
    const file = ObjectFile.create('AxSecurityPrivilege', name as string);
    const entry = add(file, '', 'EntryPoints', 'Entry Point', {});
    setProperty(file, entry, 'ObjectName', 'Cars');
    for (const right of rights) file.set(`${entry}/Grant/0`, right, 'Allow');
    return file;
  });
  assert.match(maintain.xml, /<AxSecurityEntryPointReference>\s*<Name>Cars<\/Name>\s*<Grant>\s*<Create>Allow<\/Create>\s*<Delete>Allow<\/Delete>\s*<Read>Allow<\/Read>\s*<Update>Allow<\/Update>\s*<\/Grant>\s*<ObjectName>Cars<\/ObjectName>\s*<ObjectType>MenuItemDisplay<\/ObjectType>\s*<Forms \/>/);
  const duty = ObjectFile.create('AxSecurityDuty', 'CarsMaintainDuty');
  add(duty, '', 'Privileges', 'Privilege', { Name: 'CarsMaintain' });
  const role = ObjectFile.create('AxSecurityRole', 'FleetManager');
  add(role, '', 'Duties', 'Duty', { Name: 'CarsMaintainDuty' });
  add(role, '', 'Privileges', 'Privilege', { Name: 'CarsView' });
  const all = sources(form, item, view, maintain, duty, role);
  assert.deepEqual(problems(all), []);
  const access = accessOf(all[5], all);
  assert.deepEqual(access, [{ menuItem: 'Cars', rights: ['Read', 'Update', 'Create', 'Delete'], way: ['CarsMaintainDuty', 'CarsMaintain'] }, { menuItem: 'Cars', rights: ['Read'], way: ['CarsView'] }]);
  assert.deepEqual(designOf(role, [], access).children!.at(-1)!.children!.map((n) => [n.text, n.note]), [['Cars', 'Read, Update, Create, Delete, over CarsMaintainDuty and CarsMaintain'], ['Cars', 'Read, over CarsView']]);
  // Without the privilege, the duty has a problem at its node.
  assert.deepEqual(problems(all.filter((s) => s.file !== maintain)), ['AxSecurityDuty CarsMaintainDuty Privileges/0: The privilege CarsMaintain does not exist in this solution. If it belongs to Dynamics 365, it is not supported yet.']);
});
