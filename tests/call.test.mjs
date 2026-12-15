// 전화 대화 흐름, AI 답 모양 맞추기, AI 목소리(Gemini 음성 -> 폰 음성) 단위 테스트
import { test } from "node:test";
import assert from "node:assert/strict";
import { CallSession } from "../js/core/call.js";
import { pcmToWav, audioBlob, GeminiVoice, AiVoice } from "../js/platform/ai-voice.js";

globalThis.window ??= { isSecureContext: true };
const { normalizeReply, reviewState } = await import("../js/platform/tutor.js");

const tick = () => new Promise(r => setTimeout(r, 0));
async function settle(n = 20) { for (let i = 0; i < n; i++) await tick(); }

// 가짜 기기: 말한 것, 들은 것, 받은 이벤트를 기록한다
function rig({ hear = [], answers = [], speakOk = true } = {}) {
  const ev = [], spoke = [], asked = [];
  let listens = 0;
  const deps = {
    wait: async () => {},
    emit: e => ev.push(e),
    speak: async t => { spoke.push(t); return { ok: speakOk, via: speakOk ? "gemini" : "phone" }; },
    listen: async () => { const r = hear[listens++] ?? { text: "", error: "aborted" }; return typeof r === "string" ? { text: r } : r; },
    ask: async h => { asked.push(h.map(x => x.text)); const a = answers.shift(); if (a instanceof Error || (a && a.code)) throw a; return normalizeReply(a || { reply: "OK!", ko: "좋아!" }); },
    stopListen() {}, stopSpeak() {}
  };
  return { deps, ev, spoke, asked, states: () => ev.filter(e => e.type === "state").map(e => e.state) };
}

test("전화: AI 첫 마디 -> 저절로 듣기 -> 보내기 -> 답 말하기 -> 다시 듣기", async () => {
  const r = rig({ hear: ["I go to Jeju last year"], answers: [{ reply: "Nice! What did you do?", ko: "좋다! 뭐 했어?", review: { errors: [{ wrong: "go", right: "went", why: "지난 일은 과거형" }], corrected: "I went to Jeju last year.", natural: "I went to Jeju last year.", natural_ko: "작년에 제주도 갔어." } }] });
  const c = new CallSession(r.deps, { opener: "Hi! Do you like traveling?" });
  await c.start(); await settle();
  assert.deepEqual(r.spoke, ["Hi! Do you like traveling?", "Nice! What did you do?"]);
  assert.deepEqual(r.states().slice(0, 6), ["ai", "listen", "think", "ai", "listen", "wait"]);
  const me = r.ev.find(e => e.type === "me");
  assert.equal(me.text, "I go to Jeju last year");
  const rv = r.ev.find(e => e.type === "review");
  assert.equal(rv.id, me.id);
  assert.equal(rv.review.errors[0].right, "went");
  assert.equal(r.ev.find(e => e.type === "turn").turns, 1);
  assert.deepEqual(r.asked[0], ["Hi! Do you like traveling?", "I go to Jeju last year"]);
});

test("전화: 아무 말이 없으면 한 번 더 듣고, 그래도 없으면 버튼을 기다린다", async () => {
  const r = rig({ hear: [{ text: "", error: "no-speech" }, { text: "", error: "no-speech" }] });
  const c = new CallSession(r.deps, { opener: "Hello!" });
  await c.start(); await settle();
  assert.deepEqual(r.states(), ["ai", "listen", "listen", "wait"]);
  assert.ok(r.ev.some(e => e.type === "quiet"));
  assert.equal(c.auto, true, "다음엔 다시 저절로 듣는다");
});

test("전화: 저절로 듣기가 안 되는 폰이면 그때부터 눌러서 말하기로 바꾼다", async () => {
  const r = rig({ hear: [{ text: "", error: "no-start" }, "I like pizza"], answers: [{ reply: "Me too!" }] });
  const c = new CallSession(r.deps, { opener: "Hi!" });
  await c.start(); await settle();
  assert.equal(c.state, "wait"); assert.equal(c.auto, false);
  assert.ok(r.ev.some(e => e.type === "mic-trouble" && e.error === "no-start"));
  c.talk(); await settle();
  assert.deepEqual(r.spoke, ["Hi!", "Me too!"]);
  assert.equal(c.state, "wait", "AI가 답한 뒤에도 버튼을 기다린다");
});

test("전화: AI 답을 못 받으면 내 말을 되살려 다시 보낼 수 있다", async () => {
  const r = rig({ hear: ["I ate fish"], answers: [{ code: "rate_limited", retryAfter: 15 }, { reply: "Yum!" }] });
  const c = new CallSession(r.deps, { opener: "Hi!" });
  await c.start(); await settle();
  assert.equal(c.state, "wait");
  assert.ok(r.ev.some(e => e.type === "unsent" && e.text === "I ate fish"));
  assert.equal(r.ev.find(e => e.type === "error").error.code, "rate_limited");
  assert.equal(c.history.length, 1, "못 보낸 말은 대화 기록에서 뺀다");
  c.retry(); await settle();
  assert.equal(r.spoke.at(-1), "Yum!");
  assert.deepEqual(r.asked.at(-1), ["Hi!", "I ate fish"]);
});

test("전화: 글자로 보내기, 말하는 중 끊고 말하기, 끊기", async () => {
  const r = rig({ hear: [{ text: "", error: "aborted" }, "Bye"], answers: [{ reply: "Sure!" }, { reply: "See you!" }] });
  const c = new CallSession(r.deps, { opener: "Hi!" });
  await c.start(); await settle();
  assert.equal(c.state, "wait");
  assert.equal(c.type("Can you help me?"), true); await settle();
  assert.ok(r.spoke.includes("Sure!"));
  c.end(); assert.equal(c.state, "ended");
  assert.equal(c.type("more"), false, "끊은 뒤에는 보내지 않는다");
  assert.equal(r.ev.at(-1).type, "state"); assert.equal(r.ev.at(-1).state, "ended");
});

test("전화: 첫 마디가 없으면 AI가 먼저 말을 건다", async () => {
  const r = rig({ answers: [{ reply: "Hi there! How are you?" }] });
  const c = new CallSession(r.deps);
  await c.start(); await settle();
  assert.deepEqual(r.spoke, ["Hi there! How are you?"]);
  assert.ok(!r.ev.some(e => e.type === "me" || e.type === "turn"));
});

test("전화: AI 목소리가 안 나오면 알린다", async () => {
  const r = rig({ speakOk: false });
  const c = new CallSession(r.deps, { opener: "Hi!" });
  await c.start(); await settle();
  assert.ok(r.ev.some(e => e.type === "voice-trouble"));
});

test("AI 답 모양: 새 모양과 예전 모양(fix, better)을 같은 모양으로", () => {
  const a = normalizeReply({ reply: " Hi ", ko: "안녕", review: { errors: [{ wrong: "go", right: "went", why: "과거" }, {}], corrected: "I went.", natural: "I went there.", natural_ko: "거기 갔어" }, done: true });
  assert.equal(a.reply, "Hi"); assert.equal(a.review.errors.length, 1); assert.equal(a.better, "I went there."); assert.equal(a.fix, "과거"); assert.equal(a.done, true);
  const b = normalizeReply({ reply: "Ok", fix: "went로 말해요", better: "I went." });
  assert.equal(b.review.errors[0].why, "went로 말해요"); assert.equal(b.review.natural, "I went.");
  const c = normalizeReply(null);
  assert.ok(c.reply.length > 0); assert.deepEqual(c.review.errors, []);
  assert.equal(reviewState(a.review, "I go"), "fix");
  assert.equal(reviewState({ errors: [], natural: "I like it a lot!" }, "I like it very much"), "tip");
  assert.equal(reviewState({ errors: [], natural: "I like pizza." }, "i like pizza"), "good");
  assert.equal(reviewState(null, "x"), "none");
});

test("AI 목소리: PCM을 WAV로 감싸고 소리 크기를 맞춘다", () => {
  const n = 2400, pcm = new Uint8Array(n * 2), dv = new DataView(pcm.buffer);
  for (let i = 0; i < n; i++) dv.setInt16(i * 2, Math.round(Math.sin(i / 5) * 800), true); // 아주 작은 소리
  const wav = pcmToWav(pcm, 24000);
  const v = new DataView(wav.buffer);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), "RIFF");
  assert.equal(v.getUint32(24, true), 24000);
  assert.equal(v.getUint32(40, true), n * 2);
  let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(v.getInt16(44 + i * 2, true)));
  assert.ok(peak > 800 * 2.5 && peak <= 0.89 * 32767 + 1, "작은 소리는 키우되 너무 크지 않게");
  const b = audioBlob({ mime: "audio/L16;codec=pcm;rate=24000", data: Buffer.from(pcm).toString("base64") });
  assert.equal(b.type, "audio/wav"); assert.equal(b.size, 44 + n * 2);
  assert.equal(audioBlob({ mime: "audio/wav", data: Buffer.from("RIFFxxxx").toString("base64") }).type, "audio/wav");
});

test("AI 목소리: 음성 모델 목록을 한 번만 찾고, 한도면 다음 모델, 모두 안 되면 오류", async () => {
  const calls = [], saved = [];
  let listed = 0;
  const behave = { "gemini-3.8-flash-lite-tts": { code: "rate_limited", retryAfter: 30 }, "gemini-2.5-flash-preview-tts": null };
  const makeClient = ({ model }) => ({
    listVoiceModels: async () => { listed++; return ["gemini-2.5-flash-preview-tts", "gemini-3.8-flash-lite-tts"]; },
    speech: async () => { calls.push(model); const b = behave[model]; if (b) throw b; return { mime: "audio/L16;rate=24000", data: Buffer.from(new Uint8Array(96)).toString("base64") }; }
  });
  let t = 1000;
  const v = new GeminiVoice({ key: "k", voice: true, voiceModels: null }, { save: p => saved.push(p), makeClient, now: () => t });
  const blob = await v.synth("Hello");
  assert.equal(blob.type, "audio/wav");
  assert.deepEqual(calls, ["gemini-3.8-flash-lite-tts", "gemini-2.5-flash-preview-tts"], "추천 순서대로, 한도면 다음");
  assert.deepEqual(saved, [{ voiceModels: ["gemini-2.5-flash-preview-tts", "gemini-3.8-flash-lite-tts"] }]);
  await v.synth("Again");
  assert.equal(listed, 1, "목록은 한 번만");
  assert.equal(calls.at(-1), "gemini-2.5-flash-preview-tts", "쉬는 모델은 건너뜀");
  behave["gemini-2.5-flash-preview-tts"] = { code: "rate_limited", retryAfter: 60 };
  await assert.rejects(v.synth("x"), e => e.code === "rate_limited");
  const off = new GeminiVoice({ key: "k", voice: false, voiceModels: [] });
  await assert.rejects(off.synth("x"), e => e.code === "off");
  const none = new GeminiVoice({ key: "k", voice: true, voiceModels: [] });
  await assert.rejects(none.synth("x"), e => e.code === "no_model");
});

test("AI 목소리: Gemini 음성은 <audio>로, 같은 문장은 다시 받지 않고, 안 되면 폰 음성", async () => {
  let synthCalls = 0, fail = false;
  const synth = { enabled: () => true, synth: async () => { synthCalls++; if (fail) throw { code: "rate_limited" }; return new Blob(["x"], { type: "audio/wav" }); } };
  const played = [], phoned = [];
  const player = { play: async url => { played.push(url); return true; }, stop() {} };
  const phone = { speak: async t => { phoned.push(t); return true; }, stop() {} };
  let n = 0;
  const v = new AiVoice({ synth, player, phone, makeUrl: () => "blob:" + (++n), dropUrl() {} });
  assert.deepEqual(await v.speak("Hi there"), { ok: true, via: "gemini" });
  assert.deepEqual(await v.speak("hi  there"), { ok: true, via: "gemini" });
  assert.equal(synthCalls, 1, "다시 듣기는 한도를 쓰지 않음");
  assert.deepEqual(played, ["blob:1", "blob:1"]);
  fail = true;
  assert.deepEqual(await v.speak("New line"), { ok: true, via: "phone" });
  assert.equal(v.note, "limit");
  assert.deepEqual(phoned, ["New line"]);
  const noKey = new AiVoice({ synth: null, player, phone });
  assert.equal((await noKey.speak("Yo")).via, "phone");
});
