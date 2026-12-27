// The objects of the first program in Studio, made with the same steps as in the window.

import assert from 'node:assert/strict';
import { ObjectFile, type Path } from '../src/studio/object-file.ts';

/** Adds an entry the way the menu does. */
export function add(file: ObjectFile, path: Path, tag: string, label: string, values: Record<string, string>): Path {
  const kind = file.shapeOf(path)!.lists.find((l) => l.tag === tag)!.news.find((n) => n.label === label)!;
  const own = file.addTo(path, tag, kind);
  for (const [property, value] of Object.entries(values)) file.set(own, property, value);
  return own;
}

interface Relation {
  to: string;
  /** Mine to its. A number or an element stands for a fixed value. */
  on: Record<string, string>;
  OnDelete?: string;
  Validate?: string;
  name?: string;
}

/** A table with fields such as { Name: "String Description" } and its relations. */
export function table(name: string, fields: Record<string, string>, relations: Relation[] = [], code?: string): ObjectFile {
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

export const TABLE_CODE = `public class CustLoanTable extends common
{
    public static CustLoanTable find(CustLoanId _loanId, boolean _forUpdate = false)
    {
        CustLoanTable custLoanTable;

        custLoanTable.selectForUpdate(_forUpdate);

        select firstonly custLoanTable
            where custLoanTable.LoanId == _loanId;

        return custLoanTable;
    }

    public static boolean exist(CustLoanId _loanId)
    {
        return CustLoanTable::find(_loanId).RecId != 0;
    }

}
`;

export const CLASS_CODE = `internal final class CustLoanDemo
{
    public static void main(Args _args)
    {
        CustLoanTable custLoanTable;

        ttsbegin;
        delete_from custLoanTable;
        CustLoanDemo::add('L-001', 'US-001', CustLoanStatus::Open);
        CustLoanDemo::add('L-002', 'US-002', CustLoanStatus::Returned);
        ttscommit;

        while select custLoanTable order by LoanId
        {
            info(strFmt('%1: %2, %3', custLoanTable.LoanId, custLoanTable.CustAccount, custLoanTable.Status));
        }

        info(strFmt('L-001 exists: %1', CustLoanTable::exist('L-001')));
    }

    private static void add(CustLoanId _loanId, CustAccount _custAccount, CustLoanStatus _status)
    {
        CustLoanTable custLoanTable;

        custLoanTable.LoanId = _loanId;
        custLoanTable.CustAccount = _custAccount;
        custLoanTable.LoanDate = 24\\12\\2026;
        custLoanTable.Status = _status;
        custLoanTable.insert();
    }

}
`;

export function loanObjects(): { id: ObjectFile; status: ObjectFile; table: ObjectFile; demo: ObjectFile } {
  const id = ObjectFile.create('AxEdt', 'CustLoanId', { type: 'AxEdtString' });
  id.set('', 'StringSize', '20');
  id.set('', 'Label', 'Loan');

  const status = ObjectFile.create('AxEnum', 'CustLoanStatus');
  add(status, '', 'EnumValues', 'Element', { Name: 'Open', Label: 'Open' });
  const returned = add(status, '', 'EnumValues', 'Element', { Name: 'Returned', Label: 'Returned' });
  status.set(returned, 'Value', '1');

  const table = ObjectFile.create('AxTable', 'CustLoanTable');
  add(table, '', 'Fields', 'String', { Name: 'LoanId', ExtendedDataType: 'CustLoanId', Mandatory: 'Yes' });
  add(table, '', 'Fields', 'String', { Name: 'CustAccount', ExtendedDataType: 'CustAccount' });
  add(table, '', 'Fields', 'Date', { Name: 'LoanDate', ExtendedDataType: 'TransDate' });
  add(table, '', 'Fields', 'Enum', { Name: 'Status', EnumType: 'CustLoanStatus' });
  const index = add(table, '', 'Indexes', 'Index', { Name: 'LoanIdx', AllowDuplicates: 'No', AlternateKey: 'Yes' });
  add(table, index, 'Fields', 'Field', { DataField: 'LoanId' });
  const relation = add(table, '', 'Relations', 'Relation', { Name: 'CustTable', RelatedTable: 'CustTable', Cardinality: 'ZeroMore', RelatedTableCardinality: 'ZeroOne', RelationshipType: 'Association' });
  add(table, relation, 'Constraints', 'Normal', { Field: 'CustAccount', Name: 'CustAccount', RelatedField: 'AccountNum' });
  table.setCode(TABLE_CODE);

  const demo = ObjectFile.create('AxClass', 'CustLoanDemo', { code: CLASS_CODE });
  return { id, status, table, demo };
}
