// 내 말을 글자로 바꾸기. start()는 버튼 클릭 안에서 바로 불러야 한다.
// 이건 발음 기호 단위 채점이 아니라, 내가 말한 단어를 기계가 알아들었는지를 보는 방식이다.
import { capabilityNow } from "./env.js";
import { captureStart, captureEnd } from "./audio-session.js";

export class BrowserListener {
  constructor() {
    this.Rec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
    this.rec = null; this.blocked = false; this.stalls = 0; this.finishNow = null;
    this.live = null;   // 브라우저 쪽에서 아직 끝 신호(onend)를 안 보낸 인식. 다음 인식 전에 정리한다
    this.tries = 0;     // 몇 번째 시도인지 (마이크 점검 기록용)
    this.trace = [];    // 최근 신호 기록: { n, t, ev }
  }
  available() { return !!this.Rec && !this.blocked; }
  name() { return "브라우저 음성 인식"; }
  note(n, ev) { this.trace.push({ n, t: Date.now(), ev }); if (this.trace.length > 80) this.trace.splice(0, this.trace.length - 80); }
  // 아이폰 사파리는 시작해 놓고 아무 이벤트도 안 보내는 일이 있어서(듣는 중에서 멈춤)
  // 시작 확인 시간, 최대 듣기 시간, 끝내기 요청 뒤 대기 시간을 따로 두고 스스로 끝낸다.
  // 두 번째부터 못 알아듣던 문제의 주된 원인은 <audio> 재생이었다 (web-audio.js 참고, 이제 소리는 Web Audio로 튼다).
  // 여기서도 앞 인식을 확실히 끊고, 마이크를 쓰는 동안만 녹음용 세션으로 둔다.
  // 세션을 재생용으로 되돌리는 건 브라우저가 이 인식을 정말 끝냈다고 알린 뒤에 한다 (끝나는 중에 바꾸면 다음 인식이 꼬일 수 있다).
  start({ lang = "en-US", onPartial, onEnd, continuous = false, startMs = 4000, maxMs = 10000 }) {
    if (this.finishNow) this.finishNow("aborted");
    const n = ++this.tries;
    if (this.live) { this.note(n, "앞 인식 정리"); try { this.live.abort(); } catch {} this.live = null; }
    let rec;
    try { rec = new this.Rec(); } catch { this.note(n, "만들기 실패"); onEnd({ text: "", error: "start-failed" }); return; }
    this.rec = rec; this.live = rec;
    rec.lang = lang; rec.interimResults = true; rec.continuous = !!continuous; rec.maxAlternatives = 1;
    let finalText = "", interim = "", ended = false, started = false, browserEnded = false;
    const timers = [];
    captureStart();
    const finish = (err) => {
      if (ended) return; ended = true;
      timers.forEach(clearTimeout);
      if (this.rec === rec) this.rec = null;
      this.finishNow = null;
      // 결과 처리는 끊고, 브라우저의 끝 신호만 받아서 살아 있는 인식 표시를 지운다
      let released = false;
      const release = () => { if (released) return; released = true; captureEnd(); };
      if (this.live === rec && !browserEnded) {
        try { rec.onresult = rec.onerror = rec.onstart = rec.onaudiostart = null; rec.onend = () => { if (this.live === rec) this.live = null; this.note(n, "브라우저 쪽 끝"); release(); }; } catch {}
        setTimeout(release, 1200);
      } else release();
      const text = (finalText.trim() || interim.trim());
      // 시작 신호 없이 멈춘 횟수는 기록만 한다. 예전처럼 두 번 멈추면 아예 꺼 버리면, 원인이 사라진 뒤에도 다시 못 써서 뺐다
      if (err === "no-start") this.stalls++;
      else if (started) this.stalls = 0;
      this.note(n, text ? `끝: "${text.slice(0, 40)}"` : `끝: ${err || "글자 없음"}`);
      onEnd({ text, error: text ? null : (err || null) });
    };
    this.finishNow = finish;
    this.forceEnd = () => { try { rec.abort(); } catch {} finish(started ? undefined : "no-start"); };
    const mark = name => () => { if (!started) this.note(n, name); started = true; };
    rec.onstart = mark("시작"); rec.onaudiostart = mark("마이크 열림");
    rec.onresult = ev => {
      started = true;
      let fin = "", mid = "";
      for (let k = ev.resultIndex || 0; k < ev.results.length; k++) { const r = ev.results[k]; if (r.isFinal) fin += r[0].transcript + " "; else mid += r[0].transcript; }
      // 아이폰은 resultIndex 앞의 결과를 다시 보내지 않는 일이 있어 이어 붙인다
      if ((ev.resultIndex || 0) > 0) { fin = finalText + fin; }
      finalText = fin; interim = mid;
      onPartial && onPartial((fin + mid).trim());
    };
    rec.onerror = ev => {
      this.note(n, "오류 " + (ev.error || ""));
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") this.blocked = true;
      finish(ev.error || "error");
    };
    rec.onend = () => { browserEnded = true; if (this.live === rec) this.live = null; finish(); };
    // 시작 신호가 안 오면 멈춘 것으로 보고 정리
    timers.push(setTimeout(() => { if (!started) { this.note(n, "시작 신호 없음"); try { rec.abort(); } catch {} finish("no-start"); } }, startMs));
    // 너무 오래 듣고 있으면 끝내기
    timers.push(setTimeout(() => this.stop(), maxMs));
    this.note(n, `시작 요청 (${lang})`);
    try { rec.start(); } catch (e) { this.note(n, "시작 실패 " + ((e && e.name) || "")); finish("start-failed"); }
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
