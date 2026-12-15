// 말문 서비스 워커 (scripts/build-sw.mjs가 만든 파일, 직접 고치지 말고 템플릿을 고치세요)
const VERSION = "ae433c569c07";
const SHELL = "malmun-" + VERSION;
const FILES = ["./","index.html","manifest.webmanifest","css/app.css","js/app.js","js/core/call.js","js/core/content.js","js/core/dates.js","js/core/game.js","js/core/gloss.js","js/core/listening.js","js/core/match.js","js/core/opic.js","js/core/progress.js","js/core/quiz.js","js/core/rubric.js","js/core/srs.js","js/core/talk.js","js/core/today.js","js/main.js","js/platform/ai-voice.js","js/platform/audio-key.js","js/platform/audio-session.js","js/platform/env.js","js/platform/gemini.js","js/platform/listener.js","js/platform/notifier.js","js/platform/recorder.js","js/platform/remote.js","js/platform/sfx.js","js/platform/speaker.js","js/platform/store.js","js/platform/tutor.js","js/platform/web-audio.js","js/ui/chat.js","js/ui/dom.js","js/ui/drill.js","js/ui/partner.js","js/ui/quiz.js","js/ui/roleplay.js","js/ui/speak.js","js/ui/views/ai.js","js/ui/views/home.js","js/ui/views/me.js","js/ui/views/miccheck.js","js/ui/views/mock.js","js/ui/views/personal.js","js/ui/views/practice.js","js/ui/views/start.js","js/ui/views/survival.js","js/ui/views/talk.js","js/ui/views/today.js","js/ui/views/unit.js","js/ui/wordpop.js","content/glossary.json","content/index.json","content/packs/al-s10.json","content/packs/al-s11.json","content/packs/al-s12.json","content/packs/daily-expressions.json","content/packs/ih-s7.json","content/packs/ih-s8.json","content/packs/ih-s9.json","content/packs/im3-s1.json","content/packs/im3-s2.json","content/packs/im3-s3.json","content/packs/im3-s4.json","content/packs/im3-s5.json","content/packs/im3-s6.json","content/packs/listening.json","content/packs/opic-mock.json","content/packs/roleplays.json","content/packs/survival.json","content/tracks/opic-al.json","content/tracks/opic-ih.json","content/tracks/opic-im1.json","content/tracks/opic-im2.json","content/tracks/opic-im3.json","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png","icons/icon.svg","sfx/combo.mp3","sfx/complete.mp3","sfx/right.mp3","sfx/tap.mp3","sfx/wrong.mp3","audio/index.json"];
const AUDIO = "malmun-audio-2"; // 음성 파일은 버전이 바뀌어도 지우지 않는다. 소리 크기를 맞춘 뒤로 이름을 바꿔 예전 파일(malmun-audio)은 지운다
const KEEP = ["malmun-meta", "malmun-fonts", AUDIO];

self.addEventListener("install", e => {
  // 브라우저 HTTP 캐시에 남은 예전 파일을 피하려고 항상 서버에서 새로 받는다.
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("malmun-") && k !== SHELL && !KEEP.includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("message", e => {
  if (e.data === "skip-waiting") self.skipWaiting();
  if (e.data === "version" && e.ports && e.ports[0]) e.ports[0].postMessage(VERSION);
  // 음성 파일 전부 미리 받기 (오프라인용). 진행 상황을 알려 준다.
  if (e.data && e.data.type === "cache-audio" && e.ports && e.ports[0]) {
    const port = e.ports[0], list = e.data.files || [];
    e.waitUntil((async () => {
      const c = await caches.open(AUDIO);
      let done = 0;
      for (let i = 0; i < list.length; i += 8) {
        await Promise.all(list.slice(i, i + 8).map(async f => {
          const url = new URL(f, self.registration.scope).href;
          if (!(await c.match(url))) { try { const r = await fetch(url, { cache: "reload" }); if (r.ok) await c.put(url, r); } catch {} }
          done++;
        }));
        port.postMessage({ done, total: list.length });
      }
      port.postMessage({ done: list.length, total: list.length, finished: true });
    })());
  }
});

// 아이폰 사파리는 <audio>가 Range 요청을 보내고, 206 응답이 아니면 재생하지 않는다.
async function audioResponse(req) {
  const c = await caches.open(AUDIO);
  const url = req.url.split("?")[0];
  let res = await c.match(url);
  if (!res) {
    try { const net = await fetch(url, { cache: "reload" }); if (!net.ok) return net; await c.put(url, net.clone()); res = net; }
    catch { return Response.error(); }
  }
  const range = req.headers.get("range");
  if (!range) return res;
  const buf = await res.arrayBuffer();
  const m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  let start = m[1] ? +m[1] : 0, end = m[2] ? +m[2] : buf.byteLength - 1;
  if (!m[1] && m[2]) { start = Math.max(0, buf.byteLength - +m[2]); end = buf.byteLength - 1; }
  end = Math.min(end, buf.byteLength - 1);
  return new Response(buf.slice(start, end + 1), { status: 206, statusText: "Partial Content", headers: {
    "Content-Type": "audio/mpeg", "Content-Range": `bytes ${start}-${end}/${buf.byteLength}`, "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes" } });
}

// 앱 파일은 캐시 먼저(오프라인에서도 열림), 글꼴은 받아 둔 것을 쓰고, 나머지는 네트워크 먼저.
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === location.origin && /\/audio\/(fast\/)?[0-9a-f]{16}\.mp3$/.test(url.pathname)) {
    e.respondWith(audioResponse(req));
  } else if (url.origin === location.origin) {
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
