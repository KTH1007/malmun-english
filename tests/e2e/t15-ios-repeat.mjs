// 시나리오 15: 아이폰에서 첫 문제만 알아듣고 다음부터 못 알아듣던 문제
// 아이폰 Safari 버그를 흉내 낸다: 음성 인식을 한 번 쓴 뒤 <audio>로 소리가 나면 그다음 인식은 시작만 하고 아무 신호가 없다.
// 1) 확인용: 예전처럼 <audio>로 트는 환경(Web Audio 없음)에서는 이 흉내가 실제로 두 번째부터 막히는지 본다 (자식 프로세스).
// 2) 본 시험: Web Audio가 있는 환경에서 듣기 -> 말하기 -> 정답 효과음 -> 천천히 듣기 -> 말하기 -> 내 녹음 듣기 -> 말하기를
//    여러 번 반복해도 매번 알아듣고, <audio>는 한 번도 안 쓰이는지 본다.
import { makeWorld, helpers, sleep, ROOT } from "./harness.mjs";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";

const OLD = process.env.T15_OLD === "1";
const mp3 = readdirSync(ROOT + "audio").find(f => f.endsWith(".mp3"));
const bytes = new Uint8Array(readFileSync(ROOT + "audio/" + mp3));
let queue = [];
const world = await makeWorld({ voice: () => queue.shift() || { text: "" }, media: { bytes }, iosBug: true, webAudio: !OLD });
const { w, recLog, media, bug, webPlays, mediaPlays } = world;
if (OLD) { delete w.AudioContext; }
const H = helpers(w);
const { App } = await import(ROOT + "js/app.js");
const P = await import(ROOT + "js/core/progress.js");
const { sharedPlayer } = await import(ROOT + "js/platform/web-audio.js");
const WP = sharedPlayer();
const app = new App(w.document.getElementById("app"));
app.store.update(s => { s.settings.onboarded = true; s.settings.track = "opic-im3"; });
await app.boot(); await sleep(80);
const tr = app.track, u0 = tr.order[0], U = tr.unitsById[u0];
app.store.update(s => { const r = P.unitRec(s, u0); Object.assign(r.steps, { words: 1, patterns: 1, shadow: 1, role: 1, quiz: 1 }); });

let passed = 0;
const log = (...a) => { passed++; console.log("  ✓", ...a); };
const scope = () => H.$(".step-body .speak-check") || H.$(".speak-check");
async function openStep(label) {
  await H.go("home"); await H.go("unit/" + u0); await sleep(30);
  if (H.$(".auto-review")) await H.click(".auto-review .btn.ghost", "나중에");
  await H.click(H.byText(".stepper .st", label)); await sleep(30);
}
// 말하기 한 번. 알아들었으면 결과 글, 못 알아들었으면 null
async function speak(text) {
  queue = [{ text }];
  const mic = scope().querySelector(".btn.mic");
  await H.click(mic);
  await H.waitFor(() => !mic.classList.contains("on") && H.text(scope().querySelector(".sc-result")), 9000, "듣는 중이 풀림");
  const r = H.text(scope().querySelector(".sc-result"));
  return /들린 말/.test(r) ? r : null;
}
async function listen(label) {
  const before = WP.count + mediaPlays.length;
  await H.click(scope().querySelector(`.icon-btn[aria-label="${label}"]`));
  await H.waitFor(() => WP.count + mediaPlays.length > before, 2000, label + " 소리");
  await sleep(30);
}

await openStep("핵심 문장");
const pat = U.patterns[0];

if (OLD) {
  // 확인용: 예전 방식이면 두 번째부터 막혀야 이 흉내가 맞다
  const first = await speak(pat.en);
  assert.ok(first, "첫 번째는 알아들음");
  const second = await speak(pat.en);
  assert.equal(second, null, "효과음이 <audio>로 난 뒤 두 번째는 못 알아들음");
  assert.ok(bug.deadStarts >= 1);
  console.log("OLD-REPRODUCED");
  process.exit(0);
}

const out = execFileSync(process.execPath, [new URL(import.meta.url).pathname], { env: { ...process.env, T15_OLD: "1" }, encoding: "utf8" });
assert.match(out, /OLD-REPRODUCED/);
log("확인: 예전처럼 <audio>로 틀면 이 흉내에서 두 번째부터 못 알아듣는다 (아이폰 증상 재현)");

let ok = 0;
for (let round = 0; round < 4; round++) {
  await listen("듣기");
  assert.ok(await speak(pat.en), `${round + 1}회차 첫 말하기`); ok++;
  await listen("천천히 듣기");
  assert.ok(await speak(pat.en), `${round + 1}회차 천천히 들은 뒤 말하기`); ok++;
}
assert.equal(bug.deadStarts, 0, "음성 인식이 한 번도 멈추지 않음");
assert.equal(bug.poisoned, false);
assert.deepEqual(mediaPlays, [], "<audio> 태그로 튼 소리가 없음");
assert.ok(WP.plays.some(p => p.startsWith("sfx/right")), "정답 효과음은 Web Audio로");
assert.ok(WP.plays.some(p => p.startsWith("audio/")), "문장 소리는 Web Audio로");
log(`듣기, 천천히 듣기, 효과음 사이사이 말하기 ${ok}번 연속 모두 알아들음, <audio> 사용 0번`);

// 녹음하고 내 녹음을 들은 뒤에도 알아듣는지
const recBtn = () => scope().querySelector('[aria-label="내 목소리 녹음"]');
await H.click(recBtn()); await sleep(60);
await H.click(recBtn());
await H.waitFor(() => H.$(".mine"), 3000, "내 녹음 다시 듣기 버튼");
await H.waitFor(() => WP.plays.some(p => p.startsWith("blob:")) && webPlays.some(p => p.startsWith("blob:")), 2000, "내 녹음을 Web Audio로 틂");
await H.click(".mine"); await sleep(30);
assert.equal(media.plays.length, 0, "내 녹음도 <audio>로 틀지 않음");
assert.ok(await speak(pat.en), "내 녹음을 들은 뒤에도 알아들음");
log("녹음 -> 내 녹음 듣기 -> 다시 말하기도 알아들음");

// 다음 단계(단어)로 넘어가서도
await openStep("단어");
for (const [word] of U.words.slice(0, 3)) { await listen("듣기"); assert.ok(await speak(word), "단어 " + word); }
assert.equal(bug.deadStarts, 0);
log("단어 단계 3문제 연속도 모두 알아들음");

const ev = recLog.length;
assert.ok(ev >= 12, "인식 " + ev + "번");
console.log(`시나리오 15 통과 (${passed}개 확인)`);
process.exit(0);
