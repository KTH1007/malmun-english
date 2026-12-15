// 학습 탭: 오늘의 학습(5~10분 한 묶음), 이어서 배우기, 단계별 길 지도, 건너뛰기 시험
import { h, icon, mascot, ring, bar, celebrate, toast, clear, confirmBox } from "../dom.js";
import * as P from "../../core/progress.js";
import * as G from "../../core/game.js";
import { counts } from "../../core/srs.js";
import { dailyExpression } from "../../core/opic.js";
import { checkpointQuiz } from "../../core/quiz.js";
import { quizRunner } from "../quiz.js";
import { XP } from "../../core/game.js";
import { talkGoal, talkedToday } from "../../core/talk.js";
import * as T from "../../core/today.js";

const STAGE_TONES = ["t1", "t2", "t3", "t4", "t5", "t6"];

export function homeView(app) {
  const s = app.store.state, t = app.today(), tr = app.track;
  const next = P.nextUnit(s, tr.order);
  const nextU = next && tr.unitsById[next];
  const xp = G.todayXp(s, t), goal = s.settings.goal || 50;
  const due = counts(s, t).due;
  const d = dailyExpression(app.extras.daily, t);
  const doneCount = tr.order.filter(id => P.isDone(s, id)).length;
  const hour = new Date().getHours();
  const hello = hour < 11 ? "좋은 아침이에요" : hour < 18 ? "오늘도 한 문장씩" : "오늘 하루도 수고했어요";

  const plan = T.buildToday(tr, s, app.extras.roleplays, t), todayDone = T.doneToday(s, t);
  const hero = h("section", { class: `hero card today-card ${todayDone ? "done" : ""}` },
    h("div", { class: "hero-text" },
      h("p", { class: "eyebrow" }, hello),
      h("h1", null, todayDone ? "오늘의 학습 완료" : "오늘의 학습"),
      h("p", { class: "muted" }, todayDone ? "내일은 다른 문장과 상황이 나와요." : "5~10분, 듣고 말하는 한 묶음이에요."),
      h("ol", { class: "hero-steps" }, T.PARTS.map(p => h("li", null, h("b", null, p.label), h("span", { class: "small muted" }, p.key === "talk" && plan.rp ? plan.rp.title : `${(plan[p.key] || []).length}문장`)))),
      h("a", { class: `btn ${todayDone ? "ghost" : "primary"} big`, href: "#today" }, icon(todayDone ? "repeat" : "play", "ic sm"), todayDone ? "한 번 더 하기" : "오늘의 학습 시작")),
    h("div", { class: "hero-side" }, mascot(G.goalMet(s, t) ? "wow" : "happy", 84),
      h("div", { class: "goal" }, ring(xp, goal, 64, 8, "goal-ring"), h("div", { class: "goal-num" }, h("b", null, xp), h("span", null, `/${goal}`))),
      h("span", { class: "small muted" }, G.goalMet(s, t) ? "오늘 목표 완료" : "오늘 목표 XP")));

  const course = h("a", { class: "card course-next", href: nextU ? `#unit/${next}` : "#mock" },
    h("span", { class: "li-ic t2" }, icon(nextU ? "map" : "trophy")),
    h("div", { class: "grow" }, h("span", { class: "eyebrow" }, nextU ? "새로 배우기" : "코스 끝"),
      h("b", null, nextU ? `${tr.order.indexOf(next) + 1}과 ${nextU.title}` : "코스를 모두 마쳤어요"),
      h("span", { class: "small muted" }, nextU ? nextU.goal : "오픽 모의고사로 실력을 확인해 보세요.")),
    h("span", { class: "btn sm" }, nextU ? (s.units[next] && Object.keys(s.units[next].steps).length ? "이어서" : "시작") : "보기"));

  const g = talkGoal(tr, s), talked = talkedToday(s, t);
  const quick = h("div", { class: "quick" },
    h("a", { class: `qcard wide talk-card ${talked ? "" : "hot"}`, href: "#talk" }, icon("mic"), h("b", null, talked ? "오늘 혼자 말하기 완료" : "오늘의 혼자 말하기"), h("span", null, `질문 듣고 ${g.secs}초, ${g.sentences}문장 이어 말하기`)),
    h("a", { class: `qcard ${due ? "hot" : ""}`, href: "#review" }, icon("repeat"), h("b", null, due ? `복습 ${due}개` : "복습"), h("span", null, due ? "틀린 것만 다시" : (Object.keys(s.srs).length ? "오늘 복습 끝" : "아직 복습할 게 없어요"))),
    h("a", { class: "qcard daily", href: "#daily" }, icon("sparkle"), h("b", null, d.en), h("span", null, "오늘의 표현")));

  const head = h("section", { class: "track-head" },
    h("div", { class: "row between" }, h("h2", null, tr.title), h("span", { class: "pill" }, `${doneCount}/${tr.order.length}과`)),
    bar(doneCount, tr.order.length, "track-bar"),
    h("div", { class: "tracks" },
      h("span", { class: "pill on" }, icon("trophy", "ic xs"), `오픽 ${tr.target} 수준`),
      h("a", { class: "pill link", href: "#start" }, "목표 바꾸기")));

  const path = h("div", { class: "path" });
  let n = 0;
  tr.stages.forEach((st, si) => {
    const prog = P.stageProgress(s, st.unitIds);
    const canSkip = P.canTakeCheckpoint(s, tr.stages, si) && !prog.cleared && prog.done < st.unitIds.length;
    path.append(h("section", { class: `stage ${STAGE_TONES[si % 6]}` },
      h("div", { class: "stage-band" },
        h("div", null, h("span", { class: "eyebrow" }, `${si + 1}단계`), h("h3", null, st.title), h("p", null, st.desc)),
        h("div", { class: "stage-meta" },
          h("span", { class: `badge-chip ${prog.cleared ? "got" : ""}` }, icon("trophy", "ic xs"), st.badge),
          h("span", { class: "small" }, `${prog.done}/${st.unitIds.length}`))),
      canSkip ? h("a", { class: "skip-link", href: `#checkpoint/${st.id}` }, icon("bolt", "ic xs"), "이미 아는 단계면 건너뛰기 시험") : null,
      h("div", { class: "nodes" }, st.unitIds.map(id => {
        const u = tr.unitsById[id]; const rec = s.units[id] || {};
        const open = P.isUnlocked(s, tr.order, id), done = P.isDone(s, id), cur = id === next;
        const i = n++;
        const cls = `node ${done ? "done" : open ? "open" : "locked"} ${cur ? "current" : ""} z${i % 4}`;
        const inner = h("span", { class: "node-btn" }, done ? icon("check") : h("b", null, i + 1));
        return h(open ? "a" : "div", { class: cls, href: open ? `#unit/${id}` : null, "aria-label": `${i + 1}과 ${u.title}${done ? " 완료" : open ? "" : " 잠김"}` },
          cur ? h("span", { class: "node-tip" }, "여기부터") : null,
          inner,
          h("span", { class: "node-title" }, u.title),
          done ? h("span", { class: "stars" }, [1, 2, 3].map(k => icon("star", `ic xs ${k <= (rec.stars || 1) ? "on" : ""}`)), rec.skipped ? h("em", null, "건너뜀") : null) : null);
      }))));
  });

  return h("div", { class: "home" }, hero, course, quick, head, path,
    h("p", { class: "foot muted small" }, `콘텐츠 ${app.index.contentVersion}`));
}

// 단계 건너뛰기 시험: 12문제 중 10개 이상 맞히면 그 단계 전체를 끝낸 것으로 친다.
export function checkpointView(app, stageId) {
  const tr = app.track, s = app.store.state;
  const si = tr.stages.findIndex(x => x.id === stageId);
  const st = tr.stages[si];
  if (!st) return h("p", null, "없는 단계예요");
  if (!P.canTakeCheckpoint(s, tr.stages, si)) return h("div", { class: "card center" }, mascot("sad", 72), h("h2", null, "아직 볼 수 없는 시험이에요"), h("p", { class: "muted" }, "앞 단계를 먼저 끝내 주세요."), h("a", { class: "btn primary", href: "#home" }, "돌아가기"));
  const wrap = h("div", { class: "page" });
  const units = st.unitIds.map(id => tr.unitsById[id]);
  const intro = h("div", { class: "card center" },
    mascot("wow", 84), h("h2", null, `${st.title} 건너뛰기 시험`),
    h("p", { class: "muted" }, `12문제 중 10개 이상 맞히면 이 단계 ${st.unitIds.length}과를 모두 끝낸 것으로 처리해요. 떨어져도 잃는 건 없어요.`),
    h("button", { class: "btn primary big", onclick: () => start() }, "시험 시작"),
    h("a", { class: "btn ghost", href: "#home" }, "그냥 차례대로 할래요"));
  wrap.append(intro);
  function start() {
    const qs = checkpointQuiz(units, tr.allWords, Date.now(), { canListen: app.speaker.available() });
    app.leaveGuard = () => confirmBox({ title: "건너뛰기 시험을 그만둘까요?", body: "그만둬도 잃는 건 없어요.", ok: "그만두기" });
    clear(wrap).append(
      quizRunner(app, qs, { src: `checkpoint:${st.id}`, onFinish: ({ correct, total }) => {
        app.leaveGuard = null;
        const pass = correct >= 10;
        let gain = 0; app.store.update(x => { gain = G.bestScoreXp(x, "checkpoint:" + st.id, correct, XP.checkpointPerQ); });
        app.award(gain, "건너뛰기 시험");
        if (pass) {
          app.store.update(x => { P.skipStage(x, st.unitIds); G.earnStageFreeze(x, st.id); });
          app.checkBadges();
          celebrate({ title: `${st.title} 통과!`, sub: si + 1 < tr.stages.length ? "이 단계를 건너뛰었어요. 다음 단계가 열렸어요." : "마지막 단계까지 건너뛰어 코스를 모두 끝냈어요.", mood: "wow" });
        }
        return h("div", { class: "card center" }, mascot(pass ? "wow" : "happy", 84),
          h("h2", null, pass ? "합격이에요" : `${correct}/12, 조금만 더`),
          h("p", { class: "muted" }, pass ? "다음 단계로 바로 가요." : "차례대로 배우면 금방 넘을 수 있어요. 틀린 건 복습에 넣어 뒀어요."),
          h("a", { class: "btn primary", href: "#home" }, "학습으로"));
      } }));
  }
  return wrap;
}
