// The playground must not become bigger because of Studio. Run it after a build: node tests/playground-size.ts [folder]
//
// It adds up every file that index.html can load, whatever somebody does there: scripts, styles, workers and fonts,
// and the files that the browser asks for by itself.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DESKTOP, filesOf } from '../src/offline/build.ts';

/** What the page of commit 561bac5 loads, the last one without Studio, built with the same tools. */
const LIMITS = { computer: 6_515_141, phone: 1_817_131 };

const dir = process.argv[2] ?? 'dist';
if (!existsSync(join(dir, 'index.html'))) throw new Error(`There is no page in ${dir}. Run npm run build first`);
const files = new Map<string, string | Uint8Array>();
for (const name of readdirSync(dir, { recursive: true }) as string[]) {
  if (statSync(join(dir, name)).isFile()) files.set(name, /\.(js|css|html)$/.test(name) ? readFileSync(join(dir, name), 'utf8') : readFileSync(join(dir, name)));
}
const wanted = [...filesOf(files, 'index.html'), 'sw.js', 'manifest.webmanifest', 'icon.svg'];
const total = (names: string[]): number => names.reduce((sum, name) => sum + statSync(join(dir, name)).size, 0);
const inWords = (n: number): string => n.toLocaleString('en');
for (const [device, size] of Object.entries({ computer: total(wanted), phone: total(wanted.filter((name) => !DESKTOP.test(name))) })) {
  const limit = LIMITS[device as keyof typeof LIMITS];
  console.log(`The playground on a ${device}: ${inWords(size)} bytes. Before Studio it was ${inWords(limit)}, so ${size > limit ? `${inWords(size - limit)} more` : `${inWords(limit - size)} less`}`);
  if (size > limit) process.exitCode = 1;
}
