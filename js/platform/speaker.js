// 원어민 음성 재생. Claude 페이지에서는 Claude 음성, 설치한 앱에서는 폰의 음성 합성을 쓴다.
import { capability } from "./env.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class BrowserSpeaker {
  constructor() { this.synth = window.speechSynthesis || null; this.voice = null; this.pickVoice(); }
  available() { return !!this.synth; }
  pickVoice() {
    if (!this.synth) return;
    const choose = () => {
      const vs = this.synth.getVoices().filter(v => /^en[-_]/i.test(v.lang));
      this.voice = vs.find(v => /en[-_]US/i.test(v.lang) && /natural|google|samantha|aria|jenny/i.test(v.name)) || vs.find(v => /en[-_]US/i.test(v.lang)) || vs[0] || null;
    };
    choose();
    if (this.synth.addEventListener) this.synth.addEventListener("voiceschanged", choose);
  }
  speak(text, { rate = 1 } = {}) {
    if (!this.synth) return Promise.resolve(false);
    return new Promise(resolve => {
      this.synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "en-US"; u.rate = clamp(rate, 0.5, 1.6);
      if (this.voice) u.voice = this.voice;
      u.onend = () => resolve(true); u.onerror = () => resolve(false);
      this.synth.speak(u);
      setTimeout(() => resolve(false), 4000 + text.length * 180);
    });
  }
  stop() { if (this.synth) this.synth.cancel(); }
}

export class ClaudeSpeaker {
  constructor(fallback) { this.fallback = fallback; this.off = false; this.tts = null; this.ready = capability("tts").then(t => { this.tts = t; return t; }); }
  available() { return (!!this.tts && !this.off) || this.fallback.available(); }
  async speak(text, { rate = 1 } = {}) {
    const t = this.tts || (await this.ready);
    if (!t || this.off) return this.fallback.speak(text, { rate });
    try {
      await t.speak(text, { rate: clamp(rate, 0.7, 1.5), language: "en", voice: "airy" });
      return true;
    } catch (e) {
      if (e && e.code === "not_granted") this.off = true;
      if (e && (e.code === "busy" || e.code === "rate_limited")) return false;
      if (e && e.code === "viewer_stopped") return false;
      return this.fallback.speak(text, { rate });
    }
  }
  stop() { try { this.tts && this.tts.stop(); } catch {} this.fallback.stop(); }
}
