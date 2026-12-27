// The tables of F&O that the schema explorer shows. `npm run schema` makes the files from Microsoft's Common Data Model.
// The page loads them one by one, when somebody needs them.

/** The files never change under this name. When the script writes something else into them, the name has to change too. */
export const SCHEMA = 'schema/c61b84d/';
export const COMMIT = 'c61b84d402a0dad68156ed9536f9f4084fa2607a';
export const SOURCE = `https://github.com/microsoft/CDM/tree/${COMMIT}/schemaDocuments/core/operationsCommon/Tables`;
export const LICENCE = 'https://creativecommons.org/licenses/by/4.0/';
/** When the source was written. */
export const STATE = 'March 2022';

/** tables.json: all tables, sorted by their names. The number of a table is its place in this list. */
export interface TablesFile {
  source: string;
  licence: string;
  changes: string;
  /** Such as Finance/AccountsReceivable/Group: the area, the module and the table group. */
  folders: string[];
  /** The first table of each file with details. */
  starts: number[];
  tables: [name: string, label: string, folder: number][];
}
/** links.json: for each table the numbers of the tables that it points to. */
export type LinksFile = number[][];
/** fields.json: every name of a field, sorted, and how many tables have it. */
export interface FieldsFile {
  names: string[];
  counts: number[];
}
/** fields/i.json: for each field with this first letter the numbers of its tables. */
export type FieldTablesFile = Record<string, number[]>;
/** tables/12.json: one table after the other. */
export interface TableDetails {
  /** Name, type, label, and a 1 when the source says that the field cannot be empty. */
  fields: [name: string, type: string, label?: string, required?: 1][];
  relations: [name: string, table: string][];
  /** The table whose fields this one has too. */
  extends?: string;
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** Upper and lower case are the same in X++. */
export const byName = (a: string, b: string): number => compare(a.toLowerCase(), b.toLowerCase()) || compare(a, b);
/** The file with the tables of a field. */
export const letterOf = (field: string): string => (/^[a-z]/i.exec(field)?.[0] ?? '_').toLowerCase();

export interface Table {
  name: string;
  label: string;
  /** Such as Finance, Accounts receivable, Group. */
  place: string[];
}

/** AccountsReceivable becomes Accounts receivable. Short forms such as GAB or RCash stay. */
const inWords = (name: string): string => name.replace(/([a-z])([A-Z])(?=[a-z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`);

/** All tables, with the links between them. */
export class Tables {
  readonly all: Table[];
  private readonly numbers: Map<string, number>;
  private readonly starts: number[];
  private readonly to: number[][];
  private readonly from: number[][];

  constructor({ tables, folders, starts }: TablesFile, links: LinksFile) {
    const places = folders.map((f) => f.split('/').map(inWords));
    this.all = tables.map(([name, label, folder]) => ({ name, label, place: places[folder] }));
    this.numbers = new Map(tables.map(([name], i) => [name.toLowerCase(), i]));
    this.starts = starts;
    this.to = links;
    this.from = tables.map(() => []);
    links.forEach((list, i) => list.forEach((other) => this.from[other].push(i)));
  }

  get(name: string): Table | undefined {
    return this.all[this.numbers.get(name.toLowerCase()) ?? -1];
  }

  /** The tables that this one points to. */
  targets(name: string): string[] {
    return this.to[this.numbers.get(name.toLowerCase()) ?? -1]?.map((i) => this.all[i].name) ?? [];
  }

  /** The tables that point to this one. */
  pointing(name: string): string[] {
    return this.from[this.numbers.get(name.toLowerCase()) ?? -1]?.map((i) => this.all[i].name) ?? [];
  }

  /** How many tables point to this one. Everybody knows the tables with a high number. */
  weight(name: string): number {
    return this.from[this.numbers.get(name.toLowerCase()) ?? -1]?.length ?? 0;
  }

  /** Where the details of a table are: the number of the file, and the place in it. */
  fileOf(name: string): [file: number, at: number] | undefined {
    const number = this.numbers.get(name.toLowerCase());
    if (number === undefined) return undefined;
    const file = this.starts.findLastIndex((start) => start <= number);
    return [file, number - this.starts[file]];
  }
}

/** Loads the files, each of them once. */
export class SchemaFiles {
  private readonly loaded = new Map<string, Promise<unknown>>();
  private readonly read: (name: string) => Promise<unknown>;

  constructor(read: (name: string) => Promise<unknown>) {
    this.read = read;
  }

  private file<T>(name: string): Promise<T> {
    let found = this.loaded.get(name);
    if (!found) {
      found = this.read(name);
      this.loaded.set(name, found);
      // Without internet it can work the next time.
      found.catch(() => this.loaded.delete(name));
    }
    return found as Promise<T>;
  }

  private both: Promise<Tables> | undefined;
  tables(): Promise<Tables> {
    this.both ??= Promise.all([this.file<TablesFile>('tables'), this.file<LinksFile>('links')]).then(([tables, links]) => new Tables(tables, links));
    this.both.catch(() => (this.both = undefined));
    return this.both;
  }

  fields(): Promise<FieldsFile> {
    return this.file('fields');
  }

  /** The names of the tables with a field. */
  async tablesWith(field: string): Promise<{ field: string; tables: string[] } | undefined> {
    const [tables, lists] = await Promise.all([this.tables(), this.file<FieldTablesFile>(`fields/${letterOf(field)}`)]);
    const name = Object.hasOwn(lists, field) ? field : Object.keys(lists).find((n) => n.toLowerCase() === field.toLowerCase());
    return name === undefined ? undefined : { field: name, tables: lists[name].map((i) => tables.all[i].name) };
  }

  async details(name: string): Promise<TableDetails | undefined> {
    const at = (await this.tables()).fileOf(name);
    return at && (await this.file<TableDetails[]>(`tables/${at[0]}`))[at[1]];
  }
}
