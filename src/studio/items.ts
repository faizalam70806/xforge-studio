// What Add New Item offers, with the names of Visual Studio, and the code that a new class starts with.

import type { IconName } from '../ui/dom.ts';
import type { ObjectKind } from './object-file.ts';
import { EDT_KINDS } from './shapes.ts';

export interface Item {
  label: string;
  help: string;
  icon: IconName;
  name: string;
  kind: ObjectKind;
  /** The kind of a data type, such as AxEdtString. */
  type?: string;
  code?(name: string): string;
}

const HELP: Record<string, string> = {
  AxEdtString: 'A text with a length, such as an account number or a name.',
  AxEdtInt: 'A whole number.',
  AxEdtInt64: 'A whole number that can be very large. A RecId is one.',
  AxEdtReal: 'A number with decimals, such as an amount or a price.',
  AxEdtDate: 'A day.',
  AxEdtUtcDateTime: 'A day with its time.',
  AxEdtEnum: 'One element of a base enum, with a name of its own.',
  AxEdtTime: 'A time of the day, in seconds since midnight.',
  AxEdtGuid: 'A number that no other computer makes a second time.',
  AxEdtContainer: 'A row of values of any kind.',
};

export const ITEMS: Item[] = [
  { label: 'Table', icon: 'table', kind: 'AxTable', name: 'Table', help: 'Rows with fields, indexes, relations and methods.' },
  {
    label: 'Class', icon: 'class', kind: 'AxClass', name: 'Class', help: 'Methods and variables that belong together.',
    code: (name) => `public class ${name}\n{\n}\n`,
  },
  {
    label: 'Runnable Class (Job)', icon: 'play', kind: 'AxClass', name: 'RunnableClass', help: 'A class with a main method. Start begins there.',
    code: (name) => `internal final class ${name}\n{\n    /// <summary>\n    /// The program starts here.\n    /// </summary>\n    public static void main(Args _args)\n    {\n    }\n\n}\n`,
  },
  {
    label: 'Test Class', icon: 'check', kind: 'AxClass', name: 'TestClass', help: 'Methods that check other methods. Start runs all of them.',
    code: (name) => `public class ${name} extends SysTestCase\n{\n    [SysTestMethod]\n    public void testSomething()\n    {\n        this.assertEquals(4, 2 + 2);\n    }\n\n}\n`,
  },
  { label: 'Form: Simple List', icon: 'form', kind: 'AxForm', type: 'SimpleList', name: 'Form', help: 'A window with a grid, for a table with few fields. A right click on a table makes one that is ready.' },
  { label: 'Form: Details Master', icon: 'form', kind: 'AxForm', type: 'DetailsMaster', name: 'Form', help: 'A window with a grid and FastTabs, for a table with many fields.' },
  { label: 'Display Menu Item', icon: 'link', kind: 'AxMenuItemDisplay', name: 'DisplayMenuItem', help: 'Opens a form, from a menu or a button.' },
  { label: 'Query', icon: 'view', kind: 'AxQuery', name: 'Query', help: 'Tables, joins and ranges that code can run by name.' },
  { label: 'Security Role', icon: 'key', kind: 'AxSecurityRole', name: 'Role', help: 'Who somebody is at work, with the duties that belong to it.' },
  { label: 'Security Duty', icon: 'key', kind: 'AxSecurityDuty', name: 'Duty', help: 'Something that has to be done, with the privileges for it.' },
  { label: 'Security Privilege', icon: 'key', kind: 'AxSecurityPrivilege', name: 'Privilege', help: 'One step, with the menu items that it opens.' },
  { label: 'Base Enum', icon: 'enum', kind: 'AxEnum', name: 'BaseEnum', help: 'A short list of names, such as Open and Returned.' },
  ...EDT_KINDS.map(({ label, type }): Item => ({ label: `EDT ${label}`, icon: 'type', kind: 'AxEdt', type, name: `Edt${label}`, help: HELP[type] })),
];
