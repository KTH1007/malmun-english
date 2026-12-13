// 내 말을 글자로 바꾸기. start()는 버튼 클릭 안에서 바로 불러야 한다.
// 이건 발음 기호 단위 채점이 아니라, 내가 말한 단어를 기계가 알아들었는지를 보는 방식이다.
import { capabilityNow } from "./env.js";

export class BrowserListener {
  constructor() { this.Rec = window.SpeechRecognition || window.webkitSpeechRecognition || null; this.rec = null; this.blocked = false; }
  available() { return !!this.Rec && !this.blocked; }
  name() { return "브라우저 음성 인식"; }
  start({ lang = "en-US", onPartial, onEnd, continuous = false }) {
    const rec = new this.Rec();
    this.rec = rec;
    rec.lang = lang; rec.interimResults = true; rec.continuous = !!continuous; rec.maxAlternatives = 1;
    let finalText = "", ended = false;
    const finish = (err) => { if (ended) return; ended = true; this.rec = null; onEnd({ text: finalText.trim(), error: err || null }); };
    rec.onresult = ev => {
      let interim = ""; finalText = "";
      for (const r of ev.results) { if (r.isFinal) finalText += r[0].transcript + " "; else interim += r[0].transcript; }
      onPartial && onPartial((finalText + interim).trim());
    };
    rec.onerror = ev => { if (ev.error === "not-allowed" || ev.error === "service-not-allowed") this.blocked = true; finish(ev.error); };
    rec.onend = () => finish();
    try { rec.start(); } catch (e) { finish("start-failed"); }
  }
  stop() { try { this.rec && this.rec.stop(); } catch {} }
}

export class ClaudeListener {
  constructor(fallback) { this.fallback = fallback; this.off = false; this.active = null; }
  get d() { return this.off ? null : capabilityNow("dictation"); }
  available() { return !!this.d || this.fallback.available(); }
  name() { return this.d ? "Claude 받아쓰기" : this.fallback.name(); }
  start(opts) {
    const d = this.d;
    if (!d || (opts.lang && !opts.lang.startsWith("en") && this.fallback.available())) return this.fallback.start(opts);
    let text = "", ended = false, started = false;
    const finish = err => { if (ended) return; ended = true; cleanup(); this.active = null; opts.onEnd({ text: text.trim(), error: err || null }); };
    const offs = [];
    const on = (fn, h) => { const r = fn(h); if (typeof r === "function") offs.push(r); };
    const cleanup = () => offs.forEach(f => { try { f(); } catch {} });
    on(d.onPartial, ({ text: t }) => opts.onPartial && opts.onPartial((text + " " + t).trim()));
    on(d.onFinal, ({ text: t }) => { text += " " + t; opts.onPartial && opts.onPartial(text.trim()); });
    on(d.onState, ({ state, reason }) => { if (state === "listening") started = true; if (state === "idle" && started) finish(reason === "error" ? reason : null); });
    this.active = d;
    d.start().catch(e => {
      if (e && e.code === "not_granted") this.off = true;
      finish(e && e.code || "start-failed");
    });
    // 말을 멈추면 자동으로 끝나지 않을 수 있어 8초 뒤 정리한다.
    this.timer = setTimeout(() => this.stop(), opts.maxMs || 8000);
  }
  async stop() {
    clearTimeout(this.timer);
    if (this.active) { try { await this.active.stop(); } catch {} }
    else this.fallback.stop();
  }
}

// 마이크가 없을 때도 같은 모양으로 쓰기 위한 빈 구현
export class NoListener { available() { return false; } name() { return "없음"; } start(o) { o.onEnd({ text: "", error: "unavailable" }); } stop() {} }
