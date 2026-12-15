// Web Audio 재생: 아이폰에서 <audio> 대신 쓰는 재생기. 끝, 멈춤, 실패, 캐시, 빠르기 바꾸기(소리 높이 유지)
import { test } from "node:test";
import assert from "node:assert/strict";
import { audioFile } from "../js/platform/audio-key.js";
if (!globalThis.window) globalThis.window = globalThis;
const { WebAudioPlayer, stretch } = await import("../js/platform/web-audio.js");
const { FileSpeaker } = await import("../js/platform/speaker.js");
const { Sfx } = await import("../js/platform/sfx.js");

const sleep = ms => new Promise(r => setTimeout(r, ms));

class FakeCtx {
  constructor() { this.state = "suspended"; this.sampleRate = 8000; this.destination = {}; this.started = []; FakeCtx.last = this; }
  resume() { this.state = "running"; return Promise.resolve(); }
  createBuffer(ch, len, sr) {
    const d = Array.from({ length: ch }, () => new Float32Array(len));
    return { numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr, getChannelData: i => d[i], copyToChannel(a, i) { d[i].set(a); } };
  }
  decodeAudioData(ab, ok, bad) {
    const n = new Uint8Array(ab).length;
    if (!n) { const e = new Error("decode"); bad && bad(e); return Promise.reject(e); }
    const b = this.createBuffer(1, n * 100, 8000), x = b.getChannelData(0);
    for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.sin((2 * Math.PI * 220 * i) / 8000);
    ok && ok(b); return Promise.resolve(b);
  }
  createBufferSource() {
    const ctx = this;
    return { playbackRate: { value: 1 }, connect() {}, start() { ctx.started.push(this); this.t = setTimeout(() => this.onended && this.onended(), 5); }, stop() { this.stopped = true; clearTimeout(this.t); } };
  }
}
function makePlayer({ fail = new Set() } = {}) {
  const fetched = [];
  const fetchFn = async url => { fetched.push(url); if (fail.has(url)) return { ok: false, status: 404 }; return { ok: true, arrayBuffer: async () => new Uint8Array(40).buffer }; };
  const p = new WebAudioPlayer({ Ctx: FakeCtx, fetchFn, doc: null });
  return { p, fetched };
}

test("Web Audio로 틀면 끝 신호가 오고, 같은 파일은 다시 받지 않는다", async () => {
  const { p, fetched } = makePlayer();
  assert.equal(p.ok(), true);
  assert.equal(await p.play("a.mp3").done, "ended");
  assert.equal(await p.play("a.mp3").done, "ended");
  assert.deepEqual(fetched, ["a.mp3"]);
  assert.equal(FakeCtx.last.state, "running", "멈춰 있던 소리를 깨운다");
  assert.equal(FakeCtx.last.started.length, 2);
});

test("멈추면 stopped, 받기 전에 멈추면 아예 틀지 않는다, 못 받으면 failed", async () => {
  const { p } = makePlayer({ fail: new Set(["bad.mp3"]) });
  const a = p.play("a.mp3"); a.stop();
  assert.equal(await a.done, "stopped");
  assert.equal(FakeCtx.last.started.length, 0);
  const b = p.play("b.mp3"); await sleep(1); await sleep(1);
  b.stop();
  assert.equal(await b.done, "stopped");
  assert.equal(await p.play("bad.mp3").done, "failed");
  // 실패한 파일은 캐시에 남지 않아 다음에 다시 받아 본다
  assert.equal(p.cache.has("bad.mp3"), false);
});

test("빠르기: 조금 다르면 그냥 빠르기만, 많이 다르면 소리 높이를 지키며 길이를 바꾼다", async () => {
  const { p } = makePlayer();
  await p.play("s.mp3").done;
  const base = FakeCtx.last.started[0].buffer;
  await p.play("s.mp3", { rate: 0.98 }).done;
  const near = FakeCtx.last.started[1];
  assert.equal(near.buffer, base); assert.equal(near.playbackRate.value, 0.98);
  await p.play("s.mp3", { rate: 0.7 }).done;
  const slow = FakeCtx.last.started[2];
  assert.equal(slow.playbackRate.value, 1, "느리게 틀어도 소리 높이는 그대로");
  assert.ok(Math.abs(slow.buffer.length - base.length / 0.7) <= 2, "길이가 1/0.7배");
  await p.play("s.mp3", { rate: 1.2 }).done;
  assert.ok(Math.abs(FakeCtx.last.started[3].buffer.length - base.length / 1.2) <= 2, "원어민 속도는 짧아짐");
});

test("stretch: 길이가 맞고 소리 크기가 크게 변하지 않는다", () => {
  const sr = 16000, x = new Float32Array(sr);
  for (let i = 0; i < x.length; i++) x[i] = 0.4 * Math.sin((2 * Math.PI * 180 * i) / sr);
  const rms = a => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
  for (const r of [0.6, 0.8, 1.25]) {
    const y = stretch(x, r, sr);
    assert.equal(y.length, Math.ceil(x.length / r));
    assert.ok(y.every(Number.isFinite));
    const ratio = rms(y.subarray(400, y.length - 400)) / rms(x);
    assert.ok(ratio > 0.7 && ratio < 1.3, `크기 비율 ${ratio.toFixed(2)} (빠르기 ${r})`);
  }
  assert.equal(stretch(x, 1, sr).length, x.length);
});

test("문장 음성: Web Audio가 되면 <audio>를 만들지 않고 그걸로 튼다. 못 틀면 폰 음성으로", async () => {
  const { p } = makePlayer({ fail: new Set(["audio/" + audioFile("broken") + ".mp3"]) });
  const fbSaid = [];
  const fb = { available: () => true, speak: async t => { fbSaid.push(t); return true; }, stop() {} };
  const s = new FileSpeaker(fb, { player: p, fetchJson: async () => ({ files: [audioFile("hello"), audioFile("broken")] }) });
  await s.ready;
  assert.equal(s.el, null, "<audio> 요소가 없다");
  assert.equal(s.has("hello"), true);
  assert.equal(await s.speak("hello"), true);
  assert.deepEqual(p.plays, ["audio/" + audioFile("hello") + ".mp3"]);
  assert.equal(await s.speak("broken"), true);
  assert.deepEqual(fbSaid, ["broken"], "파일을 못 틀면 폰 음성으로 읽는다");
  // 재생 중에 멈추면 false
  const pr = s.speak("hello"); s.stop();
  assert.equal(await pr, false);
});

test("효과음도 Web Audio로 튼다", async () => {
  const { p } = makePlayer();
  const sfx = new Sfx(() => ({ sfx: true, haptics: false }), { player: p });
  sfx.preload();
  sfx.play("right"); sfx.play("wrong");
  assert.deepEqual(sfx.played, ["right", "wrong"]);
  assert.deepEqual(p.plays, ["sfx/right.mp3", "sfx/wrong.mp3"]);
  assert.deepEqual(sfx.pool, {}, "<audio> 요소를 만들지 않음");
});
