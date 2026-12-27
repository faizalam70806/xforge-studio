// The XML that a new form starts with. The controls of both patterns are those of "Simple List form pattern" and
// "Details Master form pattern" on Microsoft Learn, and their properties those of real forms.

import { encode } from '../store/xml.ts';
import { CONTROL_ORDER, controlType } from './form-shapes.ts';

export type Pattern = 'SimpleList' | 'DetailsMaster';
export interface FormSource {
  table: string;
  caption: string;
  /** kind: that of the control, such as String. */
  fields: { name: string; kind: string }[];
}

interface Control {
  name: string;
  kind: string;
  values?: Record<string, string>;
  inside?: Control[];
}

const line = (depth: number, text: string): string => `${'\t'.repeat(depth)}${text}\n`;
const value = (depth: number, tag: string, text: string, open = tag): string => line(depth, `<${open}>${encode(text)}</${tag}>`);

function quickFilter({ values }: Control, d: number): string {
  const property = (name: string, text?: string): string =>
    line(d + 3, '<AxFormControlExtensionProperty>') + value(d + 4, 'Name', name) + value(d + 4, 'Type', 'String') + (text ? value(d + 4, 'Value', text) : '') + line(d + 3, '</AxFormControlExtensionProperty>');
  return line(d, '<AxFormControl>') + value(d + 1, 'Name', values!.name) + line(d + 1, '<FormControlExtension>') + value(d + 2, 'Name', 'QuickFilterControl') + line(d + 2, '<ExtensionComponents />')
    + line(d + 2, '<ExtensionProperties>') + property('targetControlName', values!.target) + property('placeholderText') + property('defaultColumnName', values!.column) + line(d + 2, '</ExtensionProperties>') + line(d + 1, '</FormControlExtension>') + line(d, '</AxFormControl>');
}

function controlXml(control: Control, d: number): string {
  const { name, kind, values = {}, inside } = control;
  if (kind === 'QuickFilter') return quickFilter(control, d);
  const parts: Record<string, string> = {
    ...Object.fromEntries(Object.entries({ Name: name, Type: kind, ...values }).filter(([, v]) => v).map(([tag, text]) => [tag, value(d + 1, tag, text)])),
    FormControlExtension: line(d + 1, '<FormControlExtension') + line(d + 2, 'i:nil="true" />'),
    ...(inside ? { Controls: inside.length ? line(d + 1, '<Controls>') + inside.map((c) => controlXml(c, d + 2)).join('') + line(d + 1, '</Controls>') : line(d + 1, '<Controls />') } : {}),
    ...(kind === 'ComboBox' ? { Items: line(d + 1, '<Items />') } : {}),
  };
  return line(d, '<AxFormControl xmlns=""') + line(d + 1, `i:type="${controlType(kind)}">`) + CONTROL_ORDER.map((tag) => parts[tag] ?? '').join('') + line(d, '</AxFormControl>');
}

export function newForm(name: string, pattern: Pattern, source?: FormSource): string {
  const DataSource = source?.table ?? '';
  const fields = (parent: string, most = 99): Control[] => (source?.fields ?? []).slice(0, most).map((f) => ({ name: `${parent}_${f.name}`, kind: f.kind, values: { DataField: f.name, DataSource } }));
  const column = (grid: string): string => (source?.fields.length ? `${grid}_${source.fields[0].name}` : '');
  const filter = (group: string, own: string, target: string): Control => ({
    name: group, kind: 'Group', values: { Pattern: 'CustomAndQuickFilters', PatternVersion: '1.1', WidthMode: 'SizeToAvailable', ArrangeMethod: 'HorizontalLeft', FrameType: 'None', Style: 'CustomFilter', ViewEditMode: 'Edit' },
    inside: [{ name: own, kind: 'QuickFilter', values: { name: own, target, column: column(target) } }],
  });
  const pane: Control = { name: 'ActionPane', kind: 'ActionPane', inside: [] };
  const grid = (own: string, Style: string, most?: number, values = {}): Control => ({ name: own, kind: 'Grid', values: { DataSource, Style, ...values }, inside: fields(own, most) });
  const controls: Control[] = pattern === 'SimpleList' ? [pane, filter('CustomFilterGroup', 'QuickFilter', 'Grid'), grid('Grid', 'Tabular', 15)] : [
    pane,
    { name: 'SidePanel', kind: 'Group', values: { Style: 'SidePanel' }, inside: [{ name: '', kind: 'QuickFilter', values: { name: 'NavigationListQuickFilter', target: 'NavigationList', column: column('NavigationList') } }, grid('NavigationList', 'List', 2)] },
    {
      name: 'MainTab', kind: 'Tab', values: { ShowTabs: 'No' },
      inside: [
        {
          name: 'DetailsTabPage', kind: 'TabPage', values: { Caption: 'Details' },
          inside: [
            { name: 'TitleGroup', kind: 'Group', values: { FrameType: 'None' }, inside: [{ name: 'HeaderTitle', kind: 'String', values: { DataField: source?.fields[0]?.name ?? '', DataSource } }] },
            { name: 'DetailsTab', kind: 'Tab', values: { Style: 'FastTabs' }, inside: [{ name: 'GeneralTabPage', kind: 'TabPage', values: { Pattern: 'FieldsFieldGroups', PatternVersion: '1.1', Caption: 'General', ColumnsMode: 'Fill' }, inside: fields('General') }] },
          ],
        },
        { name: 'GridTabPage', kind: 'TabPage', values: { Caption: 'Grid' }, inside: [filter('CustomFilterGroup', 'QuickFilter', 'MainGrid'), grid('MainGrid', 'Tabular', 15, { DefaultAction: 'MainGridDefaultAction' }), { name: 'MainGridDefaultAction', kind: 'CommandButton' }] },
      ],
    },
  ];
  // XppTools has no form with the pattern Details Master, so its version and style are not known here.
  const design = { Caption: source?.caption ?? name, DataSource, Pattern: pattern, ...(pattern === 'SimpleList' ? { PatternVersion: '1.1', Style: 'SimpleList' } : {}), TitleDataSource: DataSource };
  return `<?xml version="1.0" encoding="utf-8"?>
<AxForm xmlns:i="http://www.w3.org/2001/XMLSchema-instance" xmlns="Microsoft.Dynamics.AX.Metadata.V6">
	<Name>${name}</Name>
	<SourceCode>
		<Methods xmlns="">
			<Method>
				<Name>classDeclaration</Name>
				<Source><![CDATA[
[Form]
public class ${name} extends FormRun
{
}
]]></Source>
			</Method>
		</Methods>
		<DataSources xmlns="" />
		<DataControls xmlns="" />
		<Members xmlns="" />
	</SourceCode>
${source ? `	<DataSources>
		<AxFormDataSource xmlns="">
			<Name>${source.table}</Name>
			<Table>${source.table}</Table>
			<Fields>
${source.fields.map((f) => line(4, '<AxFormDataSourceField>') + value(5, 'DataField', f.name) + line(4, '</AxFormDataSourceField>')).join('')}			</Fields>
			<ReferencedDataSources />
			<InsertIfEmpty>No</InsertIfEmpty>
			<DataSourceLinks />
			<DerivedDataSources />
		</AxFormDataSource>
	</DataSources>` : '	<DataSources />'}
	<Design>
${Object.entries(design).filter(([, v]) => v).map(([tag, text]) => value(2, tag, text, `${tag} xmlns=""`)).join('')}		<Controls xmlns="">
${controls.map((c) => controlXml(c, 3)).join('')}		</Controls>
	</Design>
	<Parts />
</AxForm>`;
}

export const newFormExtension = (name: string): string => `<?xml version="1.0" encoding="utf-8"?>\n<AxFormExtension xmlns:i="http://www.w3.org/2001/XMLSchema-instance" xmlns="Microsoft.Dynamics.AX.Metadata.V6">\n\t<Name>${name}</Name>\n${['ControlModifications', 'Controls', 'DataSourceModifications', 'DataSourceReferences', 'DataSources', 'Parts', 'PropertyModifications'].map((tag) => line(1, `<${tag} />`)).join('')}</AxFormExtension>`;

export const newQuery = (name: string): string => `<?xml version="1.0" encoding="utf-8"?>
<AxQuery xmlns:i="http://www.w3.org/2001/XMLSchema-instance" xmlns=""
	i:type="AxQuerySimple">
	<Name>${name}</Name>
	<SourceCode>
		<Methods>
			<Method>
				<Name>classDeclaration</Name>
				<Source><![CDATA[
[Query]
public class ${name} extends QueryRun
{
}

]]></Source>
			</Method>
		</Methods>
	</SourceCode>
	<DataSources />
</AxQuery>`;

export const newMenuItem = (name: string): string => `<?xml version="1.0" encoding="utf-8"?>\n<AxMenuItemDisplay xmlns:i="http://www.w3.org/2001/XMLSchema-instance" xmlns="Microsoft.Dynamics.AX.Metadata.V1">\n\t<Name>${name}</Name>\n</AxMenuItemDisplay>`;
