// The nodes of forms and display menu items. The names and the order come from real object files, like those in shapes.ts.

import type { List, New, Property, Shape } from './shapes.ts';

const YES = 'yes';
const name = (what: string): Property => ({ tag: 'Name', input: 'name', help: `The name of the ${what}, as the code writes it.`, works: true });
const label = (help: string): Property => ({ tag: 'Label', input: 'text', help, works: true });

// ---- controls

const KINDS: Record<string, string> = {
  ActionPane: 'Action Pane', ButtonGroup: 'Button Group', Group: 'Group', Grid: 'Grid', Tab: 'Tab', TabPage: 'Tab Page', Button: 'Button', MenuFunctionButton: 'Menu Function Button', CommandButton: 'Command Button',
  String: 'String', Integer: 'Integer', Int64: 'Int64', Real: 'Real', Date: 'Date', DateTime: 'Date Time', ComboBox: 'Combo Box', CheckBox: 'Check Box', StaticText: 'Static Text',
};
const FIELDS = ['String', 'Integer', 'Int64', 'Real', 'Date', 'DateTime', 'ComboBox', 'CheckBox'];
const BUTTONS = ['Button', 'MenuFunctionButton', 'CommandButton'];
const INSIDE: Record<string, string[]> = {
  Design: ['ActionPane', 'Group', 'Grid', 'Tab'], ActionPane: ['ButtonGroup'], ButtonGroup: BUTTONS, Group: [...FIELDS, 'StaticText', 'Group', 'Grid', 'Button', 'MenuFunctionButton'],
  Grid: [...FIELDS, 'Group'], Tab: ['TabPage'], TabPage: ['Group', 'Grid', 'Tab', 'ActionPane', ...FIELDS, 'StaticText'],
};
export const controlType = (kind: string): string => `AxForm${kind}Control`;
/** AxFormMenuFunctionButtonControl: Menu Function Button. */
export const controlName = (type: string): string => KINDS[type.replace(/^AxForm|Control$/g, '')] ?? type.replace(/^AxForm|Control$/g, '');

const controls = (of: string): List => ({
  tag: 'Controls', title: 'Controls', help: 'What the form shows, from the top to the bottom.', item: 'AxFormControl',
  news: INSIDE[of].map((kind): New => ({ label: KINDS[kind], name: `Form${kind}Control`, type: controlType(kind) })),
});

/** What every control can have, then its controls, then the rest. Each part goes by the alphabet, as in the files. */
export const CONTROL_ORDER = [
  'Name', 'AlignControl', 'AllowEdit', 'AutoDeclaration', 'DataRelationPath', 'ElementPosition', 'EnableFormRef', 'Enabled', 'ExtendedStyle', 'FilterExpression', 'Height', 'HeightMode', 'HelpText', 'Left', 'LeftMode', 'NeededPermission', 'Pattern', 'PatternVersion', 'Skip', 'Type',
  'VerticalSpacing', 'Visible', 'Width', 'WidthMode', 'FormControlExtension', 'Controls',
  'AlignChild', 'AlignChildren', 'ArrangeMethod', 'Columns', 'ColumnsMode', 'Columnspace', 'ColumnspaceMode', 'AllowUserSetup', 'AlternateRowShading', 'AutoRefreshData', 'BackStyle', 'BackgroundColor', 'Border', 'Breakable', 'ButtonDisplay', 'CacheDataMethod', 'Caption',
  'ComboType', 'Command', 'DataField', 'DataGroup', 'DataMethod', 'DataSource', 'DefaultAction', 'DefaultButton', 'DisplayHeight', 'DisplayHeightMode', 'DisplayLength', 'DisplayLengthMode', 'EnumType', 'ExtendedDataType', 'FastTabExpanded',
  'FrameOptionButton', 'FrameType', 'GridLinesStyle', 'HideIfEmpty', 'Label', 'LabelAlignment', 'LabelPosition', 'LookupButton', 'Mandatory', 'MenuItemName', 'MenuItemType', 'MultiLine', 'MultiSelect', 'NeedsRecord', 'NoOfDecimals', 'NormalImage',
  'OptionValue', 'PasswordStyle', 'Primary', 'ReferenceField', 'SaveRecord', 'Scrollbars', 'ShowLabel', 'ShowRowLabels', 'ShowTabs', 'Style', 'Text', 'ToggleButton', 'ViewEditMode', 'VisibleRows', 'VisibleRowsMode', 'Items',
];

const BASE: Property[] = [
  { tag: 'AutoDeclaration', input: YES, standard: 'No', help: 'Yes lets the code of the form use the control by its name. Here, buttons always have that.' },
  { tag: 'Visible', input: YES, standard: 'Yes', help: 'No hides the control.', works: true },
];
const PATTERN: Property[] = [
  { tag: 'Pattern', input: 'text', help: 'The pattern that this part of the form follows, such as FieldsFieldGroups.' },
  { tag: 'PatternVersion', input: 'text', help: 'The version of the pattern.' },
];
const SOURCE: Property = { tag: 'DataSource', input: 'dataSource', help: 'The data source of the form whose rows it shows.', works: true };
const CAPTION: Property = { tag: 'Caption', input: 'text', help: 'The title that people see above it.', works: true };
const BOUND: Property[] = [
  { tag: 'AllowEdit', input: YES, standard: 'Yes', help: 'No stops people from changing the value here.', works: true },
  { tag: 'DataField', input: 'dataField', help: 'The field that the control shows.', works: true },
  { tag: 'DataMethod', input: 'text', help: 'A display or edit method that gives the value, in place of a field. Not supported yet: such a form does not start.' },
  SOURCE,
  label('The name in front of the value. Without one, the label of the field counts.'),
];
const TEXT: Property = { tag: 'Text', input: 'text', help: 'What stands on the button.', works: true };

const OWN: Record<string, { what: string; properties: Property[] }> = {
  ActionPane: { what: 'action pane', properties: [SOURCE] },
  ButtonGroup: { what: 'button group', properties: [CAPTION, SOURCE] },
  Group: { what: 'group', properties: [...PATTERN, CAPTION, { tag: 'DataGroup', input: 'text', help: 'The field group of the table whose fields stand here.' }, SOURCE, { tag: 'FrameType', input: 'text', help: 'What the frame around the group looks like.' }] },
  Grid: { what: 'grid', properties: [SOURCE, { tag: 'DataGroup', input: 'text', help: 'The field group of the table whose fields stand here.' }, { tag: 'Style', input: ['', 'Tabular', 'List', 'SimpleReadOnly'], help: 'Tabular shows a column for each field. List shows the fields of a row below each other, as beside the details of a Details Master.', works: true }, { tag: 'MultiSelect', input: YES, standard: 'Yes', help: 'Yes lets people mark several rows.' }] },
  Tab: { what: 'tab', properties: [{ tag: 'Style', input: ['', 'FastTabs', 'VerticalTabs', 'Tabs'], help: 'FastTabs stand below each other, and people open and close them.', works: true }, { tag: 'ShowTabs', input: YES, standard: 'Yes', help: 'No hides the names of the pages. The form decides which page to show.' }] },
  TabPage: { what: 'tab page', properties: [...PATTERN, CAPTION, SOURCE, { tag: 'FastTabExpanded', input: ['', 'Auto', 'Yes', 'No', 'Always'], help: 'No starts with this FastTab closed.', works: true }] },
  Button: { what: 'button', properties: [TEXT, { tag: 'NeedsRecord', input: YES, standard: 'No', help: 'Yes means that nobody can press the button without a row.' }, { tag: 'HelpText', input: 'text', help: 'A longer explanation of what the button does.' }] },
  MenuFunctionButton: {
    what: 'button for a menu item',
    properties: [TEXT, { tag: 'MenuItemName', input: 'menuItem', help: 'The menu item that the button opens.', works: true }, { tag: 'MenuItemType', input: ['Display', 'Output', 'Action'], standard: 'Display', help: 'Display opens a form. Only that one works here.', works: true }, SOURCE],
  },
  CommandButton: { what: 'button of the system', properties: [TEXT, { tag: 'Command', input: 'text', help: 'What the button does, such as New or DeleteRecord. A form here has its own buttons for that.' }] },
  StaticText: { what: 'text', properties: [TEXT] },
  ...Object.fromEntries(FIELDS.map((kind) => [kind, { what: 'field of the form', properties: BOUND }])),
};

const CONTROLS = Object.entries(OWN).map(([kind, { what, properties }]): [string, Shape] => [controlType(kind), {
  what, title: 'Name', isDirect: true, properties: [name('control'), ...properties, ...BASE.filter((b) => !properties.some((p) => p.tag === b.tag))], lists: INSIDE[kind] ? [controls(kind)] : [], order: CONTROL_ORDER,
}]);

// ---- the form around them

const ALLOW = (tag: string, what: string): Property => ({ tag, input: YES, standard: 'Yes', help: `No stops people from ${what} in this form.`, works: true });

export const FORM_SHAPES: Record<string, Shape> = {
  AxForm: {
    what: 'form', title: 'Name', properties: [name('form')],
    lists: [
      { tag: 'DataSources', title: 'Data Sources', help: 'The tables whose rows the form shows.', item: 'AxFormDataSource', isApart: true, news: [{ label: 'Data Source', name: 'DataSource', start: {} }] },
      { tag: 'Design', title: 'Design', help: 'What the form looks like.', news: [] },
    ],
    order: ['Name', 'SourceCode', 'DataSourceQuery', 'DataSources', 'Design', 'Parts'],
  },
  AxFormDataSource: {
    what: 'data source', title: 'Name',
    properties: [
      name('data source'),
      { tag: 'Table', input: 'table', help: 'The table that has the rows.', works: true },
      ALLOW('AllowCreate', 'adding rows'), ALLOW('AllowDelete', 'deleting rows'), ALLOW('AllowEdit', 'changing rows'),
      { tag: 'Index', input: 'text', help: 'The index that gives the order of the rows.' },
      { tag: 'InsertIfEmpty', input: YES, standard: 'Yes', help: 'Yes starts a new row when the form finds none.' },
      { tag: 'JoinSource', input: 'dataSource', help: 'The data source that this one belongs to, such as the header of an order for its lines.' },
      { tag: 'LinkType', input: ['', 'Active', 'Delayed', 'Passive', 'InnerJoin', 'OuterJoin', 'ExistJoin', 'NotExistJoin'], help: 'How the rows belong to those of the join source.' },
    ],
    lists: [{ tag: 'Fields', title: 'Fields', help: 'The fields of the table that the form knows.', item: 'AxFormDataSourceField', news: [] }],
    order: ['Name', 'Table', 'Fields', 'ReferencedDataSources', 'JoinSource', 'LinkType', 'MaxRecordsToLoad', 'OnlyFetchActive', 'AllowCheck', 'AllowCreate', 'AllowDelete', 'AllowEdit', 'Index', 'InsertAtEnd', 'InsertIfEmpty', 'StartPosition', 'DataSourceLinks', 'DerivedDataSources'],
  },
  AxFormDataSourceField: {
    what: 'field of the data source', title: 'DataField',
    properties: [{ tag: 'DataField', input: 'text', help: 'The field of the table.', works: true }, { tag: 'AllowEdit', input: YES, standard: 'Yes', help: 'No stops people from changing the field anywhere in this form.', works: true }, { tag: 'Visible', input: YES, standard: 'Yes', help: 'No hides the field everywhere in this form.', works: true }],
    lists: [], order: ['AllowEdit', 'DataField', 'Visible'],
  },
  Design: {
    what: 'design', title: 'Caption', isDirect: true, isApart: true,
    properties: [
      { ...CAPTION, help: 'The title of the form.' }, { ...SOURCE, works: undefined, help: 'The data source that the form is about.' },
      { tag: 'Pattern', input: ['', 'SimpleList', 'DetailsMaster', 'SimpleListDetails', 'Dialog', 'Task', 'Custom'], help: 'The pattern that the form follows. It says which controls belong into it. DetailsMaster shows the fields of its FastTabs below the grid.', works: true },
      { tag: 'PatternVersion', input: 'text', help: 'The version of the pattern.' }, { tag: 'Style', input: 'text', help: 'What the form looks like, such as SimpleList.' },
      { ...SOURCE, tag: 'TitleDataSource', works: undefined, help: 'The data source whose title fields stand in the title of the form.' },
    ],
    lists: [controls('Design')],
    order: ['Caption', 'ColumnSpace', 'ColumnSpaceMode', 'DataSource', 'DefaultAction', 'DialogSize', 'HeightMode', 'Pattern', 'PatternVersion', 'SetCompany', 'ShowDeleteButton', 'ShowNewButton', 'Style', 'TitleDataSource', 'UseCaptionFromMenuItem', 'ViewEditMode', 'WidthMode', 'WindowType', 'Controls'],
  },
  AxFormExtension: {
    what: 'form extension', title: 'Name', properties: [{ ...name('extension'), help: 'The name of the form, a dot and a word of its own, such as LoanForm.Fleet.' }],
    lists: [{
      tag: 'Controls', title: 'Controls', help: 'What the extension adds to the form.', item: 'AxFormExtensionControl', isApart: true,
      news: ['Button', 'MenuFunctionButton', ...FIELDS, 'ButtonGroup', 'Group', 'TabPage'].map((kind): New => ({ label: KINDS[kind], name: `Form${kind}Control`, type: controlType(kind) })),
    }],
    order: ['Name', 'ControlModifications', 'Controls', 'DataSourceModifications', 'DataSourceReferences', 'DataSources', 'Parts', 'PropertyModifications'],
  },
  AxFormExtensionControl: {
    what: 'place in the form', title: 'Parent',
    properties: [
      { tag: 'Parent', input: 'parentControl', help: 'The control of the form that gets the new one. Without one, it goes into the design itself.', works: true },
      { tag: 'PreviousSibling', input: 'control', help: 'The control in front of the new one. Without one, the new one comes last.', works: true },
      { tag: 'PositionType', input: ['', 'AfterItem', 'Begin'], help: 'AfterItem: behind the previous sibling. Begin: before all others.', works: true },
    ],
    lists: [{ tag: 'FormControl', title: 'Control', help: 'The new control.', news: [] }],
    order: ['Name', 'FormControl', 'Parent', 'PositionType', 'PreviousSibling'],
  },
  // The quick filter, which has no i:type, and all kinds that Studio does not know.
  AxFormControl: { what: 'control', title: 'Name', isDirect: true, properties: [name('control')], lists: [{ ...controls('Group'), news: [] }], order: CONTROL_ORDER },
  ...Object.fromEntries(CONTROLS),
  AxMenuItemDisplay: {
    what: 'display menu item', title: 'Name',
    properties: [
      name('menu item'),
      { tag: 'Object', input: 'form', help: 'The form that opens.', works: true },
      { tag: 'ObjectType', input: ['Form', 'Class', 'SSRSReport'], standard: 'Form', help: 'What kind of object opens. Form and Class work here.', works: true },
      label('What people see in the menu and on a button.'),
      { tag: 'HelpText', input: 'text', help: 'A longer explanation of what opens.' },
    ],
    lists: [],
    order: ['Name', 'AllowRootNavigation', 'DisabledResource', 'HelpText', 'Label', 'LinkedPermissionObject', 'LinkedPermissionType', 'MaintainUserLicense', 'NeedsRecord', 'NormalResource', 'Object', 'ObjectType', 'OperationalDomain', 'Query', 'SubscriberAccessLevel', 'ViewUserLicense'],
  },
};
