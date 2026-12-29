/* Офлайн-оболочка. Network-first: онлайн всегда свежие файлы, офлайн — кэш.
   Пути относительные — работает на GitHub Pages в подпапке. */
const CACHE = "forge-static-v10";
const SHELL = [
  "./",
  "./index.html",
  "./styles.css?v=3",
  "./v2.css?v=2",
  "./app.js?v=10",
  "./app-ui.js?v=2",
  "./app-views.js?v=2",
  "./manifest.webmanifest",
  "./catalog.json",
  "./icon-192.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
