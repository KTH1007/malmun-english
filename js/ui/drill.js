// 듣고 말하기 문제: 영어 소리가 먼저 나오고, 글자 없이 듣고 그대로 말한다.
// 영어 글자와 한국어 뜻은 버튼을 눌러야 보인다. 점수는 첫 번째 시도로 매기고, 다시 말해 보는 건 연습으로 둔다.
// items: [{ en, ko, type, srsKey? }]
import { h, icon, clear, bar } from "./dom.js";
import { speakCheck } from "./speak.js";
import { addMiss, markResult } from "../core/srs.js";

// autoplay: 문제마다 영어를 먼저 들려줄지 (내 말로 만들기는 끄고 한국어 뜻을 보여 준다)
// say: 영어를 들려주는 방법 (원어민 속도 등). 없으면 보통 속도.
export function speakDrill(app, items, { src = "", review = false, onEach, onFinish, hint = "듣고 그대로 말해 보세요", autoplay = true, showKo = false, say }) {
  const play = say || (en => app.say(en));
  const root = h("div", { class: "drill" });
  let i = 0, correct = 0, combo = 0;
  const wrong = [];
  const step = () => {
    clear(root);
    app.speaker.stop();
    if (i >= items.length) { root.append(onFinish({ correct, total: items.length, wrong })); return; }
    const it = items[i];
    root.__d = it; // 테스트에서 지금 문제를 확인할 때 쓴다
    let first = null; // 첫 시도 결과
    const settle = ok => {
      if (first !== null) return;
      first = ok;
      if (ok) { correct++; combo++; } else { wrong.push(it); combo = 0; }
      app.store.update(s => {
        if (review && it.srsKey) markResult(s, it.srsKey, ok, app.today());
        else if (!ok) addMiss(s, { type: it.type || (it.en.split(/\s+/).length > 2 ? "sentence" : "word"), en: it.en, ko: it.ko, src }, app.today());
      });
      if (ok && [3, 5, 10].includes(combo)) app.sfx && app.sfx.play("combo");
      onEach && onEach(ok, it);
      next.disabled = false; skip.remove();
      status.textContent = ok ? (combo >= 2 ? `${combo}개 연속 통과` : "통과했어요") : "다시 말해 봐도 돼요. 점수는 첫 시도로 매겨요";
      status.className = `drill-status small ${ok ? "good" : "bad"}`;
    };
    const status = h("p", { class: "drill-status small muted", "aria-live": "polite" }, "");
    const next = h("button", { class: "btn primary wide drill-next", disabled: true, onclick: () => { i++; step(); } }, i + 1 < items.length ? "다음" : "결과 보기");
    const skip = h("button", { class: "btn ghost wide drill-skip", onclick: () => {
      settle(false);
      sc.querySelector(".sc-line")?.classList.remove("hidden-text");
      sc.querySelector(".sc-show-en")?.remove();
      play(it.en);
    } }, "모르겠어요, 정답 보기");
    const sc = speakCheck(app, { en: it.en, ko: it.ko, src, showText: false, showKo, record: false, miss: false, onResult: r => settle(r.pass) });
    root.append(
      h("div", { class: "quiz-top" }, bar(i, items.length, "quiz-bar"), h("span", { class: "small muted" }, `${i + 1}/${items.length}`)),
      h("div", { class: "card drill-card" }, h("p", { class: "q-type" }, it.prompt || hint), sc),
      status,
      h("div", { class: "drill-actions" }, next, skip));
    const mine = i;
    if (autoplay) setTimeout(() => { if (i === mine && root.isConnected) play(it.en); }, 300);
  };
  step();
  return root;
}
