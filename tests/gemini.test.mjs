import { test } from "node:test";
import assert from "node:assert/strict";
import { GeminiClient, GeminiSettings, toError, pickDefault, PREFERRED, FALLBACK } from "../js/platform/gemini.js";
const { GeminiTutor, NoTutor, cefrOf } = await (globalThis.window ??= { isSecureContext: true }, import("../js/platform/tutor.js"));

const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
const memStore = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };

test("Gemini: 모델 목록은 대화 모델만 남기고 무료 우선 순서로 정렬한다", async () => {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    if (!url.includes("pageToken")) return json(200, { models: [
      { name: "models/gemini-3.8-flash", displayName: "Gemini 3.8 Flash", supportedGenerationMethods: ["generateContent"] },
      { name: "models/gemini-3.5-flash-lite", displayName: "Gemini 3.5 Flash-Lite", supportedGenerationMethods: ["generateContent", "countTokens"] },
      { name: "models/text-embedding-004", supportedGenerationMethods: ["embedContent"] },
      { name: "models/gemini-3.6-flash-image", supportedGenerationMethods: ["generateContent"] },
      { name: "models/gemini-3.5-flash-tts", supportedGenerationMethods: ["generateContent"] }
    ], nextPageToken: "p2" });
    return json(200, { models: [{ name: "models/gemma-4-31b-it", displayName: "Gemma 4 31B", supportedGenerationMethods: ["generateContent"] }] });
  };
  const list = await new GeminiClient({ key: "k-123", model: "" }, fetch).listModels();
  assert.deepEqual(list.map(m => m.id), ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemma-4-31b-it"]);
  assert.equal(pickDefault(list), "gemini-3.5-flash-lite");
  assert.equal(calls.length, 2);
  for (const c of calls) {
    assert.equal(c.init.headers["x-goog-api-key"], "k-123");
    assert.ok(!c.url.includes("k-123"), "키는 주소에 넣지 않는다");
  }
});

test("Gemini: 오류 코드 바꾸기", () => {
  assert.deepEqual(toError(429, { error: { message: "quota", details: [{ retryDelay: "17s" }] } }).retryAfter, 17);
  assert.equal(toError(429, {}).retryAfter, 30);
  assert.equal(toError(400, { error: { message: "API key not valid" } }).code, "bad_key");
  assert.equal(toError(403, {}).code, "bad_key");
  assert.equal(toError(404, {}).code, "no_model");
  assert.equal(toError(500, {}).code, "failed");
  assert.equal(toError(400, { error: { message: "bad request" } }).code, "failed");
});

test("Gemini: 일반 모델은 systemInstruction, Gemma는 앞에 붙이고 생각 최소", async () => {
  const bodies = [];
  const fetch = async (url, init) => { bodies.push({ url, body: JSON.parse(init.body) }); return json(200, { candidates: [{ content: { parts: [{ text: "hm", thought: true }, { text: "Hello!" }] } }] }); };
  assert.equal(await new GeminiClient({ key: "k", model: "gemini-3.5-flash-lite" }, fetch).generate("hi", { system: "SYS" }), "Hello!");
  assert.equal(bodies[0].body.systemInstruction.parts[0].text, "SYS");
  assert.ok(bodies[0].url.endsWith("/models/gemini-3.5-flash-lite:generateContent"));
  await new GeminiClient({ key: "k", model: "gemma-4-31b-it" }, fetch).generate("hi", { system: "SYS" });
  assert.equal(bodies[1].body.systemInstruction, undefined);
  assert.match(bodies[1].body.contents[0].parts[0].text, /^SYS[\s\S]*hi$/);
  assert.equal(bodies[1].body.generationConfig.thinkingConfig.thinkingLevel, "minimal");
});

test("Gemini: 빈 답과 연결 실패", async () => {
  await assert.rejects(new GeminiClient({ key: "k", model: "m" }, async () => json(200, { candidates: [] })).generate("x"), e => e.code === "failed");
  await assert.rejects(new GeminiClient({ key: "k", model: "m" }, async () => { throw new TypeError("offline"); }).generate("x"), e => e.code === "network");
  await assert.rejects(new GeminiClient({ key: "k", model: "m" }, async () => json(429, { error: { details: [{ retryDelay: "5s" }] } })).generate("x"), e => e.code === "rate_limited" && e.retryAfter === 5);
});

test("Gemini 설정: 이 기기 저장소에만 따로 저장하고 지울 수 있다", () => {
  const st = memStore(); const g = new GeminiSettings(st);
  assert.deepEqual(g.load(), { key: "", model: "", models: [], voiceModels: null, voice: true });
  g.save({ key: "abc", models: [{ id: "gemini-3.5-flash-lite" }], model: "gemini-3.5-flash-lite" });
  assert.equal(g.load().key, "abc");
  assert.deepEqual([...st.m.keys()], ["malmun.gemini"]);
  g.clear(); assert.equal(g.load().key, "");
  st.setItem("malmun.gemini", "{bad"); assert.equal(g.load().key, "");
});

test("Gemini 선생님: 한도에 걸리면 다음 무료 모델로 넘어가고, 쉬는 모델은 건너뛴다", async () => {
  let t = 1000; const used = [];
  const plan = { "gemini-3.5-flash-lite": [{ code: "rate_limited", retryAfter: 20 }], "gemini-3.1-flash-lite": [] };
  const makeClient = ({ model }) => ({ generate: async () => { used.push(model); const q = plan[model]; if (q && q.length) throw q.shift(); return JSON.stringify({ reply: "Nice!", fix: "", better: "" }); } });
  const settings = { key: "k", model: "gemini-3.5-flash-lite", models: [{ id: "gemini-3.5-flash-lite" }, { id: "gemma-4-31b-it" }, { id: "gemini-3.1-flash-lite" }] };
  const tutor = new GeminiTutor(settings, makeClient, () => t);
  assert.equal(tutor.available(), true);
  const r = await tutor.roleplay({ partner: "friend", setting: "chat", goal: "talk" }, [{ who: "me", text: "I go store yesterday" }], "IM2");
  assert.equal(r.reply, "Nice!");
  assert.deepEqual(used, ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]);
  assert.equal(tutor.lastModel, "gemini-3.1-flash-lite");
  assert.ok(!used.includes("gemma-4-31b-it"), "Gemma로는 자동으로 넘어가지 않음");
  used.length = 0; t += 5000;
  await tutor.roleplay({ partner: "friend", setting: "chat", goal: "talk" }, [], "IM2");
  assert.deepEqual(used, ["gemini-3.1-flash-lite"], "쉬는 중인 모델은 건너뛴다");
  used.length = 0; t += 20000;
  await tutor.roleplay({ partner: "friend", setting: "chat", goal: "talk" }, [], "IM2");
  assert.deepEqual(used, ["gemini-3.5-flash-lite"], "쉬는 시간이 끝나면 고른 모델로 돌아온다");
});

test("Gemini 선생님: 모두 한도면 가장 빨리 풀리는 시간을 알려 주고, 키 오류는 바로 알린다", async () => {
  const settings = { key: "k", model: "gemini-3.5-flash-lite", models: [{ id: "gemini-3.5-flash-lite" }, { id: "gemini-3.1-flash-lite" }, { id: "gemma-4-31b-it" }] };
  const lim = { "gemini-3.5-flash-lite": 40, "gemini-3.1-flash-lite": 12, "gemma-4-31b-it": 1 };
  const busy = new GeminiTutor(settings, ({ model }) => ({ generate: async () => { throw { code: "rate_limited", retryAfter: lim[model] }; } }), () => 0);
  await assert.rejects(busy.roleplay({ partner: "a", setting: "b", goal: "c" }, [], "IM2"), e => e.code === "rate_limited" && e.retryAfter === 12);
  let n = 0;
  const bad = new GeminiTutor(settings, () => ({ generate: async () => { n++; throw { code: "bad_key" }; } }), () => 0);
  await assert.rejects(bad.roleplay({ partner: "a", setting: "b", goal: "c" }, [], "IM2"), e => e.code === "bad_key");
  assert.equal(n, 1);
  assert.equal(new GeminiTutor({ key: "", model: "" }).available(), false);
  assert.equal(new NoTutor().available(), false);
});

test("대화 수준 바꾸기와 기본 모델 순서", () => {
  assert.equal(cefrOf("IM1"), "A1-A2");
  assert.equal(cefrOf("AL"), "B1-B2");
  assert.equal(PREFERRED[0], "gemini-3.5-flash-lite");
  assert.equal(FALLBACK[1], "gemini-3.1-flash-lite");
  assert.ok(!FALLBACK.some(id => id.startsWith("gemma")), "Gemma는 자동 대체에서 뺌");
  assert.equal(pickDefault([{ id: "gemma-4-31b-it" }, { id: "gemini-3.1-flash-lite" }]), "gemini-3.1-flash-lite");
  const t = new GeminiTutor({ key: "k", model: "gemma-4-31b-it", models: [{ id: "gemma-4-31b-it" }, { id: "gemini-3.5-flash-lite" }] });
  assert.deepEqual(t.order(), ["gemma-4-31b-it", "gemini-3.5-flash-lite"], "Gemma를 직접 고르면 쓰고, 한도면 Flash-Lite로");
});
