// 말문 E2E 테스트 틀: jsdom에 폰 크기 창을 만들고, 음성 합성과 음성 인식을 가짜로 끼운다.
import { JSDOM } from "jsdom";
import { readFile } from "node:fs/promises";
import "fake-indexeddb/auto";

export const ROOT = new URL("../../", import.meta.url).pathname;
// voice(n, rec): 가짜 음성 인식이 n번째 시작에서 할 일. 없으면 예전처럼 say/stall을 쓴다.
//   { text }      확정 결과를 보내고 끝 (계속 듣기면 끝내기 요청 때까지 기다림)
//   { interim }   중간 결과만 보내고 끝
//   { error }     오류 코드를 보내고 끝 (not-allowed, no-speech, network, audio-capture ...)
//   { stall: 1 }  시작해 놓고 아무 신호도 안 보냄 (아이폰 홈 화면 앱에서 본 증상)
//   { hang }      중간 결과까지 보내고 끝내기 요청에도 끝 신호를 안 보냄
// media: { deny: () => bool, bytes: Uint8Array } 가짜 마이크와 녹음기. bytes가 녹음 결과 소리가 된다.
// 회차마다 다른 무작위: PASS 값을 씨앗으로 Math.random을 바꾼다 (보기 순서, 문구, 퀴즈 문제가 회차마다 달라짐)
if (process.env.PASS) {
  let x = (Number(process.env.PASS) * 2654435761) >>> 0 || 1;
  Math.random = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  const realNow = Date.now.bind(Date), shift = Number(process.env.PASS) * 7919;
  Date.now = () => realNow() + shift; // 퀴즈 씨앗(Date.now)도 회차마다 다르게, 날짜는 같은 날
}
// iosBug: 아이폰 Safari 버그 흉내. 음성 인식을 한 번 쓴 뒤 <audio>로 소리가 나면, 그다음 음성 인식은 시작만 하고 아무 신호도 없다.
// webAudio: 가짜 AudioContext를 넣는다 (파일을 받아 풀고, 틀면 잠깐 뒤 끝 신호). 틀린 주소는 webPlays에 남는다.
export async function makeWorld({ storage = null, say = () => "", stall = () => false, voice = null, media = null, iosBug = false, webAudio = false } = {}) {
  const html = (await readFile(ROOT + "index.html", "utf8")).replace(/<script[^>]*><\/script>/g, "").replace(/<link[^>]*>/g, "");
  const dom = new JSDOM(html, { url: "https://kth1007.github.io/malmun-english/index.html", pretendToBeVisual: true, runScripts: "outside-only" });
  const w = dom.window;
  Object.defineProperty(w, "innerWidth", { value: 390 }); Object.defineProperty(w, "innerHeight", { value: 844 });
  if (storage) for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
  w.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = function () {};
  // jsdom에는 소리 재생이 없어서, 재생 요청만 기록하고 끝난 것으로 처리한다
  const mediaPlays = [];
  const bug = { recUsed: false, poisoned: false, deadStarts: 0 };
  const audioTagPlayed = () => { if (iosBug && bug.recUsed) bug.poisoned = true; };
  w.HTMLMediaElement.prototype.play = function () { audioTagPlayed(); mediaPlays.push(this.getAttribute("src") || this.src); setTimeout(() => this.dispatchEvent(new w.Event("ended")), 1); return Promise.resolve(); };
  w.HTMLMediaElement.prototype.pause = function () {};
  w.HTMLMediaElement.prototype.load = function () {};
  const spoken = [];
  w.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  w.speechSynthesis = { getVoices: () => [{ lang: "en-US", name: "Test" }], cancel() {}, addEventListener() {}, speak(u) { spoken.push(u.text); setTimeout(() => u.onend && u.onend(), 1); } };
  const heard = [];
  w.SpeechRecognition = class {
    start() {
      // 아이폰처럼 시작만 하고 아무 이벤트도 보내지 않는 경우
      if (stall()) { this.stalled = true; return; }
      setTimeout(() => {
        const text = say(heard.length); heard.push(text);
        if (text == null) { this.onerror && this.onerror({ error: "no-speech" }); this.onend && this.onend(); return; }
        const r = [{ transcript: text }]; r.isFinal = true;
        this.onresult && this.onresult({ results: [r] });
        if (!this.continuous) this.onend && this.onend();
      }, 2);
    }
    stop() { if (this.stalled) return; setTimeout(() => this.onend && this.onend(), 1); }
    abort() { this.aborted = true; }
  };
  const recLog = [];
  if (voice) {
    w.SpeechRecognition = class {
      start() {
        const n = recLog.length;
        const a = voice(n, this) || { text: "" };
        recLog.push({ n, lang: this.lang, continuous: this.continuous, action: a, stopped: 0 });
        this.log = recLog[n];
        heard.push(a.text ?? a.interim ?? a.hang ?? null);
        if (a.stall) { this.stalled = true; return; }
        const fire = (k, ev) => this[k] && this[k](ev || {});
        const res = (t, fin) => { const r = [{ transcript: t }]; r.isFinal = fin; fire("onresult", { results: [r] }); };
        setTimeout(() => {
          if (this.aborted) return;
          fire("onstart"); fire("onaudiostart");
          if (a.error) { fire("onerror", { error: a.error }); this.end(); return; }
          fire("onsoundstart"); fire("onspeechstart");
          if (a.hang != null) { this.hung = true; res(a.hang, false); return; }
          if (a.interim != null) { res(a.interim, false); this.end(); return; }
          res(a.text || "", true);
          if (!this.continuous) this.end();
        }, 3);
      }
      end() { if (this.ended) return; this.ended = true; this.onend && this.onend(); }
      stop() { if (this.log) this.log.stopped++; if (this.stalled || this.hung) return; setTimeout(() => this.end(), 1); }
      abort() { this.aborted = true; }
    };
  }
  w.webkitSpeechRecognition = undefined;
  const media_ = { plays: [], recordings: [], urls: new Map(), opened: 0, tracksStopped: 0 };
  if (media) {
    const nav = w.navigator;
    Object.defineProperty(nav, "mediaDevices", { configurable: true, value: { getUserMedia: async () => {
      if (media.deny && media.deny()) { const e = new Error("denied"); e.name = "NotAllowedError"; throw e; }
      media_.opened++;
      return { getTracks: () => [{ stop: () => { media_.tracksStopped++; } }] };
    } } });
    w.MediaRecorder = class {
      static isTypeSupported(t) { return t === "audio/mp4"; }
      constructor(stream, opts) { this.stream = stream; this.mimeType = (opts && opts.mimeType) || "audio/mp4"; this.state = "inactive"; }
      start() { this.state = "recording"; this.t0 = Date.now(); }
      stop() {
        if (this.state === "inactive") return;
        this.state = "inactive";
        const blob = new w.Blob([media.bytes], { type: this.mimeType });
        media_.recordings.push({ size: blob.size, type: blob.type, ms: Date.now() - this.t0 });
        setTimeout(() => { this.ondataavailable && this.ondataavailable({ data: blob }); this.onstop && this.onstop(); }, 2);
      }
    };
    let n = 0;
    w.URL.createObjectURL = b => { const u = "blob:fake/" + (++n); media_.urls.set(u, b); return u; };
    w.URL.revokeObjectURL = u => { media_.urls.delete(u); };
    w.Audio = class {
      constructor(src) { this.src = src || ""; this.currentTime = 0; }
      setAttribute() {} pause() {} load() {}
      play() { audioTagPlayed(); media_.plays.push(this.src); setTimeout(() => this.onended && this.onended(), 1); return Promise.resolve(); }
    };
  }
  if (iosBug) {
    const orig = w.SpeechRecognition.prototype.start;
    w.SpeechRecognition.prototype.start = function () {
      if (bug.poisoned) { this.stalled = true; bug.deadStarts++; return; }
      bug.recUsed = true; return orig.call(this);
    };
  }
  const webPlays = [];
  if (webAudio) {
    w.AudioContext = class {
      constructor() { this.state = "suspended"; this.sampleRate = 8000; this.destination = {}; }
      resume() { this.state = "running"; return Promise.resolve(); }
      createBuffer(ch, len, sr) {
        const d = Array.from({ length: ch }, () => new Float32Array(len));
        return { numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr, getChannelData: i => d[i], copyToChannel(a, i) { d[i].set(a); } };
      }
      decodeAudioData(ab, ok, bad) {
        const n = ab.byteLength;
        if (!n) { const e = new Error("decode"); bad && bad(e); return Promise.reject(e); }
        const b = this.createBuffer(1, Math.min(400, Math.max(80, n >> 6)), 8000);
        ok && ok(b); return Promise.resolve(b);
      }
      createBufferSource() {
        return { playbackRate: { value: 1 }, connect() {}, start() { this.t = setTimeout(() => this.onended && this.onended(), 3); }, stop() { clearTimeout(this.t); } };
      }
    };
  }
  const errors = [];
  w.console.error = (...a) => errors.push(a.map(String).join(" "));
  w.fetch = async (url) => {
    const u = new URL(url, w.location.href);
    const path = u.pathname.replace(/^\/malmun-english\//, "");
    if (webAudio && /\.(mp3|wav)$/.test(path)) webPlays.push(path);
    if (String(url).startsWith("blob:")) {
      const b = media_.urls.get(String(url));
      if (!b) return { ok: false, status: 404 };
      webPlays.push(String(url));
      return { ok: true, status: 200, arrayBuffer: async () => b.arrayBuffer() };
    }
    try {
      const raw = await readFile(ROOT + path), body = raw.toString("utf8");
      return { ok: true, status: 200, json: async () => JSON.parse(body), text: async () => body, arrayBuffer: async () => raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) };
    }
    catch { return { ok: false, status: 404, json: async () => { throw new Error("404"); } }; }
  };
  // 전역으로 노출 (앱 모듈은 브라우저 전역을 쓴다)
  const G = globalThis;
  for (const k of ["window", "document", "navigator", "location", "localStorage", "matchMedia", "HTMLElement", "Node", "Event", "KeyboardEvent", "MouseEvent", "MutationObserver", "NodeFilter", "SpeechSynthesisUtterance", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "Blob", "URL", "FormData", "CustomEvent", ...(media ? ["MediaRecorder", "Audio"] : [])]) {
    try { Object.defineProperty(G, k, { value: k === "window" ? w : w[k], configurable: true, writable: true }); } catch {}
  }
  G.fetch = w.fetch;
  w.indexedDB = G.indexedDB; w.IDBKeyRange = G.IDBKeyRange;
  w.requestAnimationFrame = w.requestAnimationFrame || (f => setTimeout(f, 16));
  return { dom, w, spoken, heard, errors, recLog, media: media_, mediaPlays, bug, webPlays };
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export function helpers(w) {
  const d = w.document;
  const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
  const text = el => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");
  const byText = (sel, t) => $$(sel).find(e => text(e).includes(t) && !e.disabled);
  async function click(sel, t) {
    const el = typeof sel === "string" ? (t ? byText(sel, t) : $(sel)) : sel;
    if (!el) throw new Error(`못 찾음: ${sel} ${t || ""}\n화면: ${text($("#view")).slice(0, 400)}`);
    el.dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true }));
    await sleep(15);
    noJunk();
    return el;
  }
  // 화면에 null, undefined, NaN, [object Object] 같은 깨진 글자가 보이면 바로 실패
  function noJunk() {
    const t = w.document.body.textContent;
    const m = t.match(/\[object \w+\]|\bundefined\b|\bNaN\b|\bnull\b/);
    if (m) throw new Error(`화면에 깨진 글자 "${m[0]}": ...${t.slice(Math.max(0, m.index - 80), m.index + 40)}...`);
  }
  async function go(hash) { w.location.hash = hash; await sleep(40); noJunk(); }
  async function waitFor(fn, ms = 3000, what = "") {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const v = fn(); if (v) return v; await sleep(10); }
    throw new Error("시간 초과: " + what + "\n화면: " + text($("#view")).slice(0, 500));
  }
  async function closeCelebrations() { for (let i = 0; i < 12 && $(".celebrate"); i++) { await click(".celebrate .btn"); await sleep(300); } }
  function type(el, v) { el.value = v; el.dispatchEvent(new w.Event("input", { bubbles: true })); }
  return { $, $$, text, byText, click, go, waitFor, closeCelebrations, type, d };
}
