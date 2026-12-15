// 시나리오 8: 가짜 음성으로 모든 말하기 화면의 흐름 점검
// 가짜 음성 인식(성공, 중간 결과만, 소리 없음, 권한 거부, 네트워크, 마이크 오류, 시작 신호 없음, 끝 신호 없음)과
// 가짜 마이크, 가짜 녹음기(미리 만든 음성 파일 바이트를 녹음 결과로 씀)를 끼우고
// 듣는 중이 반드시 풀리는지, 결과나 실패 이유가 보이는지, 점수와 복습과 경험치가 맞게 바뀌는지 본다.
import { makeWorld, helpers, sleep, ROOT } from "./harness.mjs";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const mp3 = readdirSync(ROOT + "audio").find(f => f.endsWith(".mp3"));
const bytes = new Uint8Array(readFileSync(ROOT + "audio/" + mp3));
let queue = [], denyMic = false;
const world = await makeWorld({ voice: () => queue.shift() || { text: "" }, media: { deny: () => denyMic, bytes } });
const { w, recLog, media, errors } = world;
const H = helpers(w);
const clip = [];
Object.defineProperty(w.navigator, "clipboard", { configurable: true, value: { writeText: async t => { clip.push(t); } } });
const { App } = await import(ROOT + "js/app.js");
const P = await import(ROOT + "js/core/progress.js");
const G = await import(ROOT + "js/core/game.js");
const app = new App(w.document.getElementById("app"));
app.store.update(s => { s.settings.onboarded = true; s.settings.track = "opic-im3"; });
await app.boot(); await sleep(80);
const tr = app.track, u0 = tr.order[0], U = tr.unitsById[u0];
let passed = 0;
const log = (...a) => { passed++; console.log("  ✓", ...a); };
const srsHas = en => Object.values(app.store.state.srs).some(x => x.en === en);
const srsN = () => Object.keys(app.store.state.srs).length;
const xp = () => G.totalXp(app.store.state);
const L = app.listener.fallback || app.listener;
const resetListener = () => { L.blocked = false; L.stalls = 0; if (app.listener.off !== undefined) app.listener.off = false; };

// 말하기 한 번: 마이크 누르고, 필요하면 tapAfter ms 뒤 다시 탭(다 말했으면 탭), 듣는 중이 풀릴 때까지 기다린다
async function speakOnce(scope, action, { tapAfter = 0, ms = 7000 } = {}) {
  queue = [action];
  const mic = scope.querySelector(".btn.mic");
  assert.ok(mic && !mic.hidden, "마이크 버튼");
  const n = recLog.length;
  await H.click(mic);
  if (action.stall || action.hang != null) assert.ok(mic.classList.contains("on"), "신호가 없으면 듣는 중으로 남아 있다가");
  if (tapAfter) { await sleep(tapAfter); if (mic.classList.contains("on") && !mic.disabled) await H.click(mic); }
  await H.waitFor(() => !mic.classList.contains("on") && !mic.disabled && H.text(scope.querySelector(".sc-result")), ms, "듣는 중이 풀리고 결과가 보임");
  assert.ok(recLog.length > n || action.stall, "음성 인식이 시작됨");
  assert.ok(!/듣는 중|확인하는 중/.test(H.text(mic)), "버튼 글자가 말하기로 돌아옴: " + H.text(mic));
  assert.equal(H.text(scope.querySelector(".sc-live")), "", "듣고 있어요 안내가 남지 않음");
  return H.text(scope.querySelector(".sc-result"));
}
const scope = () => H.$(".step-body .speak-check") || H.$(".speak-check");
async function openUnitStep(label) {
  await H.go("home"); await H.go("unit/" + u0); await sleep(30);
  if (H.$(".auto-review")) await H.click(".auto-review .btn.ghost", "나중에");
  await H.click(H.byText(".stepper .st", label)); await sleep(30);
}

// 0. 과 단계를 열어 둔다 (내 답변까지 들어갈 수 있게)
app.store.update(s => { const r = P.unitRec(s, u0); Object.assign(r.steps, { words: 1, patterns: 1, shadow: 1, role: 1, quiz: 1 }); });

// 1. 핵심 문장: 성공과 실패와 각종 오류
await openUnitStep("핵심 문장");
const pat = U.patterns[0];
let x0 = xp(), n0 = srsN();
app.sfx.played.length = 0;
let r = await speakOnce(scope(), { text: pat.en });
assert.match(r, /100점/); assert.match(r, /들린 말:/);
assert.equal(app.sfx.played.at(-1), "right", "통과하면 정답 소리");
assert.equal(srsN(), n0, "통과하면 복습에 안 들어감");
assert.equal(scope().querySelectorAll(".w.ok").length, pat.en.split(/\s+/).length, "모든 단어 초록");
log("핵심 문장 성공: 100점, 들린 말 표시, 단어 모두 맞음, 복습 추가 없음");

r = await speakOnce(scope(), { text: "banana" });
assert.match(r, /\d+점/); assert.match(r, /놓친 단어/);
assert.equal(app.sfx.played.at(-1), "wrong", "못 넘으면 틀림 소리");
assert.ok(srsHas(pat.en), "틀린 문장은 복습에");
assert.ok(scope().querySelectorAll(".w.miss").length > 0, "놓친 단어 빨강");
log("핵심 문장 실패: 낮은 점수, 놓친 단어 칩, 문장이 복습에 들어감");

r = await speakOnce(scope(), { interim: pat.en });
assert.match(r, /100점/);
log("중간 결과만 오고 끝나도 그 말로 채점");

n0 = srsN();
r = await speakOnce(scope(), { error: "no-speech" });
assert.match(r, /못 알아들었어요/); assert.ok(H.byText(".sc-result button", "다시 말하기")); assert.ok(H.byText(".sc-result button", "타이핑으로"));
assert.equal(srsN(), n0, "못 알아들은 건 복습에 안 넣음");
r = await speakOnce(scope(), { text: pat.en }, {}); // 결과 칸의 다시 말하기 대신 큰 버튼으로도 된다
assert.match(r, /100점/);
log("소리 없음: 못 알아들었어요와 다시 말하기, 타이핑, 원어민 듣기 버튼. 복습에 안 넣음");

for (const code of ["network", "audio-capture"]) {
  r = await speakOnce(scope(), { error: code });
  assert.match(r, /타이핑으로 바꿨어요/); assert.equal(scope().querySelector(".sc-type").hidden, false, "타이핑 칸 열림");
  scope().querySelector(".sc-type input").value = pat.en;
  scope().querySelector(".sc-type").dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true })); await sleep(20);
  assert.match(H.text(scope().querySelector(".sc-result")), /쓴 말:/);
  await openUnitStep("핵심 문장");
}
log("네트워크, 마이크 오류: 타이핑 칸이 열리고 타이핑으로 채점");

r = await speakOnce(scope(), { hang: "I am" }, { tapAfter: 60 });
assert.match(r, /들린 말: I am/);
log("끝 신호가 안 와도 탭하면 1.5초 안에 들은 데까지 채점 (확인하는 중에서 안 멈춤)");

r = await speakOnce(scope(), { stall: 1 }, { tapAfter: 100 });
assert.match(r, /시작되지 않았어요/); assert.equal(L.blocked, false);
r = await speakOnce(scope(), { stall: 1 }, { ms: 7000 });
assert.match(r, /연달아 시작되지 않았어요/); assert.equal(L.blocked, false);
assert.equal(scope().querySelector(".btn.mic").hidden, false, "두 번 멈춰도 마이크는 남겨 둔다 (원인이 풀리면 다시 쓸 수 있게)");
r = await speakOnce(scope(), { text: pat.en });
assert.match(r, /100점/, "멈춘 뒤에도 다시 누르면 알아듣는다");
log("시작 신호 없음(아이폰 증상): 다시 해 보라고 안내, 두 번 멈춰도 마이크는 꺼지지 않고 다음엔 다시 알아들음");
resetListener();

await openUnitStep("핵심 문장");
r = await speakOnce(scope(), { error: "not-allowed" });
assert.match(r, /권한이 꺼져/); assert.equal(L.blocked, true);
log("권한 거부: 설정 안내와 타이핑");
resetListener();
assert.equal(xp(), x0, "말하기 자체로는 경험치가 바뀌지 않음 (단계 끝낼 때만)");
log("위 말하기들로 경험치가 따로 오르지 않음");

// 2. 내 녹음: 가짜 마이크와 가짜 녹음기
await openUnitStep("핵심 문장");
const recBtn = () => scope().querySelector('[aria-label="내 목소리 녹음"]');
for (let k = 0; k < 2; k++) {
  await H.click(recBtn()); await sleep(10);
  assert.ok(recBtn().classList.contains("on"), "녹음 중 표시");
  await H.click(recBtn()); await H.waitFor(() => scope().querySelector(".mine"), 2000, "내 녹음 다시 듣기");
  assert.ok(!recBtn().classList.contains("on"));
}
assert.equal(media.recordings.length, 2); assert.ok(media.tracksStopped >= 2, "녹음 끝나면 마이크를 닫음");
const before = media.plays.length;
await H.click(scope().querySelector(".mine"));
assert.ok(media.plays.length > before && media.plays.at(-1).startsWith("blob:"), "내 녹음 재생");
log(`녹음 두 번: 녹음 중 표시, 끝나면 마이크 닫고 바로 들려줌 (${bytes.length}바이트 음성 파일을 녹음으로 사용)`);

await H.go("recordings"); await H.waitFor(() => H.$(".card.rec") || H.byText(".card", "아직 녹음이"), 2000, "녹음 목록");
const recCard = H.$$(".card.rec").find(c => H.text(c).includes(pat.en));
assert.ok(recCard, "녹음 목록에 문장");
assert.ok(H.byText(".card.rec button", "처음") && H.byText(".card.rec button", "최근"), "처음과 최근 둘 다");
const b2 = media.plays.length;
await H.click(H.byText(".card.rec button", "처음")); await H.click(H.byText(".card.rec button", "최근"));
assert.equal(media.plays.length, b2 + 2);
log("내 녹음 비교 화면: 처음 녹음과 최근 녹음이 남고 둘 다 재생");

denyMic = true;
await openUnitStep("핵심 문장");
await H.click(recBtn()); await sleep(20);
assert.equal(recBtn().hidden, true, "권한 거부면 녹음 버튼을 감춤");
assert.match(H.$$(".toast").map(H.text).join(" "), /마이크 권한이 없어/);
denyMic = false; app.recorder.blocked = false;
log("마이크 권한 거부: 녹음 버튼을 감추고 이유를 알림");

// 3. 단어, 따라 말하기, 역할극, 내 답변
await openUnitStep("단어");
r = await speakOnce(scope(), { text: U.words[0][0] }); assert.match(r, /100점/);
log("단어 단계 말하기: 100점");

await openUnitStep("따라 말하기");
const line0 = U.dialog[0][1];
r = await speakOnce(scope(), { text: line0 }); assert.match(r, /100점/);
r = await speakOnce(scope(), { error: "no-speech" }); assert.match(r, /못 알아들었어요/);
log("따라 말하기 단계: 성공과 소리 없음 모두 결과가 남음");

await openUnitStep("대화하기");
const bubbles = () => H.$$(".chat-log .bubble.me").length;
let turn = U.dialog.find(l => l[0] === "B")[1];
r = await speakOnce(H.$(".role-turn .speak-check"), { text: turn }); assert.match(r, /100점/);
assert.equal(bubbles(), 1, "내 말풍선");
await sleep(1000);
const next = H.$(".role-turn .speak-check");
if (next) {
  r = await speakOnce(next, { error: "no-speech" }); assert.match(r, /못 알아들었어요/);
  assert.equal(bubbles(), 1, "못 알아들으면 다음 차례로 안 넘어감");
}
log("역할극: 말하면 말풍선이 생기고 다음 차례, 못 알아들으면 그 자리에서 다시");

await openUnitStep("내 이야기");
H.$$(".fields input").forEach((i, k) => { i.value = "Kim" + k; i.dispatchEvent(new w.Event("input", { bubbles: true })); });
await H.click(".btn", "답변 저장하고 말해 보기"); await sleep(20);
const ans = app.store.state.scripts[u0].text;
r = await speakOnce(H.$(".step-body .speak-check"), { text: ans }); assert.match(r, /100점/);
log("내 답변: 저장한 답변을 말하면 100점");

// 4. 연습 화면들: 복습, 듣기, 롤플레이, 오늘의 표현, 나만의 답변
app.store.update(s => { s.srs = {}; });
const S = await import(ROOT + "js/core/srs.js");
app.store.update(s => { S.addMiss(s, { type: "sentence", en: pat.en, ko: pat.ko, src: u0 }, app.today()); });
await H.go("review"); await sleep(20);
for (let k = 0; k < 10 && !H.$(".page .speak-check"); k++) {
  if (H.$(".idk")) await H.click(".idk");
  const nx = H.byText(".btn", "결과 보기") || H.byText(".btn", "계속"); if (nx) await H.click(nx);
  await sleep(20);
}
r = await speakOnce(H.$(".page .speak-check"), { text: pat.en }); assert.match(r, /100점/);
log("복습 시험: 틀린 문장을 끝에서 소리 내어 다시, 100점");

await H.go("listen"); await sleep(20);
await H.click(".choice"); await sleep(10);
const lsc = H.$(".page .speak-check"); const lineEn = H.text(lsc.querySelector(".sc-line"));
r = await speakOnce(lsc, { text: lineEn }); assert.match(r, /100점/);
log("듣기 훈련: 뜻을 고른 뒤 따라 말하기 100점");

const rp = app.extras.roleplays.items[0];
await H.go("roleplay/" + rp.id); await sleep(30);
const rpLine = rp.script.find(l => l[0] === "B")[1];
const xr = xp();
r = await speakOnce(H.$(".role-turn .speak-check"), { text: rpLine }); assert.match(r, /100점/);
assert.equal(H.$$(".chat-log .bubble.me").length, 1);
log("상황 롤플레이: 대사를 말하면 말풍선이 생기고 다음 차례");
await sleep(800);
for (let k = 0; k < 20 && H.$(".role-turn .speak-check"); k++) {
  const sc = H.$(".role-turn .speak-check");
  const want = rp.script.filter(l => l[0] === "B")[H.$$(".chat-log .bubble.me").length][1];
  await speakOnce(sc, { text: want }); await sleep(800);
}
assert.ok(H.byText(".card", "대본을 끝까지"), "끝까지");
assert.equal(xp(), xr + G.XP.roleplayTurn * 2, "롤플레이 완주 경험치 한 번");
log("상황 롤플레이 완주: 끝 화면과 경험치 한 번");

await H.go("daily"); await sleep(20);
const dsc = H.$(".page .speak-check");
r = await speakOnce(dsc, { text: H.text(dsc.querySelector(".sc-line")) }); assert.match(r, /100점/);
log("오늘의 표현: 따라 말하기 100점");

await H.go("profile"); await sleep(20);
H.$$(".personal form input").forEach(i => { i.value = "test"; });
H.$(".personal form").dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true })); await sleep(30);
const pc = H.$(".answers .speak-check"); const ptxt = H.text(H.$(".answers .answer-text"));
r = await speakOnce(pc, { text: ptxt }); assert.match(r, /100점/);
log("나만의 답변: 만든 답변을 말하면 100점");

// 5. 한국어 -> 영어 마이크: 누르면 듣고, 다시 누르면 멈추고 들은 말이 들어감
await H.go("k2e"); await sleep(20);
const km = H.$(".mic-sm"), ta = H.$("textarea");
queue = [{ hang: "화장실이 어디예요" }];
await H.click(km); await sleep(20);
assert.ok(km.classList.contains("on"));
await H.click(km); // 다시 누르면 그만 듣기 (예전엔 새로 시작해서 버튼 표시가 꼬였다)
await H.waitFor(() => !km.classList.contains("on"), 3000, "한국어 마이크 꺼짐");
assert.equal(ta.value, "화장실이 어디예요"); assert.equal(recLog.at(-1).lang, "ko-KR");
await H.click(".btn", "영어로 바꾸기"); await sleep(30);
assert.match(H.text(H.$(".page")), /Where is the bathroom/i);
queue = [{ error: "no-speech" }];
await H.click(km); await H.waitFor(() => !km.classList.contains("on"), 2000, "꺼짐");
assert.match(H.$$(".toast").map(H.text).join(" "), /소리가 안 들렸어요/);
log("한국어 -> 영어: 다시 누르면 멈추고 들은 한국어가 칸에 들어감, 영어 문장으로 바뀜, 소리 없으면 안내");

// 6. 오픽 모의고사: 계속 듣기, 이어 붙이기, 멈추기, 소리 없이 끝없이 다시 켜지지 않기
await H.go("mock"); await sleep(20);
await H.click(".btn", "시험 시작"); await sleep(30);
const mm = () => H.$(".mock .btn.mic"), box = () => H.$(".answer-box");
queue = [{ text: "I live in Seoul" }];
await H.click(mm()); await sleep(30);
assert.ok(mm().classList.contains("on")); assert.equal(recLog.at(-1).continuous, true);
assert.equal(box().value, "I live in Seoul");
await H.click(mm()); await H.waitFor(() => !mm().classList.contains("on"), 2500, "그만 말하기");
assert.equal(box().value, "I live in Seoul");
queue = [{ text: "with my family" }];
await H.click(mm()); await sleep(30); await H.click(mm()); await sleep(40);
assert.equal(box().value, "I live in Seoul with my family", "이어 말하면 뒤에 붙음");
assert.match(H.text(H.$(".mock")), /7단어/);
queue = [{ interim: "" }, { interim: "" }, { interim: "" }, { interim: "" }, { interim: "" }]; // 아무것도 못 듣고 바로 끝나는 경우
const nStart = recLog.length;
await H.click(mm()); await H.waitFor(() => !mm().classList.contains("on"), 3000, "빈 결과 세 번이면 꺼짐");
assert.ok(recLog.length - nStart <= 3, "끝없이 다시 켜지 않음: " + (recLog.length - nStart));
assert.match(H.$$(".toast").map(H.text).join(" "), /소리가 안 들려서 마이크를 껐어요/);
queue = [{ error: "not-allowed" }];
await H.click(mm()); await H.waitFor(() => !mm().classList.contains("on"), 2000, "권한 거부로 꺼짐");
assert.match(H.$$(".toast").map(H.text).join(" "), /마이크 권한이 꺼져/);
resetListener();
log("모의고사: 계속 듣기로 받아 적고, 이어 말하면 붙고, 소리 없이 세 번이면 끄고, 권한 거부면 안내");
await H.click(".btn", "그만두기"); await sleep(20);
if (H.$(".confirm .btn.danger")) await H.click(".confirm .btn.danger");
await sleep(20);

// 7. 마이크 점검 화면
await H.go("me"); await sleep(20);
assert.ok(H.$('a[href="#miccheck"]'), "나 -> 소리와 버전에 마이크 점검");
await H.click('a[href="#miccheck"]'); await H.go("miccheck"); await sleep(30);
const page = () => H.text(H.$(".mic-check"));
assert.match(page(), /음성 인식 기능\s*있음/); assert.match(page(), /녹음 기능\s*있음/); assert.match(page(), /audio\/mp4/);
assert.ok(H.$(".topbar .back, .back-btn, [aria-label='뒤로']") || /나/.test(H.text(H.$("header") || H.$("body"))), "뒤로 가기");
await H.click(".btn", "녹음 3초 해 보기");
await H.waitFor(() => /녹음됐어요/.test(page()), 6000, "녹음 점검");
await H.click(".btn", "방금 녹음 듣기");
assert.ok(media.plays.at(-1).startsWith("blob:"));
log("마이크 점검 녹음: 3초 녹음, 크기와 형식 표시, 바로 재생");

const srBtn = () => H.$(".mic-check .sr-test");
queue = [{ text: "hello my name is Kim" }];
await H.click(srBtn()); await H.waitFor(() => /정상이에요/.test(page()), 2000, "인식 정상");
assert.match(page(), /들린 말: hello my name is Kim/); assert.match(page(), /시작/); assert.match(page(), /확정 결과/); assert.match(page(), /끝/);
queue = [{ error: "not-allowed" }];
await H.click(srBtn()); await H.waitFor(() => /권한이 꺼져 있어요/.test(page()), 2000, "권한 판정");
assert.match(page(), /오류 not-allowed/);
queue = [{ hang: "hello" }];
await H.click(srBtn()); await sleep(30); await H.click(srBtn());
await H.waitFor(() => /끝 신호가 없어서/.test(page()), 3000, "끝 신호 없음 정리");
assert.match(page(), /정상이에요/);
queue = [{ stall: 1 }];
await H.click(srBtn()); await H.waitFor(() => /시작 신호가 없어서/.test(page()), 7000, "시작 신호 없음");
assert.match(page(), /시작 신호를 보내지 않았어요/);
log("마이크 점검 인식: 정상, 권한 거부, 끝 신호 없음, 시작 신호 없음을 각각 구분해 알려 줌 (신호를 시간 순서로 표시)");

L.blocked = true;
await H.go("me"); await H.go("miccheck"); await sleep(20);
assert.match(page(), /꺼짐/);
await H.click(".btn", "다시 켜기"); assert.equal(L.blocked, false); assert.match(page(), /앱 안 음성 인식\s*켜짐/);
await H.click(".btn", "결과 복사"); await sleep(10);
assert.match(clip.at(-1), /말문 마이크 점검/); assert.match(clip.at(-1), /음성 인식 기능: 있음/);
log("마이크 점검: 앱이 꺼 둔 음성 인식 다시 켜기, 결과 복사");

const real = errors.filter(e => !/Not implemented|navigation/.test(e));
assert.deepEqual(real, [], "콘솔 오류 없음");
console.log(`시나리오 8 통과 (${passed}개)`);
process.exit(0);
