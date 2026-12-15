// 시나리오 2: 배치 시험, 목표 중간 변경(올리기, 내리기), 건너뛰기 시험, 복습 시험, 연속 기록과 보호권
import { makeWorld, helpers, sleep, ROOT } from "./harness.mjs";
import { solveQuiz, solveDrill } from "./quizbot.mjs";
import assert from "node:assert/strict";
const world = await makeWorld({ say: () => "" });
const { w, errors } = world;
const H = helpers(w);
const { App } = await import(ROOT + "js/app.js");
const P = await import(ROOT + "js/core/progress.js");
const G = await import(ROOT + "js/core/game.js");
const S = await import(ROOT + "js/core/srs.js");
const app = new App(w.document.getElementById("app"));
await app.boot(); await sleep(50);
const log = (...a) => console.log("  ✓", ...a);

// 배치 시험: IH 목표, 앞 3단계만 맞히고 나머지는 틀리기
await H.click(".btn", "시작하기");
await H.click(H.$$(".target")[3]); await sleep(60);
assert.equal(app.track.id, "opic-ih");
assert.match(H.text(H.$("#view")), /9단계 54과/);
await H.click(".bigchoice", "배치 시험"); await sleep(60);
assert.match(w.location.hash, /placement\/opic-ih/);
for (let k = 0; k < 80 && !H.$(".result"); k++) {
  const q = H.$(".quiz") && H.$(".quiz").__q;
  if (!q) { await sleep(10); continue; }
  if (H.$(".feedback.show")) { await H.click(".feedback .btn"); continue; }
  const right = q.stageIdx < 3;
  if (q.kind === "build") {
    const want = q.answer.toLowerCase().replace(/[.,!?]/g, "").split(/\s+/);
    const seq = right ? want : [...want].reverse();
    for (const wd of seq) {
      const c = H.$$(".bank .chip").find(x => !x.disabled && x.textContent.toLowerCase().replace(/[.,!?]/g, "") === wd);
      if (c) await H.click(c);
    }
    await H.click(".quiz-body .btn.primary");
  } else {
    const ch = H.$$(".choice");
    await H.click(right ? ch.find(c => c.dataset.v === q.answer) : ch.find(c => c.dataset.v !== q.answer));
  }
}
const res = H.text(H.$(".result"));
assert.match(res, /3단계까지 건너뛰었어요/, res);
assert.match(res, /18문제 중 6개/, res);
const s3 = app.track.stages.slice(0, 3).flatMap(st => st.unitIds);
assert.ok(s3.every(id => P.isDone(app.store.state, id)), "앞 3단계 18과 건너뜀 처리");
assert.equal(Object.keys(app.store.state.srs || {}).length, 0, "배치 시험 오답은 복습 큐에 안 넣음");
await H.click(".btn", "19과 시작하기"); await sleep(40);
assert.match(w.location.hash, /unit\//);
log("배치 시험(IH): 단계마다 2문제 18문제, 앞 3단계 맞힘 -> 18과 건너뛰고 19과부터");

// 목표 내리기: IH -> IM1 (IM1은 3단계 18과, 이미 다 끝남)
await H.go("start"); await sleep(40);
assert.match(H.text(H.$("#view")), /목표 바꾸기/);
assert.ok(H.$$(".target")[3].classList.contains("on"), "지금 목표 표시");
await H.click(H.$$(".target")[0]); await sleep(60);
assert.equal(app.track.id, "opic-im1");
assert.match(H.text(H.$("#view")), /이미 18과를 끝냈어요/);
await H.click(".bigchoice", "이어 하기"); await sleep(40);
assert.match(H.text(H.$(".course-next")), /모두 마쳤어요/);
log("목표 내리기 IH -> IM1: 18과 완료 그대로, 코스 완료 화면");

// 목표 올리기: IM1 -> AL, 진도 그대로, 19과부터
await H.go("start"); await H.click(H.$$(".target")[4]); await sleep(60);
assert.equal(app.track.id, "opic-al");
assert.match(H.text(H.$("#view")), /12단계 72과/);
await H.click(".bigchoice", "이어 하기"); await sleep(40);
assert.equal(H.$$(".node").length, 72);
assert.equal(H.$$(".node.done").length, 18);
assert.ok(H.$$(".node")[18].classList.contains("current"));
assert.match(H.text(H.$(".track-head")), /오픽 AL 수준/);
log("목표 올리기 IM1 -> AL: 72과 지도, 18과 완료 유지, 19과가 현재");

// 건너뛰기 시험: 4단계 체크포인트
const st4 = app.track.stages[3];
assert.ok(H.$(`a.skip-link[href="#checkpoint/${st4.id}"]`), "4단계 건너뛰기 링크");
await H.go("checkpoint/" + st4.id);
await H.click(".btn", "시험 시작");
await solveQuiz(H, { wrongFirst: 3 });
assert.match(H.text(H.$("#view")), /9\/12/);
assert.ok(!P.isDone(app.store.state, st4.unitIds[0]), "9/12는 불합격");
await H.closeCelebrations();
await H.go("home"); await H.go("checkpoint/" + st4.id);
await H.click(".btn", "시험 시작");
await solveQuiz(H, { wrongFirst: 1 });
await sleep(30);
assert.match(H.text(H.$("#view")), /합격/);
await H.closeCelebrations();
assert.ok(st4.unitIds.every(id => P.isDone(app.store.state, id)), "4단계 6과 완료 처리");
log("건너뛰기 시험: 9/12 불합격, 11/12 합격 -> 4단계 6과 완료, 오답은 복습으로");

// 복습 시험: 틀린 것만, 맞히면 다음 날짜로
const srsBefore = Object.keys(app.store.state.srs).length;
assert.ok(srsBefore >= 3, "복습 큐 " + srsBefore);
await H.go("practice");
assert.ok(H.$(".pcard .dot-badge"), "연습 탭 복습 배지");
await H.go("review");
assert.match(H.text(H.$("#view")), /다시 듣고 말해요/);
assert.ok(H.$(".drill .sc-line.hidden-text"), "복습도 글자 없이 소리 먼저");
const r = await solveDrill(H, {});
await sleep(20);
assert.match(H.text(H.$("#view")), /통과/);
assert.equal(S.counts(app.store.state, app.today()).due, 0, "다 맞히면 오늘 복습 0");
await H.go("practice"); await H.go("review");
assert.match(H.text(H.$("#view")), /오늘 복습할 게 없어요/);
log(`복습: 틀린 ${r.n}개만 듣고 말하기로 출제, 다 말하면 오늘 복습 끝`);

// 보상: 연속 기록과 보호권
const today = app.today();
const day = n => { const d = new Date(today + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const st = structuredClone(app.store.state);
st.days = {};
for (const n of [-4, -3, -2]) st.days[day(n)] = 60;
st.freezes = 1;
app.store.state = st;
const used = G.applyFreeze(app.store.state, today);
assert.ok(used, "어제 빠졌으면 보호권 자동 사용");
assert.equal(app.store.state.freezes, 0);
assert.ok(G.streak(app.store.state, today) >= 3, "연속 기록 유지: " + G.streak(app.store.state, today));
log("보호권: 어제 하루 빠져도 자동 사용, 연속 기록 유지");
assert.ok(app.store.state.badges && Object.keys(app.store.state.badges).length >= 1, "배지 획득");
log("배지: " + Object.keys(app.store.state.badges).join(", "));
assert.deepEqual(errors, [], "콘솔 오류 없음");
console.log("시나리오 2 통과");
process.exit(0);
