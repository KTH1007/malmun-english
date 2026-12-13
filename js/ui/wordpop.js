// 영어 단어 누르면 뜻과 발음: 화면 안의 영어 문장을 단어 단위로 감싸고, 누르면 작은 팝업을 띄운다.
// 퀴즈와 모의고사 안에서는 감싸지 않는다 (정답이 보이면 안 되니까).
import { h, icon, clear } from "./dom.js";

// 대화 줄(button.line)은 단어를 눌러 뜻을 볼 수 있게 감싼다. 줄의 다른 곳을 누르면 원래대로 문장을 읽는다.
const SKIP = "button:not(.line), input, textarea, select, a, .quiz, .mock, .no-gloss, .chips, .topbar, .tabbar, .wpop, script, style";
const HANGUL = /[ㄱ-ㆎ가-힣]/;
const EN = /[A-Za-z]{2,}/;

function wrapNode(node) {
  const text = node.nodeValue;
  if (!EN.test(text) || HANGUL.test(text)) return;
  const parent = node.parentElement;
  if (!parent || parent.closest(SKIP) || parent.classList.contains("w")) return;
  const frag = document.createDocumentFragment();
  for (const part of text.split(/([A-Za-z][A-Za-z'’-]*)/)) {
    if (!part) continue;
    if (/^[A-Za-z]/.test(part)) {
      const s = document.createElement("span");
      s.className = "w"; s.textContent = part;
      frag.append(s);
    } else frag.append(document.createTextNode(part));
  }
  node.replaceWith(frag);
}

export function glossify(root) {
  if (!root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(wrapNode);
}

// 문장 찾기: 단어가 든 가장 가까운 블록의 글자
function sentenceOf(span) {
  const block = span.closest("p, li, .line, .bubble, .flash-en, .daily-en, .q-en, .pat, .sent, div") || span.parentElement;
  const txt = (block.textContent || "").replace(/\s+/g, " ").trim();
  // 블록 안에서 단어가 든 문장 하나만 고른다
  const parts = txt.split(/(?<=[.!?])\s+/);
  return parts.find(p => p.includes(span.textContent)) || txt;
}

export function attachWordPop(app, view) {
  let pop = null;
  const close = () => { if (pop) { pop.remove(); pop = null; } document.querySelectorAll(".w.on").forEach(w => w.classList.remove("on")); };
  const open = span => {
    close();
    const word = span.textContent.replace(/[’]/g, "'");
    const sent = sentenceOf(span);
    const r = app.glossary ? app.glossary.lookup(word, sent) : { word, ko: null, phrases: [] };
    span.classList.add("on");
    const aiBox = h("div", { class: "wp-ai" });
    pop = h("div", { class: "wpop", role: "dialog", "aria-label": `${word} 뜻` },
      h("div", { class: "wp-head" },
        h("b", { class: "wp-word" }, word),
        h("button", { class: "icon-btn", "aria-label": "발음 듣기", onclick: () => app.say(word, 0.85) }, icon("speaker")),
        h("button", { class: "icon-btn", "aria-label": "천천히 듣기", onclick: () => app.say(word, 0.6) }, icon("turtle")),
        h("button", { class: "icon-btn wp-x", "aria-label": "닫기", onclick: close }, icon("x"))),
      r.ko ? h("p", { class: "wp-ko" }, r.base ? `${r.base}: ` : "", r.ko) : h("p", { class: "wp-ko muted" }, "이 단어는 아직 수업 단어장에 없어요."),
      r.phrases.length ? h("div", { class: "wp-ph" }, r.phrases.map(p => h("p", null, h("b", null, p.en), "  ", p.ko))) : null,
      r.sentenceKo ? h("p", { class: "wp-sent small muted" }, "문장 뜻: ", r.sentenceKo) : null,
      !r.ko && app.tutor.available() ? h("button", { class: "btn ghost sm", onclick: async e => {
        e.currentTarget.disabled = true;
        clear(aiBox).append(h("span", { class: "muted small" }, "뜻을 찾는 중..."));
        try { const ko = await app.tutor.meaning(word, sent); clear(aiBox).append(h("p", { class: "wp-ko" }, ko)); }
        catch { clear(aiBox).append(h("span", { class: "muted small" }, "지금은 뜻을 가져오지 못했어요.")); }
      } }, "AI에게 이 문장 속 뜻 묻기") : null,
      aiBox);
    document.body.append(pop);
    const b = span.getBoundingClientRect();
    const pw = Math.min(320, window.innerWidth - 16);
    pop.style.width = pw + "px";
    pop.style.left = Math.max(8, Math.min(window.innerWidth - pw - 8, b.left + b.width / 2 - pw / 2)) + "px";
    const below = b.bottom + 8, ph = pop.offsetHeight || 140;
    pop.style.top = (below + ph < window.innerHeight - 70 ? below : Math.max(8, b.top - ph - 8)) + window.scrollY + "px";
    app.say(word, 0.85);
  };
  view.addEventListener("click", e => {
    const span = e.target.closest && e.target.closest(".w");
    if (span && view.contains(span)) { e.preventDefault(); e.stopPropagation(); open(span); }
  }, true); // 캡처 단계: 대화 줄 버튼보다 먼저 받아서 줄 전체 재생을 막는다
  document.addEventListener("click", e => { if (pop && !pop.contains(e.target) && !(e.target.closest && e.target.closest(".w"))) close(); }, true);
  document.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
  window.addEventListener("hashchange", close);
  const mo = new MutationObserver(muts => {
    for (const m of muts) m.addedNodes.forEach(n => {
      if (n.nodeType === 3) wrapNode(n);
      else if (n.nodeType === 1) glossify(n);
    });
  });
  mo.observe(view, { childList: true, subtree: true });
  return { close };
}
