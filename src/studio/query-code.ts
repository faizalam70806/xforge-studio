// A query as X++ code that builds it with the classes of the system. new Query(queryStr(Name)) runs this code.

import { queryClass } from '../engine/classes.ts';
import type { Problem } from './engine-files.ts';
import type { ObjectFile, Path } from './object-file.ts';

/** places: the node behind each line of the text. */
export function queryCode(id: string, file: ObjectFile): { text: string; places: Path[]; problems: Problem[] } {
  const problems: Problem[] = [];
  const wrong = (path: Path, tag: string, message: string): void => void problems.push({ id, path, tag, message });
  const lines: [string, Path][] = [];
  const text = (value: string): string => `'${value.replace(/[\\']/g, '\\$&')}'`;
  let count = 0;
  const visit = (path: Path, above?: { variable: string; table: string }): void => {
    const [name, table] = [file.value(path, 'Name'), file.value(path, 'Table')];
    if (!table) return wrong(path, 'Table', `Choose the Table of the data source ${name}.`);
    for (const [tag, what] of [['GroupBy', 'Group By'], ['Having', 'Having'], ['OrderBy', 'Order By'], ['DerivedDataSources', 'Derived Data Sources']]) {
      if (file.list(path, tag).length) wrong(path, 'Name', `Not supported yet: ${what} in a query of the design. Add it in the code.`);
    }
    if (file.list(path, 'Fields').length && !file.isYes(path, 'DynamicFields')) wrong(path, 'DynamicFields', `Not supported yet: a data source with a choice of fields. Set Dynamic Fields of ${name} to Yes.`);
    const variable = `source${++count}`;
    lines.push([`QueryBuildDataSource ${variable} = ${above?.variable ?? 'query'}.addDataSource(tableNum(${table}), ${text(name)});`, path]);
    if (above) {
      const [relation] = file.list(path, 'Relations');
      if (!relation || !file.value(relation, 'JoinRelationName')) wrong(relation ?? path, relation ? 'JoinRelationName' : 'Name', `Choose the relation between ${above.table} and ${table}.${relation ? '' : ' A right click on Relations adds it.'}`);
      lines.push([`${variable}.joinMode(JoinMode::${file.value(path, 'JoinMode') || 'InnerJoin'});`, path], [`${variable}.relations(true);`, relation ?? path]);
    }
    for (const range of file.list(path, 'Ranges')) {
      const [field, value] = [file.value(range, 'Field'), file.value(range, 'Value')];
      if (!field) wrong(range, 'Field', `Choose the Field of this range of ${name}.`);
      lines.push([`${variable}.addRange(fieldNum(${table}, ${field}))${value ? `.value(${text(value)})` : ''};`, range]);
    }
    for (const inner of file.list(path, 'DataSources')) visit(inner, { variable, table });
  };
  if (file.methodNames.some((m) => m !== 'classDeclaration')) wrong('', 'Name', 'Not supported yet: methods of a query.');
  const roots = file.list('', 'DataSources');
  if (!roots.length) wrong('', 'Name', `The query ${file.name} has no data source yet.`);
  roots.forEach((path) => visit(path));
  const all: [string, Path][] = [[`public class ${queryClass(file.name)} { public static Query make() { Query query = new Query();`, ''], ...lines, ['return query; } }', '']];
  return { text: all.map(([line]) => line).join('\n'), places: all.map(([, path]) => path), problems };
}
