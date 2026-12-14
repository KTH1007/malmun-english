// 처음 시작과 목표 바꾸기: 목표 등급(IM1~AL)을 고르고, 처음부터 할지 배치 시험을 볼지 정한다.
import { h, icon, clear, mascot, toast } from "../dom.js";
import { quizRunner } from "../quiz.js";
import * as P from "../../core/progress.js";
import { placementQuiz, placementResult } from "../../core/quiz.js";

// 등급 설명: ACTFL 말하기 기준과 오픽 공개 등급표를 우리말로 요약 (연습용 안내)
const LEVEL_NOTE = {
  IM1: "자기소개, 집, 취미를 짧은 문장 여러 개로 이어 말해요. 아직 끊기고 틀려도 괜찮은 단계예요.",
  IM2: "익숙한 주제를 묘사하고, 하루 일과와 간단한 경험을 이어서 말해요.",
  IM3: "중간 등급의 맨 위. 묘사, 루틴, 과거 경험, 질문하기를 꾸준히 해내요. 취업용으로 많이 요구돼요.",
  IH: "문단에 가깝게 길게 말하고, 예전과 지금을 비교하고, 롤플레이에서 문제를 해결해요.",
  AL: "처음, 중간, 끝이 있는 문단으로 말하고, 과거, 현재, 미래를 오가며 사회 이슈 의견까지 말해요."
};

export function startView(app) {
  const s = app.store.state;
  const first = !s.settings.onboarded;
  const root = h("div", { class: "start" });
  const cur = P.currentTrack(s);

  const welcome = () => clear(root).append(
    h("div", { class: "start-hero" }, mascot("wow", 120),
      h("h1", null, "말문에 오신 걸 환영해요"),
      h("p", null, "하루 10분, 한 문장씩 따라 하다 보면 오픽에서 말할 거리가 생겨요."),
      h("ul", { class: "start-list" },
        h("li", null, icon("map", "ic sm"), "순서대로 열리는 짧은 수업"),
        h("li", null, icon("mic", "ic sm"), "따라 말하면 단어별로 확인"),
        h("li", null, icon("trophy", "ic sm"), "목표 등급까지 이어지는 코스")),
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
      h("h1", { class: "page-title" }, first ? "목표 등급을 골라요" : "목표 바꾸기"),
      h("p", { class: "muted" }, first ? "나중에 언제든 바꿀 수 있어요. 처음이라면 IM2나 IM3를 추천해요." : "목표를 바꿔도 끝낸 과는 그대로 남아요. 같은 과는 모든 코스가 함께 써요."),
      list,
      h("p", { class: "small muted note" }, "등급 설명은 ACTFL 말하기 기준과 오픽 공개 등급표를 쉽게 풀어 쓴 거예요."));
  };

  const picked = async t => {
    try { await app.setTrack(t.id); }
    catch { toast("코스를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.", "bad"); return; }
    const tr = app.track;
    const done = tr.order.filter(id => P.isDone(app.store.state, id)).length;
    const next = P.nextUnit(app.store.state, tr.order);
    clear(root).append(
      h("div", { class: "start-head" }, h("h1", null, `목표 ${t.target}`)),
      h("p", null, `${tr.title}는 ${tr.stages.length}단계 ${tr.order.length}과예요.`, done ? ` 이미 ${done}과를 끝냈어요.` : ""),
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
