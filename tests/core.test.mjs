import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compare, tokens, PASS } from "../js/core/match.js";
import { addDays } from "../js/core/dates.js";
import * as P from "../js/core/progress.js";
import * as G from "../js/core/game.js";
import * as S from "../js/core/srs.js";
import * as Q from "../js/core/quiz.js";
import * as O from "../js/core/opic.js";
import { ContentRepository, validateAll } from "../js/core/content.js";

const root = new URL("../", import.meta.url);
const readJson = p => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const repo = () => new ContentRepository(async p => readJson(p));

test("문장 비교: 축약형, 숫자, 대소문자, 문장부호를 같게 본다", () => {
  assert.equal(compare("I'm 27 years old.", "i am twenty seven years old").score < 1, true); // 27 vs 20 7
  assert.equal(compare("I'm good. Thank you.", "I am good thank you").score, 1);
  assert.equal(compare("It's 3 o'clock.", "it is three o'clock").score, 1);
  assert.deepEqual(tokens("Don't"), ["do", "not"]);
});

test("문장 비교: 빠진 단어를 표시하고 점수가 내려간다", () => {
  const r = compare("I go to work at 9.", "I go to at 9");
  assert.deepEqual(r.missed, ["work"]);
  assert.ok(r.score >= PASS && r.score < 1);
  const bad = compare("I live with my family.", "hello");
  assert.ok(bad.score < 0.3);
  assert.equal(compare("Hello", "").score, 0);
});

test("잠금 해제: 첫 과만 열리고 앞 과를 끝내야 다음 과가 열린다", () => {
  const s = P.emptyState();
  const order = ["a", "b", "c"];
  assert.ok(P.isUnlocked(s, order, "a"));
  assert.ok(!P.isUnlocked(s, order, "b"));
  P.unitRec(s, "a").done = true;
  assert.ok(P.isUnlocked(s, order, "b"));
  assert.ok(!P.isUnlocked(s, order, "c"));
  assert.equal(P.nextUnit(s, order), "b");
});

test("단계 안에서는 앞 단계를 끝내야 다음 단계가 열린다", () => {
  const s = P.emptyState();
  assert.ok(P.stepUnlocked(s, "a", "words"));
  assert.ok(!P.stepUnlocked(s, "a", "patterns"));
  P.unitRec(s, "a").steps.words = 1;
  assert.ok(P.stepUnlocked(s, "a", "patterns"));
  assert.ok(!P.stepUnlocked(s, "a", "ai"));
  P.unitRec(s, "a").done = true;
  assert.ok(P.stepUnlocked(s, "a", "answer"));
  assert.ok(P.stepUnlocked(s, "a", "ai"));
});

test("새 과를 중간에 추가해도 기존 진도가 유지되고 새 과가 자연스럽게 열린다", () => {
  const s = P.emptyState();
  ["a", "b"].forEach(id => (P.unitRec(s, id).done = true));
  const newOrder = ["a", "a2", "b", "c"];
  assert.ok(P.isDone(s, "a") && P.isDone(s, "b"));
  assert.ok(P.isUnlocked(s, newOrder, "a2"));
  assert.ok(P.isUnlocked(s, newOrder, "c"));
  assert.equal(P.nextUnit(s, newOrder), "a2");
});

test("건너뛰기 시험: 통과하면 단계 전체가 끝난 것으로, 다음 단계는 앞 단계를 끝내야 볼 수 있다", () => {
  const s = P.emptyState();
  const stages = [{ unitIds: ["a", "b"] }, { unitIds: ["c", "d"] }];
  assert.ok(P.canTakeCheckpoint(s, stages, 0));
  assert.ok(!P.canTakeCheckpoint(s, stages, 1));
  P.skipStage(s, ["a", "b"]);
  assert.ok(P.stageProgress(s, ["a", "b"]).cleared);
  assert.ok(!P.canTakeCheckpoint(s, stages, 0));
  assert.ok(P.canTakeCheckpoint(s, stages, 1));
  assert.ok(P.isUnlocked(s, ["a", "b", "c", "d"], "c"));
});

test("경험치와 레벨, 하루 목표", () => {
  const s = P.emptyState();
  const d = "2026-12-13";
  let ev = G.addXp(s, 40, d);
  assert.ok(!ev.goalJustMet);
  ev = G.addXp(s, 70, d);
  assert.ok(ev.goalJustMet);
  assert.equal(ev.levelUp, 2);
  assert.equal(G.levelOf(110).level, 2);
  assert.equal(G.levelOf(300).level, 3);
});

test("스트릭: 오늘 아직 안 했어도 어제까지 이어지면 유지, 하루 빠지면 끊김", () => {
  const s = P.emptyState();
  const t = "2026-12-13";
  for (let i = 1; i <= 3; i++) s.days[addDays(t, -i)] = 60;
  assert.equal(G.streak(s, t), 3);
  s.days[t] = 60;
  assert.equal(G.streak(s, t), 4);
  delete s.days[addDays(t, -2)];
  assert.equal(G.streak(s, t), 2);
});

test("보호권: 빠진 날을 가진 개수만큼 메우고, 모자라면 하나도 안 쓴다", () => {
  const s = P.emptyState();
  const t = "2026-12-13";
  s.days[addDays(t, -3)] = 60; s.days[addDays(t, -2)] = 60;
  s.freezes = 1;
  assert.ok(G.applyFreeze(s, t));
  assert.equal(s.freezes, 0);
  assert.equal(G.streak(s, t), 3);
  assert.ok(!G.applyFreeze(s, t));
  const s2 = P.emptyState();
  s2.days[addDays(t, -3)] = 60; s2.freezes = 1;
  assert.ok(!G.applyFreeze(s2, t));
  assert.equal(s2.freezes, 1);
  s2.freezes = 2;
  assert.equal(G.applyFreeze(s2, t), 2);
  assert.equal(s2.freezes, 0);
  assert.equal(G.streak(s2, t), 3);
  const s3 = P.emptyState(); s3.freezes = 2; // 기록이 없으면 지킬 연속도 없다
  assert.equal(G.applyFreeze(s3, t), 0);
});

test("하루 목표를 올려도 지난날 연속 기록은 그대로", () => {
  const s = P.emptyState();
  const t = "2026-12-13";
  for (let i = 0; i < 3; i++) G.addXp(s, 50, addDays(t, -i));
  assert.equal(G.streak(s, t), 3);
  G.setGoal(s, 120, t);
  assert.equal(G.streak(s, t), 2, "오늘만 새 목표(120)로 보고 어제까지는 50 그대로");
  G.addXp(s, 70, t);
  assert.equal(G.streak(s, t), 3);
});

test("복습에서 또 틀린 항목은 내일 다시 나온다", () => {
  const s = P.emptyState(); const t = "2026-12-13";
  const k = S.addMiss(s, { type: "word", en: "apple", ko: "사과" }, t);
  assert.equal(S.dueItems(s, t).length, 1);
  S.markResult(s, k, false, t);
  assert.equal(S.dueItems(s, t).length, 0);
  assert.equal(S.dueItems(s, addDays(t, 1)).length, 1);
});

test("기기 두 대를 합쳐도 보호권을 두 번 쓰지 않는다", () => {
  const t = "2026-12-13";
  const a = P.emptyState(), b = P.emptyState();
  a.freezes = 1; b.freezes = 1;
  a.days[addDays(t, -3)] = b.days[addDays(t, -3)] = 60;
  a.days[addDays(t, -2)] = b.days[addDays(t, -2)] = 60;
  G.applyFreeze(a, t); // a에서 어제를 보호권으로 메움
  const m = P.merge(a, b);
  assert.equal(m.freezes, 0);
  assert.ok(m.frozen[addDays(t, -1)]);
});

test("보호권: 7일 연속 달성 때 한 번만 받고 최대 2개", () => {
  const s = P.emptyState();
  const t = "2026-12-13";
  for (let i = 1; i <= 6; i++) s.days[addDays(t, -i)] = 60;
  const ev = G.addXp(s, 60, t);
  assert.ok(ev.freezeEarned);
  assert.equal(s.freezes, 1);
  G.addXp(s, 10, t);
  assert.equal(s.freezes, 1);
  G.earnStageFreeze(s, "x"); G.earnStageFreeze(s, "y");
  assert.equal(s.freezes, G.MAX_FREEZES);
});

test("복습 큐: 틀리면 오늘, 맞히면 간격이 늘고, 다 외우면 빠진다", () => {
  const s = P.emptyState();
  const t = "2026-12-13";
  const k = S.addMiss(s, { type: "word", en: "Busy", ko: "바쁜" }, t);
  assert.equal(S.dueItems(s, t).length, 1);
  S.markResult(s, k, true, t);
  assert.equal(s.srs[k].box, 2);
  assert.equal(s.srs[k].due, addDays(t, 1));
  S.markResult(s, k, true, t);
  assert.equal(s.srs[k].due, addDays(t, 3));
  assert.equal(S.dueItems(s, t).length, 0);
  S.markResult(s, k, false, t);
  assert.equal(s.srs[k].box, 1);
  for (let i = 0; i < 6; i++) S.markResult(s, k, true, t);
  assert.ok(S.isMastered(s.srs[k]));
  assert.equal(S.counts(s, "2030-01-01").due, 0);
  assert.equal(S.keyOf({ type: "word", en: " busy" }), k);
});

test("기록 합치기: 두 기기의 진도를 잃지 않는다", () => {
  const a = P.emptyState(), b = P.emptyState();
  a.days["2026-12-12"] = 50; b.days["2026-12-12"] = 30; b.days["2026-12-13"] = 20;
  P.unitRec(a, "u1").done = true; P.unitRec(a, "u1").stars = 2;
  P.unitRec(b, "u1").stars = 3; P.unitRec(b, "u1").steps.words = 1;
  P.unitRec(b, "u2").steps.words = 1;
  a.scripts.u1 = { text: "old", t: 1 }; b.scripts.u1 = { text: "new", t: 2 };
  b.settings = { ...b.settings, goal: 100, t: 5 };
  const m = P.merge(a, b);
  assert.equal(m.days["2026-12-12"], 50);
  assert.equal(m.days["2026-12-13"], 20);
  assert.ok(m.units.u1.done);
  assert.equal(m.units.u1.stars, 3);
  assert.ok(m.units.u2.steps.words);
  assert.equal(m.scripts.u1.text, "new");
  assert.equal(m.settings.goal, 100);
  assert.deepEqual(P.merge(m, m).days, m.days);
});

test("옛 기록이나 깨진 값도 안전하게 읽는다", () => {
  const s = P.normalize({ days: { "2026-01-01": 5 }, settings: { goal: 30 } });
  assert.equal(s.settings.rate, 1);
  assert.equal(s.settings.goal, 30);
  assert.deepEqual(P.normalize(null).units, {});
  assert.deepEqual(P.normalize("x").days, {});
});

test("콘텐츠 전체 검사: 형식, 중복 id, 참조", async () => {
  const index = readJson("content/index.json");
  const tracks = {}, packs = {};
  for (const t of index.tracks.filter(t => t.status === "open")) {
    tracks[t.file] = readJson(`content/${t.file}`);
    for (const st of tracks[t.file].stages) packs[st.pack] = readJson(`content/${st.pack}`);
  }
  assert.deepEqual(index.tracks.map(t => t.target), ["IM1", "IM2", "IM3", "IH", "AL"]);
  const extras = {};
  for (const [k, p] of Object.entries(index.extras)) extras[k] = readJson(`content/${p}`);
  const errs = validateAll({ index, tracks, packs, extras });
  assert.deepEqual(errs, []);
});

test("코스 불러오기: 목표별 과 수, 순서, 모르는 코스는 기본 코스로", async () => {
  const counts = { "opic-im1": 18, "opic-im2": 24, "opic-im3": 36, "opic-ih": 54, "opic-al": 72 };
  for (const [id, n] of Object.entries(counts)) {
    const tr = await repo().track(id);
    assert.equal(tr.id, id);
    assert.equal(tr.order.length, n, id);
    assert.equal(tr.order[0], "im3-01");
  }
  const tr = await repo().track("opic-im3");
  assert.equal(tr.unitsById["im3-36"].stageId, "s6");
  const fallback = await repo().track("nope");
  assert.equal(fallback.id, "opic-im3");
});

test("모든 과에서 퀴즈 8문제가 만들어지고 정답이 보기 안에 있다", async () => {
  const tr = await repo().track("opic-al");
  for (const id of tr.order) {
    const u = tr.unitsById[id];
    for (const seed of [1, 7, 99]) {
      const qs = Q.unitQuiz(u, tr.allWords, seed, { canListen: seed !== 7 });
      assert.equal(qs.length, 8, id);
      for (const q of qs) {
        if (q.choices) assert.ok(q.choices.includes(q.answer), `${id} ${q.kind} ${q.answer}`);
        if (q.choices) assert.equal(new Set(q.choices).size, q.choices.length, `${id} 보기 중복`);
        if (q.kind === "build") {
          const need = q.answer.split(" ");
          const pool = q.chips.slice();
          for (const w of need) { const i = pool.indexOf(w); assert.ok(i >= 0, `${id} 조각 없음 ${w}`); pool.splice(i, 1); }
          assert.ok(Q.isCorrect(q, need.join(" ")));
        }
      }
    }
  }
});

test("건너뛰기 시험과 복습 시험 문제", async () => {
  const tr = await repo().track("opic-al");
  for (const st of tr.stages) {
    const qs = Q.checkpointQuiz(st.unitIds.map(id => tr.unitsById[id]), tr.allWords, 3);
    assert.equal(qs.length, 12);
  }
  const s = P.emptyState();
  S.addMiss(s, { type: "word", en: "busy", ko: "바쁜" }, "2026-12-13");
  S.addMiss(s, { type: "sentence", en: "I am happy.", ko: "저는 행복해요." }, "2026-12-13");
  const rq = Q.reviewQuiz(S.dueItems(s, "2026-12-13"), tr.allWords, 5);
  assert.equal(rq.length, 2);
  assert.ok(rq.every(q => q.srsKey));
});

test("오픽 모의고사: 15문항, 자기소개로 시작, 목표가 높으면 고난도 문항", async () => {
  const mock = readJson("content/packs/opic-mock.json");
  for (const seed of [1, 2, 3, 4, 5]) {
    const qs = O.buildMock(mock, seed);
    assert.equal(qs.length, 15);
    assert.equal(qs[0].type, "intro");
    assert.ok(qs.some(q => q.type === "roleplay-ask"));
    const hard = O.buildMock(mock, seed, "AL");
    assert.equal(hard.length, 15);
    const hardQs = mock.sets.find(s => s.slot === "advanced-hard").items.map(x => x.q);
    assert.ok(hard.slice(-2).every(q => hardQs.includes(q.q)));
  }
});

const IM2_A = "I live in an apartment in Seoul. It is small but nice. There are two rooms and a kitchen. I like my room because it is quiet. I usually read books there, and I watch movies on weekends. So I like my house.";
const IM3_A = IM2_A + " Also, there is a big window in my room, so it is bright in the morning. My favorite thing is my desk. I bought it last year, and I use it every day. When I am tired, I sit there and listen to music. Then I feel better.";
const IH_A = "Well, let me tell you about my house. " + IM3_A + " However, my house has one problem. It is a little noisy at night because it is near the main road. Actually, I tried to fix it, so I put thick curtains on the window, and it helped a lot. I think a quiet house is really important because I work from home. That's why I really like my place now.";
const AL_A = IH_A + " Compared to my old house, this one is much better. In the past, I used to live in a tiny studio, and it was really dark. Nowadays, I have more space, so I can invite my friends. Personally, I believe a home should be comfortable rather than expensive. If I have enough money someday, I would like to move to a house with a small garden. Overall, I'm happy here, although it is not perfect.";
const answersFor = (qs, fn) => qs.map(q => ({ type: q.type, text: fn(q) }));
const PAST_STORY = " Last year, I went there with my friend. We had a great time, and it was really fun.";
const ASK = " Can I ask some questions? What time do you open? How much is it? Is there a parking lot? Do you have a shower room?";
const SOLVE = " I'm sorry, but there is a problem. How about meeting next Saturday instead? Or we could watch it online. Can we do that?";
const WITH_TASK = base => q => base + (q.type === "experience" || q.type === "compare" ? PAST_STORY + " Now, these days it is different." : "") + (q.type === "roleplay-ask" ? ASK : "") + (q.type === "roleplay-solve" ? SOLVE : "");

test("예상 등급: 답이 길고 구조가 좋아질수록 등급이 오른다 (연습용 추정)", () => {
  const mock = readJson("content/packs/opic-mock.json");
  const qs = O.buildMock(mock, 3, "AL");
  const g = base => O.estimateGrade(answersFor(qs, WITH_TASK(base))).grade;
  assert.equal(O.estimateGrade(answersFor(qs, () => "")).grade, "NL");
  assert.equal(g("I like it. It is good."), "NH");
  const im2 = g(IM2_A), im3 = g(IM3_A), ih = g(IH_A), al = g(AL_A);
  assert.ok(["IM1", "IM2"].includes(im2), im2);
  assert.ok(["IM2", "IM3"].includes(im3), im3);
  assert.ok(["IM3", "IH"].includes(ih), ih);
  assert.equal(al, "AL");
  const R = O.gradeRank;
  assert.ok(R(im2) <= R(im3) && R(im3) <= R(ih) && R(ih) <= R(al));
});

test("예상 등급: 과제를 못 하면 상한이 걸린다", () => {
  const mock = readJson("content/packs/opic-mock.json");
  const qs = O.buildMock(mock, 3, "AL");
  // 롤플레이 질문/대안 없이 길게만 말하면 IH 이상이 안 된다
  const noTask = O.estimateGrade(answersFor(qs, q => AL_A + (q.type === "experience" ? PAST_STORY : ""))).grade;
  assert.ok(O.gradeRank(noTask) <= O.gradeRank("IH"), noTask);
  // 경험 질문을 현재형으로만 하면 IM2 이하
  const noPast = O.estimateGrade(answersFor(qs, () => IM3_A.replace(/bought/g, "buy").replace(/last year/gi, "every year"))).grade;
  assert.ok(O.gradeRank(noPast) <= O.gradeRank("IM2"), noPast);
  const r = O.estimateGrade(answersFor(qs, WITH_TASK(IM2_A)), "IH");
  assert.ok(r.gap > 0);
  assert.ok(r.tips.length > 0);
});

test("배치 시험: 앞 단계부터 2문제를 다 맞힌 단계까지 건너뛴다", async () => {
  const tr = await repo().track("opic-al");
  const qs = Q.placementQuiz(tr.stages, tr.unitsById, tr.allWords, 5);
  assert.equal(qs.length, Math.min(tr.stages.length, 9) * 2);
  const all = qs.map(() => true);
  assert.equal(Q.placementResult(qs, all), Math.min(tr.stages.length, 9));
  const firstTwo = qs.map(q => q.stageIdx < 2);
  assert.equal(Q.placementResult(qs, firstTwo), 2);
  const gap = qs.map(q => q.stageIdx !== 1);
  assert.equal(Q.placementResult(qs, gap), 1);
  assert.equal(Q.placementResult(qs, qs.map(() => false)), 0);
});

test("목표 바꾸기: 코스를 바꿔도 같은 과 진도는 그대로 이어진다", async () => {
  const im2 = await repo().track("opic-im2"), al = await repo().track("opic-al");
  const s = P.emptyState();
  im2.order.slice(0, 10).forEach(id => (P.unitRec(s, id).done = true));
  assert.equal(P.nextUnit(s, im2.order), im2.order[10]);
  assert.equal(P.nextUnit(s, al.order), im2.order[10]);
  assert.ok(al.order.length > im2.order.length);
  assert.deepEqual(al.order.slice(0, im2.order.length), im2.order);
});

test("답변 템플릿: 같은 라벨은 한 칸, 키로 내 정보 채우기", () => {
  const { fields } = O.parseTemplate("I {운동, 예: jog}. Before I {운동}, I {준비|x}.");
  assert.equal(fields.length, 2);
  assert.equal(fields[1].key, "x");
  assert.equal(O.fillTemplate("I {a}. Before I {a}, I {b}.", ["jog", "stretch"]), "I jog. Before I jog, I stretch.");
  const ans = O.profileAnswers({ name: "Minsu", city: "Seoul", livewith: "alone", job: "engineer", hobby1: "jog" });
  assert.ok(ans[0].text.includes("I live in Seoul alone."));
  assert.ok(ans[0].text.includes("I am an engineer."));
  assert.equal(ans.find(a => a.id === "hobby").title, "취미");
});

test("오늘의 표현과 한국어 예문 찾기", () => {
  const daily = readJson("content/packs/daily-expressions.json");
  const a = O.dailyExpression(daily, "2026-12-13"), b = O.dailyExpression(daily, "2026-12-14");
  assert.ok(a.en && b.en && a.en !== b.en);
  const found = O.searchPhrases("화장실 어디예요", [{ en: "Where is the bathroom?", ko: "화장실 어디예요?" }, { en: "I like coffee.", ko: "커피 좋아해요." }]);
  assert.equal(found[0].en, "Where is the bathroom?");
});

test("단어 뜻 찾기: 수업 단어, 원형, 숙어, 문장 뜻", async () => {
  const { Glossary, lemmas } = await import("../js/core/gloss.js");
  const tr = await repo().track("opic-al");
  const g = new Glossary({ units: Object.values(tr.unitsById), base: readJson("content/glossary.json") });
  const used = g.lookup("used", "I used to live in a small apartment.");
  assert.notEqual(used.ko, "우리를");
  assert.ok(used.phrases.some(p => p.en === "used to"));
  assert.equal(used.sentenceKo, "예전에는 작은 아파트에 살았어요.");
  assert.ok(g.lookup("apartments").ko);
  assert.ok(g.lookup("watched").ko);
  assert.equal(g.lookup("zebra").ko, null);
  assert.ok(lemmas("studies").includes("study"));
  assert.ok(lemmas("running").includes("run"));
});

test("정답 확인: 한글 뜻 보기도 제대로 구분한다", () => {
  const q = { kind: "mc-en-ko", answer: "여행" };
  assert.equal(Q.isCorrect(q, "여행"), true);
  assert.equal(Q.isCorrect(q, "~보다"), false);
  assert.equal(Q.isCorrect({ kind: "build", answer: "I go there once a week" }, "i go there once a week"), true);
  assert.equal(Q.isCorrect({ kind: "build", answer: "Nice to meet you, too" }, "Nice to meet you too"), true);
  assert.equal(Q.isCorrect({ kind: "blank", answer: "don't" }, "don’t"), true);
});

test("단어 팝업: 수업, 대화, 오늘의 표현, 롤플레이에 나오는 모든 영어 단어에 뜻이 있다", async () => {
  const { Glossary } = await import("../js/core/gloss.js");
  const idx = readJson("content/index.json");
  const { readdirSync } = await import("node:fs");
  const units = readdirSync(new URL("content/packs/", root)).filter(f => /^(im|ih|al)/.test(f)).flatMap(f => readJson("content/packs/" + f).units);
  const daily = readJson("content/" + idx.extras.daily); const dl = daily.items || daily.expressions || daily;
  const g = new Glossary({ units, daily: dl, base: readJson("content/" + idx.extras.glossary) });
  const texts = [];
  for (const u of units) { u.patterns.forEach(p => texts.push(p.en)); u.dialog.forEach(l => texts.push(l[1])); texts.push(u.task.sample); }
  for (const d of dl) { texts.push(d.en); (d.dialog || []).forEach(l => texts.push(l[1])); }
  const missing = new Set();
  for (const t of texts) for (const w of t.match(/[A-Za-z][A-Za-z']*/g) || []) if (!g.lookup(w, t).ko) missing.add(w.toLowerCase());
  assert.deepEqual([...missing], []);
  assert.ok(g.lookup("I'm", "I'm Minsu.").ko);
  assert.equal(g.lookup("decided", "I decided to go.").base, "decide");
});

test("모의고사 사전 설문: 고른 주제에서만 나오고, 난이도를 직접 고를 수 있다", async () => {
  const mock = JSON.parse(readFileSync(new URL("../content/packs/opic-mock.json", import.meta.url)));
  const topics = O.surveyTopics(mock).slice(3, 6);
  for (let seed = 1; seed < 30; seed++) {
    const qs = O.buildMock(mock, seed, { target: "IM2", topics });
    assert.equal(qs.length, 15);
    const surveyQs = qs.slice(1, 7);
    assert.ok(surveyQs.every(q => topics.includes(q.topic)), `seed ${seed}: 고르지 않은 주제가 나옴`);
    assert.equal(new Set(surveyQs.map(q => q.topic)).size, 2);
  }
  const easy = O.buildMock(mock, 5, { target: "AL", hard: false });
  const hardQ = O.buildMock(mock, 5, { target: "IM1", hard: true });
  const advEasy = mock.sets.find(s => s.slot === "advanced").items.map(x => x.q);
  assert.ok(easy.slice(-2).every(q => advEasy.includes(q.q)));
  assert.ok(hardQ.slice(-2).every(q => !advEasy.includes(q.q)));
  // 주제를 하나만 고르면 전체에서 고른다
  const one = O.buildMock(mock, 9, { topics: [topics[0]] });
  assert.equal(one.length, 15);
});

test("자동 복습: 과 시작은 오늘 볼 것 5개까지, 과 끝은 이 과에서 오늘 틀린 것만", async () => {
  const { addMiss, markResult, autoReview, fillMeanings, dueItems } = await import("../js/core/srs.js");
  const st = { srs: {} };
  const t = "2026-12-14";
  for (let i = 0; i < 8; i++) addMiss(st, { type: "sentence", en: "Sentence number " + i, ko: "문장 " + i, src: i < 3 ? "u1" : "u2" }, t);
  assert.equal(autoReview(st, t, { mode: "start" }).length, 5, "시작 복습은 5개까지");
  const end = autoReview(st, t, { mode: "end", src: "u1" });
  assert.equal(end.length, 3); assert.ok(end.every(x => x.src === "u1"));
  // 맞히면 내일, 그다음 3일 뒤. 틀리면 내일 처음부터.
  const k = end[0].key;
  markResult(st, k, true, t); assert.equal(st.srs[k].due, "2026-12-15");
  markResult(st, k, true, "2026-12-15"); assert.equal(st.srs[k].due, "2026-12-18");
  markResult(st, k, false, "2026-12-18"); assert.equal(st.srs[k].due, "2026-12-19"); assert.equal(st.srs[k].box, 1);
  assert.equal(autoReview(st, t, { mode: "end", src: "u1" }).length, 2, "푼 것은 오늘 다시 안 나옴");
  // 뜻 없는 단어: 수업 단어에서 뜻을 찾고, 없으면 뺀다
  addMiss(st, { type: "word", en: "Hello", ko: "" }, t); addMiss(st, { type: "word", en: "zzzq", ko: "" }, t);
  fillMeanings(st, [["hello", "안녕하세요"]]);
  assert.equal(st.srs["word:hello"].ko, "안녕하세요"); assert.ok(!st.srs["word:zzzq"]);
  assert.ok(dueItems(st, t, 100).every(x => x.ko));
});

test("복습 문제는 뜻이 없는 항목을 건너뛴다", async () => {
  const { reviewQuiz } = await import("../js/core/quiz.js");
  const words = [["apple", "사과"], ["book", "책"], ["cat", "고양이"], ["dog", "개"], ["egg", "달걀"]];
  const qs = reviewQuiz([{ key: "a", type: "word", en: "apple", ko: "사과" }, { key: "b", type: "word", en: "xx", ko: "" }], words, 1);
  assert.equal(qs.length, 1); assert.ok(qs[0].choices.every(c => c));
});

test("시험 되풀이로 경험치를 쌓을 수 없음 (퀴즈, 건너뛰기 시험)", async () => {
  const G = await import("../js/core/game.js");
  const P = await import("../js/core/progress.js");
  const s = P.normalize({});
  // 처음 3개 맞혀 실패 -> 15, 또 3개 -> 3, 다 맞혀 통과 -> 5*5+3 = 28. 정가 합은 8*5를 넘지 않음
  assert.equal(G.bestScoreXp(s, "quiz:u1", 3, 5), 15);
  assert.equal(G.bestScoreXp(s, "quiz:u1", 3, 5), 3);
  assert.equal(G.bestScoreXp(s, "quiz:u1", 8, 5), 28);
  assert.equal(G.bestScoreXp(s, "quiz:u1", 8, 5), 8);
  assert.equal(G.bestScoreXp(s, "quiz:u2", 8, 5), 40, "다른 과는 따로");
  // 다른 기기와 합칠 때 최고 기록이 큰 쪽을 따름
  const m = P.merge({ xpBest: { "quiz:u1": 5 } }, { xpBest: { "quiz:u1": 8, "quiz:u3": 2 } });
  assert.deepEqual(m.xpBest, { "quiz:u1": 8, "quiz:u3": 2 });
});

test("말하기 시험: 단어 3개와 문장 5개, 겹치는 문장 없이 8문제", async () => {
  const tr = await repo().track("opic-im3");
  for (const id of tr.order) {
    const u = tr.unitsById[id];
    const qs = Q.speakQuiz(u, 42);
    assert.equal(qs.length, Math.min(8, 3 + new Set([...u.patterns.map(p => p.en), ...u.dialog.filter(l => l[0] === "B" && l[1].split(" ").length <= 12).map(l => l[1])].map(x => x.toLowerCase())).size), id);
    assert.equal(qs.filter(q => q.type === "word").length, 3, id);
    assert.equal(new Set(qs.map(q => q.en.toLowerCase())).size, qs.length, "겹침 없음 " + id);
    assert.ok(qs.every(q => q.en && q.ko), "영어와 뜻이 모두 있음 " + id);
    assert.deepEqual(Q.speakQuiz(u, 42), qs, "같은 씨앗이면 같은 문제");
  }
});

test("복습 문제: 복습 열쇠를 그대로 넘기고 영어가 없는 항목은 뺀다", () => {
  const out = Q.reviewDrill([{ key: "word:apple", type: "word", en: "apple", ko: "사과" }, { key: "x", type: "word", en: "" }]);
  assert.deepEqual(out, [{ en: "apple", ko: "사과", type: "word", srsKey: "word:apple" }]);
});

test("혼자 말하기: 단계가 오를수록 목표 시간과 문장 수가 늘어난다", async () => {
  const T = await import("../js/core/talk.js");
  for (let i = 1; i < T.TALK_GOALS.length; i++) {
    assert.ok(T.TALK_GOALS[i][0] > T.TALK_GOALS[i - 1][0] && T.TALK_GOALS[i][1] > T.TALK_GOALS[i - 1][1]);
  }
  assert.deepEqual(T.TALK_GOALS[0], [30, 2]); assert.deepEqual(T.TALK_GOALS.at(-1), [120, 8]);
  const tr = await repo().track("opic-im3");
  const fresh = P.emptyState ? P.emptyState() : { units: {}, stats: {}, srs: {} };
  const g0 = T.talkGoal(tr, fresh);
  assert.deepEqual([g0.secs, g0.sentences, g0.stage], [30, 2, 0]);
  const done = JSON.parse(JSON.stringify(fresh));
  for (const id of tr.stages[0].unitIds.concat(tr.stages[1].unitIds)) done.units[id] = { done: true, steps: {} };
  const g2 = T.talkGoal(tr, done);
  assert.equal(g2.stage, 2); assert.deepEqual([g2.secs, g2.sentences], [60, 4]);
});

test("혼자 말하기: 질문은 연 과에서만, 같은 날엔 같은 순서, 유형 구분", async () => {
  const T = await import("../js/core/talk.js");
  const tr = await repo().track("opic-im3");
  const fresh = P.emptyState ? P.emptyState() : { units: {}, stats: {}, srs: {} };
  const pool = T.talkPool(tr, fresh, "2026-12-14");
  assert.ok(pool.length >= 1 && pool.every(q => P.isUnlocked(fresh, tr.order, q.unitId)));
  assert.deepEqual(T.talkPool(tr, fresh, "2026-12-14"), pool);
  assert.equal(T.questionType("Tell me about the last time you went to a cafe."), "experience");
  assert.equal(T.questionType("How has your neighborhood changed?"), "compare");
  assert.equal(T.questionType("Describe your house."), "describe");
  assert.equal(T.talkedToday({ stats: {} }, "2026-12-14"), false);
});

test("생존 표현: 6묶음 36개, 모두 영어와 뜻이 있음", () => {
  const sv = readJson("content/packs/survival.json");
  const groups = sv.groups || sv;
  assert.equal(groups.length, 6);
  const all = groups.flatMap(g => g.items);
  assert.equal(all.length, 36);
  assert.ok(all.every(x => (x.en || x[0]) && (x.ko || x[1])));
  assert.equal(new Set(all.map(x => (x.en || x[0]).toLowerCase())).size, 36, "겹침 없음");
});

test("듣기 훈련: 10문제, 보기 4개에 정답 하나, 문장 안 겹침, 속도 셋", async () => {
  const L = await import("../js/core/listening.js");
  const pack = JSON.parse(readFileSync(new URL("content/packs/listening.json", root)));
  const lines = L.freshLines(pack);
  const qs = L.listenQuestions(lines, 10, Q.rng(7));
  assert.equal(qs.length, 10);
  assert.equal(new Set(qs.map(q => q.en)).size, 10);
  for (const q of qs) { assert.equal(q.choices.length, 4); assert.equal(q.choices.filter(c => c === q.ko).length, 1); assert.equal(new Set(q.choices).size, 4); }
  assert.deepEqual(L.listenQuestions(lines, 10, Q.rng(7)).map(q => q.en), qs.map(q => q.en), "같은 씨앗이면 같은 문제");
  assert.deepEqual(L.SPEEDS.map(s => [s.id, s.native]), [["normal", false], ["native", true], ["fast", true]]);
  assert.equal(L.speedOf("nope").id, "native");
  assert.deepEqual(L.listenQuestions([], 10, Q.rng(1)), []);
});

test("처음 듣는 문장: 64개, 수업 문장과 겹치지 않고 뜻과 장소가 있음", async () => {
  const pack = JSON.parse(readFileSync(new URL("content/packs/listening.json", root)));
  assert.equal(pack.items.length, 64);
  const lessonTexts = new Set();
  for (const f of ["im3-s1", "im3-s2", "im3-s3", "im3-s4", "im3-s5", "im3-s6"]) {
    const d = JSON.parse(readFileSync(new URL(`content/packs/${f}.json`, root)));
    for (const u of d.units) for (const l of u.dialog) lessonTexts.add(l[1].toLowerCase());
  }
  const ens = pack.items.map(x => x.en.toLowerCase());
  assert.equal(new Set(ens).size, ens.length, "중복 없음");
  for (const it of pack.items) { assert.ok(it.ko && it.tag, it.en); assert.ok(!lessonTexts.has(it.en.toLowerCase()), "수업 문장과 겹침: " + it.en); }
});

test("롤플레이 18개: 여행 16개 묶음, 대본은 번갈아, 뜻이 다 있음", () => {
  const d = JSON.parse(readFileSync(new URL("content/packs/roleplays.json", root)));
  assert.equal(d.items.length, 18);
  assert.equal(new Set(d.items.map(x => x.id)).size, 18);
  assert.equal(d.items.filter(x => x.group === "여행").length, 16);
  for (const rp of d.items) {
    assert.ok(rp.title && rp.goal && rp.partner && rp.setting && rp.group, rp.id);
    rp.script.forEach((l, i) => { assert.ok(["A", "B"].includes(l[0]) && (i === 0 || l[0] !== rp.script[i - 1][0]), rp.id + " " + i); assert.ok(l[1] && /[ㄱ-힣]/.test(l[2]), rp.id + " " + i); });
    assert.ok(rp.script.filter(l => l[0] === "B").length >= 3, rp.id);
  }
});
