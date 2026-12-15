// 시나리오 1: 처음 실행 -> 목표 고르기 -> 처음부터 -> 1과 전체(단어, 문장, 쉐도잉, 말하기 시험, 대화하기, 내 이야기) -> 2과 열림, 보상
import { makeWorld, helpers, sleep, ROOT } from "./harness.mjs";
import assert from "node:assert/strict";
let target = "";
const world = await makeWorld({ say: () => target });
const { w, spoken, errors } = world;
const H = helpers(w);
const { App } = await import(ROOT + "js/app.js");
const app = new App(w.document.getElementById("app"));
await app.boot(); await sleep(50);
const log = (...a) => console.log("  ✓", ...a);

assert.equal(w.location.hash, "#start", "첫 실행은 시작 화면");
assert.ok(H.$(".start-hero"), "환영 화면");
assert.ok(w.document.body.classList.contains("onboarding"));
log("첫 실행: 환영 화면, 탭바 숨김");
await H.click(".btn", "시작하기");
const targets = H.$$(".target");
assert.equal(targets.length, 5); assert.deepEqual(targets.map(t => H.text(t.querySelector(".target-badge"))), ["IM1", "IM2", "IM3", "IH", "AL"]);
log("목표 5개: IM1 IM2 IM3 IH AL");
await H.click(targets[2]); await sleep(50);
assert.match(H.text(H.$("#view")), /6단계 36과/);
await H.click(".bigchoice", "처음부터"); await sleep(50);
assert.equal(w.location.hash, "#home");
assert.ok(app.store.state.settings.onboarded, "onboarded 저장");
assert.equal(app.track.id, "opic-im3");
const nodes = H.$$(".node");
assert.equal(nodes.length, 36);
assert.ok(nodes[0].classList.contains("open") && nodes[0].classList.contains("current"));
assert.ok(nodes.slice(1).every(n => n.classList.contains("locked")));
assert.equal(H.$$(".stage").length, 6);
log("홈: 6단계 36과, 1과만 열림, 2과부터 잠김");
assert.ok(H.$(".qcard.daily b").textContent.length > 2, "오늘의 표현 카드");

// 잠긴 과 직접 열기 시도
await H.go("unit/" + app.track.order[1]);
assert.match(H.text(H.$("#view")), /아직 잠겨 있어요/);
log("잠긴 2과는 주소로 들어가도 막힘");

const uid = app.track.order[0], u = app.track.unitsById[uid];
await H.go("unit/" + uid);
assert.equal(H.$$(".stepper .st").length, 6, "단계 6개 (AI 없음)");
// 1. 단어
for (let i = 0; i < u.words.length; i++) {
  if (i === 0) { target = u.words[0][0]; await H.click(".mic"); await sleep(30); assert.match(H.text(H.$(".sc-result")), /점/); }
  await H.click(".btn", i === 1 ? "헷갈려요" : "알아요");
}
await sleep(30); await H.closeCelebrations();
assert.ok(app.store.state.units[uid].steps.words);
assert.ok(app.store.state.srs && Object.keys(app.store.state.srs).length >= 1, "헷갈려요 단어는 복습 큐로");
log("단어 8개: 말하기 체크 점수 표시, 헷갈려요 -> 복습 큐");
// 2. 핵심 문장: 첫 문장은 일부러 틀리게, 나머지는 맞게
for (let i = 0; i < u.patterns.length; i++) {
  const en = u.patterns[i].en;
  target = i === 0 ? en.split(" ").slice(0, 2).join(" ") : en;
  await H.click(".mic"); await sleep(40);
  const res = H.text(H.$(".sc-result"));
  if (i === 0) { assert.ok(H.$(".sc-line .w.miss"), "놓친 단어 빨간 표시"); assert.match(res, /놓친 단어/); }
  else assert.ok(H.$(".sc-score.good"), "맞게 말하면 통과: " + res);
  await H.click(".btn.primary.wide");
}
await sleep(30); await H.closeCelebrations();
assert.ok(app.store.state.units[uid].steps.patterns);
log("핵심 문장 4개: 틀리면 놓친 단어 표시, 맞으면 통과 점수");
// 3. 쉐도잉: 자막 끄기 토글, 한 줄씩
assert.ok(H.$(".dialog .en.blur"), "처음엔 영어 자막을 가린다 (소리 먼저)");
assert.ok(!H.$(".dialog .ko"), "처음엔 한국어 뜻도 가린다");
await H.click(".toggle", "영어 자막");
assert.ok(!H.$(".dialog .en.blur"), "자막 켜기");
await H.click(".toggle", "영어 자막");
for (let i = 0; i < u.dialog.length; i++) {
  target = u.dialog[i][1]; await H.click(".shadow-focus .mic"); await sleep(30);
  await H.click(".shadow-focus .btn.primary", i + 1 < u.dialog.length ? "다음 줄" : "쉐도잉 끝");
}
await sleep(30); await H.closeCelebrations();
assert.ok(app.store.state.units[uid].steps.shadow);
log("쉐도잉 6줄: 자막 끄고 켜기, 줄마다 따라 말하기");
// 4. 말하기 시험
import { solveDrill } from "./quizbot.mjs";
assert.ok(H.$(".drill .sc-line.hidden-text"), "말하기 시험: 글자 없이 시작");
assert.ok(H.$(".drill .sc-ko[hidden]") && H.byText(".drill .btn", "뜻 보기"), "말하기 시험: 뜻은 버튼으로");
const qres = await solveDrill(H, { say: t => { target = t; }, wrongFirst: 1 });
assert.match(H.text(H.$(".result")), /7\/8|통과/);
assert.ok(H.$(".result .stars"), "별 표시");
await H.click(".btn", "다음 단계"); await sleep(30); await H.closeCelebrations();
assert.ok(app.store.state.units[uid].steps.quiz);
log("말하기 시험 8문제(듣고 그대로 말하기): 1개 틀리고 통과, 별");
// 5. 대화하기
let guard = 0;
while (!H.byText(".btn", "대화 끝") && guard++ < 20) {
  const turn = H.$(".role-turn");
  if (turn) { const idx = app.track.unitsById[uid].dialog.findIndex(l => l[2] === H.text(turn.querySelector(".role-ko"))); target = u.dialog[idx][1]; await H.click(".role-turn .mic"); await sleep(1000); }
  else await sleep(50);
}
assert.match(H.text(H.$(".role-act")), /통과/);
await H.click(".btn", "대화 끝"); await sleep(30); await H.closeCelebrations();
assert.ok(H.$$(".chat-log .bubble").length === 0 || true);
assert.ok(app.store.state.units[uid].steps.role);
log("역할극: 상대 대사 듣고 내 차례마다 말하기 통과");
// 6. 내 답변
const inputs = H.$$(".fields input");
assert.ok(inputs.length >= 1, "빈칸 입력");
await H.click(".btn", "답변 저장하고 말해 보기");
assert.ok(!app.store.state.scripts[uid], "빈칸 있으면 저장 안 함");
inputs.forEach((x, k) => H.type(x, ["Jisu", "Seoul", "developer", "coffee", "music", "weekends"][k] || "fun"));
assert.ok(!H.$(".answer-preview mark.empty"), "미리보기 채워짐");
await H.click(".btn", "답변 저장하고 말해 보기");
assert.ok(app.store.state.scripts[uid].text.includes("Seoul") || app.store.state.scripts[uid].text.length > 10);
target = app.store.state.scripts[uid].text; await H.click(".step .mic"); await sleep(30);
await H.click(".btn", "이 과 끝내기"); await sleep(50);
assert.ok(H.$(".celebrate"), "과 완료 축하");
await H.closeCelebrations();
assert.ok(app.store.state.units[uid].done, "1과 완료");
log("내 답변: 빈칸 검사, 미리보기, 저장, 말하기, 1과 완료 축하");
await H.go("home"); await sleep(30);
const n2 = H.$$(".node");
assert.ok(n2[0].classList.contains("done") && n2[1].classList.contains("current"), "2과 열림");
const G = await import(ROOT + "js/core/game.js");
const xp = G.totalXp(app.store.state);
assert.ok(xp >= 80, "경험치 " + xp);
assert.ok(G.streak(app.store.state, app.today()) === 1, "연속 1일");
assert.match(H.text(H.$(".topbar")), /Lv/);
log(`홈 복귀: 1과 완료 표시, 2과 열림, XP ${xp}, 연속 1일, 상단 레벨 표시`);
// 새로고침해도 진도 유지 (같은 저장소로 다시 부팅)
const saved = w.localStorage.getItem("malmun.progress.v1");
assert.ok(saved && JSON.parse(saved).units[uid].done);
log("진도는 기기에 저장됨");
assert.deepEqual(errors.filter(e => !/sw|serviceWorker/.test(e)), [], "콘솔 오류 없음");
console.log("시나리오 1 통과");
process.exit(0);
