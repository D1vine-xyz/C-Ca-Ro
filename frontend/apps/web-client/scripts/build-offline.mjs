import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const dist = 'dist'
const assets = (await readdir(dist, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && entry.name !== 'sw.js')
  .map((entry) => join(entry.parentPath, entry.name).slice(dist.length + 1).replaceAll('\\', '/'))
  .sort()
const hash = createHash('sha256')
hash.update('caro-offline-v3')
for (const path of assets) hash.update(path).update(await readFile(join(dist, path)))
if (!assets.includes('index.html')) throw new Error('Missing app entry')
const source = `
const scope = self.registration.scope;
const prefix = 'caro-offline:' + scope + ':';
const cache = prefix + ${JSON.stringify(hash.digest('hex').slice(0, 20))};
const assets = ${JSON.stringify(assets)}.map((asset) => new URL(asset, scope).href);
const home = new URL('index.html', scope).href;
const assetDirectory = new URL('assets/', scope).href;
async function previousCache() {
  const keys = await caches.keys();
  return keys.filter(key => key.startsWith(prefix) && key !== cache).at(-1);
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cache).then(store => store.addAll(assets)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const previous = await previousCache();
    const keys = await caches.keys();
    // The previous page may still need hashed chunks while a tab is open.
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cache && key !== previous)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function openPage(request) {
  try {
    return await fetch(request, { cache: 'no-cache' });
  } catch (error) {
    const saved = await caches.match(home, { cacheName: cache });
    if (saved) return saved;
    throw error;
  }
}

async function openAsset(request) {
  const saved = await caches.match(request, { cacheName: cache });
  if (saved) return saved;
  const previous = await previousCache();
  const earlier = previous && await caches.match(request, { cacheName: previous });
  return earlier || fetch(request);
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  if (request.mode === 'navigate') {
    const target = new URL(request.url);
    target.search = '';
    if (target.href === scope || target.href === home) event.respondWith(openPage(request));
  } else if (request.url.startsWith(assetDirectory) || assets.includes(request.url)) {
    event.respondWith(openAsset(request));
  }
});
`
await writeFile(join(dist, 'sw.js'), source)
