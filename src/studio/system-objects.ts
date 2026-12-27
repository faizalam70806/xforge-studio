// What every solution can use without having it: the practice tables, and the data types and enums of the engine.

import { SYSTEM_ENUMS } from '../engine/enums.ts';
import { PRACTICE_TABLES } from '../engine/practice/tables.ts';
import { SYSTEM_FIELDS } from '../engine/tables.ts';
import { EXTENDED } from '../engine/types.ts';
import { writeModel } from '../store/fo-files.ts';
import { ObjectFile } from './object-file.ts';

/** In lower case. */
export const practiceNames = new Set([...PRACTICE_TABLES, ...SYSTEM_ENUMS, ...EXTENDED].map((x) => x.name.toLowerCase()));

/** Common has no fields and no code of its own. */
export const TABLES = PRACTICE_TABLES.map((t) => t.name).filter((name) => name !== 'Common').sort();
export const ENUMS = SYSTEM_ENUMS.map((e) => e.name).sort();
export const EDTS = [...new Set(EXTENDED.map((t) => t.name))].sort((a, b) => a.localeCompare(b, 'en'));

const files = new Map<string, ObjectFile | undefined>();
/** A practice table with the same nodes as an own one. */
export function practiceTable(name: string): ObjectFile | undefined {
  const table = PRACTICE_TABLES.find((t) => t.name.toLowerCase() === name.toLowerCase());
  if (!table) return undefined;
  if (!files.has(table.name)) {
    const { entries } = writeModel('Practice', [{ kind: 'table', name: table.name, text: table.text }]);
    files.set(table.name, ObjectFile.read(entries[0].text));
  }
  return files.get(table.name);
}

/** The elements of an enum of the system. */
export const enumElements = (name: string): string[] => SYSTEM_ENUMS.find((e) => e.name.toLowerCase() === name.toLowerCase())?.elements.map((x) => x.name) ?? [];

export const SYSTEM_FIELD_NAMES = SYSTEM_FIELDS.map((f) => f.name);
