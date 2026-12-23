const CACHE = "havvarsel-shell-v11";

function scopeBase() {
  return new URL(self.registration.scope).pathname.replace(/\/$/, "");
}

function shellUrls() {
  const base = scopeBase();
  return [`${base}/`, `${base}/manifest.webmanifest`, `${base}/icons/icon-192.png`, `${base}/icons/icon-512.png`];
}

function isLiveData(url) {
  return (
    url.hostname === "api.met.no" ||
    url.hostname === "vannstand.kartverket.no" ||
    url.hostname === "ws.geonorge.no" ||
    url.hostname === "nominatim.openstreetmap.org" ||
    url.hostname === "cache.kartverket.no"
  );
}

function isHtmlNavigation(req, url) {
  if (req.mode === "navigate") return true;
  const accept = req.headers.get("accept") || "";
  if (accept.includes("text/html")) return true;
  if (url.origin !== self.location.origin) return false;
  const base = scopeBase();
  return url.pathname === `${base}/` || url.pathname === base || url.pathname === `${base}/index.html`;
}

function isImmutableAsset(url) {
  return url.pathname.includes("/_next/static/");
}

function isShellStatic(url) {
  return (
    url.pathname.endsWith("/manifest.webmanifest") ||
    url.pathname.includes("/icons/") ||
    url.pathname.endsWith("/favicon.ico")
  );
}

async function putOk(req, res) {
  if (!res || !res.ok) return res;
  const cache = await caches.open(CACHE);
  await cache.put(req, res.clone());
  return res;
}

async function networkFirst(req) {
  try {
    const res = await fetch(req);
    return putOk(req, res);
  } catch (err) {
    const cached = await caches.match(req);
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(req) {
  const cached = await caches.match(req);
  if (cached) return cached;
  const res = await fetch(req);
  return putOk(req, res);
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(req);
  const network = fetch(req)
    .then((res) => putOk(req, res))
    .catch(() => cached);
  return cached || network;
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(shellUrls())).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (isLiveData(url) || isHtmlNavigation(req, url) || url.pathname.endsWith("/sw.js")) {
    event.respondWith(networkFirst(req));
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (isImmutableAsset(url) || isShellStatic(url)) {
    event.respondWith(cacheFirst(req));
    return;
  }

  event.respondWith(staleWhileRevalidate(req));
});
