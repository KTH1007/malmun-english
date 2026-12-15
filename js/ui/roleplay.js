// 대본 롤플레이 한 판: 상대 말은 소리로 먼저 나오고 글자는 버튼으로, 내 차례에는 한국어 뜻을 보고 영어로 말한다.
// 상황 롤플레이 화면과 오늘의 학습이 같이 쓴다.
import { h, clear } from "./dom.js";
import { speakCheck } from "./speak.js";
import { partnerBubble } from "./partner.js";

export function roleplayRunner(app, rp, { sayA, src = "roleplay", onDone }) {
  let i = 0, mine = 0, passed = 0;
  const log = h("div", { class: "chat-log" }), act = h("div");
  const root = h("div", { class: "rp-run" }, log, act);
  const run = () => {
    clear(act);
    while (i < rp.script.length && rp.script[i][0] === "A") {
      const l = rp.script[i++];
      log.append(partnerBubble(l[1], l[2], sayA));
      sayA(l[1]);
    }
    if (i >= rp.script.length) { act.append(onDone({ mine, passed })); return; }
    const l = rp.script[i];
    const sc = speakCheck(app, { en: l[1], ko: "", src, showText: false, onResult: r => {
      mine++; if (r.pass) passed++;
      log.append(h("div", { class: `bubble me ${r.pass ? "" : "weak"}` }, l[1])); i++; setTimeout(run, 700);
    } });
    act.append(h("div", { class: "card role-turn" }, h("p", { class: "small muted" }, "내 차례"), h("p", { class: "role-ko" }, l[2]), sc));
  };
  run();
  return root;
}
