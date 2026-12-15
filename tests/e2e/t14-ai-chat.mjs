// 시나리오 14: 무료 Gemini 키로 AI 자유 대화
// 실제 Google 서버가 아니라 가짜 응답으로 흐름만 확인한다. 실제 키와 실제 모델은 쓰지 않는다.
import { makeWorld, helpers, sleep, ROOT } from "./harness.mjs";
import assert from "node:assert/strict";

let target = "";
const { w, spoken } = await makeWorld({ say: () => target });
const H = helpers(w);
const FAKE_KEY = "test-key-0000-not-real";
const api = [];
const plan = []; // generate 호출마다 돌려줄 응답 차례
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
    { name: "models/text-embedding-004", supportedGenerationMethods: ["embedContent"] }] });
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

// 4. 대화: 주제 고르기 -> AI가 먼저 말함 -> 마이크로 말하면 자동으로 보내짐 -> 어색한 문장 교정
await H.go("practice");
assert.match(H.text(H.$('a[href="#chat"]')), /어색한 문장/);
await H.go("chat");
assert.equal(H.$$(".topic-chips .chip").length, 6);
await H.click(".topic-chips .chip", "여행"); await sleep(20);
const s0 = spoken.length;
await H.click(".chat .btn.primary", "대화 시작"); await sleep(40);
assert.match(H.text(H.$(".chat-log .bubble.ai")), /traveling/);
assert.ok(spoken.length > s0, "AI 말을 소리로 읽어 줌");
plan.push({ reply: "Oh, Jeju is beautiful! What did you do there?", ko: "제주 예쁘지! 거기서 뭐 했어?", fix: "과거 일은 went로 말해요.", better: "I went to Jeju last year.", done: false });
target = "I go to Jeju last year";
await H.click(".chat .mic-sm"); await sleep(10);
await H.waitFor(() => H.$$(".chat-log .bubble.ai").length >= 2 && !H.$(".bubble.thinking"), 3000, "AI 답");
const me = H.$$(".chat-log .bubble.me");
assert.equal(me.length, 1);
assert.match(H.text(me[0]), /I go to Jeju last year/);
assert.match(H.text(me[0].querySelector(".fix")), /went/);
assert.match(H.text(me[0].querySelector(".better")), /I went to Jeju last year\./);
assert.match(H.text(H.$$(".chat-log .bubble.ai")[1]), /Jeju is beautiful/);
const gen = api.filter(c => c.url.includes(":generateContent"));
assert.ok(gen[0].url.includes("/models/gemini-3.5-flash-lite:generateContent"));
assert.match(gen[0].body.contents[0].parts[0].text, /I go to Jeju last year/);
assert.match(gen[0].body.contents[0].parts[0].text, /CEFR A2/);
log("대화: 말한 문장이 바로 보내지고, 답을 소리로 읽고, 어색한 문장은 짧게 교정");

// 5. 한도 초과: 다음 무료 모델로 넘어가 대화가 이어진다
plan.push({ status: 429, body: { error: { message: "Resource exhausted", details: [{ retryDelay: "21s" }] } } });
plan.push({ reply: "Nice! Did you eat anything special?", ko: "좋다! 특별한 거 먹었어?", fix: "", better: "", done: false });
target = "I saw the sea";
await H.click(".chat .mic-sm"); await sleep(10);
await H.waitFor(() => H.$$(".chat-log .bubble.ai").length >= 3 && !H.$(".bubble.thinking"), 3000, "넘어간 답");
const gen2 = api.filter(c => c.url.includes(":generateContent")).slice(-2).map(c => c.url.match(/models\/([^:]+):/)[1]);
assert.deepEqual(gen2, ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"], "한도면 다른 Flash-Lite로");
const lastMe = H.$$(".chat-log .bubble.me").pop();
assert.ok(!lastMe.querySelector(".fix"), "고칠 게 없으면 교정 없음");
log("한도 초과: 다음 무료 모델로 넘어가 대화가 끊기지 않음");

// 6. 모든 모델이 한도면 기다리라는 안내, 입력한 말은 지워지지 않음
for (let i = 0; i < 3; i++) plan.push({ status: 429, body: { error: { details: [{ retryDelay: "15s" }] } } });
H.type(H.$(".chat-input .input"), "I ate fish");
H.$(".chat-input").dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true })); await sleep(10);
await H.waitFor(() => H.$(".bubble.ai.err"), 3000, "한도 안내");
console.log("    한도 안내 문구:", H.text(H.$(".bubble.ai.err")));
assert.match(H.text(H.$(".bubble.ai.err")), /\d+초/);
assert.equal(H.$(".chat-input .input").value, "I ate fish", "보낸 말은 입력칸에 되돌림");
log("모든 모델 한도: 잠깐 기다리라는 안내, 입력은 그대로");

assert.ok(!api.some(c => c.url.includes("gemma")), "Gemma로는 자동으로 넘어가지 않음");

// 7. 키 지우기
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
