const CACHE = 'aac-v3.2';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon1.svg',
  './icon2.svg'
];

self.addEventListener('install', e=>{
  e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()));
});

self.addEventListener('activate', e=>{
  e.waitUntil(
    caches.keys()
      .then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k))))
      .then(()=>self.clients.claim())
  );
});

self.addEventListener('fetch', e=>{
  if(e.request.method !== 'GET') return;

  // Network-First для HTML (с таймаутом 3 секунды)
  if(e.request.mode === 'navigate' || (e.request.headers.get('accept') || '').includes('text/html')){
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000); // Таймаут 3 сек
    
    e.respondWith(
      fetch(e.request, { signal: controller.signal })
        .then(res => {
          clearTimeout(timeoutId);
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
          return res;
        })
        .catch(() => {
          clearTimeout(timeoutId);
          // Если сеть отвалилась или вышли по таймауту — берем из кэша
          return caches.match(e.request).then(hit => hit || caches.match('./index.html'));
        })
    );
    return;
  }

  // Cache-First для остального (картинки, шрифты, скрипты)
  e.respondWith(
    caches.match(e.request).then(hit=>{
      if(hit) return hit;
      return fetch(e.request).then(res=>{
        // Не кэшируем "opaque" ответы (например, шрифты с CDN без CORS), чтобы не забивать квоту iOS
        if (res.type === 'opaque') return res;

        const copy = res.clone();
        caches.open(CACHE).then(c=>c.put(e.request, copy)).catch(()=>{});
        return res;
      }).catch(() => {
        // Если офлайн и файла нет в кэше — возвращаем честную ошибку 504, а не HTML
        return new Response('', { status: 504, statusText: 'Offline' });
      });
    })
  );
});
