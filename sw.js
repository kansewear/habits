// Офлайн-кэш. При любом изменении файлов приложения увеличь VERSION и ?v= в index.html.
const VERSION = 'habits-v3';
const ASSETS = ['./', './index.html', './styles.css', './app.js', './manifest.webmanifest',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'];

// cache: 'reload' — мимо HTTP-кэша, чтобы в новую версию не попали старые файлы.
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION)
    .then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
// Чужие кэши этого домена не трогаем.
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('habits-') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Файлы одной версии отдаются только вместе, из одного кэша.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async c =>
    (await c.match(req, { ignoreSearch: true })) ||
    (req.mode === 'navigate' && await c.match('./index.html')) || fetch(req)));
});
