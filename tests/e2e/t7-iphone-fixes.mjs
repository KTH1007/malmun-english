// 시나리오 7: 아이폰에서 나온 문제와 자동 복습
// 말하기 탭 뒤 결과 칸, 한국어 -> 영어 문장 보임, 과 시작 복습과 과 끝 복습, 음성 파일 재생
import { makeWorld, helpers, sleep, ROOT } from "./harness.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
let mode = "hello";
const world = await makeWorld({ say: () => (mode === "silent" ? null : mode) });
const { w } = world;
const H = helpers(w);
// 음성 파일 재생 확인용 가짜 <audio>
const played = [];
globalThis.Audio = w.Audio = class { setAttribute() {} pause() {} play() { played.push(this.src); setTimeout(() => this.onended && this.onended(), 1); return Promise.resolve(); } };
const { App } = await import(ROOT + "js/app.js");
const { audioFile } = await import(ROOT + "js/platform/audio-key.js");
const app = new App(w.document.getElementById("app"));
app.store.update(s => { s.settings.onboarded = true; s.settings.track = "opic-im3"; });
await app.boot(); await sleep(80);
const log = (...a) => console.log("  ✓", ...a);
const tr = app.track, u0 = tr.order[0], u1 = tr.order[1];

// 1. 수업 문장은 미리 만든 음성 파일로 재생
await app.speaker.ready;
const first = tr.unitsById[u0].patterns[0].en;
await app.say(first);
assert.ok(played.at(-1).endsWith(audioFile(first) + ".mp3"), "음성 파일로 재생: " + played.at(-1));
log("수업 문장은 미리 만든 음성 파일(<audio>)로 재생, 무음 모드 영향 없음");

// 2. 말하기: 아무 소리도 글자로 안 바뀌면 결과 칸에 이유와 다시 말하기, 타이핑 버튼
await H.go("unit/" + u0); await sleep(30);
if (H.$(".auto-review")) await H.click(".auto-review .btn.ghost", "나중에");
mode = "silent";
await H.click(".mic"); await sleep(40);
const res = H.text(H.$(".sc-result"));
assert.match(res, /못 알아들었어요/, "결과 칸: " + res);
assert.ok(H.byText(".sc-result button", "다시 말하기") && H.byText(".sc-result button", "타이핑으로"));
assert.equal(H.$$(".toast").length === 0 || !/소리가 안 들렸어요/.test(H.$$(".toast").map(H.text).join("")), true);
mode = "hello";
await H.click(H.byText(".sc-result button", "다시 말하기")); await sleep(40);
assert.match(H.text(H.$(".sc-result")), /점/, "다시 말하면 점수");
assert.match(H.text(H.$(".sc-result")), /들린 말: hello/);
log("말하기 탭 뒤: 못 알아들으면 결과 칸에 이유와 버튼, 다시 말하면 점수와 들린 말");

// 3. 한국어 -> 영어: 찾은 문장의 영어 줄이 보인다 (숨기는 스타일 없음)
await H.go("k2e");
H.$("textarea").value = "주말에 뭐 했어요";
await H.click(".btn", "영어로 바꾸기"); await sleep(30);
const cards = H.$$(".speak-check");
assert.ok(cards.length >= 1 && cards.every(c => !c.classList.contains("no-line") && /[A-Za-z]/.test(H.text(c.querySelector(".sc-line")))), "영어 문장 줄");
const css = readFileSync(ROOT + "css/app.css", "utf8");
assert.ok(!/\.compact \.row\.between\.top\s*\{\s*display:\s*none/.test(css), "작은 카드에서 문장 줄을 숨기지 않음");
log(`한국어 -> 영어: 영어 문장 ${cards.length}개가 보이고 바로 따라 말하기`);

// 4. 과 시작: 오늘 볼 복습이 있으면 먼저 (최대 5개), 나중에로 넘길 수 있음
const S = await import(ROOT + "js/core/srs.js");
const t = app.today();
app.store.update(s => {
  s.srs = {};
  for (const [en, ko] of tr.unitsById[u0].words.slice(0, 7)) S.addMiss(s, { type: "word", en, ko, src: "old" }, t);
});
await H.go("home"); await H.go("unit/" + u0); await sleep(30);
assert.ok(H.$(".auto-review"), "복습 먼저 카드");
assert.match(H.text(H.$(".auto-review")), /5개/);
let n = 0;
while (app.view.querySelector(".auto-review .quiz") && app.view.querySelector(".auto-review .quiz").__q && n < 6) {
  const q = app.view.querySelector(".auto-review .quiz").__q;
  const btn = [...app.view.querySelectorAll(".auto-review .choice")].find(b => b.dataset.v === q.answer);
  if (!btn) break;
  await H.click(btn); await H.click(".auto-review .feedback .btn"); n++;
}
assert.equal(n, 5);
assert.match(H.text(H.$(".auto-review")), /복습 5\/5/);
const moved = Object.values(app.store.state.srs).filter(x => x.due > t).length;
assert.equal(moved, 5, "맞힌 5개는 다음 날로");
await H.click(".auto-review .btn.primary", "계속하기"); await sleep(20);
assert.ok(!H.$(".auto-review") && H.$(".stepper"), "수업으로 넘어감");
log("과 시작: 오늘 볼 복습 7개 중 5개 먼저, 맞힌 건 내일로, 계속하기로 수업 시작");

// 5. 과 끝: 이 과에서 틀린 것을 끝내기 전에 한 번 더
app.store.update(s => {
  s.srs = {};
  const r = s.units[u1] = s.units[u1] || { steps: {} };
  for (const k of ["words", "patterns", "shadow", "role", "answer"]) r.steps[k] = 1;
  s.units[u0] = { ...(s.units[u0] || {}), steps: { words: 1, patterns: 1, shadow: 1, role: 1, quiz: 1, answer: 1 }, done: true };
});
await H.go("home"); await H.go("unit/" + u1); await sleep(30);
if (H.$(".auto-review")) await H.click(".auto-review .btn.ghost", "나중에");
if (!H.$(".quiz")) { await H.click(H.$$(".stepper .st").find(b => /퀴즈/.test(b.textContent))); await sleep(20); }
let wrongOnce = false;
for (let k = 0; k < 8; k++) {
  const q = app.view.querySelector(".quiz").__q;
  if (!wrongOnce && q.kind !== "build") { await H.click(app.view.querySelector(".quiz .idk")); wrongOnce = true; }
  else if (q.kind === "build") {
    const used = new Set();
    for (const wd of q.answer.split(" ")) { const all = [...app.view.querySelectorAll(".chips.bank .chip")]; const b = all.find((x, i) => !used.has(i) && !x.disabled && x.textContent === wd); used.add(all.indexOf(b)); await H.click(b); }
    await H.click(".quiz-body .btn.primary");
  } else await H.click([...app.view.querySelectorAll(".choice")].find(b => b.dataset.v === q.answer));
  await H.click(".feedback .btn");
}
await sleep(10); await H.closeCelebrations();
const resBtn = H.$(".result .btn.primary"); if (resBtn) { await H.click(resBtn); await sleep(20); }
await H.closeCelebrations();
assert.ok(H.$(".auto-review"), "과 끝 복습 카드: " + H.text(H.$("#view")).slice(0, 200));
assert.match(H.text(H.$(".auto-review")), /방금 틀린 것 다시/);
log("과 끝: 퀴즈에서 틀린 것을 끝내기 전에 한 번 더");

console.log("시나리오 7 통과");
process.exit(0);
