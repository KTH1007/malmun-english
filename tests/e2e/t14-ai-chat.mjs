// 시나리오 14: 무료 Gemini 키로 AI 자유 대화
// 실제 Google 서버가 아니라 가짜 응답으로 흐름만 확인한다. 실제 키와 실제 모델은 쓰지 않는다.
import { makeWorld, helpers, sleep, ROOT } from "./harness.mjs";
import assert from "node:assert/strict";

const hearQ = []; // 가짜 마이크가 차례로 들을 말. 비면 아무 말도 없음(no-speech)
const { w, spoken, mediaPlays } = await makeWorld({ say: () => hearQ.length ? hearQ.shift() : null });
const H = helpers(w);
// 소리 파일과 Gemini 음성은 <audio>로 튼다: jsdom의 Audio를 쓰고(재생은 mediaPlays에 기록), blob 주소는 가짜로
globalThis.Audio = w.Audio;
let blobN = 0;
const blobs = new Map();
w.URL.createObjectURL = b => { const u = "blob:t14/" + (++blobN); blobs.set(u, b); return u; };
w.URL.revokeObjectURL = u => { blobs.delete(u); };
const FAKE_KEY = "test-key-0000-not-real";
const api = [];
const plan = []; // 대화 generate 호출마다 돌려줄 응답 차례
const ttsPlan = []; // 목소리 요청마다 돌려줄 응답 차례(비면 정상 소리)
const baseFetch = globalThis.fetch;
const gfetch = async (url, init = {}) => {
  if (!String(url).startsWith("https://generativelanguage.googleapis.com/")) return baseFetch(url, init);
  api.push({ url: String(url), key: init.headers && init.headers["x-goog-api-key"], body: init.body ? JSON.parse(init.body) : null });
  const res = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
  if (init.headers["x-goog-api-key"] !== FAKE_KEY) return res(400, { error: { message: "API key not valid. Please pass a valid API key." } });
  if (String(url).includes("/models?")) return res(200, { models: [
    { name: "models/gemini-3.8-flash", displayName: "Gemini 3.8 Flash", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-3.5-flash-lite", displayName: "Gemini 3.5 Flash-Lite", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemma-4-31b-it", displayName: "Gemma 4 31B", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-3.1-flash-lite", displayName: "Gemini 3.1 Flash-Lite", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-2.5-flash-preview-tts", displayName: "TTS", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-2.5-pro-preview-tts", displayName: "TTS Pro", supportedGenerationMethods: ["generateContent"] },
    { name: "models/text-embedding-004", supportedGenerationMethods: ["embedContent"] }] });
  const body = init.body ? JSON.parse(init.body) : {};
  if (body.generationConfig && body.generationConfig.responseModalities) { // AI 목소리 요청: 24kHz 16비트 PCM 조금
    const next = ttsPlan.shift();
    if (next && next.status) return res(next.status, next.body);
    const pcm = Buffer.alloc(4800); for (let i = 0; i < 2400; i++) pcm.writeInt16LE(Math.round(Math.sin(i / 4) * 3000), i * 2);
    return res(200, { candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data: pcm.toString("base64") } }] } }] });
  }
  const next = plan.shift() || { reply: "Sounds fun! What else do you like?", ko: "재밌겠다! 또 뭘 좋아해?", fix: "", better: "", done: false };
  if (next.status) return res(next.status, next.body);
  return res(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(next) }] } }] });
};
globalThis.fetch = w.fetch = gfetch;

const { App } = await import(ROOT + "js/app.js");
const app = new App(w.document.getElementById("app"));
app.store.update(s => { s.settings.onboarded = true; s.settings.track = "opic-im2"; });
await app.boot(); await sleep(80);
const log = (...a) => console.log("  ✓", ...a);

// 1. 키가 없을 때: 연습 탭 카드는 안내, 대화 화면은 설정으로 보낸다
assert.equal(app.tutor.available(), false);
await H.go("practice");
const card = H.$('a[href="#chat"]');
assert.ok(card && /키를 넣으면/.test(H.text(card)), "연습 탭에 AI 자유 대화 카드");
await H.go("chat");
assert.match(H.text(H.$("#view")), /AI 키를 먼저 넣어 주세요/);
assert.ok(H.$('#view a[href="#me"]'));
log("키 없음: 연습 탭 카드와 대화 화면이 설정으로 안내");

// 2. 설정: 틀린 키 -> 오류 문구, 맞는 키 -> 모델 목록과 기본 모델
await H.go("me");
const block = H.$(".ai-set");
assert.ok(block, "나 탭에 AI 자유 대화 설정");
assert.match(H.text(block), /이 폰에만 저장/);
assert.match(H.text(block), /개인 정보는 말하지/);
assert.match(H.text(block), /새로 만들어 이 앱 전용/);
assert.ok(H.$('.ai-set a[href="https://aistudio.google.com/apikey"]'), "키 받는 곳 링크");
H.type(H.$(".ai-key"), "wrong-key");
await H.click(".ai-save"); await sleep(40);
assert.ok(H.text(H.$(".ai-status")).length > 5, "틀린 키 안내");
console.log("    틀린 키 안내 문구:", H.text(H.$(".ai-status")));
assert.equal(w.localStorage.getItem("malmun.gemini"), null, "틀린 키는 저장하지 않음");
H.type(H.$(".ai-key"), "  " + FAKE_KEY + " ");
await H.click(".ai-save"); await sleep(60);
const saved = JSON.parse(w.localStorage.getItem("malmun.gemini"));
assert.equal(saved.key, FAKE_KEY, "앞뒤 공백 없이 저장");
assert.equal(saved.model, "gemini-3.5-flash-lite", "기본 모델은 3.5 Flash-Lite");
assert.deepEqual(saved.models.map(m => m.id), ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash", "gemma-4-31b-it"]);
assert.ok(app.tutor.available() && app.tutor.name === "gemini");
assert.ok(api.every(c => !c.url.includes(FAKE_KEY)), "키는 주소에 넣지 않고 머리글로만");
assert.match(H.text(H.$(".ai-set")), /연결됨/);
assert.ok(!H.$(".ai-set").textContent.includes(FAKE_KEY), "화면에 키 전체를 보이지 않음");
const sel = H.$(".ai-model");
assert.equal(sel.value, "gemini-3.5-flash-lite");
sel.value = "gemma-4-31b-it"; sel.dispatchEvent(new w.Event("change", { bubbles: true })); await sleep(20);
assert.equal(JSON.parse(w.localStorage.getItem("malmun.gemini")).model, "gemma-4-31b-it");
sel.value = "gemini-3.5-flash-lite"; sel.dispatchEvent(new w.Event("change", { bubbles: true })); await sleep(20);
log("설정: 틀린 키 안내, 맞는 키 저장, 모델 목록과 고르기");

// 3. 기록 코드(다른 기기로 옮기기)에는 키가 들어가지 않는다
const code = String(app.store.exportCode());
let decoded = "";
try { decoded = Buffer.from(code, "base64").toString("utf8"); } catch {}
assert.ok(!code.includes(FAKE_KEY) && !decoded.includes(FAKE_KEY), "기록 코드에 키 없음");
log("기록 코드에 키가 들어가지 않음");

// 4. 전화 대화: 주제 고르기 -> 전화 걸기 -> 말랑이가 먼저 말함(소리 파일) -> 저절로 듣고 보냄 -> 답을 Gemini 음성으로
await H.go("practice");
assert.match(H.text(H.$('a[href="#chat"]')), /전화하듯/);
await H.go("chat");
assert.equal(H.$$(".topic-chips .chip").length, 6);
await H.click(".topic-chips .chip", "여행"); await sleep(20);
assert.ok(H.$(".call-dial"), "전화 걸기 버튼");
assert.match(H.text(H.$(".call-status")), /전화를 걸면/);
const m0 = mediaPlays.length, s0 = spoken.length;
plan.push({ reply: "Oh, Jeju is beautiful! What did you do there?", ko: "제주 예쁘지! 거기서 뭐 했어?",
  review: { errors: [{ wrong: "go", right: "went", why: "지난 일은 went로 말해요." }], corrected: "I went to Jeju last year.", natural: "I went to Jeju last year.", natural_ko: "작년에 제주도 갔어." }, done: false });
hearQ.push("I go to Jeju last year");
await H.click(".call-dial"); await sleep(10);
assert.ok(!H.$(".call-start") || H.$(".call-start").hidden || !H.$(".call-start").isConnected, "시작 안내는 걸면 사라짐");
await H.waitFor(() => H.$$(".chat-log .msg.ai").length >= 2, 5000, "AI 답");
const openerPlay = mediaPlays.slice(m0).find(u => /audio\/.*\.mp3/.test(u));
assert.ok(openerPlay, "첫 마디는 미리 만든 소리 파일로");
assert.match(H.text(H.$(".chat-log .msg.ai .msg-text")), /traveling/);
const me = H.$$(".chat-log .bubble.me");
assert.equal(me.length, 1, "들은 말은 버튼 없이 저절로 보내짐");
assert.match(H.text(me[0].querySelector(".msg-text")), /I go to Jeju last year/);
await H.waitFor(() => /고칠 점/.test(H.text(me[0].querySelector(".rv-badge"))), 2000, "첨삭 표시");
assert.ok(me[0].classList.contains("has-fix"), "고칠 점 있는 말풍선 표시");
const reply = H.$$(".chat-log .msg.ai")[1];
assert.match(H.text(reply.querySelector(".msg-text")), /Jeju is beautiful/);
const gen = api.filter(c => c.url.includes(":generateContent") && !(c.body.generationConfig && c.body.generationConfig.responseModalities));
assert.ok(gen[0].url.includes("/models/gemini-3.5-flash-lite:generateContent"));
assert.match(gen[0].body.contents[0].parts[0].text, /I go to Jeju last year/);
assert.match(gen[0].body.contents[0].parts[0].text, /phone call/i);
const tts = () => api.filter(c => c.body && c.body.generationConfig && c.body.generationConfig.responseModalities);
await H.waitFor(() => tts().length >= 1, 2000, "AI 목소리 요청");
assert.ok(tts()[0].url.includes("/models/gemini-2.5-flash-preview-tts:generateContent"), "무료 음성 모델로");
assert.ok(!api.some(c => c.url.includes("pro-preview-tts:generateContent")), "Pro 음성은 쓰지 않음");
assert.equal(tts()[0].body.contents[0].parts[0].text, "Oh, Jeju is beautiful! What did you do there?");
await H.waitFor(() => mediaPlays.slice(m0).some(u => /^blob:/.test(u)), 2000, "Gemini 음성 재생");
assert.equal(spoken.length, s0, "폰 음성(무음이면 안 나옴)은 쓰지 않음");
assert.deepEqual(JSON.parse(w.localStorage.getItem("malmun.gemini")).voiceModels, ["gemini-2.5-flash-preview-tts"], "음성 모델 목록은 한 번 찾아 저장");
// 답 뒤에도 저절로 들음. 아무 말이 없으면 한 번 더 듣고 버튼을 기다림
await H.waitFor(() => H.text(H.$(".call-talk")) === "말하기" && /버튼을 누르고/.test(H.text(H.$(".call-status"))), 5000, "말 없으면 버튼 대기");
log("전화: 걸면 먼저 말하고, 들은 말은 저절로 보내고, 답은 Gemini 음성으로 읽음, 말이 없으면 버튼 대기");

// 5. 말풍선: AI 말은 다시 듣기(한도 안 씀)와 번역, 내 말은 눌러서 첨삭
const nTts = tts().length, nPlay = mediaPlays.length;
await H.click(reply.querySelector(".chip-btn.listen")); await sleep(30);
assert.equal(tts().length, nTts, "다시 듣기는 새로 받지 않음");
assert.ok(mediaPlays.slice(nPlay).some(u => /^blob:/.test(u)), "같은 소리를 다시 재생");
const koBtn = [...reply.querySelectorAll(".chip-btn")].find(b => /번역/.test(H.text(b)));
assert.ok(reply.querySelector(".ko").hidden, "번역은 처음엔 숨김");
await H.click(koBtn); await sleep(10);
assert.ok(!reply.querySelector(".ko").hidden);
assert.match(H.text(reply.querySelector(".ko")), /제주 예쁘지/);
await H.click(me[0]); await sleep(20);
const sheet = H.$(".rv-sheet");
assert.ok(sheet, "내 말 첨삭 창");
assert.match(H.text(sheet), /틀린 부분 1개/);
assert.match(H.text(sheet.querySelector(".rv-wrong")), /go/);
assert.match(H.text(sheet.querySelector(".rv-right")), /went/);
assert.match(H.text(sheet), /지난 일은 went/);
assert.match(H.text(sheet), /고친 문장/);
assert.match(H.text(sheet.querySelector(".rv-native")), /원어민은 이렇게 말해요/);
assert.match(H.text(sheet.querySelector(".rv-native")), /작년에 제주도 갔어/);
await H.click(sheet.querySelector('button[aria-label="닫기"]')); await sleep(10);
assert.ok(!H.$(".rv-sheet"), "닫기");
log("말풍선: AI 말 다시 듣기와 번역, 내 말 누르면 틀린 부분, 고친 문장, 원어민 표현");

// 6. 대화 모델 한도: 다음 무료 Flash-Lite로 넘어가 이어짐. 고칠 게 없으면 좋아요 표시
plan.push({ status: 429, body: { error: { message: "Resource exhausted", details: [{ retryDelay: "21s" }] } } });
plan.push({ reply: "Nice! Did you eat anything special?", ko: "좋다! 특별한 거 먹었어?", review: { errors: [], corrected: "", natural: "I saw the sea.", natural_ko: "바다를 봤어." }, done: false });
hearQ.push("I saw the sea");
await H.click(".call-talk"); await sleep(10);
await H.waitFor(() => H.$$(".chat-log .msg.ai").length >= 3, 5000, "넘어간 답");
const gen2 = api.filter(c => c.url.includes(":generateContent") && !c.url.includes("tts")).slice(-2).map(c => c.url.match(/models\/([^:]+):/)[1]);
assert.deepEqual(gen2, ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"], "한도면 다른 Flash-Lite로");
const me2 = H.$$(".chat-log .bubble.me")[1];
await H.waitFor(() => /좋아요/.test(H.text(me2.querySelector(".rv-badge"))), 2000, "좋아요 표시");
await H.click(me2); await sleep(10);
assert.match(H.text(H.$(".rv-sheet")), /잘 말했어요/);
await H.click(H.$('.rv-sheet button[aria-label="닫기"]')); await sleep(10);
log("대화 한도: 다음 무료 모델로 이어짐, 고칠 게 없으면 좋아요");

// 7. 음성 한도: 그 문장만 폰 음성으로 읽고 안내
await H.waitFor(() => H.text(H.$(".call-talk")) === "말하기", 5000, "버튼 대기");
ttsPlan.push({ status: 429, body: { error: { details: [{ retryDelay: "30s" }] } } });
plan.push({ reply: "Cool! Where will you go next?", ko: "멋지다! 다음엔 어디 가?", review: { errors: [], natural: "" }, done: false });
const s1 = spoken.length;
H.type(H.$(".chat-input .input"), "Busan");
H.$(".chat-input").dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true })); await sleep(10);
await H.waitFor(() => spoken.length > s1, 5000, "폰 음성으로 대신");
assert.equal(spoken.at(-1), "Cool! Where will you go next?");
await H.waitFor(() => !H.$(".call-note").hidden, 2000, "음성 안내");
console.log("    음성 한도 안내:", H.text(H.$(".call-note")));
assert.match(H.text(H.$(".call-note")), /폰 음성/);
log("음성 한도: 그 문장은 폰 음성으로, 화면에 안내");

// 8. 모든 대화 모델 한도: 기다리라는 안내, 내 말은 못 보냄 표시 -> 다시 보내기
await H.waitFor(() => H.text(H.$(".call-talk")) === "말하기", 5000, "버튼 대기");
for (let i = 0; i < 3; i++) plan.push({ status: 429, body: { error: { details: [{ retryDelay: "15s" }] } } });
H.type(H.$(".chat-input .input"), "I ate fish");
H.$(".chat-input").dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true })); await sleep(10);
await H.waitFor(() => H.$(".bubble.ai.err"), 5000, "한도 안내");
console.log("    한도 안내 문구:", H.text(H.$(".bubble.ai.err")));
assert.match(H.text(H.$(".bubble.ai.err")), /\d+초/);
const unsent = H.$$(".chat-log .bubble.me").pop();
assert.match(H.text(unsent), /I ate fish/);
assert.match(H.text(unsent.querySelector(".rv-badge")), /못 보냄/);
// 한도에 걸린 모델은 안내한 시간 동안 쉰다. 그 시간이 지났다고 치고 다시 보낸다
app.tutor.restUntil = new Map();
plan.push({ reply: "Fish is healthy! Do you cook?", ko: "생선 건강하지! 요리해?", review: { errors: [], natural: "" }, done: false });
await H.click(".chip-btn.retry"); await sleep(10);
await H.waitFor(() => H.$$(".chat-log .msg-text").some(t => /Fish is healthy/.test(H.text(t))), 5000, "다시 보낸 답");
assert.equal(H.$$(".chat-log .bubble.me").filter(b => /I ate fish/.test(H.text(b))).length, 1, "다시 보낸 말은 한 번만");
const lastGen = api.filter(c => c.url.includes(":generateContent") && !c.url.includes("tts")).pop();
assert.match(lastGen.body.contents[0].parts[0].text, /I ate fish/);
log("모든 모델 한도: 기다리라는 안내, 못 보낸 말은 다시 보내기");

// 9. 끊기: 요약
await H.click(".call-end"); await sleep(20);
assert.match(H.text(H.$(".call-status")), /끝났어요/);
assert.ok(H.$(".call-summary"), "통화 요약");
console.log("    통화 요약:", H.text(H.$(".call-summary")));
assert.ok(!api.some(c => c.url.includes("gemma")), "Gemma로는 자동으로 넘어가지 않음");
assert.ok(api.every(c => !c.url.includes(FAKE_KEY)), "키는 주소에 넣지 않음");
log("끊기: 통화 요약");

// 10. 키 지우기
await H.go("me");
await H.click(".ai-clear"); await sleep(20);
const okBtn = H.$$("button").find(b => H.text(b) === "지우기" && !b.classList.contains("ai-clear"));
assert.ok(okBtn, "지우기 확인 창");
await H.click(okBtn); await sleep(40);
assert.equal(w.localStorage.getItem("malmun.gemini"), null);
assert.equal(app.tutor.available(), false);
assert.ok(H.$(".ai-key"), "다시 키 넣는 칸");
log("키 지우기: 이 기기에서 지워지고 다시 넣는 화면으로");

console.log("시나리오 14 통과");
process.exit(0);
