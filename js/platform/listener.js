// 내 말을 글자로 바꾸기. start()는 버튼 클릭 안에서 바로 불러야 한다.
// 이건 발음 기호 단위 채점이 아니라, 내가 말한 단어를 기계가 알아들었는지를 보는 방식이다.
import { capabilityNow } from "./env.js";

export class BrowserListener {
  constructor() {
    this.Rec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
    this.rec = null; this.blocked = false; this.stalls = 0; this.finishNow = null;
  }
  available() { return !!this.Rec && !this.blocked; }
  name() { return "브라우저 음성 인식"; }
  // 아이폰 사파리는 시작해 놓고 아무 이벤트도 안 보내는 일이 있어서(듣는 중에서 멈춤)
  // 시작 확인 시간, 최대 듣기 시간, 끝내기 요청 뒤 대기 시간을 따로 두고 스스로 끝낸다.
  start({ lang = "en-US", onPartial, onEnd, continuous = false, startMs = 4000, maxMs = 10000 }) {
    if (this.finishNow) this.finishNow("aborted");
    let rec;
    try { rec = new this.Rec(); } catch { onEnd({ text: "", error: "start-failed" }); return; }
    this.rec = rec;
    rec.lang = lang; rec.interimResults = true; rec.continuous = !!continuous; rec.maxAlternatives = 1;
    let finalText = "", interim = "", ended = false, started = false;
    const timers = [];
    const finish = (err) => {
      if (ended) return; ended = true;
      timers.forEach(clearTimeout);
      if (this.rec === rec) this.rec = null;
      this.finishNow = null;
      try { rec.onresult = rec.onerror = rec.onend = rec.onstart = rec.onaudiostart = null; } catch {}
      const text = (finalText.trim() || interim.trim());
      if (err === "no-start") { this.stalls++; if (this.stalls >= 2) this.blocked = true; }
      else if (started) this.stalls = 0;
      onEnd({ text, error: text ? null : (err || null) });
    };
    this.finishNow = finish;
    this.forceEnd = () => { try { rec.abort(); } catch {} finish(started ? undefined : "no-start"); };
    const mark = () => { started = true; };
    rec.onstart = mark; rec.onaudiostart = mark;
    rec.onresult = ev => {
      started = true;
      let fin = "", mid = "";
      for (const r of ev.results) { if (r.isFinal) fin += r[0].transcript + " "; else mid += r[0].transcript; }
      finalText = fin; interim = mid;
      onPartial && onPartial((fin + mid).trim());
    };
    rec.onerror = ev => {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") this.blocked = true;
      finish(ev.error || "error");
    };
    rec.onend = () => finish();
    // 시작 신호가 안 오면 멈춘 것으로 보고 정리
    timers.push(setTimeout(() => { if (!started) { try { rec.abort(); } catch {} finish("no-start"); } }, startMs));
    // 너무 오래 듣고 있으면 끝내기
    timers.push(setTimeout(() => this.stop(), maxMs));
    try { rec.start(); } catch (e) { finish("start-failed"); }
  }
  // 끝내기 요청. 1.5초 안에 브라우저가 끝을 알려 주지 않으면 지금까지 들은 걸로 끝낸다.
  stop() {
    const rec = this.rec, finish = this.finishNow, force = this.forceEnd;
    if (!rec || !finish) return;
    try { rec.stop(); } catch {}
    setTimeout(() => { if (this.finishNow === finish) force(); }, 1500);
  }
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
