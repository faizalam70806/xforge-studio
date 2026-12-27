// Keeps the page on the computer, so that it opens without internet. The build puts the list of files in.
// A new version waits until the next visit, so that a page never gets files of two versions.

const { version, html, core, ...more } = /* FILES */ null;
const PREFIX = 'xforge-';
const CACHE = PREFIX + version;
const BASE = new URL('./', location.href).pathname;

const ours = async () => (await caches.keys()).filter((name) => name.startsWith(PREFIX));

/** Puts files into the cache of this version. One that an older version has too is not loaded again. */
async function keep(files) {
  const cache = await caches.open(CACHE);
  await Promise.all(
    files.map(async (file) => {
      const url = BASE + file;
      if (await cache.match(url)) return;
      // The name of a file in assets changes with what is in it. The others keep their name.
      const isFixed = file.startsWith('assets/');
      const found = (isFixed && (await caches.match(url))) || (await fetch(url, { cache: isFixed ? 'default' : 'reload' }));
      if (!found.ok) throw new Error(`${file}: ${found.status}`);
      await cache.put(url, found);
    }),
  );
}

async function install() {
  // The big editor is only for computers, and Studio only for whoever has opened it. They get the new ones too.
  const old = (await Promise.all((await ours()).map(async (name) => (await caches.open(name)).keys()))).flat().map(({ url }) => url);
  const had = (part) => old.some((url) => url.includes(part));
  await keep([...core, ...(had('/monaco-editor-') ? more.desktop : []), ...(had('/studio/') ? more.studio : [])]);
}

async function activate() {
  // Another tab can still have the version before this one.
  const before = (await ours()).filter((name) => name !== CACHE);
  await Promise.all(before.slice(0, -1).map((name) => caches.delete(name)));
  await self.clients.claim();
}

async function answer(request, path) {
  const found = (await (await caches.open(CACHE)).match(path)) ?? (await caches.match(path));
  if (found) return found;
  const response = await fetch(request);
  if (response.ok && path.startsWith(`${BASE}assets/`)) await (await caches.open(CACHE)).put(path, response.clone());
  return response;
}

async function page(request, path) {
  const { waiting } = self.registration;
  if (waiting && (await self.clients.matchAll({ type: 'window' })).length <= 1) waiting.postMessage('use');
  if (path) return answer(request, path);
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(activate()));
self.addEventListener('message', (event) => {
  if (event.data === 'use') event.waitUntil(self.skipWaiting());
  else event.waitUntil(keep(more[event.data]));
});
self.addEventListener('fetch', (event) => {
  const { method, mode, url } = event.request;
  const { origin, pathname } = new URL(url);
  if (method !== 'GET' || origin !== location.origin || !pathname.startsWith(BASE)) return;
  if (mode !== 'navigate') event.respondWith(answer(event.request, pathname));
  else if (pathname === BASE || pathname === `${BASE}index.html`) event.respondWith(page());
  else if (pathname === `${BASE}studio/`) event.respondWith(page(event.request, `${pathname}index.html`));
});
