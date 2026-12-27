import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin, type Rollup } from 'vite';
import { serviceWorker } from './src/offline/build.ts';

/**
 * The built page may only load its own files. Nothing can call eval or reach another server,
 * whatever a program does. The development server needs more, so it goes without this.
 */
const contentSecurityPolicy: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      injectTo: 'head-prepend',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'none'; script-src 'self'; worker-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; manifest-src 'self'; base-uri 'none'; form-action 'none'",
      },
    },
  ],
};

type Bundle = Rollup.OutputBundle;

/** The files that a page can load, from its first script on. A worker or a font is there by its name in the text of a script or a style. */
export function filesOf(bundle: Bundle, page: string): Set<string> {
  const seen = new Set<string>();
  const texts = new Map(Object.values(bundle).map((f) => [f.fileName, f.type === 'chunk' ? f.code : typeof f.source === 'string' ? f.source : '']));
  const names = [...texts.keys()].filter((name) => name.startsWith('assets/'));
  const visit = (name: string): void => {
    if (seen.has(name)) return;
    seen.add(name);
    const text = texts.get(name) ?? '';
    for (const other of names) if (text.includes(other.slice('assets/'.length))) visit(other);
  };
  visit(page);
  return seen;
}

/** Without internet, the page comes from the service worker. It has to know the files of the build. */
const offline: Plugin = {
  name: 'offline',
  apply: 'build',
  writeBundle({ dir }, bundle) {
    const files = new Map<string, string | Uint8Array>(Object.values(bundle).map((file) => [file.fileName, file.type === 'chunk' ? file.code : file.source]));
    for (const name of readdirSync('public')) files.set(name, readFileSync(join('public', name)));
    const playground = filesOf(bundle, 'index.html');
    const studio = [...filesOf(bundle, 'studio/index.html')].filter((name) => !playground.has(name));
    writeFileSync(join(dir!, 'sw.js'), serviceWorker(files, new Set(studio)));
  },
};

export default defineConfig({
  base: '/xforge/',
  plugins: [contentSecurityPolicy, offline],
  worker: { format: 'es' },
  build: {
    target: 'es2023',
    chunkSizeWarningLimit: 5000,
    rolldownOptions: { input: ['index.html', 'studio/index.html'] },
    // Every browser that can run this page can load modules ahead by itself.
    modulePreload: { polyfill: false },
  },
});
