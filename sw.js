
"use strict";

// PROTOGEN AI — Updated offline cache
const CACHE_NAME = "protogen-savage-v2";

// Install immediately and replace older service workers.
self.addEventListener("install", event => {
  event.waitUntil(self.skipWaiting());
});

// Remove old Protogen caches and take control.
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(names =>
        Promise.all(
          names
            .filter(name => name.startsWith("protogen-savage-") && name !== CACHE_NAME)
            .map(name => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Network-first: always check for the latest online version.
self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  // Never cache API responses or streaming requests.
  if (url.pathname.startsWith("/api/")) return;

  event.respondWith(
    fetch(request)
      .then(response => {
        if (response && response.ok && response.status === 200) {
          const copy = response.clone();

          caches.open(CACHE_NAME)
            .then(cache => cache.put(request, copy))
            .catch(() => {});
        }

        return response;
      })
      .catch(async () => {
        // If offline, use the saved version.
        const cached = await caches.match(request);

        if (cached) return cached;

        if (request.mode === "navigate") {
          return await caches.match("./index.html") ||
            new Response("Protogen is offline.", { status: 503 });
        }

        return new Response("This resource is unavailable offline.", {
          status: 503,
          statusText: "Offline"
        });
      })
  );
});
