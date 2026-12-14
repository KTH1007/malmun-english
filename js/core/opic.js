// 오픽 모의고사 구성과 오프라인 예상 등급, 오늘의 표현, 한국어 -> 영어 예문 찾기, 답변 템플릿
import { rng, shuffle } from "./quiz.js";
import { tokens } from "./match.js";
import { overallLevel, rank } from "./rubric.js";

// 실제 시험 흐름: 자기소개 1 + 선택 주제 2개 x 3 + 돌발 1개 x 3 + 롤플레이 1세트 x 3 + 고난도 2 = 15문항
// opts: target(목표 등급), topics(사전 설문에서 고른 주제, 2개 이상이면 그중에서), hard(자기 평가가 높으면 고난도 문항)
export const TARGETS = ["IM1", "IM2", "IM3", "IH", "AL"];
export function surveyTopics(mock) { return mock.sets.find(s => s.slot === "survey").items.map(t => t.topic); }
export function defaultHard(target) { return target === "IH" || target === "AL"; }
export function buildMock(mock, seed, opts = {}) {
  if (typeof opts === "string") opts = { target: opts };
  const target = opts.target || "IM3";
  const hard = opts.hard === undefined ? defaultHard(target) : !!opts.hard;
  const r = rng(seed);
  const slot = name => mock.sets.find(s => s.slot === name).items;
  const qs = [];
  qs.push(slot("intro")[0]);
  const chosen = (opts.topics || []).filter(t => slot("survey").some(x => x.topic === t));
  const pool = chosen.length >= 2 ? slot("survey").filter(x => chosen.includes(x.topic)) : slot("survey");
  for (const t of shuffle(pool, r).slice(0, 2)) qs.push(...t.qs.map(q => ({ ...q, topic: t.topic })));
  // 돌발은 고르지 않은 주제에서 나온다 (실제 시험처럼)
  const un = shuffle(slot("unexpected"), r)[0]; qs.push(...un.qs.map(q => ({ ...q, topic: un.topic })));
  const rp = shuffle(slot("roleplay"), r)[0]; qs.push(...rp.qs.map(q => ({ ...q, topic: rp.topic })));
  const adv = hard ? shuffle(slot("advanced-hard"), r).slice(0, 2) : slot("advanced").slice(0, 2);
  qs.push(...adv);
  return qs.slice(0, 15);
}

// 예상 등급: rubric.js의 채점표로 문항별 수준을 보고 전체를 정한 뒤, 고칠 점을 뽑는다.
export function estimateGrade(answers, target = null) {
  const { grade, per } = overallLevel(answers);
  const answered = per.filter(p => p.m.words > 0);
  const avgWords = per.reduce((s, p) => s + p.m.words, 0) / Math.max(1, per.length);
  const avgSent = per.reduce((s, p) => s + p.m.sentences, 0) / Math.max(1, per.length);
  const avgLink = per.reduce((s, p) => s + p.m.link, 0) / Math.max(1, per.length);
  const tips = [];
  const r = rank(grade);
  if (answered.length < per.length) tips.push(`대답하지 않은 문항이 ${per.length - answered.length}개 있어요. 짧게라도 말하는 게 훨씬 유리해요.`);
  if (r < rank("IM1")) tips.push("한 질문에 문장 세 개 이상을 and, because로 이어 말하는 것부터 해요.");
  else if (r < rank("IM3")) {
    if (avgWords < 85) tips.push(`답변 평균이 ${Math.round(avgWords)}단어예요. IM3는 문항마다 85단어 정도(1분 이상)가 꾸준히 나와야 해요.`);
    if (avgLink < 3) tips.push("because, so, also, for example 같은 이어 주는 말을 한 답에 서너 번 넣어 보세요.");
  }
  if (per.some(p => p.type === "experience" && !p.timeOk)) tips.push("경험 질문은 처음부터 끝까지 과거형(went, was, -ed)으로 말해야 해요.");
  if (per.some(p => p.type === "compare" && !p.timeOk)) tips.push("비교 질문은 예전(in the past, used to)과 지금(now, these days)을 둘 다 말해야 해요.");
  if (per.some(p => p.type === "roleplay-ask" && !p.taskOk)) tips.push("롤플레이 질문하기는 질문을 세 개 이상 해야 해요.");
  if (per.some(p => p.type === "roleplay-solve" && !p.taskOk)) tips.push("롤플레이 문제 해결은 상황 설명 뒤 대안을 두 개 이상(How about, Could we) 내야 해요.");
  if (r === rank("IM3")) tips.push("IH는 답마다 시작 말, 예시, 마무리를 갖춘 단락(120단어 이상)이고, 비교와 의견(I think ... because, however)이 들어가야 해요.");
  if (r === rank("IH")) tips.push("AL은 돌발과 사회 이슈 질문에서도 같은 길이와 구조가 무너지지 않아야 해요. 과거, 현재, 미래를 한 답 안에서 오가 보세요.");
  if (avgSent < 4 && r >= rank("IM1")) tips.push("문장 수를 늘려 보세요. 한 문항에 최소 다섯 문장이 목표예요.");
  if (!tips.length) tips.push("좋아요. 이 수준을 모든 문항에서 꾸준히 유지하는 게 핵심이에요.");
  const gap = target ? rank(target) - r : null;
  return { grade, avgWords: Math.round(avgWords), tips, per: per.map(p => ({ type: p.type, level: p.level, words: p.m.words })), gap };
}

export function dailyExpression(daily, ymdStr) {
  const n = ymdStr.split("-").join("") | 0;
  const days = Math.floor(Date.UTC(+ymdStr.slice(0, 4), +ymdStr.slice(5, 7) - 1, +ymdStr.slice(8, 10)) / 86400000);
  return daily.items[((days % daily.items.length) + daily.items.length) % daily.items.length] || daily.items[n % daily.items.length];
}

// 한국어 문장과 가장 비슷한 예문 찾기 (오프라인용): 글자 2개 묶음 겹침 정도로 고른다.
function bigrams(s) {
  const t = String(s).replace(/[^가-힣a-zA-Z0-9]/g, "");
  const set = new Set();
  for (let i = 0; i < t.length - 1; i++) set.add(t.slice(i, i + 2));
  if (t.length === 1) set.add(t);
  return set;
}
export function searchPhrases(ko, pool, limit = 3) {
  const q = bigrams(ko);
  if (!q.size) return [];
  return pool.map(p => {
    const b = bigrams(p.ko);
    let inter = 0; q.forEach(x => { if (b.has(x)) inter++; });
    return { ...p, score: inter / (q.size + b.size - inter) };
  }).filter(p => p.score > 0.08).sort((a, b) => b.score - a.score).slice(0, limit);
}

// 답변 템플릿: "{라벨|키}" 빈칸. 같은 라벨은 한 번만 묻는다. 키가 있으면 내 정보에서 미리 채운다.
export function parseTemplate(tpl) {
  const parts = [];
  const fields = [];
  const seen = new Map();
  let last = 0;
  tpl.replace(/\{([^}|]+)(?:\|([a-z0-9]+))?\}/g, (m, label, key, at) => {
    if (at > last) parts.push({ text: tpl.slice(last, at) });
    const name = label.split(",")[0].trim();
    if (!seen.has(name)) { seen.set(name, fields.length); fields.push({ label: label.trim(), key: key || null }); }
    else if (key && !fields[seen.get(name)].key) fields[seen.get(name)].key = key;
    parts.push({ field: seen.get(name) });
    last = at + m.length;
    return m;
  });
  if (last < tpl.length) parts.push({ text: tpl.slice(last) });
  return { parts, fields };
}
export function fillTemplate(tpl, values) {
  const { parts } = parseTemplate(tpl);
  return parts.map(p => (p.text !== undefined ? p.text : (values[p.field] || "").trim())).join("").replace(/\s+/g, " ").trim();
}

// 내 정보로 오픽 단골 답변 만들기 (오프라인 템플릿)
export const PROFILE_FIELDS = [
  { key: "name", label: "영어 이름", ph: "Minsu" },
  { key: "age", label: "나이 (숫자)", ph: "27" },
  { key: "city", label: "사는 도시", ph: "Seoul" },
  { key: "livewith", label: "같이 사는 사람", ph: "my family / alone" },
  { key: "home", label: "집 종류", ph: "an apartment" },
  { key: "job", label: "직업 또는 상태", ph: "backend developer / job seeker" },
  { key: "major", label: "전공", ph: "software engineering" },
  { key: "hobby1", label: "취미 1 (동사로)", ph: "listen to music" },
  { key: "hobby2", label: "취미 2 (동사로)", ph: "go to the park" },
  { key: "food", label: "좋아하는 음식", ph: "kimchi stew" },
  { key: "like", label: "좋아하는 것", ph: "coffee" },
  { key: "wakeup", label: "일어나는 시간 (숫자)", ph: "7" },
  { key: "personality", label: "나를 표현하는 형용사", ph: "friendly" }
];

export function profileAnswers(p) {
  const v = k => (p[k] || "").trim();
  const has = k => !!v(k);
  const alone = /alone|혼자/.test(v("livewith"));
  const out = [];
  out.push({ id: "intro", title: "자기소개", q: "Tell me something about yourself.", text: [
    `Let me introduce myself.`,
    has("name") && `My name is ${v("name")}${has("age") ? `, and I am ${v("age")} years old` : ""}.`,
    has("city") && `I live in ${v("city")}${has("livewith") ? (alone ? " alone" : ` with ${v("livewith")}`) : ""}.`,
    has("job") && `I am ${/^[aeiou]/i.test(v("job")) ? "an" : "a"} ${v("job")}.`,
    has("major") && `I majored in ${v("major")}.`,
    has("personality") && `People say I am ${v("personality")}.`,
    has("hobby1") && `In my free time, I ${v("hobby1")}${has("hobby2") ? ` and ${v("hobby2")}` : ""}.`,
    `That's all about me. Thank you.`
  ].filter(Boolean).join(" ") });
  out.push({ id: "home", title: "우리 집", q: "Describe your house.", text: [
    `I live in ${has("home") ? v("home") : "an apartment"}${has("city") ? ` in ${v("city")}` : ""}.`,
    `There are three rooms, a living room, and a kitchen.`,
    `My favorite place is my room because it's comfortable.`,
    alone ? `I live alone, so it's quiet.` : `I live ${has("livewith") ? `with ${v("livewith")}` : "with my family"}, so it's never boring.`,
    `In my room, there is a desk next to the window.`,
    `I really like my house.`
  ].join(" ") });
  if (has("hobby1")) out.push({ id: "hobby", title: "취미", q: "What do you do in your free time?", text: [
    `In my free time, I usually ${v("hobby1")}.`,
    `I do it about twice a week.`,
    `I started it a few years ago. At first, it was not easy.`,
    `But now, I really enjoy it because it helps me relax.`,
    has("hobby2") && `I also ${v("hobby2")} on weekends.`,
    `That's why it's my favorite hobby.`
  ].filter(Boolean).join(" ") });
  out.push({ id: "routine", title: "하루 일과", q: "Tell me about your daily routine.", text: [
    `I get up at ${has("wakeup") ? v("wakeup") : "7"} every morning.`,
    `First, I take a shower and eat breakfast.`,
    has("job") ? `Then, I work as ${/^[aeiou]/i.test(v("job")) ? "an" : "a"} ${v("job")} until 6.` : `Then, I study until 6.`,
    has("food") ? `For dinner, I often eat ${v("food")}.` : `For dinner, I eat at home.`,
    has("hobby1") ? `After dinner, I ${v("hobby1")}.` : `After dinner, I rest.`,
    `I usually go to bed at 12.`
  ].join(" ") });
  return out;
}


export { rank as gradeRank };
