// Subir CACHE en cada versión nueva para que los equipos la descarguen
const CACHE = 'rebobina-v2.2.0';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'songs.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'fonts/fraunces-latin-600-normal.woff2', 'fonts/fraunces-latin-600-italic.woff2', 'fonts/fraunces-latin-700-italic.woff2', 'fonts/archivo-latin-standard-normal.woff2',
  'assets/wood-v.jpg', 'assets/wood-h.jpg', 'assets/sleeve.jpg', 'assets/card-front.webp', 'assets/card-front-s.webp', 'assets/card-back-s.webp',
  'assets/vinyl.webp', 'assets/label.webp', 'assets/chip.webp', 'assets/turntable.webp', 'assets/arm.webp'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // Spotify, iTunes y MusicBrainz van directo
  if (/\.(mp4|mp3)$/.test(u.pathname)) return;                                   // el video de la intro va directo (permite pedir por partes)
  e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); return r; })
    .catch(() => caches.match(e.request, {ignoreSearch: true})));
});
