// 말문 E2E 테스트 틀: jsdom에 폰 크기 창을 만들고, 음성 합성과 음성 인식을 가짜로 끼운다.
import { JSDOM } from "jsdom";
import { readFile } from "node:fs/promises";
import "fake-indexeddb/auto";

export const ROOT = new URL("../../", import.meta.url).pathname;
export async function makeWorld({ storage = null, say = () => "", stall = () => false } = {}) {
  const html = (await readFile(ROOT + "index.html", "utf8")).replace(/<script[^>]*><\/script>/g, "").replace(/<link[^>]*>/g, "");
  const dom = new JSDOM(html, { url: "https://kth1007.github.io/malmun-english/index.html", pretendToBeVisual: true, runScripts: "outside-only" });
  const w = dom.window;
  Object.defineProperty(w, "innerWidth", { value: 390 }); Object.defineProperty(w, "innerHeight", { value: 844 });
  if (storage) for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
  w.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = function () {};
  const spoken = [];
  w.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  w.speechSynthesis = { getVoices: () => [{ lang: "en-US", name: "Test" }], cancel() {}, addEventListener() {}, speak(u) { spoken.push(u.text); setTimeout(() => u.onend && u.onend(), 1); } };
  const heard = [];
  w.SpeechRecognition = class {
    start() {
      // 아이폰처럼 시작만 하고 아무 이벤트도 보내지 않는 경우
      if (stall()) { this.stalled = true; return; }
      setTimeout(() => {
        const text = say(heard.length); heard.push(text);
        if (text == null) { this.onerror && this.onerror({ error: "no-speech" }); this.onend && this.onend(); return; }
        const r = [{ transcript: text }]; r.isFinal = true;
        this.onresult && this.onresult({ results: [r] });
        if (!this.continuous) this.onend && this.onend();
      }, 2);
    }
    stop() { if (this.stalled) return; setTimeout(() => this.onend && this.onend(), 1); }
    abort() { this.aborted = true; }
  };
  const errors = [];
  w.console.error = (...a) => errors.push(a.map(String).join(" "));
  w.fetch = async (url) => {
    const u = new URL(url, w.location.href);
    const path = u.pathname.replace(/^\/malmun-english\//, "");
    try { const body = await readFile(ROOT + path, "utf8"); return { ok: true, status: 200, json: async () => JSON.parse(body), text: async () => body }; }
    catch { return { ok: false, status: 404, json: async () => { throw new Error("404"); } }; }
  };
  // 전역으로 노출 (앱 모듈은 브라우저 전역을 쓴다)
  const G = globalThis;
  for (const k of ["window", "document", "navigator", "location", "localStorage", "matchMedia", "HTMLElement", "Node", "Event", "KeyboardEvent", "MouseEvent", "MutationObserver", "NodeFilter", "SpeechSynthesisUtterance", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "Blob", "URL", "FormData", "CustomEvent"]) {
    try { Object.defineProperty(G, k, { value: k === "window" ? w : w[k], configurable: true, writable: true }); } catch {}
  }
  G.fetch = w.fetch;
  w.indexedDB = G.indexedDB; w.IDBKeyRange = G.IDBKeyRange;
  w.requestAnimationFrame = w.requestAnimationFrame || (f => setTimeout(f, 16));
  return { dom, w, spoken, heard, errors };
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export function helpers(w) {
  const d = w.document;
  const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
  const text = el => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");
  const byText = (sel, t) => $$(sel).find(e => text(e).includes(t) && !e.disabled);
  async function click(sel, t) {
    const el = typeof sel === "string" ? (t ? byText(sel, t) : $(sel)) : sel;
    if (!el) throw new Error(`못 찾음: ${sel} ${t || ""}\n화면: ${text($("#view")).slice(0, 400)}`);
    el.dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true }));
    await sleep(15);
    noJunk();
    return el;
  }
  // 화면에 null, undefined, NaN, [object Object] 같은 깨진 글자가 보이면 바로 실패
  function noJunk() {
    const t = w.document.body.textContent;
    const m = t.match(/\[object \w+\]|\bundefined\b|\bNaN\b|\bnull\b/);
    if (m) throw new Error(`화면에 깨진 글자 "${m[0]}": ...${t.slice(Math.max(0, m.index - 80), m.index + 40)}...`);
  }
  async function go(hash) { w.location.hash = hash; await sleep(40); noJunk(); }
  async function waitFor(fn, ms = 3000, what = "") {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const v = fn(); if (v) return v; await sleep(10); }
    throw new Error("시간 초과: " + what + "\n화면: " + text($("#view")).slice(0, 500));
  }
  async function closeCelebrations() { for (let i = 0; i < 12 && $(".celebrate"); i++) { await click(".celebrate .btn"); await sleep(300); } }
  function type(el, v) { el.value = v; el.dispatchEvent(new w.Event("input", { bubbles: true })); }
  return { $, $$, text, byText, click, go, waitFor, closeCelebrations, type, d };
}
