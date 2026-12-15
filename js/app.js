// 앱 조립: 환경에 맞는 부품(음성, 마이크, AI, 저장)을 골라 끼우고 화면을 연결한다.
import { env } from "./platform/env.js";
import { BrowserSpeaker, ClaudeSpeaker, FileSpeaker } from "./platform/speaker.js";
import { BrowserListener, ClaudeListener } from "./platform/listener.js";
import { fillMeanings } from "./core/srs.js";
import { MicRecorder, RecordingStore } from "./platform/recorder.js";
import { Sfx } from "./platform/sfx.js";
import { ClaudeTutor, GeminiTutor, NoTutor } from "./platform/tutor.js";
import { GeminiSettings } from "./platform/gemini.js";
import { AiVoice, GeminiVoice } from "./platform/ai-voice.js";
import { DbRemote, NoRemote } from "./platform/remote.js";
import { ProgressStore } from "./platform/store.js";
import { Notifier } from "./platform/notifier.js";
import { capability } from "./platform/env.js";
import { ContentRepository } from "./core/content.js";
import { ymd } from "./core/dates.js";
import * as G from "./core/game.js";
import { h, icon, clear, toast, celebrate, mascot, ring, setCelebrateSound } from "./ui/dom.js";
import { todayView } from "./ui/views/today.js";
import { chatView } from "./ui/views/ai.js";
import { homeView, checkpointView } from "./ui/views/home.js";
import { unitView } from "./ui/views/unit.js";
import { practiceView, reviewView, listenView, roleplayListView, roleplayView, k2eView, dailyView } from "./ui/views/practice.js";
import { mockView } from "./ui/views/mock.js";
import { talkView } from "./ui/views/talk.js";
import { survivalView } from "./ui/views/survival.js";
import { profileView, recordingsView } from "./ui/views/personal.js";
import { meView } from "./ui/views/me.js";
import { micCheckView } from "./ui/views/miccheck.js";
import { startView, placementView } from "./ui/views/start.js";
import { attachWordPop } from "./ui/wordpop.js";
import { Glossary } from "./core/gloss.js";
import { currentTrack, chooseTrack, nextUnit } from "./core/progress.js";
import { dailyExpression } from "./core/opic.js";

// [주소 패턴, 화면, 탭, 뒤로 갈 곳, 뒤로 버튼 이름]. 뒤로 갈 곳이 없으면 탭의 첫 화면이다.
const ROUTES = [
  [/^(home)?$/, homeView, "learn"],
  [/^unit\/([\w-]+)$/, unitView, "learn", "home", "학습 지도"],
  [/^checkpoint\/([\w-]+)$/, checkpointView, "learn", "home", "학습 지도"],
  [/^practice$/, practiceView, "practice"],
  [/^review$/, reviewView, "practice", "practice", "연습"],
  [/^listen$/, listenView, "practice", "practice", "연습"],
  [/^chat$/, chatView, "practice", "practice", "연습"],
  [/^roleplay$/, roleplayListView, "practice", "practice", "연습"],
  [/^roleplay\/([\w-]+)$/, roleplayView, "practice", "roleplay", "롤플레이 목록"],
  [/^mock$/, mockView, "practice", "practice", "연습"],
  [/^k2e$/, k2eView, "practice", "practice", "연습"],
  [/^talk$/, talkView, "learn", "home", "학습 지도"],
  [/^today$/, todayView, "learn", "home", "학습"],
  [/^survival$/, survivalView, "practice", "practice", "연습"],
  [/^survival\/([\w-]+)$/, survivalView, "practice", "survival", "생존 표현"],
  [/^daily$/, dailyView, "practice", "practice", "연습"],
  [/^profile$/, profileView, "practice", "practice", "연습"],
  [/^recordings$/, recordingsView, "practice", "practice", "연습"],
  [/^me$/, meView, "me"],
  [/^miccheck$/, micCheckView, "me", "me", "나"],
  [/^start$/, startView, "start", "me", "나"],
  [/^placement\/([\w-]+)$/, placementView, "start", "start", "목표 고르기"]
];

const LISTEN_WORDS = /듣기|천천히|원어민/;
// 소리를 내는 버튼인지: 큰 재생 버튼, 대화 줄, 놓친 단어 칩, 이름에 듣기가 들어간 버튼
function statChip(cls, label, explain, ...kids) {
  return h("button", { type: "button", class: cls, title: label, "aria-label": label, onclick: () => toast(explain, "info", 3200) }, ...kids);
}

export function isListenButton(el) {
  if (!el || !el.matches) return false;
  if (el.matches(".big-play, .line, .chip.miss")) return true;
  return LISTEN_WORDS.test((el.getAttribute("aria-label") || "") + " " + (el.textContent || ""));
}

export class App {
  constructor(root) {
    this.root = root;
    this.env = env;
    const browserSpeaker = new BrowserSpeaker();
    const browserListener = new BrowserListener();
    const fetchJson = p => fetch(p).then(r => { if (!r.ok) throw new Error(p); return r.json(); });
    // 설치한 앱과 GitHub 페이지: 미리 만든 음성 파일 먼저 (무음 모드에서도 들림), 없으면 폰 음성 합성
    this.speaker = env.hasClaude ? new ClaudeSpeaker(browserSpeaker) : new FileSpeaker(browserSpeaker, { fetchJson });
    // 소리가 안 나면 한 번 안내 (무음 스위치, 볼륨)
    let hinted = 0;
    this.speaker.onTrouble = () => {
      if (Date.now() - hinted < 60000) return; hinted = Date.now();
      toast("소리가 안 나면 볼륨을 올리고, 블루투스 이어폰 연결을 확인해 주세요. 폰 음성으로 읽는 문장은 무음 모드에서 조용할 수 있어요.", "warn", 6000);
    };
    this.listener = env.hasClaude ? new ClaudeListener(browserListener) : browserListener;
    // 효과음: 설정에서 끌 수 있다 (기본은 켜짐)
    this.sfx = new Sfx(() => this.store && this.store.state.settings);
    this.sfx.preload();
    setCelebrateSound(() => this.sfx.play("complete"));
    this.recorder = env.artifact ? { available: () => false, recording: () => false } : new MicRecorder();
    this.recStore = new RecordingStore();
    this.gemini = new GeminiSettings();
    this.tutor = this.makeTutor();
    this.aiVoice = this.makeAiVoice();
    this.store = new ProgressStore(env.hasClaude ? new DbRemote() : new NoRemote());
    this.notifier = new Notifier(null);
    this.content = new ContentRepository(p => fetch(p, { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error(`${p} ${r.status}`); return r.json(); }));
    this.cleanup = null;
  }

  today() { return ymd(); }
  // 소리를 내는 동안 그 소리를 낸 듣기 버튼을 켜진 모양(.playing)으로 둔다.
  // 방금 누른 버튼이 듣기 버튼이면 그 버튼을, 자동으로 읽는 경우에는 화면의 큰 재생 버튼이나 지금 줄을 표시한다.
  // native: 원어민 속도로 (빠르게 읽은 파일)
  say(text, rate = 1, { native = false } = {}) {
    const p = this.speaker.speak(text, { rate: rate * (this.store.state.settings.rate || 1), native });
    const el = this.playTarget();
    this.markPlaying(el);
    const mine = ++this.playSeq;
    const done = () => { if (this.playSeq === mine) this.markPlaying(null); };
    Promise.resolve(p).then(done, done);
    clearTimeout(this.playTimer); this.playTimer = setTimeout(done, 20000);
    return p;
  }
  playTarget() {
    const t = this.lastTap;
    if (t && Date.now() - t.at < 1000 && t.el.isConnected && isListenButton(t.el)) return t.el;
    const v = this.view;
    return v ? (v.querySelector(".line.cur") || v.querySelector(".big-play")) : null;
  }
  markPlaying(el) {
    if (this.playingEl && this.playingEl !== el) this.playingEl.classList.remove("playing");
    this.playingEl = el || null;
    if (el) el.classList.add("playing");
  }
  go(hash) { if (location.hash.slice(1) === hash) this.render(); else location.hash = hash; }

  // AI 선생님 고르기: Claude 페이지면 Claude, 아니면 설정에 넣은 Gemini 키, 둘 다 없으면 없음
  makeTutor() {
    if (env.hasClaude) return new ClaudeTutor();
    const g = this.gemini.load();
    return g.key && g.model ? new GeminiTutor(g) : new NoTutor();
  }
  refreshTutor() { if (!env.hasClaude) { this.tutor = this.makeTutor(); this.aiVoice = this.makeAiVoice(); } }
  // AI 대화 목소리: Gemini 키가 있으면 Gemini 음성을 <audio>로, 아니면 폰 음성(Claude 페이지면 Claude 음성)
  makeAiVoice() {
    const g = env.hasClaude ? null : this.gemini.load();
    const synth = g && g.key ? new GeminiVoice(g, { save: patch => this.gemini.save(patch) }) : null;
    return new AiVoice({ synth, player: this.speaker.play ? this.speaker : null, phone: this.speaker });
  }
  // AI 말 읽기. 누른 듣기 버튼은 재생 중 표시
  sayAi(text, { rate = 1 } = {}) {
    this.speaker.stop();
    const p = this.aiVoice.speak(text, { rate: rate * (this.store.state.settings.rate || 1) });
    const el = this.playTarget();
    this.markPlaying(el);
    const mine = ++this.playSeq;
    const done = () => { if (this.playSeq === mine) this.markPlaying(null); };
    p.then(done, done);
    return p;
  }

  async boot() {
    this.shell();
    this.view.append(h("div", { class: "loading" }, mascot("happy", 80), h("p", null, "수업을 준비하고 있어요")));
    try {
      const idx = await this.content.index();
      this.index = idx;
      this.track = await this.content.track(currentTrack(this.store.state));
      this.store.update(s => { fillMeanings(s, this.track.allWords); });
      const [roleplays, mock, daily, glossary, survival, listening] = await Promise.all(["roleplays", "mock", "daily", "glossary", "survival", "listening"].map(n => this.content.extra(n)));
      this.extras = { roleplays, mock, daily, survival, listening };
      this.glossaryBase = glossary || {};
      await this.buildGlossary();
    } catch (e) {
      clear(this.view).append(h("div", { class: "card center" }, mascot("sad", 80), h("h2", null, "수업 자료를 못 불러왔어요"), h("p", { class: "muted" }, "인터넷 연결을 확인하고 다시 열어 주세요."), h("button", { class: "btn primary", onclick: () => location.reload() }, "다시 시도")));
      return;
    }
    // 보호권: 어제를 놓쳤으면 자동으로 지킨다
    const used = this.store.update(s => G.applyFreeze(s, this.today()));
    if (used) setTimeout(() => celebrate({ title: "보호권이 연속 기록을 지켰어요", sub: `${used === 1 ? "어제 하루" : `${used}일`} 빠졌지만 보호권 ${used}개로 기록을 지켰어요. 오늘 이어 가요.`, ic: "shield", confetti: false }), 600);
    this.store.on(() => { this.paintTop(); if (this.routeName === "learn-home" || this.routeName === "me") this.render(); });
    if (env.hasClaude) { this.store.connect(); ["dictation", "tts", "sample"].forEach(n => capability(n)); }
    window.addEventListener("hashchange", () => this.render());
    attachWordPop(this, this.view);
    if (!this.store.state.settings.onboarded && !/^#(start|placement)/.test(location.hash)) location.replace("#start");
    this.render();
    this.registerSw();
  }

  // 단어 뜻은 가장 큰 코스(AL)의 모든 과에서 모은다. 목표가 낮아도 뜻은 다 보여 준다.
  async buildGlossary() {
    let units = Object.values(this.track.unitsById);
    try { const all = await this.content.track("opic-al"); units = Object.values(all.unitsById); } catch {}
    this.glossary = new Glossary({ units, daily: (this.extras.daily && this.extras.daily.items) || [], base: this.glossaryBase });
  }
  // 목표(코스) 바꾸기: 과 id로 진도를 저장하므로 바꿔도 끝낸 과는 그대로 남는다.
  async setTrack(trackId) {
    const tr = await this.content.track(trackId);
    this.store.update(s => chooseTrack(s, tr.id));
    this.track = tr;
    this.updateNotifyPayload();
    return tr;
  }

  shell() {
    if (!this.tapWatch) {
      this.tapWatch = true; this.playSeq = 0;
      // 어느 버튼을 눌러서 소리가 났는지 알려고 마지막으로 누른 버튼을 기억한다
      document.addEventListener("click", e => { const b = e.target && e.target.closest && e.target.closest("button"); if (b) this.lastTap = { el: b, at: Date.now() }; }, true);
    }
    clear(this.root);
    this.top = h("header", { class: "topbar" });
    this.view = h("main", { class: "view", id: "view", tabindex: "-1" });
    const tab = (id, hash, ic, label) => h("a", { class: "tab", href: "#" + hash, "data-tab": id }, icon(ic), h("span", null, label));
    this.nav = h("nav", { class: "tabbar", "aria-label": "메뉴" }, tab("learn", "home", "map", "학습"), tab("practice", "practice", "dumbbell", "연습"), tab("me", "me", "user", "나"));
    this.root.append(this.top, this.view, this.nav);
    this.paintTop();
  }

  paintTop() {
    const s = this.store.state, t = this.today();
    const r = this.route;
    // 하위 화면: 왼쪽에 뒤로 가기만 크게 둔다. 처음 실행 중 목표 고르기에는 뒤로 갈 곳이 없다.
    const parent = r && r[3] && !(r[3] === "me" && !s.settings.onboarded) ? r[3] : null;
    this.top.classList.toggle("sub", !!parent);
    if (parent) {
      clear(this.top).append(
        h("button", { class: "top-back", type: "button", "aria-label": "뒤로 가기: " + r[4], onclick: () => this.back(parent) },
          icon("back"), h("span", null, r[4])),
        h("span", { class: "top-stat", title: "연속 학습일" }, icon("flame", "ic sm"), G.streak(s, t)));
      return;
    }
    const st = G.streak(s, t), xp = G.todayXp(s, t), goal = s.settings.goal || 50;
    const lv = G.levelOf(G.totalXp(s));
    clear(this.top).append(
      h("a", { class: "brand", href: "#home", "aria-label": "말문 처음으로" }, mascot("happy", 30), h("span", null, "말문")),
      h("div", { class: "stats" },
        // 아이콘만으로는 뜻을 모르니 누르면 짧게 알려 준다
        statChip(`stat flame ${G.goalMet(s, t) ? "lit" : ""}`, "연속 학습일", `연속 학습 ${st}일째예요. 하루 목표 ${goal} XP를 채우면 하루가 이어져요.`, icon("flame", "ic sm"), st),
        statChip("stat shield", "보호권", `보호권 ${s.freezes}개. 하루를 놓쳐도 연속 기록을 지켜 줘요. 7일 연속이면 하나 받아요.`, icon("shield", "ic sm"), s.freezes),
        statChip("stat xp", `오늘 경험치 ${xp}/${goal}`, `오늘 ${xp} XP를 모았어요. 하루 목표는 ${goal} XP예요.`, ring(xp, goal, 26, 4), h("b", null, xp)),
        statChip("stat lv", G.levelTitle(lv.level), `레벨 ${lv.level} ${G.levelTitle(lv.level)}. 경험치가 쌓이면 올라가요.`, "Lv." + lv.level)));
  }

  // 뒤로 가기. 시험처럼 그만두면 안 되는 화면은 leaveGuard로 먼저 물어본다.
  async back(parent) {
    if (this.leaveGuard) { const ok = await this.leaveGuard(); if (!ok) return; }
    this.leaveGuard = null;
    this.go(parent);
  }

  render() {
    const hash = decodeURIComponent(location.hash.slice(1));
    this.leaveGuard = null;
    if (this.cleanup) { try { this.cleanup(); } catch {} this.cleanup = null; }
    this.speaker.stop();
    let route = ROUTES.find(r => r[0].test(hash)) || ROUTES[0];
    const m = hash.match(route[0]) || [];
    this.route = route;
    this.routeName = route[2] === "learn" && route[1] === homeView ? "learn-home" : route[2];
    this.nav.querySelectorAll(".tab").forEach(a => a.classList.toggle("on", a.dataset.tab === route[2]));
    document.body.classList.toggle("onboarding", route[2] === "start");
    clear(this.view);
    try {
      const out = route[1](this, ...m.slice(1));
      const el = out && out.el ? out.el : out;
      if (out && out.cleanup) this.cleanup = out.cleanup;
      this.view.append(el);
    } catch (e) {
      console.error(e);
      this.view.append(h("div", { class: "card center" }, mascot("sad", 72), h("h2", null, "화면을 그리다 문제가 생겼어요"), h("p", { class: "muted small" }, String(e && e.message || e)), h("a", { class: "btn primary", href: "#home" }, "처음으로")));
    }
    window.scrollTo(0, 0);
    this.paintTop();
  }

  // 경험치 주기 + 목표 달성, 레벨업, 보호권, 배지 축하
  award(amount, why) {
    if (!amount) return;
    const t = this.today();
    const ev = this.store.update(s => G.addXp(s, amount, t));
    toast(`+${amount} XP${why ? "  " + why : ""}`, "xp", 1600);
    if (ev.goalJustMet) celebrate({ title: "오늘 목표 달성!", sub: `연속 ${G.streak(this.store.state, t)}일째예요. 내일도 만나요.`, mood: "wow" });
    if (ev.freezeEarned) celebrate({ title: "보호권 1개를 받았어요", sub: "하루를 놓쳐도 연속 기록을 지켜 줘요.", ic: "shield", confetti: false });
    if (ev.levelUp) celebrate({ title: `레벨 ${ev.levelUp}!`, sub: G.levelTitle(ev.levelUp) + " 칭호를 얻었어요." });
    this.checkBadges();
    this.updateNotifyPayload();
  }
  checkBadges() {
    const fresh = this.store.update(s => G.checkBadges(s, { trackId: this.track.id, stages: this.track.stages, today: this.today() }));
    fresh.forEach(b => celebrate({ title: `배지: ${b.title}`, sub: b.desc, ic: "trophy" }));
  }
  bump(stat, n = 1) { this.store.update(s => { s.stats[stat] = (s.stats[stat] || 0) + n; }); this.checkBadges(); }

  notifyPayload() {
    const next = nextUnit(this.store.state, this.track.order);
    const u = next && this.track.unitsById[next];
    const d = dailyExpression(this.extras.daily, this.today());
    return { title: u ? `오늘의 수업: ${u.title}` : "오늘의 복습", body: `오늘의 표현 ${d.en} (${d.ko})`, url: u ? `#unit/${u.id}` : "#review" };
  }
  updateNotifyPayload() {
    if (!this.track || !this.extras) return;
    this.notifier.updatePayload(this.notifyPayload());
  }

  // 지금 쓰는 앱 버전 (서비스 워커에게 묻는다)
  swVersion() {
    const c = typeof navigator !== "undefined" && navigator.serviceWorker && navigator.serviceWorker.controller;
    if (!c) return Promise.resolve(null);
    return new Promise(res => { const ch = new MessageChannel(); ch.port1.onmessage = e => res(e.data); c.postMessage("version", [ch.port2]); setTimeout(() => res(null), 1500); });
  }
  // 업데이트 확인: 새 버전이 있으면 아래 알림이 뜨고, 없으면 최신이라고 알려 준다
  async checkUpdate() {
    if (!this.reg) return "none";
    try { await this.reg.update(); } catch { return "offline"; }
    await new Promise(r => setTimeout(r, 1500));
    return this.reg.waiting || this.reg.installing ? "found" : "latest";
  }
  // 음성 파일 전부 받아 두기 (오프라인에서도 소리)
  cacheAllAudio(onProgress) {
    const c = navigator.serviceWorker && navigator.serviceWorker.controller;
    const files = this.speaker.files ? [...this.speaker.files].map(f => "audio/" + f + ".mp3").concat([...(this.speaker.fast || [])].map(f => "audio/fast/" + f + ".mp3")) : [];
    if (!c || !files.length) return Promise.resolve(false);
    return new Promise(res => {
      const ch = new MessageChannel();
      ch.port1.onmessage = e => { onProgress && onProgress(e.data); if (e.data.finished) res(true); };
      c.postMessage({ type: "cache-audio", files }, [ch.port2]);
    });
  }

  async registerSw() {
    if (!env.canSw) return;
    try {
      // sw.js는 HTTP 캐시를 거치지 않고 매번 서버에서 확인한다 (홈 화면 앱에 업데이트가 늦게 가는 걸 막는다)
      const reg = await navigator.serviceWorker.register("sw.js", { updateViaCache: "none" });
      this.reg = reg;
      this.notifier = new Notifier(reg);
      this.updateNotifyPayload();
      // 업데이트 알림은 하나만. 새 버전이 또 오면 버튼이 가장 새 버전을 가리키게 한다
      const showUpdate = w => {
        document.querySelectorAll(".update-bar").forEach(b => b.remove());
        const bar = h("div", { class: "update-bar" }, "새 수업과 기능이 준비됐어요", h("button", { class: "btn sm primary", onclick: () => { (reg.waiting || w).postMessage("skip-waiting"); } }, "업데이트"));
        document.body.append(bar);
      };
      if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        w && w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) showUpdate(w); });
      });
      let reloaded = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => { if (!reloaded) { reloaded = true; location.reload(); } });
      setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
      // 홈 화면 앱은 껐다 켜도 새로 열리지 않고 이어지는 일이 많아서, 다시 볼 때마다 확인한다
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
    } catch (e) { console.warn("sw", e); }
    window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); this.installPrompt = e; });
  }
}
