// 문제 풀이 화면: 뜻 고르기, 듣고 고르기, 빈칸, 단어 조각으로 문장 만들기
import { h, icon, clear, bar, toast } from "./dom.js";
import { isCorrect } from "../core/quiz.js";
import { addMiss, markResult } from "../core/srs.js";

export function quizRunner(app, qs, { src = "", onFinish, review = false, onEach, noSrs = false }) {
  const root = h("div", { class: "quiz" });
  let i = 0, correct = 0, combo = 0;
  const wrong = [];
  const step = () => {
    clear(root);
    if (i >= qs.length) { root.append(onFinish({ correct, total: qs.length, wrong })); return; }
    const q = qs[i];
    root.__q = q; // 테스트에서 지금 문제를 확인할 때 쓴다
    const top = h("div", { class: "quiz-top" }, bar(i, qs.length, "quiz-bar"), h("span", { class: "small muted" }, `${i + 1}/${qs.length}`));
    const fb = h("div", { class: "feedback", "aria-live": "assertive" });
    const body = h("div", { class: "quiz-body" });
    let answered = false;
    const check = (given, btn) => {
      if (answered) return;
      if (q.kind === "build" && given !== null && !String(given).trim()) { toast("단어 조각을 눌러 문장을 먼저 만들어 주세요", "warn"); return; }
      answered = true;
      root.querySelector(".idk")?.remove();
      const ok = given !== null && isCorrect(q, given); // null은 모르겠어요
      if (ok) { correct++; combo++; } else { wrong.push(q); combo = 0; }
      if (btn) btn.classList.add(ok ? "right" : "wrong");
      // 효과음과 진동: 3, 5, 10, 15번 연속이면 연속 정답 소리
      const milestone = ok && [3, 5, 10, 15, 20].includes(combo);
      app.sfx && app.sfx.play(ok ? (milestone ? "combo" : "right") : "wrong");
      body.classList.remove("bump", "shake"); void body.offsetWidth; body.classList.add(ok ? "bump" : "shake");
      root.querySelectorAll(".choice").forEach(b => { if (isCorrect(q, b.dataset.v)) b.classList.add("right"); b.disabled = true; });
      if (!noSrs) app.store.update(s => {
        if (review && q.srsKey) markResult(s, q.srsKey, ok, app.today());
        else if (!ok && q.item) addMiss(s, { ...q.item, src }, app.today());
      });
      if (q.kind === "build" || q.kind === "listen") app.say(q.item ? q.item.en : q.answer);
      onEach && onEach(ok, q);
      fb.className = `feedback sheet show ${ok ? "good" : "bad"}`;
      clear(fb).append(
        h("div", { class: "fb-head" }, h("span", { class: "fb-badge" }, icon(ok ? "check" : "x")), h("b", null, ok ? pick(["정답이에요", "좋아요", "완벽해요", "맞았어요"]) : pick(["아쉬워요", "괜찮아요, 다시 봐요"])),
          combo >= 2 ? h("span", { class: `combo ${milestone ? "big" : ""}` }, `${combo}연속`) : null),
        ok ? null : h("p", null, "정답: ", h("b", null, q.kind === "build" ? q.item.en : q.answer)),
        q.item && q.item.ko && q.kind !== "mc-en-ko" ? h("p", { class: "muted small" }, q.item.ko) : null,
        h("button", { class: `btn ${ok ? "primary" : "danger"} wide`, onclick: () => { i++; step(); } }, i + 1 < qs.length ? "계속" : "결과 보기"));
      fb.querySelector("button").focus();
    };
    if (q.kind === "mc-en-ko" || q.kind === "mc-ko-en" || q.kind === "listen" || q.kind === "blank") {
      const title = { "mc-en-ko": "뜻을 골라요", "mc-ko-en": "영어로 골라요", listen: "듣고 맞는 단어를 골라요", blank: "빈칸에 들어갈 말을 골라요" }[q.kind];
      body.append(h("p", { class: "q-type" }, title));
      if (q.kind === "listen") body.append(h("div", { class: "row center gap" },
        h("button", { class: "big-play", "aria-label": "듣기", onclick: () => app.say(q.audio) }, icon("speaker", "ic xl")),
        h("button", { class: "icon-btn", "aria-label": "천천히", onclick: () => app.say(q.audio, 0.7) }, icon("turtle"))));
      else body.append(h("div", { class: "q-prompt" }, q.prompt, q.kind === "mc-en-ko" ? h("button", { class: "icon-btn", "aria-label": "듣기", onclick: () => app.say(q.prompt) }, icon("speaker")) : null));
      if (q.kind === "blank") body.append(h("p", { class: "muted" }, q.ko));
      body.append(h("div", { class: "choices" }, q.choices.map(c => h("button", { class: "choice", "data-v": c, onclick: e => check(c, e.currentTarget) }, c))));
      if (q.kind === "listen") { const mine = i; setTimeout(() => { if (i === mine && root.isConnected) app.say(q.audio); }, 300); }
    } else if (q.kind === "build") {
      body.append(h("p", { class: "q-type" }, "단어를 눌러 문장을 만들어요"), h("div", { class: "q-prompt ko" }, q.prompt));
      const picked = [];
      const slot = h("div", { class: "build-slot" });
      const bank = h("div", { class: "chips bank" });
      const paint = () => {
        clear(slot).append(...(picked.length ? picked.map((c, k) => h("button", { class: "chip on", onclick: () => { if (answered) return; picked.splice(k, 1); paint(); } }, c.w)) : [h("span", { class: "muted small" }, "여기에 문장이 만들어져요")]));
        clear(bank).append(...q.chips.map((w, k) => h("button", { class: "chip", disabled: picked.some(p => p.k === k), onclick: () => { if (answered) return; picked.push({ w, k }); paint(); } }, w)));
      };
      paint();
      body.append(slot, bank, h("button", { class: "btn primary wide", onclick: e => check(picked.map(p => p.w).join(" "), null) }, "확인"));
    }
    // 찍지 않고 모른다고 말할 수 있게 (배치 시험이 운으로 올라가지 않도록, 틀린 것으로 센다)
    body.append(h("button", { class: "btn ghost sm idk", onclick: () => check(null, null) }, "모르겠어요"));
    root.append(top, body, fb);
  };
  step();
  return root;
}
const pick = a => a[Math.floor(Math.random() * a.length)];
