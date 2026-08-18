// Minimal service worker — caches the app shell so OVERDRIVE is installable
// and loads offline (single-player). Multiplayer still needs the live server.
const CACHE = 'overdrive-v2';
const SHELL = [
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './src/game.js', './src/track.js', './src/vehicle.js', './src/ai.js',
  './src/powerups.js', './src/hud.js', './src/weather.js', './src/audio.js',
  './src/cars.js', './src/net.js', './src/input.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

// Network-first: always fetch the latest when online (so updates reach players),
// fall back to the cache only when offline. Keeps single-player playable offline.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // never intercept websockets or cross-origin CDN (three.js) — let them go to network
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match(e.request))
  );
});
