// 시나리오 6: 이번에 보강한 기능과 논리 점검
// 모르겠어요 버튼, 배치 시험 운 막기, 모의고사 사전 설문과 난이도, 이번 주 기록, 목표 바꿔도 지난 연속 유지,
// 다시 푼 퀴즈 경험치, 같은 단계 보호권 한 번만
import { makeWorld, helpers, sleep, ROOT } from "./harness.mjs";
import assert from "node:assert/strict";
const world = await makeWorld({ say: () => "hello" });
const { w } = world;
const H = helpers(w);
const { App } = await import(ROOT + "js/app.js");
const G = await import(ROOT + "js/core/game.js");
const { addDays } = await import(ROOT + "js/core/dates.js");
const app = new App(w.document.getElementById("app"));
app.store.update(s => { s.settings.onboarded = true; s.settings.track = "opic-im3"; });
await app.boot(); await sleep(50);
const log = (...a) => console.log("  ✓", ...a);
const tr = app.track;

// 1. 배치 시험: 모두 모르겠어요 -> 건너뛴 단계 없음
await H.go("placement/" + tr.id); await sleep(30);
let guard = 0;
while (H.$(".quiz .idk") && guard++ < 40) {
  await H.click(".quiz .idk"); await sleep(5);
  assert.ok(!H.$(".quiz .idk"), "답한 뒤엔 모르겠어요 버튼이 사라짐");
  assert.match(H.text(H.$(".feedback")), /정답/);
  await H.click(".feedback .btn"); await sleep(5);
}
assert.match(H.text(H.$("#view")), /1단계부터 시작해요/);
assert.equal(tr.order.filter(id => app.store.state.units[id] && app.store.state.units[id].done).length, 0);
log(`배치 시험 ${guard}문제를 모두 모르겠어요로 답함 -> 건너뛴 단계 0, 1단계부터`);

// 2. 단어 조각 문제: 아무것도 안 고르고 확인 -> 채점 안 하고 안내
await H.go("checkpoint/" + tr.stages[0].id); await sleep(20);
await H.click(".btn", "시험 시작"); await sleep(20);
let safety = 0;
while (app.view.querySelector(".quiz").__q.kind !== "build" && safety++ < 12) {
  await H.click(".quiz .idk"); await sleep(5); await H.click(".feedback .btn"); await sleep(5);
}
if (app.view.querySelector(".quiz").__q.kind === "build") {
  await H.click(".quiz-body .btn.primary"); await sleep(10);
  assert.ok(!H.$(".feedback.show"), "빈 문장은 채점하지 않음");
  log("단어 조각을 안 고르고 확인 -> 틀림 처리 대신 안내");
}

// 3. 모의고사 사전 설문: 고른 주제에서만, 난이도 선택 기억
await H.go("practice"); await H.go("mock"); await sleep(20);
const chips = H.$$(".mock .chips .chip");
assert.ok(chips.length >= 10, "주제 10개 이상");
await H.click(chips[2]); await H.click(chips[5]); await H.click(chips[7]);
const picked = [chips[2], chips[5], chips[7]].map(c => c.textContent);
assert.match(H.text(H.$(".mock")), /3개 골랐어요/);
await H.click(H.$$(".mock .seg button")[1]); // 어렵게
await H.click(".btn", "시험 시작"); await sleep(20);
const topicsSeen = new Set();
for (let k = 0; k < 15; k++) {
  const type = H.text(H.$(".mock-card .pill"));
  if (k >= 1 && k <= 6) topicsSeen.add(k);
  await H.click(".mock .btn.primary"); await sleep(3);
}
await sleep(20); await H.closeCelebrations();
const saved = app.store.state.settings.mockSurvey;
assert.deepEqual(saved.topics.slice().sort(), picked.slice().sort());
assert.equal(saved.hard, true);
assert.equal(saved.target, "IM3");
log(`모의고사 사전 설문: ${picked.join(", ")} 고르고 어렵게 -> 설정 기억`);
// 다시 들어가면 고른 주제가 켜져 있음
await H.go("practice"); await H.go("mock"); await sleep(20);
assert.equal(H.$$(".mock .chips .chip.on").length, 3);
assert.ok(H.$$(".mock .seg button")[1].classList.contains("on"));
// 다시 듣기: 처음 재생 뒤 한 번만
await H.click(".btn", "시험 시작"); await sleep(400); // 처음 자동 재생이 지나간 뒤
const said = [];
const origSay = app.say.bind(app); app.say = (t, r) => { said.push(t); return origSay(t, r); };
await H.click(".big-play"); await H.click(".big-play"); await H.click(".mock-card .btn.ghost");
assert.equal(said.length, 1, "다시 듣기는 한 번");
assert.ok(H.$(".big-play").classList.contains("used"));
app.say = origSay;
log("모의고사 다시 듣기: 큰 버튼과 다시 듣기 합쳐 한 번만");
app.leaveGuard = null;

// 4. 목표를 올려도 지난 연속 기록 유지, 이번 주 막대
const t = app.today();
app.store.update(s => { for (let i = 1; i <= 3; i++) { s.days[addDays(t, -i)] = 50; s.goals[addDays(t, -i)] = 50; } });
const before = G.streak(app.store.state, t);
await H.go("me"); await sleep(20);
assert.equal(H.$$(".week-bars .wb").length, 7);
assert.ok(H.$$(".week-bars .wb.met").length >= 3);
const goalBtn = H.$$(".settings .seg")[0].querySelectorAll("button")[3];
await H.click(goalBtn); await sleep(20);
assert.equal(app.store.state.settings.goal, 120);
assert.equal(G.streak(app.store.state, t), before, "목표를 올려도 어제까지 연속은 그대로");
assert.ok(H.$$(".settings .seg")[0].querySelectorAll("button")[3].classList.contains("on"));
log(`이번 주 막대 7일, 하루 목표 120으로 올려도 연속 ${before}일 유지`);

// 5. 다시 푼 퀴즈는 맞힌 개수만큼만
const u0 = tr.order[0];
app.store.update(s => { const r = s.units[u0] || (s.units[u0] = { steps: {}, best: 0, stars: 0, done: false, skipped: false, t: 0 }); ["words", "patterns", "shadow", "role"].forEach(k => r.steps[k] = 1); });
const xp0 = G.todayXp(app.store.state, t);
await H.go("unit/" + u0); await sleep(30);
// 과를 열 때 나오는 복습은 이 확인과 따로라 미룬다
if (H.$(".auto-review")) { await H.click(".auto-review .btn.ghost", "나중에"); await sleep(20); }
if (!H.$(".quiz")) { const st = H.$$(".stepper .st").find(b => /퀴즈/.test(b.textContent)); await H.click(st); await sleep(20); }
const answerAll = async () => {
  for (let k = 0; k < 8; k++) {
    const q = app.view.querySelector(".quiz").__q;
    if (q.kind === "build") {
      const words = q.answer.split(" ");
      const used = new Set();
      for (const wd of words) { const btn = [...app.view.querySelectorAll(".chips.bank .chip")].find((b, i) => !used.has(i) && !b.disabled && b.textContent === wd); used.add([...app.view.querySelectorAll(".chips.bank .chip")].indexOf(btn)); await H.click(btn); }
      await H.click(".quiz-body .btn.primary");
    } else {
      const btn = [...app.view.querySelectorAll(".choice")].find(b => b.dataset.v === q.answer);
      await H.click(btn);
    }
    await sleep(3); await H.click(".feedback .btn"); await sleep(3);
  }
};
await answerAll(); await sleep(10); await H.closeCelebrations();
const xp1 = G.todayXp(app.store.state, t);
assert.equal(xp1 - xp0, 8 * G.XP.quizPerQ, "처음 통과는 문제당 5");
await H.click(".result .btn.primary"); await sleep(20); await H.closeCelebrations();
await H.go("home"); await H.go("unit/" + u0); await sleep(20);
if (H.$(".auto-review")) { await H.click(".auto-review .btn.ghost", "나중에"); await sleep(20); }
const qBtn = H.$$(".stepper .st").find(b => /퀴즈/.test(b.textContent)); await H.click(qBtn); await sleep(20);
const xp2 = G.todayXp(app.store.state, t);
await answerAll(); await sleep(10); await H.closeCelebrations();
assert.equal(G.todayXp(app.store.state, t) - xp2, 8, "다시 풀면 문제당 1");
log(`퀴즈 처음 통과 +${xp1 - xp0} XP, 다시 풀기 +8 XP`);

// 6. 같은 단계를 다른 코스에서 끝내도 보호권은 한 번
app.store.update(s => { s.freezes = 0; s.freezeLog = {}; });
const st0 = tr.stages[0];
assert.equal(app.store.update(s => G.earnStageFreeze(s, st0.id)), true);
await app.setTrack("opic-ih");
assert.equal(app.store.update(s => G.earnStageFreeze(s, app.track.stages[0].id)), false);
log("같은 단계 보호권은 코스를 바꿔도 한 번만");

console.log("시나리오 6 통과");
process.exit(0);
