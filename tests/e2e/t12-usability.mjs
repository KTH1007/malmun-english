// 시나리오 12: 처음 쓰는 사람이 헷갈리던 곳을 고친 것들 (12-14 사용성 점검)
import { makeWorld, helpers, sleep, ROOT } from "./harness.mjs";
import assert from "node:assert/strict";

const { w } = await makeWorld({});
const H = helpers(w);
const { App } = await import(ROOT + "js/app.js");
const P = await import(ROOT + "js/core/progress.js");
const { sampleFill } = await import(ROOT + "js/ui/views/unit.js");
const app = new App(w.document.getElementById("app"));
await app.boot(); await sleep(80);
const ok = (...a) => console.log("  ✓", ...a);

// 1. 첫 실행: 등급 카드는 설명 한 줄과 단계 수만, IM2와 IM3에 추천 표시
await H.go("start"); await sleep(30);
await H.click(".start .btn.primary", "시작하기"); await sleep(30);
const cards = H.$$(".target");
assert.ok(cards.length >= 5, "등급 카드 5개");
for (const c of cards) assert.equal(c.querySelectorAll(".target-body p").length, 2, "설명 한 줄 + 단계 수 한 줄: " + H.text(c));
const rec = cards.filter(c => /추천/.test(H.text(c))).map(c => H.text(c.querySelector(".target-badge")));
assert.deepEqual(rec, ["IM2", "IM3"]);
ok("등급 카드 설명 중복 없음, IM2와 IM3에 추천");

// 2. 등급을 고른 다음 화면에서 다른 등급으로 돌아갈 수 있다
await H.click(cards.find(c => /IM3/.test(H.text(c.querySelector(".target-badge"))))); await sleep(80);
assert.ok(H.byText(".bigchoice", "처음부터"), "처음부터 고르기 화면");
await H.click(".start .btn.ghost", "다른 등급 고르기"); await sleep(30);
assert.ok(H.$$(".target").length >= 5, "등급 고르기로 돌아옴");
ok("처음부터/배치 시험 화면에서 다른 등급 고르기로 돌아감");
await H.click(H.$$(".target").find(c => /IM3/.test(H.text(c)))); await sleep(80);
await H.click(".bigchoice", "처음부터"); await sleep(60);

// 3. 아무것도 안 배운 사람에게 복습 끝이라고 하지 않는다
await H.go("home"); await sleep(30);
assert.match(H.text(H.$(".qcard[href=\"#review\"]")), /아직 복습할 게 없어요/);
ok("새 사용자 홈 복습 칸: 아직 복습할 게 없어요");

// 4. 상단 아이콘을 누르면 뜻을 알려 준다
const flame = H.$(".topbar .stat.flame") || H.$(".stat.flame");
assert.equal(flame.tagName, "BUTTON");
await H.click(flame); await sleep(20);
assert.match(H.text(H.$(".toast-host")), /연속 학습 \d+일째/);
await H.click(".stat.shield"); await sleep(20);
assert.match(H.text(H.$(".toast-host")), /보호권 \d+개/);
ok("연속 학습, 보호권 아이콘을 누르면 설명이 뜸");

// 5. 단어 하나짜리는 단어를 쓰라고 안내
const u0 = app.track.order[0];
await H.go("unit/" + u0); await sleep(40);
const ph = H.$(".speak-check input.input");
if (ph) { assert.equal(ph.placeholder, "들은 단어를 영어로 써 보세요"); ok("단어 카드 입력 안내는 단어"); }
else ok("단어 카드에 입력칸이 아직 닫혀 있어 건너뜀");

// 6. 내 답변: 질문 문장이 버튼과 분리되고, 빈칸에 예시가 뜬다
const u3 = app.track.order[3], U3 = app.track.unitsById[u3];
app.store.update(s => { P.skipStage(s, app.track.order.slice(0, 3)); const r = P.unitRec(s, u3); Object.assign(r.steps, { words: 1, patterns: 1, shadow: 1, role: 1, quiz: 1 }); });
await H.go("home"); await H.go("unit/" + u3); await sleep(40);
if (H.$(".auto-review")) await H.click(".auto-review .btn.ghost", "나중에");
await H.click(H.byText(".stepper .st", "내 이야기")); await sleep(30);
const q = H.$(".q-en .q-text");
assert.ok(q, "질문 문장은 따로 한 덩어리");
assert.equal(H.text(q), U3.task.q.replace(/\s+/g, " "));
const eg = sampleFill(U3.task.template, U3.task.sample);
const inputs = H.$$(".fields input");
assert.ok(eg.length === inputs.length, "예시에서 빈칸 말을 찾음");
inputs.forEach((x, k) => assert.equal(x.placeholder, "예: " + eg[k]));
ok("내 답변 질문이 한 덩어리, 빈칸 안내는 예: " + eg.join(", "));

// 7. 지우기 확인 창은 취소에 먼저 초점
const { confirmBox } = await import(ROOT + "js/ui/dom.js");
const p = confirmBox({ title: "기록 초기화", ok: "모두 지우기", danger: true });
await sleep(10);
assert.equal(H.text(w.document.activeElement), "취소");
await H.click(".modal .btn", "취소"); assert.equal(await p, false);
ok("되돌릴 수 없는 확인은 취소에 초점");

// 8. AI를 못 쓰는 곳에서는 AI 대화 통계와 배지를 숨긴다
await H.go("me"); await sleep(40);
if (!app.tutor.available() && !app.env.hasClaude) {
  assert.ok(!/AI 대화/.test(H.text(H.$(".stat-grid"))), "AI 대화 통계 없음");
  assert.ok(!/수다쟁이/.test(H.text(H.$("#view"))), "수다쟁이 배지 없음");
  assert.equal(H.$$(".stat-grid .stat-box").length, 6, "통계 칸 6개 유지");
  ok("AI를 못 쓰는 곳에서 AI 대화 통계와 배지 숨김");
} else ok("AI를 쓸 수 있는 환경이라 건너뜀");

// 9. 모의고사: 등급 설명은 접어 두고 시작 버튼이 먼저
await H.go("mock"); await sleep(40);
const fold = H.$("details.fold");
assert.ok(fold && !fold.open, "등급 설명 접힘");
const all = H.$$("#view *"); assert.ok(all.indexOf(H.byText(".btn", "시험 시작")) < all.indexOf(fold));
ok("모의고사 등급 설명 접힘");

console.log("시나리오 12 통과");
process.exit(0);
