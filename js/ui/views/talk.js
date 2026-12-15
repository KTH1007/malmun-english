// 혼자 말하기: 오픽처럼 질문을 듣고 혼자 길게 이어 말한다.
// 목표 시간과 문장 수는 단계가 올라갈수록 늘어난다. 막히면 힌트를 한 단계씩 연다.
import { h, icon, clear, mascot, toast, bar } from "../dom.js";
import { speakButtons } from "../speak.js";
import { measure, answerLevel } from "../../core/rubric.js";
import { tokens } from "../../core/match.js";
import { TALK_GOALS, LINKERS, talkGoal, talkPool, questionType, talkedToday } from "../../core/talk.js";

const XP_FIRST = 15, XP_AGAIN = 5;

export function talkView(app) {
  const root = h("div", { class: "page talk" });
  const tr = app.track, today = app.today();
  const pool = talkPool(tr, app.store.state, today);
  const goal = talkGoal(tr, app.store.state);
  let qi = 0, listening = false, timer = null, spoken = 0, since = 0, empties = 0;
  const stopAll = () => { clearInterval(timer); timer = null; if (listening) { listening = false; app.listener.stop(); } app.speaker.stop(); };

  if (!pool.length) {
    root.append(h("div", { class: "card center" }, mascot("happy", 80), h("h2", null, "첫 과를 먼저 시작해요"), h("p", { class: "muted" }, "연 과의 질문으로 혼자 말하기를 해요."), h("a", { class: "btn primary", href: "#home" }, "학습 지도로")));
    return root;
  }

  const ask = () => {
    stopAll(); spoken = 0; empties = 0;
    const q = pool[qi % pool.length];
    const type = questionType(q.q);
    const qText = h("p", { class: "q-text", hidden: true }, q.q);
    const qKo = h("p", { class: "muted", hidden: true }, q.qko);
    const box = h("textarea", { class: "answer-box", rows: 6, placeholder: "말한 내용이 여기에 적혀요. 직접 써도 돼요", "aria-label": "내 답" });
    const clock = h("span", { class: "clock" }, "0:00");
    const meter = h("div", { class: "talk-meter" });
    const timeBar = h("div");
    const paint = () => {
      const m = measure(box.value);
      const sec = Math.floor(spoken / 1000);
      clock.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
      clear(timeBar).append(bar(Math.min(sec, goal.secs), goal.secs, "talk-bar"));
      clear(meter).append(
        h("span", { class: `pill ${sec >= goal.secs ? "on" : ""}` }, `${sec}/${goal.secs}초`),
        h("span", { class: `pill ${m.sentences >= goal.sentences ? "on" : ""}` }, `${m.sentences}/${goal.sentences}문장`),
        h("span", { class: "pill" }, `${tokens(box.value).length}단어`));
    };
    box.addEventListener("input", paint);
    const mic = h("button", { class: "btn mic big wide", "aria-pressed": "false" }, icon("mic"), h("span", null, "말하기 시작"));
    const setMic = on => { mic.classList.toggle("on", on); mic.setAttribute("aria-pressed", String(on)); mic.querySelector("span").textContent = on ? "그만 말하기" : "말하기 시작"; };
    let base = "";
    const listen = () => {
      base = box.value ? box.value.trim() + " " : "";
      app.listener.start({ lang: "en-US", continuous: true, maxMs: goal.secs * 1000 + 60000,
        onPartial: t => { box.value = base + t; paint(); },
        onEnd: ({ text: t, error }) => {
          if (t) { box.value = (base + t).trim(); empties = 0; } else empties++;
          paint();
          const quiet = !error || error === "no-speech";
          if (listening && quiet && empties < 3) { listen(); return; }
          const wasOn = listening;
          stopClock(); listening = false; setMic(false);
          if (wasOn && quiet) toast("소리가 안 들려서 마이크를 껐어요. 다시 누르면 이어서 들어요.", "warn");
          else if (error && error !== "aborted" && error !== "no-speech") toast("음성 인식이 멈췄어요. 다시 누르거나 아래 칸에 써서 이어 가요.", "warn");
        } });
    };
    const startClock = () => { since = Date.now(); clearInterval(timer); timer = setInterval(() => { spoken += Date.now() - since; since = Date.now(); paint(); }, 500); };
    const stopClock = () => { if (timer) { spoken += Date.now() - since; clearInterval(timer); timer = null; } };
    mic.onclick = () => {
      if (listening) { listening = false; app.listener.stop(); stopClock(); setMic(false); paint(); return; }
      if (!app.listener.available()) { toast("이 기기에선 음성 인식이 안 돼요. 아래 칸에 써서 연습해요.", "warn"); box.focus(); return; }
      app.speaker.stop(); listening = true; empties = 0; setMic(true); startClock(); listen();
    };

    // 힌트: 첫 문장 틀 -> 이어 주는 말 -> 예시 답변
    let hintLv = 0;
    const hints = h("div", { class: "stack talk-hints" });
    const opener = q.template ? q.template.replace(/\{[^}]*\}/g, "...") : "";
    const hintBtn = h("button", { class: "btn ghost wide", onclick: () => {
      hintLv++;
      if (hintLv === 1) hints.append(h("div", { class: "tip-card" }, h("p", { class: "small muted" }, "이렇게 시작해 보세요"), h("p", null, opener || q.sample.split(/(?<=[.!?])\s/)[0])));
      if (hintLv === 2) hints.append(h("div", { class: "tip-card" }, h("p", { class: "small muted" }, "말이 끊기면 이 말로 이어 가요"), h("div", { class: "chips wrap" }, LINKERS.map(w => h("button", { class: "chip", onclick: () => app.say(w.replace(",", "")) }, w)))));
      if (hintLv === 3) hints.append(h("div", { class: "tip-card" }, h("p", { class: "small muted" }, "예시 답변. 듣고 내 이야기로 바꿔 말해 보세요"), h("p", null, q.sample), speakButtons(app, q.sample)));
      hintBtn.lastChild.textContent = hintLv >= 3 ? "힌트를 다 봤어요" : `힌트 더 보기 (${hintLv}/3)`;
      if (hintLv >= 3) hintBtn.disabled = true;
    } }, icon("sparkle", "ic sm"), h("span", null, "막히면 힌트 (0/3)"));

    const finish = () => {
      stopAll(); stopClock();
      const text = box.value.trim();
      const m = measure(text), lv = answerLevel(type, text);
      const sec = Math.round(spoken / 1000);
      if (tokens(text).length < 3) { toast("한두 마디라도 말하거나 써 주세요", "warn"); return; }
      const first = !talkedToday(app.store.state, today);
      app.store.update(s => {
        s.stats.talks = (s.stats.talks || 0) + 1;
        s.stats.talkLast = Date.now();
        s.stats.talkBest = Math.max(s.stats.talkBest || 0, tokens(text).length);
      });
      app.award(first ? XP_FIRST : XP_AGAIN, "혼자 말하기");
      const metTime = sec >= goal.secs || !app.listener.available(), metSent = m.sentences >= goal.sentences;
      const tips = [];
      if (!metSent) tips.push(`문장을 ${goal.sentences}개까지 늘려 봐요. And, Because, For example로 이어 가면 쉬워요.`);
      if (!metTime && app.listener.available()) tips.push(`${goal.secs}초까지 멈추지 말고 이어 말해 봐요. 같은 말을 다른 말로 다시 해도 괜찮아요.`);
      if (type === "experience" && !m.past) tips.push("지난 일을 묻는 질문이라 went, was, had처럼 과거형으로 말해야 해요.");
      if (m.link < 2) tips.push("and, because, so 같은 이어 주는 말을 두 번 이상 써 봐요.");
      clear(root).append(
        h("div", { class: "card center result" }, mascot(metSent && metTime ? "wow" : "happy", 90),
          h("h2", null, metSent && metTime ? "목표만큼 말했어요" : "좋아요, 조금만 더"),
          h("div", { class: "talk-meter" },
            h("span", { class: `pill ${metTime ? "on" : ""}` }, app.listener.available() ? `${sec}초 말함` : "타이핑"),
            h("span", { class: `pill ${metSent ? "on" : ""}` }, `${m.sentences}문장`),
            h("span", { class: "pill" }, `${m.words}단어`),
            h("span", { class: `pill lv-${lv.level}` }, `이 답의 수준 약 ${lv.level}`)),
          h("p", { class: "small muted" }, "수준은 연습용 추정이에요. 공식 점수가 아니에요.")),
        tips.length ? h("div", { class: "card" }, h("h3", null, "다음엔 이렇게"), h("ul", { class: "tips" }, tips.slice(0, 3).map(t => h("li", null, t)))) : null,
        h("div", { class: "card" }, h("h3", null, "내가 한 말"), h("p", null, text),
          h("details", { class: "sample" }, h("summary", null, "예시 답변과 비교"), h("p", null, q.sample, " ", speakButtons(app, q.sample)))),
        h("div", { class: "stack" },
          h("button", { class: "btn primary wide", onclick: () => { qi++; ask(); } }, "다른 질문으로 한 번 더"),
          h("button", { class: "btn ghost wide", onclick: () => ask() }, "같은 질문 다시"),
          h("a", { class: "btn ghost wide", href: "#home" }, "학습 지도로")));
    };

    clear(root).append(
      h("h1", { class: "page-title" }, "혼자 말하기"),
      h("p", { class: "muted" }, `누가 물어봤다고 생각하고 질문을 듣고 혼자 이어 말해요. 오픽 말하기도 이 방식이에요. 지금 단계 목표는 ${goal.secs}초, ${goal.sentences}문장이에요.`),
      h("div", { class: "card mock-card" },
        h("div", { class: "row between" }, h("span", { class: "pill" }, q.title), clock),
        h("div", { class: "row center" }, h("button", { class: "big-play", "aria-label": "질문 듣기", onclick: () => app.say(q.q, 0.95) }, icon("speaker", "ic xl"))),
        h("div", { class: "row center gap wrap" },
          h("button", { class: "btn ghost sm", onclick: () => app.say(q.q, 0.75) }, icon("turtle", "ic sm"), "천천히"),
          h("button", { class: "btn ghost sm talk-show-q", onclick: e => { qText.hidden = !qText.hidden; e.currentTarget.lastChild.textContent = qText.hidden ? "질문 글자 보기" : "글자 숨기기"; } }, icon("eye", "ic sm"), h("span", null, "질문 글자 보기")),
          h("button", { class: "btn ghost sm talk-show-ko", onclick: e => { qKo.hidden = !qKo.hidden; e.currentTarget.lastChild.textContent = qKo.hidden ? "뜻 보기" : "뜻 숨기기"; } }, icon("eye", "ic sm"), h("span", null, "뜻 보기"))),
        qText, qKo),
      h("div", { class: "card" }, meter, timeBar, app.listener.available() ? mic : null, box),
      hintBtn, hints,
      h("div", { class: "row gap two" },
        h("button", { class: "btn ghost", onclick: () => { qi++; ask(); } }, "다른 질문"),
        h("button", { class: "btn primary talk-done", onclick: finish }, "다 말했어요")));
    paint();
    setTimeout(() => { if (root.isConnected && pool[qi % pool.length] === q) app.say(q.q, 0.95); }, 300);
  };
  ask();
  return { el: root, cleanup: stopAll };
}
