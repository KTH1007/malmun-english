// AI와 전화처럼 주고받는 대화 화면.
// 위: 통화 화면(말랑이, 지금 상태, 큰 말하기 버튼, 끊기). 아래: 카톡처럼 쌓이는 대화 목록.
// AI 말풍선: 다시 듣기, 번역 보기. 내 말풍선: 누르면 틀린 부분, 고친 문장, 원어민 표현.
// 흐름(누가 언제 말하는지)은 core/call.js의 CallSession이 정하고, 여기서는 그리기만 한다.
import { h, icon, clear, mascot } from "./dom.js";
import { XP } from "../core/game.js";
import { CallSession } from "../core/call.js";
import { reviewState } from "../platform/tutor.js";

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

const STATUS = {
  idle: "전화를 걸면 말랑이가 먼저 말을 걸어요",
  ai: "말랑이가 말하는 중이에요",
  listen: "듣고 있어요. 영어로 말해 보세요",
  think: "답을 생각하는 중이에요",
  wait: "버튼을 누르고 말해 주세요",
  ended: "통화가 끝났어요"
};
const TALK = { ai: "끊고 내가 말하기", listen: "다 말했어요", think: "기다려 주세요", wait: "말하기" };
const mmss = s => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

// 내 말풍선을 눌렀을 때 아래에서 올라오는 첨삭 창
export function reviewSheet(app, said, review) {
  const close = () => { back.remove(); document.removeEventListener("keydown", esc); };
  const esc = e => { if (e.key === "Escape") close(); };
  const listen = text => h("button", { class: "icon-btn sm", type: "button", "aria-label": "듣기", onclick: () => app.sayAi(text) }, icon("speaker", "ic sm"));
  const state = reviewState(review, said);
  const body = h("div", { class: "rv-body" },
    h("div", { class: "rv-said" }, h("span", { class: "rv-label" }, "내가 한 말"), h("p", null, said)));
  if (state === "fix") {
    body.append(h("div", { class: "rv-block" }, h("span", { class: "rv-label" }, `틀린 부분 ${review.errors.length}개`),
      h("ul", { class: "rv-errors" }, review.errors.map(e => h("li", null,
        e.wrong || e.right ? h("div", { class: "rv-pair" }, e.wrong ? h("span", { class: "rv-wrong" }, e.wrong) : null, e.wrong && e.right ? h("span", { class: "rv-arrow" }, "->") : null, e.right ? h("span", { class: "rv-right" }, e.right) : null) : null,
        e.why ? h("p", { class: "small" }, e.why) : null)))));
    if (review.corrected) body.append(h("div", { class: "rv-block" }, h("span", { class: "rv-label" }, "고친 문장"),
      h("div", { class: "row gap-s top" }, h("p", { class: "grow rv-en" }, review.corrected), listen(review.corrected))));
  } else if (state === "good") {
    body.append(h("p", { class: "rv-good" }, icon("check", "ic sm"), "잘 말했어요. 틀린 곳이 없어요."));
  } else if (state === "none") {
    body.append(h("p", { class: "muted" }, "이 말은 첨삭을 받지 못했어요."));
  }
  if (review && review.natural && state !== "good") {
    body.append(h("div", { class: "rv-block rv-native" }, h("span", { class: "rv-label" }, state === "fix" ? "원어민은 이렇게 말해요" : "틀린 데는 없어요. 원어민은 이렇게도 말해요"),
      h("div", { class: "row gap-s top" }, h("p", { class: "grow rv-en" }, review.natural), listen(review.natural)),
      review.natural_ko ? h("p", { class: "small muted" }, review.natural_ko) : null));
  } else if (review && review.natural && state === "good" && review.natural_ko) {
    body.append(h("p", { class: "small muted" }, review.natural_ko));
  }
  const sheet = h("div", { class: "rv-sheet", role: "dialog", "aria-modal": "true", "aria-label": "내 말 첨삭" },
    h("div", { class: "rv-head" }, h("b", null, "내 말 첨삭"), h("button", { class: "icon-btn", type: "button", "aria-label": "닫기", onclick: close }, icon("x"))),
    body);
  const back = h("div", { class: "rv-back", onclick: e => { if (e.target === back) close(); } }, sheet);
  document.addEventListener("keydown", esc);
  document.body.append(back);
  return back;
}

export function aiChat(app, { title, partner, setting, goal, opener, maxTurns = 8, onTurn }) {
  const log = h("div", { class: "chat-log kakao", "aria-live": "polite" });
  const status = h("p", { class: "call-status", "aria-live": "polite" }, STATUS.idle);
  const timer = h("span", { class: "call-timer" }, "00:00");
  const partial = h("p", { class: "call-partial" });
  const note = h("p", { class: "call-note small", hidden: "" });
  const face = h("div", { class: "call-face" }, mascot("happy", 64));
  const talkBtn = h("button", { class: "call-talk", type: "button", disabled: "" }, icon("mic"), h("span", null, "말하기"));
  const kbdBtn = h("button", { class: "call-round call-kbd", type: "button", "aria-label": "글자로 쓰기", disabled: "" }, icon("keyboard"));
  const endBtn = h("button", { class: "call-round call-end", type: "button", "aria-label": "전화 끊기", disabled: "" }, icon("phone"));
  const input = h("input", { class: "input", type: "text", placeholder: "영어로 써 보세요 (모르면 한국어도 괜찮아요)", autocomplete: "off", enterkeyhint: "send" });
  const form = h("form", { class: "chat-input row gap-s", hidden: "" }, input, h("button", { class: "btn primary", type: "submit" }, "보내기"));
  const dial = h("button", { class: "btn primary wide call-dial", type: "button" }, icon("phone", "ic sm"), "전화 걸기");
  const startCard = h("div", { class: "call-start" },
    h("p", { class: "small muted" }, "전화처럼 말로 주고받아요. 말랑이가 말을 마치면 저절로 듣고, 내가 말을 멈추면 저절로 보내요. 말풍선은 아래에 쌓여요."),
    h("p", { class: "small muted" }, "AI 말은 다시 듣거나 번역을 볼 수 있고, 내 말풍선을 누르면 틀린 부분과 원어민 표현을 보여 줘요."),
    dial);
  const head = h("div", { class: "call-head card" },
    h("div", { class: "row gap top" }, face,
      h("div", { class: "grow" }, h("div", { class: "row between" }, h("b", { class: "call-name" }, "말랑이"), timer),
        title ? h("p", { class: "small muted" }, title) : null, status, partial)),
    note,
    h("div", { class: "call-ctrls" }, kbdBtn, talkBtn, endBtn));
  const root = h("div", { class: "chat call" }, head, startCard, log, form);

  const meBubbles = new Map(); // id -> { el, text, review }
  let doneShown = false, t0 = 0, tick = null;

  const scroll = el => { try { el.scrollIntoView({ block: "end", behavior: "smooth" }); } catch {} };
  const showNote = (text, tone = "") => { note.textContent = text; note.className = `call-note small ${tone}`; note.hidden = !text; };

  const aiBubble = (text, ko) => {
    const koBox = h("p", { class: "ko", hidden: "" }, ko || "");
    const koBtn = ko ? h("button", { class: "chip-btn", type: "button", onclick: () => { koBox.hidden = !koBox.hidden; koBtn.classList.toggle("on", !koBox.hidden); koBtn.lastChild.textContent = koBox.hidden ? "번역" : "번역 숨기기"; } }, icon("translate", "ic xs"), h("span", null, "번역")) : null;
    const row = h("div", { class: "msg ai" }, h("div", { class: "msg-face" }, mascot("happy", 30)),
      h("div", { class: "bubble ai" }, h("p", { class: "msg-text" }, text), koBox,
        h("div", { class: "msg-tools" },
          h("button", { class: "chip-btn listen", type: "button", "aria-label": "다시 듣기", onclick: () => app.sayAi(text) }, icon("speaker", "ic xs"), h("span", null, "다시 듣기")),
          koBtn)));
    log.append(row); scroll(row);
    return row;
  };
  const meBubble = (id, text) => {
    const badge = h("span", { class: "rv-badge wait" }, "확인 중");
    const el = h("button", { class: "bubble me", type: "button", "aria-label": "내 말 첨삭 보기" }, h("span", { class: "msg-text" }, text), badge);
    const rec = { el, text, review: null, badge };
    el.addEventListener("click", () => { if (rec.review) reviewSheet(app, text, rec.review); });
    const row = h("div", { class: "msg me" }, el);
    log.append(row); scroll(row);
    meBubbles.set(id, rec);
  };
  const setBadge = (rec, review) => {
    rec.review = review;
    const st = reviewState(review, rec.text);
    const n = st === "fix" ? review.errors.length : 0;
    rec.badge.className = `rv-badge ${st}`;
    rec.badge.textContent = st === "fix" ? `고칠 점 ${n}` : st === "tip" ? "더 자연스럽게" : st === "good" ? "좋아요" : "";
    rec.el.classList.toggle("has-fix", st === "fix");
  };

  const say = text => {
    // 미리 만든 음성 파일이 있는 문장(대본 첫 마디)은 파일로, 나머지는 AI 목소리로
    if (app.speaker.has && app.speaker.has(text)) return app.say(text).then(ok => ({ ok: !!ok, via: "file" }));
    return app.sayAi(text);
  };
  const listen = ({ onPartial }) => new Promise(resolve => {
    if (!app.listener.available()) return resolve({ text: "", error: "unavailable" });
    app.listener.start({ lang: "en-US", onPartial, onEnd: resolve, maxMs: 15000 });
  });

  const call = new CallSession({
    ask: history => app.tutor.roleplay({ partner, setting, goal }, history, app.track && app.track.target),
    speak: say,
    listen,
    stopListen: () => app.listener.stop(),
    stopSpeak: () => { app.aiVoice.stop(); app.speaker.stop(); },
    emit: ev => paint(ev)
  }, { opener });

  function paint(ev) {
    switch (ev.type) {
      case "state": {
        const s = ev.state;
        root.dataset.state = s;
        status.textContent = STATUS[s] || "";
        if (s !== "listen") partial.textContent = "";
        face.className = `call-face ${s === "ai" ? "speaking" : s === "listen" ? "hearing" : ""}`;
        talkBtn.disabled = s === "think" || s === "ended" || s === "idle";
        talkBtn.lastChild.textContent = TALK[s] || "말하기";
        talkBtn.classList.toggle("on", s === "listen");
        endBtn.disabled = s === "ended" || s === "idle";
        kbdBtn.disabled = s === "ended" || s === "idle";
        if (s === "ended") ended(ev.turns || 0);
        break;
      }
      case "partial": partial.textContent = ev.text; break;
      case "ai": aiBubble(ev.text, ev.ko); break;
      case "me": meBubble(ev.id, ev.text); break;
      case "review": { const rec = meBubbles.get(ev.id); if (rec) setBadge(rec, ev.review); break; }
      case "unsent": {
        const rec = meBubbles.get(ev.id);
        if (rec) {
          rec.badge.className = "rv-badge err"; rec.badge.textContent = "못 보냄";
          rec.el.parentNode.append(h("button", { class: "chip-btn retry", type: "button", onclick: e => { e.currentTarget.remove(); rec.el.parentNode.remove(); meBubbles.delete(ev.id); call.retry(); } }, icon("repeat", "ic xs"), h("span", null, "다시 보내기")));
        }
        break;
      }
      case "error": {
        const row = h("div", { class: "msg ai" }, h("div", { class: "bubble ai err" }, tutorErrorText(ev.error)));
        log.append(row); scroll(row);
        break;
      }
      case "turn":
        app.award(XP.roleplayTurn); app.bump("talk"); onTurn && onTurn(ev.turns);
        if (!doneShown && (ev.done || ev.turns >= maxTurns)) {
          doneShown = true;
          log.append(h("div", { class: "chat-end" }, icon("check"), h("span", null, "대화 목표를 마쳤어요. 더 이어가도 좋아요.")));
        }
        break;
      case "voice":
        if (ev.via === "phone") showNote(voiceWhy(), "warn");
        else if (ev.via === "gemini") showNote("");
        break;
      case "voice-trouble":
        showNote("AI 목소리가 안 나왔어요. 볼륨을 올리거나 무음 모드를 꺼 보세요. 말풍선의 글자와 번역으로도 볼 수 있어요.", "warn");
        break;
      case "mic-trouble":
        showNote(ev.error === "not-allowed" || ev.error === "service-not-allowed" ? "마이크 사용이 막혀 있어요. 설정에서 마이크를 허용하거나 키보드로 써 주세요." : "이 폰은 저절로 듣기가 안 돼서, 말할 때마다 말하기 버튼을 눌러 주세요.", "warn");
        break;
      case "quiet":
        showNote("소리가 안 들렸어요. 준비되면 말하기를 눌러 주세요.");
        break;
    }
  }
  function voiceWhy() {
    const n = app.aiVoice && app.aiVoice.note;
    const base = "AI 목소리를 폰 음성으로 읽고 있어요. 무음 모드면 안 들릴 수 있어요.";
    if (n === "limit") return "무료 AI 목소리 한도에 걸려서 지금은 폰 음성으로 읽어요. 무음 모드면 안 들릴 수 있어요. 잠시 뒤에 다시 Gemini 음성으로 돌아가요.";
    if (app.tutor.name === "gemini" && app.aiVoice && app.aiVoice.synth && Array.isArray(app.aiVoice.synth.found) && !app.aiVoice.synth.found.length) return "이 키로는 AI 목소리 모델을 쓸 수 없어 폰 음성으로 읽고 있어요. 무음 모드면 안 들릴 수 있어요.";
    return base;
  }
  function ended(turns) {
    clearInterval(tick);
    form.hidden = true;
    const recs = [...meBubbles.values()];
    const fixes = recs.filter(r => r.review && reviewState(r.review, r.text) === "fix").length;
    const again = h("button", { class: "btn primary sm", type: "button", onclick: () => { const fresh = aiChat(app, { title, partner, setting, goal, opener, maxTurns, onTurn }); root.replaceWith(fresh); } }, icon("phone", "ic sm"), "다시 걸기");
    log.append(h("div", { class: "call-summary card" },
      h("b", null, `통화 ${mmss(Math.round((Date.now() - t0) / 1000))}, 내가 ${turns}번 말했어요`),
      h("p", { class: "small muted" }, fixes ? `고칠 점이 있는 말이 ${fixes}개 있어요. 빨간 표시가 있는 내 말풍선을 눌러 다시 보세요.` : turns ? "고칠 점 없이 잘 말했어요." : "다음엔 한두 마디라도 말해 봐요."),
      again));
  }

  dial.addEventListener("click", () => {
    startCard.remove();
    // 이 누름 안에서 소리 재생을 열어 둔다(아이폰은 눌림 없이 처음 소리를 못 낸다)
    app.speaker.stop();
    t0 = Date.now();
    tick = setInterval(() => {
      if (!root.isConnected) { clearInterval(tick); call.end(); return; } // 다른 화면으로 가면 통화 끝
      timer.textContent = mmss(Math.round((Date.now() - t0) / 1000));
    }, 1000);
    call.start();
  });
  talkBtn.addEventListener("click", () => call.talk());
  endBtn.addEventListener("click", () => call.end());
  kbdBtn.addEventListener("click", () => { form.hidden = !form.hidden; kbdBtn.classList.toggle("on", !form.hidden); if (!form.hidden) { call.hold(); input.focus(); } });
  form.addEventListener("submit", e => { e.preventDefault(); const v = input.value.trim(); if (!v) return; if (call.type(v)) input.value = ""; });
  root.call = call; // 테스트와 디버깅용
  return root;
}
