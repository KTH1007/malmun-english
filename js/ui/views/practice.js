// 연습 탭: 복습 시험, 듣기 훈련, 상황 롤플레이, 한국어 -> 영어, 오늘의 표현
import { h, icon, clear, toast, mascot, bar, celebrate } from "../dom.js";
import { speakCheck, speakButtons } from "../speak.js";
import { speakDrill } from "../drill.js";
import { aiChat } from "../chat.js";
import { reviewDrill, reviewQuiz, shuffle, rng } from "../../core/quiz.js";
import { dueItems, counts } from "../../core/srs.js";
import { XP } from "../../core/game.js";
import * as P from "../../core/progress.js";
import { dailyExpression, searchPhrases } from "../../core/opic.js";
import { ymd } from "../../core/dates.js";
import * as L from "../../core/listening.js";

// 뒤로 가기는 위쪽 막대에 있다
const back = () => null;

export function practiceView(app) {
  const s = app.store.state, t = app.today();
  const c = counts(s, t);
  const card = (href, ic, title, sub, tone, extra) => h("a", { class: `pcard ${tone}`, href }, h("span", { class: "pcard-ic" }, icon(ic)), h("b", null, title), h("span", null, sub), extra || null);
  const lastMock = s.mocks[s.mocks.length - 1];
  return h("div", { class: "page" },
    h("h1", { class: "page-title" }, "연습"),
    h("p", { class: "muted" }, "코스와 별개로 언제든 할 수 있어요."),
    h("div", { class: "pgrid" },
      card("#review", "repeat", "복습", c.due ? `오늘 ${c.due}개 기다려요` : `외운 것 ${c.mastered}개`, "t1", c.due ? h("span", { class: "dot-badge" }, c.due) : null),
      card("#survival", "help", "생존 표현", "되묻기, 천천히 말해 달라기 등 36개", "t3"),
      card("#talk", "mic", "혼자 말하기", "질문 듣고 1~2분 이어 말하기", "t4"),
      card("#listen", "headphones", "듣기 훈련", "원어민 속도로 듣고 뜻 맞히기", "t2"),
      card("#roleplay", "chat", "상황 롤플레이", `카페, 식당, 길 묻기 등 ${app.extras.roleplays.items.length}가지`, "t3"),
      card("#mock", "clock", "오픽 모의고사", lastMock ? `지난 예상 등급 ${lastMock.grade}` : "15문항 실전처럼", "t4"),
      card("#k2e", "translate", "한국어 -> 영어", "하고 싶은 말을 영어로 바꿔 말하기", "t5"),
      card("#profile", "user", "나만의 답변", "내 정보로 자기소개, 집, 취미 답변", "t6"),
      card("#recordings", "wave", "내 녹음 비교", "처음과 지금 내 발음 비교", "t2"),
      card("#daily", "sparkle", "오늘의 표현", dailyExpression(app.extras.daily, t).en, "t1")));
}

// 복습 시험: 틀렸거나 헷갈린 것만 간격을 두고 다시 낸다
export function reviewView(app) {
  const wrap = h("div", { class: "page" }, back());
  const items = dueItems(app.store.state, app.today(), 12);
  if (!items.length) {
    const c = counts(app.store.state, app.today());
    wrap.append(h("div", { class: "card center" }, mascot("happy", 88), h("h2", null, "오늘 복습할 게 없어요"),
      h("p", { class: "muted" }, c.learning ? `외우는 중 ${c.learning}개는 정해진 날에 다시 나와요.` : "수업에서 틀리거나 헷갈린 단어와 문장이 여기로 모여요."),
      h("a", { class: "btn primary", href: "#home" }, "수업하러 가기")));
    return wrap;
  }
  wrap.append(h("h1", { class: "page-title" }, "복습"), h("p", { class: "muted" }, `전에 못 한 ${items.length}개를 다시 듣고 말해요. 통과하면 다음 복습 날이 점점 멀어져요.`),
    speakDrill(app, reviewDrill(items), { review: true, src: "review", onEach: ok => { if (ok) app.award(XP.review); }, onFinish: ({ correct, total, wrong }) => {
      app.bump("reviews");
      return h("div", { class: "card center" }, mascot(correct === total ? "wow" : "happy", 84), h("h2", null, `${correct}/${total} 통과`),
        h("p", { class: "muted" }, wrong.length ? "못 한 건 내일 다시 나와요." : "다 말했어요. 다음 복습은 며칠 뒤예요."),
        h("a", { class: "btn primary", href: "#practice" }, "연습으로"));
    } }));
  return wrap;
}

// 듣기 훈련: 배운 과의 대화문을 조금 빠르게 듣고 뜻 고르기, 그다음 영어 확인
export function listenView(app) {
  const s = app.store.state, tr = app.track;
  const reach = tr.order.filter(id => P.isUnlocked(s, tr.order, id));
  const pools = { lessons: L.lessonLines(tr, reach), fresh: L.freshLines(app.extras.listening) };
  const wrap = h("div", { class: "page" }, back(), h("h1", { class: "page-title" }, "듣기 훈련"));
  let src = "lessons", speed = L.speedOf("native");
  const desc = h("p", { class: "muted" });
  const segOf = (opts, isOn, pick) => h("div", { class: "seg" }, opts.map(o => h("button", { class: isOn(o) ? "on" : "", "data-id": o.id, onclick: e => {
    e.currentTarget.parentNode.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === e.currentTarget)); pick(o);
  } }, o.label)));
  const srcSel = segOf(L.SOURCES, o => o.id === src, o => { src = o.id; start(); });
  srcSel.classList.add("listen-src");
  const speedSel = segOf(L.SPEEDS, o => o.id === speed.id, o => { speed = o; });
  speedSel.classList.add("listen-speed");
  wrap.append(srcSel, desc, h("p", { class: "small muted" }, "속도"), speedSel);
  const box = h("div"); wrap.append(box);
  const play = en => app.say(en, speed.rate, { native: speed.native });
  let qs = [], i = 0, right = 0, run = 0;
  function start() {
    desc.textContent = L.SOURCES.find(x => x.id === src).desc + " 글자 없이 소리만 듣고 뜻을 골라요.";
    qs = L.listenQuestions(pools[src], 10, rng(Date.now())); i = 0; right = 0; run++;
    step();
  }
  function step() {
    clear(box);
    if (!qs.length) { box.append(h("p", { class: "muted" }, "아직 들을 문장이 없어요. 첫 과를 열면 생겨요.")); return; }
    if (i >= qs.length) {
      app.bump("listenRuns");
      box.append(h("div", { class: "card center" }, mascot(right >= 8 ? "wow" : "happy", 84), h("h2", null, `${right}/${qs.length}`), h("p", { class: "muted" }, "안 들리던 문장은 보통 속도로 다시 듣고 따라 해 보세요."), h("button", { class: "btn primary wide", onclick: start }, "한 번 더")));
      return;
    }
    const q = qs[i];
    let done = false;
    const reveal = h("div");
    box.append(bar(i, qs.length, "mini"),
      h("div", { class: "card center" },
        h("button", { class: "big-play", "aria-label": "듣기", onclick: () => play(q.en) }, icon("speaker", "ic xl")),
        h("p", { class: "small muted" }, "몇 번이든 다시 들어도 돼요")),
      h("div", { class: "choices col" }, q.choices.map(c => h("button", { class: "choice", onclick: e => {
        if (done) return; done = true;
        const ok = c === q.ko; if (ok) { right++; app.award(XP.listen); app.bump("listens"); }
        e.currentTarget.classList.add(ok ? "right" : "wrong");
        box.querySelectorAll(".choice").forEach(b => { if (b.textContent === q.ko) b.classList.add("right"); b.disabled = true; });
        reveal.append(q.tag ? h("p", { class: "small muted" }, `${q.tag}에서 들을 말`) : null,
          speakCheck(app, { en: q.en, ko: q.ko, src: "listen", compact: true }), h("button", { class: "btn primary wide", onclick: () => { i++; step(); } }, "다음"));
      } }, c))), reveal);
    const mine = i, myRun = run;
    setTimeout(() => { if (i === mine && run === myRun && box.isConnected) play(q.en); }, 300); // 이미 넘어갔으면 옛 문장을 읽지 않는다
  }
  start();
  return wrap;
}

export function roleplayListView(app) {
  const items = app.extras.roleplays.items;
  const groups = [...new Set(items.map(rp => rp.group || "일상과 일"))];
  let k = 0;
  return h("div", { class: "page" }, back(), h("h1", { class: "page-title" }, "상황 롤플레이"),
    h("p", { class: "muted" }, app.tutor.available() || app.env.hasClaude ? "대본으로 익히고, AI와 실제처럼 주고받아요." : "상대 말을 듣고 내 차례에 직접 말해요. 상대 말은 원어민 속도로도 들을 수 있어요."),
    groups.map(g => [h("h3", { class: "group-h" }, g),
      h("div", { class: "list" }, items.filter(rp => (rp.group || "일상과 일") === g).map(rp => h("a", { class: "list-item", href: `#roleplay/${rp.id}` }, h("span", { class: `li-ic t${(k++ % 6) + 1}` }, icon("chat")), h("div", null, h("b", null, rp.title), h("span", { class: "small muted" }, rp.goal)), icon("next", "ic sm"))))]));
}

export function roleplayView(app, id) {
  const rp = app.extras.roleplays.items.find(x => x.id === id);
  if (!rp) return h("p", null, "없는 롤플레이예요");
  const wrap = h("div", { class: "page" }, back("#roleplay", "롤플레이"), h("h1", { class: "page-title" }, rp.title), h("p", { class: "muted" }, rp.goal));
  const hasAi = app.tutor.available() || app.env.hasClaude;
  let mode = "script";
  const seg = h("div", { class: "seg" }, h("button", { class: "on", onclick: e => set("script", e) }, "대본 연습"), hasAi ? h("button", { onclick: e => set("ai", e) }, "AI와 자유 대화") : null);
  const body = h("div");
  let partnerSpeed = L.speedOf("normal");
  const speedSel = h("div", { class: "seg rp-speed" }, ["normal", "native"].map(id => L.speedOf(id)).map(o => h("button", { class: o.id === partnerSpeed.id ? "on" : "", "data-id": o.id, onclick: e => {
    partnerSpeed = o; speedSel.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === e.currentTarget));
  } }, o.id === "normal" ? "상대 말 보통" : "상대 말 원어민")));
  const sayA = en => app.say(en, partnerSpeed.rate, { native: partnerSpeed.native });
  function set(m, e) { mode = m; seg.querySelectorAll("button").forEach(b => b.classList.toggle("on", b === e.currentTarget)); paint(); }
  function paint() {
    clear(body);
    if (mode === "ai") { body.append(aiChat(app, { partner: rp.partner, setting: rp.setting, goal: rp.goal, opener: rp.script[0][1], maxTurns: 8 })); return; }
    let i = 0;
    const log = h("div", { class: "chat-log" }); const act = h("div");
    const run = () => {
      clear(act);
      while (i < rp.script.length && rp.script[i][0] === "A") {
        const l = rp.script[i++];
        // 상대 말은 소리로 먼저 듣고, 글자와 뜻은 버튼을 눌러야 보인다
        const text = h("div", { class: "rp-text", hidden: true }, h("div", null, l[1]), h("div", { class: "ko small" }, l[2]));
        const peek = h("button", { class: "ko-peek small", onclick: () => { text.hidden = false; peek.remove(); } }, "글자 보기");
        log.append(h("div", { class: "bubble ai" }, h("div", { class: "row gap-s top" }, h("div", { class: "grow" }, peek, text), h("button", { class: "icon-btn sm", "aria-label": "듣기", onclick: () => sayA(l[1]) }, icon("speaker", "ic sm")))));
        sayA(l[1]);
      }
      if (i >= rp.script.length) { app.award(XP.roleplayTurn * 2, "롤플레이"); act.append(h("div", { class: "card center" }, mascot("wow", 72), h("p", null, "대본을 끝까지 해냈어요."), hasAi ? h("button", { class: "btn primary", onclick: () => seg.querySelectorAll("button")[1].click() }, "AI와 실전처럼 해 보기") : h("a", { class: "btn primary", href: "#roleplay" }, "다른 상황"))); return; }
      const l = rp.script[i];
      const sc = speakCheck(app, { en: l[1], ko: "", src: "roleplay", showText: false, onResult: r => { log.append(h("div", { class: `bubble me ${r.pass ? "" : "weak"}` }, l[1])); i++; setTimeout(run, 700); } });
      const hint = h("button", { class: "btn ghost sm", onclick: () => { sc.querySelector(".sc-line").classList.remove("hidden-text"); hint.remove(); } }, icon("eye", "ic xs"), "힌트 보기");
      act.append(h("div", { class: "card role-turn" }, h("p", { class: "small muted" }, "내 차례"), h("p", { class: "role-ko" }, l[2]), hint, sc));
    };
    body.append(log, act); run();
  }
  paint();
  wrap.append(seg, speedSel, body);
  return wrap;
}

// 한국어 -> 영어: 말하고 싶은 걸 한국어로 말하면 쉬운 영어로 바꾸고 바로 따라 말한다
export function k2eView(app) {
  const wrap = h("div", { class: "page" }, back(), h("h1", { class: "page-title" }, "한국어 -> 영어"));
  const input = h("textarea", { class: "input", rows: 2, placeholder: "예: 화장실이 어디예요?", "aria-label": "하고 싶은 말" });
  const out = h("div", { class: "stack" });
  const hasAi = app.tutor.available() || app.env.hasClaude;
  let listening = false;
  const mic = h("button", { class: "icon-btn mic-sm", type: "button", "aria-label": "한국어로 말하기", onclick: () => {
    // 듣는 중에 다시 누르면 그만 듣고 결과를 받는다 (새로 시작하면 앞 세션이 끊겨 버튼 표시가 꼬였다)
    if (listening) { app.listener.stop(); return; }
    if (!app.listener.available()) { toast("마이크를 쓸 수 없어 타이핑으로 해 주세요", "warn"); return; }
    listening = true; mic.classList.add("on"); mic.setAttribute("aria-label", "그만 듣기");
    app.listener.start({ lang: "ko-KR", onPartial: t => { input.value = t; }, onEnd: ({ text, error }) => {
      listening = false; mic.classList.remove("on"); mic.setAttribute("aria-label", "한국어로 말하기");
      if (text) { input.value = text; toast("들은 말을 넣었어요. 영어로 바꾸기를 눌러 주세요", "ok"); }
      else if (error && error !== "aborted") toast(error === "no-speech" ? "소리가 안 들렸어요. 다시 눌러 말해 보세요" : error === "not-allowed" ? "마이크 권한이 꺼져 있어요. 타이핑으로 해 주세요" : "음성 인식이 안 돼서 타이핑으로 해 주세요", "warn");
      else if (!error) toast("못 알아들었어요. 다시 말하거나 타이핑해 주세요", "warn");
    } });
  } }, icon("mic"));
  const pool = () => {
    const tr = app.track;
    const fromUnits = tr.order.flatMap(id => { const u = tr.unitsById[id]; return [...u.patterns.map(p => ({ en: p.en, ko: p.ko })), ...u.dialog.map(l => ({ en: l[1], ko: l[2] }))]; });
    const rps = app.extras.roleplays.items.flatMap(r => r.script.map(l => ({ en: l[1], ko: l[2] })));
    const daily = app.extras.daily.items.map(d => ({ en: d.en, ko: d.ko }));
    const seen = new Set(); // 같은 문장이 여러 과에 있으면 한 번만
    return [...fromUnits, ...rps, ...daily].filter(p => { const k = p.en.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  };
  const go = async () => {
    const ko = input.value.trim();
    if (!ko) { input.focus(); return; }
    clear(out).append(h("div", { class: "card center muted" }, "바꾸는 중..."));
    let res = null, gotSome = false;
    if (hasAi) { try { res = await app.tutor.translate(ko); } catch (e) { if (e && e.code === "not_granted") toast("AI 사용이 허용되지 않아 비슷한 예문으로 찾아요", "warn"); } }
    clear(out);
    if (res && res.en) {
      gotSome = true;
      out.append(h("div", { class: "card" }, h("span", { class: "eyebrow" }, "이렇게 말해요"), speakCheck(app, { en: res.en, ko, src: "k2e" }),
        res.alt ? h("p", { class: "small" }, "다르게: ", res.alt, " ", speakButtons(app, res.alt)) : null,
        res.tip ? h("div", { class: "tip" }, icon("sparkle", "ic xs"), res.tip) : null));
    } else {
      const found = searchPhrases(ko, pool(), 3);
      if (!found.length) out.append(h("div", { class: "card center" }, mascot("sad", 64), h("p", null, "비슷한 예문을 못 찾았어요."), h("p", { class: "small muted" }, hasAi ? "조금 짧게 바꿔서 다시 해 보세요." : "설치한 앱에서는 수업에 있는 문장 중에서 비슷한 걸 찾아 줘요. 자유 번역은 Claude에서 열면 돼요.")));
      else gotSome = true, out.append(h("p", { class: "small muted" }, "수업에 있는 비슷한 문장이에요"), ...found.map(f => h("div", { class: "card" }, speakCheck(app, { en: f.en, ko: f.ko, src: "k2e", compact: true }))));
    }
    if (gotSome) { app.award(XP.k2e); app.bump("k2e"); } // 못 찾았으면 경험치와 배지 횟수에 넣지 않는다
  };
  wrap.append(h("p", { class: "muted" }, "막히는 순간에 쓰세요. 한국어로 말하거나 쓰면 쉬운 영어로 바꿔 주고, 바로 따라 말해요."),
    h("div", { class: "card" }, h("div", { class: "row gap-s" }, mic, input), h("button", { class: "btn primary wide", onclick: go }, icon("translate", "ic sm"), "영어로 바꾸기")), out);
  return wrap;
}

// 오늘의 표현: 하루 하나, 짧은 대화와 함께
export function dailyView(app) {
  const t = app.today();
  const d = dailyExpression(app.extras.daily, t);
  const day = +t.replaceAll("-", "");
  const already = (app.store.state.stats.dailyLast || 0) >= day;
  const wrap = h("div", { class: "page" }, back(),
    h("div", { class: "card daily-hero center" }, h("span", { class: "eyebrow" }, "오늘의 표현"), h("h1", { class: "daily-en" }, d.en), h("p", { class: "daily-ko" }, d.ko), speakButtons(app, d.en), h("p", { class: "small muted" }, d.note)),
    h("div", { class: "dialog static" }, d.dialog.map(l => h("button", { class: `line ${l[0] === "A" ? "a" : "b"}`, onclick: () => app.say(l[1]) }, h("span", { class: "who" }, l[0] === "A" ? "A" : "B"), h("span", { class: "txt" }, h("span", { class: "en" }, l[1]), h("span", { class: "ko" }, l[2]))))),
    speakCheck(app, { en: d.en, ko: d.ko, src: "daily", onResult: r => {
      if (r.pass && !already && (app.store.state.stats.dailyLast || 0) < day) { app.store.update(s => { s.stats.dailyLast = day; }); app.award(XP.daily, "오늘의 표현"); }
    } }));
  return wrap;
}
