// 내 목소리 녹음과 보관. 문장마다 처음 녹음과 최근 녹음을 남겨 전후를 비교한다.
// 녹음은 이 기기(IndexedDB)에만 저장되고 어디로도 보내지 않는다.
import { captureStart, captureEnd } from "./audio-session.js";

export class MicRecorder {
  constructor() { this.ok = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder); this.blocked = false; }
  available() { return this.ok && !this.blocked; }
  async start() {
    captureStart();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(e => { this.blocked = true; captureEnd(); throw e; });
    const type = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", ""].find(t => !t || (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)));
    const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks = [];
    rec.ondataavailable = e => e.data && e.data.size && chunks.push(e.data);
    const done = new Promise(res => { rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); captureEnd(); res(new Blob(chunks, { type: rec.mimeType || "audio/webm" })); }; });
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
    return new Promise((res, rej) => { const t = db.transaction("rec", mode); const st = t.objectStore("rec"); const out = fn(st); t.oncomplete = () => res(out ? out.result : undefined); t.onerror = () => rej(t.error); });
  }
  static keyOf(en) { return String(en).toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim(); }
  // 소리는 Blob 대신 바이트(ArrayBuffer)와 형식으로 저장한다. 사파리 일부 버전은 IndexedDB에 Blob을 넣다 실패해서.
  // 읽을 때 다시 Blob으로 만들어 돌려준다. 예전에 Blob으로 저장한 녹음도 그대로 읽힌다.
  static async pack(blob) {
    // 아이폰 iOS 13 이하 사파리에는 blob.arrayBuffer가 없어서 FileReader로 읽는다
    const buf = blob.arrayBuffer ? await blob.arrayBuffer() : await new Promise((res, rej) => {
      const fr = new window.FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(fr.error); fr.readAsArrayBuffer(blob);
    });
    return { buf: new Uint8Array(buf).slice().buffer, type: blob.type || "audio/mp4" };
  }
  static unpackOne(x) { return x && x.buf ? { blob: new Blob([x.buf], { type: x.type }), t: x.t } : x; }
  static unpack(r) { return r ? { ...r, first: RecordingStore.unpackOne(r.first), latest: RecordingStore.unpackOne(r.latest) } : r; }
  async raw(en) { const k = RecordingStore.keyOf(en); return this.tx("readonly", st => st.get(k)); }
  async get(en) { return RecordingStore.unpack(await this.raw(en)); }
  async save(en, ko, blob) {
    const key = RecordingStore.keyOf(en);
    const old = await this.raw(en);
    const now = Date.now();
    const snd = { ...(await RecordingStore.pack(blob)), t: now };
    const rec = old ? { ...old, latest: snd, count: (old.count || 1) + 1 } : { key, en, ko, first: snd, latest: null, count: 1 };
    await this.tx("readwrite", st => st.put(rec));
    return RecordingStore.unpack(rec);
  }
  async all() { return (await this.tx("readonly", st => st.getAll())).map(RecordingStore.unpack); }
  async remove(en) { const k = RecordingStore.keyOf(en); return this.tx("readwrite", st => st.delete(k)); }
}
