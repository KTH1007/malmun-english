// 진도 동기화: Claude 페이지에서는 내 계정 전용 저장소(db)에 진도를 보관해 다른 기기에서도 이어서 한다.
// 나만의 답변에 쓰는 내 정보(프로필)와 녹음은 여기로 보내지 않는다.
import { capability } from "./env.js";

export class DbRemote {
  constructor() { this.doc = null; this.ready = false; this.writing = false; this.pending = null; }
  async connect(onRemote) {
    const [db, user] = await Promise.all([capability("db", 15000), capability("user", 15000)]);
    if (!db || !user) return false;
    let id;
    try { id = await user.id(); } catch { return false; }
    if (!id) return false;
    this.doc = db.doc(`data/users/${id}/progress`);
    this.doc.onSnapshot(snap => {
      const fromCache = !!(snap.metadata && snap.metadata.fromCache);
      if (snap.exists) {
        try { const d = snap.data(); onRemote(JSON.parse(d.json)); } catch {}
      }
      if (!fromCache) { const first = !this.ready; this.ready = true; if (first && this.pending) this.flush(); }
    }, () => {});
    return true;
  }
  // 서버 기록을 한 번 받은 뒤에만 쓴다. 쓰기는 한 번에 하나씩.
  write(state) {
    this.pending = withoutPersonal(state);
    if (!this.doc || !this.ready) return;
    clearTimeout(this.t);
    this.t = setTimeout(() => this.flush(), 1500);
  }
  async flush() {
    if (!this.doc || !this.ready || this.writing || !this.pending) return;
    const s = this.pending; this.pending = null; this.writing = true;
    try { await this.doc.set({ json: JSON.stringify(s), t: Date.now() }); } catch { this.pending = this.pending || s; }
    this.writing = false;
    if (this.pending) this.write(this.pending);
  }
}

// 나만의 답변(my- 로 시작)은 내 정보가 들어 있어서 기기 밖으로 보내지 않는다.
export function withoutPersonal(state) {
  const scripts = {};
  for (const [k, v] of Object.entries(state.scripts || {})) if (!k.startsWith("my-")) scripts[k] = v;
  return { ...state, scripts };
}

export class NoRemote { async connect() { return false; } write() {} }
