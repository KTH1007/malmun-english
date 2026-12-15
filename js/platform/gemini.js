// Gemini API 연결 (사용자가 직접 받은 무료 키로 이 기기에서 바로 부른다).
// 키는 이 기기의 localStorage에만 두고, 진도 저장이나 기기 연결 코드에는 넣지 않는다.
// 모델 이름은 자주 바뀌므로 코드에 박지 않고, 키로 모델 목록을 받아 그중에서 고른다.

const API = "https://generativelanguage.googleapis.com/v1beta";
const KEY = "malmun.gemini";

// 고를 수 있으면 이 순서로 추천한다 (공식 가격표에서 무료 등급이 있는 대화용 모델).
// 목록에 보여 줄 순서. 무료 등급에서 쓸 수 있는 모델(가격 문서 기준)을 앞에 둔다.
export const PREFERRED = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash", "gemini-3.6-flash", "gemma-4-31b-it", "gemma-4-26b-a4b-it"];
// 한도에 걸렸을 때 자동으로 넘어갈 순서. 모델마다 한도가 따로라 Flash-Lite끼리 먼저 넘긴다.
// Gemma는 다른 용도로 한도를 쓰는 경우가 있어 자동으로는 넘어가지 않는다(직접 고르면 쓸 수 있음).
export const FALLBACK = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash", "gemini-3.6-flash"];

// AI 목소리 모델 순서 (가격 문서에서 무료 등급이 있는 TTS 모델 우선). 목록에 있는 것만 쓴다.
export const VOICE_PREFERRED = ["gemini-3.8-flash-lite-tts", "gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts", "gemini-3.8-flash-tts", "gemini-2.5-flash-lite-preview-tts"];
export const VOICE_NAME = "Kore";
const rankBy = list => id => { const i = list.indexOf(id); return i < 0 ? 99 : i; };

export class GeminiSettings {
  constructor(storage = globalThis.localStorage) { this.storage = storage; }
  load() {
    try { const v = JSON.parse(this.storage.getItem(KEY) || "{}"); return { key: String(v.key || ""), model: String(v.model || ""), models: Array.isArray(v.models) ? v.models : [], voiceModels: Array.isArray(v.voiceModels) ? v.voiceModels : null, voice: v.voice !== false }; }
    catch { return { key: "", model: "", models: [], voiceModels: null, voice: true }; }
  }
  save(patch) { const v = { ...this.load(), ...patch }; this.storage.setItem(KEY, JSON.stringify(v)); return v; }
  clear() { this.storage.removeItem(KEY); }
}

// 오류를 앱이 쓰는 코드로 바꾼다: rate_limited(한도 초과), bad_key, network, failed
export function toError(status, body) {
  const msg = (body && body.error && body.error.message) || "";
  if (status === 429) {
    const retry = ((body && body.error && body.error.details) || []).map(d => d.retryDelay).find(Boolean);
    return { code: "rate_limited", retryAfter: retry ? parseInt(retry, 10) || 30 : 30, message: msg };
  }
  if (status === 400 && /api key/i.test(msg) || status === 401 || status === 403) return { code: "bad_key", message: msg };
  if (status === 404) return { code: "no_model", message: msg };
  return { code: "failed", message: msg || `HTTP ${status}` };
}

export class GeminiClient {
  constructor({ key, model }, fetchImpl = (...a) => globalThis.fetch(...a)) { this.key = key; this.model = model; this.fetch = fetchImpl; }
  async call(path, init = {}) {
    let res;
    try { res = await this.fetch(`${API}/${path}`, { ...init, headers: { "Content-Type": "application/json", "x-goog-api-key": this.key, ...(init.headers || {}) } }); }
    catch { throw { code: "network" }; }
    let body = null; try { body = await res.json(); } catch {}
    if (!res.ok) throw toError(res.status, body);
    return body;
  }
  // 키로 쓸 수 있는 모델을 훑는다. keep(id)가 참인 것만 { id, label }로 모은다
  async scan(keep) {
    const out = [];
    let token = "";
    for (let page = 0; page < 5; page++) {
      const b = await this.call(`models?pageSize=200${token ? "&pageToken=" + encodeURIComponent(token) : ""}`);
      for (const m of b.models || []) {
        if (!(m.supportedGenerationMethods || []).includes("generateContent")) continue;
        const id = String(m.name || "").replace(/^models\//, "");
        if (keep(id)) out.push({ id, label: m.displayName || id });
      }
      token = b.nextPageToken; if (!token) break;
    }
    return out;
  }
  // 대화에 쓸 수 있는 모델만 추려 추천 순서로 돌려준다
  async listModels() {
    const out = await this.scan(id => /^(gemini|gemma)-/.test(id) && !/(image|tts|embedding|live|audio|transcribe|translate|robotics|computer)/.test(id));
    return out.sort((a, b) => rankBy(PREFERRED)(a.id) - rankBy(PREFERRED)(b.id) || a.id.localeCompare(b.id));
  }
  // AI 목소리(글 -> 음성)용 모델. Pro는 무료 등급이 없어 뺀다
  async listVoiceModels() {
    const out = await this.scan(id => /^gemini-.*tts/.test(id) && !/pro/.test(id));
    return out.map(m => m.id).sort((a, b) => rankBy(VOICE_PREFERRED)(a) - rankBy(VOICE_PREFERRED)(b) || a.localeCompare(b));
  }
  // 글을 음성으로. { mime, data(base64) }를 돌려준다. 보통 24kHz 16비트 PCM(audio/L16)이 온다
  async speech(text, { voice = VOICE_NAME } = {}) {
    const body = { contents: [{ role: "user", parts: [{ text }] }],
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } } };
    const b = await this.call(`models/${encodeURIComponent(this.model)}:generateContent`, { method: "POST", body: JSON.stringify(body) });
    const parts = (((b.candidates || [])[0] || {}).content || {}).parts || [];
    const p = parts.find(x => x.inlineData && x.inlineData.data);
    if (!p) throw { code: "failed", message: "no-audio" };
    return { mime: String(p.inlineData.mimeType || "audio/L16;rate=24000"), data: p.inlineData.data };
  }
  async generate(prompt, { system = "" } = {}) {
    const isGemma = /^gemma-/.test(this.model);
    const text = isGemma && system ? `${system}\n\n${prompt}` : prompt;
    const body = { contents: [{ role: "user", parts: [{ text }] }], generationConfig: { temperature: 0.7, maxOutputTokens: 1000 } };
    if (system && !isGemma) body.systemInstruction = { parts: [{ text: system }] };
    if (isGemma) body.generationConfig.thinkingConfig = { thinkingLevel: "minimal" };
    const b = await this.call(`models/${encodeURIComponent(this.model)}:generateContent`, { method: "POST", body: JSON.stringify(body) });
    const parts = (((b.candidates || [])[0] || {}).content || {}).parts || [];
    const out = parts.filter(p => !p.thought).map(p => p.text || "").join("").trim();
    if (!out) throw { code: "failed", message: "empty" };
    return out;
  }
}

export function pickDefault(models) {
  const ids = models.map(m => m.id);
  return FALLBACK.find(id => ids.includes(id)) || PREFERRED.find(id => ids.includes(id)) || ids[0] || "";
}
