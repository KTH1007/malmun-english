// 문제 만들기: 같은 과 자료로 여러 유형(뜻 고르기, 듣고 고르기, 빈칸, 문장 조립)을 섞는다.

export function rng(seed = Date.now()) {
  let x = (seed >>> 0) || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
export function shuffle(arr, r = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function pickDistinct(pool, n, exclude, keyFn, r) {
  const seen = new Set([keyFn(exclude)]);
  const out = [];
  for (const it of shuffle(pool, r)) {
    const k = keyFn(it);
    if (seen.has(k)) continue;
    seen.add(k); out.push(it);
    if (out.length >= n) break;
  }
  return out;
}

export function chipsOf(sentence) {
  return sentence.replace(/[.!?]+$/, "").split(/\s+/).filter(Boolean);
}

export function mcEnKo(word, pool, r) {
  const wrong = pickDistinct(pool, 3, word, w => w[1], r);
  return { kind: "mc-en-ko", prompt: word[0], answer: word[1], choices: shuffle([word[1], ...wrong.map(w => w[1])], r), item: { type: "word", en: word[0], ko: word[1] } };
}
export function mcKoEn(word, pool, r) {
  const wrong = pickDistinct(pool, 3, word, w => w[0], r);
  return { kind: "mc-ko-en", prompt: word[1], answer: word[0], choices: shuffle([word[0], ...wrong.map(w => w[0])], r), item: { type: "word", en: word[0], ko: word[1] } };
}
export function listenPick(word, pool, r) {
  const q = mcKoEn(word, pool, r);
  return { ...q, kind: "listen", audio: word[0], prompt: "" };
}
export function blank(pattern, pool, r) {
  const chips = chipsOf(pattern.en);
  const candidates = chips.map((w, i) => ({ w, i })).filter(x => x.w.replace(/[^A-Za-z]/g, "").length >= 3);
  const pick = candidates.length ? candidates[Math.floor(r() * candidates.length)] : { w: chips[0], i: 0 };
  const clean = pick.w.replace(/[,.!?]/g, "");
  const words = [...new Set(pool.map(w => w[0]).filter(w => !w.includes(" ") && w.toLowerCase() !== clean.toLowerCase()))];
  const wrong = shuffle(words, r).slice(0, 3);
  const shown = chips.map((w, i) => (i === pick.i ? "____" + (w.match(/[,.!?]$/) ? w.slice(-1) : "") : w)).join(" ");
  return { kind: "blank", prompt: shown, ko: pattern.ko, answer: clean, choices: shuffle([clean, ...wrong], r), item: { type: "sentence", en: pattern.en, ko: pattern.ko } };
}
export function build(sentence, pool, r, extra = 1) {
  const chips = chipsOf(sentence.en);
  const words = [...new Set(pool.map(w => w[0]).filter(w => !w.includes(" ")))].filter(w => !chips.map(c => c.toLowerCase()).includes(w.toLowerCase()));
  const decoys = shuffle(words, r).slice(0, extra);
  return { kind: "build", prompt: sentence.ko, answer: chips.join(" "), chips: shuffle([...chips, ...decoys], r), item: { type: "sentence", en: sentence.en, ko: sentence.ko } };
}

export function isCorrect(q, given) {
  // 한글 뜻도 비교해야 하므로 영어만 남기면 안 된다 (모든 한글 보기가 빈 문자열이 되어 정답 처리되는 문제가 있었다)
  const n = s => String(s).toLowerCase().replace(/[’`]/g, "'").replace(/[^\p{L}\p{N}' ]/gu, "").replace(/\s+/g, " ").trim();
  return n(q.answer) === n(given);
}

// 과 퀴즈 8문제
export function unitQuiz(unit, globalWords, seed, { canListen = true } = {}) {
  const r = rng(seed);
  const pool = [...unit.words, ...globalWords];
  const ws = shuffle(unit.words, r);
  const ps = shuffle(unit.patterns, r);
  const bLines = unit.dialog.filter(l => l[0] === "B" && l[1].split(" ").length <= 9).map(l => ({ en: l[1], ko: l[2] }));
  const qs = [
    mcEnKo(ws[0], pool, r), mcEnKo(ws[1], pool, r),
    canListen ? listenPick(ws[2], pool, r) : mcEnKo(ws[2], pool, r),
    mcKoEn(ws[3], pool, r), mcKoEn(ws[4], pool, r),
    blank(ps[0], pool, r),
    build(ps[1], pool, r),
    build(bLines.length ? shuffle(bLines, r)[0] : ps[2], pool, r)
  ];
  return qs;
}

// 단계 건너뛰기 시험 12문제
export function checkpointQuiz(units, globalWords, seed, { canListen = true } = {}) {
  const r = rng(seed);
  const pool = [...units.flatMap(u => u.words), ...globalWords];
  const qs = [];
  const us = shuffle(units, r);
  for (let i = 0; i < 12; i++) {
    const u = us[i % us.length];
    const w = u.words[Math.floor(r() * u.words.length)];
    const p = u.patterns[Math.floor(r() * u.patterns.length)];
    const kind = i % 4;
    if (kind === 0) qs.push(mcEnKo(w, pool, r));
    else if (kind === 1) qs.push(canListen ? listenPick(w, pool, r) : mcKoEn(w, pool, r));
    else if (kind === 2) qs.push(blank(p, pool, r));
    else qs.push(build(p, pool, r));
  }
  return qs;
}

// 복습 시험: 큐에 쌓인 항목으로 문제를 만든다.
export function reviewQuiz(items, globalWords, seed) {
  const r = rng(seed);
  return items.filter(it => it.ko).map(it => {
    if (it.type === "word") {
      const w = [it.en, it.ko];
      return { ...(r() < 0.5 ? mcEnKo(w, globalWords, r) : mcKoEn(w, globalWords, r)), srsKey: it.key };
    }
    return { ...build({ en: it.en, ko: it.ko }, globalWords, r), srsKey: it.key, speak: true };
  });
}

// 배치 시험: 단계마다 2문제씩, 앞 단계부터. 2문제 다 맞힌 단계가 이어지는 만큼 건너뛴다.
export function placementQuiz(stages, unitsById, globalWords, seed, { maxStages = 9 } = {}) {
  const r = rng(seed);
  const qs = [];
  stages.slice(0, maxStages).forEach((st, si) => {
    const units = st.unitIds.map(id => unitsById[id]);
    const u1 = units[Math.floor(r() * units.length)], u2 = units[Math.floor(r() * units.length)];
    const pool = [...units.flatMap(u => u.words), ...globalWords];
    const w = u1.words[Math.floor(r() * u1.words.length)];
    const p = u2.patterns[Math.floor(r() * u2.patterns.length)];
    qs.push({ ...mcEnKo(w, pool, r), stageIdx: si });
    qs.push({ ...build(p, pool, r), stageIdx: si });
  });
  return qs;
}
// 배치 결과: 앞에서부터 2문제를 다 맞힌 단계 수
export function placementResult(qs, results) {
  const per = {};
  qs.forEach((q, i) => { per[q.stageIdx] = (per[q.stageIdx] || 0) + (results[i] ? 1 : 0); });
  let n = 0;
  while (per[n] === 2) n++;
  return n;
}

// 말하기 시험 8문제: 이 과 단어 3개 + 핵심 문장과 내 대사 5개. 모두 듣고 그대로 말하기.
export function speakQuiz(unit, seed) {
  const r = rng(seed);
  const ws = shuffle(unit.words, r).slice(0, 3).map(([en, ko]) => ({ en, ko, type: "word" }));
  const ps = unit.patterns.map(p => ({ en: p.en, ko: p.ko, type: "sentence" }));
  const bs = unit.dialog.filter(l => l[0] === "B" && l[1].split(" ").length <= 12).map(l => ({ en: l[1], ko: l[2], type: "sentence" }));
  const seen = new Set();
  const sents = shuffle([...ps, ...bs], r).filter(x => { const k = x.en.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  return [...ws, ...sents.slice(0, 8 - ws.length)];
}

// 복습 큐 항목을 듣고 말하기 문제로
export function reviewDrill(items) {
  return items.filter(it => it.en).map(it => ({ en: it.en, ko: it.ko || "", type: it.type, srsKey: it.key }));
}
