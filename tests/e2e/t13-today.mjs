// 시나리오 13: 오늘의 학습 (홈 맨 위 카드 -> 내 말로 만들기 3 -> 따라 말하기 3 -> 대화하기 1 -> 끝)
// 가짜 음성 인식으로 말한 것처럼 흘려 보낸다. 실제 아이폰 마이크는 아니다.
import { makeWorld, helpers, sleep, ROOT } from "./harness.mjs";
import assert from "node:assert/strict";
import { solveDrill } from "./quizbot.mjs";

let target = "";
const { w, spoken, mediaPlays } = await makeWorld({ say: () => target });
const H = helpers(w);
const { App } = await import(ROOT + "js/app.js");
const app = new App(w.document.getElementById("app"));
app.store.update(s => { s.settings.onboarded = true; s.settings.track = "opic-im3"; });
await app.boot(); await sleep(80);
const log = (...a) => console.log("  ✓", ...a);
const st = () => app.store.state;
const plays = () => spoken.length + mediaPlays.length;
const awards = []; const award0 = app.award.bind(app); app.award = (n, why) => { awards.push([n, why]); return award0(n, why); };

// 홈: 맨 위가 오늘의 학습, 그 아래 새로 배우기
await H.go("home"); await sleep(30);
const home = H.$(".home") || H.$("#view");
const first = home.querySelector(".card, section");
assert.ok(first.classList.contains("today-card"), "홈 맨 위는 오늘의 학습");
assert.equal(H.$$(".today-card .hero-steps li").length, 3, "세 단계 표시");
assert.match(H.text(H.$(".today-card")), /5~10분/);
assert.ok(H.$('.today-card a[href="#today"]'), "시작 버튼");
assert.ok(H.$(".course-next") && /1과/.test(H.text(H.$(".course-next"))), "새로 배우기 카드: 1과");
log("홈: 오늘의 학습 카드가 맨 위, 새로 배우기 카드가 그 아래");

await H.go("today"); await sleep(30);
assert.equal(H.$$(".today-steps li").length, 3);
assert.equal(H.$$(".today-plan li").length, 3);
await H.click(".today-start"); await sleep(30);

// 1. 내 말로 만들기: 한국어 뜻이 보이고, 영어는 가려져 있고, 소리가 먼저 나오지 않는다
assert.ok(H.$(".today-steps li.on") && /내 말로/.test(H.text(H.$(".today-steps li.on"))));
const p0 = plays();
const ko = H.$(".drill .sc-ko");
assert.ok(ko && !ko.hidden && H.text(ko).length > 0, "한국어 뜻이 보임");
assert.ok(H.$(".drill .sc-line.hidden-text"), "영어 문장은 가려짐");
await sleep(30);
assert.equal(plays(), p0, "내 말로 만들기는 소리를 먼저 틀지 않음");
const r1 = await solveDrill(H, { say: t => { target = t; }, wrongFirst: 1 });
assert.equal(r1.n, 3, "3문장");
assert.match(H.text(H.$(".today-body")), /2\/3 말했어요/);
const missKeys = Object.keys(st().srs).length;
assert.ok(missKeys >= 1, "못 한 문장은 복습에");
await H.click(".today-next"); await sleep(30);
log("내 말로 만들기 3문장: 한국어 뜻만 보고 말하기, 소리 먼저 안 나옴, 1개 틀림 -> 복습행");

// 2. 따라 말하기: 영어 소리가 먼저 나온다
assert.match(H.text(H.$(".today-steps li.on")), /따라 말하기/);
assert.ok(H.$(".today-steps li.done"), "앞 단계 완료 표시");
await sleep(40);
assert.ok(plays() > p0, "따라 말하기는 소리가 먼저 나옴");
const ko2 = H.$(".drill .sc-ko");
assert.ok(!ko2 || ko2.hidden, "한국어 뜻은 버튼을 눌러야 보임");
const r2 = await solveDrill(H, { say: t => { target = t; } });
assert.equal(r2.n, 3);
assert.match(H.text(H.$(".today-body")), /3\/3 따라 했어요/);
await H.click(".today-next"); await sleep(30);
log("따라 말하기 3문장: 소리 먼저, 뜻은 버튼으로, 3개 통과");

// 3. 대화하기: 오늘 정해진 롤플레이를 끝까지
assert.match(H.text(H.$(".today-steps li.on")), /대화하기/);
const T = await import(ROOT + "js/core/today.js");
const rp = T.buildToday(app.track, st(), app.extras.roleplays, app.today()).rp;
assert.ok(H.$(".rp-run"), "롤플레이 화면");
for (let k = 0; k < 40 && !H.byText(".today-next", "마치기"); k++) {
  const turn = H.$(".today .role-turn");
  if (!turn) { await sleep(60); continue; }
  const line = rp.script.find(l => l[2] === H.text(turn.querySelector(".role-ko")));
  target = line[1];
  await H.click(turn.querySelector(".mic")); await sleep(800);
}
assert.ok(H.byText(".today-next", "마치기"), "대화 끝까지");
const mine = rp.script.filter(l => l[0] === "B").length;
assert.match(H.text(H.$(".today-body")), new RegExp(`${mine}번 중 ${mine}번 통과`));
const before = awards.length;
await H.click(".today-next", "마치기"); await sleep(40);
assert.equal(st().stats.todayLast, app.today(), "오늘 끝낸 날 기록");
assert.equal(st().stats.todays, 1);
assert.ok(awards.slice(before).some(([n, why]) => why === "오늘의 학습" && n === 30), "끝내면 보너스 30 XP");
assert.ok(H.$(".today-done"));
await H.closeCelebrations();
log(`대화하기: ${rp.title} 내 차례 ${mine}번 모두 통과, 끝내면 30 XP와 축하`);

// 다시 하면 보너스는 한 번만, 홈 카드는 완료로
await H.go("home"); await sleep(30);
assert.ok(H.$(".today-card.done"));
assert.match(H.text(H.$(".today-card")), /완료/);
await H.go("today"); await sleep(30);
assert.match(H.text(H.$(".today-start")), /다시 하기/);
const b2 = awards.length;
await H.click(".today-start"); await sleep(20);
for (const part of ["make", "shadow"]) { await solveDrill(H, { say: t => { target = t; } }); await H.click(".today-next"); await sleep(20); }
for (let k = 0; k < 40 && !H.byText(".today-next", "마치기"); k++) {
  const turn = H.$(".today .role-turn");
  if (!turn) { await sleep(60); continue; }
  target = rp.script.find(l => l[2] === H.text(turn.querySelector(".role-ko")))[1];
  await H.click(turn.querySelector(".mic")); await sleep(800);
}
await H.click(".today-next", "마치기"); await sleep(30);
assert.equal(st().stats.todays, 1, "같은 날 두 번 해도 1회");
assert.ok(!awards.slice(b2).some(([, why]) => why === "오늘의 학습"), "보너스는 하루 한 번");
log("같은 날 다시 하면 보너스 없음, 횟수 그대로, 홈 카드는 완료 표시");
console.log("시나리오 13 통과");
process.exit(0);
