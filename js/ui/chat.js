// AI와 주고받는 대화 (Claude 페이지에서만). 상대는 쉬운 영어로 짧게 답하고, 내 문장을 고쳐 준다.
import { h, icon, clear, toast } from "./dom.js";
import { XP } from "../core/game.js";

export function aiChat(app, { title, partner, setting, goal, opener, maxTurns = 8, onTurn }) {
  const log = h("div", { class: "chat-log", "aria-live": "polite" });
  const history = [];
  const input = h("input", { class: "input", type: "text", placeholder: "영어로 답해 보세요 (모르면 한국어도 괜찮아요)", autocomplete: "off", enterkeyhint: "send" });
  const mic = h("button", { class: "icon-btn mic-sm", type: "button", "aria-label": "말로 답하기" }, icon("mic"));
  const send = h("button", { class: "btn primary", type: "submit" }, "보내기");
  const form = h("form", { class: "chat-input row gap-s" }, mic, input, send);
  let busy = false, turns = 0;

  const bubble = (who, text, extra) => {
    const b = h("div", { class: `bubble ${who}` },
      h("div", { class: "row gap-s top" }, h("div", { class: "grow" }, text), who === "ai" ? h("button", { class: "icon-btn sm", "aria-label": "듣기", onclick: () => app.say(text) }, icon("speaker", "ic sm")) : null),
      extra);
    log.append(b); b.scrollIntoView({ block: "end", behavior: "smooth" });
    return b;
  };
  const think = () => bubble("ai thinking", "...");

  async function turn(userText) {
    if (busy) return;
    busy = true; send.disabled = true;
    if (userText) { history.push({ who: "me", text: userText }); bubble("me", userText); }
    const wait = think();
    try {
      const r = await app.tutor.roleplay({ partner, setting, goal }, history);
      wait.remove();
      history.push({ who: "ai", text: r.reply });
      if (userText && (r.fix || r.better)) {
        const last = log.querySelectorAll(".bubble.me");
        const target = last[last.length - 1];
        target && target.append(h("div", { class: "fix" }, icon("sparkle", "ic xs"), r.fix || "", r.better ? h("div", { class: "better" }, r.better, " ", h("button", { class: "icon-btn sm", "aria-label": "듣기", onclick: () => app.say(r.better) }, icon("speaker", "ic sm"))) : null));
      }
      bubble("ai", r.reply, r.ko ? h("details", { class: "ko" }, h("summary", null, "뜻 보기"), r.ko) : null);
      app.say(r.reply);
      if (userText) { turns++; app.award(XP.roleplayTurn); app.bump("talk"); onTurn && onTurn(turns); }
      if (r.done || turns >= maxTurns) {
        log.append(h("div", { class: "chat-end" }, icon("check"), h("span", null, "대화 목표를 마쳤어요. 더 이어가도 좋아요.")));
      }
    } catch (e) {
      wait.remove();
      const msg = e && e.code === "not_granted" ? "AI 사용이 허용되지 않았어요. 대본 연습으로 해 볼까요?" : e && e.code === "rate_limited" ? "잠시 후에 다시 보내 주세요." : "AI 답을 못 받았어요. 다시 보내 볼까요?";
      bubble("ai err", msg);
      if (userText) { history.pop(); input.value = userText; log.querySelectorAll(".bubble.me")[log.querySelectorAll(".bubble.me").length - 1]?.remove(); }
    }
    busy = false; send.disabled = false;
  }

  form.addEventListener("submit", e => { e.preventDefault(); const v = input.value.trim(); if (!v) return; input.value = ""; turn(v); });
  let listening = false;
  mic.addEventListener("click", () => {
    if (listening) { app.listener.stop(); return; }
    if (!app.listener.available()) { toast("마이크를 쓸 수 없어 타이핑으로 해 주세요", "warn"); return; }
    listening = true; mic.classList.add("on");
    app.speaker.stop();
    app.listener.start({ lang: "en-US", onPartial: t => { input.value = t; }, onEnd: ({ text, error }) => { listening = false; mic.classList.remove("on"); if (text) { input.value = text; } else if (error && error !== "aborted") toast(error === "no-speech" ? "소리가 안 들렸어요. 다시 눌러 말해 보세요" : "음성 인식이 안 돼서 타이핑으로 해 주세요", "warn"); } });
  });

  const startBtn = h("button", { class: "btn primary wide" }, icon("chat", "ic sm"), "대화 시작");
  const startCard = h("div", { class: "card center" }, h("p", { class: "muted" }, "AI가 상대 역할을 해요. 짧게 말해도 괜찮아요. 처음 누를 때 AI 사용 허락을 한 번 물어봐요."), startBtn);
  startBtn.addEventListener("click", () => { startCard.remove(); if (opener) { history.push({ who: "ai", text: opener }); bubble("ai", opener); app.say(opener); } else turn(null); });
  return h("div", { class: "chat" }, title ? h("h3", null, title) : null, startCard, log, form);
}
