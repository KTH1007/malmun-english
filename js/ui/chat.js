// AI와 주고받는 대화 (Claude 페이지에서만). 상대는 쉬운 영어로 짧게 답하고, 내 문장을 고쳐 준다.
import { h, icon, clear, toast } from "./dom.js";
import { XP } from "../core/game.js";

// AI 오류를 쉬운 말로. 한도 초과(무료 키는 분당, 하루 횟수 제한이 있다)는 기다리면 풀린다.
export function tutorErrorText(e) {
  const c = e && e.code;
  if (c === "rate_limited") return `무료 사용 한도를 잠깐 넘었어요. ${Math.min(Math.max(e.retryAfter || 30, 5), 120)}초쯤 기다렸다가 다시 보내 주세요. 계속 이러면 오늘 한도를 다 쓴 거라 내일 풀려요.`;
  if (c === "bad_key") return "Gemini 키가 맞지 않아요. 나 탭 설정에서 키를 다시 넣어 주세요.";
  if (c === "no_model") return "고른 모델을 지금 쓸 수 없어요. 나 탭 설정에서 다른 모델을 골라 주세요.";
  if (c === "network") return "인터넷에 연결되지 않았어요. 연결을 확인하고 다시 보내 주세요.";
  if (c === "not_granted") return "AI 사용이 허용되지 않았어요. 대본 연습으로 해 볼까요?";
  return "AI 답을 못 받았어요. 다시 보내 볼까요?";
}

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
      const r = await app.tutor.roleplay({ partner, setting, goal }, history, app.track && app.track.target);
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
      const msg = tutorErrorText(e);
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
    app.listener.start({ lang: "en-US", onPartial: t => { input.value = t; }, onEnd: ({ text, error }) => { listening = false; mic.classList.remove("on"); if (text) { input.value = ""; turn(text); } else if (error && error !== "aborted") toast(error === "no-speech" ? "소리가 안 들렸어요. 다시 눌러 말해 보세요" : "음성 인식이 안 돼서 타이핑으로 해 주세요", "warn"); } });
  });

  const startBtn = h("button", { class: "btn primary wide" }, icon("chat", "ic sm"), "대화 시작");
  const startCard = h("div", { class: "card center" }, h("p", { class: "muted" }, app.tutor.name === "gemini" ? "마이크를 누르고 말하면 바로 보내져요. 내 말이 어색하면 말풍선 아래에 짧게 고쳐 줘요." : "AI가 상대 역할을 해요. 짧게 말해도 괜찮아요. 처음 누를 때 AI 사용 허락을 한 번 물어봐요."), startBtn);
  startBtn.addEventListener("click", () => { startCard.remove(); if (opener) { history.push({ who: "ai", text: opener }); bubble("ai", opener); app.say(opener); } else turn(null); });
  return h("div", { class: "chat" }, title ? h("h3", null, title) : null, startCard, log, form);
}
