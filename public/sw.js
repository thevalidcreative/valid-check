/* Keeps the door scanner's page on the device, so it can be reopened without a
   connection. Guest data is not cached here: the page keeps that in IndexedDB. */
const CACHE = "validcheck-door-v1";
const MAX = 400;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const keep = async (request, response) => {
  if (!response.ok || response.redirected) return;
  const cache = await caches.open(CACHE);
  await cache.put(request, response);
  const keys = await cache.keys();
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX))) await cache.delete(old);
};

// The page's own files loaded before this worker existed, so it lists them once.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "keep") return;
  event.waitUntil(
    Promise.all(
      event.data.urls.map(async (url) => {
        try {
          const isPage = new URL(url).pathname.startsWith("/door/");
          if (isPage || !(await caches.match(url))) await keep(url, await fetch(url));
        } catch {}
      }),
    ).then(() => event.source?.postMessage({ type: "kept" })),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  // File names change with their contents, so a saved copy is never out of date.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then(
        (saved) =>
          saved ??
          fetch(request).then((response) => {
            event.waitUntil(keep(request, response.clone()));
            return response;
          }),
      ),
    );
  } else if (request.mode === "navigate" && url.pathname.startsWith("/door/")) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          event.waitUntil(keep(url.origin + url.pathname, response.clone()));
          return response;
        })
        .catch(async () => (await caches.match(url.origin + url.pathname)) ?? Response.error()),
    );
  }
});
