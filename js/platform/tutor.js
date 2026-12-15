// AI 선생님. 무엇을 물어볼지(프롬프트)는 PromptTutor가 정하고, 어디에 물어볼지는 하위 클래스가 정한다.
// ClaudeTutor: Claude 페이지에서 열었을 때. GeminiTutor: 사용자가 넣은 무료 Gemini 키로. NoTutor: 둘 다 없을 때.
import { capability } from "./env.js";
import { GeminiClient, FALLBACK } from "./gemini.js";

function parseJson(text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  if (!m) throw new Error("no-json");
  return JSON.parse(m[0]);
}

// 코스 수준(오픽 등급)을 AI에게 알려 줄 CEFR 수준으로
export function cefrOf(target) { return { NL: "A1", NM: "A1", NH: "A1-A2", IL: "A1-A2", IM1: "A1-A2", IM2: "A2", IM3: "A2-B1", IH: "B1", AL: "B1-B2" }[String(target || "").toUpperCase()] || "A2"; }

export class PromptTutor {
  available() { return false; }
  // 하위 클래스가 구현: 프롬프트를 보내고 글자를 돌려준다
  async complete(prompt) { throw { code: "unavailable" }; }
  async ask(prompt, { json = true } = {}) {
    const text = await this.complete(prompt);
    if (!json) return text;
    try { return parseJson(text); } catch { throw { code: "failed", message: "bad-json" }; }
  }
  // 롤플레이 상대 역할. history: [{who:"ai"|"me", text}]
  roleplay({ partner, setting, goal }, history, target = "IM2") {
    const lv = cefrOf(target);
    const lines = history.map(h => `${h.who === "ai" ? "PARTNER" : "LEARNER"}: ${h.text}`).join("\n");
    return this.ask(`You are role-playing as ${partner} with a Korean English learner (speaking level about CEFR ${lv}). Setting: ${setting}. Learner's goal: ${goal}.
Rules: reply as the partner in ONE or TWO short, natural spoken sentences at CEFR ${lv}. React to what the learner said, then keep the talk going with one easy question. The learner's line comes from speech recognition, so ignore spelling, capitals and punctuation. If the learner's last line has a real grammar or word-choice mistake, or sounds unnatural, put a short Korean correction in fix and a natural version in better; if it is already fine, leave both empty. If the learner wrote Korean, put the English way to say it in better. If the goal is clearly done, set done true.
Conversation so far:
${lines || "(start the scene)"}
Answer ONLY with JSON: {"reply": "partner's English line", "ko": "Korean meaning of reply", "fix": "short Korean correction of the learner's last line, or empty", "better": "a more natural English version of the learner's last line, or empty", "done": false}`);
  }
  // 과 주제로 자유 대화
  chat(topic, history, target) {
    return this.roleplay({ partner: "a kind English-speaking friend", setting: `A casual chat about: ${topic}`, goal: "keep a natural conversation going about yourself on this topic" }, history, target);
  }
  translate(ko) {
    return this.ask(`A Korean beginner wants to say this in English: "${ko}"
Give the simplest natural spoken English (A2 level, short). Answer ONLY with JSON: {"en": "...", "alt": "another simple way or empty", "tip": "one short Korean tip about a key word or pattern"}`);
  }
  polish(text) {
    return this.ask(`Rewrite this OPIc answer by a Korean beginner so it sounds natural but stays simple (A2-B1, about the same length, keep their facts). Text: "${text}"
Answer ONLY with JSON: {"en": "...", "ko": "Korean translation", "tips": ["short Korean tip", "..."]}`);
  }
  meaning(word, sentence) {
    return this.ask(`Give the Korean meaning of the English word "${word}" as used in this sentence: "${sentence}". Answer with only the short Korean meaning (a few words), no English, no quotes.`, { json: false }).then(t => String(t).trim().slice(0, 60));
  }
  gradeMock(items, target = "IM3") {
    const body = items.map((it, i) => `Q${i + 1} (${it.type}): ${it.q}\nA: ${it.text || "(no answer)"}`).join("\n\n");
    return this.ask(`You are an OPIc rater. A Korean learner answered 15 OPIc questions (speech converted to text, so ignore spelling and punctuation). Estimate their OPIc level among NL, NM, NH, IL, IM1, IM2, IM3, IH, AL, using the ACTFL-based OPIc descriptions: Novice = words and memorized phrases; Intermediate (IL to IM3) = creates with language in strings of simple sentences on familiar topics, can ask questions, IM3 sustains this consistently; IH = often speaks in connected paragraphs, narrates in past/present/future but not consistently, handles a complication with some breakdown; AL = connected paragraphs with clear structure, controls major time frames, handles unexpected complications and comparisons smoothly. Judge length, sentence variety, connectors, tense control, and task completion (role-play questions, solving the problem, past experiences). The learner's target is ${target}. Be realistic, not generous: text cannot show pronunciation or fluency, so do not guess them upward.
${body}
Answer ONLY with JSON: {"grade": "IM2", "summary": "2 short Korean sentences", "fixes": ["concrete Korean advice 1", "2", "3"], "better": [{"q": 1, "en": "an improved version of one weak answer, simple"}]}`);
  }
}

export class ClaudeTutor extends PromptTutor {
  constructor() { super(); this.name = "claude"; this.s = null; this.off = false; this.ready = capability("sample").then(s => { this.s = s; return s; }); }
  available() { return !!this.s && !this.off; }
  async complete(prompt) {
    const s = this.s || (await this.ready);
    if (!s || this.off) throw { code: "unavailable" };
    try { return (await s(prompt, { modelTier: "quick", cache: false })).text; }
    catch (e) {
      if (e && e.code === "not_granted") this.off = true;
      throw e && e.code ? e : { code: "failed", message: String(e && e.message || e) };
    }
  }
}

// 고른 모델이 한도에 걸리면(429) 쓸 수 있는 다음 무료 모델로 넘어간다. 한도에 걸린 모델은 잠시 쉬게 둔다.
export class GeminiTutor extends PromptTutor {
  constructor(settings, makeClient = cfg => new GeminiClient(cfg), now = () => Date.now()) {
    super(); this.name = "gemini"; this.settings = settings; this.makeClient = makeClient; this.now = now;
    this.restUntil = new Map(); this.lastModel = "";
  }
  available() { return !!(this.settings.key && this.settings.model); }
  order() {
    const have = new Set((this.settings.models || []).map(m => m.id || m));
    const rest = FALLBACK.filter(id => id !== this.settings.model && have.has(id));
    return [this.settings.model, ...rest];
  }
  async complete(prompt) {
    const system = "You are a friendly English speaking partner inside a Korean learner's app. Follow the output format exactly.";
    let last = null;
    for (const model of this.order()) {
      if ((this.restUntil.get(model) || 0) > this.now()) continue;
      try {
        const text = await this.makeClient({ key: this.settings.key, model }).generate(prompt, { system });
        this.lastModel = model;
        return text;
      } catch (e) {
        last = e;
        if (e && (e.code === "rate_limited" || e.code === "no_model")) { this.restUntil.set(model, this.now() + (e.retryAfter || 60) * 1000); continue; }
        throw e;
      }
    }
    if (last && last.code !== "rate_limited" && last.code !== "no_model") throw last;
    // 모든 모델이 쉬는 중이면 가장 먼저 풀리는 시간을 알려 준다.
    const soonest = Math.min(...this.order().map(m => this.restUntil.get(m) || 0));
    const wait = Math.max(1, Math.ceil((soonest - this.now()) / 1000));
    throw { code: "rate_limited", retryAfter: wait };
  }
}

export class NoTutor {
  get name() { return "none"; }
  available() { return false; }
  async ask() { throw { code: "unavailable" }; }
  meaning() { return this.ask(); } roleplay() { return this.ask(); } chat() { return this.ask(); } translate() { return this.ask(); } polish() { return this.ask(); } gradeMock() { return this.ask(); }
}
