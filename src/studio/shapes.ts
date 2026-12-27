// What an object of F&O is made of: its nodes, their properties and the order in which the file has them.
// The names and the order come from real object files (tests/studio-roundtrip.test.ts reads all of them).

import { FORM_SHAPES } from './form-shapes.ts';
import { QUERY_SHAPES } from './query-shapes.ts';
import { SECURITY_SHAPES } from './security.ts';

/** How somebody gives a value. The kinds with a name offer what the solution has. */
export type Input = 'name' | 'text' | 'number' | 'yes' | 'true' | 'edt' | 'enum' | 'table' | 'field' | 'index' | 'relatedField' | 'relatedIndex' | 'relationToThis' | 'dataSource' | 'dataField' | 'parentControl' | 'control' | 'queryField' | 'queryRelation' | 'duty' | 'privilege' | 'form' | 'menuItem' | string[];

export interface Property {
  tag: string;
  input: Input;
  /** One plain sentence. */
  help: string;
  /** The file leaves this value out. */
  standard?: string;
  /** The engine does something with it. */
  works?: true;
  /** Only for these values of i:type. */
  types?: string[];
}

export interface New {
  label: string;
  /** What the first one is called: Field1. */
  name: string;
  type?: string;
  /** Values that a new one starts with. */
  start?: Record<string, string>;
}

export interface List {
  tag: string;
  title: string;
  help: string;
  /** The element for one entry, when this program knows it. */
  item?: string;
  /** The entries belong to no namespace, but the element around them does. */
  isApart?: true;
  news: New[];
}

export interface Shape {
  /** What people call it. */
  what: string;
  /** The property that names it in the tree. */
  title: string;
  properties: Property[];
  lists: List[];
  /** The entries of the only list stand directly below it. */
  isDirect?: true;
  /** Lists that a new entry has too, although Studio only keeps them. */
  empty?: string[];
  /** What is inside belongs to no namespace, but the element itself does. */
  isApart?: true;
  /** All elements that can be inside, in the order of the file. */
  order: string[];
}

const YES = 'yes';
const name = (what: string): Property => ({ tag: 'Name', input: 'name', help: `The name of the ${what}, as the code writes it.`, works: true });
const label = (help: string, works = true): Property => ({ tag: 'Label', input: 'text', help, ...(works ? { works } : {}) });
const kinds = (start: string): New[] =>
  [['String', 'String'], ['Integer', 'Int'], ['Int64', 'Int64'], ['Real', 'Real'], ['Date', 'Date'], ['UtcDateTime', 'UtcDateTime'], ['Enum', 'Enum'], ['Time', 'Time'], ['Guid', 'Guid'], ['Container', 'Container']].map(([text, type]) => ({ label: text, name: 'Field', type: start + type }));

/** What a new data type can be made of. */
export const EDT_KINDS = kinds('AxEdt').map(({ label: text, type }) => ({ label: text, type: type! }));

const TABLE: Shape = {
  what: 'table',
  title: 'Name',
  properties: [
    name('table'),
    label('The name of the table for people. DictTable gives it to a program.'),
    { tag: 'DeveloperDocumentation', input: 'text', help: 'A note for other developers about what the table is for.' },
    { tag: 'FormRef', input: 'text', help: 'The display menu item that opens when somebody follows a reference to this table.' },
    { tag: 'TableGroup', input: ['Miscellaneous', 'Parameter', 'Group', 'Main', 'Transaction', 'WorksheetHeader', 'WorksheetLine', 'Framework', 'Reference', 'Worksheet', 'TransactionHeader', 'TransactionLine', 'Staging'], standard: 'Miscellaneous', help: 'Says what kind of data the table holds, such as Main for customers and Transaction for postings.' },
    { tag: 'TitleField1', input: 'field', help: 'The first field in the title of a form that shows a row of this table.' },
    { tag: 'TitleField2', input: 'field', help: 'The second field in the title of a form that shows a row of this table.' },
    { tag: 'Abstract', input: YES, standard: 'No', help: 'Yes means that only the tables that extend this one have rows.', works: true },
    { tag: 'AllowRowVersionChangeTracking', input: YES, standard: 'No', help: 'Lets other systems find out which rows have changed since their last visit.' },
    { tag: 'CacheLookup', input: ['None', 'NotInTTS', 'Found', 'FoundAndEmpty', 'EntireTable'], standard: 'None', help: 'Says which rows the server keeps in its memory after somebody has read them.' },
    { tag: 'ClusteredIndex', input: 'index', help: 'The index that gives the order in which the database stores the rows. Here, only the SQL of Synchronize shows it.', works: true },
    { tag: 'CreateRecIdIndex', input: YES, standard: 'Yes', help: 'Yes adds an index over RecId. Here, only the SQL of Synchronize shows it.', works: true },
    { tag: 'CreatedBy', input: YES, standard: 'No', help: 'Yes keeps who has added a row. Here, Created By and Created Date Time come together.', works: true },
    { tag: 'CreatedDateTime', input: YES, standard: 'No', help: 'Yes keeps when a row was added. Here, Created By and Created Date Time come together.', works: true },
    { tag: 'CreatedTransactionId', input: YES, standard: 'No', help: 'Yes keeps the number of the transaction that has added a row.' },
    { tag: 'Extends', input: 'table', help: 'The table whose fields and methods this one has too.', works: true },
    { tag: 'InstanceRelationType', input: 'field', help: 'The field that keeps to which table of an inheritance a row belongs.', works: true },
    { tag: 'ModifiedBy', input: YES, standard: 'No', help: 'Yes keeps who has changed a row last. Here, Modified By and Modified Date Time come together.', works: true },
    { tag: 'ModifiedDateTime', input: YES, standard: 'No', help: 'Yes keeps when a row was changed last. Here, Modified By and Modified Date Time come together.', works: true },
    { tag: 'OccEnabled', input: YES, standard: 'Yes', help: 'Yes lets two people read a row for a change, and the second one to write gets an update conflict.' },
    { tag: 'PrimaryIndex', input: 'index', help: 'The unique index that other tables use to refer to a row.' },
    { tag: 'ReplacementKey', input: 'index', help: 'The unique index whose fields a form shows in place of a RecId.' },
    { tag: 'SaveDataPerCompany', input: YES, standard: 'Yes', help: 'Yes gives each company its own rows, through the field DataAreaId.', works: true },
    { tag: 'SupportInheritance', input: YES, standard: 'No', help: 'Yes lets other tables extend this one.' },
    { tag: 'TableType', input: ['Regular', 'InMemory', 'TempDB'], standard: 'Regular', help: 'Regular rows stay in the database. The rows of InMemory and TempDB belong to a variable and go away with it.', works: true },
    { tag: 'ValidTimeStateFieldType', input: ['None', 'Date', 'UtcDateTime'], standard: 'None', help: 'Date or UtcDateTime gives each row the fields ValidFrom and ValidTo, so that it counts only for a time.', works: true },
  ],
  lists: [
    { tag: 'Fields', title: 'Fields', help: 'The columns of the table.', item: 'AxTableField', news: kinds('AxTableField') },
    { tag: 'FieldGroups', title: 'Field groups', help: 'Fields that belong together. Forms, lookups and reports show a group as one block.', item: 'AxTableFieldGroup', news: [{ label: 'Field Group', name: 'Group' }] },
    // Microsoft's lessons make an index first and then set Allow Duplicates to No.
    { tag: 'Indexes', title: 'Indexes', help: 'An index finds rows faster. A unique one also keeps two rows with the same values out.', item: 'AxTableIndex', news: [{ label: 'Index', name: 'Index', start: { AllowDuplicates: 'Yes' } }] },
    { tag: 'FullTextIndexes', title: 'Full Text Indexes', help: 'An index that finds words inside of long texts. Kept in the file, no effect here.', news: [] },
    { tag: 'Relations', title: 'Relations', help: 'How a row of this table belongs to a row of another table.', item: 'AxTableRelation', news: [{ label: 'Relation', name: 'Relation' }, { label: 'Foreign Key Relation', name: 'Relation', type: 'AxTableRelationForeignKey' }] },
    { tag: 'DeleteActions', title: 'Delete Actions', help: 'What happens to the rows that belong to a deleted row. In newer tables the property On Delete of a relation says it, and this node stays empty.', item: 'AxTableDeleteAction', news: [{ label: 'Delete Action', name: 'DeleteAction' }] },
    { tag: 'StateMachines', title: 'State Machines', help: 'Which status can follow which other status. Kept in the file, no effect here.', news: [] },
    { tag: 'Mappings', title: 'Mappings', help: 'Which fields stand for the fields of a map, a common shape for several tables. Kept in the file, no effect here.', news: [] },
  ],
  order: ['Name', 'SourceCode', 'DeveloperDocumentation', 'FormRef', 'Label', 'SubscriberAccessLevel', 'TableGroup', 'TitleField1', 'TitleField2',
    'Abstract', 'AllowArchival', 'AllowChangeTracking', 'AllowRetention', 'AllowRowVersionChangeTracking', 'CacheLookup', 'ClusteredIndex', 'CreateRecIdIndex', 'CreatedBy', 'CreatedDateTime', 'CreatedTransactionId', 'Extends', 'InstanceRelationType',
    'ModifiedBy', 'ModifiedDateTime', 'OccEnabled', 'PrimaryIndex', 'ReplacementKey', 'SaveDataPerCompany', 'StorageMode', 'SupportInheritance', 'TableContents', 'TableType', 'ValidTimeStateFieldType',
    'DeleteActions', 'FieldGroups', 'Fields', 'FullTextIndexes', 'Indexes', 'Mappings', 'Relations', 'StateMachines'],
};

/** What another model adds to a table, without a change of the table itself. */
const TABLE_EXTENSION: Shape = {
  what: 'table extension', title: 'Name', properties: [{ ...name('extension'), help: 'The name of the table, a dot and a word of its own, such as Loan.Fleet.' }],
  lists: TABLE.lists.filter((l) => ['Fields', 'FieldGroups', 'Indexes', 'Relations'].includes(l.tag)),
  order: ['Name', 'FieldGroupExtensions', 'FieldGroups', 'FieldModifications', 'Fields', 'FullTextIndexes', 'Indexes', 'Mappings', 'PropertyModifications', 'RelationExtensions', 'RelationModifications', 'Relations'],
};

const FIELD: Shape = {
  what: 'field',
  title: 'Name',
  properties: [
    name('field'),
    { tag: 'AllowEdit', input: YES, standard: 'Yes', help: 'No stops people from changing the field in a form after the row is saved.' },
    { tag: 'AllowEditOnCreate', input: YES, standard: 'Yes', help: 'No stops people from filling the field in a form while they add a row.' },
    { tag: 'AssetClassification', input: 'text', help: 'Says what kind of data the field holds for the rules of data protection.' },
    { tag: 'ExtendedDataType', input: 'edt', help: 'The data type that gives the field its length and its label.', works: true },
    { tag: 'HelpText', input: 'text', help: 'A longer explanation for people who fill in the field.' },
    { tag: 'IgnoreEDTRelation', input: YES, standard: 'No', help: 'Yes leaves the table reference of the data type out, because the table has its own relation.' },
    { tag: 'Label', input: 'text', help: 'The name of the field for people. Without one, the label of the data type counts.', works: true },
    { tag: 'Mandatory', input: YES, standard: 'No', help: 'Yes means that validateWrite refuses a row without a value in this field.', works: true },
    { tag: 'Visible', input: YES, standard: 'Yes', help: 'No hides the field from people.' },
    { tag: 'EnumType', input: 'enum', help: 'The enum whose elements the field can have.', types: ['AxTableFieldEnum'], works: true },
    { tag: 'StringSize', input: 'number', standard: '10', help: 'How many characters the field takes, when it has no data type.', types: ['AxTableFieldString'], works: true },
  ],
  lists: [],
  order: ['Name', 'AllowEdit', 'AllowEditOnCreate', 'AssetClassification', 'ExtendedDataType', 'HelpText', 'IgnoreEDTRelation', 'IsManuallyUpdated', 'IsSystemGenerated', 'Label', 'Mandatory', 'MinReadAccess', 'Visible', 'EnumType', 'StringSize'],
};

const FIELD_REFERENCE: Shape = {
  what: 'field',
  title: 'DataField',
  properties: [{ tag: 'DataField', input: 'field', help: 'The field of the table that stands here.', works: true }],
  lists: [],
  order: ['DataField'],
};

const GROUP: Shape = {
  what: 'field group',
  title: 'Name',
  isDirect: true,
  properties: [
    name('field group'),
    { tag: 'AutoPopulate', input: YES, standard: 'No', help: 'Yes fills the group with the fields of the replacement key.' },
    label('The title of the group for people.', false),
  ],
  lists: [{ tag: 'Fields', title: 'Fields', help: 'The fields of the group.', item: 'AxTableFieldGroupField', news: [{ label: 'Field', name: '' }] }],
  order: ['Name', 'AutoPopulate', 'IsManuallyUpdated', 'IsSystemGenerated', 'Label', 'Fields'],
};

const INDEX: Shape = {
  what: 'index',
  title: 'Name',
  isDirect: true,
  properties: [
    name('index'),
    { tag: 'AllowDuplicates', input: YES, standard: 'No', help: 'No makes the index unique: two rows cannot have the same values in its fields.', works: true },
    { tag: 'AlternateKey', input: YES, standard: 'No', help: 'Yes lets other tables use this unique index to refer to a row.' },
    { tag: 'ValidTimeStateKey', input: YES, standard: 'No', help: 'Yes makes this the index that says what the periods of a row are about.', works: true },
    { tag: 'ValidTimeStateMode', input: ['NoGap', 'Gap'], help: 'Gap allows a time without a row between two periods.', works: true },
  ],
  lists: [{ tag: 'Fields', title: 'Fields', help: 'The fields of the index, the most important one first.', item: 'AxTableIndexField', news: [{ label: 'Field', name: '' }] }],
  order: ['Name', 'AllowDuplicates', 'AlternateKey', 'IsSystemGenerated', 'ValidTimeStateKey', 'ValidTimeStateMode', 'Fields'],
};

const RULES = ['None', 'Cascade', 'Restricted', 'CascadeRestricted'];
const RULE_HELP = 'Cascade: delete takes them along. Restricted: validateDelete is false while they are there. CascadeRestricted: both, so they only go when the row itself goes through a cascade.';

const RELATION: Shape = {
  what: 'relation',
  title: 'Name',
  isDirect: true,
  properties: [
    { tag: 'Name', input: 'name', help: 'The name of the relation. The usual one is that of the related table.' },
    { tag: 'RelatedTable', input: 'table', help: 'The table that has the row to which this one belongs.', works: true },
    { tag: 'Cardinality', input: ['NotSpecified', 'ZeroOne', 'ExactlyOne', 'ZeroMore', 'OneMore'], standard: 'NotSpecified', help: 'How many rows of this table can belong to one row of the related table.' },
    { tag: 'RelatedTableCardinality', input: ['NotSpecified', 'ZeroOne', 'ExactlyOne'], standard: 'NotSpecified', help: 'Whether each row of this table needs a row of the related table.' },
    { tag: 'RelationshipType', input: ['NotSpecified', 'Association', 'Composition', 'Link', 'Specialization', 'Aggregation'], standard: 'NotSpecified', help: 'How close the two belong together. A Composition has no meaning without the other row.' },
    { tag: 'OnDelete', input: RULES, standard: 'None', help: `What happens to these rows when somebody deletes the related row. ${RULE_HELP}`, works: true },
    { tag: 'Validate', input: YES, standard: 'Yes', help: 'Yes makes validateField and validateWrite false for a value that the related table does not have. insert and update alone do not look.', works: true },
    { tag: 'EDTRelation', input: YES, standard: 'No', help: 'Yes says that the relation was made from the table reference of a data type.' },
    { tag: 'EntityRelationshipRole', input: 'text', help: 'The role of this table in the relation, for people.' },
    { tag: 'Index', input: 'relatedIndex', help: 'The unique index of the related table that the relation follows.', types: ['AxTableRelationForeignKey'] },
  ],
  lists: [{
    tag: 'Constraints', title: 'Constraints', help: 'Which fields have to agree.', item: 'AxTableRelationConstraint',
    news: [
      { label: 'Normal', name: '', type: 'AxTableRelationConstraintField' },
      { label: 'Fixed', name: '', type: 'AxTableRelationConstraintFixed' },
      { label: 'Related Fixed', name: '', type: 'AxTableRelationConstraintRelatedFixed' },
    ],
  }],
  order: ['Name', 'Cardinality', 'EDTRelation', 'EntityRelationshipRole', 'IsSystemGenerated', 'OnDelete', 'RelatedTable', 'RelatedTableCardinality', 'RelationshipType', 'Validate', 'Constraints', 'Index'],
};

const [NORMAL, FIXED, RELATED] = ['Field', 'Fixed', 'RelatedFixed'].map((end) => `AxTableRelationConstraint${end}`);
const CONSTRAINT: Shape = {
  what: 'condition of the relation',
  title: 'Name',
  properties: [
    { tag: 'Field', input: 'field', help: 'The field of this table.', types: [NORMAL, FIXED], works: true },
    { tag: 'RelatedField', input: 'relatedField', help: 'The field of the related table that must have the same value.', types: [NORMAL, RELATED], works: true },
    { tag: 'Name', input: 'name', help: 'The name of the condition. The usual one is that of the field.' },
    { tag: 'SourceEDT', input: 'edt', help: 'The data type whose table reference has given this condition.', types: [NORMAL] },
    { tag: 'Value', input: 'text', help: 'The value that the field must have, as a number.', types: [FIXED, RELATED], works: true },
    { tag: 'ValueStr', input: 'text', help: 'The value that the field must have, as the element of an enum, such as NoYes::Yes.', types: [FIXED, RELATED], works: true },
  ],
  lists: [],
  order: ['Name', 'SourceEDT', 'Field', 'RelatedField', 'Value', 'ValueStr'],
};

const DELETE_ACTION: Shape = {
  what: 'delete action',
  title: 'Name',
  properties: [
    { tag: 'Name', input: 'name', help: 'The name of the delete action. The usual one is that of the table with the other rows.' },
    { tag: 'DeleteAction', input: RULES, standard: 'None', help: `What happens to the rows that belong to a deleted row. ${RULE_HELP}`, works: true },
    { tag: 'Relation', input: 'relationToThis', help: 'The relation of the other table that leads to this one. It says which rows belong to a deleted row.', works: true },
    { tag: 'Table', input: 'table', help: 'The table with the rows that belong to a row of this one.', works: true },
  ],
  lists: [],
  order: ['Name', 'DeleteAction', 'Relation', 'Table', 'Tags'],
};

const EDT: Shape = {
  what: 'data type',
  title: 'Name',
  properties: [
    name('data type'),
    label('The name for people. A field with this data type shows it.'),
    { tag: 'HelpText', input: 'text', help: 'A longer explanation for people who fill in a field with this data type.' },
    { tag: 'Extends', input: 'edt', help: 'The data type that this one is made from. Its length and label count when this one has none.', works: true },
    { tag: 'StringSize', input: 'number', standard: '10', help: 'How many characters a value can have. A data type that extends another one has the length of that one.', types: ['AxEdtString'], works: true },
    { tag: 'EnumType', input: 'enum', help: 'The enum whose elements a value can have.', types: ['AxEdtEnum'], works: true },
    { tag: 'ReferenceTable', input: 'table', help: 'The table that has the row with this value.' },
    { tag: 'DisplayLength', input: 'number', help: 'How many characters a form shows.' },
  ],
  lists: [
    { tag: 'ArrayElements', title: 'Array Elements', help: 'More values that belong to the same data type. Kept in the file, no effect here.', item: 'AxEdtArrayElement', news: [] },
    { tag: 'TableReferences', title: 'Table References', help: 'The field of the reference table that has this value.', item: 'AxEdtTableReference', news: [{ label: 'Table Reference', name: '' }] },
  ],
  order: ['Name', 'ButtonImage', 'DisplayLength', 'Extends', 'HelpText', 'Label', 'ReferenceTable', 'ArrayElements', 'Relations', 'TableReferences', 'EnumType', 'StringSize'],
};

const TABLE_REFERENCE: Shape = {
  what: 'table reference',
  title: 'RelatedField',
  properties: [
    { tag: 'Table', input: 'table', help: 'The table that has the row with this value.' },
    { tag: 'RelatedField', input: 'relatedField', help: 'The field of that table with the same value.' },
  ],
  lists: [],
  order: ['RelatedField', 'Table'],
};

const ARRAY_ELEMENT: Shape = { what: 'array element', title: 'Name', properties: [], lists: [], order: ['Name', 'Index', 'Label', 'Relations', 'TableReferences'] };

const ENUM: Shape = {
  what: 'enum',
  title: 'Name',
  isDirect: true,
  properties: [
    name('enum'),
    { tag: 'Help', input: 'text', help: 'A longer explanation of the enum for people.' },
    label('The name of the enum for people.', false),
    { tag: 'UseEnumValue', input: YES, standard: 'Yes', help: 'Yes lets you give the elements their numbers yourself.' },
    { tag: 'IsExtensible', input: 'true', standard: 'false', help: 'true lets other models add elements. Then code can compare the values only with == and !=.', works: true },
  ],
  lists: [{ tag: 'EnumValues', title: 'Elements', help: 'The elements of the enum.', item: 'AxEnumValue', news: [{ label: 'Element', name: 'Element' }] }],
  order: ['Name', 'Help', 'Label', 'UseEnumValue', 'EnumValues', 'IsExtensible'],
};

const ENUM_VALUE: Shape = {
  what: 'element',
  title: 'Name',
  properties: [
    name('element'),
    label('What people see for this element. enum2Str gives it.'),
    { tag: 'Value', input: 'number', standard: '0', help: 'The number that the database stores.', works: true },
  ],
  lists: [],
  order: ['Name', 'Label', 'Value'],
};

const CLASS: Shape = { what: 'class', title: 'Name', properties: [name('class')], lists: [], order: ['Name', 'SourceCode'] };

/** What a method shows. Its code is in the code editor. */
const METHOD: Shape = { what: 'method', title: 'Name', properties: [], lists: [], order: ['Name', 'Source'] };

export const SHAPES: Record<string, Shape> = {
  AxTable: TABLE, AxTableExtension: TABLE_EXTENSION, AxTableField: FIELD, AxTableFieldGroup: GROUP, AxTableFieldGroupField: FIELD_REFERENCE, AxTableIndex: INDEX, AxTableIndexField: FIELD_REFERENCE,
  AxTableRelation: RELATION, AxTableRelationConstraint: CONSTRAINT, AxTableDeleteAction: DELETE_ACTION, AxEdt: EDT, AxEdtTableReference: TABLE_REFERENCE, AxEdtArrayElement: ARRAY_ELEMENT,
  AxEnum: ENUM, AxEnumValue: ENUM_VALUE, AxClass: CLASS, Method: METHOD,
  ...FORM_SHAPES,
  ...QUERY_SHAPES,
  ...SECURITY_SHAPES,
};

/** ExtendedDataType is Extended Data Type in the window. */
export const spaced = (tag: string): string => tag.replace(/(?<=[a-z\d])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/g, ' ');
