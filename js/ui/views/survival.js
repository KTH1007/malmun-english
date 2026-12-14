// 생존 표현: 해외에서 말이 막혔을 때 바로 꺼내 쓰는 문장. 되묻기, 확인하기, 시간 벌기, 맞장구, 도움 요청.
// 묶음을 고르면 듣고 그대로 말하기로 연습한다.
import { h, icon, mascot } from "../dom.js";
import { speakDrill } from "../drill.js";
import { shuffle, rng } from "../../core/quiz.js";
import { XP } from "../../core/game.js";

export function survivalView(app, groupId) {
  const pack = app.extras.survival;
  if (!pack) return h("div", { class: "card center" }, h("h2", null, "생존 표현을 못 불러왔어요"), h("a", { class: "btn primary", href: "#practice" }, "연습으로"));
  const root = h("div", { class: "page survival" });
  if (!groupId) {
    root.append(
      h("h1", { class: "page-title" }, "생존 표현"),
      h("p", { class: "muted" }, "못 알아들었을 때, 말이 막혔을 때 바로 꺼내는 문장이에요. 소리를 듣고 그대로 말해요."),
      h("a", { class: "btn primary wide", href: "#survival/mix" }, icon("play", "ic sm"), "섞어서 10개"),
      h("div", { class: "list" }, pack.groups.map(g => h("a", { class: "list-item", href: `#survival/${g.id}` },
        h("span", { class: "pcard-ic" }, icon(g.icon || "chat")),
        h("span", { class: "grow" }, h("b", null, g.title), h("span", { class: "small muted" }, g.items[0].en)),
        h("span", { class: "small muted" }, `${g.items.length}개`)))));
    return root;
  }
  const all = pack.groups.flatMap(g => g.items);
  const g = pack.groups.find(x => x.id === groupId);
  const items = (g ? g.items : shuffle(all, rng(Date.now())).slice(0, 10)).map(x => ({ ...x, type: x.en.split(/\s+/).length > 2 ? "sentence" : "word" }));
  root.append(h("h1", { class: "page-title" }, g ? g.title : "생존 표현 섞어서"),
    speakDrill(app, items, { src: "survival", onEach: ok => { if (ok) app.award(XP.listen); }, onFinish: ({ correct, total }) =>
      h("div", { class: "card center" }, mascot(correct === total ? "wow" : "happy", 80), h("h2", null, `${correct}/${total} 통과`),
        h("p", { class: "muted" }, correct === total ? "실제 상황에서도 바로 나올 거예요." : "못 한 문장은 복습에 넣어 뒀어요."),
        h("a", { class: "btn primary", href: "#survival" }, "다른 묶음"),
        h("a", { class: "btn ghost", href: "#home" }, "학습 지도로")) }));
  return root;
}
