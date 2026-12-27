// The database of a solution: which tables it has since the last Synchronize, and what a change does to their rows.

import type { StoredData } from '../engine/data/store.ts';
import type { ProjectRows } from '../store/rows.ts';
import type { StudioDatabase } from './db.ts';
import type { Source } from './engine-files.ts';
import { losses, plansFor, refusals, rowsAfter, type Plan, type Schema } from './synchronize.ts';

export interface Change extends Plan {
  /** Why the database does not take it. Then the table stays as it is. */
  refused: string[];
  /** How many rows lose something. */
  losing: number;
}

export class SolutionDatabase {
  private readonly db: StudioDatabase | undefined;
  private readonly rows: ProjectRows;
  /** For a browser that stores nothing. */
  private readonly memory = new Map<string, Schema>();

  constructor(db: StudioDatabase | undefined, rows: ProjectRows) {
    this.db = db;
    this.rows = rows;
  }

  private async schema(solution: string): Promise<Schema> {
    return this.memory.get(solution) ?? (await this.db?.loadSchema(solution).catch(() => undefined)) ?? {};
  }

  /** What Synchronize would do for these tables now. */
  async changes(solution: string, sources: Source[], wanted: Source[]): Promise<{ changes: Change[]; notes: string[]; same: number }> {
    const schema = await this.schema(solution);
    const { plans, notes, same } = plansFor(schema, sources, wanted);
    const { tables } = plans.length ? await this.rows.of(solution) : { tables: {} as StoredData['tables'] };
    const changes = plans.map((plan): Change => {
      const key = plan.name.toLowerCase();
      return { ...plan, refused: refusals(schema[key], plan, tables[key]), losing: losses(plan, tables[key]) };
    });
    return { changes, notes, same };
  }

  async take(solution: string, changes: Change[]): Promise<void> {
    const schema = { ...(await this.schema(solution)) };
    const data = await this.rows.of(solution);
    const tables = { ...data.tables };
    let isOther = false;
    for (const plan of changes) {
      if (plan.refused.length) continue;
      const key = plan.name.toLowerCase();
      if (plan.after) schema[key] = plan.after;
      else delete schema[key];
      const stored = tables[key];
      if (!stored || !plan.lost.length) continue;
      const rest = rowsAfter(plan, stored);
      if (rest) tables[key] = rest;
      else delete tables[key];
      isOther = true;
    }
    if (isOther) await this.rows.set(solution, { ...data, tables });
    if (!this.db) this.memory.set(solution, schema);
    else await this.db.saveSchema(solution, schema).catch((e: unknown) => {
      // The storage is full, or the browser does not let the page store anything. It works until the page closes.
      this.memory.set(solution, schema);
      throw e;
    });
  }

  /** Deletes the rows of one table. Gives back what was there, for an undo. */
  async empty(solution: string, table: string): Promise<StoredData> {
    const data = await this.rows.of(solution);
    const key = table.toLowerCase();
    const stored = data.tables[key];
    if (stored) await this.rows.set(solution, { ...data, tables: { ...data.tables, [key]: { ...stored, rows: [] } } });
    return data;
  }
}
