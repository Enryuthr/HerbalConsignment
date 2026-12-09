const SHELL_CACHE = "herbal-shell-2026-12-09.4";

function isShellAsset(pathname) {
  return pathname.startsWith("/assets/") || pathname === "/manifest.webmanifest" || pathname.startsWith("/icons/");
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    const response = await fetch("/", { cache: "reload" });
    if (!response.ok) throw new Error("App shell could not be cached");
    await cache.put("/", response.clone());
    const html = await response.text();
    const assetSet = new Set(
      [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
        .map((match) => new URL(match[1], self.location.origin))
        .filter((url) => url.origin === self.location.origin && isShellAsset(url.pathname))
        .map((url) => url.href)
    );
    try {
      const manifestRes = await fetch("/sw-assets.json", { cache: "reload" });
      if (manifestRes?.ok) {
        const list = JSON.parse(await manifestRes.text());
        if (Array.isArray(list)) {
          for (const item of list) {
            const url = new URL(String(item), self.location.origin);
            if (url.origin === self.location.origin && isShellAsset(url.pathname)) assetSet.add(url.href);
          }
        }
      }
    } catch { /* Fallback cleanly to HTML-linked assets if sw-assets.json is absent. */ }
    await cache.addAll([...assetSet]);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    const obsolete = names
      .filter((name) => name.startsWith("herbal-shell-") && name !== SHELL_CACHE)
      .sort()
      .slice(0, -1);
    await Promise.all(obsolete.map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put("/", response.clone());
        return response;
      } catch {
        const currentShell = typeof cache?.match === "function" ? await cache.match("/") : null;
        return currentShell || (await caches.match("/")) || Response.error();
      }
    })());
  } else if (isShellAsset(url.pathname)) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) { const cache = await caches.open(SHELL_CACHE); await cache.put(request, response.clone()); }
      return response;
    })());
  }
});
