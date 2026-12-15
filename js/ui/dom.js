// 작은 화면 도우미: 요소 만들기(글자는 textContent로만), 아이콘, 알림 토스트, 확인 창, 축하 효과

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  el.append = safeAppend;
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "html") throw new Error("html 금지");
    else el.setAttribute(k, v === true ? "" : v);
  }
  append(el, kids);
  return el;
}
let NATIVE = null;
const nativeAppend = { call: (el, c) => (NATIVE || (NATIVE = document.defaultView.Element.prototype.append)).call(el, c) };
export function append(el, kids) {
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    nativeAppend.call(el, c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
// 기본 append는 null을 "null" 글자로 넣는다. 조건부 자식(cond ? x : null)을 안전하게 넣도록 바꿔 둔다.
function safeAppend(...kids) { return append(this, kids); }
export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); el.append = safeAppend; return el; }

const NS = "http://www.w3.org/2000/svg";
export function svg(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  kids.flat().forEach(k => k && el.append(k));
  return el;
}

const PATHS = {
  phone: "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z",
  keyboard: "M3 6h18a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Zm4 4h.01M11 10h.01M15 10h.01M7 14h10",
  map: "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Zm0 0v14m6-12v14",
  dumbbell: "M6 7v10M3 9.5v5M18 7v10M21 9.5v5M6 12h12",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0",
  speaker: "M4 9v6h4l5 4V5L8 9H4Zm12.5-1.5a5 5 0 0 1 0 9M19 5a8.5 8.5 0 0 1 0 14",
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-6 9a6 6 0 0 0 12 0M12 18v3",
  check: "m5 12.5 4.5 4.5L19 7.5",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-2.5-11.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01",
  x: "M6 6l12 12M18 6 6 18",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9.5h-13z",
  star: "m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 17l-5.2 2.7 1-5.9-4.3-4.1 5.9-.8L12 3.5Z",
  flame: "M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.4-5.4 3.6-8.3.4 1.9 1.4 3 2.6 3.6C11.6 7.3 13 4.6 15.4 3c-.2 3.1 3.1 5.6 3.1 10 0 4.6-2.9 8-6.5 8Z",
  shield: "M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6L12 3Z",
  bolt: "M13 2.5 4.5 13.5H11l-1 8 8.5-11H12l1-8Z",
  play: "M8 5.5v13l10.5-6.5L8 5.5Z",
  turtle: "M4 15c0-4 3.6-7 8-7s8 3 8 7H4Zm16 0 2-1M6 15v3m12-3v3M8.5 11.5l3 3.5m3.5-3.5-3 3.5",
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Zm9.5 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  book: "M4 5.5A2 2 0 0 1 6 3.5h13v15H6a2 2 0 0 0-2 2v-15Zm0 15a2 2 0 0 1 2-2h13v3H6",
  chat: "M4 5h16v11H9l-5 4V5Z",
  headphones: "M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v5H4zM17 15h3v5h-3z",
  repeat: "M4 10a6 6 0 0 1 10.5-4M20 14a6 6 0 0 1-10.5 4M15 2.5 14.5 6l-3.5-.3M9 21.5l.5-3.5 3.5.3",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v4.5l3 2",
  translate: "M3 5h10M8 3v2c0 4-2.5 7-5 8m3-5c1 2 3 4 5 5m2 7 4-10 4 10m-6.5-3h5",
  sparkle: "M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5m7 7L18 18M18 6l-2.5 2.5m-7 7L6 18",
  wave: "M3 12h2m3-4v8m4-11v14m4-10v6m4-3h1",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7.5 7.5 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.5 7.5 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z",
  trophy: "M7 4h10v5a5 5 0 0 1-10 0V4Zm0 2H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 14v4m-4 2.5h8",
  stop: "M7 7h10v10H7z"
};
export function icon(name, cls = "ic") {
  const s = svg("svg", { viewBox: "0 0 24 24", class: cls, "aria-hidden": "true", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" });
  s.append(svg("path", { d: PATHS[name] || PATHS.sparkle }));
  if (["star", "flame", "bolt", "play", "shield"].includes(name)) s.querySelector("path").setAttribute("fill", "currentColor");
  return s;
}

// 마스코트 말랑이: 동그란 말풍선 캐릭터 (이 앱만의 그림)
export function mascot(mood = "happy", size = 72) {
  const s = svg("svg", { viewBox: "0 0 100 100", width: size, height: size, class: `mascot mood-${mood}`, "aria-hidden": "true" });
  s.append(
    svg("path", { class: "m-body", d: "M50 8c24 0 42 15 42 36S74 80 50 80c-5 0-9.5-.6-13.8-1.8L20 90l4-15C14 67.6 8 56.8 8 44 8 23 26 8 50 8Z" }),
    svg("ellipse", { class: "m-shine", cx: 32, cy: 24, rx: 10, ry: 5, transform: "rotate(-20 32 24)" })
  );
  if (mood === "sad") {
    s.append(svg("path", { class: "m-eye-line", d: "M30 44q6-5 12 0M58 44q6-5 12 0" }), svg("path", { class: "m-mouth-line", d: "M42 62q8-6 16 0" }));
  } else if (mood === "wow") {
    s.append(svg("circle", { class: "m-eye", cx: 36, cy: 42, r: 6 }), svg("circle", { class: "m-eye", cx: 64, cy: 42, r: 6 }), svg("ellipse", { class: "m-mouth", cx: 50, cy: 60, rx: 6, ry: 7 }));
  } else {
    s.append(
      svg("circle", { class: "m-eye", cx: 36, cy: 42, r: 5.5 }), svg("circle", { class: "m-eye", cx: 64, cy: 42, r: 5.5 }),
      svg("circle", { class: "m-glint", cx: 38, cy: 40, r: 1.8 }), svg("circle", { class: "m-glint", cx: 66, cy: 40, r: 1.8 }),
      svg("path", { class: "m-mouth", d: "M40 55q10 10 20 0Z" })
    );
  }
  s.append(svg("ellipse", { class: "m-cheek", cx: 26, cy: 54, rx: 6, ry: 3.5 }), svg("ellipse", { class: "m-cheek", cx: 74, cy: 54, rx: 6, ry: 3.5 }));
  return s;
}

// 진행 고리
export function ring(value, max, size = 56, stroke = 7, cls = "") {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, max ? value / max : 0));
  const s = svg("svg", { viewBox: `0 0 ${size} ${size}`, width: size, height: size, class: `ring ${cls}` });
  s.append(
    svg("circle", { class: "ring-bg", cx: size / 2, cy: size / 2, r, "stroke-width": stroke, fill: "none" }),
    svg("circle", { class: "ring-fg", cx: size / 2, cy: size / 2, r, "stroke-width": stroke, fill: "none", "stroke-dasharray": `${c * p} ${c}`, transform: `rotate(-90 ${size / 2} ${size / 2})`, "stroke-linecap": "round" })
  );
  return s;
}

export function bar(value, max, cls = "") {
  const p = Math.max(0, Math.min(100, max ? (value / max) * 100 : 0));
  return h("div", { class: `bar ${cls}`, role: "progressbar", "aria-valuenow": Math.round(p), "aria-valuemin": 0, "aria-valuemax": 100 }, h("div", { class: "bar-fill", style: { width: p + "%" } }));
}

let toastHost;
export function toast(text, kind = "info", ms = 2200) {
  if (!toastHost) { toastHost = h("div", { class: "toast-host", "aria-live": "polite" }); document.body.append(toastHost); }
  const t = h("div", { class: `toast toast-${kind}` }, kind === "xp" ? icon("bolt", "ic sm") : null, text);
  toastHost.append(t);
  setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 300); }, ms);
}

// 페이지 안 확인 창 (브라우저 confirm은 막혀 있다)
export function confirmBox({ title, body, ok = "확인", cancel = "취소", danger = false }) {
  return new Promise(resolve => {
    const close = v => { wrap.remove(); resolve(v); };
    const wrap = h("div", { class: "modal-wrap", onclick: e => { if (e.target === wrap) close(false); } },
      h("div", { class: "modal", role: "dialog", "aria-modal": "true" },
        h("h3", null, title), body ? (typeof body === "string" ? h("p", { class: "muted" }, body) : h("div", { class: "modal-body" }, body)) : null,
        h("div", { class: "row gap end" },
          cancel ? h("button", { class: "btn ghost", onclick: () => close(false) }, cancel) : null,
          h("button", { class: `btn ${danger ? "danger" : "primary"}`, onclick: () => close(true) }, ok))));
    document.body.append(wrap);
    // 지우기처럼 되돌릴 수 없는 확인은 실수로 엔터를 눌러도 괜찮게 취소에 먼저 초점을 둔다
    (danger && cancel ? wrap.querySelector(".btn.ghost") : wrap.querySelector(".btn:last-child")).focus();
  });
}

// 축하 효과: 색종이 + 가운데 카드. 여러 개가 겹치면 차례로 보여 준다.
const queue = [];
let showing = false;
let celebrateSound = null;
export function setCelebrateSound(f) { celebrateSound = f; }
export function celebrate({ title, sub, mood = "happy", icon: ic, confetti = true }) {
  queue.push({ title, sub, mood, ic, confetti });
  if (!showing) nextCelebration();
}
function nextCelebration() {
  const c = queue.shift();
  if (!c) { showing = false; return; }
  showing = true;
  try { celebrateSound && celebrateSound(); } catch {}
  const done = () => { wrap.classList.add("out"); setTimeout(() => { wrap.remove(); nextCelebration(); }, 250); };
  const wrap = h("div", { class: "celebrate", onclick: done },
    c.confetti ? confettiLayer() : null,
    h("div", { class: "celebrate-card pop" },
      c.ic ? h("div", { class: "celebrate-icon" }, icon(c.ic, "ic xl")) : mascot(c.mood, 96),
      h("h2", null, c.title), c.sub ? h("p", null, c.sub) : null,
      h("button", { class: "btn primary wide", onclick: e => { e.stopPropagation(); done(); } }, "좋아요")));
  document.body.append(wrap);
  wrap.querySelector("button").focus();
}
function confettiLayer() {
  const layer = h("div", { class: "confetti", "aria-hidden": "true" });
  const colors = ["var(--brand)", "var(--coral)", "var(--sun)", "var(--mint)", "var(--sky)"];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) return layer;
  for (let i = 0; i < 36; i++) {
    layer.append(h("i", { style: { left: Math.random() * 100 + "%", background: colors[i % colors.length], animationDelay: Math.random() * 0.4 + "s", animationDuration: 1.4 + Math.random() * 1 + "s", transform: `rotate(${Math.random() * 360}deg)` } }));
  }
  return layer;
}

export function escapeText(s) { return String(s); }
export function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
