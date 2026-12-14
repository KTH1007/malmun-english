// 내 목소리 녹음과 보관. 문장마다 처음 녹음과 최근 녹음을 남겨 전후를 비교한다.
// 녹음은 이 기기(IndexedDB)에만 저장되고 어디로도 보내지 않는다.

export class MicRecorder {
  constructor() { this.ok = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder); this.blocked = false; }
  available() { return this.ok && !this.blocked; }
  async start() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(e => { this.blocked = true; throw e; });
    const type = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", ""].find(t => !t || (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)));
    const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks = [];
    rec.ondataavailable = e => e.data && e.data.size && chunks.push(e.data);
    const done = new Promise(res => { rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); res(new Blob(chunks, { type: rec.mimeType || "audio/webm" })); }; });
    rec.start();
    this.cur = { rec, done };
    this.timer = setTimeout(() => this.stop(), 20000);
  }
  async stop() {
    clearTimeout(this.timer);
    if (!this.cur) return null;
    const { rec, done } = this.cur; this.cur = null;
    if (rec.state !== "inactive") rec.stop();
    return done;
  }
  recording() { return !!this.cur; }
}

export class RecordingStore {
  constructor(name = "eng-recordings") { this.name = name; this.dbp = null; }
  db() {
    if (!this.dbp) this.dbp = new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error("no-idb"));
      const r = indexedDB.open(this.name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore("rec", { keyPath: "key" });
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    return this.dbp;
  }
  async tx(mode, fn) {
    const db = await this.db();
    return new Promise((res, rej) => { const t = db.transaction("rec", mode); const st = t.objectStore("rec"); const out = fn(st); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); });
  }
  static keyOf(en) { return String(en).toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim(); }
  async get(en) { const k = RecordingStore.keyOf(en); return this.tx("readonly", st => st.get(k)); }
  async save(en, ko, blob) {
    const key = RecordingStore.keyOf(en);
    const old = await this.get(en);
    const now = Date.now();
    const rec = old ? { ...old, latest: { blob, t: now }, count: (old.count || 1) + 1 } : { key, en, ko, first: { blob, t: now }, latest: null, count: 1 };
    await this.tx("readwrite", st => st.put(rec));
    return rec;
  }
  async all() { return this.tx("readonly", st => st.getAll()); }
  async remove(en) { const k = RecordingStore.keyOf(en); return this.tx("readwrite", st => st.delete(k)); }
}
