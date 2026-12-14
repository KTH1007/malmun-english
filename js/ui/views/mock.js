// 오픽 실전 모의고사: 15문항을 듣고 시간 안에 말한다. 끝나면 예상 등급(연습용 추정치)과 고칠 점.
import { h, icon, clear, mascot, toast, bar, confirmBox } from "../dom.js";
import { buildMock, estimateGrade, gradeRank, surveyTopics, defaultHard } from "../../core/opic.js";
import { XP } from "../../core/game.js";
import { tokens } from "../../core/match.js";

const TYPE_KO = { intro: "자기소개", describe: "묘사", routine: "루틴", experience: "경험", compare: "비교", issue: "사회 이슈", "roleplay-ask": "롤플레이 질문하기", "roleplay-solve": "롤플레이 문제 해결" };
export const GRADE_SOURCES = [
  ["ACTFL 말하기 능력 기준 2024 (PDF)", "https://www.isbe.net/Documents/ACTFL-Proficiency-Guidelines-2024.pdf"],
  ["ACTFL 등급별 설명 (미네소타대)", "https://cla.umn.edu/language-center/students/language-testing/actfl-testing/actfl-level-descriptions"],
  ["오픽 공식 등급표를 옮겨 정리한 글", "https://speakshark.com/blog/opic-levels-grades-explained"]
];

export function gradeNote() {
  return h("div", { class: "note-box small" },
    h("b", null, "예상 등급은 연습용 추정치예요"),
    h("p", null, "공식 점수가 아니에요. 오픽은 사람 평가자가 15문항 전체를 듣고 종합해서 매기는데, 이 앱은 받아 적은 글자로 답의 길이, 문장 수, 이어 주는 말, 시제, 롤플레이 과제를 봐요. 발음, 억양, 말 속도는 보지 못해서 실제와 차이가 날 수 있고, IH와 AL로 갈수록 더 불확실해요."),
    h("p", null, "한 문항에 이 정도는 말해야 해당 등급이 나와요: IM2 약 55단어, IM3 약 85단어, IH 약 120단어, AL 약 160단어 이상. 길이만 채우면 안 되고, 경험 질문은 과거형, 비교 질문은 예전과 지금, 롤플레이는 질문 세 개나 대안 두 개가 들어가야 해요."),
    h("p", null, "기준은 아래 공개 자료를 우리말로 요약해 만들었어요."),
    h("ul", null, GRADE_SOURCES.map(([t, u]) => h("li", null, h("a", { href: u, target: "_blank", rel: "noopener" }, t)))));
}

export function mockView(app) {
  const root = h("div", { class: "mock" });
  const target = app.track.target || "IM3";
  const secs = (app.extras.mock && app.extras.mock.answerSeconds) || 90;
  let qs = [], answers = [], i = 0, timer = null, listening = false, startedAt = 0;

  const stopAll = () => { clearInterval(timer); timer = null; if (listening) { listening = false; app.listener.stop(); } app.speaker.stop(); };

  // 사전 설문과 난이도: 실제 오픽처럼 고른 주제에서 질문이 나오고, 자기 평가가 높으면 고난도 문항이 나온다
  const saved = (app.store.state.settings.mockSurvey) || {};
  let topics = (saved.topics || []).filter(t => surveyTopics(app.extras.mock).includes(t));
  // 난이도는 같은 목표일 때만 지난 선택을 따른다 (목표를 바꾸면 그 목표의 기본값부터)
  let hard = saved.hard === undefined || saved.target !== target ? defaultHard(target) : !!saved.hard;

  const intro = () => {
    app.leaveGuard = null;
    const last = app.store.state.mocks.slice(-1)[0];
    const all = surveyTopics(app.extras.mock);
    const count = h("span", { class: "small muted" });
    const paintCount = () => { count.textContent = topics.length >= 2 ? `${topics.length}개 골랐어요. 이 중 2개가 나와요.` : "2개 이상 고르면 그중에서 나와요. 안 고르면 아무 주제나 나와요."; };
    const chips = h("div", { class: "chips wrap" }, all.map(t => h("button", { class: `chip ${topics.includes(t) ? "on" : ""}`, "aria-pressed": String(topics.includes(t)), onclick: e => {
      topics = topics.includes(t) ? topics.filter(x => x !== t) : [...topics, t];
      e.currentTarget.classList.toggle("on", topics.includes(t)); e.currentTarget.setAttribute("aria-pressed", String(topics.includes(t))); paintCount();
    } }, t)));
    paintCount();
    const level = h("div", { class: "seg" }, [[false, "보통 (IM 목표)"], [true, "어렵게 (IH 이상)"]].map(([v, l]) => h("button", { class: hard === v ? "on" : "", onclick: e => { hard = v; level.querySelectorAll("button").forEach(b => b.classList.toggle("on", b === e.currentTarget)); } }, l)));
    const begin = () => {
      app.store.update(s => { s.settings = { ...s.settings, mockSurvey: { topics, hard, target }, t: Date.now() }; });
      qs = buildMock(app.extras.mock, Date.now(), { target, topics, hard }); answers = qs.map(() => ""); i = 0; question();
    };
    clear(root).append(
      h("h1", { class: "page-title" }, "오픽 모의고사"),
      h("div", { class: "card mock-intro" }, mascot("happy", 72),
        h("p", null, `실제 시험처럼 질문 15개를 듣고 바로 영어로 말해요. 목표는 ${target}이에요.`),
        h("ul", { class: "start-list small" },
          h("li", null, icon("speaker", "ic sm"), "질문은 소리로 나와요. 처음 한 번 듣고, 다시 듣기는 한 번 더 돼요."),
          h("li", null, icon("clock", "ic sm"), `한 문항에 ${secs}초 안팎으로 말해요.`),
          h("li", null, icon("mic", "ic sm"), app.listener.available() ? "말한 내용이 글자로 적혀요. 마이크가 안 되면 타이핑으로 해도 돼요." : "이 기기에선 음성 인식이 안 돼서 타이핑으로 답해요.")),
        last ? h("p", { class: "small muted" }, `지난번 예상 등급 ${last.grade} (${new Date(last.t).toLocaleDateString("ko-KR")})`) : null),
      h("div", { class: "card" }, h("h3", null, "1. 사전 설문: 말하고 싶은 주제"),
        h("p", { class: "small muted" }, "실제 시험도 처음에 고른 취미와 활동에서 질문이 나와요. 돌발 질문은 고르지 않은 주제에서 나와요."),
        chips, count),
      h("div", { class: "card" }, h("h3", null, "2. 자기 평가: 질문 난이도"),
        h("p", { class: "small muted" }, "실제 시험의 자기 평가 단계처럼, 어렵게를 고르면 마지막에 고난도 비교와 사회 이슈 질문이 나와요."),
        level),
      h("button", { class: "btn primary big wide", onclick: begin }, "시험 시작"),
      h("details", { class: "fold" }, h("summary", null, "예상 등급은 어떻게 매기나요?"), gradeNote()));
  };

  const question = () => {
    stopAll();
    // 시험 중 뒤로 가기를 누르면 먼저 물어본다
    app.leaveGuard = () => confirmBox({ title: "모의고사를 그만둘까요?", body: "지금까지 답은 저장되지 않아요.", ok: "그만두기", danger: true }).then(ok => { if (ok) stopAll(); return ok; });
    if (i >= qs.length) { finish(); return; }
    const q = qs[i];
    let replays = 1, showText = false; // 처음 자동 재생 뒤 다시 듣기는 한 번 (실제 시험과 같게)
    const text = h("p", { class: "mock-q", hidden: true }, q.q);
    const ko = h("p", { class: "small muted", hidden: true }, q.ko);
    const box = h("textarea", { class: "answer-box", rows: 6, placeholder: "여기에 영어로 적어도 돼요", "aria-label": "내 답" });
    box.value = answers[i];
    const clock = h("span", { class: "clock" }, "0:00");
    const words = h("span", { class: "small muted" }, "0단어");
    const paintWords = () => { words.textContent = `${tokens(box.value).length}단어`; };
    box.addEventListener("input", () => { answers[i] = box.value; paintWords(); });
    const mic = h("button", { class: "btn mic big", "aria-pressed": "false" }, icon("mic"), h("span", null, "말하기 시작"));
    const setMic = on => { mic.classList.toggle("on", on); mic.setAttribute("aria-pressed", String(on)); mic.querySelector("span").textContent = on ? "그만 말하기" : "말하기 시작"; };
    let base = "", empties = 0;
    const listen = () => {
      base = box.value ? box.value.trim() + " " : "";
      app.listener.start({ lang: "en-US", continuous: true, maxMs: secs * 1000 + 30000,
        onPartial: t => { box.value = base + t; answers[i] = box.value; paintWords(); },
        onEnd: ({ text: t, error }) => {
          if (t) { box.value = (base + t).trim(); answers[i] = box.value; paintWords(); empties = 0; } else empties++;
          // 말이 잠깐 멈춰 끝나도 계속 듣는다. 다만 아무것도 못 듣고 세 번 연달아 끝나면 마이크를 끈다 (끝없이 다시 켜지 않게)
          const quiet = !error || error === "no-speech";
          if (listening && quiet && empties < 3) { listen(); return; }
          const wasOn = listening;
          listening = false; setMic(false);
          if (wasOn && quiet) toast("소리가 안 들려서 마이크를 껐어요. 다시 누르면 이어서 들어요.", "warn");
          else if (error && error !== "no-speech" && error !== "aborted") toast(error === "not-allowed" || error === "service-not-allowed" ? "마이크 권한이 꺼져 있어요. 타이핑으로 이어서 해 주세요." : "음성 인식이 멈췄어요. 타이핑으로 이어서 해도 돼요.", "warn");
        } });
    };
    mic.onclick = () => {
      if (listening) { listening = false; app.listener.stop(); setMic(false); return; }
      if (!app.listener.available()) { toast("이 기기에선 음성 인식이 안 돼요. 타이핑으로 답해 주세요.", "warn"); box.focus(); return; }
      app.speaker.stop(); listening = true; empties = 0; setMic(true); listen();
    };
    const playAgain = () => {
      if (replays <= 0) { toast("다시 듣기는 한 번만 돼요. 질문 글자를 봐도 괜찮아요.", "warn"); return; }
      replays--; app.say(q.q, 0.95);
      if (replays <= 0) { replay.disabled = true; bigPlay.classList.add("used"); }
    };
    const replay = h("button", { class: "btn ghost", onclick: playAgain }, icon("repeat", "ic sm"), "다시 듣기");
    const bigPlay = h("button", { class: "big-play", "aria-label": "질문 다시 듣기", onclick: playAgain }, icon("speaker", "ic xl"));
    clear(root).append(
      h("div", { class: "quiz-top" }, bar(i, qs.length, "quiz-bar"), h("span", { class: "small muted" }, `${i + 1}/15`)),
      h("div", { class: "card mock-card" },
        h("div", { class: "row between" }, h("span", { class: "pill" }, TYPE_KO[q.type] || q.type), clock),
        h("div", { class: "row center gap" },
          bigPlay),
        h("div", { class: "row center gap wrap" }, replay,
          h("button", { class: "btn ghost", onclick: e => { showText = !showText; text.hidden = !showText; ko.hidden = !showText; e.currentTarget.lastChild.textContent = showText ? "글자 숨기기" : "질문 글자 보기"; } }, icon("eye", "ic sm"), h("span", null, "질문 글자 보기"))),
        text, ko),
      h("div", { class: "card" }, h("div", { class: "row between" }, h("b", null, "내 답"), words), box,
        h("div", { class: "row center" }, app.listener.available() ? mic : null)),
      h("div", { class: "row between" },
        h("button", { class: "btn ghost", onclick: async () => { if (await confirmBox({ title: "모의고사를 그만둘까요?", body: "지금까지 답은 저장되지 않아요.", ok: "그만두기", danger: true })) { stopAll(); intro(); } } }, "그만두기"),
        h("button", { class: "btn primary", onclick: () => { answers[i] = box.value; i++; question(); } }, i + 1 < qs.length ? "다음 문항" : "채점하기", icon("next", "ic sm"))));
    paintWords();
    startedAt = Date.now();
    timer = setInterval(() => {
      const sec = Math.floor((Date.now() - startedAt) / 1000);
      clock.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
      clock.classList.toggle("over", sec > secs);
    }, 500);
    const mine = i, card = root.querySelector(".mock-card");
    setTimeout(() => { if (i === mine && card && card.isConnected) app.say(q.q, 0.95); }, 300); // 이미 넘어갔으면 옛 질문을 읽지 않는다
  };

  const finish = () => {
    stopAll(); app.leaveGuard = null;
    const items = qs.map((q, k) => ({ type: q.type, q: q.q, text: answers[k] || "" }));
    const g = estimateGrade(items, target);
    app.store.update(s => {
      s.mocks.push({ t: Date.now(), grade: g.grade, target, avgWords: g.avgWords });
      s.mocks = s.mocks.slice(-20);
      s.stats.mocks = (s.stats.mocks || 0) + 1;
    });
    app.award(XP.mockQ * items.filter(x => tokens(x.text).length >= 3).length, "모의고사");
    const aiBox = h("div");
    const gapText = g.gap == null ? "" : g.gap <= 0 ? `목표 ${target}에 닿았어요.` : `목표 ${target}까지 ${g.gap}칸 남았어요.`;
    clear(root).append(
      h("div", { class: "card center result" }, mascot(g.gap != null && g.gap <= 0 ? "wow" : "happy", 96),
        h("p", { class: "eyebrow" }, "예상 등급 (연습용 추정)"),
        h("div", { class: "grade-big" }, g.grade),
        h("p", null, gapText, ` 평균 ${g.avgWords}단어로 답했어요.`)),
      h("div", { class: "card" }, h("h3", null, "이렇게 고치면 올라가요"), h("ul", { class: "tips" }, g.tips.map(t => h("li", null, t)))),
      h("div", { class: "card" }, h("h3", null, "문항별 추정"),
        h("div", { class: "per" }, g.per.map((p, k) => h("details", { class: "per-row" },
          h("summary", null, h("span", { class: "per-n" }, k + 1), h("span", null, TYPE_KO[p.type] || p.type), h("span", { class: `pill sm lv-${p.level}` }, p.level), h("span", { class: "small muted" }, `${p.words}단어`)),
          h("p", { class: "small" }, qs[k].q),
          h("p", { class: "small muted" }, items[k].text || "(답 없음)"))))),
      app.tutor.available() ? h("div", { class: "card" }, h("h3", null, "AI 채점관 의견"),
        h("p", { class: "small muted" }, "같은 공개 기준으로 AI가 한 번 더 봐요. 이것도 추정치예요."),
        h("button", { class: "btn ghost wide", onclick: async e => {
          e.currentTarget.disabled = true;
          clear(aiBox).append(h("p", { class: "muted small" }, "채점 중이에요..."));
          try {
            const r = await app.tutor.gradeMock(items, target);
            clear(aiBox).append(h("p", null, h("b", null, `AI 예상: ${r.grade || "?"}`)), h("p", null, r.summary || ""),
              h("ul", { class: "tips" }, (r.fixes || []).map(f => h("li", null, f))),
              ...(r.better || []).map(b => h("p", { class: "small" }, `${b.q}번 더 좋은 답: `, h("span", null, b.en))));
          } catch (err) { clear(aiBox).append(h("p", { class: "muted small" }, err && err.code === "not_granted" ? "AI 사용 허락이 없어 채점하지 못했어요." : "지금은 AI 채점을 하지 못했어요.")); }
        } }, icon("sparkle", "ic sm"), "AI에게 한 번 더 채점받기"), aiBox) : null,
      gradeNote(),
      h("div", { class: "row gap" }, h("button", { class: "btn primary", onclick: intro }, "다시 보기"), h("a", { class: "btn ghost", href: "#home" }, "학습 지도로")));
  };

  intro();
  return { el: root, cleanup: stopAll };
}
