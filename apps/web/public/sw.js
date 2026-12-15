const CACHE_PREFIX = "avoria-static-";
// Bump when deploying changed public assets with stable URLs.
const STATIC_CACHE = `${CACHE_PREFIX}v4`;
const STATIC_PATHS = ["/_next/static/", "/basis/", "/models/", "/icons/", "/images/", "/brand/"];
let cachePromise;

// The worker installs without precaching or taking over an open game session.
self.addEventListener("install", () => {});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== STATIC_CACHE)
      .map((name) => caches.delete(name)));
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Cache API ignores fragments, but Turbopack selects worker modules via #params.
  if (request.destination === "worker" || request.destination === "sharedworker" ||
      url.pathname.startsWith("/_next/static/chunks/turbopack-worker-")) return;
  if (request.method !== "GET" || request.mode === "navigate" ||
      request.headers.has("range") || url.origin !== self.location.origin ||
      !STATIC_PATHS.some((prefix) => url.pathname.startsWith(prefix))) return;

  const handled = (async () => {
    let cache;
    try {
      cache = await (cachePromise ??= caches.open(STATIC_CACHE));
      const hit = await cache.match(request);
      if (hit) return { response: hit };
    } catch {
      // A browser that blocks cache storage can still load static files.
      cachePromise = undefined;
    }
    const response = await fetch(request, { cache: "reload" });
    const write = cache && response.ok && response.status === 200 && response.type === "basic"
      ? cache.put(request, response.clone())
      : undefined;
    return { response, write };
  })();
  event.respondWith(handled.then(({ response }) => response));
  // Let the initial load stream while the worker finishes writing its copy.
  event.waitUntil(handled.then(({ write }) => write).catch(() => undefined));
});

self.addEventListener("push", (event) => {
  let message;
  try {
    message = event.data?.json();
  } catch {
    return;
  }
  if (typeof message?.title !== "string" || typeof message.body !== "string")
    return;
  event.waitUntil(
    self.registration.showNotification(message.title, {
      body: message.body,
      tag: message.tag,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const play = clients.find(
        (client) => new URL(client.url).pathname === "/play",
      );
      if (play) return play.focus();
      return self.clients.openWindow("/play");
    })(),
  );
});
