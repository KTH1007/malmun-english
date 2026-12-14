// 미리 만든 음성 파일: 이름 계산이 빌드 스크립트와 같은지, 목록의 파일이 다 있는지, 재생과 대체 동작
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { audioFile } from "../js/platform/audio-key.js";
if (!globalThis.window) globalThis.window = globalThis;
const { FileSpeaker } = await import("../js/platform/speaker.js");

const ROOT = new URL("../", import.meta.url).pathname;
const index = JSON.parse(readFileSync(ROOT + "audio/index.json", "utf8"));

test("파일 이름 계산이 빌드 스크립트(파이썬)와 같다", () => {
  const texts = ["Hello, I'm Minsu.", "hello", "It’s  fine ", "Can I get an iced latte, please?"];
  const py = execFileSync("python3", ["-I", "-c", `import sys,json; sys.path.insert(0, ${JSON.stringify(ROOT + "scripts")}); import audio_texts as A; print(json.dumps([A.file_of(t) for t in json.loads(sys.argv[1])]))`, JSON.stringify(texts)]).toString();
  assert.deepEqual(JSON.parse(py), texts.map(audioFile));
});

test("콘텐츠의 모든 문장과 단어에 음성 파일이 있고, 목록의 파일이 실제로 있다", () => {
  const py = execFileSync("python3", ["-I", "-c", `import sys,json,os; os.chdir(${JSON.stringify(ROOT)}); sys.path.insert(0, "scripts"); import audio_texts as A; print(json.dumps(sorted(A.file_of(t) for t in A.collect().values())))`]).toString();
  const want = JSON.parse(py);
  assert.deepEqual(index.files, want, "audio/index.json이 콘텐츠와 맞음 (scripts/build-audio.py를 다시 돌려야 함)");
  for (const f of index.files) { const p = ROOT + "audio/" + f + ".mp3"; assert.ok(existsSync(p) && statSync(p).size > 800, "파일 " + f); }
  assert.ok(index.files.length > 2000);
});

function fakeAudio() {
  const log = [];
  globalThis.Audio = class {
    constructor() { this.paused = true; }
    setAttribute() {}
    play() { log.push({ src: this.src, rate: this.playbackRate }); this.paused = false; if (fakeAudio.block) return Promise.reject(Object.assign(new Error("x"), { name: "NotAllowedError" })); if (fakeAudio.broken) { setTimeout(() => this.onerror && this.onerror(), 2); return new Promise(() => {}); } this.currentTime = 1; setTimeout(() => this.onended && this.onended(), 2); return Promise.resolve(); }
    pause() { this.paused = true; }
  };
  return log;
}

test("파일이 있는 문장은 <audio>로, 없는 문장은 폰 음성 합성으로 읽는다", async () => {
  const log = fakeAudio();
  const fbSaid = [];
  const fb = { available: () => true, speak: async t => { fbSaid.push(t); return true; }, stop() {} };
  const sp = new FileSpeaker(fb, { fetchJson: async () => index });
  await sp.ready;
  const known = "Hello, I'm Minsu.";
  assert.ok(sp.has(known));
  assert.equal(await sp.speak(known, { rate: 0.7 }), true);
  assert.equal(log.at(-1).src, "audio/" + audioFile(known) + ".mp3");
  assert.equal(log.at(-1).rate, 0.7, "천천히 듣기는 재생 속도로");
  await sp.speak("This sentence is not in any lesson at all.");
  assert.deepEqual(fbSaid, ["This sentence is not in any lesson at all."]);
  delete globalThis.Audio;
});

test("재생이 막히면 안내를 한 번 부르고 폰 음성으로라도 읽는다", async () => {
  fakeAudio(); fakeAudio.block = true;
  let trouble = 0; const said = [];
  const fb = { available: () => true, speak: async t => { said.push(t); return true; }, stop() {} };
  const sp = new FileSpeaker(fb, { fetchJson: async () => index });
  sp.onTrouble = () => { trouble++; };
  await sp.ready;
  assert.equal(await sp.speak("hello"), true);
  assert.equal(trouble, 1);
  assert.deepEqual(said, ["hello"]);
  fakeAudio.block = false; delete globalThis.Audio;
});

test("파일을 못 읽으면 그 문장은 폰 음성으로, 세 번 연달아 실패하면 파일을 쓰지 않는다", async () => {
  const log = fakeAudio(); fakeAudio.broken = true;
  const said = [];
  const sp = new FileSpeaker({ available: () => true, speak: async t => { said.push(t); return true; }, stop() {} }, { fetchJson: async () => index });
  await sp.ready;
  for (let i = 0; i < 3; i++) assert.equal(await sp.speak("hello"), true);
  assert.deepEqual(said, ["hello", "hello", "hello"]);
  assert.equal(log.length, 3);
  assert.equal(sp.has("hello"), false, "세 번 실패 뒤엔 파일을 건너뜀");
  await sp.speak("hello");
  assert.equal(log.length, 3);
  fakeAudio.broken = false; delete globalThis.Audio;
});

test("음성 파일 목록을 못 받으면 폰 음성 합성만 쓴다", async () => {
  fakeAudio();
  const said = [];
  const sp = new FileSpeaker({ available: () => true, speak: async t => { said.push(t); return true; }, stop() {} }, { fetchJson: async () => { throw new Error("404"); } });
  await sp.speak("hello");
  assert.deepEqual(said, ["hello"]);
  delete globalThis.Audio;
});

test("소리 테스트 문장은 음성 파일이 있는 문장", async () => {
  const fs = await import("node:fs");
  const src = fs.readFileSync(new URL("../js/ui/views/me.js", import.meta.url), "utf8");
  const said = [...src.matchAll(/app\.say\("([^"]+)"\)/g)].map(m => m[1]);
  const { audioFile } = await import("../js/platform/audio-key.js");
  const idx = JSON.parse(fs.readFileSync(new URL("../audio/index.json", import.meta.url), "utf8"));
  assert.ok(said.length >= 2);
  for (const t of said) assert.ok(idx.files.includes(audioFile(t)), "소리 테스트 문장: " + t);
});

test("과 대화, 롤플레이, 처음 듣는 문장은 원어민 속도 파일도 있다", () => {
  const py = execFileSync("python3", ["-I", "-c", `import sys,json,os; os.chdir(${JSON.stringify(ROOT)}); sys.path.insert(0, "scripts"); import audio_texts as A; print(json.dumps(sorted(A.file_of(t) for t in A.collect_fast().values())))`]).toString();
  assert.deepEqual(index.fast, JSON.parse(py), "audio/index.json의 fast 목록이 콘텐츠와 맞음");
  for (const f of index.fast) { const p = ROOT + "audio/fast/" + f + ".mp3"; assert.ok(existsSync(p) && statSync(p).size > 800, "빠른 파일 " + f); }
  assert.ok(index.fast.length > 600);
});

test("원어민 속도: 빠른 파일이 있으면 그 파일을, 없으면 보통 파일을 1.2배로", async () => {
  const log = fakeAudio(); fakeAudio.block = fakeAudio.broken = false;
  const fbArgs = [];
  const fb = { available: () => true, speak: async (t, o) => { fbArgs.push(o); return true; }, stop() {} };
  const sp = new FileSpeaker(fb, { fetchJson: async () => index });
  await sp.ready;
  const dialog = "Can I get an iced latte, please?";
  assert.ok(sp.fast.has(audioFile(dialog)));
  await sp.speak(dialog, { native: true });
  assert.equal(log.at(-1).src, "audio/fast/" + audioFile(dialog) + ".mp3");
  assert.equal(log.at(-1).rate, 1);
  const word = "latte";
  assert.ok(sp.has(word) && !sp.fast.has(audioFile(word)));
  await sp.speak(word, { native: true });
  assert.equal(log.at(-1).src, "audio/" + audioFile(word) + ".mp3");
  assert.equal(log.at(-1).rate, 1.2);
  await sp.speak(dialog);
  assert.equal(log.at(-1).src, "audio/" + audioFile(dialog) + ".mp3", "보통 속도는 보통 파일");
  await sp.speak("Not in any lesson at all, really.", { native: true });
  assert.deepEqual(fbArgs.at(-1), { rate: 1, native: true }, "파일 없는 문장은 폰 음성에 원어민 속도로");
});
