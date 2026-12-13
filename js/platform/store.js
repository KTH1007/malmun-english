import { withoutPersonal } from "./remote.js";
// 학습 기록 저장소: 기기 저장(localStorage)이 기본이고, 있으면 서버 기록과 합친다.
import { emptyState, normalize, merge } from "../core/progress.js";

const KEY = "malmun.progress.v1";
const PROFILE = "malmun.profile.v1";

export class ProgressStore {
  constructor(remote, storage = window.localStorage) {
    this.remote = remote; this.storage = storage; this.listeners = new Set();
    this.state = this.readLocal();
  }
  readLocal() {
    try { return normalize(JSON.parse(this.storage.getItem(KEY))); } catch { return emptyState(); }
  }
  async connect() {
    return this.remote.connect(remote => {
      const merged = merge(this.state, remote);
      if (JSON.stringify(merged) !== JSON.stringify(this.state)) { this.state = merged; this.writeLocal(); this.emit(); }
      if (JSON.stringify(merged) !== JSON.stringify(normalize(remote))) this.remote.write(this.state);
    });
  }
  writeLocal() { try { this.storage.setItem(KEY, JSON.stringify(this.state)); } catch {} }
  // 기록을 바꿀 때는 꼭 이 함수로: 바꾼 뒤 기기와 서버에 저장한다.
  update(fn) {
    const out = fn(this.state);
    this.writeLocal();
    this.remote.write(this.state);
    this.emit();
    return out;
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { this.listeners.forEach(f => { try { f(this.state); } catch (e) { console.error(e); } }); }

  exportCode() {
    const json = JSON.stringify(withoutPersonal(this.state)); // 나만의 답변은 내 정보가 들어 있어 백업 코드에서 뺀다
    return "MALMUN1:" + btoa(unescape(encodeURIComponent(json)));
  }
  importCode(code) {
    const raw = String(code).trim().replace(/^MALMUN1:/, "");
    const data = JSON.parse(decodeURIComponent(escape(atob(raw))));
    if (!data || typeof data !== "object" || !data.days) throw new Error("형식이 맞지 않아요");
    this.update(s => { const m = merge(s, data); Object.keys(s).forEach(k => delete s[k]); Object.assign(s, m); });
  }
  reset() { this.update(s => { const e = emptyState(); Object.keys(s).forEach(k => delete s[k]); Object.assign(s, e, { settings: { ...s.settings, ...e.settings, t: Date.now() } }); }); }

  // 내 정보는 이 기기에만
  profile() { try { return JSON.parse(this.storage.getItem(PROFILE)) || {}; } catch { return {}; } }
  saveProfile(p) { try { this.storage.setItem(PROFILE, JSON.stringify(p)); } catch {} }
}
