import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const dist = 'dist'
const assets = (await readdir(dist, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && entry.name !== 'sw.js')
  .map((entry) => join(entry.parentPath, entry.name).slice(dist.length + 1).replaceAll('\\', '/'))
  .sort()
const hash = createHash('sha256')
hash.update('caro-offline-v2')
for (const path of assets) hash.update(path).update(await readFile(join(dist, path)))
if (!assets.includes('index.html')) throw new Error('Missing app entry')
const source = `
const scope = self.registration.scope;
const prefix = 'caro-offline:' + scope + ':';
const cache = prefix + ${JSON.stringify(hash.digest('hex').slice(0, 20))};
const assets = ${JSON.stringify(assets)}.map((asset) => new URL(asset, scope).href);
const home = new URL('index.html', scope).href;
self.addEventListener('install', (event) => {
  // Existing tabs can still need lazily loaded chunks from the previous build.
  event.waitUntil(caches.open(cache).then((store) => store.addAll(assets)));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith(prefix) && key !== cache).map((key) => caches.delete(key)),
  )).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  if (request.mode === 'navigate') {
    const target = new URL(request.url);
    target.search = '';
    if (target.href !== scope && target.href !== home) return;
    event.respondWith(caches.open(cache).then((store) => store.match(home)).then((saved) => saved || fetch(request)));
  } else if (assets.includes(request.url)) {
    event.respondWith(caches.open(cache).then((store) => store.match(request)).then((saved) => saved || fetch(request)));
  }
});
`
await writeFile(join(dist, 'sw.js'), source)
