// 효과음과 진동. 효과음은 Web Audio로 튼다 (아이폰에서 <audio>로 틀면 그 뒤 음성 인식이 멈춘다).
// Web Audio가 없는 브라우저에서만 <audio>를 쓴다. 오디오 세션을 재생용으로 두어 무음 모드에서도 들린다.
import { forPlayback } from "./audio-session.js";
import { sharedPlayer } from "./web-audio.js";
// 소리는 scripts/gen_sfx.py로 직접 합성한 짧은 파일이다 (sfx/*.mp3).
export const SFX_NAMES = ["right", "wrong", "combo", "complete", "tap"];
const BUZZ = { right: 15, wrong: [30, 40, 30], combo: [15, 30, 15], complete: [20, 40, 20, 40, 60] };

export class Sfx {
  // settings(): { sfx: 켜짐 여부, haptics: 진동 여부 } 를 돌려주는 함수
  constructor(settings, { base = "sfx/", player } = {}) {
    this.settings = settings; this.base = base; this.pool = {}; this.played = [];
    this.web = player || sharedPlayer();
  }
  // 첫 소리가 늦지 않게 효과음 파일을 미리 받아 둔다
  preload() { if (this.web.ok()) SFX_NAMES.forEach(n => { try { this.web.load(this.base + n + ".mp3", { keep: true }).catch(() => {}); } catch {} }); }
  on() { const s = this.settings() || {}; return s.sfx !== false; }
  buzzOn() { const s = this.settings() || {}; return s.haptics !== false; }
  el(name) {
    if (typeof window.Audio !== "function") return null;
    // 같은 소리를 빨리 연달아 낼 수 있게 두 개씩 번갈아 쓴다
    const p = this.pool[name] || (this.pool[name] = { k: 0, list: [] });
    if (p.list.length < 2) { const a = new window.Audio(this.base + name + ".mp3"); try { a.preload = "auto"; a.setAttribute("playsinline", ""); } catch {} p.list.push(a); return a; }
    p.k = (p.k + 1) % 2; return p.list[p.k];
  }
  play(name) {
    if (this.buzzOn() && BUZZ[name]) this.vibrate(BUZZ[name]);
    if (!this.on()) return;
    try {
      if (this.web.ok()) { this.played.push(name); this.web.play(this.base + name + ".mp3", { budgetMs: 3000 }); return; }
      forPlayback();
      const a = this.el(name); if (!a) return;
      a.volume = 1; // 크기는 파일에 맞춰 두었다 (아이폰은 volume 값을 무시해서 기기마다 달라지지 않게)
      try { a.currentTime = 0; } catch {}
      this.played.push(name);
      const r = a.play(); if (r && r.catch) r.catch(() => {});
    } catch {}
  }
  vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch {} }
}
export class NoSfx { play() {} on() { return false; } }
