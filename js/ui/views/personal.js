// 나만의 답변 만들기 + 내 녹음 다시 듣기
import { h, icon, clear, mascot, toast, confirmBox } from "../dom.js";
import { playClip } from "../../platform/web-audio.js";
import { speakButtons, speakCheck } from "../speak.js";
import { PROFILE_FIELDS, profileAnswers } from "../../core/opic.js";
import { XP } from "../../core/game.js";

// 뒤로 가기는 위쪽 막대에 있다
const back = (href, title) => h("h1", { class: "page-title" }, title);

// 내 정보(이름, 사는 곳, 취미 등)로 자기소개, 집, 취미 답변을 만든다. 정보는 이 기기에만 저장한다.
export function profileView(app) {
  const root = h("div", { class: "personal" });
  const p = app.store.profile();
  const form = h("form", { class: "card form", onsubmit: e => { e.preventDefault(); save(); } },
    PROFILE_FIELDS.map(f => h("label", { class: "field" }, h("span", null, f.label),
      h("input", { name: f.key, value: p[f.key] || "", placeholder: f.ph, autocomplete: "off", autocapitalize: "off", spellcheck: "false" }))),
    h("button", { class: "btn primary wide", type: "submit" }, "내 답변 만들기"));
  const out = h("div", { class: "answers" });
  const save = () => {
    const np = {};
    PROFILE_FIELDS.forEach(f => { np[f.key] = form.elements[f.key].value.trim(); });
    app.store.saveProfile(np);
    paint(np);
    out.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const paint = prof => {
    const list = profileAnswers(prof);
    clear(out).append(h("h2", null, "내 답변 ", h("span", { class: "small muted" }, `${list.length}개`)),
      ...list.map(a => {
        const aiBox = h("div");
        return h("div", { class: "card answer" },
          h("div", { class: "row between" }, h("b", null, a.title), speakButtons(app, a.text)),
          h("p", { class: "small muted" }, a.q),
          h("p", { class: "answer-text" }, a.text),
          speakCheck(app, { en: a.text, src: "profile", compact: true, hideLine: true }),
          h("div", { class: "row gap wrap" },
            h("button", { class: "btn ghost sm", onclick: () => {
              // 같은 답변을 다시 저장하면 경험치 없음 (저장 버튼 반복으로 쌓지 않게)
              const first = !app.store.state.scripts["my-" + a.id];
              app.store.update(s => { s.scripts["my-" + a.id] = { text: a.text, t: Date.now() }; });
              if (first) app.award(XP.answer, "내 답변 저장");
              toast("내 답변에 저장했어요", "good");
            } }, icon("check", "ic sm"), "외울 답변으로 저장"),
            app.tutor.available() ? h("button", { class: "btn ghost sm", onclick: async e => {
              e.currentTarget.disabled = true;
              clear(aiBox).append(h("p", { class: "small muted" }, "자연스럽게 다듬는 중..."));
              try {
                const r = await app.tutor.polish(a.text);
                clear(aiBox).append(h("p", { class: "answer-text" }, r.en), h("p", { class: "small muted" }, r.ko), ...(r.tips || []).map(t => h("p", { class: "small" }, t)), speakButtons(app, r.en));
              } catch { clear(aiBox).append(h("p", { class: "small muted" }, "지금은 다듬지 못했어요.")); }
            } }, icon("sparkle", "ic sm"), "AI로 다듬기") : null),
          app.tutor.available() ? h("p", { class: "small muted" }, "AI로 다듬기를 누르면 이 답변 글이 AI에게 전달돼요.") : null,
          aiBox);
      }));
  };
  root.append(back("#practice", "나만의 답변 만들기"),
    h("div", { class: "card tip-card" }, mascot("happy", 56),
      h("p", null, "오픽은 결국 내 이야기를 말하는 시험이에요. 내 정보를 넣으면 자기소개, 집, 취미 답변을 내 이야기로 만들어 줘요.")),
    h("p", { class: "small muted note" }, "여기 적은 정보는 이 폰에만 저장되고, 진도 동기화에도 들어가지 않아요. 영어로 적어 주세요."),
    form, out);
  if (Object.values(p).some(Boolean)) paint(p);
  return root;
}

// 내 녹음: 문장마다 처음 녹음과 최근 녹음, 원어민 발음을 번갈아 들으며 비교한다.
export function recordingsView(app) {
  const root = h("div", { class: "personal" });
  root.append(back("#practice", "내 녹음 전후 비교"));
  if (!app.recorder.available()) {
    root.append(h("div", { class: "card center" }, mascot("sad", 72),
      h("p", null, app.env.artifact ? "Claude 안에서 연 페이지는 녹음을 할 수 없어요. 홈 화면에 설치한 말문 앱에서는 녹음이 돼요." : "이 브라우저는 녹음을 지원하지 않거나 마이크 허락이 꺼져 있어요."),
      h("p", { class: "small muted" }, "따라 말하기 발음 체크는 그대로 쓸 수 있어요.")));
    return root;
  }
  const list = h("div", { class: "rec-list" }, h("p", { class: "muted" }, "불러오는 중..."));
  root.append(h("p", { class: "small muted note" }, "따라 말하기에서 녹음한 문장이 모여요. 녹음은 이 폰에만 저장돼요."), list);
  let audio = null, audioUrl = null;
  const play = blob => { if (audio) audio.stop(); if (audioUrl) URL.revokeObjectURL(audioUrl); audioUrl = URL.createObjectURL(blob); audio = playClip(audioUrl); };
  const paint = async () => {
    let recs = [];
    try { recs = (await app.recStore.all()).sort((a, b) => ((b.latest || b.first).t) - ((a.latest || a.first).t)); }
    catch { clear(list).append(h("p", { class: "muted" }, "녹음을 불러오지 못했어요.")); return; }
    if (!recs.length) { clear(list).append(h("div", { class: "card center" }, mascot("happy", 64), h("p", null, "아직 녹음이 없어요. 수업의 따라 말하기에서 마이크를 눌러 보세요."))); return; }
    clear(list).append(...recs.map(r => h("div", { class: "card rec" },
      h("p", { class: "answer-text" }, r.en), r.ko ? h("p", { class: "small muted" }, r.ko) : null,
      h("div", { class: "row gap wrap" },
        h("button", { class: "btn ghost sm", onclick: () => app.say(r.en) }, icon("speaker", "ic sm"), "원어민"),
        h("button", { class: "btn ghost sm", onclick: () => play(r.first.blob) }, icon("play", "ic sm"), `처음 (${new Date(r.first.t).toLocaleDateString("ko-KR")})`),
        r.latest ? h("button", { class: "btn primary sm", onclick: () => play(r.latest.blob) }, icon("play", "ic sm"), `최근 (${new Date(r.latest.t).toLocaleDateString("ko-KR")})`) : h("span", { class: "small muted" }, "다시 녹음하면 비교할 수 있어요"),
        h("button", { class: "icon-btn", "aria-label": "녹음 지우기", onclick: async () => { if (await confirmBox({ title: "이 녹음을 지울까요?", body: "처음 녹음과 최근 녹음이 모두 지워져요.", ok: "지우기", danger: true })) { await app.recStore.remove(r.en); paint(); } } }, icon("x"))))));
  };
  paint();
  return { el: root, cleanup: () => { if (audio) audio.pause(); } };
}
