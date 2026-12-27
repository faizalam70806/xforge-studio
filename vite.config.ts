import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, minifySync, type Plugin } from 'vite';
import { filesOf, serviceWorker } from './src/offline/build.ts';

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

/** Without internet, the page comes from the service worker. It has to know the files of the build. */
const offline: Plugin = {
  name: 'offline',
  apply: 'build',
  writeBundle({ dir }, bundle) {
    const files = new Map<string, string | Uint8Array>(Object.values(bundle).map((file) => [file.fileName, file.type === 'chunk' ? file.code : file.source]));
    // The folder with the tables of F&O is not in here. The service worker keeps those files that somebody has opened.
    for (const { name } of readdirSync('public', { withFileTypes: true }).filter((entry) => entry.isFile())) files.set(name, readFileSync(join('public', name)));
    const playground = filesOf(files, 'index.html');
    const studio = [...filesOf(files, 'studio/index.html')].filter((name) => !playground.has(name));
    const { code, errors } = minifySync('sw.js', serviceWorker(files, new Set(studio)));
    if (errors.length) throw new Error(errors[0].message);
    writeFileSync(join(dir!, 'sw.js'), code);
  },
};

export default defineConfig({
  base: '/xforge-studio/',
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
