// 원어민 음성 재생. Claude 페이지에서는 Claude 음성, 설치한 앱에서는 폰의 음성 합성을 쓴다.
import { forPlayback } from "./audio-session.js";
//
// 아이폰(사파리, 홈 화면 앱)에서 소리가 안 나는 원인과 대응:
// 1) 첫 재생은 사용자가 화면을 누른 그 순간 안에서만 허용된다 -> 첫 터치 때 빈 음성과 무음 오디오로 미리 열어 둔다.
// 2) cancel() 바로 뒤의 speak()가 삼켜지는 일이 있다 -> 말하는 중일 때만 cancel하고 잠깐 뒤에 말한다.
// 3) 말하는 문장 객체가 메모리에서 치워지면 중간에 끊기거나 끝 신호가 안 온다 -> 끝날 때까지 붙잡아 둔다.
// 4) 무음 스위치가 켜져 있으면 음성 합성이 조용해진다 -> 오디오 세션을 재생용으로 바꾸고, 그래도 안 나면 안내한다.
import { capability } from "./env.js";
import { audioFile } from "./audio-key.js";
import { sharedPlayer } from "./web-audio.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// 원어민 속도: 따로 빠르게 읽은 파일이 없으면 보통 소리를 이만큼 빠르게 튼다
export const NATIVE_RATE = 1.2;
const eff = (rate, native) => native ? rate * NATIVE_RATE : rate;

export function isIOS() {
  const ua = navigator.userAgent || "";
  return /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1);
}

// 0.1초짜리 무음 WAV. 재생해 두면 아이폰이 이 페이지 소리를 미디어 소리로 다룬다.
function silentWav() {
  const n = 800, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  w(36, "data"); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  let bin = ""; new Uint8Array(buf).forEach(b => { bin += String.fromCharCode(b); });
  return "data:audio/wav;base64," + btoa(bin);
}

export class BrowserSpeaker {
  constructor() {
    this.synth = window.speechSynthesis || null; this.voice = null; this.cur = null;
    this.ios = isIOS(); this.unlocked = false; this.onTrouble = null; this.fails = 0;
    this.pickVoice();
    this.setupUnlock();
  }
  available() { return !!this.synth; }
  pickVoice() {
    if (!this.synth) return;
    const choose = () => {
      const vs = this.synth.getVoices().filter(v => /^en[-_]/i.test(v.lang));
      this.voice = vs.find(v => /en[-_]US/i.test(v.lang) && /natural|google|samantha|aria|jenny/i.test(v.name)) || vs.find(v => /en[-_]US/i.test(v.lang)) || vs[0] || null;
    };
    choose();
    if (this.synth.addEventListener) this.synth.addEventListener("voiceschanged", choose);
    else this.synth.onvoiceschanged = choose;
  }
  // 첫 터치 때 한 번: 오디오 세션을 재생용으로, 무음 오디오 재생, 소리 없는 음성 한 마디
  setupUnlock() {
    if (!this.synth || typeof document === "undefined") return;
    forPlayback();
    const unlock = () => {
      if (this.unlocked) return;
      this.unlocked = true;
      // Web Audio가 되면 <audio>는 아예 틀지 않는다 (아이폰에서 <audio> 뒤에 음성 인식이 멈춘다)
      if (!sharedPlayer().ok()) { try { const a = new Audio(silentWav()); a.setAttribute("playsinline", ""); a.play().catch(() => {}); } catch {} }
      try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; u.lang = "en-US"; this.synth.speak(u); } catch {}
      ["touchend", "pointerup", "click", "keydown"].forEach(t => document.removeEventListener(t, unlock, true));
    };
    ["touchend", "pointerup", "click", "keydown"].forEach(t => document.addEventListener(t, unlock, true));
  }
  speak(text, { rate = 1, native = false } = {}) {
    if (!this.synth) return Promise.resolve(false);
    rate = eff(rate, native);
    return new Promise(resolve => {
      let settled = false, started = false;
      const done = ok => { if (settled) return; settled = true; clearTimeout(watch); clearTimeout(cap); if (this.cur === u) this.cur = null; resolve(ok); };
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "en-US"; u.rate = clamp(rate, 0.5, 1.6); u.volume = 1;
      // 아이폰은 기본 영어 음성이 가장 안정적이라 목소리를 직접 고르지 않는다
      if (this.voice && !this.ios) u.voice = this.voice;
      u.onstart = () => { started = true; this.fails = 0; };
      u.onend = () => done(true);
      u.onerror = e => { if (e && (e.error === "interrupted" || e.error === "canceled")) return done(false); fail(); };
      const fail = () => { if (settled) return; this.fails++; if (this.onTrouble) this.onTrouble(this.fails); done(false); };
      this.cur = u; // 끝날 때까지 붙잡아 둔다
      // 2.5초 안에 시작도 끝도 없으면 소리가 안 난 것으로 본다
      const watch = setTimeout(() => { if (!started && !settled) fail(); }, 2500);
      const cap = setTimeout(() => done(started), 6000 + text.length * 200);
      const go = () => { try { this.synth.resume && this.synth.resume(); this.synth.speak(u); } catch { fail(); } };
      if (this.synth.speaking || this.synth.pending) { this.synth.cancel(); setTimeout(go, 80); } else go();
    });
  }
  stop() { if (this.synth && (this.synth.speaking || this.synth.pending)) this.synth.cancel(); }
}

export class ClaudeSpeaker {
  constructor(fallback) { this.fallback = fallback; this.off = false; this.tts = null; this.ready = capability("tts").then(t => { this.tts = t; return t; }); }
  available() { return (!!this.tts && !this.off) || this.fallback.available(); }
  set onTrouble(f) { this.fallback.onTrouble = f; }
  get onTrouble() { return this.fallback.onTrouble; }
  async speak(text, { rate = 1, native = false } = {}) {
    rate = eff(rate, native);
    const t = this.tts || (await this.ready);
    if (!t || this.off) return this.fallback.speak(text, { rate });
    try {
      await t.speak(text, { rate: clamp(rate, 0.7, 1.5), language: "en", voice: "airy" });
      return true;
    } catch (e) {
      if (e && e.code === "not_granted") this.off = true;
      if (e && (e.code === "busy" || e.code === "rate_limited")) return false;
      if (e && e.code === "viewer_stopped") return false;
      return this.fallback.speak(text, { rate });
    }
  }
  stop() { try { this.tts && this.tts.stop(); } catch {} this.fallback.stop(); }
}

// 미리 만든 음성 파일을 튼다. Web Audio가 되면 그걸로(아이폰에서 <audio> 뒤 음성 인식이 멈추는 문제 때문),
// 안 되면 <audio>로. 오디오 세션을 재생용으로 두어서 무음 스위치가 켜져 있어도 미디어 소리로 들린다.
// 파일이 없는 문장(AI 답, 내가 만든 답변 등)만 폰 음성 합성으로 읽는다.
export class FileSpeaker {
  constructor(fallback, { base = "audio/", fetchJson, player } = {}) {
    this.fb = fallback; this.base = base; this.files = new Set(); this.fast = new Set(); this._trouble = null; this.fileFails = 0;
    this.web = player || sharedPlayer();
    this.el = !this.web.ok() && typeof Audio !== "undefined" ? new Audio() : null;
    if (this.el) { this.el.preload = "auto"; this.el.setAttribute("playsinline", ""); }
    this.ready = (fetchJson ? fetchJson(base + "index.json") : Promise.reject())
      .then(j => { this.files = new Set(j.files || []); this.fast = new Set(j.fast || []); }).catch(() => {});
    this.endCur = null;
    this.setupUnlock();
  }
  set onTrouble(f) { this._trouble = f; this.fb.onTrouble = f; }
  get onTrouble() { return this._trouble; }
  available() { return this.files.size > 0 || this.fb.available(); }
  has(text) { return (this.web.ok() || !!this.el) && this.fileFails < 3 && this.files.has(audioFile(text)); }
  setupUnlock() {
    if (!this.el || typeof document === "undefined") return;
    const unlock = () => {
      ["touchend", "pointerup", "click", "keydown"].forEach(t => document.removeEventListener(t, unlock, true));
      if (this.endCur) return; // 이미 무언가 재생 중
      try { this.el.src = SILENT(); this.el.play().catch(() => {}); } catch {}
    };
    ["touchend", "pointerup", "click", "keydown"].forEach(t => document.addEventListener(t, unlock, true));
  }
  // native: 원어민 속도. audio/fast/에 빠르게 읽은 파일이 있으면 그걸 그대로, 없으면 보통 파일을 빠르게 튼다
  async speak(text, { rate = 1, native = false } = {}) {
    if (!this.files.size) await Promise.race([this.ready, new Promise(r => setTimeout(r, 1500))]);
    if (!this.has(text)) return this.fb.speak(text, { rate, native });
    const name = audioFile(text), fastFile = native && this.fast.has(name);
    if (native && !fastFile) rate = eff(rate, true);
    // 파일을 못 읽거나 재생이 막히면 그 문장은 폰 음성으로 읽는다. 파일이 세 번 연달아 실패하면 이후엔 폰 음성만 쓴다
    return this.play(this.base + (fastFile ? "fast/" : "") + name + ".mp3", { rate, budgetMs: 8000 + text.length * 250,
      onFail: () => this.fb.speak(text, { rate: fastFile ? eff(rate, true) : rate }) });
  }
  // 소리 주소(파일이나 blob:) 하나를 같은 <audio>로 튼다. 첫 터치 때 열어 둔 요소라 나중에 눌림 없이도 재생된다.
  // onFail: 못 틀었을 때 대신 할 일(없으면 false). 끝나면 true, 다른 소리로 바뀌어 멈추면 false.
  play(src, { rate = 1, budgetMs = 30000, onFail = null } = {}) {
    if (this.web.ok()) return this.playWeb(src, { rate, budgetMs, onFail });
    if (!this.el) return onFail ? onFail() : Promise.resolve(false);
    this.stop();
    const el = this.el;
    return new Promise(resolve => {
      let done = false;
      const off = () => { done = true; el.onended = el.onerror = el.onplaying = null; clearTimeout(cap); if (this.endCur === finish) this.endCur = null; };
      const finish = ok => { if (done) return; off(); resolve(ok); };
      const fallback = () => { if (done) return; off(); if (!onFail) return resolve(false); Promise.resolve(onFail()).then(resolve, () => resolve(false)); };
      this.endCur = finish;
      el.onended = () => finish(true);
      el.onplaying = () => { this.fileFails = 0; };
      el.onerror = () => { this.fileFails++; fallback(); };
      forPlayback(); el.volume = 1;
      el.src = src;
      const r = clamp(rate, 0.5, 2);
      el.defaultPlaybackRate = r; el.playbackRate = r;
      try { el.preservesPitch = true; el.webkitPreservesPitch = true; } catch {}
      const cap = setTimeout(() => { if (el.currentTime < 0.05) { this.fileFails++; fallback(); } else finish(false); }, budgetMs);
      const p = el.play();
      if (p && p.catch) p.catch(err => {
        if (err && err.name === "AbortError") return finish(false); // 다른 소리로 바뀌며 멈춘 것
        if (err && err.name === "NotAllowedError" && this.onTrouble) this.onTrouble(1, "blocked");
        else this.fileFails++;
        fallback();
      });
      el.playbackRate = r;
    });
  }
  playWeb(src, { rate, budgetMs, onFail }) {
    this.stop();
    return new Promise(resolve => {
      let done = false;
      const hd = this.web.play(src, { rate, budgetMs });
      const finish = ok => { if (done) return; done = true; if (this.endCur === cut) this.endCur = null; resolve(ok); };
      const cut = ok => { hd.stop(); finish(ok); };
      this.endCur = cut;
      hd.done.then(why => {
        if (done) return;
        if (why === "ended") { this.fileFails = 0; return finish(true); }
        if (why === "stopped") return finish(false);
        this.fileFails++;
        done = true; if (this.endCur === cut) this.endCur = null;
        if (!onFail) return resolve(false);
        Promise.resolve(onFail()).then(resolve, () => resolve(false));
      });
    });
  }
  stop() {
    if (this.el) { try { this.el.pause(); } catch {} }
    if (this.endCur) this.endCur(false);
    this.fb.stop();
  }
}
let _silent = null;
function SILENT() { return _silent || (_silent = silentWav()); }
