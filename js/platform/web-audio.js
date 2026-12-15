// 앱의 모든 소리(문장 음성, 효과음, 내 녹음, AI 목소리)를 Web Audio로 튼다.
//
// 왜: 아이폰 Safari는 <audio> 태그로 소리를 한 번 내고 나면, 그 뒤에 시작한 음성 인식이
// 마이크 표시만 켜 둔 채 아무 신호(결과, 오류, 끝)도 보내지 않는다. 그래서 첫 문제만 알아듣고
// 정답 효과음이나 다음 문제 소리가 난 뒤부터는 못 알아들었다.
// Web Audio(AudioContext)로 튼 소리는 오디오 세션을 다시 잡지 않아서 이 문제를 일으키지 않는다.
//
// AudioContext가 없는 브라우저(오래된 브라우저, 테스트용 jsdom)에서는 ok()가 false라서
// 부르는 쪽이 예전처럼 <audio>를 쓴다.
import { forPlayback } from "./audio-session.js";

// 소리 높이는 그대로 두고 빠르기만 바꾼다 (WSOLA: 짧은 조각을 겹쳐 이어 붙이며 가장 잘 맞는 자리를 찾는다).
// rate 0.6이면 1/0.6배 길어지고, 1.2면 짧아진다. 말소리용이라 조각은 30ms.
export function stretch(input, rate, sr) {
  if (!(rate > 0) || Math.abs(rate - 1) < 1e-3 || input.length < 64) return Float32Array.from(input);
  const N = Math.max(64, Math.round(sr * 0.03)) & ~1, Hs = N >> 1, Ha = Hs * rate;
  const delta = Math.max(4, Math.round(sr * 0.008));
  const outLen = Math.ceil(input.length / rate);
  const out = new Float32Array(outLen + N), wsum = new Float32Array(outLen + N);
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const at = i => (i >= 0 && i < input.length ? input[i] : 0);
  const step = Math.max(1, Math.round(sr / 8000)); // 비교는 듬성듬성 (폰에서도 빠르게)
  let prev = 0;
  for (let k = 0; k * Hs < outLen; k++) {
    const nominal = Math.round(k * Ha);
    let best = nominal;
    if (k > 0) {
      // 앞 조각이 자연스럽게 이어졌을 소리와 가장 닮은 자리를 고른다
      const want = prev + Hs;
      let bestScore = -Infinity;
      for (let d = -delta; d <= delta; d += step) {
        const p = nominal + d;
        if (p < 0 || p >= input.length) continue;
        let s = 0;
        for (let i = 0; i < N; i += step * 2) s += at(p + i) * at(want + i);
        if (s > bestScore) { bestScore = s; best = p; }
      }
    }
    const o = k * Hs;
    for (let i = 0; i < N; i++) { out[o + i] += win[i] * at(best + i); wsum[o + i] += win[i]; }
    prev = best;
  }
  const res = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) res[i] = wsum[i] > 1e-3 ? out[i] / wsum[i] : 0;
  return res;
}

// 이 정도 차이는 그냥 빠르기만 바꿔도 소리 높이가 거의 안 느껴진다
const NEAR = 0.04;

export class WebAudioPlayer {
  constructor({ Ctx, fetchFn, doc, max = 40 } = {}) {
    const g = typeof window !== "undefined" ? window : globalThis;
    this.Ctx = Ctx !== undefined ? Ctx : (g.AudioContext || g.webkitAudioContext || null);
    this.fetchFn = fetchFn || (u => g.fetch(u));
    this.max = max; this.cache = new Map(); this.c = null; this.live = new Set();
    this.plays = []; this.count = 0; // 최근 재생 기록과 전체 횟수 (마이크 점검과 테스트용)
    if (this.Ctx) this.setupUnlock(doc !== undefined ? doc : (typeof document !== "undefined" ? document : null));
  }
  ok() { return !!this.Ctx; }
  ctx() {
    if (!this.c && this.Ctx) { try { this.c = new this.Ctx(); } catch { this.Ctx = null; } }
    return this.c;
  }
  // 아이폰은 사용자가 화면을 누른 순간에만 소리를 열어 준다. 마이크를 쓴 뒤 멈춘 상태가 되기도 해서
  // 누를 때마다 깨워 둔다 (이미 켜져 있으면 아무 일도 안 한다).
  setupUnlock(doc) {
    if (!doc) return;
    const wake = () => {
      const c = this.ctx(); if (!c) return;
      if (c.state !== "running") { try { const p = c.resume(); if (p && p.catch) p.catch(() => {}); } catch {} }
      if (!this.primed) {
        this.primed = true;
        try { const b = c.createBuffer(1, 1, c.sampleRate || 44100), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0); } catch {}
      }
    };
    ["touchend", "pointerup", "click", "keydown"].forEach(t => doc.addEventListener(t, wake, true));
  }
  decode(ab) {
    const c = this.ctx();
    return new Promise((res, rej) => {
      // 예전 사파리는 콜백만 받는다
      try { const p = c.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); } catch (e) { rej(e); }
    });
  }
  remember(key, v) {
    this.cache.set(key, v);
    while (this.cache.size > this.max) this.cache.delete(this.cache.keys().next().value);
    return v;
  }
  // 파일을 받아 풀어 둔다. 같은 주소는 다시 받지 않는다. keep: 효과음처럼 늘 쓰는 소리는 지우지 않는다
  load(url, { keep = false } = {}) {
    const hit = this.cache.get(url);
    if (hit) { this.cache.delete(url); this.cache.set(url, hit); return hit; }
    const p = Promise.resolve(this.fetchFn(url))
      .then(r => { if (r && r.ok === false) throw new Error("http " + r.status); return r.arrayBuffer(); })
      .then(ab => this.decode(ab));
    p.catch(() => { if (this.cache.get(url) === p) this.cache.delete(url); });
    if (keep) { this.kept = this.kept || new Map(); this.kept.set(url, p); }
    return this.remember(url, p);
  }
  async bufferAt(url, rate) {
    const kept = this.kept && this.kept.get(url);
    const base = await (kept || this.load(url));
    if (Math.abs(rate - 1) <= NEAR) return { buf: base, pitchRate: rate };
    const key = url + "#" + rate.toFixed(3);
    const hit = this.cache.get(key);
    if (hit) return { buf: await hit, pitchRate: 1 };
    const p = Promise.resolve().then(() => {
      const c = this.ctx(), ch = base.numberOfChannels, sr = base.sampleRate;
      // 말소리 파일은 한 채널이라 첫 채널만 늘인다 (둘이면 섞어서)
      let mono = base.getChannelData(0);
      if (ch > 1) { const b = base.getChannelData(1); mono = Float32Array.from(mono, (x, i) => (x + b[i]) / 2); }
      const data = stretch(mono, rate, sr);
      const out = c.createBuffer(1, Math.max(1, data.length), sr);
      if (out.copyToChannel) out.copyToChannel(data, 0); else out.getChannelData(0).set(data);
      return out;
    });
    this.remember(key, p);
    return { buf: await p, pitchRate: 1 };
  }
  // 재생. 돌려주는 값: { done: Promise<"ended"|"stopped"|"failed">, stop() }
  // budgetMs 안에 소리가 시작조차 못 하면 "failed" (아이폰이 아직 소리를 안 열어 준 경우 등)
  play(url, { rate = 1, budgetMs = 30000 } = {}) {
    let source = null, settle, stopped = false, timer = null;
    const done = new Promise(r => { settle = r; });
    let over = false;
    const end = why => { if (over) return; over = true; clearTimeout(timer); if (source) this.live.delete(source); settle(why); };
    const handle = { done, stop: () => { stopped = true; if (source) { try { source.onended = null; source.stop(0); } catch {} } end("stopped"); } };
    const c = this.ctx();
    if (!c) { end("failed"); return handle; }
    forPlayback();
    this.count++; this.plays.push(url); if (this.plays.length > 50) this.plays.shift();
    timer = setTimeout(() => end("failed"), budgetMs);
    const r = Math.min(2, Math.max(0.5, rate || 1));
    (async () => {
      try {
        if (c.state !== "running" && c.resume) { try { await Promise.race([c.resume(), new Promise(z => setTimeout(z, 1500))]); } catch {} }
        const { buf, pitchRate } = await this.bufferAt(url, r);
        if (stopped || over) return;
        const s = c.createBufferSource();
        s.buffer = buf;
        if (pitchRate !== 1 && s.playbackRate) s.playbackRate.value = pitchRate;
        s.connect(c.destination);
        s.onended = () => end("ended");
        source = s; this.live.add(s);
        s.start(0);
        // 다 틀 시간보다 넉넉히 지나도 끝 신호가 없으면 끝난 것으로 본다
        clearTimeout(timer);
        timer = setTimeout(() => end("ended"), (buf.duration / (pitchRate || 1)) * 1000 + 1500);
      } catch { end("failed"); }
    })();
    return handle;
  }
  stopAll() { for (const s of [...this.live]) { try { s.onended && s.onended(); s.onended = null; s.stop(0); } catch {} } this.live.clear(); }
}

let shared = null;
export function sharedPlayer() { return shared || (shared = new WebAudioPlayer()); }
export function setSharedPlayer(p) { shared = p; }

// 내 녹음처럼 한 번 틀고 다시 듣기도 하는 소리. Web Audio가 되면 그걸로, 아니면 <audio>로.
// 돌려주는 값: { replay(), stop() }
export function playClip(url) {
  const p = sharedPlayer();
  if (p.ok()) {
    let cur = p.play(url);
    return { replay: () => { cur.stop(); cur = p.play(url); }, stop: () => cur.stop() };
  }
  let a = null;
  try { a = new Audio(url); a.play().catch(() => {}); } catch {}
  return {
    replay: () => { if (!a) return; try { a.currentTime = 0; } catch {} a.play().catch(() => {}); },
    stop: () => { try { a && a.pause(); } catch {} }
  };
}
