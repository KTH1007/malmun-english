// 시나리오 10: 처음부터 끝까지 한 바퀴. PASS(1~5)마다 입력을 바꾼다.
// 1: 다 맞힘, 2: 처음엔 다 틀리고 다시, 3: 섞어서, 4: 모르겠어요와 건너뛰기, 5: 무작위
// 목표도 회차마다 IM1, IM2, IM3, IH, AL로 바꾸고, 짝수 회차는 배치 시험으로 시작한다.
// 확인하는 논리: 경험치 합계와 기록, 퀴즈 반복 경험치 제한, 복습 날짜, 연속 기록, 진도 저장과 다시 열기.
import { makeWorld, helpers, sleep, ROOT } from "./harness.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const M = Number(process.env.PASS || 1);
const rand = () => Math.random();
const tag = ["", "다 맞힘", "틀리고 다시", "섞어서", "모르겠어요와 건너뛰기", "무작위"][M];
let queue = [];
const bytes = new Uint8Array(readFileSync(ROOT + "audio/" + JSON.parse(readFileSync(ROOT + "audio/index.json", "utf8")).files[0] + ".mp3"));
const world = await makeWorld({ voice: () => queue.shift() || { text: "" }, media: { deny: () => false, bytes } });
const { w, errors, recLog } = world;
const H = helpers(w);
const { App } = await import(ROOT + "js/app.js");
const G = await import(ROOT + "js/core/game.js");
const P = await import(ROOT + "js/core/progress.js");
const S = await import(ROOT + "js/core/srs.js");
const { addDays } = await import(ROOT + "js/core/dates.js");
const app = new App(w.document.getElementById("app"));
// 경험치가 들어온 기록을 모두 받아 둔다 (합계가 맞는지 보려고)
const awards = [];
const realAward = app.award.bind(app);
app.award = (amount, why) => { awards.push([amount, why || ""]); return realAward(amount, why); };
await app.boot(); await sleep(50);
const log = (...a) => console.log("  ✓", ...a);
const st = () => app.store.state;
const today = () => app.today();
const sumAwards = () => awards.reduce((a, [n]) => a + n, 0);
const xpCheck = where => {
  assert.equal(G.totalXp(st()), sumAwards(), `${where}: 경험치 합계와 받은 기록이 같음`);
  assert.equal(G.todayXp(st(), today()), G.totalXp(st()), `${where}: 처음 쓰는 날이라 모두 오늘 경험치`);
  assert.equal(G.streak(st(), today()), G.goalMet(st(), today()) ? 1 : 0, `${where}: 연속 기록은 오늘 목표 채움 여부와 같음`);
};

// 말하기: 회차에 맞는 가짜 음성 순서. 맞는 말이 마지막에 오게 해서 결국 통과한다.
function speechPlan(en) {
  const plans = {
    1: [{ text: en }],
    2: [{ text: "banana apple" }, { text: en }],
    3: [{ error: "no-speech" }, { text: en }],
    4: [{ interim: en }],
  };
  return plans[M] || plans[1 + Math.floor(rand() * 4)];
}
async function speak(scopeEl, en, { plan } = {}) {
  const steps = plan || speechPlan(en);
  let last = "";
  for (const action of steps) {
    if (!scopeEl.isConnected) break;
    const mic = scopeEl.querySelector(".btn.mic");
    if (!mic || mic.hidden) break;
    queue = [action];
    const n = recLog.length;
    await H.click(mic);
    await H.waitFor(() => !mic.isConnected || (!mic.classList.contains("on") && !mic.disabled && H.text(scopeEl.querySelector(".sc-result"))), 7000, "듣는 중이 풀림");
    assert.ok(recLog.length > n, "음성 인식 시작");
    if (!scopeEl.isConnected) break;
    last = H.text(scopeEl.querySelector(".sc-result"));
    assert.ok(last.length > 0, "결과나 이유가 보임");
    assert.ok(!/듣는 중/.test(H.text(mic)), "버튼이 돌아옴");
  }
  return last;
}

// 퀴즈: 회차와 시도에 따라 맞힘, 틀림, 모르겠어요
const missed = [];
function quizChoice(attempt, idx) {
  if (M === 1) return "right";
  if (M === 2) return attempt === 1 ? "wrong" : "right";
  if (M === 3) return attempt === 1 ? (idx % 2 ? "wrong" : "right") : (idx === 0 ? "wrong" : "right");
  if (M === 4) return idx < 2 ? "idk" : "right";
  return attempt === 1 ? (rand() < 0.75 ? "right" : (rand() < 0.5 ? "wrong" : "idk")) : "right";
}
async function answerQuiz(scope, how) {
  const quiz = scope.querySelector(".quiz"); const q = quiz.__q;
  if (how === "idk" && scope.querySelector(".quiz .idk")) { await H.click(scope.querySelector(".quiz .idk")); }
  else if (q.kind === "build") {
    const want = q.answer.replace(/[.,!?]/g, "").toLowerCase().split(/\s+/);
    const seq = how === "right" ? want : [...want].reverse();
    const used = new Set();
    for (const wd of seq) {
      const all = [...scope.querySelectorAll(".bank .chip")];
      const c = all.find((x, i) => !used.has(i) && !x.disabled && x.textContent.replace(/[.,!?]/g, "").toLowerCase() === wd);
      if (c) { used.add(all.indexOf(c)); await H.click(c); }
    }
    if (how !== "right" && want.length === 1) { const extra = [...scope.querySelectorAll(".bank .chip")].find(x => !x.disabled); if (extra) await H.click(extra); }
    await H.click(scope.querySelector(".quiz-body .btn.primary"));
  } else {
    const cs = [...scope.querySelectorAll(".choice")];
    const r = cs.find(c => c.dataset.v === q.answer);
    await H.click(how === "right" ? r : cs.find(c => c !== r));
  }
  await sleep(3);
  const fb = scope.querySelector(".feedback.show");
  assert.ok(fb, "답하면 결과 시트");
  const good = fb.classList.contains("good");
  if (how === "right") assert.ok(good, "맞게 고르면 초록: " + q.kind);
  else assert.ok(fb.classList.contains("bad") && /정답/.test(H.text(fb)), "틀리면 빨강과 정답: " + q.kind + " " + H.text(fb));
  if (!good && q.item) missed.push(q.item);
  await H.click(fb.querySelector(".btn")); await sleep(3);
  return good;
}

// 말하기 시험과 복습: 영어를 듣고 직접 말한다. 첫 시도가 점수.
async function answerDrill(scope, how) {
  const d = scope.querySelector(".drill"); const it = d.__d;
  assert.ok(it && it.en, "말할 문장이 있음");
  assert.ok(d.querySelector(".sc-line.hidden-text"), "정답 문장은 처음에 가려짐: " + it.en);
  if (how === "idk") await H.click(d.querySelector(".drill-skip"));
  else {
    const box = d.querySelector(".sc-type");
    if (box.hidden) await H.click([...d.querySelectorAll(".sc-actions .btn")].find(b => /타이핑/.test(b.textContent)));
    H.type(d.querySelector(".sc-type input"), how === "right" ? it.en : "zzz banana");
    box.dispatchEvent(new w.Event("submit", { cancelable: true, bubbles: true }));
    await sleep(10);
  }
  const next = d.querySelector(".drill-next");
  assert.ok(!next.disabled, "답하면 다음 버튼이 열림");
  assert.ok(!d.querySelector(".sc-line.hidden-text"), "답한 뒤에는 정답 문장이 보임");
  const good = how === "right";
  if (!good) missed.push({ type: it.type, en: it.en, srsKey: it.srsKey });
  await H.click(next); await sleep(5);
  return good;
}
const inDrill = scope => scope.querySelector(".drill") && scope.querySelector(".drill .drill-next");

// 1. 시작: 목표 고르기와 시작 방법
const targetIdx = (M - 1) % 5;
await H.click(".btn", "시작하기");
await H.click(H.$$(".target")[targetIdx]); await sleep(60);
const trackId = ["opic-im1", "opic-im2", "opic-im3", "opic-ih", "opic-al"][targetIdx];
assert.equal(app.track.id, trackId);
const tr = app.track;
let placedStages = 0;
if (M % 2 === 0) {
  await H.click(".bigchoice", "배치 시험"); await sleep(60);
  // 2회차: 1단계 문제만 맞힘, 4회차: 모두 모르겠어요
  for (let k = 0; k < 80 && !H.$(".result"); k++) {
    const q = H.$(".quiz") && H.$(".quiz").__q;
    if (!q) { await sleep(10); continue; }
    if (H.$(".feedback.show")) { await H.click(".feedback .btn"); continue; }
    const how = M === 2 ? (q.stageIdx < 1 ? "right" : "wrong") : "idk";
    if (how === "idk") { await H.click(".quiz .idk"); await sleep(3); continue; }
    await answerQuiz(H.$("#view"), how); missed.pop();
  }
  const res = H.text(H.$(".result"));
  placedStages = M === 2 ? 1 : 0;
  if (placedStages) assert.match(res, /1단계까지 건너뛰었어요/, res); else assert.match(res, /1단계부터/, res);
  assert.equal(Object.keys(st().srs).length, 0, "배치 시험 오답은 복습에 안 들어감");
  await H.click(H.$(".result .btn.primary")); await sleep(40);
} else {
  await H.click(".bigchoice", "처음부터"); await sleep(50);
}
await H.go("home"); await sleep(30);
const doneIds = tr.order.filter(id => P.isDone(st(), id));
assert.equal(doneIds.length, placedStages ? tr.stages[0].unitIds.length : 0, "배치 결과만큼 완료");
assert.equal(H.$$(".node").length, tr.order.length, "지도에 모든 과");
const uid = tr.order[doneIds.length];
assert.ok(H.$$(".node")[doneIds.length].classList.contains("current"), "다음 과가 현재");
log(`[${tag}] 목표 ${trackId}, ${M % 2 === 0 ? "배치 시험" : "처음부터"} -> ${doneIds.length}과 완료, ${doneIds.length + 1}과부터`);
xpCheck("시작");

// 2. 한 과 끝까지
const u = tr.unitsById[uid];
await H.go("unit/" + uid); await sleep(40);
if (H.$(".auto-review")) await H.click(".auto-review .btn.ghost", "나중에");
// 단어
const wordPlan = i => M === 1 ? "알아요" : M === 2 ? "헷갈려요" : M === 3 ? (i % 2 ? "헷갈려요" : "알아요") : M === 4 ? (i < 2 ? "헷갈려요" : "알아요") : (rand() < 0.3 ? "헷갈려요" : "알아요");
const confused = [];
for (let i = 0; i < u.words.length; i++) {
  if (i === 0) await speak(H.$(".step-body .speak-check") || H.$(".speak-check"), u.words[0][0]);
  const how = wordPlan(i); if (how === "헷갈려요") confused.push(u.words[i][0]);
  await H.click(".btn", how); await sleep(3);
}
await sleep(20); await H.closeCelebrations();
assert.ok(st().units[uid].steps.words, "단어 단계 완료");
for (const wd of confused) assert.ok(st().srs[S.keyOf({ type: "word", en: wd })], "헷갈린 단어는 복습에: " + wd);
// 핵심 문장
for (let i = 0; i < u.patterns.length; i++) {
  const sc = H.$(".step-body .speak-check") || H.$(".speak-check");
  const r = await speak(sc, u.patterns[i].en);
  assert.match(r, /100점|점/, "점수: " + r);
  await H.click(".btn.primary.wide"); await sleep(5);
}
await sleep(20); await H.closeCelebrations();
assert.ok(st().units[uid].steps.patterns, "핵심 문장 완료");
// 쉐도잉
for (let i = 0; i < u.dialog.length; i++) {
  await speak(H.$(".shadow-focus"), u.dialog[i][1]);
  await H.click(".shadow-focus .btn.primary", i + 1 < u.dialog.length ? "다음 줄" : "쉐도잉 끝"); await sleep(5);
}
await sleep(20); await H.closeCelebrations();
assert.ok(st().units[uid].steps.shadow, "쉐도잉 완료");
// 역할극
for (let k = 0; k < 30 && !H.byText(".btn", "역할극 끝"); k++) {
  const turn = H.$(".role-turn");
  if (!turn) { await sleep(60); continue; }
  const line = u.dialog.find(l => l[2] === H.text(turn.querySelector(".role-ko")));
  if (M === 4 && k === 0) { await H.click(H.byText(".role-turn .btn", "모르겠어요, 넘어가기")); await sleep(20); continue; }
  await speak(turn.querySelector(".speak-check") || turn, line[1]);
  await sleep(1100);
}
assert.ok(H.byText(".btn", "역할극 끝"), "역할극 끝까지");
await H.click(".btn", "역할극 끝"); await sleep(30); await H.closeCelebrations();
assert.ok(st().units[uid].steps.role, "역할극 완료");
xpCheck("역할극 뒤");
// 퀴즈: 실패하면 다시
let attempt = 0, quizFull = 0;
const quizAwards = () => awards.filter(([, why]) => /^말하기 시험/.test(why)).map(([n]) => n);
while (attempt < 3) {
  attempt++;
  let idx = 0;
  while (inDrill(H.$("#view"))) { await answerDrill(H.$("#view"), quizChoice(attempt, idx++)); }
  await sleep(10);
  const res = H.text(H.$(".result"));
  const correct = Number(res.match(/(\d+)\/8/)[1]);
  assert.equal(correct >= 6, !!H.byText(".result .btn", "다음 단계"), "6개 이상이면 통과 버튼");
  if (correct >= 6) break;
  await H.click(".btn", "다시 하기"); await sleep(10);
}
const qa = quizAwards();
assert.equal(qa.length, attempt, "시도마다 한 번 경험치");
assert.ok(qa.reduce((a, b) => a + b, 0) <= 8 * G.XP.quizPerQ + 8 * (attempt - 1), "퀴즈를 되풀이해도 정가는 8문제분까지: " + qa.join("+"));
for (const it of missed) {
  const rec = st().srs[it.srsKey || S.keyOf(it)];
  assert.ok(rec, "틀린 문제는 복습에: " + it.en);
  assert.ok(rec.due <= today(), "틀린 문제는 오늘 바로 복습");
}
await H.click(".btn", "다음 단계"); await sleep(30); await H.closeCelebrations();
assert.ok(st().units[uid].steps.quiz, "퀴즈 통과 기록");
log(`[${tag}] 과 ${uid}: 단어(헷갈림 ${confused.length}), 문장, 쉐도잉, 역할극, 말하기 시험 ${attempt}번 만에 통과 (${qa.join("+")} XP), 틀린 ${missed.length}개 복습행`);
// 과 끝 복습: 이 과에서 틀린 것을 한 번 더
if (H.$(".auto-review")) {
  const card = H.$(".auto-review");
  let n = 0;
  while (inDrill(card) && n < 20) {
    const how = M === 3 && n === 0 ? "wrong" : "right";
    const k0 = card.querySelector(".drill").__d.srsKey;
    await answerDrill(card, how); missed.pop(); n++;
    if (k0 && st().srs[k0]) {
      const rec = st().srs[k0];
      assert.equal(rec.due, addDays(today(), 1), "복습에서 맞히든 틀리든 다음 복습은 내일");
      assert.equal(rec.box, how === "right" ? 2 : 1, "맞히면 상자 2, 틀리면 1");
    }
  }
  log(`[${tag}] 과 끝 복습 ${n}개: 맞힌 건 상자 2, 틀린 건 상자 1, 둘 다 내일 다시`);
  await H.click(card.querySelector(".btn.primary")); await sleep(30);
}
// 내 답변
const inputs = H.$$(".fields input");
inputs.forEach((x, k) => H.type(x, ["Minho", "Busan", "a nurse", "tea", "jazz", "weekends"][k] || "fun"));
await H.click(".btn", "답변 저장하고 말해 보기"); await sleep(10);
assert.ok(st().scripts[uid], "답변 저장");
await speak(H.$(".step .speak-check") || H.$(".speak-check"), st().scripts[uid].text);
await H.click(".btn", "이 과 끝내기"); await sleep(50);
assert.ok(H.$(".celebrate"), "과 완료 축하");
assert.ok(app.sfx.played.includes("complete"), "축하 소리");
await H.closeCelebrations();
assert.ok(P.isDone(st(), uid), "과 완료");
await H.go("home"); await sleep(20);
const nodes = H.$$(".node"); const pos = tr.order.indexOf(uid);
assert.ok(nodes[pos].classList.contains("done") && nodes[pos + 1].classList.contains("current"), "다음 과 열림");
xpCheck("과 끝");
log(`[${tag}] 과 완료, 다음 과 열림, 경험치 ${G.totalXp(st())}, 연속 ${G.streak(st(), today())}일, 효과음 ${new Set(app.sfx.played).size}종`);

// 3. 복습 시험
await H.go("practice"); await H.go("review"); await sleep(20);
const due0 = S.counts(st(), today()).due;
if (H.$(".drill")) {
  let n = 0;
  while (inDrill(H.$("#view")) && n < 20) {
    const k0 = H.$(".drill").__d.srsKey; const how = M === 1 || n > 0 ? "right" : "wrong";
    await answerDrill(H.$("#view"), how); missed.pop(); n++;
    if (k0) assert.equal(st().srs[k0].due, addDays(today(), 1), "복습한 건 내일로");
  }
  await sleep(10);
  assert.equal(S.counts(st(), today()).due, Math.max(0, due0 - n), "오늘 복습 남은 수");
  log(`[${tag}] 복습 ${n}개 (오늘 할 것 ${due0}개), 끝나면 오늘 남은 복습 ${S.counts(st(), today()).due}개`);
} else {
  assert.equal(due0, 0); assert.match(H.text(H.$("#view")), /오늘 복습할 게 없어요/);
  log(`[${tag}] 복습: 오늘 할 복습 없음 안내`);
}
xpCheck("복습 뒤");

// 4. 듣기 훈련: 소리 파일 재생, 회차마다 맞힘과 틀림 섞기
const { audioFile } = await import(ROOT + "js/platform/audio-key.js");
if (app.speaker.ready) await app.speaker.ready;
await H.go("listen"); await sleep(20);
const speed = ["보통", "원어민", "빠르게"][M % 3];
const fresh = M % 2 === 0; // 짝수 회차는 수업에 없는 처음 듣는 문장
if (fresh) { await H.click(".listen-src button", "처음 듣는 문장"); await sleep(10); }
await H.click(".listen-speed button", speed);
const heardLines = fresh ? app.extras.listening.items.map(x => ["A", x.en, x.ko])
  : tr.order.filter(id => P.isUnlocked(st(), tr.order, id)).flatMap(id => tr.unitsById[id].dialog);
let lr = 0, ln = 0, fileN = 0;
while (H.$(".big-play") && ln < 12) {
  ln++;
  const m0 = world.media.plays.length, s0 = world.spoken.length;
  await H.click(".big-play");
  await H.waitFor(() => world.media.plays.length > m0 || world.spoken.length > s0, 3000, "듣기 소리 재생");
  const src = world.media.plays.length > m0 ? world.media.plays.at(-1) : null;
  if (src) fileN++;
  if (src) assert.equal(src.includes("/fast/"), speed !== "보통", `원어민 속도는 빠르게 읽은 파일로: ${speed} ${src}`);
  const line = src ? heardLines.find(l => src.endsWith(audioFile(l[1]) + ".mp3")) : heardLines.find(l => l[1] === world.spoken.at(-1));
  assert.ok(line, (fresh ? "들린 소리가 처음 듣는 문장: " : "들린 소리가 배운 대화 문장: ") + src);
  const cs = H.$$(".choice");
  const right = cs.find(c => c.textContent === line[2]);
  assert.ok(right, "보기 안에 정답");
  const want = M === 2 ? ln % 2 === 0 : M === 4 ? ln > 1 : M === 5 ? rand() < 0.7 : true;
  const pick = want ? right : cs.find(c => c !== right);
  await H.click(pick);
  assert.equal(pick.classList.contains("right"), want, "고른 대로 맞힘/틀림 표시");
  assert.ok(right.classList.contains("right"), "정답 표시");
  if (want) lr++;
  assert.ok(H.$(".speak-check"), "답한 뒤 영어 확인과 따라 말하기");
  await H.click(".btn", "다음"); await sleep(3);
}
assert.ok(ln >= 1 && fileN === ln, `모든 문제가 소리 파일로 재생: ${fileN}/${ln}`);
assert.match(H.text(H.$("#view")), new RegExp(`${lr}/${ln}`), "듣기 점수");
log(`[${tag}] 듣기 훈련(${fresh ? "처음 듣는 문장" : "수업 대화"}, ${speed}) ${ln}문제 모두 소리 파일로 재생, ${lr}/${ln} 맞힘`);
xpCheck("듣기 뒤");

// 5. 상황 롤플레이
await H.go("roleplay"); await sleep(10);
const rps = H.$$(".list-item"); const rpId = rps[(M * 4 + 1) % rps.length].getAttribute("href").split("/")[1];
const rp = app.extras.roleplays.items.find(x => x.id === rpId);
await H.go("roleplay/" + rpId); await sleep(20);
if (M % 2 === 1) await H.click(".rp-speed button", "상대 말 원어민");
{ const m0 = world.media.plays.length;
  await H.waitFor(() => H.$(".chat-log .bubble.ai"), 3000, "상대 첫 말");
  const b = H.$(".chat-log .bubble.ai"); const t = b.querySelector(".rp-text");
  assert.ok(t && t.hidden, "상대 말 글자는 처음에 숨김");
  await H.click(b.querySelector(".ko-peek")); assert.ok(!t.hidden && H.text(t).includes(rp.script[0][1]), "글자 보기 누르면 영어와 뜻");
  assert.ok(world.media.plays.length >= m0); }
for (let k = 0; k < 30 && !H.byText(".card", "대본을 끝까지"); k++) {
  const turn = H.$(".role-turn");
  if (!turn) { await sleep(60); continue; }
  const line = rp.script.find(l => l[2] === H.text(turn.querySelector(".role-ko")) && l[0] !== "A");
  await speak(turn.querySelector(".speak-check") || turn, line[1]); await sleep(900);
}
assert.ok(H.byText(".card", "대본을 끝까지"), "롤플레이 완주: " + rp.title);
log(`[${tag}] 롤플레이 ${rp.title} 완주`);

// 6. 한국어 -> 영어: 마이크와 타이핑
await H.go("k2e"); await sleep(20);
const ta = H.$("textarea"); const km = H.$(".mic-sm");
queue = [{ text: ["주말에 뭐 했어요", "화장실이 어디예요", "커피 좋아해요", "이거 얼마예요", "다시 말해 주세요"][M - 1] }];
await H.click(km); await H.waitFor(() => !km.classList.contains("on"), 3000, "한국어 마이크 꺼짐");
assert.ok(ta.value.length > 0, "들은 한국어가 칸에");
const k2eBefore = awards.filter(([, why]) => why === "").length;
await H.click(".btn", "영어로 바꾸기"); await sleep(30);
assert.ok(H.$$(".speak-check").length >= 1 && /[A-Za-z]{3,}/.test(H.text(H.$(".page"))), "영어 문장이 보임");
await speak(H.$$(".page .speak-check")[0], H.text(H.$$(".page .speak-check")[0].closest(".card") || H.$(".page")).match(/[A-Z][A-Za-z ,'?.!]+/)[0]);
log(`[${tag}] 한국어 -> 영어: "${ta.value}" -> 영어 문장 ${H.$$(".page .speak-check").length}개, 바로 따라 말하기`);

// 7. 오늘의 표현: 처음 한 번만 경험치
await H.go("daily"); await sleep(20);
const dEn = H.text(H.$(".daily-en"));
const dBefore = awards.filter(([, w]) => w === "오늘의 표현").length;
await speak(H.$(".page > .speak-check"), dEn, { plan: [{ text: dEn }] });
await speak(H.$(".page > .speak-check"), dEn, { plan: [{ text: dEn }] });
assert.equal(awards.filter(([, w]) => w === "오늘의 표현").length, dBefore + 1, "오늘의 표현 경험치는 하루 한 번");
// 단어 팝업
const wspan = H.$$(".dialog .w").find(s => /^[A-Za-z]{3,}$/.test(s.textContent.trim()));
await H.click(wspan); await sleep(10);
assert.ok(H.$(".wpop") && H.text(H.$(".wpop .wp-word")) === wspan.textContent.trim(), "단어 팝업");
await H.click(".wp-x");
log(`[${tag}] 오늘의 표현 "${dEn}" 경험치 하루 한 번, 단어 팝업 "${wspan.textContent.trim()}"`);

// 8. 나만의 답변: 같은 답변 다시 저장해도 경험치는 한 번
await H.go("profile"); await sleep(10);
const form = H.$("form.form");
const vals = { name: "Minho", city: ["Seoul", "Busan", "Incheon", "Daegu", "Gwangju"][M - 1], job: "a student", hobby: "hiking", food: "bibimbap", weekend: "read books", home: "a small apartment", family: "my sister", music: "jazz", place: "a lake" };
for (const el of form.elements) if (el.name) el.value = vals[el.name] || "something";
await H.click(".btn", "내 답변 만들기"); await sleep(20);
const ans = H.$$(".answer"); assert.ok(ans.length >= 3);
const saveBtn = [...ans[0].querySelectorAll(".btn")].find(b => b.textContent.includes("외울 답변"));
const svBefore = awards.filter(([, w]) => w === "내 답변 저장").length;
await H.click(saveBtn); await H.click(saveBtn); await H.click(saveBtn);
assert.equal(awards.filter(([, w]) => w === "내 답변 저장").length, svBefore + 1, "같은 답변 반복 저장은 경험치 한 번");
await speak(ans[0].querySelector(".speak-check"), H.text(ans[0].querySelector(".answer-text")));
assert.ok(!JSON.stringify(st()).includes(vals.city) || Object.keys(st().scripts).some(k => k.startsWith("my-")), "내 정보 따로");
log(`[${tag}] 나만의 답변 ${ans.length}개, 반복 저장해도 경험치 한 번`);

// 9. 내 녹음: 두 번 녹음하면 처음과 최근 비교
await H.go("unit/" + uid); await sleep(30);
if (H.$(".auto-review")) await H.click(".auto-review .btn.ghost", "나중에");
await H.click(H.byText(".stepper .st", "핵심 문장")); await sleep(20);
const pScope = () => H.$(".step-body .speak-check") || H.$(".speak-check");
const recEn = H.text(pScope().querySelector(".sc-line") || pScope()).trim();
const recBtn = () => pScope().querySelector('[aria-label="내 목소리 녹음"]');
assert.ok(recBtn(), "녹음 버튼");
for (let t = 0; t < 2 + (M % 2); t++) {
  await H.click(recBtn()); await sleep(10);
  assert.ok(recBtn().classList.contains("on"), "녹음 중 표시");
  await H.click(recBtn()); await H.waitFor(() => pScope().querySelector(".mine"), 2000, "내 녹음 다시 듣기");
}
await H.go("recordings"); await H.waitFor(() => H.$(".card.rec"), 2000, "녹음 목록");
assert.ok(H.byText(".card.rec button", "처음") && H.byText(".card.rec button", "최근"), "처음과 최근 녹음");
const rp0 = world.media.plays.length;
await H.click(H.byText(".card.rec button", "처음")); await H.click(H.byText(".card.rec button", "최근"));
assert.equal(world.media.plays.length, rp0 + 2, "두 녹음 재생");
log(`[${tag}] 내 녹음 ${2 + (M % 2)}번 -> 녹음 비교에 처음과 최근, 둘 다 재생`);

// 10. 오픽 모의고사: 회차마다 다른 길이의 답
const BODY = "Well, to begin with, I live in a small apartment with my family. Every morning I usually drink coffee and read the news. Last weekend I went hiking with my friends, and although it rained, we had a great time. However, I was really tired after that. In the future, I want to travel more because I love meeting new people.";
const answerFor = k => M === 1 ? BODY + " " + BODY : M === 2 ? "I like it." : M === 3 ? (k % 2 ? BODY : "Yes. It is good.") : M === 4 ? "" : (rand() < 0.5 ? BODY : "I don't know. Sorry.");
await H.go("mock"); await sleep(20);
const chips = H.$$(".mock .chips .chip");
for (const c of chips.slice(0, 3 + (M % 3))) await H.click(c);
const lvlBtns = H.$$(".mock .seg button"); if (lvlBtns.length) await H.click(lvlBtns[M % lvlBtns.length]);
const mocks0 = st().mocks.length;
await H.click(".btn", "시험 시작"); await sleep(20);
for (let k = 0; k < 15; k++) {
  assert.match(H.text(H.$(".quiz-top")), new RegExp(`${k + 1}/15`));
  if (k === 0 && M === 3) { queue = [{ text: "I live in Busan" }]; await H.click(".mock .btn.mic"); await sleep(40); await H.click(".mock .btn.mic"); await sleep(20); assert.match(H.$("textarea.answer-box").value, /Busan/); }
  const box = H.$("textarea.answer-box");
  if (!(k === 0 && M === 3)) { box.value = answerFor(k); box.dispatchEvent(new w.Event("input", { bubbles: true })); }
  await H.click(".mock .btn.primary");
}
await sleep(30); await H.closeCelebrations();
const grade = H.text(H.$(".grade-big"));
assert.ok(["NL", "NM", "NH", "IL", "IM1", "IM2", "IM3", "IH", "AL"].includes(grade), "예상 등급: " + grade);
assert.equal(st().mocks.length, mocks0 + 1, "모의고사 기록");
assert.equal(H.$$(".per-row").length, 15, "문항별 결과 15개");
assert.match(H.text(H.$("#view")), /연습용 추정/);
if (M === 4) assert.ok(["NL", "NM", "NH"].includes(grade), "빈 답이면 가장 낮은 등급대: " + grade);
if (M === 2) assert.ok(G.levelOf && ["NL", "NM", "NH", "IL", "IM1"].includes(grade), "아주 짧은 답이면 낮은 등급: " + grade);
log(`[${tag}] 모의고사 15문항 -> 예상 ${grade}`);
xpCheck("모의고사 뒤");

// 11. 목표 중간에 바꾸기: 올렸다 내렸다 해도 진도 그대로
const doneNow = tr.order.filter(id => P.isDone(st(), id));
const other = (targetIdx + 2) % 5;
await H.go("start"); await sleep(20); await H.click(H.$$(".target")[other]); await sleep(60);
if (H.byText(".bigchoice", "이어 하기")) await H.click(".bigchoice", "이어 하기"); else await H.click(".bigchoice", "처음부터");
await sleep(30);
await H.go("start"); await sleep(20); await H.click(H.$$(".target")[targetIdx]); await sleep(60);
await H.click(".bigchoice", "이어 하기"); await sleep(30);
assert.equal(app.track.id, trackId, "원래 목표로");
assert.deepEqual(tr.order.filter(id => P.isDone(st(), id)), doneNow, "목표를 바꿔도 완료한 과 그대로");
log(`[${tag}] 목표 바꿨다 돌아와도 완료 ${doneNow.length}과 그대로`);

// 12. 건너뛰기 시험: 다음 단계. 실패하면 다시, 반복 경험치는 제한
const cpIdx = tr.stages.findIndex((_, k) => P.canTakeCheckpoint(st(), tr.stages, k));
assert.ok(cpIdx >= 0, "지금 단계의 건너뛰기 시험이 열림");
assert.equal(tr.stages.filter((_, k) => P.canTakeCheckpoint(st(), tr.stages, k)).length, 1, "건너뛰기 시험은 지금 단계 하나만");
const nextStage = tr.stages[cpIdx];
await H.go("home"); await sleep(10);
assert.ok(H.$(`a.skip-link[href="#checkpoint/${nextStage.id}"]`), "지도에 건너뛰기 링크");
if (tr.stages[cpIdx + 1]) { await H.go("checkpoint/" + tr.stages[cpIdx + 1].id); await sleep(10); assert.match(H.text(H.$("#view")), /아직 볼 수 없는 시험/, "다음 단계 시험은 잠김"); }
let cpTries = 0, passed = false;
while (cpTries < 3 && !passed) {
  cpTries++;
  await H.go("home"); await H.go("checkpoint/" + nextStage.id); await sleep(20);
  await H.click(".btn", "시험 시작"); await sleep(20);
  let idx = 0;
  while (H.$(".quiz") && H.$(".quiz-body")) { const c = quizChoice(cpTries, idx++); await answerQuiz(H.$("#view"), c === "idk" && idx > 2 ? "right" : c); }
  await sleep(30);
  passed = /합격/.test(H.text(H.$("#view"))) && !/불합격/.test(H.text(H.$("#view")));
  await H.closeCelebrations();
}
const cpX = awards.filter(([, w]) => w === "건너뛰기 시험").map(([n]) => n);
const cpTotal = cpX.reduce((a, b) => a + b, 0);
const cpQ = 12;
assert.ok(cpTotal <= cpQ * G.XP.checkpointPerQ + cpQ * (cpTries - 1), "건너뛰기 시험 반복 경험치 제한: " + cpX.join("+"));
if (passed) assert.ok(nextStage.unitIds.every(id => P.isDone(st(), id)), "합격하면 그 단계 과 모두 완료");
log(`[${tag}] 건너뛰기 시험 ${nextStage.title}: ${cpTries}번, ${passed ? "합격" : "불합격"} (${cpX.join("+")} XP)`);
xpCheck("건너뛰기 뒤");

// 13. 나 탭: 효과음 끄고 켜기, 버전, 마이크 점검
await H.go("me"); await sleep(20);
const me = H.text(H.$("#view"));
assert.match(me, /레벨|Lv/); assert.match(me, /배지/); assert.match(me, /업데이트/);
const sfxSw = H.$$(".switch").find(b => H.text(b.closest(".row") || b.parentElement).includes("효과음"));
await H.click(sfxSw); assert.equal(st().settings.sfx, false); await H.click(sfxSw); assert.equal(st().settings.sfx, true);
await H.go("miccheck"); await sleep(20);
assert.match(H.text(H.$("#view")), /음성 인식 기능\s*있음/);
queue = [{ text: "hello my name is Minho" }];
await H.click(".mic-check .sr-test"); await sleep(60);
await H.waitFor(() => /들린 말/.test(H.text(H.$("#view"))), 3000, "마이크 점검 결과");
log(`[${tag}] 나 탭: 레벨, 배지, 업데이트, 효과음 스위치, 마이크 점검`);

// 14. 다시 열기: 같은 기기 저장으로 새로 부팅하면 진도가 그대로
const saved = w.localStorage.getItem("malmun.progress.v1");
const before = JSON.parse(saved);
const world2 = await makeWorld({ storage: { "malmun.progress.v1": saved, "malmun.profile.v1": w.localStorage.getItem("malmun.profile.v1") || "{}" }, say: () => "" });
const app2 = new (await import(ROOT + "js/app.js")).App(world2.w.document.getElementById("app"));
await app2.boot(); await sleep(50);
assert.equal(G.totalXp(app2.store.state), G.totalXp(before), "다시 열어도 경험치 같음");
assert.deepEqual(Object.keys(app2.store.state.units).filter(id => P.isDone(app2.store.state, id)).sort(), Object.keys(before.units).filter(id => P.isDone(before, id)).sort(), "완료한 과 같음");
assert.deepEqual(Object.keys(app2.store.state.srs).sort(), Object.keys(before.srs).sort(), "복습 목록 같음");
assert.equal(app2.track.id, trackId, "목표 같음");
assert.ok(world2.w.location.hash === "#home" || world2.w.location.hash === "", "바로 학습 지도로: " + world2.w.location.hash);
log(`[${tag}] 다시 열기: 경험치 ${G.totalXp(before)}, 완료 과, 복습 ${Object.keys(before.srs).length}개, 목표 그대로`);

// 15. 날짜 넘기기: 다음 날, 하루 빠짐, 이틀 빠짐과 보호권
const plan = { 1: [0, 0], 2: [1, 1], 3: [1, 0], 4: [2, 2], 5: [2, 1] }[M];
const [gap, fz] = plan;
const t0 = today();
assert.ok(G.goalMet(before, t0), "첫날 목표 채움");
const st3 = { ...before, freezes: fz };
const day = addDays(t0, 1 + gap);
const world3 = await makeWorld({ storage: { "malmun.progress.v1": JSON.stringify(st3) }, say: () => "" });
const { App: App3 } = await import(ROOT + "js/app.js");
const app3 = new App3(world3.w.document.getElementById("app"));
app3.today = () => day;
await app3.boot(); await sleep(700);
const s3 = app3.store.state;
const keeps = gap === 0 || gap <= fz;
const usedN = gap > 0 && gap <= fz ? gap : 0;
assert.equal(s3.freezes, fz - usedN, "보호권은 빠진 날만큼만, 모자라면 하나도 안 씀");
assert.equal(G.streak(s3, day), keeps ? 1 + gap : 0, "연속 기록");
assert.equal(!!world3.w.document.querySelector(".celebrate") && /보호권/.test(world3.w.document.querySelector(".celebrate").textContent), usedN > 0, "보호권 썼을 때만 알림");
const top = world3.w.document.querySelector('[title="연속 학습일"]');
assert.equal(top.textContent.trim(), String(keeps ? 1 + gap : 0), "위쪽 연속 기록 숫자");
assert.equal(world3.w.document.querySelector('[title="보호권"]').textContent.trim(), String(fz - usedN), "위쪽 보호권 숫자");
// 새 날 목표 채우면 하나 늘어남
for (let k = 0; k < 6; k++) app3.award(10, "테스트");
await sleep(20);
assert.equal(G.streak(app3.store.state, day), keeps ? 2 + gap : 1, "새 날 목표 채우면 연속 +1");
assert.equal(G.todayXp(app3.store.state, day), 60, "새 날 경험치는 따로");
world3.w.location.hash = "#me"; await sleep(30);
const wk = world3.w.document.querySelector(".card.week");
const metExpected = 2 + (usedN);
assert.match(wk.textContent, new RegExp(`목표 달성 ${metExpected}/7일`), "이번 주 목표 달성 일수: " + wk.textContent.slice(0, 80));
assert.equal(wk.querySelectorAll(".wb.fz").length, usedN, "보호권으로 지킨 날 표시");
log(`[${tag}] ${gap ? gap + "일 빠지고" : "다음 날"} 보호권 ${fz}개 -> ${usedN ? usedN + "개 써서 연속 유지" : keeps ? "그대로 이어짐" : "끊김, 보호권 안 씀"}, 연속 ${G.streak(app3.store.state, day)}일, 이번 주 ${metExpected}/7일`);
const bad3 = world3.errors.filter(e => !/Not implemented|serviceWorker|sw\.js/.test(e));
assert.deepEqual(bad3, [], "다음 날 화면 콘솔 오류 없음");

const bad = errors.filter(e => !/Not implemented|serviceWorker|sw\.js/.test(e));
assert.deepEqual(bad, [], "콘솔 오류 없음");
console.log(`시나리오 10 통과 (회차 ${M}: ${tag})`);
process.exit(0);
