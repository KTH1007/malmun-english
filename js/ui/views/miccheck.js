// 마이크 점검: 폰에서 녹음과 음성 인식이 실제로 되는지 한 화면에서 확인한다.
// 결과 화면을 캡처하거나 "결과 복사"로 붙여 넣으면 어디서 막히는지 알 수 있다.
// 녹음한 소리는 이 화면에서만 쓰고 저장하지 않는다.
// 음성 인식은 여러 번 연달아 해 볼 수 있고, 시도마다 번호를 붙여 기록을 쌓는다 (두 번째부터 안 되는 문제를 보려고).
import { h, icon, clear, toast } from "../dom.js";
import { playClip, sharedPlayer } from "../../platform/web-audio.js";
import { captureStart, captureEnd, sessionType } from "../../platform/audio-session.js";

const yesNo = v => (v ? "있음" : "없음");

function deviceLine() {
  const ua = navigator.userAgent || "";
  const ios = /OS (\d+)[._](\d+)/.exec(ua);
  if (/iPhone|iPad|iPod/.test(ua) && ios) return `아이폰 iOS ${ios[1]}.${ios[2]}`;
  const and = /Android (\d+(\.\d+)?)/.exec(ua);
  if (and) return `안드로이드 ${and[1]}`;
  return "컴퓨터 또는 기타";
}
function browserLine() {
  const ua = navigator.userAgent || "";
  if (/CriOS/.test(ua)) return "크롬 (아이폰)";
  if (/FxiOS/.test(ua)) return "파이어폭스 (아이폰)";
  if (/Safari/.test(ua) && /iPhone|iPad|iPod/.test(ua)) return "사파리";
  if (/SamsungBrowser/.test(ua)) return "삼성 인터넷";
  if (/Chrome/.test(ua)) return "크롬";
  if (/Safari/.test(ua)) return "사파리";
  return "기타";
}

export function micCheckView(app) {
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  const canRecord = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  const standalone = (() => { try { return matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; } catch { return false; } })();
  const report = { 기기: deviceLine(), 브라우저: browserLine(), 화면: standalone ? "홈 화면 앱" : "브라우저에서 열기" };

  const facts = h("dl", { class: "mic-facts" });
  const fact = (k, v, tone = "") => {
    report[k] = v;
    const old = [...facts.querySelectorAll("dt")].find(d => d.textContent === k);
    const dd = h("dd", { class: tone }, v);
    if (old) old.nextSibling.replaceWith(dd); else facts.append(h("dt", null, k), dd);
  };
  fact("기기", report.기기); fact("브라우저", report.브라우저); fact("화면", report.화면);
  fact("음성 인식 기능", yesNo(Rec), Rec ? "good" : "bad");
  fact("녹음 기능", yesNo(canRecord), canRecord ? "good" : "bad");
  const fmt = window.MediaRecorder && MediaRecorder.isTypeSupported ? ["audio/mp4", "audio/webm"].filter(t => MediaRecorder.isTypeSupported(t)).join(", ") || "기본 형식" : "알 수 없음";
  if (canRecord) fact("녹음 형식", fmt);
  fact("마이크 권한", "확인 중");
  try {
    navigator.permissions.query({ name: "microphone" })
      .then(p => fact("마이크 권한", { granted: "허용됨", denied: "거부됨", prompt: "아직 안 물어봄" }[p.state] || p.state, p.state === "denied" ? "bad" : p.state === "granted" ? "good" : ""))
      .catch(() => fact("마이크 권한", "이 브라우저는 미리 알려 주지 않아요"));
  } catch { fact("마이크 권한", "이 브라우저는 미리 알려 주지 않아요"); }
  const L = app.listener && (app.listener.fallback || app.listener);
  if (L && L.blocked) fact("앱 안 음성 인식", "꺼짐 (연달아 멈춰서 앱이 껐어요)", "bad");
  else fact("앱 안 음성 인식", app.listener && app.listener.available() ? "켜짐" : "꺼짐", app.listener && app.listener.available() ? "good" : "bad");
  fact("소리 재생 방식", sharedPlayer().ok() ? "Web Audio (음성 인식과 안 부딪힘)" : "audio 태그");
  app.swVersion().then(v => fact("앱 버전", v || "브라우저에서 바로 연 상태"));

  // 1. 녹음 3초
  const recOut = h("div", { class: "mic-out small" });
  let player = null;
  const recBtn = h("button", { class: "btn ghost wide", onclick: async () => {
    if (!canRecord) { clear(recOut).append(h("p", { class: "bad" }, "이 화면에서는 녹음 기능이 없어요.")); report["녹음 점검"] = "녹음 기능 없음"; return; }
    recBtn.disabled = true; clear(recOut).append(h("p", null, "3초 동안 아무 말이나 해 주세요"));
    let stream;
    const t0 = Date.now();
    captureStart();
    let released = false;
    const release = () => { if (!released) { released = true; captureEnd(); } };
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e) {
      release();
      const name = (e && e.name) || "오류";
      clear(recOut).append(h("p", { class: "bad" }, `마이크를 열지 못했어요 (${name}). ${name === "NotAllowedError" ? "설정에서 마이크를 허용해 주세요." : ""}`));
      report["녹음 점검"] = "마이크 열기 실패 " + name; recBtn.disabled = false; return;
    }
    try {
      const type = ["audio/mp4", "audio/webm", ""].find(t => !t || (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)));
      const mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const chunks = [];
      mr.ondataavailable = e => e.data && e.data.size && chunks.push(e.data);
      const done = new Promise(res => { mr.onstop = () => res(new Blob(chunks, { type: mr.mimeType || type || "audio/webm" })); });
      mr.start();
      await new Promise(r => setTimeout(r, 3000));
      if (mr.state !== "inactive") mr.stop();
      const blob = await Promise.race([done, new Promise(r => setTimeout(() => r(null), 3000))]);
      stream.getTracks().forEach(t => t.stop());
      if (!blob) { clear(recOut).append(h("p", { class: "bad" }, "녹음이 끝나지 않았어요.")); report["녹음 점검"] = "녹음 끝 신호 없음"; return; }
      const kb = Math.round(blob.size / 102.4) / 10;
      const ok = blob.size > 1000;
      report["녹음 점검"] = `${ok ? "정상" : "소리 거의 없음"} ${kb}KB ${blob.type || ""} ${((Date.now() - t0) / 1000).toFixed(1)}초`;
      clear(recOut).append(h("p", { class: ok ? "good" : "bad" }, ok ? `녹음됐어요 (${kb}KB, ${blob.type || "형식 모름"})` : `녹음은 됐는데 소리가 거의 없어요 (${kb}KB)`));
      try {
        if (player) { player.stop(); URL.revokeObjectURL(player.url); }
        const url = URL.createObjectURL(blob);
        player = null;
        recOut.append(h("button", { class: "btn ghost sm", onclick: () => { if (player) player.replay(); else { player = playClip(url); player.url = url; } } }, icon("speaker", "ic sm"), "방금 녹음 듣기"));
      } catch {}
    } catch (e) {
      stream && stream.getTracks().forEach(t => t.stop());
      clear(recOut).append(h("p", { class: "bad" }, "녹음 중 오류: " + ((e && e.name) || "알 수 없음")));
      report["녹음 점검"] = "녹음 오류 " + ((e && e.name) || "");
    } finally { release(); recBtn.disabled = false; }
  } }, icon("wave", "ic sm"), "녹음 3초 해 보기");

  // 2. 음성 인식: 브라우저가 보내는 신호를 시간 순서대로 그대로 보여 준다
  const events = h("ol", { class: "mic-log small" });
  const heard = h("p", { class: "mic-heard" });
  const verdict = h("p", { class: "mic-verdict" });
  let cur = null, tries = 0, live = null;
  const attempts = [];
  const srBtn = h("button", { class: "btn primary wide sr-test", onclick: () => {
    if (cur) { cur.stopIt(); return; }
    heard.textContent = ""; verdict.textContent = ""; verdict.className = "mic-verdict";
    const n = ++tries;
    if (!Rec) { verdict.textContent = "이 화면에는 음성 인식 기능이 없어요. 타이핑으로 연습할 수 있어요."; verdict.classList.add("bad"); report["음성 인식 점검"] = "기능 없음"; return; }
    if (app.listener && app.listener.stop) app.listener.stop();
    const t0 = Date.now();
    const seen = [];
    let finalText = "", interim = "", errCode = "", ended = false;
    const log = (name, extra = "") => {
      seen.push(name);
      events.append(h("li", null, `${n}번째 ${((Date.now() - t0) / 1000).toFixed(1)}초 ${name}${extra ? " " + extra : ""}`));
      while (events.children.length > 80) events.firstChild.remove();
    };
    if (live) { log("앞 시도가 아직 살아 있어 끊음"); try { live.abort(); } catch {} live = null; }
    let rec;
    try { rec = new Rec(); } catch (e) { verdict.textContent = "음성 인식을 만들지 못했어요: " + ((e && e.name) || ""); verdict.classList.add("bad"); report["음성 인식 점검"] = "만들기 실패"; return; }
    rec.lang = "en-US"; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    live = rec;
    const timers = [];
    captureStart();
    const finish = why => {
      if (ended) return; ended = true; timers.forEach(clearTimeout); cur = null;
      captureEnd();
      srBtn.lastChild.textContent = "음성 인식 다시 해 보기"; srBtn.classList.remove("on");
      const text = (finalText || interim).trim();
      let msg, tone;
      if (text) { msg = "정상이에요. 앱의 말하기도 될 거예요."; tone = "good"; }
      else if (errCode) { msg = { "not-allowed": "권한이 꺼져 있어요. 설정 -> Safari -> 마이크와 설정 -> 개인정보 보호 -> 음성 인식을 확인해 주세요.", "service-not-allowed": "이 화면에서 음성 인식 사용이 막혀 있어요. 홈 화면 앱이라면 사파리에서 열어 보세요.", "no-speech": "소리를 못 들었어요. 폰을 입 가까이 대고 다시 해 보세요.", "audio-capture": "마이크를 못 열었어요. 다른 앱이 마이크를 쓰고 있는지 확인해 주세요.", "network": "음성 인식 서버에 연결하지 못했어요. 인터넷을 확인해 주세요.", "aborted": "중간에 끊겼어요." }[errCode] || `오류가 났어요 (${errCode}).`; tone = "bad"; }
      else if (!seen.includes("시작")) { msg = "음성 인식이 시작 신호를 보내지 않았어요. 아이폰 홈 화면 앱에서 자주 생기는 문제라, 사파리에서 열어 보거나 타이핑으로 연습해 주세요."; tone = "bad"; }
      else { msg = "시작은 됐는데 글자가 안 나왔어요. 1초 쉬고 또박또박 말해 보세요."; tone = "bad"; }
      if (why) log(why);
      verdict.textContent = msg; verdict.classList.add(tone);
      log("오디오 세션", sessionType());
      attempts.push(`${n}번째 ${text ? "정상" : "실패"} | 신호: ${seen.join(", ") || "없음"}${errCode ? " | 오류 " + errCode : ""} | 들린 말: ${text || "없음"}`);
      report["음성 인식 점검"] = attempts.slice(-6).join("\n  ");
      try { rec.onstart = rec.onaudiostart = rec.onsoundstart = rec.onspeechstart = rec.onresult = rec.onerror = null; rec.onend = () => { if (live === rec) live = null; }; } catch {}
    };
    rec.onstart = () => log("시작");
    rec.onaudiostart = () => log("마이크 열림");
    rec.onsoundstart = () => log("소리 감지");
    rec.onspeechstart = () => log("말소리 감지");
    rec.onresult = ev => {
      let fin = "", mid = "";
      for (const r of ev.results) { if (r.isFinal) fin += r[0].transcript + " "; else mid += r[0].transcript; }
      finalText = fin; interim = mid;
      heard.textContent = "들린 말: " + (fin + mid).trim();
      log(fin ? "확정 결과" : "중간 결과");
    };
    rec.onerror = ev => { errCode = ev.error || "error"; log("오류", errCode); };
    rec.onend = () => { if (live === rec) live = null; log("끝"); finish(); };
    cur = { stopIt: () => { log("끝내기 누름"); try { rec.stop(); } catch {} timers.push(setTimeout(() => { try { rec.abort(); } catch {} finish("2초 동안 끝 신호가 없어서 정리했어요"); }, 2000)); } };
    timers.push(setTimeout(() => { if (!seen.includes("시작") && !seen.includes("마이크 열림") && !ended) { try { rec.abort(); } catch {} finish("5초 동안 시작 신호가 없어서 정리했어요"); } }, 5000));
    timers.push(setTimeout(() => { if (!ended) cur && cur.stopIt(); }, 12000));
    srBtn.classList.add("on"); srBtn.lastChild.textContent = "듣는 중, 다 말했으면 탭";
    log("시작 요청", "오디오 세션 " + sessionType());
    try { rec.start(); } catch (e) { errCode = (e && e.name) || "start-failed"; finish("시작 실패"); }
  } }, icon("mic", "ic sm"), h("span", null, "음성 인식 해 보기"));

  // 앱이 음성 인식을 꺼 둔 경우 다시 켜기
  const reset = L && L.blocked !== undefined ? h("button", { class: "btn ghost sm", onclick: () => {
    L.blocked = false; L.stalls = 0; if (app.listener.off !== undefined) app.listener.off = false;
    fact("앱 안 음성 인식", app.listener.available() ? "켜짐" : "꺼짐", app.listener.available() ? "good" : "bad");
    toast("앱 안 음성 인식을 다시 켰어요", "ok");
  } }, "앱 안 음성 인식 다시 켜기") : null;

  // 3. 앱에서 실제로 말하기를 할 때 남은 기록
  const appLog = h("ol", { class: "mic-log small app-trace" });
  const traceLines = () => (L && L.trace ? L.trace.slice(-40) : []).map(e => `${e.n}번째 ${new Date(e.t).toTimeString().slice(0, 8)} ${e.ev}`);
  const showTrace = () => {
    clear(appLog);
    const lines = traceLines();
    if (!lines.length) appLog.append(h("li", null, "아직 기록이 없어요. 수업에서 말하기를 두세 번 해 본 뒤 다시 와 주세요."));
    else lines.forEach(t => appLog.append(h("li", null, t)));
  };
  showTrace();
  const traceBtn = h("button", { class: "btn ghost sm", onclick: showTrace }, "새로 고침");

  const copy = h("button", { class: "btn ghost sm", onclick: async () => {
    report["오디오 세션"] = sessionType();
    const lines = traceLines();
    const text = "말문 마이크 점검\n" + Object.entries(report).map(([k, v]) => `${k}: ${v}`).join("\n") + (lines.length ? "\n앱 말하기 기록:\n  " + lines.join("\n  ") : "");
    try { await navigator.clipboard.writeText(text); toast("결과를 복사했어요", "ok"); }
    catch { toast("복사가 안 돼서 화면을 캡처해 주세요", "warn"); }
  } }, "결과 복사");

  return h("div", { class: "page mic-check" },
    h("h1", { class: "page-title" }, "마이크 점검"),
    h("p", { class: "muted" }, "말하기가 안 될 때 어디서 막히는지 확인해요. 녹음한 소리는 저장하지 않아요."),
    h("section", { class: "card" }, h("h2", null, "이 기기"), facts, reset),
    h("section", { class: "card stack" }, h("h2", null, "1. 녹음"), h("p", { class: "small muted" }, "마이크가 소리를 받는지 봐요. 3초 뒤 방금 녹음을 들어 볼 수 있어요."), recBtn, recOut),
    h("section", { class: "card stack" }, h("h2", null, "2. 음성 인식"), h("p", { class: "small muted" }, "Hello, my name is 다음에 이름을 영어로 말하고 버튼을 다시 탭해요. 두세 번 연달아 해 보면 몇 번째부터 막히는지 보여요."), srBtn, heard, verdict, events),
    L && L.trace ? h("section", { class: "card stack" }, h("div", { class: "row between" }, h("h2", null, "3. 수업 중 말하기 기록"), traceBtn), h("p", { class: "small muted" }, "수업에서 말하기 버튼을 누를 때마다 남은 신호예요. 결과 복사에도 같이 들어가요."), appLog) : null,
    h("div", { class: "row center gap" }, copy));
}
