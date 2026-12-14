// 퀴즈 자동 풀이: 화면의 지금 문제(__q)를 보고 정답(또는 일부러 오답)을 누른다.
import { sleep } from "./harness.mjs";
export async function solveQuiz(H, { wrongFirst = 0, allWrong = false, max = 60 } = {}) {
  let n = 0, wrong = 0;
  for (let k = 0; k < max * 3; k++) {
    const quiz = H.$(".quiz");
    if (!quiz || !H.$(".quiz-body")) return { n, wrong };
    const q = quiz.__q;
    const fb = H.$(".feedback.show");
    if (fb) { await H.click(".feedback .btn"); n++; continue; }
    const beWrong = allWrong || wrong < wrongFirst;
    if (q.kind === "build") {
      const want = q.answer.replace(/[.,!?]/g, "").toLowerCase().split(/\s+/);
      const seq = beWrong ? [...want].reverse() : want;
      const used = new Set();
      for (const wd of seq) {
        const chip = H.$$(".bank .chip").find((c, i) => !c.disabled && !used.has(i) && c.textContent.replace(/[.,!?]/g, "").toLowerCase() === wd);
        if (chip) await H.click(chip);
      }
      await H.click(".quiz-body .btn.primary");
    } else {
      const choices = H.$$(".choice");
      const right = choices.find(c => c.dataset.v === q.answer);
      await H.click(beWrong ? choices.find(c => c !== right) : right);
    }
    if (beWrong) wrong++;
    await sleep(5);
  }
  return { n, wrong };
}

// 듣고 말하기 문제 자동 풀이: 지금 문제(__d)의 영어를 말한 것으로 한다. 일부러 틀릴 때는 앞 단어 하나만.
// say(text): 가짜 음성 인식이 들을 말을 정하는 함수. 없으면 타이핑 칸에 쓴다.
export async function solveDrill(H, { say, wrongFirst = 0, allWrong = false, skipFirst = 0, max = 40 } = {}) {
  let n = 0, wrong = 0, skipped = 0;
  for (let k = 0; k < max; k++) {
    const d = H.$(".drill");
    if (!d || !d.__d || !H.$(".drill .drill-next")) return { n, wrong };
    const it = d.__d;
    if (skipped < skipFirst) { skipped++; wrong++; await H.click(".drill .drill-skip"); }
    else {
      const beWrong = allWrong || wrong < wrongFirst;
      const text = beWrong ? "zzz" : it.en;
      if (say && H.$(".drill .mic")) { say(text); await H.click(".drill .mic"); await sleep(40); }
      else {
        const box = H.$(".drill .sc-type");
        if (box.hidden) await H.click(".drill .sc-actions .btn", "타이핑");
        H.type(H.$(".drill .sc-type input"), text);
        box.dispatchEvent(new box.ownerDocument.defaultView.Event("submit", { cancelable: true, bubbles: true }));
        await sleep(10);
      }
      if (beWrong) wrong++;
    }
    const next = H.$(".drill .drill-next");
    if (next.disabled) throw new Error("결과가 안 나왔어요: " + H.text(d).slice(0, 200));
    await H.click(next); n++;
    await sleep(5);
  }
  return { n, wrong };
}
