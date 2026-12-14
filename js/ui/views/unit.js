// 한 과 화면: 단어 -> 핵심 문장 -> 따라 말하기 -> 역할극 -> 말하기 시험 -> 내 답변 (+ AI 대화)
// 모든 단계가 영어 소리를 먼저 들려주고, 한국어 뜻은 버튼을 눌러야 보인다. 학습자는 듣고 직접 말한다.
import { h, icon, clear, toast, celebrate, mascot, bar } from "../dom.js";
import { speakCheck, speakButtons } from "../speak.js";
import { speakDrill } from "../drill.js";
import { aiChat } from "../chat.js";
import * as P from "../../core/progress.js";
import * as G from "../../core/game.js";
import { XP, starsFor } from "../../core/game.js";
import { speakQuiz, reviewDrill } from "../../core/quiz.js";
import { addMiss, autoReview } from "../../core/srs.js";
import { parseTemplate, fillTemplate } from "../../core/opic.js";
import { compare, PASS } from "../../core/match.js";

const STEP_ICON = { words: "book", patterns: "chat", shadow: "headphones", role: "repeat", quiz: "star", answer: "mic", ai: "sparkle" };
const STEP_XP = { words: XP.words, patterns: XP.patterns, shadow: XP.shadow, role: XP.role, answer: XP.answer, ai: XP.ai };

export function unitView(app, unitId, stepArg) {
  const tr = app.track, u = tr.unitsById[unitId];
  if (!u) return h("div", { class: "card center" }, h("h2", null, "없는 과예요"), h("a", { class: "btn primary", href: "#home" }, "돌아가기"));
  if (!P.isUnlocked(app.store.state, tr.order, unitId)) return h("div", { class: "card center" }, mascot("sad", 72), h("h2", null, "아직 잠겨 있어요"), h("p", { class: "muted" }, "앞 과를 끝내면 열려요."), h("a", { class: "btn primary", href: "#home" }, "돌아가기"));
  const no = tr.order.indexOf(unitId) + 1;
  const steps = [...P.STEPS, ...(app.tutor.available() || app.env.hasClaude ? P.OPTIONAL_STEPS : [])];
  const firstOpen = () => { const s = app.store.state; return (steps.find(st => st.key !== "ai" && !(s.units[unitId] && s.units[unitId].steps[st.key])) || steps[0]).key; };
  let cur = firstOpen();
  const body = h("div", { class: "step-body" });
  const stepper = h("nav", { class: "stepper", "aria-label": "단계", style: `--n:${steps.length}` });

  const paintStepper = () => {
    const s = app.store.state, rec = s.units[unitId] || { steps: {} };
    clear(stepper).append(...steps.map(st => {
      const open = P.stepUnlocked(s, unitId, st.key), done = !!rec.steps[st.key];
      return h("button", { class: `st ${done ? "done" : ""} ${st.key === cur ? "on" : ""} ${open ? "" : "locked"} ${st.key === "ai" ? "opt" : ""}`, disabled: !open, "aria-current": st.key === cur ? "step" : null, onclick: () => { cur = st.key; paint(); } },
        h("span", { class: "st-dot" }, done ? icon("check", "ic xs") : open ? icon(STEP_ICON[st.key], "ic xs") : icon("lock", "ic xs")), h("span", { class: "st-label" }, st.label));
    }));
  };

  const complete = (key, extraXp = 0) => {
    const before = !!(app.store.state.units[unitId] && app.store.state.units[unitId].steps[key]);
    app.store.update(s => { const r = P.unitRec(s, unitId); r.steps[key] = 1; r.t = Date.now(); });
    if (!before) app.award((STEP_XP[key] || 0) + extraXp, P.STEPS.concat(P.OPTIONAL_STEPS).find(x => x.key === key).label);
    finishUnitIfReady();
    // 다음은 아직 안 끝낸 단계. 다 끝났으면 (뒤에 남은 단계가 이미 끝난 경우 포함) 마무리 화면으로
    const done = app.store.state.units[unitId].steps;
    const i = steps.findIndex(x => x.key === key);
    const left = steps.filter(x => x.key !== "ai" && !done[x.key]);
    const nxt = left.find(x => steps.indexOf(x) > i) || left[0];
    if (nxt) { cur = nxt.key; paint(); }
    else paintDone();
  };

  const finishUnitIfReady = () => {
    const s = app.store.state, r = s.units[unitId];
    if (!r || !P.STEPS.every(st => r.steps[st.key])) return;
    // 건너뛰기로 끝난 과를 직접 다 풀면 건너뜀 표시만 지운다 (축하와 보상은 처음 끝낼 때 한 번)
    if (r.done) { if (r.skipped) app.store.update(x => { P.unitRec(x, unitId).skipped = false; }); return; }
    app.store.update(x => { const rr = P.unitRec(x, unitId); rr.done = true; rr.skipped = false; });
    const st = tr.stages.find(x => x.id === u.stageId);
    const cleared = P.stageProgress(app.store.state, st.unitIds).cleared;
    const last = tr.order[tr.order.length - 1] === unitId;
    celebrate({ title: `${no}과 완료!`, sub: last ? `${u.title}까지 마쳐서 ${tr.target} 코스를 모두 끝냈어요.` : `${u.title}를 마쳤어요. 다음 과가 열렸어요.`, mood: "wow" });
    if (cleared) {
      const got = app.store.update(x => G.earnStageFreeze(x, st.id));
      celebrate({ title: `${st.title} 단계 클리어`, sub: `배지 ${st.badge}${got ? " 그리고 보호권 1개" : ""}를 받았어요.`, ic: "trophy" });
    }
    app.checkBadges();
  };

  const paintDone = () => {
    paintStepper();
    // 이 과에서 틀린 것이 있으면 끝내기 전에 바로 한 번 더 (최대 5개)
    const again = autoReview(app.store.state, app.today(), { mode: "end", src: unitId });
    if (again.length && !endReviewed) {
      endReviewed = true;
      clear(body).append(autoReviewCard(app, again, {
        title: "방금 틀린 것 다시",
        sub: `이 과에서 틀리거나 헷갈린 ${again.length}개를 한 번 더 풀어요. 맞히면 오늘 한 번 더, 그다음 내일 다시 나와요.`,
        onDone: () => paintDone()
      }));
      return;
    }
    const s = app.store.state;
    const nextId = P.nextUnit(s, tr.order);
    clear(body).append(h("div", { class: "card center done-card" }, mascot("wow", 96),
      h("h2", null, s.units[unitId] && s.units[unitId].done ? "이 과를 끝냈어요" : "잘했어요"),
      h("p", { class: "muted" }, "새로 배운 문장은 복습에서 다시 나와요."),
      nextId && nextId !== unitId ? h("a", { class: "btn primary big", href: `#unit/${nextId}` }, "다음 과로", icon("next", "ic sm")) : null,
      h("a", { class: "btn ghost", href: "#home" }, "학습 지도로")));
  };

  let endReviewed = false;
  const paint = () => {
    paintStepper();
    clear(body);
    app.speaker.stop();
    const fn = { words: wordsStep, patterns: patternsStep, shadow: shadowStep, role: roleStep, quiz: quizStep, answer: answerStep, ai: aiStep }[cur];
    body.append(fn(app, u, k => complete(cur, k || 0), unitId));
    stepper.querySelector(".on")?.scrollIntoView({ inline: "center", block: "nearest" });
  };
  const warm = autoReview(app.store.state, app.today(), { mode: "start" });
  if (warm.length) {
    paintStepper();
    body.append(autoReviewCard(app, warm, {
      title: "복습 먼저",
      sub: `전에 틀린 것 중 오늘 볼 ${warm.length}개를 먼저 풀고 수업을 시작해요.`,
      skip: true,
      onDone: () => paint()
    }));
  } else paint();
  return h("div", { class: "page unit" },
    h("div", { class: "unit-head" },
      h("div", null, h("span", { class: "eyebrow" }, `${no}과`), h("h1", null, u.title), h("p", { class: "muted small" }, u.goal))),
    stepper, body);
}

// 1. 단어: 한 장씩 넘기는 카드
function wordsStep(app, u, done, unitId) {
  let i = 0; const wrap = h("div");
  const show = () => {
    clear(wrap);
    if (i >= u.words.length) { done(); return; }
    const [en, ko] = u.words[i];
    const koBox = h("div", { class: "flash-ko", hidden: true }, ko);
    const koBtn = h("button", { class: "btn ghost sm flash-show-ko", onclick: e => { koBox.hidden = !koBox.hidden; e.currentTarget.lastChild.textContent = koBox.hidden ? "뜻 보기" : "뜻 숨기기"; } }, icon("eye", "ic sm"), h("span", null, "뜻 보기"));
    const next = known => {
      if (!known) app.store.update(s => addMiss(s, { type: "word", en, ko, src: unitId }, app.today()));
      i++; show();
    };
    wrap.append(bar(i, u.words.length, "mini"),
      h("div", { class: "flash card pop" },
        h("span", { class: "small muted" }, `단어 ${i + 1}/${u.words.length}`),
        h("div", { class: "flash-en" }, en), koBox,
        h("div", { class: "row center gap" }, speakButtons(app, en), koBtn)),
      speakCheck(app, { en, ko: "", src: unitId, compact: true, record: false, hideLine: true }),
      h("div", { class: "row gap two" },
        h("button", { class: "btn ghost", onclick: () => next(false) }, "헷갈려요"),
        h("button", { class: "btn primary", onclick: () => next(true) }, "알아요")));
    const mine = i; setTimeout(() => { if (i === mine && wrap.isConnected) app.say(en); }, 200);
  };
  show();
  return h("div", { class: "step" }, h("p", { class: "step-hint" }, "소리를 듣고 따라 말해요. 뜻이 궁금하면 뜻 보기를 누르세요."), wrap);
}

// 2. 핵심 문장: 듣고 따라 말하고 점수 확인
function patternsStep(app, u, done, unitId) {
  let i = 0; const wrap = h("div");
  const show = () => {
    clear(wrap);
    if (i >= u.patterns.length) { done(); return; }
    const p = u.patterns[i];
    let tried = false;
    const nextBtn = h("button", { class: "btn primary wide", onclick: () => { i++; show(); } }, i + 1 < u.patterns.length ? "다음 문장" : "이 단계 끝내기");
    wrap.append(bar(i, u.patterns.length, "mini"),
      h("div", { class: "card" },
        h("span", { class: "small muted" }, `문장 ${i + 1}/${u.patterns.length}`),
        speakCheck(app, { en: p.en, ko: p.ko, src: unitId, showText: false, onResult: () => { tried = true; } }),
        p.tip ? h("details", { class: "tip-fold" }, h("summary", null, "말하기 팁"), h("div", { class: "tip" }, icon("sparkle", "ic xs"), p.tip)) : null),
      nextBtn);
    const mine = i; setTimeout(() => { if (i === mine && wrap.isConnected) app.say(p.en); }, 250);
  };
  show();
  return h("div", { class: "step" }, h("p", { class: "step-hint" }, "글자 없이 듣고 그대로 말해요. 막히면 영어 보기를 눌러도 돼요. 70점 이상이면 통과예요."), wrap);
}

// 3. 따라 말하기(쉐도잉): 대화를 한 줄씩 듣고 바로 따라 한다
function shadowStep(app, u, done, unitId) {
  let showEn = false, showKo = false, i = 0, playing = false;
  const list = h("div", { class: "dialog" });
  const focus = h("div", { class: "shadow-focus" });
  const toggles = h("div", { class: "row gap-s wrap" },
    tg("영어 자막", () => showEn, v => { showEn = v; paint(); }),
    tg("한국어 뜻", () => showKo, v => { showKo = v; paint(); }),
    h("button", { class: "btn ghost sm", onclick: () => playAll() }, icon("play", "ic xs"), "대화 전체 듣기"));
  function tg(label, get, set) { const b = h("button", { class: `toggle ${get() ? "on" : ""}`, "aria-pressed": String(get()), onclick: () => { set(!get()); } }, label); return b; }
  async function playAll() {
    if (playing) { playing = false; app.speaker.stop(); return; }
    playing = true;
    for (let k = 0; k < u.dialog.length && playing; k++) { i = k; paint(); await app.say(u.dialog[k][1]); }
    playing = false;
  }
  function paint() {
    toggles.querySelectorAll(".toggle").forEach((b, k) => { const on = k === 0 ? showEn : showKo; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    clear(list).append(...u.dialog.map((l, k) => h("button", { class: `line ${l[0] === "A" ? "a" : "b"} ${k === i ? "cur" : ""} ${k < i ? "past" : ""}`, onclick: () => { i = k; paint(); app.say(l[1]); } },
      h("span", { class: "who" }, l[0] === "A" ? "상대" : "나"),
      h("span", { class: "txt" }, h("span", { class: `en ${showEn ? "" : "blur"}` }, l[1]), showKo ? h("span", { class: "ko" }, l[2]) : null))));
    const l = u.dialog[i];
    clear(focus).append(
      h("div", { class: "small muted" }, `${i + 1}/${u.dialog.length}줄  듣고 바로 따라 말해요`),
      speakCheck(app, { en: l[1], ko: l[2], showKo, src: unitId, showText: showEn }),
      h("div", { class: "row gap two" },
        h("button", { class: "btn ghost", disabled: i === 0, onclick: () => { i--; paint(); app.say(u.dialog[i][1]); } }, "이전 줄"),
        i + 1 < u.dialog.length ? h("button", { class: "btn primary", onclick: () => { i++; paint(); app.say(u.dialog[i][1]); } }, "다음 줄") : h("button", { class: "btn primary", onclick: () => done() }, "쉐도잉 끝")));
    list.querySelector(".cur")?.scrollIntoView({ block: "nearest" });
  }
  paint();
  return h("div", { class: "step" }, h("p", { class: "step-hint" }, "소리만 듣고 바로 따라 말해요. 안 들리면 위에서 영어 자막이나 한국어 뜻을 켜세요."), toggles, list, focus);
}

// 4. 역할극: 나는 B. 상대 말을 듣고 한국어 뜻을 보며 영어로 말한다
function roleStep(app, u, done, unitId) {
  const log = h("div", { class: "chat-log" });
  const act = h("div", { class: "role-act" });
  let i = 0, good = 0, mine = 0;
  const run = async () => {
    clear(act);
    while (i < u.dialog.length && u.dialog[i][0] === "A") {
      const l = u.dialog[i];
      log.append(h("div", { class: "bubble ai" }, h("div", { class: "row gap-s top" }, h("div", { class: "grow" }, l[1]), h("button", { class: "icon-btn sm", "aria-label": "다시 듣기", onclick: () => app.say(l[1]) }, icon("speaker", "ic sm"))), h("button", { class: "ko-peek small", "aria-expanded": "false", onclick: e => { const b = e.currentTarget; const open = b.getAttribute("aria-expanded") !== "true"; b.setAttribute("aria-expanded", String(open)); b.textContent = open ? l[2] : "뜻 보기"; } }, "뜻 보기")));
      i++;
      app.say(l[1]);
    }
    if (i >= u.dialog.length) {
      act.append(h("div", { class: "card center" }, h("p", null, `내 대사 ${mine}개 중 ${good}개 통과`), h("button", { class: "btn primary wide", onclick: () => done() }, "역할극 끝")));
      return;
    }
    const l = u.dialog[i];
    let hint = false;
    const hintBtn = h("button", { class: "btn ghost sm", onclick: () => { hint = true; sc.querySelector(".sc-line").classList.remove("hidden-text"); hintBtn.remove(); } }, icon("eye", "ic xs"), "힌트 보기");
    const sc = speakCheck(app, { en: l[1], ko: "", src: unitId, showText: false, onResult: r => {
      mine++; if (r.pass) good++;
      log.append(h("div", { class: `bubble me ${r.pass ? "" : "weak"}` }, l[1], r.said && !r.pass ? h("div", { class: "small muted" }, "내가 한 말: " + r.said) : null));
      i++;
      setTimeout(run, 900);
    } });
    act.append(h("div", { class: "card role-turn" }, h("p", { class: "small muted" }, "내 차례: 이렇게 말해 보세요"), h("p", { class: "role-ko" }, l[2]), hintBtn, sc,
      h("button", { class: "btn ghost sm", onclick: () => { log.append(h("div", { class: "bubble me weak" }, l[1])); mine++; i++; run(); } }, "모르겠어요, 넘어가기")));
    log.lastChild && log.lastChild.scrollIntoView({ block: "nearest" });
  };
  run();
  return h("div", { class: "step" }, h("p", { class: "step-hint" }, "상대 말을 듣고, 한국어 뜻을 보며 영어로 대답해요. 막히면 힌트를 보세요."), log, act);
}

// 5. 말하기 시험: 8문제를 듣고 그대로 말한다. 첫 시도로 6개 이상 통과하면 이 단계 통과
function quizStep(app, u, done, unitId) {
  const wrap = h("div", { class: "step" });
  const start = () => {
    clear(wrap).append(h("p", { class: "step-hint" }, "소리만 듣고 그대로 말해요. 글자와 뜻은 버튼을 눌러야 보여요. 첫 시도로 6개 이상이면 통과예요."),
      speakDrill(app, speakQuiz(u, Date.now()), { src: unitId, onFinish: ({ correct, total }) => {
      const pass = correct >= 6;
      const stars = starsFor(correct, total);
      // 같은 시험을 되풀이해서 경험치를 쌓지 않게: 최고 기록을 넘은 만큼만 정가
      const again = !!(app.store.state.units[unitId] && app.store.state.units[unitId].steps.quiz);
      let gain = 0; app.store.update(s => { gain = G.bestScoreXp(s, "quiz:" + unitId, correct, XP.quizPerQ); });
      app.award(gain, again ? "말하기 시험 다시" : "말하기 시험");
      if (correct === total) app.bump("perfect");
      if (pass) app.store.update(s => { const r = P.unitRec(s, unitId); r.best = Math.max(r.best || 0, correct); r.stars = Math.max(r.stars || 0, stars); });
      return h("div", { class: "card center result" },
        mascot(pass ? "wow" : "sad", 90),
        h("h2", null, `${correct}/${total}`),
        pass ? h("div", { class: "stars big" }, [1, 2, 3].map(k => icon("star", `ic lg ${k <= stars ? "on" : ""}`))) : null,
        h("p", { class: "muted" }, pass ? "통과! 못 한 문장은 복습에 넣어 뒀어요." : "6개 이상 말하면 통과예요. 한 번 더 해 볼까요?"),
        pass ? h("button", { class: "btn primary wide", onclick: () => done() }, "다음 단계") : h("button", { class: "btn primary wide", onclick: start }, "다시 하기"));
    } }));
  };
  start();
  return wrap;
}

// 예시 답변에서 빈칸 자리에 들어간 말을 찾아 입력 안내로 쓴다. 못 찾으면 빈 문자열.
export function sampleFill(template, sample) {
  const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pieces = template.split(/\{[^}]*\}/);
  if (pieces.length < 2) return [];
  const re = new RegExp("^" + pieces.map(p => esc(p).replace(/\s+/g, "\\s+")).join("(.+?)") + "$", "i");
  const m = String(sample || "").trim().match(re);
  return m ? m.slice(1).map(x => x.trim()) : [];
}

// 6. 내 답변: 빈칸에 내 이야기를 넣어 오픽 답변을 만들고 말해 본다
function answerStep(app, u, done, unitId) {
  const profile = app.store.profile();
  const saved = app.store.state.scripts[unitId];
  const { parts, fields } = parseTemplate(u.task.template);
  const eg = sampleFill(u.task.template, u.task.sample);
  const inputs = fields.map((f, k) => h("input", { class: "input", type: "text", value: (f.key && profile[f.key]) || "", placeholder: eg[k] && eg[k].length <= 40 ? `예: ${eg[k]}` : f.label.replace(/^.*?예:\s*/, ""), autocomplete: "off", autocapitalize: "off", "aria-label": f.label }));
  const preview = h("p", { class: "answer-preview" });
  const scBox = h("div");
  const paintPreview = () => {
    clear(preview).append(...parts.map(p => p.text !== undefined ? p.text : h("mark", { class: inputs[p.field].value.trim() ? "" : "empty" }, inputs[p.field].value.trim() || fields[p.field].label.split(",")[0])));
  };
  inputs.forEach(x => x.addEventListener("input", paintPreview));
  paintPreview();
  const text = () => fillTemplate(u.task.template, inputs.map(x => x.value));
  const save = () => {
    if (inputs.some(x => !x.value.trim())) { toast("빈칸을 모두 채워 주세요", "warn"); inputs.find(x => !x.value.trim()).focus(); return; }
    const t = text();
    app.store.update(s => { s.scripts[unitId] = { text: t, q: u.task.q, title: u.title, t: Date.now() }; });
    clear(scBox).append(h("p", { class: "small muted" }, "저장했어요. 이제 소리 내어 말해 보세요."), speakCheck(app, { en: t, ko: "", src: unitId }),
      h("button", { class: "btn primary wide", onclick: () => done() }, "이 과 끝내기"));
    scBox.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  return h("div", { class: "step" },
    h("div", { class: "card q-card" }, h("span", { class: "eyebrow" }, "오픽 스타일 질문"), h("div", { class: "q-en" }, h("p", { class: "q-text" }, u.task.q), speakButtons(app, u.task.q)), koPeek(u.task.qko)),
    h("div", { class: "card" }, h("p", { class: "small muted" }, "빈칸에 내 이야기를 영어로 넣어요. 나만의 답변에 적어 둔 정보는 자동으로 들어가요."),
      h("div", { class: "fields" }, fields.map((f, k) => h("label", { class: "field" }, h("span", null, f.label), inputs[k]))),
      h("div", { class: "preview-box" }, h("span", { class: "small muted" }, "완성된 답변"), preview),
      h("details", { class: "sample" }, h("summary", null, "예시 답변 보기"), h("p", null, u.task.sample, " ", speakButtons(app, u.task.sample))),
      saved ? h("p", { class: "small muted" }, "전에 만든 답변: " + saved.text) : null,
      h("button", { class: "btn primary wide", onclick: save }, "답변 저장하고 말해 보기")),
    scBox);
}

// 7. AI 대화 (선택): 이 과 주제로 AI와 자유롭게 주고받기
function aiStep(app, u, done, unitId) {
  if (!app.tutor.available() && !app.env.hasClaude) return h("p", { class: "muted" }, "AI 대화는 Claude에서 열었을 때만 쓸 수 있어요.");
  let marked = false;
  return h("div", { class: "step" },
    h("p", { class: "step-hint" }, `${u.title} 주제로 AI 선생님과 이야기해요. 이 과에서 배운 문장을 써 보세요.`),
    aiChat(app, { partner: "a kind, patient English tutor", setting: `Practice small talk about: ${u.title} (${u.goal}). Useful sentences: ${u.patterns.map(p => p.en).join(" / ")}`, goal: "use 2-3 sentences from this lesson", maxTurns: 6, onTurn: n => { if (n >= 3 && !marked) { marked = true; app.store.update(s => { P.unitRec(s, unitId).steps.ai = 1; }); app.award(XP.ai, "AI 대화"); } } }));
}

// 수업 안 자동 복습 카드: 복습 큐 문제를 그대로 풀고, 결과는 복습 시험과 같은 간격 규칙을 따른다.
function autoReviewCard(app, items, { title, sub, skip = false, onDone }) {
  const qs = reviewDrill(items);
  if (!qs.length) { setTimeout(onDone, 0); return h("div"); }
  return h("div", { class: "stack auto-review" },
    h("div", { class: "card" },
      h("div", { class: "row between" }, h("h2", null, title), skip ? h("button", { class: "btn ghost sm", onclick: () => onDone() }, "나중에") : null),
      h("p", { class: "muted small" }, sub)),
    speakDrill(app, qs, { review: true, src: "auto-review", onEach: ok => { if (ok) app.award(XP.review); }, onFinish: ({ correct, total }) =>
      h("div", { class: "card center" }, mascot(correct === total ? "wow" : "happy", 72), h("h2", null, `복습 ${correct}/${total}`),
        h("p", { class: "muted" }, correct === total ? "다 말했어요." : "못 한 건 내일 다시 나와요."),
        h("button", { class: "btn primary", onclick: () => onDone() }, "계속하기")) }));
}

// 한국어 뜻은 눌러야 보인다
function koPeek(ko) {
  if (!ko) return null;
  return h("button", { class: "ko-peek small", "aria-expanded": "false", onclick: e => {
    const b = e.currentTarget; const open = b.getAttribute("aria-expanded") !== "true";
    b.setAttribute("aria-expanded", String(open)); b.textContent = open ? ko : "뜻 보기";
  } }, "뜻 보기");
}
