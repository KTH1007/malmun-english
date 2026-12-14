// 시나리오 9: 맞힘과 틀림 효과, 효과음, 연속 정답, 축하 소리, 진동, 효과음 끄기
import { makeWorld, helpers, sleep, ROOT } from "./harness.mjs";
import assert from "node:assert/strict";
import { existsSync, statSync, readFileSync } from "node:fs";
const world = await makeWorld({ say: () => "hello" });
const { w } = world;
const H = helpers(w);
const buzz = [];
w.navigator.vibrate = p => { buzz.push(p); return true; };
const { App } = await import(ROOT + "js/app.js");
const app = new App(w.document.getElementById("app"));
app.store.update(s => { s.settings.onboarded = true; s.settings.track = "opic-im3"; });
await app.boot(); await sleep(50);
const log = (...a) => console.log("  ✓", ...a);
const tr = app.track;

// 0. 소리 파일과 오프라인 저장
for (const n of ["right", "wrong", "combo", "complete", "tap"]) {
  const f = ROOT + "sfx/" + n + ".mp3";
  assert.ok(existsSync(f) && statSync(f).size > 1000, n + " 파일");
}
const sw = readFileSync(ROOT + "sw.js", "utf8");
assert.ok(sw.includes("sfx/right.mp3") && sw.includes("sfx/complete.mp3"), "오프라인 저장 목록에 효과음");
log("효과음 5개 파일이 있고 오프라인 저장 목록에 들어 있음");

// 1. 단계 시험에서 맞히기 3번 -> 정답 소리 2번, 3번째는 연속 정답 소리와 3연속 표시
await H.go("checkpoint/" + tr.stages[0].id); await sleep(20);
await H.click(".btn", "시험 시작"); await sleep(20);
const answer = async (right) => {
  const q = H.$(".quiz").__q;
  if (q.kind === "build") {
    const want = q.answer.replace(/[.,!?]/g, "").toLowerCase().split(/\s+/);
    const seq = right ? want : [...want].reverse();
    for (const wd of seq) {
      const chip = H.$$(".bank .chip").find(c => !c.disabled && c.textContent.replace(/[.,!?]/g, "").toLowerCase() === wd);
      if (chip) await H.click(chip);
    }
    await H.click(".quiz-body .btn.primary");
  } else {
    const cs = H.$$(".choice"); const r = cs.find(c => c.dataset.v === q.answer);
    await H.click(right ? r : cs.find(c => c !== r));
  }
  await sleep(5);
};
const next = async () => { await H.click(".feedback .btn"); await sleep(5); };
app.sfx.played.length = 0; buzz.length = 0;
await answer(true);
let fb = H.$(".feedback");
assert.ok(fb.classList.contains("sheet") && fb.classList.contains("show") && fb.classList.contains("good"), "초록 시트");
assert.ok(H.$(".quiz-body").classList.contains("bump"), "맞히면 통통 튀는 효과");
assert.ok(!H.$(".feedback .combo"), "1번째엔 연속 표시 없음");
await next(); await answer(true);
assert.match(H.text(H.$(".feedback .combo")), /2연속/);
await next(); await answer(true);
assert.match(H.text(H.$(".feedback .combo")), /3연속/);
assert.ok(H.$(".feedback .combo").classList.contains("big"), "3연속은 크게");
assert.deepEqual(app.sfx.played, ["right", "right", "combo"]);
assert.equal(buzz.length, 3, "맞힐 때마다 짧은 진동");
log("맞히면 초록 시트, 정답 소리, 2연속 표시, 3연속엔 연속 정답 소리와 큰 표시");

// 2. 틀리기 -> 빨간 시트, 흔들림, 정답 문장, 틀림 소리, 연속 끊김
await next(); await answer(false);
fb = H.$(".feedback");
assert.ok(fb.classList.contains("bad"), "빨간 시트");
assert.ok(H.$(".quiz-body").classList.contains("shake"), "흔들리는 효과");
assert.match(H.text(fb), /정답/);
assert.equal(app.sfx.played.at(-1), "wrong");
assert.ok(!H.$(".feedback .combo"), "틀리면 연속 표시 없음");
assert.deepEqual(buzz.at(-1), [30, 40, 30], "틀리면 두 번 진동");
log("틀리면 빨간 시트에 정답, 흔들림, 틀림 소리, 연속 끊김");

// 3. 효과음 끄기 -> 소리는 안 나고 진동만, 진동 끄기 -> 둘 다 없음
await H.go("me"); await sleep(20);
const sw1 = H.$$(".switch").find(b => H.text(b.closest(".row") || b.parentElement).includes("효과음"));
assert.ok(sw1, "나 화면에 효과음 스위치");
await H.click(sw1); await sleep(5);
assert.equal(app.store.state.settings.sfx, false);
const before = app.sfx.played.length, bz = buzz.length;
app.sfx.play("right");
assert.equal(app.sfx.played.length, before, "효과음 끄면 소리 없음");
assert.equal(buzz.length, bz + 1, "진동은 그대로");
const sw2 = H.$$(".switch").find(b => H.text(b.closest(".row") || b.parentElement).includes("진동"));
assert.ok(sw2, "진동 스위치");
await H.click(sw2); await sleep(5);
app.sfx.play("wrong");
assert.equal(buzz.length, bz + 1, "진동 끄면 진동 없음");
await H.click(sw1); await sleep(5);
assert.equal(app.store.state.settings.sfx, true);
assert.equal(app.sfx.played.at(-1), "right", "다시 켜면 확인 소리");
await H.click(sw2); await sleep(5);
log("효과음 스위치와 진동 스위치가 따로 동작하고 설정에 남음");

// 4. 말하기 채점 소리는 시나리오 8에서 확인

// 5. 축하 화면에 완료 소리
app.sfx.played.length = 0;
const { celebrate } = await import(ROOT + "js/ui/dom.js");
celebrate({ title: "테스트", sub: "", confetti: false }); await sleep(10);
assert.ok(app.sfx.played.includes("complete"), "축하 소리");
await H.closeCelebrations();
log("과 완료나 레벨업 축하 화면에 완료 소리");

// 6. 움직임 줄이기 설정을 존중하는 CSS
const css = readFileSync(ROOT + "css/app.css", "utf8");
assert.match(css, /prefers-reduced-motion[\s\S]*\.shake|prefers-reduced-motion[\s\S]*sheetup|prefers-reduced-motion[\s\S]*animation: none/);
log("움직임 줄이기 설정이면 애니메이션 끔");

assert.equal(world.errors.filter(e => !/Not implemented/.test(e)).length, 0, "콘솔 오류: " + world.errors.join("\n"));
console.log("시나리오 9 통과");
process.exit(0);
