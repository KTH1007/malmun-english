// 단어 사전: 수업 데이터(과의 단어, 대화 번역, 오늘의 표현)와 기본 단어장으로 만든다.
// 외부 사전 서비스는 쓰지 않는다. 모르는 단어는 발음만 들려준다.
import { tokens } from "./match.js";

const IRREGULAR = { went: "go", gone: "go", ate: "eat", saw: "see", seen: "see", took: "take", got: "get", made: "make", came: "come", bought: "buy", thought: "think", felt: "feel", told: "tell", said: "say", met: "meet", found: "find", left: "leave", had: "have", has: "have", did: "do", does: "do", was: "be", were: "be", is: "be", am: "be", are: "be", children: "child", people: "person", better: "good", best: "good", spent: "spend", began: "begin", became: "become", ran: "run", sat: "sit", slept: "sleep", wrote: "write", read: "read" };

// 단어 원형 후보: 그대로 -> 불규칙 -> -s/-es/-ed/-ing 떼기
export function lemmas(word) {
  const w = String(word || "").toLowerCase().replace(/[^a-z']/g, "").replace(/'s$/, "").replace(/'$/, "");
  const out = [w];
  if (IRREGULAR[w]) out.push(IRREGULAR[w]);
  const add = x => { if (x && x.length >= 3 && !out.includes(x)) out.push(x); };
  if (w.endsWith("ies")) add(w.slice(0, -3) + "y");
  if (w.endsWith("s")) add(w.slice(0, -1));
  if (w.endsWith("es")) add(w.slice(0, -2));
  if (w.endsWith("ied")) add(w.slice(0, -3) + "y");
  if (w.endsWith("ed")) { add(w.slice(0, -1)); add(w.slice(0, -2)); if (/(.)\1ed$/.test(w)) add(w.slice(0, -3)); }
  if (w.endsWith("ing")) { add(w.slice(0, -3)); add(w.slice(0, -3) + "e"); if (/(.)\1ing$/.test(w)) add(w.slice(0, -4)); }
  if (w.endsWith("er")) add(w.slice(0, -2));
  if (w.endsWith("ly")) add(w.slice(0, -2));
  return out;
}

const norm = s => tokens(s).join(" ");

export class Glossary {
  // units: 과 목록, daily: 오늘의 표현 목록, base: { words: {en: ko} }
  constructor({ units = [], daily = [], base = {} } = {}) {
    this.words = new Map();   // 한 단어
    this.phrases = [];        // 여러 단어 [{en, ko, toks}]
    this.sentences = new Map(); // 정규화한 문장 -> 한국어
    const addWord = (en, ko, strong) => {
      // I'm, don't 같은 줄임말은 풀어 쓰지 않고 그대로 한 단어로 둔다
      const key = /^[a-z]+'[a-z]+$/i.test(en.trim()) ? en.trim().toLowerCase() : norm(en);
      if (!key) return;
      if (key.includes(" ")) { if (!this.phrases.some(p => p.key === key)) this.phrases.push({ en, ko, key, toks: key.split(" ") }); return; }
      if (strong || !this.words.has(key)) this.words.set(key, { en, ko });
    };
    Object.entries(base.words || {}).forEach(([en, ko]) => addWord(en, ko, false));
    for (const u of units) {
      (u.words || []).forEach(([en, ko]) => addWord(en, ko, true));
      (u.patterns || []).forEach(p => this.sentences.set(norm(p.en), p.ko));
      (u.dialog || []).forEach(l => this.sentences.set(norm(l[1]), l[2]));
    }
    for (const d of daily) {
      addWord(d.en, d.ko, false);
      (d.dialog || []).forEach(l => Array.isArray(l) && l[2] && this.sentences.set(norm(l[1]), l[2]));
    }
  }
  // 단어 하나와 그 단어가 들어 있던 문장으로 뜻을 찾는다
  lookup(word, sentence = "") {
    const cands = lemmas(word);
    let hit = null, base = null;
    for (const c of cands) { const k = c.includes("'") ? c : norm(c); if (this.words.has(k)) { hit = this.words.get(k); base = c; break; } }
    const st = tokens(sentence);
    const joined = " " + st.join(" ") + " ";
    const phrases = this.phrases.filter(p => p.toks.some(t => cands.includes(t)) && joined.includes(" " + p.key + " ")).map(p => ({ en: p.en, ko: p.ko }));
    const sentenceKo = sentence ? this.sentences.get(norm(sentence)) || null : null;
    return { word: String(word).toLowerCase(), base: base && base !== cands[0] ? base : null, ko: hit ? hit.ko : null, phrases: phrases.slice(0, 3), sentenceKo };
  }
}
