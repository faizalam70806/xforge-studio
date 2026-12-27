// The tables of Dynamics 365 F&O in Microsoft's Common Data Model: https://github.com/microsoft/CDM
// The documents have the licence CC BY 4.0. They are not part of this repo, only small files that are made from them.
// This gets one fixed commit and keeps it beside the packages.

import { execFileSync } from 'node:child_process';
import { existsSync, globSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { COMMIT } from '../src/studio/schema.ts';

const CACHE = new URL('../node_modules/.cache/', import.meta.url).pathname;
const FOLDER = join(CACHE, `CDM-${COMMIT.slice(0, 12)}`);
const TABLES = 'schemaDocuments/core/operationsCommon/Tables';

/** Gives back the reason when the files cannot be here. */
export function fetchCdm(): string | undefined {
  if (existsSync(FOLDER)) return undefined;
  const fresh = `${FOLDER}.new`;
  rmSync(fresh, { recursive: true, force: true });
  mkdirSync(fresh, { recursive: true });
  const git = (...args: string[]): void => void execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'advice.detachedHead=false', ...args], { cwd: fresh, stdio: 'pipe', timeout: 300_000 });
  try {
    git('init', '-q');
    git('remote', 'add', 'origin', 'https://github.com/microsoft/CDM.git');
    // Only the tables, and not their older versions such as CustTable.1.0.cdm.json.
    git('sparse-checkout', 'set', '--no-cone', '/LICENSE', `/${TABLES}/**`, '!*.[0-9]*.cdm.json');
    git('fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', COMMIT);
    git('checkout', '-q', 'FETCH_HEAD');
  } catch (e) {
    rmSync(fresh, { recursive: true, force: true });
    if (process.env.CI) throw e;
    return 'the files of the Common Data Model come from GitHub once, and that did not work now';
  }
  renameSync(fresh, FOLDER);
  return undefined;
}

export interface CdmTable {
  name: string;
  label: string;
  /** Such as Finance/AccountsReceivable/Group. */
  folder: string;
  extends?: string;
  fields: { name: string; type: string; label: string; isRequired: boolean }[];
  relations: { name: string; table: string }[];
}

interface Attribute {
  name: string;
  dataType?: string;
  displayName?: string;
  isNullable?: boolean;
  entity?: { entityReference: string };
}

const VERSION = /\.\d+(\.\d+)*\.cdm\.json$/;

export function cdmTables(): CdmTable[] {
  return globSync('**/*.cdm.json', { cwd: join(FOLDER, TABLES) })
    .filter((path) => !VERSION.test(path) && !path.includes('manifest'))
    .map((path): CdmTable => {
      const text = readFileSync(join(FOLDER, TABLES, path), 'utf8').replace(/^\uFEFF/, '');
      const [{ entityName, displayName, extendsEntity, hasAttributes = [] }] = (JSON.parse(text) as { definitions: { entityName: string; displayName?: string; extendsEntity: string; hasAttributes?: Attribute[] }[] }).definitions;
      const parent = extendsEntity.slice(extendsEntity.lastIndexOf('/') + 1);
      return {
        name: entityName, label: displayName ?? '', folder: path.split(/[\\/]/).slice(0, -1).join('/'), ...(parent === 'Common' ? {} : { extends: parent }),
        fields: hasAttributes.filter((a) => !a.entity).map((a) => ({ name: a.name, type: a.dataType!, label: a.displayName ?? '', isRequired: !a.isNullable })),
        // The name in the source is Relationship_<name>Relationship.
        relations: hasAttributes.filter((a) => a.entity).map((a) => ({ name: a.name.replace(/^Relationship_(.*)Relationship$/, '$1'), table: a.entity!.entityReference })),
      };
    });
}
