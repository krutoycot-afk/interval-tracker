const CACHE = 'freq-tracker-v13';
const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './sync.js',
  './app.js',
  './manifest.json'
];
const OPTIONAL_ASSETS = ['./icon-192.png', './icon-512.png'];

self.addEventListener('install', e=>{
  e.waitUntil(
    caches.open(CACHE).then(async c=>{
      await c.addAll(CORE_ASSETS);
      await Promise.allSettled(OPTIONAL_ASSETS.map(u=> c.add(u)));
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', e=>{
  e.waitUntil(
    caches.keys().then(keys=>Promise.all(
      keys.filter(k=>k!==CACHE).map(k=>caches.delete(k))
    )).then(()=>self.clients.claim())
  );
});

self.addEventListener('fetch', e=>{
  if(e.request.url.includes('api.github.com')) return;
  e.respondWith(
    caches.match(e.request).then(r=> r || fetch(e.request).then(res=>{
      if(res && res.ok && e.request.method === 'GET'){
        const copy = res.clone();
        caches.open(CACHE).then(c=>c.put(e.request, copy)).catch(()=>{});
      }
      return res;
    }).catch(()=>caches.match('./index.html')))
  );
});
