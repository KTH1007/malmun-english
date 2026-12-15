// 학습 기록의 모양과 합치기 규칙, 과 잠금 해제 규칙.
// 진도는 과 id로 저장하므로 새 과나 새 코스를 추가해도 기존 기록이 사라지지 않는다.

export const STEPS = [
  { key: "words", label: "단어" },
  { key: "patterns", label: "핵심 문장" },
  { key: "shadow", label: "따라 말하기" },
  { key: "quiz", label: "말하기 시험" },
  { key: "role", label: "대화하기" },
  { key: "answer", label: "내 이야기" }
];
export const OPTIONAL_STEPS = [{ key: "ai", label: "AI 대화" }];

export const SCHEMA = 1;

export function emptyState() {
  return {
    v: SCHEMA,
    days: {},          // 날짜 -> 그날 얻은 경험치
    goals: {},         // 날짜 -> 그날의 목표 경험치 (목표를 바꿔도 지난 기록이 그대로 남게)
    frozen: {},        // 보호권으로 지킨 날짜
    freezes: 0,
    freezeLog: {},     // 보호권을 받은 근거 (중복 지급 방지)
    units: {},         // 과 id -> { steps:{}, best, stars, done, skipped, t }
    srs: {},           // 복습 항목
    badges: {},        // 배지 id -> 받은 시각
    scripts: {},       // 과 id -> { text, t } 내가 만든 답변
    stats: { talk: 0, reviews: 0, mocks: 0, perfect: 0, listens: 0, k2e: 0, dailyLast: 0, listenRuns: 0 },
    mocks: [],         // 모의고사 결과 요약
    track: "opic-im3",
    settings: { goal: 50, rate: 1, sfx: true, haptics: true, notify: false, notifyTime: "20:00", track: "", onboarded: false, t: 0 }
  };
}

export function normalize(s) {
  const base = emptyState();
  if (!s || typeof s !== "object") return base;
  const out = { ...base, ...s };
  out.stats = { ...base.stats, ...(s.stats || {}) };
  out.settings = { ...base.settings, ...(s.settings || {}) };
  for (const k of ["days", "goals", "frozen", "freezeLog", "units", "srs", "badges", "scripts", "xpBest"]) out[k] = { ...(s[k] || {}) };
  out.mocks = Array.isArray(s.mocks) ? s.mocks.slice(-20) : [];
  out.v = SCHEMA;
  return out;
}

function newer(a, b) { return (b && (!a || (b.t || 0) > (a.t || 0))) ? b : a; }

// 두 기기(또는 로컬과 서버)의 기록을 합친다. 어느 쪽도 잃지 않는 방향으로.
export function merge(aIn, bIn) {
  const a = normalize(aIn), b = normalize(bIn);
  const out = normalize(a);
  for (const [d, x] of Object.entries(b.days)) out.days[d] = Math.max(out.days[d] || 0, x);
  for (const d of Object.keys(b.frozen)) out.frozen[d] = 1;
  for (const [k, x] of Object.entries(b.xpBest)) out.xpBest[k] = Math.max(out.xpBest[k] || 0, x);
  for (const [k, x] of Object.entries(b.freezeLog)) out.freezeLog[k] = x;
  for (const [d, g] of Object.entries(b.goals)) out.goals[d] = out.goals[d] ? Math.min(out.goals[d], g) : g;
  // 보호권: 많이 가진 쪽을 기준으로, 그쪽이 모르는 날에 다른 기기에서 쓴 만큼은 뺀다 (두 번 쓰는 것 방지)
  const rich = a.freezes >= b.freezes ? a : b;
  const usedElsewhere = Object.keys(out.frozen).filter(d => !rich.frozen[d]).length;
  out.freezes = Math.max(0, rich.freezes - usedElsewhere);
  for (const [id, u] of Object.entries(b.units)) {
    const o = out.units[id];
    if (!o) { out.units[id] = { ...u, steps: { ...(u.steps || {}) } }; continue; }
    out.units[id] = {
      steps: { ...(o.steps || {}), ...(u.steps || {}) },
      best: Math.max(o.best || 0, u.best || 0),
      stars: Math.max(o.stars || 0, u.stars || 0),
      done: !!(o.done || u.done),
      skipped: false,
      t: Math.max(o.t || 0, u.t || 0)
    };
    const m = out.units[id];
    m.skipped = !!(o.skipped || u.skipped) && !m.steps.quiz;
  }
  for (const [k, x] of Object.entries(b.srs)) out.srs[k] = newer(out.srs[k], x);
  for (const [k, x] of Object.entries(b.scripts)) out.scripts[k] = newer(out.scripts[k], x);
  for (const [k, x] of Object.entries(b.badges)) out.badges[k] = Math.min(out.badges[k] || x, x);
  for (const k of Object.keys(out.stats)) out.stats[k] = Math.max(a.stats[k] || 0, b.stats[k] || 0);
  out.settings = (b.settings.t || 0) > (a.settings.t || 0) ? b.settings : a.settings;
  const seen = new Set();
  out.mocks = [...a.mocks, ...b.mocks].filter(m => { const k = m.t; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((x, y) => x.t - y.t).slice(-20);
  out.track = a.track || b.track;
  return out;
}

export function unitRec(state, id) {
  if (!state.units[id]) state.units[id] = { steps: {}, best: 0, stars: 0, done: false, skipped: false, t: 0 };
  return state.units[id];
}

export function isDone(state, id) { return !!(state.units[id] && state.units[id].done); }

// order: 코스 전체 과 id 순서. 첫 과는 항상 열려 있고, 앞 과를 끝내면 다음 과가 열린다.
export function isUnlocked(state, order, id) {
  const i = order.indexOf(id);
  if (i < 0) return false;
  if (i === 0 || isDone(state, id)) return true;
  return isDone(state, order[i - 1]);
}

export function nextUnit(state, order) {
  return order.find(id => !isDone(state, id) && isUnlocked(state, order, id)) || null;
}

export function stepUnlocked(state, unitId, stepKey) {
  const rec = state.units[unitId];
  const i = STEPS.findIndex(s => s.key === stepKey);
  if (stepKey === "ai") return !!(rec && rec.done);
  if (i <= 0) return true;
  if (rec && rec.done) return true;
  return !!(rec && rec.steps[STEPS[i - 1].key]);
}

export function stageProgress(state, unitIds) {
  const done = unitIds.filter(id => isDone(state, id)).length;
  return { done, total: unitIds.length, cleared: unitIds.length > 0 && done === unitIds.length };
}

// 단계 건너뛰기 시험에 붙으면 그 단계의 과를 모두 끝낸 것으로 표시한다.
export function skipStage(state, unitIds, now = Date.now()) {
  for (const id of unitIds) {
    const r = unitRec(state, id);
    if (!r.done) { r.done = true; r.skipped = true; r.stars = Math.max(r.stars, 1); r.t = now; }
  }
}

// 건너뛰기 시험: 아직 다 못 끝낸 단계 중, 바로 앞 단계까지 끝난 단계만 볼 수 있다.
export function canTakeCheckpoint(state, stages, stageIdx) {
  const st = stages[stageIdx];
  if (!st || stageProgress(state, st.unitIds).cleared) return false;
  return stageIdx === 0 || stageProgress(state, stages[stageIdx - 1].unitIds).cleared;
}

// 지금 고른 코스. 목표 바꾸기는 settings에 시각과 함께 저장해 기기끼리 합칠 때 최신 것이 이긴다.
export function currentTrack(s) { return (s.settings && s.settings.track) || s.track || "opic-im3"; }
export function chooseTrack(s, trackId, now = Date.now()) {
  s.settings = { ...s.settings, track: trackId, onboarded: true, t: now };
  s.track = trackId;
}
