// 시나리오 5: 모든 하위 화면에 뒤로 가기가 있고, 누르면 알맞은 곳으로 간다. 시험 중에는 먼저 물어본다.
import { makeWorld, helpers, sleep, ROOT } from "./harness.mjs";
import assert from "node:assert/strict";
const world = await makeWorld({ say: () => "hello" });
const { w } = world;
const H = helpers(w);
const { App } = await import(ROOT + "js/app.js");
const app = new App(w.document.getElementById("app"));
app.store.update(s => { s.settings.onboarded = true; });
await app.boot(); await sleep(50);
const log = (...a) => console.log("  ✓", ...a);
const tr = app.track;
const rp = app.extras.roleplays.items[0].id;
const cases = [
  ["unit/" + tr.order[0], "home"], ["checkpoint/" + tr.stages[0].id, "home"],
  ["review", "practice"], ["listen", "practice"], ["roleplay", "practice"], ["roleplay/" + rp, "roleplay"],
  ["mock", "practice"], ["k2e", "practice"], ["daily", "practice"], ["profile", "practice"], ["recordings", "practice"],
  ["start", "me"], ["placement/" + tr.id, "start"]
];
for (const [from, to] of cases) {
  await H.go(from); await sleep(30);
  const b = H.$(".top-back");
  assert.ok(b, "뒤로 버튼 없음: " + from);
  await H.click(b); await sleep(40);
  assert.equal(w.location.hash, "#" + to, `${from} -> ${to}`);
}
log(`하위 화면 ${cases.length}곳 모두 위쪽에 뒤로 가기, 알맞은 곳으로 이동`);
for (const root of ["home", "practice", "me"]) { await H.go(root); assert.ok(!H.$(".top-back"), root + " 첫 화면엔 뒤로 없음"); assert.ok(H.$(".topbar .brand")); }
log("탭 첫 화면 3곳은 로고와 기록 표시");

// 모의고사 도중 뒤로: 물어보고, 취소하면 그대로, 그만두면 연습으로
await H.go("mock"); await H.click(".btn", "시험 시작"); await sleep(30);
assert.ok(H.$(".mock-card"));
await H.click(".top-back"); await sleep(30);
assert.ok(H.$(".modal"), "그만둘지 묻는 창");
await H.click(".modal .btn", "취소"); await sleep(30);
assert.equal(w.location.hash, "#mock"); assert.ok(H.$(".mock-card"), "취소하면 시험 그대로");
await H.click(".top-back"); await sleep(30);
await H.click(".modal .btn", "그만두기"); await sleep(40);
assert.equal(w.location.hash, "#practice");
log("모의고사 중 뒤로: 확인 창, 취소하면 계속, 그만두면 연습 탭");
// 처음 실행 중 목표 고르기에는 뒤로 없음
app.store.update(s => { s.settings.onboarded = false; });
await H.go("start"); assert.ok(!H.$(".top-back"), "첫 실행 목표 고르기엔 뒤로 없음");
log("첫 실행 화면엔 뒤로 가기 없음");
console.log("시나리오 5 통과");
process.exit(0);
