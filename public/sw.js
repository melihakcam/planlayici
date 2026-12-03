// Planlayıcı service worker: uygulama kabuğunu önbelleğe alır, bağlantı yoksa çevrimdışı sayfasını gösterir.
// Veriler (API) her zaman ağdan gelir; eski veri gösterip kafa karıştırmamak için API önbelleğe alınmaz.
const CACHE = "planlayici-v4";
const SHELL = ["/offline.html", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return;

  // Derlenmiş statik dosyalar değişmez (adlarında hash var): önce önbellek
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
            return res;
          }),
      ),
    );
    return;
  }

  // Sayfalar: önce ağ, bağlantı yoksa çevrimdışı sayfası
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match("/offline.html")));
  }
});

// Telefon bildirimleri (Web Push)
self.addEventListener("push", (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { title: "Planlayıcı", body: e.data ? e.data.text() : "" };
  }
  e.waitUntil(
    self.registration.showNotification(d.title || "Planlayıcı", {
      body: d.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: d.tag,
      renotify: Boolean(d.tag),
      // Blok bitti bildirimi: tek dokunuşla sonuç düğmeleri
      actions: d.blockEventId
        ? [
            { action: "done", title: "Bitti" },
            { action: "partial", title: "Yarım" },
            { action: "skipped", title: "Yapmadım" },
          ]
        : [],
      data: { url: d.url || "/", blockEventId: d.blockEventId || null },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/";
  const eventId = e.notification.data && e.notification.data.blockEventId;
  if (eventId && (e.action === "done" || e.action === "partial" || e.action === "skipped")) {
    // Yarım için kalan süre sorulmaz: varsayılan bloğun yarısı; uygulamada değiştirilebilir.
    e.waitUntil(
      fetch("/api/blok", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId, outcome: e.action }),
      })
        .then((r) => {
          if (!r.ok) return self.clients.openWindow(url);
        })
        .catch(() => self.clients.openWindow(url)),
    );
    return;
  }
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("focus" in c) {
          c.navigate(url);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
