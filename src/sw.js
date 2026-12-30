// Lets the app open without a connection. The build fills in the file list; a new list means a new cache.
const FILES = __FILES__, CACHE = 'headroom-__VERSION__'
addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())))
addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('headroom-') && k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim())))
addEventListener('fetch', e => {
  const { request: r } = e
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return // account and sync traffic is never cached
  // Some hosts send "Vary: Origin", which would hide saved files from the page. Built file names are unique, so it is safe to ignore.
  if (r.mode !== 'navigate') return e.respondWith(caches.match(r, { ignoreVary: true }).then(hit => hit ?? fetch(r)))
  // The page itself: newest version if the network answers within 3 seconds, otherwise the saved one.
  const saved = () => caches.match('./', { ignoreVary: true })
  e.respondWith(Promise.race([fetch(r), new Promise((_, no) => setTimeout(no, 3000))]).then(x => x.ok ? x : saved().then(s => s ?? x), () => saved().then(s => s ?? fetch(r))))
})
