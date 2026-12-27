// Writes the small files of the schema explorer: npm run schema. With "check" it only says whether they are up to date.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { byName, letterOf, LICENCE, SCHEMA, SOURCE, type FieldsFile, type FieldTablesFile, type LinksFile, type TableDetails, type TablesFile } from '../src/studio/schema.ts';
import { cdmTables, fetchCdm, type CdmTable } from './cdm.ts';

/** How long a file with details can become, unless one table alone is longer. */
const SIZE = 16_000;
const FOLDER = new URL(`../public/${SCHEMA}`, import.meta.url).pathname;

/** One line for each entry, so that a change is easy to see. */
const lines = (list: unknown[]): string => `[\n${list.map((x) => JSON.stringify(x)).join(',\n')}\n]`;

export function schemaFiles(source: CdmTable[]): Map<string, string> {
  const tables = source.toSorted((a, b) => byName(a.name, b.name));
  const numbers = new Map(tables.map((t, i) => [t.name, i]));
  const folders = [...new Set(tables.map((t) => t.folder))].sort();
  const files = new Map<string, string>();

  const starts: number[] = [];
  let part: string[] = [];
  const close = (): void => void (part.length && files.set(`tables/${starts.length - 1}.json`, `[\n${part.join(',\n')}\n]`));
  tables.forEach((t, i) => {
    const details: TableDetails = {
      fields: t.fields.map((f) => (f.isRequired ? [f.name, f.type, f.label, 1] : f.label ? [f.name, f.type, f.label] : [f.name, f.type])),
      relations: t.relations.map((r) => [r.name, r.table]),
      ...(t.extends ? { extends: t.extends } : {}),
    };
    const text = JSON.stringify(details);
    if (!part.length || part.reduce((sum, p) => sum + p.length, text.length) > SIZE) {
      close();
      starts.push(i);
      part = [];
    }
    part.push(text);
  });
  close();

  const head: Omit<TablesFile, 'tables'> = {
    source: SOURCE, licence: LICENCE,
    changes: 'Made from the tables of the Common Data Model of Microsoft. Only names, labels, data types and related tables are left, in another form.',
    folders, starts,
  };
  files.set('tables.json', `${JSON.stringify(head).slice(0, -1)},"tables":${lines(tables.map((t) => [t.name, t.label, folders.indexOf(t.folder)]))}}`);
  files.set('links.json', lines(tables.map((t) => [...new Set(t.relations.map((r) => numbers.get(r.table)!))].sort((a, b) => a - b)) satisfies LinksFile));

  // Upper and lower case do not matter in X++, so ItemID and ItemId are one field. It has the name that most tables use.
  const fields = new Map<string, { names: Map<string, number>; tables: number[] }>();
  tables.forEach((t, i) => {
    for (const { name } of t.fields) {
      const key = name.toLowerCase();
      const found = fields.get(key) ?? fields.set(key, { names: new Map(), tables: [] }).get(key)!;
      found.names.set(name, (found.names.get(name) ?? 0) + 1);
      if (found.tables.at(-1) !== i) found.tables.push(i);
    }
  });
  const sorted = [...fields.values()].map(({ names, tables: list }) => ({ name: [...names].sort(([a, n], [b, m]) => m - n || byName(a, b))[0][0], tables: list })).sort((a, b) => byName(a.name, b.name));
  files.set('fields.json', JSON.stringify({ names: sorted.map((f) => f.name), counts: sorted.map((f) => f.tables.length) } satisfies FieldsFile));
  const letters = Map.groupBy(sorted, (f) => letterOf(f.name));
  for (const [letter, list] of letters) files.set(`fields/${letter}.json`, `{\n${list.map((f) => `${JSON.stringify(f.name)}:${JSON.stringify(f.tables satisfies FieldTablesFile[string])}`).join(',\n')}\n}`);
  return files;
}

if (import.meta.main) {
  const reason = fetchCdm();
  if (reason) throw new Error(reason);
  const files = schemaFiles(cdmTables());
  const old = existsSync(FOLDER) ? (readdirSync(FOLDER, { recursive: true }) as string[]).filter((f) => f.endsWith('.json')) : [];
  const isSame = old.length === files.size && old.every((f) => readFileSync(join(FOLDER, f), 'utf8') === files.get(f.replaceAll('\\', '/')));
  if (process.argv[2] === 'check') {
    console.log(isSame ? 'The files of the schema explorer are up to date' : 'The files of the schema explorer are not up to date. Run npm run schema');
    process.exitCode = isSame ? 0 : 1;
  } else {
    rmSync(FOLDER, { recursive: true, force: true });
    for (const [name, text] of files) {
      mkdirSync(dirname(join(FOLDER, name)), { recursive: true });
      writeFileSync(join(FOLDER, name), text);
    }
    const size = [...files.values()].reduce((sum, text) => sum + Buffer.byteLength(text), 0);
    console.log(`${files.size} files, ${size.toLocaleString('en')} bytes, the longest has ${Math.max(...[...files.values()].map((t) => Buffer.byteLength(t))).toLocaleString('en')}`);
  }
}
