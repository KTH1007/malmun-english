// 처음 시작과 목표 바꾸기: 어디까지 말하고 싶은지(오픽 IM1~AL 수준) 고르고, 처음부터 할지 배치 시험을 볼지 정한다.
import { h, icon, clear, mascot, toast } from "../dom.js";
import { quizRunner } from "../quiz.js";
import * as P from "../../core/progress.js";
import { placementQuiz, placementResult } from "../../core/quiz.js";

// 단계 설명: 그 수준이면 영어로 무엇을 할 수 있는지. ACTFL 말하기 기준과 오픽 공개 등급표를 우리말로 요약 (연습용 안내)
const LEVEL_NOTE = {
  IM1: "인사하고 나를 소개하고, 좋아하는 것과 하루 일을 짧은 문장으로 말해요. 끊기고 틀려도 뜻은 통하는 단계예요.",
  IM2: "익숙한 장소와 사람을 묘사하고, 하루 일과와 지난 일을 몇 문장으로 이어 말해요. 식당 주문이나 길 묻기는 혼자 해요.",
  IM3: "여행과 일상에서 필요한 말은 대부분 해요. 지난 경험을 이야기하고 궁금한 건 직접 물어봐요. 취업용 오픽 IM3도 이 수준이에요.",
  IH: "길게 이어 말하고, 예전과 지금을 비교하고, 호텔이나 가게에서 생긴 문제를 말로 풀어요.",
  AL: "처음, 중간, 끝이 있게 말하고, 과거와 미래를 오가며 사회 이슈에 대한 내 생각까지 말해요."
};

export function startView(app) {
  const s = app.store.state;
  const first = !s.settings.onboarded;
  const root = h("div", { class: "start" });
  const cur = P.currentTrack(s);

  const welcome = () => clear(root).append(
    h("div", { class: "start-hero" }, mascot("wow", 120),
      h("h1", null, "말문에 오신 걸 환영해요"),
      h("p", null, "하루 5~10분 듣고 따라 하고 직접 말하다 보면, 외국에서 영어로 대화할 수 있게 돼요. 오픽 준비도 같이 돼요."),
      h("ul", { class: "start-list" },
        h("li", null, icon("play", "ic sm"), "매일 5~10분 오늘의 학습"),
        h("li", null, icon("chat", "ic sm"), "여행과 일상 상황 대화 연습"),
        h("li", null, icon("map", "ic sm"), "순서대로 열리는 짧은 수업")),
      h("button", { class: "btn primary big wide", onclick: chooseTarget }, "시작하기")));

  const chooseTarget = () => {
    const list = h("div", { class: "targets" }, app.index.tracks.filter(t => t.status === "open").map(t =>
      h("button", { class: `target ${!first && t.id === cur ? "on" : ""}`, onclick: () => picked(t) },
        h("div", { class: "target-badge" }, t.target),
        h("div", { class: "target-body" },
          h("b", null, t.title, !first && t.id === cur ? h("span", { class: "pill sm on" }, "지금 목표") : (first && (t.target === "IM2" || t.target === "IM3") ? h("span", { class: "pill sm" }, "추천") : null)),
          h("p", { class: "small" }, LEVEL_NOTE[t.target] || ""),
          h("p", { class: "small muted" }, (String(t.desc).match(/\d+단계 \d+과/) || [""])[0])))));
    clear(root).append(
      h("h1", { class: "page-title" }, first ? "어디까지 말하고 싶어요?" : "목표 바꾸기"),
      h("p", { class: "muted" }, first ? "나중에 언제든 바꿀 수 있어요. 처음이라면 일상 대화나 여행과 일상 대화를 추천해요." : "목표를 바꿔도 끝낸 과는 그대로 남아요. 같은 과는 모든 코스가 함께 써요."),
      list,
      h("p", { class: "small muted note" }, "왼쪽 글자는 같은 수준의 오픽 등급이에요. 설명은 ACTFL 말하기 기준과 오픽 공개 등급표를 쉽게 풀어 쓴 거예요."));
  };

  const picked = async t => {
    try { await app.setTrack(t.id); }
    catch { toast("코스를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.", "bad"); return; }
    const tr = app.track;
    const done = tr.order.filter(id => P.isDone(app.store.state, id)).length;
    const next = P.nextUnit(app.store.state, tr.order);
    clear(root).append(
      h("div", { class: "start-head" }, h("h1", null, t.title)),
      h("p", null, `오픽으로 치면 ${t.target} 수준이에요. ${tr.stages.length}단계 ${tr.order.length}과예요.`, done ? ` 이미 ${done}과를 끝냈어요.` : ""),
      h("div", { class: "choices-big" },
        h("button", { class: "bigchoice", onclick: () => { app.go("home"); } },
          icon(done ? "play" : "map", "ic lg"),
          h("b", null, done ? "지금 진도에서 이어 하기" : "처음부터 차근차근"),
          h("span", { class: "small muted" }, done && next ? `${tr.order.indexOf(next) + 1}과부터 이어서 해요.` : "알파벳 수준이어도 괜찮아요. 1과부터 시작해요.")),
        h("button", { class: "bigchoice", onclick: () => app.go(`placement/${tr.id}`) },
          icon("bolt", "ic lg"),
          h("b", null, "배치 시험 보고 건너뛰기"),
          h("span", { class: "small muted" }, `단계마다 2문제씩, 최대 ${Math.min(tr.stages.length, 9) * 2}문제. 아는 단계는 건너뛰어요.`))),
      h("button", { class: "btn ghost wide", onclick: chooseTarget }, icon("back", "ic sm"), "다른 등급 고르기"));
  };

  if (first) welcome(); else chooseTarget();
  return root;
}

export function placementView(app, trackId) {
  const root = h("div", { class: "start" });
  const tr = app.track;
  if (trackId !== tr.id) { app.setTrack(trackId).then(() => app.render()); return h("div", { class: "loading" }, mascot("happy", 72)); }
  const qs = placementQuiz(tr.stages, tr.unitsById, tr.allWords, Date.now());
  const results = [];
  root.append(
    h("h1", { class: "page-title" }, "배치 시험"),
    h("p", { class: "muted small" }, "모르는 문제는 찍지 말고 모르겠어요를 눌러요. 그래야 내게 맞는 단계부터 시작해요."),
    quizRunner(app, qs, { noSrs: true, onEach: ok => results.push(ok), onFinish: () => {
      const n = placementResult(qs, results);
      const right = results.filter(Boolean).length;
      app.store.update(s => {
        for (let i = 0; i < n; i++) P.skipStage(s, tr.stages[i].unitIds);
        s.settings = { ...s.settings, onboarded: true, t: Date.now() };
      });
      const next = P.nextUnit(app.store.state, tr.order);
      return h("div", { class: "card center result" }, mascot(n ? "wow" : "happy", 96),
        h("h2", null, n ? `${n}단계까지 건너뛰었어요` : "1단계부터 시작해요"),
        h("p", null, `${qs.length}문제 중 ${right}개 맞혔어요.`),
        h("p", { class: "muted small" }, n ? "건너뛴 과도 언제든 다시 열어 복습할 수 있어요." : "기초부터 탄탄하게 가면 훨씬 빨라져요."),
        h("button", { class: "btn primary big wide", onclick: () => app.go(next ? `unit/${next}` : "home") }, next ? `${tr.order.indexOf(next) + 1}과 시작하기` : "학습 지도로"),
        h("a", { class: "btn ghost wide", href: "#home" }, "학습 지도 보기"));
    } }));
  return root;
}
