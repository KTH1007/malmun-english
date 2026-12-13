// AI 선생님: Claude 페이지에서만 동작한다. 설치한 앱에서는 대본 연습과 오프라인 기능으로 대신한다.
import { capability } from "./env.js";

function parseJson(text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  if (!m) throw new Error("no-json");
  return JSON.parse(m[0]);
}

export class ClaudeTutor {
  constructor() { this.s = null; this.off = false; this.ready = capability("sample").then(s => { this.s = s; return s; }); }
  available() { return !!this.s && !this.off; }
  async ask(prompt, { json = true } = {}) {
    const s = this.s || (await this.ready);
    if (!s || this.off) throw { code: "unavailable" };
    try {
      const r = await s(prompt, { modelTier: "quick", cache: false });
      return json ? parseJson(r.text) : r.text;
    } catch (e) {
      if (e && e.code === "not_granted") this.off = true;
      throw e && e.code ? e : { code: "failed", message: String(e && e.message || e) };
    }
  }
  // 롤플레이 상대 역할. history: [{who:"ai"|"me", text}]
  roleplay({ partner, setting, goal }, history, learnerLevel = "beginner") {
    const lines = history.map(h => `${h.who === "ai" ? "PARTNER" : "LEARNER"}: ${h.text}`).join("\n");
    return this.ask(`You are role-playing as ${partner} with a Korean English learner (${learnerLevel}, roughly elementary-school level). Setting: ${setting}. Learner's goal: ${goal}.
Rules: reply as the partner in ONE or TWO very short, simple sentences (CEFR A1-A2). Keep the scene going with a question the learner can answer. If the learner made an English mistake, give a gentle correction in Korean. If the goal is clearly done, set done true.
Conversation so far:
${lines || "(start the scene)"}
Answer ONLY with JSON: {"reply": "partner's English line", "ko": "Korean meaning of reply", "fix": "short Korean correction of the learner's last line, or empty", "better": "a more natural English version of the learner's last line, or empty", "done": false}`);
  }
  // 과 주제로 자유 대화
  chat(topic, history) {
    return this.roleplay({ partner: "a kind English tutor", setting: `A casual chat practicing this topic: ${topic}`, goal: "answer 3 questions about yourself on this topic" }, history);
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

export class NoTutor {
  available() { return false; }
  async ask() { throw { code: "unavailable" }; }
  meaning() { return this.ask(); } roleplay() { return this.ask(); } chat() { return this.ask(); } translate() { return this.ask(); } polish() { return this.ask(); } gradeMock() { return this.ask(); }
}
