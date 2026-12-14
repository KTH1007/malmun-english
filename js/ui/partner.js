// 상대 말 말풍선: 소리로 먼저 듣고, 글자와 뜻은 글자 보기를 눌러야 보인다 (수업 역할극과 상황 롤플레이가 같이 쓴다)
import { h, icon } from "./dom.js";

export function partnerBubble(en, ko, say) {
  const text = h("div", { class: "rp-text", hidden: true }, h("div", null, en), ko ? h("div", { class: "ko small" }, ko) : null);
  const peek = h("button", { class: "ko-peek small", onclick: () => { text.hidden = false; peek.remove(); } }, "글자 보기");
  return h("div", { class: "bubble ai" }, h("div", { class: "row gap-s top" }, h("div", { class: "grow" }, peek, text),
    h("button", { class: "icon-btn sm", "aria-label": "다시 듣기", onclick: () => say(en) }, icon("speaker", "ic sm"))));
}
