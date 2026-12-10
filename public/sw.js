/* Station Piste : service worker (lot 5, mode hors ligne).
 * - fichiers statiques de Next : cache d'abord (ils sont versionnés) ;
 * - pages et données de navigation : réseau d'abord, sinon dernière copie ;
 * - sans copie : page /hors-ligne.
 * Les saisies (POST) ne passent jamais par le cache : la file d'attente
 * côté page s'en charge.
 */
const VERSION = "v1";
const STATIC = `static-${VERSION}`;
const PAGES = `pages-${VERSION}`;
const OFFLINE_URL = "/hors-ligne";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(PAGES).then((c) => c.addAll([OFFLINE_URL, "/manifest.webmanifest", "/icon-192.png"])).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => ![STATIC, PAGES].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "vider-cache") event.waitUntil(caches.delete(PAGES));
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/auth/")) return;

  if (url.pathname.startsWith("/_next/static/") || /\.(png|svg|ico|woff2?)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(STATIC).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
    return;
  }

  const isPage = req.mode === "navigate" || req.headers.get("RSC") === "1";
  if (!isPage) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        const landed = new URL(res.url || req.url);
        if (landed.pathname.startsWith("/connexion")) {
          // Déconnecté : on ne garde aucune page d'un compte sur l'appareil.
          caches.delete(PAGES);
        } else if (res.ok && !res.redirected) {
          const copy = res.clone();
          caches.open(PAGES).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(async () => {
        const hit = await caches.match(req, { cacheName: PAGES });
        if (hit) return hit;
        if (req.mode === "navigate") return (await caches.match(OFFLINE_URL)) || Response.error();
        return Response.error();
      }),
  );
});
