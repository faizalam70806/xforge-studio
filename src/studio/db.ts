// The storage of Studio in this browser. It is a database of its own: nothing here can touch the files of the playground.

import type { StoredData } from '../engine/data/store.ts';
import { openStorage, Stores } from '../store/db.ts';
import type { Schema } from './synchronize.ts';
import { isObject, type Change, type Stored, type StoredObject, type StoredSolution } from './solution.ts';

type Message = { t: 'change'; change: Change } | { t: 'data'; solution: string };

/** Rows and schema of a solution are in the same store. */
const schemaOf = (solution: string): string => `${solution}:schema`;

export class StudioDatabase extends Stores<Message> {
  static async open(): Promise<StudioDatabase> {
    return new StudioDatabase(await openStorage('xforge-studio', 1, (db) => {
      db.createObjectStore('solutions', { keyPath: 'id' });
      db.createObjectStore('objects', { keyPath: 'id' }).createIndex('solution', 'solution');
      db.createObjectStore('data');
    }));
  }

  solutions(): Promise<StoredSolution[]> {
    return this.read('solutions', (s) => s.getAll());
  }

  objects(solution: string): Promise<StoredObject[]> {
    return this.read('objects', (s) => s.index('solution').getAll(solution));
  }

  async save(change: { put: Stored[]; remove: string[] }): Promise<void> {
    const objects = change.put.filter(isObject);
    const solutions = change.put.filter((x): x is StoredSolution => !isObject(x));
    if (solutions.length) await this.write('solutions', undefined, (s) => solutions.forEach((x) => s.put(x)));
    await this.write('objects', { t: 'change', change }, (s) => {
      for (const x of objects) s.put(x);
      for (const id of change.remove) s.delete(id);
    });
  }

  loadData(solution: string): Promise<StoredData | undefined> {
    return this.read('data', (s) => s.get(solution));
  }

  saveData(solution: string, data: StoredData | undefined): Promise<void> {
    return this.write('data', { t: 'data', solution }, (s) => void (data ? s.put(data, solution) : s.delete(solution)));
  }

  /** What the database of a solution looks like since the last Synchronize. */
  loadSchema(solution: string): Promise<Schema | undefined> {
    return this.read('data', (s) => s.get(schemaOf(solution)));
  }

  saveSchema(solution: string, schema: Schema): Promise<void> {
    return this.write('data', undefined, (s) => void s.put(schema, schemaOf(solution)));
  }

  async removeSolution(id: string): Promise<void> {
    const objects = await this.objects(id);
    await this.write('objects', undefined, (s) => objects.forEach((o) => s.delete(o.id)));
    await this.write('data', undefined, (s) => {
      s.delete(id);
      s.delete(schemaOf(id));
    });
    await this.write('solutions', undefined, (s) => void s.delete(id));
  }
}
