import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { SCHEMA } from '../studio/schema.ts';

/** Fonts for other alphabets come when a text needs them. */
const RARE = /-(latin-ext|cyrillic|cyrillic-ext|greek|greek-ext|vietnamese)-/;
/** Only the editor for computers uses these. */
export const DESKTOP = /^assets\/(monaco-editor|editor\.worker|codicon)-/;

/** The files that a page can load, from its first script on. A worker or a font is there by its name in the text of a script or a style. */
export function filesOf(files: Map<string, string | Uint8Array>, page: string): Set<string> {
  const seen = new Set<string>();
  const names = [...files.keys()].filter((name) => name.startsWith('assets/'));
  const visit = (name: string): void => {
    if (seen.has(name)) return;
    seen.add(name);
    const text = files.get(name);
    if (typeof text === 'string') for (const other of names) if (text.includes(other.slice('assets/'.length))) visit(other);
  };
  visit(page);
  return seen;
}

/** Writes the service worker for the files of a build. studio: the files that only Studio needs. */
export function serviceWorker(files: Map<string, string | Uint8Array>, studio: Set<string> = new Set()): string {
  const hash = createHash('sha256');
  for (const [name, content] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) hash.update(`${name}\0`).update(content).update('\0');
  const html = files.get('index.html');
  if (html === undefined) throw new Error('The build has no index.html');
  const wanted = [...files.keys()].filter((f) => f !== 'index.html' && !RARE.test(f) && !f.endsWith('.map')).sort();
  const list = {
    version: hash.digest('hex').slice(0, 12),
    // The page itself is in here, so that it always belongs to the list of files.
    html: typeof html === 'string' ? html : new TextDecoder().decode(html),
    core: wanted.filter((f) => !DESKTOP.test(f) && !studio.has(f)),
    studio: wanted.filter((f) => studio.has(f)),
    desktop: wanted.filter((f) => DESKTOP.test(f)),
    schema: SCHEMA,
  };
  if (!list.desktop.some((f) => f.startsWith('assets/monaco-editor-'))) throw new Error('The files of the editor have other names now. Change them in src/offline');
  const source = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8');
  return source.replace('/* FILES */ null', () => JSON.stringify(list));
}
