// 따라 말하기 + 발음 체크 위젯.
// 원어민 듣기 -> 말하기(또는 타이핑) -> 단어별로 맞은 것과 놓친 것 표시 -> 놓친 건 복습 큐로.
import { h, icon, clear, toast } from "./dom.js";
import { compare, verdict, PASS } from "../core/match.js";
import { addMiss } from "../core/srs.js";

export function speakButtons(ctx, text) {
  return h("span", { class: "row gap-s" },
    h("button", { class: "icon-btn", "aria-label": "듣기", title: "듣기", onclick: () => ctx.say(text) }, icon("speaker")),
    h("button", { class: "icon-btn", "aria-label": "천천히 듣기", title: "천천히", onclick: () => ctx.say(text, 0.7) }, icon("turtle")));
}

export function speakCheck(ctx, { en, ko, src = "", showText = true, onResult, compact = false, record = true }) {
  const out = h("div", { class: "sc-result", "aria-live": "polite" });
  const live = h("div", { class: "sc-live muted" });
  const words = en.split(/\s+/).map(w => h("span", { class: "w" }, w, " "));
  const line = h("div", { class: `sc-line ${showText ? "" : "hidden-text"}` }, words);
  const typing = h("input", { class: "input", type: "text", placeholder: "들은 문장을 영어로 써 보세요", autocomplete: "off", autocapitalize: "off", spellcheck: "false", enterkeyhint: "done" });
  const typeRow = h("form", { class: "row gap-s sc-type", hidden: true, onsubmit: e => { e.preventDefault(); judge(typing.value, "type"); } }, typing, h("button", { class: "btn primary", type: "submit" }, "확인"));
  let listening = false;
  const micBtn = h("button", { class: "btn mic", onclick: () => toggleMic() }, icon("mic"), h("span", null, "말하기"));
  const recBtn = h("button", { class: "icon-btn", title: "내 목소리 녹음", "aria-label": "내 목소리 녹음", onclick: () => toggleRec() }, icon("wave"));
  const canMic = ctx.listener.available();
  const canRec = record && ctx.recorder.available();

  let safety = null;
  function resetMic() {
    listening = false; clearTimeout(safety);
    micBtn.classList.remove("on"); micBtn.lastChild.textContent = "말하기";
  }
  function toTyping(msg) {
    toast(msg, "warn", 3200);
    if (!ctx.listener.available()) micBtn.hidden = true;
    typeRow.hidden = false; typing.focus();
  }
  function toggleMic() {
    if (listening) {
      // 끝내기를 눌렀는데 브라우저가 대답이 없으면 2.5초 뒤 화면만이라도 풀어 준다.
      ctx.listener.stop();
      clearTimeout(safety);
      safety = setTimeout(() => {
        if (!listening) return;
        const heard = live.textContent.trim();
        resetMic();
        if (heard) judge(heard, "voice"); else toTyping("음성 인식이 대답하지 않았어요. 타이핑으로 해 볼게요");
      }, 2500);
      return;
    }
    if (ctx.recorder.recording && ctx.recorder.recording()) { ctx.recorder.stop(); recBtn.classList.remove("on"); }
    listening = true; micBtn.classList.add("on"); micBtn.lastChild.textContent = "듣는 중, 다 말했으면 탭";
    live.textContent = "";
    ctx.speaker.stop();
    ctx.listener.start({
      lang: "en-US",
      onPartial: t => { live.textContent = t; },
      onEnd: ({ text, error }) => {
        if (!listening) return;
        resetMic();
        if (text) { judge(text, "voice"); return; }
        if (["not-allowed", "service-not-allowed", "not_granted"].includes(error)) {
          toTyping("마이크 권한이 꺼져 있어요. 설정에서 마이크를 허용하거나 타이핑으로 연습해요");
        } else if (error === "no-start") {
          toTyping(ctx.listener.available()
            ? "음성 인식이 시작되지 않았어요. 한 번 더 눌러 보거나 타이핑으로 해 보세요"
            : "이 폰에서는 음성 인식이 멈춰서 타이핑으로 바꿨어요. 홈 화면 앱이라면 사파리에서 열면 될 수도 있어요");
        } else if (["start-failed", "unavailable", "audio-capture", "network", "error"].includes(error)) {
          toTyping("음성 인식을 쓸 수 없어서 타이핑으로 바꿨어요");
        } else if (error === "aborted") {
          // 다른 화면으로 넘어가며 끊긴 경우라 아무 말도 하지 않는다
        } else {
          toast("소리가 안 들렸어요. 조금 더 크게, 폰 가까이에서 말해 볼까요?", "warn");
        }
      }
    });
  }
  async function toggleRec() {
    if (ctx.recorder.recording()) {
      const blob = await ctx.recorder.stop();
      recBtn.classList.remove("on");
      if (blob && blob.size > 1000) { await ctx.recStore.save(en, ko, blob); toast("녹음을 저장했어요. 연습 탭에서 전후를 비교할 수 있어요", "ok"); }
      return;
    }
    if (listening) { toast("말하기가 끝난 뒤에 녹음해 주세요", "warn"); return; }
    try { await ctx.recorder.start(); recBtn.classList.add("on"); toast("녹음 중이에요. 다시 누르면 저장해요"); }
    catch { toast("마이크 권한이 없어 녹음할 수 없어요", "warn"); recBtn.hidden = true; }
  }

  function judge(said, how) {
    const r = compare(en, said || "");
    const okSet = r.words;
    // 화면의 단어 표시: 원문 단어 순서대로 맞은 것과 놓친 것
    words.forEach((el, i) => { el.classList.remove("ok", "miss"); const w = okSet[i]; if (w) el.classList.add(w.ok ? "ok" : "miss"); });
    line.classList.remove("hidden-text");
    const pass = r.score >= PASS;
    clear(out).append(
      h("div", { class: `sc-score ${pass ? "good" : "bad"}` },
        h("b", null, Math.round(r.score * 100) + "점"), h("span", null, verdict(r.score).label)),
      said ? h("div", { class: "muted small" }, (how === "voice" ? "들린 말: " : "쓴 말: ") + said) : null,
      r.missed.length ? h("div", { class: "chips" }, h("span", { class: "small muted" }, "놓친 단어"),
        r.missed.map(w => h("button", { class: "chip miss", onclick: () => ctx.say(w, 0.8) }, icon("speaker", "ic sm"), w))) : null
    );
    if (!pass) {
      ctx.store.update(s => addMiss(s, { type: en.split(/\s+/).length > 2 ? "sentence" : "word", en, ko, src }, ctx.today()));
      r.missed.slice(0, 3).forEach(w => { if (w.length > 2) ctx.store.update(s => addMiss(s, { type: "word", en: w, ko: "", src }, ctx.today())); });
    }
    onResult && onResult({ score: r.score, pass, said, how });
  }

  if (!canMic) typeRow.hidden = false;
  return h("div", { class: `speak-check ${compact ? "compact" : ""}` },
    h("div", { class: "row between top" }, h("div", { class: "grow" }, line, ko ? h("div", { class: "sc-ko muted" }, ko) : null), speakButtons(ctx, en)),
    h("div", { class: "row gap-s wrap sc-actions" },
      canMic ? micBtn : h("span", { class: "small muted" }, "이 화면에서는 마이크를 쓸 수 없어 타이핑으로 연습해요"),
      canMic ? h("button", { class: "btn ghost sm", onclick: () => { typeRow.hidden = !typeRow.hidden; if (!typeRow.hidden) typing.focus(); } }, "타이핑") : null,
      canRec ? recBtn : null),
    live, typeRow, out);
}
