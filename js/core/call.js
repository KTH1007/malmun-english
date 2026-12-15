// 전화처럼 주고받는 AI 대화의 흐름. 화면과 기기(마이크, 소리, AI)는 밖에서 넣어 준다.
//
// 흐름: AI가 말함 -> 끝나면 저절로 듣기 -> 내가 말을 멈추면 저절로 보냄 -> AI 답 -> AI가 말함 -> ...
// 저절로 듣기가 안 되는 폰(시작 신호가 안 옴)이면 그때부터는 버튼을 눌러 말하는 방식으로 바꾼다.
// 내가 아무 말도 안 하면 한 번 더 들어 보고, 그래도 없으면 버튼을 눌러 말하도록 기다린다.
//
// deps:
//   ask(history) -> Promise<{ reply, ko, review, done }>   AI에게 묻기
//   speak(text)  -> Promise<{ ok, via, stopped }>          AI 말 소리로
//   listen({ onPartial }) -> Promise<{ text, error }>      내 말 듣기 (한 번)
//   stopListen(), stopSpeak()
//   emit(event)   화면에 알리기
//   wait(ms)      기다리기 (테스트에서 바꿀 수 있게)
//
// 상태: idle(시작 전) ai(말하는 중) listen(듣는 중) think(답 기다림) wait(눌러서 말하기) ended(끝)

export const CALL_STATES = ["idle", "ai", "listen", "think", "wait", "ended"];
const HARD_MIC = ["no-start", "start-failed", "not-allowed", "service-not-allowed", "audio-capture", "unavailable"];

export class CallSession {
  constructor(deps, { opener = "", maxQuiet = 2, gapMs = 300 } = {}) {
    this.d = { wait: ms => new Promise(r => setTimeout(r, ms)), emit: () => {}, stopListen() {}, stopSpeak() {}, ...deps };
    this.opener = opener; this.maxQuiet = maxQuiet; this.gapMs = gapMs;
    this.state = "idle"; this.history = []; this.auto = true; this.quiet = 0; this.run = 0; this.turns = 0; this.seq = 0;
    this.pendingText = ""; // 보내다 실패한 내 말 (다시 보내기)
  }
  set(state, extra = {}) { this.state = state; this.d.emit({ type: "state", state, ...extra }); }
  alive(run) { return run === this.run && this.state !== "ended"; }
  id() { return ++this.seq; }

  // 전화 걸기. 첫 말은 opener가 있으면 그걸로, 없으면 AI가 먼저 말을 건다
  async start() {
    if (this.state !== "idle") return;
    const run = ++this.run;
    if (this.opener) {
      this.history.push({ who: "ai", text: this.opener });
      this.d.emit({ type: "ai", id: this.id(), text: this.opener, ko: "" });
      await this.say(this.opener, run);
      if (this.alive(run)) this.next(run);
    } else {
      await this.send(null, run);
    }
  }

  async say(text, run) {
    this.set("ai");
    const r = await this.d.speak(text).catch(() => ({ ok: false }));
    if (!this.alive(run)) return;
    if (!r || (!r.ok && !r.stopped)) this.d.emit({ type: "voice-trouble", via: r && r.via });
    else if (r.via) this.d.emit({ type: "voice", via: r.via });
  }

  // AI 말이 끝난 뒤: 저절로 듣거나, 버튼을 기다린다
  async next(run) {
    if (!this.alive(run)) return;
    if (!this.auto) { this.set("wait"); return; }
    await this.d.wait(this.gapMs); // 스피커 소리가 마이크에 들어가지 않게 잠깐 쉰다
    if (this.alive(run)) this.hear(run);
  }

  async hear(run) {
    this.set("listen");
    const r = await this.d.listen({ onPartial: t => this.d.emit({ type: "partial", text: t }) }).catch(() => ({ text: "", error: "start-failed" }));
    if (!this.alive(run) || this.state !== "listen") return;
    const text = String((r && r.text) || "").trim();
    if (text) { this.quiet = 0; return this.send(text, run); }
    const err = r && r.error;
    if (err === "aborted") { this.set("wait"); return; }
    if (HARD_MIC.includes(err)) {
      // 이 폰은 저절로 듣기가 안 된다: 이제부터는 눌러서 말하기
      this.auto = false;
      this.d.emit({ type: "mic-trouble", error: err });
      this.set("wait");
      return;
    }
    this.quiet++;
    if (this.quiet < this.maxQuiet) return this.hear(run);
    this.quiet = 0;
    this.d.emit({ type: "quiet" });
    this.set("wait");
  }

  async send(text, run = this.run) {
    if (!this.alive(run)) return;
    let meId = 0;
    if (text) { meId = this.id(); this.history.push({ who: "me", text, id: meId }); this.d.emit({ type: "me", id: meId, text }); }
    this.set("think");
    let r;
    try { r = await this.d.ask(this.history); }
    catch (e) {
      if (!this.alive(run)) return;
      if (text) { this.history.pop(); this.pendingText = text; this.d.emit({ type: "unsent", id: meId, text }); }
      this.d.emit({ type: "error", error: e });
      this.set("wait");
      return;
    }
    if (!this.alive(run)) return;
    this.pendingText = "";
    if (text) { this.turns++; this.d.emit({ type: "review", id: meId, text, review: r.review }); }
    this.history.push({ who: "ai", text: r.reply });
    this.d.emit({ type: "ai", id: this.id(), text: r.reply, ko: r.ko });
    if (text) this.d.emit({ type: "turn", turns: this.turns, done: !!r.done });
    await this.say(r.reply, run);
    this.next(run);
  }

  // 큰 버튼: 듣는 중이면 그만 듣고 보내기, AI가 말하는 중이면 끊고 바로 듣기, 기다리는 중이면 듣기
  talk() {
    const run = this.run;
    if (this.state === "listen") { this.d.stopListen(); return; }
    if (this.state === "ai") { this.d.stopSpeak(); this.run++; this.hear(this.run); return; }
    if (this.state === "wait") { this.quiet = 0; this.hear(run); }
  }
  // 손으로 쓴 말 보내기
  type(text) {
    text = String(text || "").trim();
    if (!text || this.state === "ended" || this.state === "idle" || this.state === "think") return false;
    if (this.state === "listen") { this.run++; this.d.stopListen(); }
    if (this.state === "ai") { this.run++; this.d.stopSpeak(); }
    this.send(text, this.run);
    return true;
  }
  retry() { const t = this.pendingText; if (t && this.state === "wait") { this.pendingText = ""; this.send(t, this.run); } }
  // 잠깐 멈춤: 듣기나 말하기를 멈추고 버튼을 기다린다
  hold() {
    if (this.state === "listen" || this.state === "ai") {
      this.run++;
      this.d.stopListen(); this.d.stopSpeak();
      this.set("wait");
    }
  }
  end() {
    if (this.state === "ended") return;
    this.run++;
    this.d.stopListen(); this.d.stopSpeak();
    this.set("ended", { turns: this.turns });
  }
}
