const CACHE_NAME = "aanya-pwa-v1";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icon-512.png",
  "./bridge.js",
  "./features.json"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);

  // External APIs (Gemini, Firebase, CDN) ko direct network pe jaane do
  if (url.origin !== location.origin) return;

  // Query string (?v=...) hata ke clean cache key use karo taaki bridge plugins offline bhi milein
  const cleanUrl = url.origin + url.pathname;

  event.respondWith(
    fetch(event.request)
      .then(networkRes => {
        if (networkRes && networkRes.ok) {
          const copy = networkRes.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(cleanUrl, copy));
        }
        return networkRes;
      })
      .catch(() => caches.match(cleanUrl).then(cached => cached || caches.match("./index.html")))
  );
});
