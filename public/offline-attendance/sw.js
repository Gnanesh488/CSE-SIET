// Cache the public shell only. Never intercept application or API requests.
const cacheName = "siet-offline-register-3";
const files = ["index.html", "register.js", "style.css"].map(
  file => new URL(file, self.registration.scope).href,
);
self.addEventListener("install", event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  await cache.addAll(files.map(url => new Request(url, { cache: "reload" })));
  await self.skipWaiting();
})()));
self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const name of await caches.keys())
    if (name.startsWith("siet-offline-register-") && name !== cacheName)
      await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET" || !files.includes(event.request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(event.request) || fetch(event.request);
  })());
});
