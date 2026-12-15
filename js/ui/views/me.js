// 나: 레벨, 연속 기록, 배지, 통계, 모의고사 기록, 설정(목표, 속도, 알림), 설치 안내, 기록 옮기기
import { h, icon, clear, mascot, toast, confirmBox, ring, bar } from "../dom.js";
import * as G from "../../core/game.js";
import { counts } from "../../core/srs.js";
import { isDone } from "../../core/progress.js";
import { addDays, parseYmd } from "../../core/dates.js";
import { gradeNote } from "./mock.js";
import { aiSettingsBlock } from "./ai.js";

export function meView(app) {
  const s = app.store.state, t = app.today();
  const total = G.totalXp(s), lv = G.levelOf(total);
  const st = G.streak(s, t);
  const tr = app.track;
  const done = tr.order.filter(id => isDone(s, id)).length;
  const c = counts(s, t);
  // AI 대화는 Claude 안에서 열었을 때만 된다. 못 쓰는 곳에서는 그 기록과 배지를 보이지 않는다 (이미 받은 배지는 둔다).
  const hasAi = app.tutor.available() || app.env.hasClaude;
  const badges = G.badgeList({ trackId: tr.id, stages: tr.stages }).filter(b => hasAi || b.id !== "talk-10" || s.badges[b.id]);

  const head = h("section", { class: "card me-head" },
    mascot(st >= 3 ? "wow" : "happy", 84),
    h("div", null,
      h("p", { class: "eyebrow" }, `레벨 ${lv.level}`),
      h("h1", null, G.levelTitle(lv.level)),
      bar(lv.into, lv.span, "xp-bar"),
      h("p", { class: "small muted" }, `다음 레벨까지 ${lv.span - lv.into} XP  |  총 ${total} XP`)));

  const stats = h("section", { class: "stat-grid" },
    statBox("flame", `${st}일`, "연속 학습"),
    statBox("shield", `${s.freezes}개`, "보호권"),
    statBox("map", `${done}/${tr.order.length}`, "끝낸 과"),
    statBox("repeat", `${c.mastered}개`, "익힌 문장"),
    hasAi ? statBox("chat", `${s.stats.talk || 0}번`, "AI 대화") : statBox("repeat", `${c.due}개`, "오늘 복습"),
    statBox("trophy", `${s.mocks.length}회`, "모의고사"));

  // 지난 7일: 날마다 얻은 경험치와 목표 달성 여부
  const week = Array.from({ length: 7 }, (_, k) => addDays(t, k - 6));
  const maxXp = Math.max(G.goalOf(s, t), ...week.map(d => s.days[d] || 0));
  const weekXp = week.reduce((a, d) => a + (s.days[d] || 0), 0);
  const metDays = week.filter(d => G.goalMet(s, d) || s.frozen[d]).length;
  const DOW = ["일", "월", "화", "수", "목", "금", "토"];
  const weekSec = h("section", { class: "card week" },
    h("div", { class: "row between" }, h("h2", null, "이번 주"), h("span", { class: "small muted" }, `${weekXp} XP  |  목표 달성 ${metDays}/7일`)),
    h("div", { class: "week-bars", role: "img", "aria-label": `지난 7일 경험치: ${week.map(d => `${DOW[parseYmd(d).getDay()]} ${s.days[d] || 0}`).join(", ")}` },
      week.map(d => {
        const v = s.days[d] || 0, met = G.goalMet(s, d), fz = !!s.frozen[d];
        return h("div", { class: `wb ${met ? "met" : ""} ${fz ? "fz" : ""} ${d === t ? "today" : ""}` },
          h("span", { class: "wb-v small" }, v || ""),
          h("span", { class: "wb-bar", style: `height:${Math.max(4, Math.round((v / maxXp) * 72))}px` }),
          h("span", { class: "wb-d small muted" }, d === t ? "오늘" : DOW[parseYmd(d).getDay()]));
      })),
    h("p", { class: "small muted" }, "진한 막대는 목표를 채운 날, 줄무늬는 보호권으로 지킨 날이에요."));

  const badgeSec = h("section", { class: "card" }, h("h2", null, "배지 ", h("span", { class: "small muted" }, `${badges.filter(b => s.badges[b.id]).length}/${badges.length}`)),
    h("div", { class: "badges" }, badges.map(b => h("div", { class: `badge ${s.badges[b.id] ? "got" : ""}`, title: b.desc },
      h("span", { class: "badge-ic" }, icon(s.badges[b.id] ? "trophy" : "lock")), h("b", null, b.title), h("span", { class: "small muted" }, b.desc)))));

  const mocks = s.mocks.slice(-6).reverse();
  const mockSec = h("section", { class: "card" }, h("h2", null, "모의고사 기록"),
    mocks.length ? h("ul", { class: "mock-hist" }, mocks.map(m => h("li", null, h("span", { class: `pill lv-${m.grade}` }, m.grade), h("span", null, `목표 ${m.target}`), h("span", { class: "small muted" }, `${new Date(m.t).toLocaleDateString("ko-KR")}  평균 ${m.avgWords}단어`))))
      : h("p", { class: "muted small" }, "아직 본 모의고사가 없어요."),
    h("a", { class: "btn ghost wide", href: "#mock" }, "모의고사 보기"));

  // 설정
  const set = (patch) => app.store.update(x => { x.settings = { ...x.settings, ...patch, t: Date.now() }; });
  const goalSel = h("div", { class: "seg" }, [20, 50, 80, 120].map(g => h("button", { class: (s.settings.goal || 50) === g ? "on" : "", onclick: () => { app.store.update(x => G.setGoal(x, g, t)); toast(`하루 목표를 ${g} XP로 바꿨어요. 지난 기록은 그대로예요.`, "good"); } }, `${g} XP`)));
  const rateSel = h("div", { class: "seg" }, [[0.8, "천천히"], [1, "보통"], [1.15, "빠르게"]].map(([r, l]) => h("button", { class: (s.settings.rate || 1) === r ? "on" : "", onclick: () => { set({ rate: r }); app.say("Nice to meet you."); } }, l)));
  const settings = h("section", { class: "card settings" }, h("h2", null, "설정"),
    h("div", { class: "set-row" }, h("div", null, h("b", null, "목표"), h("p", { class: "small muted" }, `지금 ${tr.title}. 바꿔도 진도는 그대로예요.`)), h("a", { class: "btn ghost sm", href: "#start" }, "바꾸기")),
    h("div", { class: "set-row col" }, h("b", null, "하루 목표"), goalSel),
    h("div", { class: "set-row col" }, h("b", null, "원어민 말 속도"), rateSel),
    notifyBlock(app, set));

  const install = installBlock(app);
  const sound = soundBlock(app);

  const sync = h("section", { class: "card" }, h("h2", null, "기록 옮기기"),
    h("p", { class: "small muted" }, app.env.hasClaude ? "Claude 계정으로 연 페이지는 진도가 계정에 저장돼요. 설치한 앱과는 아래 코드로 옮겨요." : "다른 폰이나 브라우저로 옮길 때 코드를 복사해 붙여 넣어요. 내 정보와 녹음은 들어가지 않아요."),
    h("div", { class: "row gap wrap" },
      h("button", { class: "btn ghost sm", onclick: async () => { const code = app.store.exportCode(); try { await navigator.clipboard.writeText(code); toast("기록 코드를 복사했어요", "good"); } catch { prompt2(code); } } }, "내 기록 코드 복사"),
      h("button", { class: "btn ghost sm", onclick: () => importBox(app) }, "코드 붙여 넣기")),
    h("button", { class: "btn danger sm", onclick: async () => { if (await confirmBox({ title: "기록을 처음으로 돌릴까요?", body: "경험치, 진도, 배지, 복습이 모두 지워져요. 되돌릴 수 없어요.", ok: "모두 지우기", danger: true })) { app.store.reset(); app.go("start"); } } }, "기록 초기화"));

  const honest = h("section", { class: "card" }, h("h2", null, "알아 두면 좋은 점"),
    h("p", { class: "small" }, "발음 체크는 내 말이 어떤 단어로 알아들렸는지 비교해요. 소리 하나하나의 정확도를 재는 전문 발음 평가는 아니에요."),
    gradeNote(),
    h("p", { class: "small muted" }, `콘텐츠 ${app.index.contentVersion}  |  ${app.env.artifact ? "Claude 페이지" : app.env.standalone ? "설치한 앱" : "브라우저"}`));

  return h("div", { class: "me" }, head, stats, weekSec, badgeSec, mockSec, settings, aiSettingsBlock(app), sound, install, sync, honest);
}

function statBox(ic, v, l) { return h("div", { class: "stat-box" }, icon(ic), h("b", null, v), h("span", { class: "small muted" }, l)); }

function prompt2(code) {
  const ta = h("textarea", { class: "answer-box", rows: 4, readonly: true }, code);
  confirmBox({ title: "기록 코드", body: ta, ok: "닫기", cancel: null });
  setTimeout(() => ta.select(), 50);
}
async function importBox(app) {
  const ta = h("textarea", { class: "answer-box", rows: 4, placeholder: "MALMUN1: 로 시작하는 코드" });
  if (!(await confirmBox({ title: "기록 코드 붙여 넣기", body: ta, ok: "합치기" }))) return;
  try { app.store.importCode(ta.value); toast("기록을 합쳤어요", "good"); app.render(); }
  catch { toast("코드 형식이 맞지 않아요", "bad"); }
}

function notifyBlock(app, set) {
  const st = app.notifier.status();
  const box = h("div", { class: "set-row col" }, h("b", null, "매일 학습 알림"), h("p", { class: "small muted" }, st.why));
  if (st.mode === "periodic") {
    box.append(h("button", { class: `btn ${app.store.state.settings.notify ? "ghost" : "primary"} sm`, onclick: async () => {
      if (app.store.state.settings.notify) { await app.notifier.disablePeriodic(); set({ notify: false }); toast("알림을 껐어요"); app.render(); return; }
      const r = await app.notifier.enablePeriodic(app.notifyPayload());
      if (r.ok) { set({ notify: true }); toast("알림을 켰어요", "good"); } else toast(r.why, "warn");
      app.render();
    } }, app.store.state.settings.notify ? "알림 끄기" : "알림 켜기"));
  }
  if (st.mode === "calendar" || st.mode === "periodic") {
    const time = h("input", { type: "time", value: app.store.state.settings.notifyTime || "20:00", "aria-label": "알림 시각" });
    box.append(h("div", { class: "row gap wrap" }, time,
      h("button", { class: "btn ghost sm", onclick: () => {
        set({ notifyTime: time.value });
        const url = URL.createObjectURL(app.notifier.icsFile(time.value));
        const a = h("a", { href: url, download: "malmun-daily.ics" }); document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        toast("캘린더 파일을 받았어요. 열어서 추가해 주세요.", "good");
      } }, icon("clock", "ic sm"), "매일 캘린더 알림 만들기")));
  }
  return box;
}

function installBlock(app) {
  const env = app.env;
  const sec = h("section", { class: "card" }, h("h2", null, "폰에 앱으로 설치"));
  if (env.standalone) { sec.append(h("p", { class: "small" }, "지금 설치한 앱으로 쓰고 있어요.")); return sec; }
  if (env.artifact) {
    sec.append(h("p", { class: "small" }, "설치는 GitHub Pages 주소에서 할 수 있어요. 그 주소를 폰 브라우저로 열고 아래 방법대로 홈 화면에 추가해요."));
  }
  if (app.installPrompt) sec.append(h("button", { class: "btn primary wide", onclick: async () => { app.installPrompt.prompt(); await app.installPrompt.userChoice.catch(() => {}); app.installPrompt = null; app.render(); } }, "지금 설치하기"));
  sec.append(h("ol", { class: "small steps" },
    h("li", null, "안드로이드 크롬: 오른쪽 위 점 세 개 -> 홈 화면에 추가 또는 앱 설치"),
    h("li", null, "아이폰 사파리: 아래 공유 버튼 -> 홈 화면에 추가 -> 추가")));
  return sec;
}

// 켜고 끄는 설정 한 줄 (기본은 켜짐)
function toggleRow(app, key, title, sub) {
  const on = () => app.store.state.settings[key] !== false;
  const btn = h("button", { class: `switch ${on() ? "on" : ""}`, role: "switch", "aria-checked": String(on()), "aria-label": title, onclick: () => {
    const v = !on();
    app.store.update(s => { s.settings[key] = v; });
    btn.classList.toggle("on", v); btn.setAttribute("aria-checked", String(v));
    if (v && key === "sfx") app.sfx.play("right");
  } }, h("span", { class: "knob" }));
  return h("div", { class: "set-row" }, h("div", null, h("b", null, title), h("p", { class: "small muted" }, sub)), btn);
}

// 소리 테스트, 음성 파일 받아 두기, 앱 버전과 업데이트 확인
function soundBlock(app) {
  const fileVoice = !!(app.speaker.files && app.speaker.files.size);
  const status = h("p", { class: "small muted" });
  const ver = h("p", { class: "small muted" }, "앱 버전 확인 중");
  app.swVersion().then(v => { ver.textContent = v ? `앱 버전 ${v}` : "앱 버전: 브라우저에서 바로 연 상태"; });
  const dl = h("button", { class: "btn ghost sm", onclick: async () => {
    dl.disabled = true; status.textContent = "받는 중이에요";
    const ok = await app.cacheAllAudio(p => { status.textContent = `소리 파일 ${p.done}/${p.total}`; });
    status.textContent = ok ? "다 받았어요. 인터넷이 없어도 소리가 나요." : "지금은 받을 수 없어요. 앱을 한 번 새로 연 뒤 다시 해 주세요.";
    dl.disabled = false;
  } }, "소리 파일 모두 받기 (약 20MB)");
  const upd = h("button", { class: "btn ghost sm", onclick: async () => {
    upd.disabled = true;
    const r = await app.checkUpdate();
    toast(r === "found" ? "새 버전이 있어요. 아래 업데이트 버튼을 눌러 주세요." : r === "latest" ? "최신 버전이에요." : r === "offline" ? "인터넷이 연결되지 않았어요." : "브라우저에서 바로 연 상태라 늘 최신이에요.", r === "found" ? "good" : "");
    upd.disabled = false;
  } }, "업데이트 확인");
  return h("section", { class: "card settings" }, h("h2", null, "소리와 버전"),
    h("div", { class: "set-row" }, h("div", null, h("b", null, "소리 테스트"),
      h("p", { class: "small muted" }, fileVoice ? "수업 문장은 미리 만들어 둔 음성 파일이라 무음 모드에서도 들려요. 안 들리면 볼륨을 올려 주세요." : "폰 음성으로 읽어요. 아이폰 무음 모드에서는 작게 들리거나 안 들릴 수 있어요.")),
      h("button", { class: "btn ghost sm", onclick: () => app.say("Nice to meet you.") }, icon("speaker", "ic sm"), "듣기")),
    fileVoice && !app.env.hasClaude ? h("div", { class: "set-row col" }, h("b", null, "인터넷 없이 듣기"), dl, status) : null,
    toggleRow(app, "sfx", "효과음", "맞히면 맑은 소리, 틀리면 낮은 소리가 나요. 무음 모드에서도 들려요."),
    "vibrate" in navigator ? toggleRow(app, "haptics", "진동", "맞히고 틀릴 때 짧게 떨려요.") : null,
    h("div", { class: "set-row" }, h("div", null, h("b", null, "마이크 점검"),
      h("p", { class: "small muted" }, "말하기가 안 될 때 녹음과 음성 인식이 어디서 막히는지 확인해요.")),
      h("a", { class: "btn ghost sm", href: "#miccheck" }, icon("mic", "ic sm"), "점검")),
    h("div", { class: "set-row" }, h("div", null, h("b", null, "업데이트"), ver), upd));
}
