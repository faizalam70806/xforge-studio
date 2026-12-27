// Relations and delete actions of the tables of Studio, from the XML to the running program.
// Sources: https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/dev-ref/application-explorer-aot-properties (Validate, On Delete)
// and https://learn.microsoft.com/en-us/previous-versions/dynamicsax-2012/developer/how-to-create-delete-actions

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compile } from '../src/engine/engine.ts';
import { practiceData } from '../src/engine/practice/rows.ts';
import { engineFiles, problemsOf, type Problem, type Source } from '../src/studio/engine-files.ts';
import { ObjectFile } from '../src/studio/object-file.ts';
import { runFiles } from './helpers.ts';
import { add } from './studio-helpers.ts';

interface Relation {
  to: string;
  /** Mine to its. A number or an element stands for a fixed value. */
  on: Record<string, string>;
  OnDelete?: string;
  Validate?: string;
  name?: string;
}

function table(name: string, fields: Record<string, string>, relations: Relation[] = [], code?: string): ObjectFile {
  const file = ObjectFile.create('AxTable', name);
  for (const [field, kind] of Object.entries(fields)) {
    const [label, more] = kind.split(' ');
    add(file, '', 'Fields', label, { Name: field, ...(more ? { [label === 'Enum' ? 'EnumType' : 'ExtendedDataType']: more } : {}) });
  }
  for (const r of relations) {
    const path = add(file, '', 'Relations', 'Relation', { Name: r.name ?? r.to, RelatedTable: r.to, ...(r.OnDelete ? { OnDelete: r.OnDelete } : {}), ...(r.Validate ? { Validate: r.Validate } : {}) });
    for (const [mine, its] of Object.entries(r.on)) {
      if (/^\d|::/.test(its)) add(file, path, 'Constraints', 'Fixed', { Field: mine, [/^\d/.test(its) ? 'Value' : 'ValueStr']: its });
      else if (/^\d|::/.test(mine)) add(file, path, 'Constraints', 'Related Fixed', { RelatedField: its, [/^\d/.test(mine) ? 'Value' : 'ValueStr']: mine });
      else add(file, path, 'Constraints', 'Normal', { Field: mine, RelatedField: its });
    }
  }
  if (code) assert.equal(file.setCode(`public class ${name} extends common\n{\n${code}\n}\n`), undefined);
  return file;
}

const job = (body: string): ObjectFile => ObjectFile.create('AxClass', 'Demo', { code: `class Demo\n{\n    public static void main(Args _args)\n    {\n${body}\n    }\n}\n` });
const sources = (files: ObjectFile[]): Source[] => files.map((file) => ({ id: `id of ${file.name}`, name: file.name, file }));

function run(tables: ObjectFile[], body: string): { log: string[]; errors: string[] } {
  const { log, errors, failure } = runFiles(engineFiles(sources([job(body), ...tables])).files, 'id of Demo', {}, [], { data: practiceData() });
  return { log, errors: failure ? [...errors, failure.message] : errors };
}

function problems(...files: ObjectFile[]): string[] {
  const all = sources(files);
  const { files: engine, problems: own } = engineFiles(all);
  return [...own, ...problemsOf(compile(engine).diagnostics, engine, all)].map(({ id, path, line, message }: Problem) => `${id.slice(6)} ${path ?? `line ${line}`}: ${message}`);
}

const LOAN = { LoanId: 'String', CustAccount: 'String CustAccount' };
const LOANS = `        Loan loan;
        LoanLine loanLine;
        LoanNote loanNote;
        int i, j;
        ttsbegin;
        for (i = 1; i <= 2; i++)
        {
            loan.clear();
            loan.LoanId = strFmt('L%1', i);
            loan.insert();
            for (j = 1; j <= 2; j++)
            {
                loanLine.clear();
                loanLine.LoanId = loan.LoanId;
                loanLine.LineId = strFmt('%1-%2', loan.LoanId, j);
                loanLine.insert();
                loanNote.clear();
                loanNote.LineRecId = loanLine.RecId;
                loanNote.insert();
            }
        }
        ttscommit;
`;
const COUNT = `
        info(strFmt('%1 loans, %2 lines, %3 notes', (select count(RecId) from loan).RecId, (select count(RecId) from loanLine).RecId, (select count(RecId) from loanNote).RecId));`;

/** Loans with lines, and lines with notes. */
const three = (line: string, note = line, lineCode?: string): ObjectFile[] => [
  table('Loan', LOAN),
  table('LoanLine', { LoanId: 'String', LineId: 'String' }, [{ to: 'Loan', on: { LoanId: 'LoanId' }, OnDelete: line }], lineCode),
  table('LoanNote', { LineRecId: 'Int64' }, [{ to: 'LoanLine', on: { LineRecId: 'RecId' }, OnDelete: note }]),
];

test('validateField and validateWrite ask the related table, insert does not', () => {
  const loan = table('Loan', LOAN, [{ to: 'CustTable', on: { CustAccount: 'AccountNum' } }]);
  const { log, errors } = run([loan], `        CustTable custTable;
        Loan loan;
        select firstonly custTable;
        loan.CustAccount = custTable.AccountNum;
        info(strFmt('%1 %2', loan.validateField(fieldNum(Loan, CustAccount)), loan.validateWrite()));
        loan.CustAccount = 'nobody';
        info(strFmt('%1 %2', loan.validateField(fieldNum(Loan, CustAccount)), loan.validateField(fieldNum(Loan, LoanId))));
        info(strFmt('%1', loan.validateWrite()));
        loan.insert();
        info(strFmt('%1', loan.RecId != 0));
        loan.CustAccount = '';
        info(strFmt('%1 %2', loan.validateField(fieldNum(Loan, CustAccount)), loan.validateWrite()));`);
  assert.deepEqual(errors, []);
  assert.deepEqual(log, ['true true', 'The table CustTable has no record for CustAccount nobody.', 'false true', 'The table CustTable has no record for CustAccount nobody.', 'false', 'true', 'true true']);
});

test('without Validate nobody asks', () => {
  const loan = table('Loan', LOAN, [{ to: 'CustTable', on: { CustAccount: 'AccountNum' }, Validate: 'No' }]);
  assert.deepEqual(run([loan], `        Loan loan;\n        loan.CustAccount = 'nobody';\n        info(strFmt('%1', loan.validateWrite()));`), { log: ['true'], errors: [] });
});

test('a relation with fixed values counts only for them', () => {
  const kind = ObjectFile.create('AxEnum', 'LoanKind');
  add(kind, '', 'EnumValues', 'Element', { Name: 'Cust' });
  kind.set(add(kind, '', 'EnumValues', 'Element', { Name: 'Vend' }), 'Value', '1');
  const loan = table('Loan', { Kind: 'Enum LoanKind', Account: 'String CustAccount', Item: 'String CustAccount' }, [
    { name: 'Cust', to: 'CustTable', on: { Kind: 'LoanKind::Cust', Account: 'AccountNum' } },
    { name: 'Vend', to: 'VendTable', on: { Kind: '1', Account: 'AccountNum' } },
    { name: 'Rent', to: 'Item', on: { 'NoYes::Yes': 'IsForRent', Item: 'ItemId' } },
  ]);
  const item = table('Item', { ItemId: 'String CustAccount', IsForRent: 'Enum NoYes' });
  const { log, errors } = run([kind, loan, item], `        Loan loan;
        Item item;
        custTable.AccountNum = 'US-9';
        custTable.insert();
        loan.Account = custTable.AccountNum;
        loan.Kind = LoanKind::Cust;
        info(strFmt('%1', loan.validateWrite()));
        loan.Kind = LoanKind::Vend;
        info(strFmt('%1', loan.validateWrite()));
        item.ItemId = 'Drill';
        item.insert();
        loan.clear();
        loan.Item = 'drill';
        info(strFmt('%1', loan.validateField(fieldNum(Loan, Item))));
        ttsbegin;
        select forupdate item;
        item.IsForRent = NoYes::Yes;
        item.update();
        ttscommit;
        info(strFmt('%1', loan.validateField(fieldNum(Loan, Item))));`.replace('        Item item;', '        Item item;\n        CustTable custTable;'));
  assert.deepEqual(errors, []);
  assert.deepEqual(log, ['true', 'The table VendTable has no record for Account US-9.', 'false', 'The table Item has no record for Item drill.', 'false', 'true']);
});

test('each company has its own related rows', () => {
  const group = table('LoanGroup', { GroupId: 'String' });
  const loan = table('Loan', { GroupId: 'String' }, [{ to: 'LoanGroup', on: { GroupId: 'GroupId' }, OnDelete: 'Restricted' }]);
  const { log, errors } = run([group, loan], `        LoanGroup loanGroup;
        Loan loan;
        changecompany('usmf')
        {
            loanGroup = null;
            loanGroup.GroupId = 'A';
            loanGroup.insert();
            loan = null;
            loan.GroupId = 'A';
            info(strFmt('%1', loan.validateWrite()));
            loan.insert();
        }
        changecompany('dat')
        {
            loan = null;
            loan.GroupId = 'A';
            info(strFmt('%1', loan.validateWrite()));
            loanGroup = null;
            loanGroup.GroupId = 'A';
            loanGroup.insert();
            info(strFmt('%1', loanGroup.validateDelete()));
        }`);
  assert.deepEqual(errors, []);
  assert.deepEqual(log, ['true', 'The table LoanGroup has no record for GroupId A.', 'false', 'true']);
});

test('Restricted makes validateDelete false, and delete alone does not look', () => {
  const { log, errors } = run(three('Restricted'), `${LOANS}
        ttsbegin;
        select firstonly forupdate loan;
        info(strFmt('%1', loan.validateDelete()));
        loan.delete();
        select firstonly loan;
        ttscommit;${COUNT}`);
  assert.deepEqual(errors, []);
  assert.deepEqual(log, ['This record of Loan cannot be deleted. 2 records of LoanLine belong to it.', 'false', '1 loans, 4 lines, 4 notes']);
});

test('Cascade deletes down to the last table, through the methods delete on the way', () => {
  const code = `    public void delete()\n    {\n        info(strFmt('line %1', this.LineId));\n        super();\n    }`;
  for (const statement of ['select firstonly forupdate loan;\n        loan.delete();', 'select firstonly forupdate loan;\n        loan.doDelete();', "delete_from loan where loan.LoanId == 'L1';"]) {
    const { log, errors } = run(three('Cascade', 'Cascade', code), `${LOANS}\n        ttsbegin;\n        ${statement}\n        ttscommit;${COUNT}`);
    assert.deepEqual(errors, [], statement);
    assert.deepEqual(log, ['line L1-1', 'line L1-2', '1 loans, 2 lines, 2 notes'], statement);
  }
});

test('delete_from with a cascade needs no transaction, and an error takes all of it back', () => {
  assert.deepEqual(run(three('Cascade'), `${LOANS}\n        delete_from loan;\n        info(strFmt('%1', appl.ttsLevel()));${COUNT}`), { log: ['0', '0 loans, 0 lines, 0 notes'], errors: [] });
  const code = `    public void delete()\n    {\n        super();\n        if (this.LineId == 'L2-1')\n        {\n            throw error('not this one');\n        }\n    }`;
  const { log } = run(three('Cascade', 'Cascade', code), `${LOANS}\n        try\n        {\n            delete_from loan;\n        }\n        catch\n        {\n            info(strFmt('%1', appl.ttsLevel()));\n        }${COUNT}`);
  assert.deepEqual(log, ['not this one', '0', '2 loans, 4 lines, 4 notes']);
});

test('skipDeleteActions leaves the related rows alone', () => {
  assert.deepEqual(run(three('Cascade'), `${LOANS}\n        loan.skipDeleteActions(true);\n        delete_from loan;${COUNT}`), { log: ['0 loans, 4 lines, 4 notes'], errors: [] });
});

test('CascadeRestricted holds the row itself, but goes along with a cascade from above', () => {
  const { log, errors } = run(three('Cascade', 'CascadeRestricted'), `${LOANS}
        ttsbegin;
        select firstonly forupdate loanLine;
        info(strFmt('%1', loanLine.validateDelete()));
        select firstonly forupdate loan;
        info(strFmt('%1', loan.validateDelete()));
        loan.delete();
        ttscommit;${COUNT}`);
  assert.deepEqual(errors, []);
  assert.deepEqual(log, ['This record of LoanLine cannot be deleted. A record of LoanNote belongs to it.', 'false', 'true', '1 loans, 2 lines, 2 notes']);
  // Microsoft's page does not say clearly what delete alone does then.
  assert.match(run(three('CascadeRestricted'), `${LOANS}\n        ttsbegin;\n        select firstonly forupdate loan;\n        loan.delete();\n        ttscommit;`).errors.join(), /Not supported yet: delete of a record that others belong to with Cascade\+Restricted/);
  // Nor what a cascade does with a row that others hold with Restricted.
  assert.match(run(three('Cascade', 'Restricted'), `${LOANS}\n        ttsbegin;\n        select firstonly forupdate loan;\n        loan.delete();\n        ttscommit;`).errors.join(), /Not supported yet: a cascade from Loan to LoanLine, where records of LoanNote hold it/);
});

test('rows of one table that belong to each other go together, also in a circle', () => {
  const part = table('Part', { PartId: 'String', Above: 'String' }, [{ to: 'Part', on: { Above: 'PartId' }, OnDelete: 'Cascade' }]);
  const { log, errors } = run([part], `        Part part;
        ttsbegin;
        part.PartId = 'A'; part.Above = 'C'; part.insert();
        part.clear(); part.PartId = 'B'; part.Above = 'A'; part.insert();
        part.clear(); part.PartId = 'C'; part.Above = 'B'; part.insert();
        part.clear(); part.PartId = 'D'; part.Above = 'D'; part.insert();
        select forupdate part where part.PartId == 'B';
        part.delete();
        ttscommit;
        while select part
        {
            info(part.PartId);
        }`);
  assert.deepEqual(errors, []);
  assert.deepEqual(log, ['D']);
});

test('a relation to a base table counts for the tables that extend it', () => {
  const vehicle = table('Vehicle', { PlateId: 'String', InstanceRelationType: 'Int64' });
  vehicle.set('', 'SupportInheritance', 'Yes');
  vehicle.set('', 'InstanceRelationType', 'InstanceRelationType');
  const car = table('Car', { Doors: 'Integer' });
  car.set('', 'Extends', 'Vehicle');
  const booking = table('Booking', { PlateId: 'String' }, [{ to: 'Vehicle', on: { PlateId: 'PlateId' }, OnDelete: 'Cascade' }]);
  assert.deepEqual(run([vehicle, car, booking], `        Car car;
        Vehicle vehicle;
        Booking booking;
        ttsbegin;
        car.PlateId = 'A1'; car.insert();
        car.clear(); car.PlateId = 'B2'; car.insert();
        booking.PlateId = 'A1';
        info(strFmt('%1', booking.validateWrite()));
        booking.insert();
        booking.clear(); booking.PlateId = 'B2'; booking.insert();
        select forupdate car where car.PlateId == 'A1';
        car.delete();
        info(strFmt('%1', (select count(RecId) from booking).RecId));
        delete_from vehicle;
        info(strFmt('%1', (select count(RecId) from booking).RecId));
        ttscommit;`), { log: ['true', '1', '0'], errors: [] });
});

test('the node Delete Actions does the same from the other side, also with handlers', () => {
  const [loan, line, note] = three('None');
  const action = add(loan, '', 'DeleteActions', 'Delete Action', { DeleteAction: 'Cascade', Relation: 'Loan', Table: 'LoanLine' });
  assert.equal(loan.value(action, 'Name'), 'DeleteAction1');
  assert.match(loan.xml, /<AxTableDeleteAction>\s*<Name>DeleteAction1<\/Name>\s*<DeleteAction>Cascade<\/DeleteAction>\s*<Relation>Loan<\/Relation>\s*<Table>LoanLine<\/Table>/);
  add(line, '', 'DeleteActions', 'Delete Action', { DeleteAction: 'Cascade', Table: 'LoanNote' });
  const handler = ObjectFile.create('AxClass', 'Handler', { code: `class Handler\n{\n    [DataEventHandler(tableStr(LoanLine), DataEventType::Deleting)]\n    public static void onDeleting(Common _sender, DataEventArgs _e)\n    {\n        LoanLine loanLine = _sender as LoanLine;\n        info(loanLine.LineId);\n    }\n}\n` });
  assert.deepEqual(run([loan, line, note, handler], `${LOANS}\n        delete_from loan where loan.LoanId == 'L2';${COUNT}`), { log: ['L2-1', 'L2-2', '1 loans, 2 lines, 2 notes'], errors: [] });
});

test('Build says what is wrong with a relation or a delete action, and at which node', () => {
  const loan = table('Loan', { ...LOAN, Amount: 'Real', Kind: 'Enum NoYes' }, [
    { name: 'A', to: 'NoTable', on: { LoanId: 'X' } },
    { name: 'B', to: 'CustTable', on: { LoanId: 'AccountNum', Nothing: 'AccountNum' } },
    { name: 'C', to: 'CustTable', on: { LoanId: 'AccountNum', Amount: 'AccountNum' } },
    { name: 'D', to: 'CustTable', on: { Kind: 'NoYes::Maybe', CustAccount: 'AccountNum' } },
    { name: 'E', to: 'CustTable', on: { Kind: '1' } },
    { name: 'E2', to: 'CustTable', on: { LoanId: 'AccountNum' } },
  ]);
  add(loan, '', 'Relations', 'Relation', { Name: 'F' });
  add(loan, add(loan, '', 'Relations', 'Relation', { Name: 'G', RelatedTable: 'CustTable' }), 'Constraints', 'Normal', { Field: 'LoanId' });
  add(loan, '', 'DeleteActions', 'Delete Action', { Name: 'None', Table: 'CustGroup' });
  add(loan, '', 'DeleteActions', 'Delete Action', { Name: 'One', DeleteAction: 'Cascade', Table: 'CustGroup' });
  add(loan, '', 'DeleteActions', 'Delete Action', { Name: 'Two', DeleteAction: 'Cascade' });
  add(loan, '', 'DeleteActions', 'Delete Action', { Name: 'Three', DeleteAction: 'Cascade', Table: 'LoanLine', Relation: 'Other' });
  const line = table('LoanLine', { LoanId: 'String' }, [{ to: 'Loan', on: { LoanId: 'LoanId' } }]);
  // Studio itself does not let two relations have the same name.
  assert.throws(() => loan.set('Relations/5', 'Name', 'E'), /There is a relation with the name E already/);
  const same = ObjectFile.read(loan.xml.replace('<Name>E2</Name>', '<Name>E</Name>'))!;
  assert.deepEqual(problems(same, line), [
    'Loan Relations/6: The relation F needs its Related Table.',
    'Loan Relations/7/Constraints/0: Choose the Related Field of CustTable for this condition of the relation G.',
    'Loan DeleteActions/2: The delete action Two needs its Table.',
    'Loan Relations/0: The table NoTable does not exist in this project. If it belongs to Dynamics 365, it is not supported yet.',
    'Loan Relations/1/Constraints/1: The table Loan has no field Nothing.',
    'Loan Relations/2/Constraints/1: Loan.Amount has the type real, but CustTable.AccountNum has the type str 20. Both need the same one.',
    'Loan Relations/3/Constraints/0: Kind has the type NoYes, and NoYes::Maybe is no value for it. Write a number, or an element such as NoYes::No.',
    'Loan Relations/4: The relation E needs a condition of the kind Normal: a field of Loan and one of CustTable that have the same value.',
    'Loan Relations/5: There are two relations with the name E.',
    'Loan DeleteActions/1: The table CustGroup has no relation to Loan, so nobody knows which of its rows belong to a deleted one.',
    'Loan DeleteActions/3: The table LoanLine has no relation Other to Loan.',
  ]);
});

test('a table file without relations is the same as ever', () => {
  const [file] = engineFiles(sources([table('Loan', LOAN)])).files;
  assert.match(file.text, /"indexes":\[\n\]\}\n\*\/\n$/);
});
