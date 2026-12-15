// 시나리오 4: 아이폰처럼 음성 인식이 시작만 하고 응답이 없을 때 "듣는 중"에서 멈추지 않는지
import { makeWorld, helpers, sleep, ROOT } from "./harness.mjs";
import assert from "node:assert/strict";
let stall = true;
const storage = { "malmun-progress": JSON.stringify({ settings: { onboarded: true, track: "opic-im3" } }) };
const world = await makeWorld({ stall: () => stall, say: () => "hello" });
const { w } = world;
const H = helpers(w);
const { App } = await import(ROOT + "js/app.js");
const app = new App(w.document.getElementById("app"));
app.store.update(s => { s.settings.onboarded = true; });
await app.boot(); await sleep(50);
const log = (...a) => console.log("  ✓", ...a);
await H.go("unit/" + app.track.order[0]);
const mic = () => H.$(".mic");
const toasts = () => H.$$(".toast").map(H.text).join(" | ");

// 1) 눌러 놓고 아무 반응이 없으면 4초 뒤 스스로 풀리고 다시 해 보라고 안내
await H.click(".mic");
assert.match(H.text(mic()), /듣는 중/);
await H.waitFor(() => !/듣는 중/.test(H.text(mic())), 6000, "4초 뒤 자동 해제");
assert.match(H.text(H.$(".sc-result")), /못 알아들었어요.*시작되지 않았어요/, "결과 칸에 이유가 남음");
assert.ok(H.byText(".sc-result button", "타이핑으로"), "결과 칸에 타이핑 버튼");
assert.equal(H.$(".sc-type").hidden, false, "타이핑 칸이 열림");
log("응답 없는 음성 인식: 4초 뒤 말하기 버튼이 풀리고 타이핑 칸 열림");

// 2) 듣는 중에 다시 탭해도 브라우저가 끝을 안 알려 주면 화면을 스스로 푼다
await H.click(".mic");
await sleep(300);
await H.click(".mic");
assert.match(H.text(mic()), /확인하는 중/, "탭하면 바로 확인 중으로 바뀜");
await H.waitFor(() => !/듣는 중|확인하는 중/.test(H.text(mic()) || ""), 3500, "끝내기 탭 뒤 자동 해제");
assert.match(H.text(H.$(".sc-result")), /못 알아들었어요/, "탭 뒤 결과 칸이 보임");
log("듣는 중 다시 탭: 브라우저가 조용해도 1.5초 안에 풀림");

// 3) 두 번 멈춰도 음성 인식을 아예 끄지 않는다 (예전엔 껐는데, 원인이 풀린 뒤에도 다시 못 써서 뺐다)
const L = app.listener.fallback || app.listener;
assert.ok(L.stalls >= 2, "멈춘 횟수는 기록");
assert.equal(app.listener.available(), true, "두 번 멈춰도 음성 인식은 켜 둠");
await H.go("practice"); await H.go("unit/" + app.track.order[0]);
assert.ok(H.$(".mic") && !H.$(".mic").hidden, "마이크 버튼이 남아 있음");
const inp = H.$(".sc-type input"); inp.value = "hello"; H.$(".sc-type").dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true })); await sleep(30);
assert.match(H.text(H.$(".sc-result")), /점/);
log("두 번 멈춘 뒤: 마이크는 그대로 두고, 타이핑으로도 채점됨");

console.log("시나리오 4 통과");
process.exit(0);
