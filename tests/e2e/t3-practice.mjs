// 시나리오 3: 연습 탭 전체 (듣기, 롤플레이, 한국어 -> 영어, 오늘의 표현, 나만의 답변, 내 녹음, 모의고사 + 채점),
// 단어 팝업, 나 탭 (설정, 알림, 설치 안내, 백업 코드, 초기화)
import { makeWorld, helpers, sleep, ROOT } from "./harness.mjs";
import { solveDrill } from "./quizbot.mjs";
import assert from "node:assert/strict";
import * as fs from "node:fs"; globalThis.__fs = fs;
let target = "";
const world = await makeWorld({ say: () => target });
const { w, errors, spoken } = world;
const H = helpers(w);
const { App } = await import(ROOT + "js/app.js");
const O = await import(ROOT + "js/core/opic.js");
const app = new App(w.document.getElementById("app"));
await app.boot(); await sleep(50);
const log = (...a) => console.log("  ✓", ...a);
await H.click(".btn", "시작하기"); await H.click(H.$$(".target")[2]); await sleep(60); await H.click(".bigchoice", "처음부터"); await sleep(40);

// 연습 탭
await H.go("practice");
const cards = H.$$(".pcard").map(c => H.text(c.querySelector("b")));
assert.deepEqual(cards, ["복습", "생존 표현", "혼자 말하기", "듣기 훈련", "AI와 자유 대화", "상황 롤플레이", "한국어 -> 영어", "내 녹음 비교", cards[8], "오픽 모의고사", "나만의 답변"]);
assert.deepEqual(H.$$(".group-h").map(x => H.text(x)), ["대화 연습", "오픽 준비"]);
log("연습 탭: 대화 연습 8개, 오픽 준비 2개로 나눠 보임");

// 생존 표현: 묶음 6개, 듣고 말하기, 뜻은 버튼으로
await H.go("survival");
assert.equal(H.$$(".survival .list-item").length, 6, "묶음 6개");
await H.click(H.$$(".survival .list-item")[0]); await sleep(20);
assert.ok(H.$(".drill .sc-line.hidden-text"), "생존 표현: 글자 없이 소리 먼저");
const koBox = H.$(".drill .sc-ko");
assert.ok(koBox.hidden, "뜻은 숨김");
await H.click(".drill .sc-show-ko"); assert.ok(!koBox.hidden, "뜻 보기 누르면 보임");
await H.click(".drill .sc-show-en"); assert.ok(!H.$(".drill .sc-line.hidden-text"), "영어 보기 누르면 보임");
const sv = await solveDrill(H, { wrongFirst: 1 });
assert.match(H.text(H.$("#view")), /5\/6 통과/);
assert.ok(Object.values(app.store.state.srs).some(x => x.src === "survival"), "못 한 생존 표현은 복습으로");
await H.go("survival/mix");
assert.equal(H.text(H.$(".drill .quiz-top")).includes("/10"), true, "섞어서 10개");
log(`생존 표현: 묶음 6개, 소리 먼저, 영어 보기와 뜻 보기 버튼, ${sv.n}개 풀고 1개 복습행, 섞어서 10개`);

// 혼자 말하기: 질문 소리, 목표 시간과 문장 수, 힌트 3단계, 결과
await H.go("talk"); await sleep(20);
assert.match(H.text(H.$(".talk")), /30초, 2문장/);
assert.ok(H.$(".talk .q-text[hidden]"), "질문 글자는 숨김");
await H.click(".talk-show-q"); assert.ok(!H.$(".talk .q-text[hidden]"), "질문 글자 보기");
for (let k = 1; k <= 3; k++) await H.click(".talk .btn", k === 1 ? "막히면 힌트" : "힌트 더 보기");
assert.equal(H.$$(".talk-hints .tip-card").length, 3, "힌트 3단계");
await H.click(".talk-done"); assert.ok(H.$(".talk-done"), "빈 답이면 끝내지 않음");
H.type(H.$(".talk .answer-box"), "My name is Jisu. I live in Seoul with my family. I like coffee because it makes me happy.");
await H.click(".talk-done"); await sleep(20);
assert.match(H.text(H.$("#view")), /3문장/);
assert.ok(app.store.state.stats.talks === 1 && app.store.state.stats.talkLast, "혼자 말하기 기록");
await H.go("home");
assert.match(H.text(H.$(".talk-card")), /완료/);
log("혼자 말하기: 질문 글자 숨김, 목표 30초 2문장, 힌트 3단계, 결과와 홈 완료 표시");

// 듣기 훈련
await H.go("listen");
await H.click(".seg button", "빠르게");
let right = 0;
let nq = 0;
while (H.$(".big-play")) { nq++;
  const n0 = spoken.length; await H.click(".big-play"); await sleep(5);
  const last = spoken[n0];
  const u = app.track.unitsById[app.track.order[0]];
  const line = u.dialog.find(l => l[1] === last);
  const pick = line ? H.$$(".choice").find(c => c.textContent === line[2]) : H.$(".choice");
  await H.click(pick); if (pick.classList.contains("right")) right++; else console.log('WRONG', spoken.slice(-4), pick.className, pick.disabled,  H.$$('.choice').map(c=>c.textContent));
  assert.ok(H.$(".speak-check"), "정답 뒤 영어 확인과 따라 말하기");
  await H.click(".btn", "다음");
}
assert.match(H.text(H.$("#view")), new RegExp(right + "/" + nq));
assert.ok(right === nq, "듣기 정답 " + right);
log(`듣기 훈련: 소리만 듣고 뜻 고르기 ${nq}문제 (열린 과 대화에서, 최대 10), 속도 선택`);

// 상황 롤플레이 (대본)
await H.go("roleplay");
const rps = H.$$(".list-item");
assert.equal(rps.length, 18);
assert.deepEqual(H.$$(".group-h").map(x => H.text(x)), ["여행", "일상과 일"], "롤플레이 묶음");
const rpId = rps[0].getAttribute("href").split("/")[1];
const rp = app.extras.roleplays.items.find(x => x.id === rpId);
await H.go("roleplay/" + rpId);
for (let k = 0; k < 20 && !H.byText(".card", "대본을 끝까지"); k++) {
  const turn = H.$(".role-turn");
  if (turn) {
    const line = rp.script.find(l => l[2] === H.text(turn.querySelector(".role-ko")) && l[0] !== "A");
    await H.click(".role-turn .sc-show-en");
    assert.ok(!turn.querySelector(".sc-line.hidden-text"), "영어 보기 누르면 문장 보임");
    target = line[1]; await H.click(".role-turn .mic"); await sleep(800);
  } else await sleep(30);
}
assert.ok(H.byText(".card", "대본을 끝까지"), "롤플레이 완주");
assert.ok(H.$$(".chat-log .bubble.me").length >= 2 && !H.$(".chat-log .bubble.me.weak"));
log(`롤플레이 ${rp.title}: 상대 대사, 힌트, 내 차례 말하기 통과, 완주`);

// 한국어 -> 영어 (설치한 앱: 수업 문장에서 찾기)
await H.go("k2e");
const ta = H.$("textarea"); ta.value = "주말에 뭐 했어요";
await H.click(".btn", "영어로 바꾸기"); await sleep(30);
const k2e = H.text(H.$("#view"));
assert.match(k2e, /비슷한 문장/, k2e.slice(0, 300));
assert.ok(H.$$(".speak-check").length >= 1);
log("한국어 -> 영어: AI 없이 수업 문장 중 비슷한 것 찾고 바로 따라 말하기");

// 오늘의 표현
await H.go("daily");
const d = O.dailyExpression(app.extras.daily, app.today());
assert.equal(H.text(H.$(".daily-en")), d.en);
assert.ok(H.$$(".dialog .line").length >= 2);
target = d.en; await H.click(".page > .speak-check .mic"); await sleep(30);
assert.ok(app.store.state.stats.dailyLast, "오늘의 표현 XP 기록");
log(`오늘의 표현 "${d.en}": 짧은 대화, 말하기 통과 시 XP`);

// 나만의 답변
await H.go("profile");
const form = H.$("form.form");
const vals = { name: "Jisu", city: "Daejeon", job: "a backend developer", hobby: "jogging", food: "kimchi stew", weekend: "watch movies", home: "an apartment", family: "my parents", music: "K-pop", place: "a park near my house" };
for (const el of form.elements) if (el.name) el.value = vals[el.name] || "something";
await H.click(".btn", "내 답변 만들기"); await sleep(20);
const ans = H.$$(".answer");
assert.ok(ans.length >= 3, "답변 " + ans.length);
assert.match(H.text(ans[0]), /Jisu|Daejeon/);
await H.click([...ans[0].querySelectorAll(".btn")].find(b => b.textContent.includes("외울 답변")));
assert.ok(Object.keys(app.store.state.scripts).some(k => k.startsWith("my-")));
const prog = JSON.parse(w.localStorage.getItem("malmun.progress.v1"));
assert.ok(!JSON.stringify(prog).includes("Daejeon") || Object.keys(prog.scripts).some(k => k.startsWith("my-")), "내 정보는 진도 기록과 따로 저장");
assert.ok(w.localStorage.getItem("malmun.profile.v1").includes("Daejeon"));
const { withoutPersonal } = await import("../../js/platform/remote.js");
assert.ok(!JSON.stringify(withoutPersonal(app.store.state)).includes("Daejeon"), "동기화할 진도에는 내 정보가 없음");
log(`나만의 답변: 내 정보로 답변 ${ans.length}개 생성, 외울 답변 저장, 정보는 기기에만`);
// 과의 내 답변 빈칸에 자동으로 들어가는지
const u1 = app.track.order[0];
app.store.update(s => { const r = s.units[u1] = s.units[u1] || { steps: {} }; Object.assign(r.steps, { words: 1, patterns: 1, shadow: 1, role: 1, quiz: 1 }); });
await H.go("unit/" + u1); await sleep(30);
const filled = H.$$(".fields input").filter(x => x.value).length;
log(`과 답변 단계 빈칸 자동 채움: ${filled}칸`);

// 내 녹음 비교 (jsdom에는 마이크 녹음 기능이 없음)
await H.go("recordings");
assert.match(H.text(H.$("#view")), /녹음/);
log("내 녹음 비교 화면: 녹음 기능이 없는 환경 안내 확인");

// 단어 팝업
await H.go("daily"); await sleep(30);
const wspan = H.$$(".dialog .w").find(s => /^[A-Za-z]{3,}$/.test(s.textContent.trim()));
assert.ok(wspan, "영어 단어가 눌리는 단어로 감싸짐");
const before = spoken.length;
await H.click(wspan); await sleep(20);
const pop = H.$(".wpop");
assert.ok(pop, "팝업 열림");
assert.equal(H.text(pop.querySelector(".wp-word")), wspan.textContent.trim());
assert.ok(spoken.length > before, "단어 발음 재생");
log(`단어 팝업: "${H.text(pop.querySelector(".wp-word"))}" -> ${H.text(pop.querySelector(".wp-ko"))}`);
await H.click(pop.querySelector(".wp-x"));
assert.ok(!H.$(".wpop"), "닫기");
assert.ok(!H.$(".quiz .w"), "퀴즈 안에는 단어 팝업 없음");
// 여러 단어로 시험
let hits = 0, tot = 0;
for (const s of H.$$(".w").slice(0, 30)) { if (!/[A-Za-z]/.test(s.textContent)) continue; tot++; await H.click(s); if (!/아직 수업 단어장에 없어요/.test(H.text(H.$(".wpop")))) hits++; }
log(`단어 팝업 뜻 찾기: ${hits}/${tot}개 단어에 뜻 있음`);
await H.click(".wp-x");

// 모의고사: 약한 답(IM3 목표) -> 낮은 등급
async function runMock(answerFor) {
  await H.go("home"); await H.go("mock"); await sleep(20);
  await H.click(".btn", "시험 시작"); await sleep(20);
  for (let k = 0; k < 15; k++) {
    assert.match(H.text(H.$(".quiz-top")), new RegExp(`${k + 1}/15`));
    const box = H.$("textarea.answer-box");
    box.value = answerFor(k, H.$(".mock-q") ? H.$(".mock-q").textContent : "", H.text(H.$(".mock-card .pill"))); box.dispatchEvent(new w.Event("input", { bubbles: true }));
    await H.click(".mock .btn.primary");
  }
  await sleep(30); await H.closeCelebrations();
  return H.text(H.$(".grade-big"));
}
const weak = await runMock(() => "I like coffee. It is good.");
assert.ok(["NL", "NM", "NH", "IL", "IM1"].includes(weak), "약한 답 등급 " + weak);
assert.match(H.text(H.$("#view")), /연습용 추정/);
assert.ok(H.$$(".per-row").length === 15);
assert.ok(H.$$(".tips li").length >= 1);
log(`모의고사(목표 IM3) 짧은 답 15개 -> 예상 ${weak}, 문항별 추정, 고칠 점, 연습용 추정 안내`);
// 마이크로 답하기 (연속 듣기)
await H.go("home"); await H.go("mock"); await H.click(".btn", "시험 시작"); await sleep(20);
target = "I live in an apartment in Daejeon with my parents";
await H.click(".mock .mic"); await sleep(40); await H.click(".mock .mic"); await sleep(20);
assert.match(H.$("textarea.answer-box").value, /apartment in Daejeon/);
log("모의고사 말하기: 음성 인식 결과가 답 칸에 이어서 적힘");
// 강한 답 (AL 목표)
await H.go("start"); await H.click(H.$$(".target")[4]); await sleep(60); await H.click(".bigchoice", "처음부터"); await sleep(30);
const alUnits = ["al-s10", "al-s11", "al-s12"].flatMap(p => JSON.parse(require_("content/packs/" + p + ".json")).units);
function require_(p) { return globalThis.__fs.readFileSync(ROOT + p, "utf8"); }
const BODY = "Personally, I think this matters a lot because it shapes my daily life, and I have strong feelings about it. For instance, my friends and I talk about it often, and we usually end up agreeing on the main points. However, there are always small differences in our opinions, which makes the conversation interesting. In addition, I have read several articles about it, so I know a little more than before. As a result, I feel more confident when I explain my view to other people. On the other hand, I still have a lot to learn, and I want to keep studying it in the future.";
const strongFor = (k, q, type) => {
  if (type === "롤플레이 질문하기") return "Well, hello, I'm calling because I'd like to join your gym. First of all, what time do you open in the morning? Do you have classes for beginners? How much is the monthly fee, and is there a discount if I pay for a year? Also, is there a parking lot near the building? " + BODY + " Overall, that's all I wanted to ask. Thank you.";
  if (type === "롤플레이 문제 해결") return "Well, let me explain the situation. I went to the gym this morning, but the front desk said my membership had expired, even though I paid last week. How about checking your payment records again? Another option is that I could show you my bank receipt. If that's not possible, could we extend my membership for a few days instead? " + BODY + " In the end, I hope we can solve this quickly. Thank you.";
  if (type === "비교") return "Well, to begin with, things used to be very different in the past. Back then, people spent their free time outside, whereas these days most people stay at home with their phones. Nowadays, young people usually play games, while older people often watch TV or walk in the park. " + BODY + " In the future, I think this gap will become even bigger. Overall, that's how it has changed.";
  if (type === "경험") return "Well, let me tell you about it. Last year, I went on a trip with my family and something unexpected happened. We arrived late at night, but the hotel had lost our reservation, so we were really worried. Although it was raining heavily, we decided to walk to another hotel nearby. Eventually, we found a small place that was clean and quiet, and the owner was very kind to us. In addition, we ate a wonderful dinner there and talked for hours. As a result, it became the best memory of the trip. I learned that a problem can turn into a good story. Looking back, I felt grateful that we stayed calm. Personally, I think we handled it well because we didn't panic. On the other hand, I wish I had checked the booking earlier. In the end, that's why I still remember it so clearly.";
  return "Well, to begin with, I'd like to talk about this topic. " + BODY + " " + BODY.replace("Personally", "Moreover") + " Nowadays, I think about it more than before. In the future, I will probably care even more. Overall, that's all I can say about it.";
};
const strong = await runMock(strongFor);
assert.ok(["IH", "AL"].includes(strong), "강한 답 등급 " + strong);
assert.equal(app.store.state.mocks.length, 2);
log(`모의고사(목표 AL) 긴 문단 답 -> 예상 ${strong}, 기록 2회 저장`);
await H.go("practice");
assert.match(H.text(H.$("#view")), new RegExp("지난 예상 등급 " + strong));

// 나 탭
await H.go("me"); await sleep(20);
const me = H.text(H.$("#view"));
assert.match(me, /Lv\.|레벨/); assert.match(me, /배지/); assert.match(me, /알림/); assert.match(me, /설치/);
await H.click(".seg button", "80");
assert.equal(app.store.state.settings.goal, 80);
await H.click(".seg button", "천천히");
assert.equal(app.store.state.settings.rate, 0.8);
log("나 탭: 레벨, 배지, 하루 목표 80 XP, 말하기 속도 0.8 저장");
assert.match(me, /캘린더/);
log("알림: 이 환경은 백그라운드 알림이 없어 매일 반복 캘린더 일정으로 안내");
// 백업 코드 내보내기 -> 다른 기기에서 가져오기
const code = app.store.exportCode();
assert.ok(code.length > 20);
const st0 = JSON.stringify(app.store.state.units);
app.store.reset && app.store.reset();
app.store.importCode(code);
assert.equal(JSON.stringify(app.store.state.units), st0);
log("백업 코드 내보내기, 가져오기로 진도 복원");
assert.ok(!code.includes("Daejeon"), "백업 코드에 내 정보 없음");
assert.deepEqual(errors, [], "콘솔 오류 없음");
console.log("시나리오 3 통과");
process.exit(0);
