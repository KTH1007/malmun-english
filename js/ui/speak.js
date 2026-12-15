// 따라 말하기 + 발음 체크 위젯.
// 원어민 듣기 -> 말하기(또는 타이핑) -> 단어별로 맞은 것과 놓친 것 표시 -> 놓친 건 복습 큐로.
import { h, icon, clear, toast } from "./dom.js";
import { playClip } from "../platform/web-audio.js";
import { compare, verdict, PASS } from "../core/match.js";
import { addMiss } from "../core/srs.js";

export function speakButtons(ctx, text) {
  return h("span", { class: "row gap-s" },
    h("button", { class: "icon-btn", "aria-label": "듣기", title: "듣기", onclick: () => ctx.say(text) }, icon("speaker")),
    h("button", { class: "icon-btn", "aria-label": "천천히 듣기", title: "천천히", onclick: () => ctx.say(text, 0.7) }, icon("turtle")));
}

// showText: 영어 문장을 처음부터 보여 줄지. 숨기면 "영어 보기" 버튼으로 연다 (말한 뒤에는 자동으로 보인다).
// 한국어 뜻은 기본으로 숨기고 "뜻 보기" 버튼을 눌러야 보인다. 듣고 말하기를 먼저 하게 하려고.
// miss: 틀리면 복습 큐에 넣을지 (복습 시험 안에서는 복습 규칙이 따로 처리하므로 false)
export function speakCheck(ctx, { en, ko, src = "", showText = true, showKo = false, onResult, compact = false, record = true, hideLine = false, miss = true }) {
  const out = h("div", { class: "sc-result", "aria-live": "polite" });
  const live = h("div", { class: "sc-live muted" });
  const words = en.split(/\s+/).map(w => h("span", { class: "w" }, w, " "));
  const line = h("div", { class: `sc-line ${showText ? "" : "hidden-text"}` }, words);
  const typing = h("input", { class: "input", type: "text", placeholder: /\s/.test(en.trim()) ? "들은 문장을 영어로 써 보세요" : "들은 단어를 영어로 써 보세요", autocomplete: "off", autocapitalize: "off", spellcheck: "false", enterkeyhint: "done" });
  const typeRow = h("form", { class: "row gap-s sc-type", hidden: true, onsubmit: e => { e.preventDefault(); judge(typing.value, "type"); } }, typing, h("button", { class: "btn primary", type: "submit" }, "확인"));
  let listening = false;
  const micBtn = h("button", { class: "btn mic", onclick: () => toggleMic() }, icon("mic"), h("span", null, "말하기"));
  const recBtn = h("button", { class: "icon-btn", title: "내 목소리 녹음", "aria-label": "내 목소리 녹음", onclick: () => toggleRec() }, icon("wave"));
  const canMic = ctx.listener.available();
  const canRec = record && ctx.recorder.available();

  let safety = null;
  function resetMic() {
    listening = false; clearTimeout(safety);
    micBtn.disabled = false;
    micBtn.classList.remove("on"); micBtn.lastChild.textContent = "말하기";
    live.textContent = "";
  }
  function openTyping() { typeRow.hidden = false; typing.focus(); }
  function toTyping(msg) {
    if (!ctx.listener.available()) micBtn.hidden = true;
    noResult(msg);
    typeRow.hidden = false;
  }
  // 알아듣지 못했을 때도 화면에 결과 칸을 남긴다. 토스트만 띄우면 반영됐는지 알 수 없어서.
  function noResult(msg) {
    words.forEach(el => el.classList.remove("ok", "miss"));
    clear(out).append(
      h("div", { class: "sc-score bad" }, h("span", null, "못 알아들었어요")),
      h("div", { class: "small" }, msg),
      h("div", { class: "row gap-s wrap" },
        !micBtn.hidden && ctx.listener.available() ? h("button", { class: "btn sm", onclick: () => toggleMic() }, icon("mic", "ic sm"), "다시 말하기") : null,
        h("button", { class: "btn ghost sm", onclick: () => openTyping() }, "타이핑으로"),
        h("button", { class: "btn ghost sm", onclick: () => ctx.say(en) }, icon("speaker", "ic sm"), "원어민 듣기"),
        canRec ? h("button", { class: "btn ghost sm", onclick: () => toggleRec() }, icon("wave", "ic sm"), "녹음해서 들어 보기") : null)
    );
  }
  function toggleMic() {
    if (listening) {
      // 탭하면 바로 확인 중으로 바꾸고, 브라우저가 대답이 없으면 2.5초 뒤 화면을 스스로 푼다.
      micBtn.disabled = true; micBtn.lastChild.textContent = "확인하는 중";
      ctx.listener.stop();
      clearTimeout(safety);
      safety = setTimeout(() => {
        if (!listening) return;
        const heard = live.textContent.replace(/^듣고 있어요.*$/, "").trim();
        resetMic();
        if (heard) judge(heard, "voice"); else toTyping("음성 인식이 대답하지 않았어요. 다시 말하거나 타이핑으로 해 보세요.");
      }, 2500);
      return;
    }
    if (ctx.recorder.recording && ctx.recorder.recording()) { ctx.recorder.stop(); recBtn.classList.remove("on"); }
    listening = true; micBtn.classList.add("on"); micBtn.lastChild.textContent = "듣는 중, 다 말했으면 탭";
    live.textContent = "듣고 있어요. 들리는 말이 여기에 바로 적혀요";
    clear(out);
    ctx.speaker.stop();
    ctx.listener.start({
      lang: "en-US",
      onPartial: t => { if (t) live.textContent = t; },
      onEnd: ({ text, error }) => {
        if (!listening) return;
        // 다른 화면으로 넘어가며 끊긴 경우만 조용히 끝낸다
        if (error === "aborted" && !out.isConnected) { resetMic(); return; }
        resetMic();
        if (text) { judge(text, "voice"); return; }
        if (["not-allowed", "service-not-allowed", "not_granted"].includes(error)) {
          toTyping("마이크나 음성 인식 권한이 꺼져 있어요. 아이폰 설정 -> Safari -> 마이크를 허용하거나 타이핑으로 연습해요.");
        } else if (error === "no-start") {
          const stalls = (ctx.listener.fallback || ctx.listener).stalls || 0;
          toTyping(ctx.listener.available()
            ? (stalls >= 2
              ? "음성 인식이 연달아 시작되지 않았어요. 한 번 더 눌러 보고, 계속 그러면 나 -> 마이크 점검에서 결과를 복사해 알려 주세요. 지금은 타이핑으로 해도 돼요."
              : "음성 인식이 시작되지 않았어요. 한 번 더 눌러 보거나 타이핑으로 해 보세요.")
            : "이 폰의 이 화면에서는 음성 인식이 멈춰서 타이핑으로 바꿨어요. 홈 화면 앱이라면 사파리에서 열면 될 수도 있어요.");
        } else if (["start-failed", "unavailable", "audio-capture", "network", "error"].includes(error)) {
          toTyping("음성 인식을 쓸 수 없어서 타이핑으로 바꿨어요.");
        } else {
          noResult("소리가 글자로 안 바뀌었어요. 말을 시작하고 1초쯤 뒤에 끝까지 말한 다음 탭해 보세요. 폰을 입 가까이 대면 더 잘 들려요.");
        }
      }
    });
  }
  async function toggleRec() {
    if (ctx.recorder.recording()) {
      const blob = await ctx.recorder.stop();
      recBtn.classList.remove("on");
      if (blob && blob.size > 1000) {
        try { await ctx.recStore.save(en, ko, blob); } catch { toast("녹음을 이 기기에 저장하지 못했어요. 지금 듣기만 할 수 있어요", "warn"); }
        playMine(blob);
        toast("내 녹음을 들려 드려요. 원어민 소리와 비교해 보세요", "ok");
      } else toast("녹음된 소리가 없어요. 조금 더 길게 말해 보세요", "warn");
      return;
    }
    if (listening) { toast("말하기가 끝난 뒤에 녹음해 주세요", "warn"); return; }
    try { await ctx.recorder.start(); recBtn.classList.add("on"); toast("녹음 중이에요. 다 말했으면 녹음 버튼을 다시 눌러요"); }
    catch { toast("마이크 권한이 없어 녹음할 수 없어요", "warn"); recBtn.hidden = true; }
  }

  let mine = null, mineUrl = null;
  function playMine(blob) {
    try {
      if (mine) mine.stop();
      if (mineUrl) URL.revokeObjectURL(mineUrl);
      mineUrl = URL.createObjectURL(blob);
      mine = playClip(mineUrl);
      const btn = h("button", { class: "btn ghost sm mine", onclick: () => mine.replay() }, icon("wave", "ic sm"), "내 녹음 다시 듣기");
      const old = out.querySelector(".mine"); if (old) old.replaceWith(btn); else out.append(btn);
    } catch {}
  }
  function judge(said, how) {
    const r = compare(en, said || "");
    const okSet = r.words;
    // 화면의 단어 표시: 원문 단어 순서대로 맞은 것과 놓친 것
    words.forEach((el, i) => { el.classList.remove("ok", "miss"); const w = okSet[i]; if (w) el.classList.add(w.ok ? "ok" : "miss"); });
    line.classList.remove("hidden-text"); enBtn && enBtn.remove();
    const pass = r.score >= PASS;
    ctx.sfx && ctx.sfx.play(pass ? "right" : "wrong");
    clear(out).append(
      h("div", { class: `sc-score ${pass ? "good" : "bad"}` },
        h("b", null, Math.round(r.score * 100) + "점"), h("span", null, verdict(r.score).label)),
      said ? h("div", { class: "muted small" }, (how === "voice" ? "들린 말: " : "쓴 말: ") + said) : null,
      r.missed.length ? h("div", { class: "chips" }, h("span", { class: "small muted" }, "놓친 단어"),
        r.missed.map(w => h("button", { class: "chip miss", onclick: () => ctx.say(w, 0.8) }, icon("speaker", "ic sm"), w))) : null
    );
    if (!pass && miss) {
      ctx.store.update(s => addMiss(s, { type: en.split(/\s+/).length > 2 ? "sentence" : "word", en, ko, src }, ctx.today()));
      const words = (ctx.track && ctx.track.allWords) || [];
      r.missed.slice(0, 3).forEach(w => {
        const hit = w.length > 2 && words.find(x => String(x[0]).toLowerCase() === w.toLowerCase());
        if (hit) ctx.store.update(s => addMiss(s, { type: "word", en: hit[0], ko: hit[1], src }, ctx.today()));
      });
    }
    onResult && onResult({ score: r.score, pass, said, how });
  }

  if (!canMic) typeRow.hidden = false;
  // 글자와 뜻은 누를 때만 보인다
  const koBox = ko ? h("div", { class: "sc-ko muted", hidden: !showKo }, ko) : null;
  const koBtn = ko && !showKo ? h("button", { class: "btn ghost sm sc-show-ko", "aria-expanded": "false", onclick: e => {
    koBox.hidden = !koBox.hidden; e.currentTarget.setAttribute("aria-expanded", String(!koBox.hidden));
    e.currentTarget.lastChild.textContent = koBox.hidden ? "뜻 보기" : "뜻 숨기기";
  } }, icon("eye", "ic sm"), h("span", null, "뜻 보기")) : null;
  const enBtn = !showText && !hideLine ? h("button", { class: "btn ghost sm sc-show-en", onclick: e => { line.classList.remove("hidden-text"); e.currentTarget.remove(); } }, icon("eye", "ic sm"), "영어 보기") : null;
  const reveals = enBtn || koBtn ? h("div", { class: "row gap-s wrap sc-reveals" }, enBtn, koBtn) : null;
  return h("div", { class: `speak-check ${compact ? "compact" : ""} ${hideLine ? "no-line" : ""}` },
    h("div", { class: "sc-head" }, h("div", { class: "grow" }, line, koBox), speakButtons(ctx, en)),
    reveals,
    h("div", { class: "row gap-s wrap sc-actions" },
      canMic ? micBtn : h("span", { class: "small muted" }, "이 화면에서는 마이크를 쓸 수 없어 타이핑으로 연습해요"),
      canMic ? h("button", { class: "btn ghost sm", onclick: () => { typeRow.hidden = !typeRow.hidden; if (!typeRow.hidden) typing.focus(); } }, "타이핑") : null,
      canRec ? recBtn : null),
    live, typeRow, out);
}
