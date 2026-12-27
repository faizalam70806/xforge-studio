// Gives the objects of a solution to the engine, in the files that it knows. The XML stays the truth: these files are made new each time.

import { writeEnumFile, SYSTEM_ENUMS } from '../engine/enums.ts';
import { readLabels, writeLabels } from '../engine/labels.ts';
import { type Diagnostic, type SourceFile } from '../engine/source.ts';
import { splitTableFile, TABLE_KINDS, VALID_FROM, VALID_TO, writeTableFile, type FieldDesign } from '../engine/tables.ts';
import { EXTENDED, typeName, type ExtendedType } from '../engine/types.ts';
import { ObjectFile, parentOf, type Path } from './object-file.ts';

/** An object as the engine needs it. */
export interface Source {
  id: string;
  name: string;
  file: ObjectFile;
  /** The text of the code editor, when it is not the code of the file: somebody is in the middle of a change. */
  draft?: string;
}

/** Something that is wrong, and where. A line is in the code, a path is in the design. */
export interface Problem {
  id: string;
  message: string;
  path?: Path;
  tag?: string;
  line?: number;
  col?: number;
  /** What the engine said, for the marks in the code editor. */
  diagnostic?: Diagnostic;
}

export interface EngineFiles {
  files: SourceFile[];
  /** What is wrong with the data types. The engine does not see them, so that only what uses them has to wait. */
  problems: Problem[];
}

const BASE: Record<string, string> = { String: 'str', Int: 'int', Int64: 'int64', Real: 'real', Date: 'date', UtcDateTime: 'utcdatetime', Guid: 'guid', Container: 'container', Time: 'int', Enum: 'enum' };
const systemTypes = new Map(EXTENDED.map((t): [string, ExtendedType] => [t.name.toLowerCase(), t]));

const baseOf = (type: string): string => type.replace(/^AxEdt|^AxTableField/, '');
/** What a field or a data type is in the code: AxTableFieldString is a str. */
export const codeType = (type: string): string => BASE[baseOf(type)] ?? '';

/** What a data type comes down to. type is as in the code: str 20, real, enum NoYes. */
export interface Resolved {
  type: string;
  label: string;
}

/** Finds out what the data types of a solution are. */
export class DataTypes {
  readonly own: Map<string, Source>;
  private readonly enums: Map<string, string>;
  readonly problems: Problem[] = [];
  private readonly found = new Map<string, Resolved | undefined>();

  constructor(sources: Source[]) {
    this.own = new Map(sources.filter((s) => s.file.kind === 'AxEdt').map((s) => [s.name.toLowerCase(), s]));
    this.enums = new Map([...SYSTEM_ENUMS.map((e) => e.name), ...sources.filter((s) => s.file.kind === 'AxEnum').map((s) => s.name)].map((n) => [n.toLowerCase(), n]));
  }

  /** Gives back nothing for a data type that nobody knows, or that is wrong. */
  of(name: string): Resolved | undefined {
    const key = name.toLowerCase();
    if (this.found.has(key)) return this.found.get(key);
    // One that extends itself, over others or not, comes here again.
    this.found.set(key, undefined);
    const source = this.own.get(key);
    const system = systemTypes.get(key);
    const result = source ? this.resolve(source) : system && { type: system.type.k === 'enum' ? `enum ${system.type.name}` : typeName(system.type), label: '' };
    this.found.set(key, result);
    return result;
  }

  private resolve({ id, file, name }: Source): Resolved | undefined {
    const base = BASE[baseOf(file.typeOf(''))];
    const above = file.value('', 'Extends');
    const label = file.value('', 'Label');
    const wrong = (message: string, tag: string): undefined => void this.problems.push({ id, message, path: '', tag });
    if (above) {
      const parent = this.of(above);
      if (!parent) {
        const isOwn = this.own.has(above.toLowerCase());
        return wrong(isOwn ? `${name} extends ${above}, which has a mistake itself or leads back to ${name}.` : `The data type ${above} does not exist in this solution. If it belongs to Dynamics 365, it is not supported yet.`, 'Extends');
      }
      if (parent.type.split(' ')[0] !== base) return wrong(`${name} is ${aWord(base)}, but ${above} is ${aWord(parent.type.split(' ')[0])}. Both have to be the same.`, 'Extends');
      return { type: parent.type, label: label || parent.label };
    }
    if (base === 'enum') {
      const enumType = file.value('', 'EnumType');
      const known = this.enums.get(enumType.toLowerCase());
      return known ? { type: `enum ${known}`, label } : wrong(enumType ? `The enum ${enumType} does not exist in this solution. If it belongs to Dynamics 365, it is not supported yet.` : `${name} needs an enum. Choose one as its Enum Type.`, 'EnumType');
    }
    if (base === undefined) return wrong(`Studio does not know the kind of data type that ${name} is.`, 'Name');
    const size = Number(file.value('', 'StringSize'));
    // -1 is a text without an end.
    return { type: base === 'str' && size > 0 ? `str ${size}` : base, label };
  }
}

const aWord = (word: string): string => `${/^[aeiu]/.test(word) ? 'an' : 'a'} ${word}`;

/** The files for the engine. The id of each one is that of its object. */
export function engineFiles(sources: Source[], labels: { id: string; name: string; text: string }[] = []): EngineFiles {
  const types = new DataTypes(sources);
  const files = sources.flatMap((source): SourceFile[] => {
    const { id, name, file } = source;
    const code = source.draft ?? (file.hasCode ? file.code : '');
    switch (file.kind) {
      case 'AxClass':
        return [{ id, name, kind: 'class', text: code }];
      case 'AxEnum':
        return [{ id, name, kind: 'enum', text: enumText(file) }];
      case 'AxEdt': {
        const found = types.of(name);
        return found ? [{ id, name, kind: 'edt', text: found.type }] : [];
      }
      case 'AxTable':
        return [{ id, name, kind: 'table', text: tableText(id, file, code, types) }];
    }
  });
  files.push(...labels.map(({ id, name, text }): SourceFile => ({ id, name, kind: 'label', text: writeLabels(readLabels(text)) })));
  return { files, problems: types.problems };
}

function enumText(file: ObjectFile): string {
  const paths = file.list('', 'EnumValues');
  // F&O leaves a 0 out. When no element has a number, their order counts.
  const hasNumbers = paths.some((p) => file.written(p, 'Value') !== undefined);
  return writeEnumFile({
    extensible: file.value('', 'IsExtensible').toLowerCase() === 'true',
    elements: paths.map((p, i) => ({ name: file.value(p, 'Name'), label: file.value(p, 'Label'), value: hasNumbers ? Number(file.value(p, 'Value')) : i })),
  });
}

function tableText(id: string, file: ObjectFile, code: string, types: DataTypes): string {
  const fields = file.list('', 'Fields').map((p): FieldDesign => {
    const edt = file.value(p, 'ExtendedDataType');
    const base = BASE[baseOf(file.typeOf(p))];
    const found = edt ? types.of(edt)?.type.split(' ')[0] : undefined;
    if (found && base && found !== base) types.problems.push({ id, path: p, tag: 'ExtendedDataType', message: `The field ${file.value(p, 'Name')} is ${aWord(base)}, but the data type ${edt} is ${aWord(found)}. Choose another data type, or make a field of that type.` });
    if (base === 'enum' && !edt && !file.value(p, 'EnumType')) types.problems.push({ id, path: p, tag: 'EnumType', message: `The field ${file.value(p, 'Name')} needs an enum. Choose one as its Enum Type.` });
    return { name: file.value(p, 'Name'), type: edt || basicType(file, p), label: file.value(p, 'Label') || (edt && types.of(edt)?.label) || '', mandatory: file.isYes(p, 'Mandatory') };
  });
  const periods = /^(date|utcdatetime)$/i.exec(file.value('', 'ValidTimeStateFieldType'))?.[0];
  const indexes = file.list('', 'Indexes');
  for (const p of unfinished(file)) types.problems.push({ id, path: p, tag: 'DataField', message: `Choose the Data Field that stands here in the index ${file.value(parentOf(p), 'Name')}.` });
  const key = indexes.find((p) => file.isYes(p, 'ValidTimeStateKey'));
  // F&O adds these two fields itself.
  if (periods) for (const name of [VALID_FROM, VALID_TO]) if (!fields.some((f) => f.name.toLowerCase() === name.toLowerCase())) fields.push({ name, type: periods.toLowerCase(), label: '', mandatory: true });
  const above = file.value('', 'Extends');
  const relation = file.value('', 'InstanceRelationType');
  return writeTableFile(code, {
    label: file.value('', 'Label'),
    type: TABLE_KINDS.find((k) => k === file.value('', 'TableType')) ?? 'Regular',
    company: file.isYes('', 'SaveDataPerCompany'),
    created: file.isYes('', 'CreatedDateTime') || file.isYes('', 'CreatedBy'),
    modified: file.isYes('', 'ModifiedDateTime') || file.isYes('', 'ModifiedBy'),
    ...(above ? { extends: above } : {}),
    ...(file.isYes('', 'Abstract') ? { abstract: true } : {}),
    ...(relation ? { relation } : {}),
    ...(periods ? { periods: { type: periods.toLowerCase() === 'date' ? 'Date' : 'UtcDateTime', index: key ? file.value(key, 'Name') : '', gaps: !key || file.value(key, 'ValidTimeStateMode').toLowerCase() !== 'nogap' } } : {}),
    fields,
    indexes: indexes.map((p) => ({ name: file.value(p, 'Name'), unique: !file.isYes(p, 'AllowDuplicates'), fields: file.list(p, 'Fields').map((f) => file.value(f, 'DataField')) })),
  });
}

/** The fields of indexes that nobody has chosen yet. */
const unfinished = (file: ObjectFile): Path[] => file.list('', 'Indexes').flatMap((p) => file.list(p, 'Fields')).filter((f) => !file.value(f, 'DataField'));

/** The type of a field without a data type. */
function basicType(file: ObjectFile, path: Path): string {
  const base = BASE[baseOf(file.typeOf(path))] ?? 'str';
  if (base === 'enum') return file.value(path, 'EnumType') || 'NoYes';
  const size = Number(file.value(path, 'StringSize'));
  return base === 'str' && size > 0 ? `str ${size}` : base;
}

/** Turns what the engine says about its files into places in the objects. */
export function problemsOf(diagnostics: Diagnostic[], files: SourceFile[], sources: Source[]): Problem[] {
  return diagnostics.flatMap((d): Problem | Problem[] => {
    const { file: id, message, line, col } = d;
    const file = sources.find((s) => s.id === id)?.file;
    const text = files.find((f) => f.id === id)?.text ?? '';
    if (file?.kind === 'AxEnum') return { id, message, path: line > 1 ? `EnumValues/${line - 2}` : '' };
    if (file?.kind !== 'AxTable') return { id, message, line, col, diagnostic: d };
    const { at } = splitTableFile(text);
    if (d.start < at - 1) return { id, message, line, col, diagnostic: d };
    // The first line of the design has the settings. Each field and each index has a line of its own.
    const first = text.slice(0, at).split('\n').length;
    const fields = text.slice(at).split('\n').findIndex((l) => l.startsWith('],"indexes"'));
    const row = line - first;
    if (row < 1) return { id, message, path: '' };
    const path = row < fields ? `Fields/${row - 1}` : `Indexes/${row - fields - 1}`;
    // Such an index has its own message already.
    if (unfinished(file).some((f) => parentOf(f) === path)) return [];
    return { id, message, path: file.has(path) ? path : '' };
  });
}
