// 오늘의 학습 화면: 내 말로 만들기 -> 따라 말하기 -> 대화하기를 한 번에 (5~10분)
import { h, icon, clear, mascot, celebrate } from "../dom.js";
import { speakDrill } from "../drill.js";
import { roleplayRunner } from "../roleplay.js";
import { XP } from "../../core/game.js";
import * as T from "../../core/today.js";
import * as L from "../../core/listening.js";

export function todayView(app) {
  const t = app.today();
  const plan = T.buildToday(app.track, app.store.state, app.extras.roleplays, t);
  const parts = T.PARTS.filter(p => p.key === "talk" ? !!plan.rp : plan[p.key].length);
  const wasDone = T.doneToday(app.store.state, t);
  const wrap = h("div", { class: "page today" });
  const steps = h("ol", { class: "today-steps" });
  const body = h("div", { class: "today-body" });
  let at = -1;
  const native = L.speedOf("native");
  const sayNative = en => app.say(en, native.rate, { native: native.native });

  const paintSteps = () => clear(steps).append(...parts.map((p, k) =>
    h("li", { class: `${k < at ? "done" : k === at ? "on" : ""}` }, h("span", { class: "ts-dot" }, k < at ? icon("check", "ic xs") : k + 1), h("span", null, p.label))));

  const intro = () => {
    at = -1; paintSteps();
    clear(body).append(h("div", { class: "card center" }, mascot("happy", 84),
      h("h2", null, wasDone ? "오늘 것을 이미 끝냈어요" : "오늘의 학습"),
      h("p", { class: "muted" }, wasDone ? "한 번 더 해도 좋아요. 같은 문장과 상황이 다시 나와요." : "5~10분이면 끝나요. 하나씩 순서대로 해요."),
      h("ul", { class: "today-plan" }, parts.map((p, k) => h("li", null, h("b", null, `${k + 1}. ${p.label}`), h("span", { class: "small muted" }, p.key === "talk" ? `${plan.rp.title}: ${plan.rp.goal}` : `${p.desc} (${plan[p.key].length}문장)`)))),
      h("button", { class: "btn primary big wide today-start", onclick: () => go(0) }, wasDone ? "다시 하기" : "시작하기")));
  };

  const go = k => {
    at = k; paintSteps();
    app.speaker.stop();
    if (k >= parts.length) return finish();
    const p = parts[k], nextBtn = label => h("button", { class: "btn primary wide today-next", onclick: () => go(k + 1) }, label || (k + 1 < parts.length ? `다음: ${parts[k + 1].label}` : "마치기"));
    const head = h("div", { class: "today-head" }, h("h2", null, `${k + 1}. ${p.label}`), h("p", { class: "muted small" }, p.desc));
    const award = ok => { if (ok) app.award(XP.todayQ); };
    if (p.key === "make") {
      clear(body).append(head, speakDrill(app, plan.make, { src: "today", autoplay: false, showKo: true, hint: "이 뜻을 영어로 말해 보세요", onEach: award,
        onFinish: ({ correct, total }) => h("div", { class: "card center" }, h("h3", null, `${correct}/${total} 말했어요`), h("p", { class: "muted small" }, "못 한 문장은 복습에 넣어 뒀어요."), nextBtn()) }));
    } else if (p.key === "shadow") {
      clear(body).append(head, speakDrill(app, plan.shadow, { src: "today", say: sayNative, hint: "원어민 속도로 듣고 바로 따라 말해요", onEach: award,
        onFinish: ({ correct, total }) => h("div", { class: "card center" }, h("h3", null, `${correct}/${total} 따라 했어요`), nextBtn()) }));
    } else {
      const rp = plan.rp;
      clear(body).append(head, h("p", { class: "today-rp small" }, h("b", null, rp.title), ` ${rp.goal}`),
        roleplayRunner(app, rp, { sayA: sayNative, src: "today", onDone: ({ mine, passed }) => {
          return h("div", { class: "card center" }, h("h3", null, `대화를 끝까지 했어요`), h("p", { class: "muted small" }, `내 차례 ${mine}번 중 ${passed}번 통과`), nextBtn("마치기"));
        } }));
    }
  };

  const finish = () => {
    const first = !T.doneToday(app.store.state, t);
    if (first) {
      app.store.update(s => { s.stats.todayLast = t; s.stats.todays = (s.stats.todays || 0) + 1; });
      app.award(XP.today, "오늘의 학습");
      celebrate({ title: "오늘의 학습 끝!", sub: "내일은 다른 문장과 상황이 나와요.", mood: "wow" });
    }
    clear(body).append(h("div", { class: "card center today-done" }, mascot("wow", 96),
      h("h2", null, "오늘 할 말을 다 했어요"),
      h("p", { class: "muted" }, "더 하고 싶으면 수업을 이어서 하거나 혼자 말하기를 해 보세요."),
      h("a", { class: "btn primary wide", href: "#home" }, "학습으로"),
      h("a", { class: "btn ghost wide", href: "#talk" }, "혼자 말하기")));
  };

  intro();
  wrap.append(h("h1", { class: "page-title" }, "오늘의 학습"), steps, body);
  return wrap;
}
