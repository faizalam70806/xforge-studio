// The nodes of queries. The names and the order come from the queries and data entities of XppTools.

import type { List, Property, Shape } from './shapes.ts';

const name = (what: string): Property => ({ tag: 'Name', input: 'name', help: `The name of the ${what}, as the code writes it.`, works: true });
const JOINED: List = { tag: 'DataSources', title: 'Data Sources', help: 'The tables that are joined to this one.', item: 'AxQuerySimpleEmbeddedDataSource', news: [{ label: 'Data Source', name: 'DataSource', start: { DynamicFields: 'Yes' } }] };
const RANGES: List = { tag: 'Ranges', title: 'Ranges', help: 'Which rows the query finds.', item: 'AxQuerySimpleDataSourceRange', news: [{ label: 'Range', name: '' }] };
const SOURCE: Property[] = [
  name('data source'),
  { tag: 'Table', input: 'table', help: 'The table that has the rows.', works: true },
  { tag: 'DynamicFields', input: 'yes', standard: 'No', help: 'Yes reads all fields of the table, also those that somebody adds later.' },
];
const ORDER = ['Name', 'DynamicFields', 'IsReadOnly', 'Table', 'DataSources', 'DerivedDataSources', 'Fields', 'Ranges', 'GroupBy', 'Having', 'OrderBy', 'JoinMode', 'Relations'];

export const QUERY_SHAPES: Record<string, Shape> = {
  AxQuery: {
    what: 'query', title: 'Name', properties: [name('query')],
    lists: [{ ...JOINED, help: 'The tables that the query reads.', item: 'AxQuerySimpleRootDataSource' }],
    order: ['Name', 'SourceCode', 'Literals', 'DataSources'],
  },
  AxQuerySimpleRootDataSource: { what: 'data source', title: 'Name', properties: SOURCE, lists: [JOINED, RANGES], order: ORDER, empty: ['DerivedDataSources', 'Fields', 'GroupBy', 'Having', 'OrderBy'] },
  AxQuerySimpleEmbeddedDataSource: {
    what: 'joined data source', title: 'Name',
    properties: [...SOURCE, { tag: 'JoinMode', input: ['InnerJoin', 'OuterJoin', 'ExistsJoin', 'NoExistsJoin'], standard: 'InnerJoin', help: 'InnerJoin: only rows that both tables have. OuterJoin: also rows without a partner. ExistsJoin and NoExistsJoin only look if there is one.', works: true }],
    lists: [
      JOINED, RANGES,
      { tag: 'Relations', title: 'Relations', help: 'How the rows belong to those of the data source around it.', item: 'AxQuerySimpleDataSourceRelation', news: [{ label: 'Relation', name: '' }] },
    ],
    order: ORDER, empty: ['DerivedDataSources', 'Fields'],
  },
  AxQuerySimpleDataSourceRange: {
    what: 'range', title: 'Field',
    properties: [
      { tag: 'Name', input: 'text', help: 'The name of the range. It follows the field.' },
      { tag: 'Field', input: 'queryField', help: 'The field that the range looks at.', works: true },
      { tag: 'Value', input: 'text', help: 'What the field must have, such as a or a,b or a..b or !a or >a or a*. Without a value, every row fits.', works: true },
    ],
    lists: [], order: ['Name', 'Field', 'Value'],
  },
  AxQuerySimpleDataSourceRelation: {
    what: 'relation', title: 'JoinRelationName',
    properties: [{ tag: 'Name', input: 'text', help: 'The name of the entry. It follows the relation.' }, { tag: 'JoinRelationName', input: 'queryRelation', help: 'The relation of the tables that the join follows.', works: true }],
    lists: [], order: ['Name', 'JoinRelationName'],
  },
};
