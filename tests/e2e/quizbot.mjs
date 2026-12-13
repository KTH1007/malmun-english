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
