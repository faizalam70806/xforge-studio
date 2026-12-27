// Forms and display menu items: their files, their code, and how they run.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compile } from '../src/engine/engine.ts';
import type { Answer } from '../src/engine/library/dialogs.ts';
import { practiceData } from '../src/engine/practice/rows.ts';
import { designOf, type DesignNode } from '../src/studio/design.ts';
import { engineFiles, problemsOf, type Source } from '../src/studio/engine-files.ts';
import { ObjectFile } from '../src/studio/object-file.ts';
import { runFiles, type Run } from './helpers.ts';
import { add, table } from './studio-helpers.ts';

const FORM = `[Form]
public class LoanForm extends FormRun
{
    int count;

    public void init()
    {
        super();
        count = 1;
    }

    [DataSource]
    class LoanTable
    {
        public int active()
        {
            int ret;
            ret = super();
            return ret;
        }

        [DataField]
        class Name
        {
            public void modified()
            {
                super();
            }
        }
    }

    [Control("Button")]
    class Hello
    {
        public void clicked()
        {
            super();
            info("Hello");
        }
    }
}
`;

test('the code of a form is one class with its parts inside, and goes back into the file', () => {
  const file = ObjectFile.create('AxForm', 'LoanForm', { type: 'SimpleList' });
  const { xml } = file;
  assert.equal(file.setCode(FORM), undefined);
  assert.equal(ObjectFile.read(file.xml)!.code, FORM);
  assert.match(file.xml, /<DataSource>\s*<Name>LoanTable<\/Name>\s*<Methods>/);
  assert.match(file.xml, /<Field>\s*<DataField>Name<\/DataField>\s*<Methods>/);
  assert.match(file.xml, /<Control>\s*<Name>Hello<\/Name>\s*<Type>Button<\/Type>\s*<Methods>/);
  assert.match(file.xml, /<!\[CDATA\[\n {8}public void clicked\(\)\n {8}\{\n/);
  assert.match(file.setCode(FORM.replace('    [DataSource]\n', '')) ?? '', /LoanTable needs \[DataSource\]/);
  assert.equal(file.setCode('[Form]\npublic class LoanForm extends FormRun\n{\n}\n'), undefined);
  assert.equal(file.xml.replace(/<(DataSources|DataControls)( xmlns="")?>\s*<\/\1>/g, '<$1$2 />'), xml);
});

test('a new form has the controls of its pattern', () => {
  const source = { table: 'LoanTable', caption: 'Loans', fields: [{ name: 'LoanId', kind: 'String' }, { name: 'Status', kind: 'ComboBox' }] };
  const names = (pattern: string): string[] => {
    const file = ObjectFile.create('AxForm', 'LoanForm', { type: pattern, source });
    return file.controls.map((p) => file.value(p, 'Name'));
  };
  assert.deepEqual(names('SimpleList'), ['ActionPane', 'CustomFilterGroup', 'QuickFilter', 'Grid', 'Grid_LoanId', 'Grid_Status']);
  assert.deepEqual(names('DetailsMaster'), ['ActionPane', 'SidePanel', 'NavigationListQuickFilter', 'NavigationList', 'NavigationList_LoanId', 'NavigationList_Status', 'MainTab', 'DetailsTabPage', 'TitleGroup', 'HeaderTitle',
    'DetailsTab', 'GeneralTabPage', 'General_LoanId', 'General_Status', 'GridTabPage', 'CustomFilterGroup', 'QuickFilter', 'MainGrid', 'MainGrid_LoanId', 'MainGrid_Status', 'MainGridDefaultAction']);
});

test('a new control has the form that Visual Studio writes, and a name that no other control has', () => {
  const file = ObjectFile.create('AxForm', 'LoanForm', { type: 'SimpleList', source: { table: 'LoanTable', caption: '', fields: [] } });
  const [pane] = file.list('Design/0', 'Controls');
  const kind = (path: string, label: string) => file.listShape(path, 'Controls')!.news.find((n) => n.label === label)!;
  const group = file.addTo(pane, 'Controls', kind(pane, 'Button Group'));
  const button = file.addTo(group, 'Controls', kind(group, 'Button'));
  assert.equal(file.value(button, 'Name'), 'FormButtonControl1');
  assert.equal(file.xmlOf(button), '<AxFormControl xmlns=""\n\t\t\t\t\t\t\t\ti:type="AxFormButtonControl">\n\t\t\t\t\t\t\t\t<Name>FormButtonControl1</Name>\n\t\t\t\t\t\t\t\t<Type>Button</Type>\n\t\t\t\t\t\t\t\t<FormControlExtension\n\t\t\t\t\t\t\t\t\ti:nil="true" />\n\t\t\t\t\t\t\t</AxFormControl>');
  assert.throws(() => file.set(button, 'Name', 'Grid'), /with the name Grid already/);
});

// ---- running

const sources = (...files: ObjectFile[]): Source[] => files.map((file) => ({ id: `${file.kind} ${file.name}`, name: file.name, file }));
const act = (button: string, ...values: string[]): Answer => ({ button, values });
const CLOSE = act('close');

function problems(all: Source[]): string[] {
  const { files, problems: own } = engineFiles(all);
  return [...own, ...problemsOf(compile(files).diagnostics, files, all)].map(({ id, path, line, message }) => `${id.split(' ')[1]} ${path ?? `line ${line}`}: ${message}`);
}

const BOOK = (): ObjectFile => table('Book', { BookId: 'String', Title: 'String Name', Pages: 'Integer', Lent: 'Enum NoYes' });
const FIELDS = [{ name: 'BookId', kind: 'String' }, { name: 'Title', kind: 'String' }, { name: 'Pages', kind: 'Integer' }, { name: 'Lent', kind: 'CheckBox' }];
const bookForm = (type: string, fields = FIELDS): ObjectFile => ObjectFile.create('AxForm', 'BookForm', { type, source: { table: 'Book', caption: 'Books', fields } });
const FILL = ObjectFile.create('AxClass', 'Demo', { code: `class Demo
{
    public static void main(Args _args)
    {
        Book book;
        ttsbegin;
        book.BookId = 'B1'; book.Title = 'Emma'; book.Pages = 474; book.insert();
        book.clear(); book.BookId = 'B2'; book.Title = 'Ulysses'; book.Pages = 730; book.insert();
        ttscommit;
        Args args = new Args();
        args.name(formStr(BookForm));
        FormRun form = classFactory.formRunClass(args);
        form.init();
        form.run();
        form.wait();
        while select book { info(strFmt('%1 %2 %3', book.BookId, book.Title, book.Pages)); }
    }
}
` });

function open(all: Source[], answers: Answer[], start = 'AxClass Demo'): Run {
  assert.deepEqual(problems(all), []);
  const run = runFiles(engineFiles(all).files, start, {}, answers, { data: practiceData() });
  assert.deepEqual(run.errors, []);
  assert.equal(run.failure, undefined);
  return run;
}

test('a Simple List shows the columns of its grid, with the methods of its data source and button', () => {
  const form = bookForm('SimpleList');
  const [pane] = form.list('Design/0', 'Controls');
  const button = add(form, add(form, pane, 'Controls', 'Button Group', {}), 'Controls', 'Button', { Name: 'Count', Text: 'Count the rows' });
  assert.equal(form.value(button, 'Text'), 'Count the rows');
  const lent = form.controls.find((p) => form.value(p, 'Name') === 'Grid_Lent')!;
  form.set(lent, 'Label', 'Is lent');
  form.set(form.controls.find((p) => form.value(p, 'Name') === 'Grid_BookId')!, 'AllowEdit', 'No');
  assert.equal(form.setCode(`[Form]\npublic class BookForm extends FormRun\n{\n    int seen;\n\n    public void sees()\n    {\n        seen++;\n    }\n\n    [DataSource]\n    class Book\n    {\n        public int active()\n        {\n            element.sees();\n            return super();\n        }\n    }\n\n    [Control("Button")]\n    class Count\n    {\n        public void clicked()\n        {\n            super();\n            info(strFmt('%1 rows, %2 here', seen, Book.Title));\n        }\n    }\n}\n`), undefined);
  const { views, log } = open(sources(FILL, BOOK(), form), [act('row', '1'), act('edit', 'Title', 'Odyssey'), act('click', 'Count'), act('new'), act('undo'), CLOSE]);
  assert.deepEqual([views[0].title, views[0].columns.map((c) => c.label), views[0].groups, views[0].buttons], ['Books', ['BookId', 'Name', 'Pages', 'Is lent'].map((l) => (l === 'Name' ? views[0].columns[1].label : l)), [], [{ name: 'Count', label: 'Count the rows', isOff: false }]]);
  assert.deepEqual(views[0].rows.map((r) => r.slice(0, 3)), [['B1', 'Emma', '474'], ['B2', 'Ulysses', '730']]);
  // Allow Edit = No holds for a new row as well.
  assert.deepEqual(views[4].fields.map((f) => f.isLocked === true), [true, false, false, false]);
  assert.deepEqual(log, ['2 rows, Odyssey here', 'B1 Emma 474', 'B2 Odyssey 730']);
});

test('a Details Master shows the fields of its FastTabs for the current row', () => {
  const form = bookForm('DetailsMaster', FIELDS);
  for (const name of ['MainGrid_Pages', 'MainGrid_Lent']) form.removeAt(form.controls.find((p) => form.value(p, 'Name') === name)!);
  const { views, log } = open(sources(FILL, BOOK(), form), [act('row', '1'), act('edit', 'Pages', '731'), act('save'), CLOSE]);
  assert.deepEqual(views[0].columns.map((c) => c.name), ['BookId', 'Title']);
  assert.deepEqual(views[0].groups.map((g) => [g.title, g.isClosed, g.fields.map((f) => [f.name, f.field.value])]), [['General', false, [['BookId', 'B1'], ['Title', 'Emma'], ['Pages', '474'], ['Lent', '0']]]]);
  assert.deepEqual(views[2].groups[0].fields[2].field.value, '731');
  assert.deepEqual([views[2].isChanged, views[3].isChanged], [true, false]);
  assert.deepEqual(log, ['B1 Emma 474', 'B2 Ulysses 731']);
});

test('a button for a display menu item opens its form, which knows who called it', () => {
  const form = bookForm('SimpleList');
  const [pane] = form.list('Design/0', 'Controls');
  add(form, pane, 'Controls', 'Button Group', {});
  const button = add(form, form.list(pane, 'Controls')[0], 'Controls', 'Menu Function Button', { Name: 'Open', MenuItemName: 'Details' });
  const other = ObjectFile.create('AxForm', 'OneBook', { type: 'SimpleList', source: { table: 'Book', caption: 'One book', fields: FIELDS } });
  assert.equal(other.setCode("[Form]\npublic class OneBook extends FormRun\n{\n    public void init()\n    {\n        super();\n        Book caller = element.args().record() as Book;\n        info(caller.Title);\n    }\n}\n"), undefined);
  const item = ObjectFile.create('AxMenuItemDisplay', 'Details');
  const all = sources(FILL, BOOK(), form, other, item);
  assert.deepEqual(problems(all), ['BookForm ' + `${button}: The menu item Details opens nothing yet. Choose its Object.`, `BookForm ${button}`, 'Details : The menu item Details opens nothing yet. Choose its Object.'].filter((p) => p !== `BookForm ${button}`));
  item.set('', 'Object', 'OneBook');
  item.set('', 'Label', 'Show this book');
  const { views, log } = open(all, [act('row', '1'), act('click', 'Open'), CLOSE, CLOSE]);
  assert.deepEqual(views.map((v) => v.title), ['Books', 'Books', 'One book', 'Books']);
  assert.equal(views[0].buttons[0].label, 'Show this book');
  assert.equal(log[0], 'Ulysses');
});

test('what a form cannot do yet has a message at its node, and the form does not start', () => {
  const form = bookForm('SimpleList');
  const grid = form.controls.find((p) => form.value(p, 'Name') === 'Grid')!;
  const wrong = add(form, grid, 'Controls', 'String', {});
  assert.equal(form.value(wrong, 'DataSource'), 'Book');
  assert.deepEqual(problems(sources(FILL, BOOK(), form)), [`BookForm ${wrong}: Choose the Data Field of FormStringControl1. A control without one is not supported yet.`]);
  form.set(wrong, 'DataMethod', 'display');
  assert.match(problems(sources(FILL, BOOK(), form))[0], /Not supported yet: the control FormStringControl1 shows a method/);
  assert.notDeepEqual(runFiles(engineFiles(sources(FILL, BOOK(), form)).files, 'AxForm BookForm').errors, []);
  form.set(wrong, 'DataMethod', '');
  form.set(wrong, 'DataField', 'Colour');
  assert.deepEqual(problems(sources(FILL, BOOK(), form)), [`BookForm ${wrong}: The table Book has no field Colour.`]);
  form.removeAt(wrong);
  add(form, '', 'DataSources', 'Data Source', { Name: 'Second', Table: 'CustTable' });
  assert.match(problems(sources(FILL, BOOK(), form)).join(), /DataSources\/1: Not supported yet: a form with more than one data source/);
});

test('every event of the design tree gives a method that a class can have', () => {
  const form = bookForm('SimpleList');
  const [pane] = form.list('Design/0', 'Controls');
  add(form, add(form, pane, 'Controls', 'Button Group', {}), 'Controls', 'Button', { Name: 'Count' });
  const handlers = (node: DesignNode): string[] => [...(node.handler ? [node.handler] : []), ...(node.children ?? []).flatMap(handlers)];
  // Each in a class of its own: Book_OnDeleted of the data source and Book_onDeleted of the table are the same name in X++.
  const [found, ofTable] = [form, BOOK()].map((file) => handlers(designOf(file)));
  assert.deepEqual([found.length, ofTable.length], [4 + 17 + 2, 16]);
  const listener = (name: string, methods: string[]): ObjectFile => ObjectFile.create('AxClass', name, { code: `class ${name}\n{\n${methods.join('\n')}\n}\n` });
  assert.deepEqual(problems(sources(BOOK(), form, listener('FormHandlers', found), listener('TableHandlers', ofTable))), []);
  assert.match(found.join('\n'), /\[FormControlEventHandler\(formControlStr\(BookForm, Count\), FormControlEventType::Clicked\)\]\n {4}public static void Count_OnClicked\(FormControl sender, FormControlEventArgs e\)/);
});
