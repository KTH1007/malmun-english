// AI 대화의 목소리.
// AI 답은 미리 만든 음성 파일이 없어서 예전엔 폰의 음성 합성(speechSynthesis)으로 읽었다.
// 아이폰은 무음 모드이거나 방금 마이크를 쓴 뒤면 음성 합성이 조용해지는 일이 있어 AI 목소리가 안 들렸다.
// 그래서 사용자가 넣은 무료 Gemini 키로 음성을 받아, 수업 소리와 같은 <audio>로 튼다(미디어 볼륨, 무음 모드 상관없음).
// 무료 음성 한도는 작다. 다 쓰면 그날은 폰 음성으로 읽고, 화면에 그 사실을 알린다.
import { GeminiClient, VOICE_PREFERRED } from "./gemini.js";

// 16비트 PCM(base64)을 WAV 바이트로 감싼다. 소리 크기는 수업 음성과 비슷하게 맞춘다.
export function pcmToWav(bytes, rate = 24000, { level = 0.1, maxGain = 4 } = {}) {
  const n = Math.floor(bytes.length / 2);
  const src = new DataView(bytes.buffer, bytes.byteOffset, n * 2);
  let sum = 0;
  for (let i = 0; i < n; i++) { const v = src.getInt16(i * 2, true) / 32768; sum += v * v; }
  const rms = n ? Math.sqrt(sum / n) : 0;
  const gain = rms > 1e-4 ? Math.min(maxGain, Math.max(0.5, level / rms)) : 1;
  const out = new ArrayBuffer(44 + n * 2), v = new DataView(out);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, n * 2, true);
  const lim = 0.89 * 32767;
  for (let i = 0; i < n; i++) {
    const x = Math.max(-lim, Math.min(lim, src.getInt16(i * 2, true) * gain));
    v.setInt16(44 + i * 2, Math.round(x), true);
  }
  return new Uint8Array(out);
}

export function b64ToBytes(b64) {
  const bin = atob(b64), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// 받은 소리를 브라우저가 틀 수 있는 Blob으로
export function audioBlob({ mime, data }) {
  const bytes = b64ToBytes(data);
  if (/wav|mpeg|mp3|ogg/i.test(mime)) return new Blob([bytes], { type: mime.split(";")[0] });
  const rate = parseInt((mime.match(/rate=(\d+)/) || [])[1], 10) || 24000;
  return new Blob([pcmToWav(bytes, rate)], { type: "audio/wav" });
}

// Gemini 음성 모델로 글 -> 소리. 한도에 걸린 모델은 잠시 쉬게 두고 다음 모델을 쓴다.
export class GeminiVoice {
  constructor(settings, { save = null, makeClient = cfg => new GeminiClient(cfg), now = () => Date.now() } = {}) {
    this.settings = settings; this.save = save; this.makeClient = makeClient; this.now = now;
    this.restUntil = new Map(); this.found = null;
  }
  enabled() { return !!(this.settings.key && this.settings.voice !== false); }
  // 예전에 키를 넣은 사람은 음성 모델 목록이 없어서, 처음 한 번만 찾아 저장한다
  async models() {
    if (this.found) return this.found;
    let list = this.settings.voiceModels;
    if (!Array.isArray(list)) {
      try { list = await this.makeClient({ key: this.settings.key, model: "" }).listVoiceModels(); }
      catch { list = []; }
      this.settings.voiceModels = list;
      this.save && this.save({ voiceModels: list });
    }
    this.found = [...list].sort((a, b) => rank(a) - rank(b));
    return this.found;
  }
  // 소리 Blob을 돌려준다. 쓸 수 있는 모델이 없거나 모두 한도면 { code } 오류
  async synth(text) {
    if (!this.enabled()) throw { code: "off" };
    const list = await this.models();
    if (!list.length) throw { code: "no_model" };
    let last = null;
    for (const model of list) {
      if ((this.restUntil.get(model) || 0) > this.now()) continue;
      try {
        const r = await this.makeClient({ key: this.settings.key, model }).speech(text);
        return audioBlob(r);
      } catch (e) {
        last = e;
        if (e && e.code === "bad_key") throw e;
        if (e && e.code === "network") throw e;
        // 한도면 알려 준 시간만큼, 그 밖의 오류(모델이 안 맞음 등)는 이번 실행 동안 쉬게 둔다
        this.restUntil.set(model, this.now() + (e && e.code === "rate_limited" ? (e.retryAfter || 60) * 1000 : 6 * 3600 * 1000));
      }
    }
    throw last && last.code === "rate_limited" ? last : { code: last ? last.code || "failed" : "rate_limited" };
  }
}
const rank = id => { const i = VOICE_PREFERRED.indexOf(id); return i < 0 ? 99 : i; };

// AI 말을 소리로. Gemini 목소리 -> 안 되면 폰 음성. 같은 문장은 다시 받지 않는다(다시 듣기는 한도를 안 쓴다).
export class AiVoice {
  constructor({ synth = null, player, phone, makeUrl = b => URL.createObjectURL(b), dropUrl = u => URL.revokeObjectURL(u) }) {
    this.synth = synth; this.player = player; this.phone = phone; this.makeUrl = makeUrl; this.dropUrl = dropUrl;
    this.cache = new Map(); this.pending = new Map(); this.last = "none"; this.note = "";
  }
  key(t) { return String(t).trim().replace(/\s+/g, " ").toLowerCase(); }
  // 미리 받아 두기 (말풍선을 그리는 동안 소리를 받는다)
  fetch(text) {
    const k = this.key(text);
    if (this.cache.has(k)) return Promise.resolve(this.cache.get(k));
    if (this.pending.has(k)) return this.pending.get(k);
    if (!this.synth || !this.player || !this.synth.enabled()) return Promise.resolve(null);
    const p = this.synth.synth(text).then(blob => {
      const url = this.makeUrl(blob);
      this.cache.set(k, url);
      if (this.cache.size > 60) { const [old, u] = this.cache.entries().next().value; this.cache.delete(old); this.dropUrl(u); }
      this.note = "";
      return url;
    }, e => { this.note = e && e.code === "rate_limited" ? "limit" : e && e.code === "off" ? "" : "fail"; return null; })
      .finally(() => this.pending.delete(k));
    this.pending.set(k, p);
    return p;
  }
  // { ok, via: "gemini" | "phone" }
  async speak(text, { rate = 1 } = {}) {
    const seq = this.seq = (this.seq || 0) + 1;
    const url = await this.fetch(text);
    if (seq !== this.seq) return { ok: false, via: "none", stopped: true };
    if (url && this.player) {
      const ok = await this.player.play(url, { rate, budgetMs: 15000 + text.length * 300 });
      if (ok) { this.last = "gemini"; return { ok, via: "gemini" }; }
      if (seq !== this.seq) return { ok: false, via: "gemini", stopped: true };
    }
    this.last = "phone";
    const ok = await this.phone.speak(text, { rate });
    return { ok: !!ok, via: "phone" };
  }
  stop() { this.seq = (this.seq || 0) + 1; try { this.player.stop(); } catch {} try { this.phone.stop && this.phone.stop(); } catch {} }
}
