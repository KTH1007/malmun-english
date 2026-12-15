// AI 자유 대화: 설정(무료 Gemini 키 넣기)과 대화 화면.
// 키는 이 기기에만 저장한다. 앱 코드나 기록 코드에는 들어가지 않는다.
import { h, icon, clear, toast, confirmBox } from "../dom.js";
import { GeminiClient, pickDefault } from "../../platform/gemini.js";
import { aiChat, tutorErrorText } from "../chat.js";

export const KEY_PAGE = "https://aistudio.google.com/apikey";

export const TOPICS = [
  { id: "free", label: "아무 얘기나", setting: "a relaxed chat about anything the learner wants to talk about", opener: "Hi! How's your day going?" },
  { id: "travel", label: "여행", setting: "talking about travel: places the learner has been or wants to visit, plans, and travel stories", opener: "Hey! Do you like traveling?" },
  { id: "day", label: "하루 일과", setting: "talking about the learner's daily routine and what they did today", opener: "Hi! What did you do today?" },
  { id: "work", label: "일과 공부", setting: "talking about the learner's job, studies, and plans", opener: "Hi! What do you do these days?" },
  { id: "hobby", label: "취미", setting: "talking about hobbies, weekends, movies, music, and sports", opener: "Hi! What do you usually do on weekends?" },
  { id: "food", label: "음식", setting: "talking about food, favorite restaurants, and cooking", opener: "Hi! What's your favorite food?" }
];

// 나 탭 설정 카드
export function aiSettingsBlock(app) {
  const sec = h("section", { class: "card ai-set" });
  const paint = () => {
    clear(sec).append(h("h2", null, "AI 자유 대화"));
    if (app.env.hasClaude) { sec.append(h("p", { class: "small muted" }, "Claude 페이지에서 열면 Claude가 대화 상대를 해요. 키는 필요 없어요.")); return; }
    const g = app.gemini.load();
    sec.append(h("p", { class: "small" }, "무료 Gemini 키를 넣으면 AI와 영어로 자유롭게 대화하고, 어색한 문장을 짧게 고쳐 받아요."),
      h("p", { class: "small muted" }, "키는 이 폰에만 저장되고 기록 코드에도 들어가지 않아요. 무료 키로 보낸 대화는 Google이 서비스 개선에 쓸 수 있으니 개인 정보는 말하지 마세요."));
    const voiceRow = () => {
      const box = h("input", { type: "checkbox", class: "ai-voice", checked: g.voice !== false ? "" : null });
      box.addEventListener("change", () => { app.gemini.save({ voice: box.checked }); app.refreshTutor(); toast(box.checked ? "AI 목소리를 Gemini 음성으로 들려줘요" : "AI 목소리를 폰 음성으로 읽어요", "good"); });
      return h("label", { class: "set-row" }, h("div", { class: "grow" }, h("b", null, "AI 목소리를 Gemini 음성으로"),
        h("p", { class: "small muted" }, "무음 모드에서도 미디어 소리로 들려요. 무료 음성 한도가 작아서 다 쓰면 그날은 폰 음성으로 읽어요. 다시 듣기는 한도를 쓰지 않아요.")), box);
    };
    if (g.key && g.model) {
      const sel = h("select", { class: "input ai-model", "aria-label": "모델" }, g.models.map(m => h("option", { value: m.id, selected: m.id === g.model ? "" : null }, m.label === m.id ? m.id : `${m.label} (${m.id})`)));
      sel.addEventListener("change", () => { app.gemini.save({ model: sel.value }); app.refreshTutor(); toast("모델을 바꿨어요", "good"); });
      sec.append(h("div", { class: "set-row col" }, h("b", null, "연결됨"), h("span", { class: "small muted" }, `키 끝자리 ${g.key.slice(-4)}`)),
        h("label", { class: "set-row col" }, h("b", null, "대화 모델"), sel, h("span", { class: "small muted" }, "한도에 걸리면 다른 Gemini Flash 모델로 자동으로 넘어가요. Gemma는 직접 골랐을 때만 써요.")),
        voiceRow(),
        h("div", { class: "row gap wrap" },
          h("a", { class: "btn primary sm", href: "#chat" }, icon("chat", "ic sm"), "AI와 대화하기"),
          h("button", { class: "btn ghost sm ai-clear", onclick: async () => {
            if (!(await confirmBox({ title: "키를 지울까요?", body: "이 폰에서 Gemini 키를 지워요. 다시 쓰려면 키를 새로 넣어야 해요.", ok: "지우기" }))) return;
            app.gemini.clear(); app.refreshTutor(); paint();
          } }, "키 지우기")));
      return;
    }
    const input = h("input", { class: "input ai-key", type: "password", placeholder: "AIza로 시작하는 키", autocomplete: "off", spellcheck: "false" });
    const status = h("p", { class: "small ai-status", "aria-live": "polite" });
    const btn = h("button", { class: "btn primary sm ai-save", type: "submit" }, "키 확인하고 저장");
    const form = h("form", { class: "stack" }, input, btn, status);
    form.addEventListener("submit", async e => {
      e.preventDefault();
      const key = input.value.trim();
      if (!key) { status.textContent = "키를 붙여 넣어 주세요."; return; }
      btn.disabled = true; status.textContent = "키를 확인하는 중이에요...";
      try {
        const models = await new GeminiClient({ key, model: "" }).listModels();
        if (!models.length) throw { code: "no_model" };
        app.gemini.save({ key, models, model: pickDefault(models), voiceModels: null });
        app.refreshTutor(); toast("Gemini를 연결했어요", "good"); paint();
      } catch (err) {
        status.textContent = err && err.code === "no_model" ? "이 키로 쓸 수 있는 대화 모델이 없어요." : tutorErrorText(err);
        btn.disabled = false;
      }
    });
    sec.append(h("details", { class: "ai-how" }, h("summary", null, "무료 키 받는 법"),
      h("ol", { class: "small" },
        h("li", null, "컴퓨터나 폰 브라우저에서 ", h("a", { href: KEY_PAGE, target: "_blank", rel: "noopener" }, "Google AI Studio 키 페이지"), "를 열고 구글 계정으로 로그인해요."),
        h("li", null, "Create API key를 누르고 프로젝트는 새로 만들어 이 앱 전용으로 써요. 무료 한도는 프로젝트마다 따로라, 다른 데 쓰는 키와 나누지 않아도 돼요."),
        h("li", null, "결제 정보를 연결하지 않은 프로젝트의 키를 쓰면 무료 한도 안에서만 돌아가고 돈이 나가지 않아요."),
        h("li", null, "키를 복사해서 아래에 붙여 넣어요."))), form);
  };
  paint();
  return sec;
}

// 연습 탭의 AI 자유 대화 화면
export function chatView(app) {
  const wrap = h("div", { class: "page ai-chat" }, h("h1", { class: "page-title" }, "AI와 전화 대화"));
  if (!app.tutor.available() && !app.env.hasClaude) {
    wrap.append(h("div", { class: "card center" }, icon("chat", "ic xl"),
      h("h2", null, "AI 키를 먼저 넣어 주세요"),
      h("p", { class: "muted" }, "무료 Gemini 키를 넣으면 AI와 자유롭게 말로 대화할 수 있어요. 키 없이도 상황 롤플레이는 대본으로 할 수 있어요."),
      h("a", { class: "btn primary wide", href: "#me" }, "설정에서 키 넣기"),
      h("a", { class: "btn ghost wide", href: "#roleplay" }, "상황 롤플레이 하기")));
    return wrap;
  }
  const body = h("div");
  const pick = topic => {
    clear(body).append(
      h("div", { class: "row between" }, h("span", { class: "pill on" }, topic.label), h("button", { class: "btn ghost sm", onclick: chooser }, "주제 바꾸기")),
      aiChat(app, { partner: "a kind English-speaking friend", setting: topic.setting, goal: "have a natural conversation", opener: topic.opener, maxTurns: 10 }));
  };
  const chooser = () => clear(body).append(
    h("p", { class: "muted" }, "주제를 고르고 전화를 걸면 말랑이가 먼저 말을 걸어요. 그다음은 전화하듯 말로 주고받아요."),
    h("div", { class: "chips topic-chips" }, TOPICS.map(t => h("button", { class: "chip topic", onclick: () => pick(t) }, t.label))));
  chooser();
  wrap.append(body);
  return wrap;
}
