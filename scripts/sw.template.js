// 말문 서비스 워커 (scripts/build-sw.mjs가 만든 파일, 직접 고치지 말고 템플릿을 고치세요)
const VERSION = "__VERSION__";
const SHELL = "malmun-" + VERSION;
const FILES = __FILES__;

self.addEventListener("install", e => {
  // 브라우저 HTTP 캐시에 남은 예전 파일을 피하려고 항상 서버에서 새로 받는다.
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("malmun-") && k !== SHELL && k !== "malmun-meta").map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("message", e => { if (e.data === "skip-waiting") self.skipWaiting(); });

// 앱 파일은 캐시 먼저(오프라인에서도 열림), 글꼴은 받아 둔 것을 쓰고, 나머지는 네트워크 먼저.
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
      if (res.ok && url.pathname.includes("/content/")) { const copy = res.clone(); caches.open(SHELL).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => req.mode === "navigate" ? caches.match("./") : Response.error())));
  } else if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.open("malmun-fonts").then(c => c.match(req).then(hit => hit || fetch(req).then(res => { c.put(req, res.clone()); return res; }))));
  }
});

// 매일 알림 (안드로이드에 설치한 앱에서 주기적 백그라운드 동기화가 허용됐을 때)
self.addEventListener("periodicsync", e => {
  if (e.tag !== "malmun-daily") return;
  e.waitUntil((async () => {
    let p = { title: "말문 영어", body: "오늘도 10분만 말해 봐요.", url: "#home" };
    try { const c = await caches.open("malmun-meta"); const r = await c.match(new URL("/__daily.json", location.origin).href); if (r) p = await r.json(); } catch {}
    await self.registration.showNotification(p.title, { body: p.body, icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: "malmun-daily", data: { url: p.url } });
  })());
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const target = new URL("./" + ((e.notification.data && e.notification.data.url) || ""), self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const c of list) if (c.url.startsWith(self.registration.scope)) { c.navigate(target); return c.focus(); }
    return self.clients.openWindow(target);
  }));
});
