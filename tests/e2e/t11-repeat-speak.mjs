// 시나리오 11: 말하기를 연달아 여러 번 해도 매번 알아듣는지, 소리 재생 중 버튼 표시, 오디오 세션 전환
// 아이폰에서 첫 번째는 되고 두 번째부터 못 알아듣는다는 제보를 재현하려고,
// 오디오 세션(navigator.audioSession)을 가짜로 두고 인식할 때마다 세션 종류를 기록한다.
import { makeWorld, helpers, sleep, ROOT } from "./harness.mjs";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const mp3 = readdirSync(ROOT + "audio").find(f => f.endsWith(".mp3"));
const bytes = new Uint8Array(readFileSync(ROOT + "audio/" + mp3));
let queue = [];
const typeAtStart = [];
const world = await makeWorld({ voice: () => { typeAtStart.push(session.type); return queue.shift() || { text: "" }; }, media: { bytes } });
const { w, recLog, media } = world;
const session = { type: "auto", history: [] };
Object.defineProperty(w.navigator, "audioSession", { configurable: true, value: {
  get type() { return session.type; },
  set type(v) { session.type = v; session.history.push(v); },
} });
const H = helpers(w);
Object.defineProperty(w.navigator, "clipboard", { configurable: true, value: { writeText: async t => { clip.push(t); } } });
const clip = [];
const { App } = await import(ROOT + "js/app.js");
const P = await import(ROOT + "js/core/progress.js");
const app = new App(w.document.getElementById("app"));
app.store.update(s => { s.settings.onboarded = true; s.settings.track = "opic-im3"; });
await app.boot(); await sleep(80);
const tr = app.track, u0 = tr.order[0], U = tr.unitsById[u0];
let passed = 0;
const ok = (...a) => { passed++; console.log("  ✓", ...a); };
const L = app.listener.fallback || app.listener;
app.store.update(s => { const r = P.unitRec(s, u0); Object.assign(r.steps, { words: 1, patterns: 1, shadow: 1, role: 1, quiz: 1 }); });

async function openPatterns() {
  await H.go("home"); await H.go("unit/" + u0); await sleep(30);
  if (H.$(".auto-review")) await H.click(".auto-review .btn.ghost", "나중에");
  await H.click(H.byText(".stepper .st", "핵심 문장")); await sleep(30);
}
const scope = () => H.$(".step-body .speak-check") || H.$(".speak-check");
async function speak(action, tapAfter = 0) {
  queue = [action];
  const mic = scope().querySelector(".btn.mic");
  await H.click(mic);
  if (tapAfter) { await sleep(tapAfter); if (mic.classList.contains("on")) await H.click(mic); }
  await H.waitFor(() => !mic.classList.contains("on") && !mic.disabled && H.text(scope().querySelector(".sc-result")), 7000, "결과");
  return H.text(scope().querySelector(".sc-result"));
}

// 1. 같은 문장을 다섯 번 연달아 말해도 매번 알아듣는다
await openPatterns();
const en = U.patterns[0].en;
const before = recLog.length;
for (let k = 0; k < 5; k++) {
  const r = await speak({ text: en });
  assert.ok(!/못 들었|안 들렸|타이핑/.test(r), `${k + 1}번째 결과: ${r}`);
  assert.equal(session.type, "playback", "인식이 끝나면 재생용 세션으로 돌아옴");
}
assert.equal(recLog.length - before, 5, "인식이 다섯 번 시작됨");
assert.ok(typeAtStart.slice(-5).every(t => t === "play-and-record"), "인식할 때마다 녹음용 세션: " + typeAtStart.slice(-5));
assert.ok(L.available(), "음성 인식이 꺼지지 않음");
ok("다섯 번 연달아 말해도 매번 알아듣고, 인식할 때만 녹음용 세션으로 바뀜");

// 2. 끝 신호를 안 보내고 매달린 인식 다음에도 새 인식이 된다 (앞 인식을 끊고 시작)
let r = await speak({ hang: en.split(" ")[0] }, 300);
await sleep(1700);
const hungRec = recLog[recLog.length - 1];
r = await speak({ text: en });
assert.ok(!/못 들었|안 들렸/.test(r), "매달린 다음 시도도 알아들음: " + r);
assert.ok(L.trace.some(e => e.ev === "앞 인식 정리"), "앞 인식을 끊은 기록");
assert.equal(session.type, "playback");
ok("끝 신호 없이 매달린 인식 다음에도 새 인식이 되고, 앞 인식을 끊은 기록이 남음", hungRec.n);

// 3. 녹음도 녹음용 세션으로 바꿨다가 돌려놓는다
const recBtn = scope().querySelector('[aria-label="내 목소리 녹음"]');
if (recBtn) {
  await H.click(recBtn); await sleep(30);
  assert.equal(session.type, "play-and-record", "녹음 중 녹음용 세션");
  await H.click(recBtn); await H.waitFor(() => media.recordings.length > 0, 3000, "녹음 끝");
  await sleep(30);
  assert.equal(session.type, "playback", "녹음 끝나면 재생용 세션");
  ok("녹음 중에만 녹음용 세션");
}

// 4. 듣기 버튼은 소리가 나는 동안 켜진 모양
const listen = scope().querySelector('.icon-btn[aria-label="듣기"]');
listen.click();
assert.ok(listen.classList.contains("playing"), "재생 중 표시");
await H.waitFor(() => !listen.classList.contains("playing"), 3000, "재생이 끝나면 표시가 꺼짐");
const slow = scope().querySelector('.icon-btn[aria-label="천천히 듣기"]');
slow.click();
assert.ok(slow.classList.contains("playing") && !listen.classList.contains("playing"), "누른 버튼만 켜짐");
await H.waitFor(() => !slow.classList.contains("playing"), 3000);
// 말하기 버튼을 누르면 재생 표시가 꺼진다
listen.click(); assert.ok(listen.classList.contains("playing"));
app.speaker.stop(); await sleep(20);
assert.ok(!listen.classList.contains("playing"), "재생을 멈추면 표시가 꺼짐");
assert.equal(H.$$(".playing").length, 0, "켜진 버튼이 남지 않음");
ok("듣기, 천천히 듣기 버튼이 재생 중에만 켜진 모양");

// 5. 소리 듣기 훈련처럼 자동으로 읽는 화면은 큰 재생 버튼이 켜짐
const marked = [];
const orig = app.markPlaying.bind(app);
app.markPlaying = el => { marked.push(el); orig(el); };
await H.go("listen"); await sleep(10);
await H.waitFor(() => marked.some(el => el && el.classList && el.classList.contains("big-play")), 2000, "자동 재생 때 큰 재생 버튼 표시");
await H.waitFor(() => !H.$(".big-play.playing"), 3000, "자동 재생 끝나면 꺼짐");
app.markPlaying = orig;
ok("자동 재생 때 큰 재생 버튼 표시");

// 6. 마이크 점검: 연달아 세 번 해도 기록이 쌓이고, 수업 중 기록도 보임
await H.go("miccheck"); await sleep(30);
const srBtn = () => H.$(".mic-check .sr-test");
for (let k = 0; k < 3; k++) {
  queue = [{ text: "Hello my name is Tae" }];
  await H.click(srBtn());
  await H.waitFor(() => /정상이에요/.test(H.text(H.$(".mic-verdict"))) && !srBtn().classList.contains("on"), 4000, `${k + 1}번째 점검`);
}
const logText = H.text(H.$(".mic-check .mic-log"));
assert.match(logText, /1번째/); assert.match(logText, /3번째/);
assert.match(logText, /오디오 세션 playback/);
assert.equal(session.type, "playback");
const appLog = H.text(H.$(".app-trace"));
assert.match(appLog, /시작 요청/); assert.match(appLog, /앞 인식 정리/);
await H.click(H.byText(".mic-check .btn", "결과 복사")); await sleep(20);
assert.match(clip[clip.length - 1], /3번째 정상/); assert.match(clip[clip.length - 1], /앱 말하기 기록/);
ok("마이크 점검에서 시도마다 번호가 붙어 기록이 쌓이고, 수업 중 기록과 함께 복사됨");

console.log(`t11 통과 ${passed}`);
process.exit(0);
