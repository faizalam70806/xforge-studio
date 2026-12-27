// Chain of Command and event handlers for forms.
// Sources: https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/extensibility/method-wrapping-coc
// and https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/extensibility/customize-model-elements-extensions

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { writeFormFile } from '../src/engine/forms.ts';
import { compile } from '../src/engine/engine.ts';
import type { Answer } from '../src/engine/library/dialogs.ts';
import { writeTableFile } from '../src/engine/tables.ts';
import { run, type Run } from './helpers.ts';

const FRUIT = writeTableFile('public class Fruit extends common\n{\n}\n', {
  label: 'Fruit', type: 'Regular', company: true, created: false, modified: false, relations: [], deletes: [],
  fields: [{ name: 'Id', type: 'str 10', label: '', mandatory: false }, { name: 'Price', type: 'real', label: '', mandatory: false }], indexes: [],
});
const FORM = (inside = ''): string => writeFormFile(`[Form]\npublic class Fruits extends FormRun\n{\n    int total;\n${inside}\n}\n`, {
  caption: 'Fruits', table: 'Fruit', edit: true, create: true, delete: true, fields: [{ name: 'Id', label: '', edit: true }, { name: 'Price', label: '', edit: true }], buttons: [{ name: 'Raise', text: 'Raise' }],
});
const START = `Fruit fruit;
ttsbegin;
fruit.Id = "APP"; fruit.Price = 2; fruit.insert();
fruit.clear(); fruit.Id = "PEA"; fruit.Price = 3; fruit.insert();
ttscommit;
Args args = new Args();
args.name(formStr(Fruits));
FormRun form = classFactory.formRunClass(args);
form.init();
form.run();
form.wait();`;
const act = (button: string, ...values: string[]): Answer => ({ button, values });
const CLOSE = act('close');
const go = (files: Record<string, string>, answers: Answer[] = [CLOSE], form = FORM()): Run => run(START, { 'Fruit.table': FRUIT, 'Fruits.form': form, ...files }, {}, [...answers]);
/** Everything that Build says. An extension that belongs to nothing is no part of the program. */
const messages = (files: Record<string, string>, form = FORM()): string =>
  compile(Object.entries({ 'Fruit.table': FRUIT, 'Fruits.form': form, ...files }).map(([file, text]) => ({ id: file, name: file.split('.')[0], text, kind: file.endsWith('.table') ? 'table' : file.endsWith('.form') ? 'form' : 'class' }) as const)).diagnostics.map((d) => d.message).join('\n');

test('an extension wraps the methods of a form, and next is what the form does itself', () => {
  const files = {
    'Fruits_Extension.xpp': `[ExtensionOf(formStr(Fruits))]
final class Fruits_Extension
{
    public void init()
    {
        info("before init");
        next init();
        info(strFmt("after init: %1", element.name()));
    }

    public void close()
    {
        next close();
        info("closed");
    }
}`,
  };
  const r = go(files, [CLOSE], FORM('    public void init()\n    {\n        info("init of the form");\n        super();\n    }'));
  assert.deepEqual([r.errors, r.failure], [[], undefined]);
  assert.deepEqual(r.log, ['before init', 'init of the form', 'after init: Fruits', 'closed']);
  assert.deepEqual(go(files).log, ['before init', 'after init: Fruits', 'closed']);
});

test('an extension wraps the methods of a data source and of a button, also when the form has no code for them', () => {
  const files = {
    'FruitsFruit_Extension.xpp': `[ExtensionOf(formDataSourceStr(Fruits, Fruit))]
final class FruitsFruit_Extension
{
    public int active()
    {
        int ret = next active();
        Fruit fruit = this.cursor() as Fruit;
        info(strFmt("active: %1 %2", fruit.Id, element.Fruit.Price));
        return ret;
    }
}`,
    'FruitsRaise_Extension.xpp': `[ExtensionOf(formControlStr(Fruits, Raise))]
final class FruitsRaise_Extension
{
    public void clicked()
    {
        info("before clicked");
        next clicked();
        info(this.name());
    }
}`,
  };
  const answers = [act('row', '1'), act('click', 'Raise'), CLOSE];
  const plain = go(files, answers);
  assert.deepEqual([plain.errors, plain.failure], [[], undefined]);
  assert.deepEqual(plain.log, ['active: APP 2.00', 'active: PEA 3.00', 'before clicked', 'Raise']);
  const own = go(files, answers, FORM('    [DataSource]\n    class Fruit\n    {\n        public int active()\n        {\n            info("active of the form");\n            return super();\n        }\n    }\n    [Control("Button")]\n    class Raise\n    {\n        public void clicked()\n        {\n            super();\n            info("clicked of the form");\n        }\n    }'));
  assert.deepEqual([own.errors, own.failure], [[], undefined]);
  assert.deepEqual(own.log, ['active of the form', 'active: APP 2.00', 'active of the form', 'active: PEA 3.00', 'before clicked', 'clicked of the form', 'Raise']);
});

test('what is wrong with an extension of a form has a message', () => {
  const wrong = (target: string, inside = '', form?: string): string => messages({ 'My_Extension.xpp': `[ExtensionOf(${target})]\nfinal class My_Extension\n{\n${inside}\n}` }, form);
  assert.match(wrong('formStr(Vegetables)'), /form Vegetables/);
  assert.match(wrong('classStr(Fruits)'), /Use formStr\(Fruits\)/);
  assert.match(wrong('formDataSourceStr(Fruits, Raise)'), /The form Fruits has no data source Raise/);
  assert.match(wrong('formControlStr(Fruits, Lower)'), /The form Fruits has no button Lower/);
  assert.match(wrong('formDataFieldStr(Fruits, Fruit, Id)'), /Not supported yet/);
  assert.match(wrong('formStr(Fruits)', '    public void init()\n    {\n    }'), /must call next init/);
  assert.match(wrong('formDataSourceStr(Fruits, Fruit)', '    public void mine()\n    {\n        next mine();\n    }', FORM('    [DataSource]\n    class Fruit\n    {\n        public void mine()\n        {\n        }\n    }')), /Not supported yet: an extension of Fruits\.Fruit\.mine/);
});

const HANDLERS = `public class FruitHandlers
{
    [FormEventHandler(formStr(Fruits), FormEventType::Initialized)]
    public static void Fruits_OnInitialized(FormRun sender, FormEventArgs e)
    {
        info(strFmt("initialized %1", sender.name()));
    }

    [FormDataSourceEventHandler(formDataSourceStr(Fruits, Fruit), FormDataSourceEventType::Activated)]
    public static void Fruit_OnActivated(FormDataSource sender, FormDataSourceEventArgs e)
    {
        Fruit fruit = sender.cursor() as Fruit;
        info(strFmt("activated %1", fruit.Id));
    }

    [FormDataSourceEventHandler(formDataSourceStr(Fruits, Fruit), FormDataSourceEventType::ValidatingWrite)]
    public static void Fruit_OnValidatingWrite(FormDataSource sender, FormDataSourceEventArgs e)
    {
        FormDataSourceCancelEventArgs args = e as FormDataSourceCancelEventArgs;
        Fruit fruit = sender.cursor() as Fruit;
        if (fruit.Price > 100)
        {
            warning("Too expensive");
            args.cancel(true);
        }
    }

    [FormControlEventHandler(formControlStr(Fruits, Raise), FormControlEventType::Clicked)]
    public static void Raise_OnClicked(FormControl sender, FormControlEventArgs e)
    {
        Fruit fruit = sender.formRun().dataSource(formDataSourceStr(Fruits, Fruit)).cursor() as Fruit;
        info(strFmt("%1 %2", formControlStr(Fruits, Raise), fruit.Id));
    }
}`;

test('event handlers of a form, its data source and its buttons run', () => {
  const r = go({ 'FruitHandlers.xpp': HANDLERS }, [act('row', '1'), act('click', 'Raise'), act('edit', 'Price', '200'), act('save'), act('undo'), CLOSE]);
  assert.deepEqual([r.errors, r.failure], [[], undefined]);
  assert.deepEqual(r.log.slice(0, 5), ['initialized Fruits', 'activated APP', 'activated PEA', 'Raise PEA', 'Too expensive']);
  // Nobody has saved the row that the handler refuses.
  assert.equal(r.views[4].isChanged, true);
});

test('what is wrong with an event handler of a form has a message', () => {
  const wrong = (from: string, to: string): string => messages({ 'FruitHandlers.xpp': HANDLERS.replace(from, to) });
  assert.match(wrong('FormControlEventType::Clicked', 'FormControlEventType::GotFocus'), /Not supported yet: FormControlEventType::GotFocus/);
  assert.match(wrong('formControlStr(Fruits, Raise)', 'formControlStr(Fruits, Lower)'), /has no button Lower/);
  assert.match(wrong('formStr(Fruits), FormEventType', 'formStr(Trees), FormEventType'), /The form Trees does not exist/);
  assert.match(wrong('public static void Raise_OnClicked', 'public void Raise_OnClicked'), /must be static/);
});
