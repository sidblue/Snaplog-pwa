self.addEventListener("install", (e) => {
  self.skipWaiting();
});

self.addEventListener("fetch", (e) => {
  // Pass-through fetch for now
  e.respondWith(fetch(e.request));
});
