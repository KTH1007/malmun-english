// 게임 요소: 경험치, 레벨, 하루 목표, 연속 학습(스트릭)과 보호권, 배지
import { addDays } from "./dates.js";
import { stageProgress } from "./progress.js";

export const XP = {
  words: 10, patterns: 10, shadow: 15, role: 20, quizPerQ: 5, answer: 20, ai: 5,
  review: 2, listen: 2, mockQ: 3, k2e: 3, daily: 5, checkpointPerQ: 3, roleplayTurn: 4, todayQ: 2, today: 30
};
export const MAX_FREEZES = 2;

export function totalXp(s) { return Object.values(s.days).reduce((a, b) => a + b, 0); }
export function todayXp(s, today) { return s.days[today] || 0; }

// 레벨 L에 필요한 누적 경험치: 0, 100, 300, 600, 1000, ...
export function needFor(L) { return 50 * (L - 1) * L; }
export function levelOf(xp) {
  let L = 1;
  while (xp >= needFor(L + 1)) L++;
  return { level: L, into: xp - needFor(L), span: needFor(L + 1) - needFor(L) };
}
const TITLES = ["영어 새싹", "첫 문장", "단어 수집가", "문장 조립공", "일상 대화러", "이야기꾼", "경험 말하기", "롤플레이어", "IM 도전자", "IM3 실전러", "IH를 향해", "문단 화자", "비교의 달인", "토론가", "AL을 향해", "말문 마스터"];
export function levelTitle(L) { return TITLES[Math.min(L - 1, TITLES.length - 1)]; }

// 그날의 목표: 그날 정해져 있던 목표로 본다. 나중에 목표를 올려도 지난날 기록이 깨지지 않는다.
export function goalOf(s, day) { return (s.goals && s.goals[day]) || s.settings.goal || 50; }
export function goalMet(s, day) { return (s.days[day] || 0) >= goalOf(s, day); }
// 오늘 목표를 바꿀 때 부른다. 지난날 목표는 그대로 둔다.
export function setGoal(s, goal, today) {
  s.settings = { ...s.settings, goal, t: Date.now() };
  s.goals = { ...(s.goals || {}), [today]: goal };
}
function kept(s, day) { return goalMet(s, day) || !!s.frozen[day]; }

// 오늘 아직 목표를 못 채웠어도 어제까지 이어졌으면 스트릭은 살아 있다.
export function streak(s, today) {
  let d = kept(s, today) ? today : addDays(today, -1);
  let n = 0;
  while (kept(s, d)) { n++; d = addDays(d, -1); }
  return n;
}

// 앱을 열 때 호출: 놓친 날이 이어져 있어도 가진 보호권 수만큼은 지킨다.
// 놓친 날이 보호권보다 많으면 어차피 끊긴 것이므로 하나도 쓰지 않는다. 돌려주는 값은 쓴 개수.
export function applyFreeze(s, today) {
  const missed = [];
  let d = addDays(today, -1);
  while (!kept(s, d) && missed.length <= s.freezes && missed.length < 30) { missed.push(d); d = addDays(d, -1); }
  if (!missed.length || missed.length > s.freezes || !kept(s, d)) return 0;
  missed.forEach(x => { s.frozen[x] = 1; });
  s.freezes -= missed.length;
  return missed.length;
}

function grantFreeze(s, reason) {
  if (s.freezeLog[reason]) return false;
  s.freezeLog[reason] = 1;
  if (s.freezes >= MAX_FREEZES) return false;
  s.freezes += 1;
  return true;
}

// 경험치를 더하고, 일어난 일(목표 달성, 레벨업, 보호권)을 돌려준다.
export function addXp(s, amount, today) {
  const before = totalXp(s);
  const metBefore = goalMet(s, today);
  s.days[today] = (s.days[today] || 0) + Math.max(0, Math.round(amount));
  if (!s.goals) s.goals = {};
  if (!s.goals[today]) s.goals[today] = s.settings.goal || 50;
  const after = totalXp(s);
  const ev = { amount, goalJustMet: !metBefore && goalMet(s, today), levelUp: null, freezeEarned: false };
  const L0 = levelOf(before).level, L1 = levelOf(after).level;
  if (L1 > L0) ev.levelUp = L1;
  if (ev.goalJustMet) {
    const st = streak(s, today);
    if (st > 0 && st % 7 === 0) ev.freezeEarned = grantFreeze(s, `streak7:${today}`);
  }
  return ev;
}

export function earnStageFreeze(s, stageKey) { return grantFreeze(s, `stage:${stageKey}`); }

// 배지 목록. 단계 배지는 코스 데이터에서 자동으로 만든다.
const BASE_BADGES = [
  { id: "first-unit", title: "첫걸음", desc: "첫 과를 끝냈어요", test: (s) => Object.values(s.units).some(u => u.done && !u.skipped) },
  { id: "streak-3", title: "3일 연속", desc: "3일 연속 목표 달성", test: (s, c) => streak(s, c.today) >= 3 },
  { id: "streak-7", title: "일주일 연속", desc: "7일 연속 목표 달성", test: (s, c) => streak(s, c.today) >= 7 },
  { id: "streak-30", title: "한 달 연속", desc: "30일 연속 목표 달성", test: (s, c) => streak(s, c.today) >= 30 },
  { id: "perfect", title: "만점", desc: "말하기 시험 만점", test: (s) => s.stats.perfect >= 1 },
  { id: "scripts-5", title: "내 답변 5개", desc: "내 답변을 5개 만들었어요", test: (s) => Object.keys(s.scripts).length >= 5 },
  { id: "xp-1000", title: "1000 경험치", desc: "누적 1000 경험치", test: (s) => totalXp(s) >= 1000 },
  { id: "talk-10", title: "수다쟁이", desc: "AI와 10번 주고받기", test: (s) => s.stats.talk >= 10 },
  { id: "review-1", title: "복습왕", desc: "복습 시험을 처음 끝냈어요", test: (s) => s.stats.reviews >= 1 },
  { id: "mock-1", title: "실전 감각", desc: "모의고사를 처음 끝냈어요", test: (s) => s.stats.mocks >= 1 },
  { id: "k2e-5", title: "말 바꾸기 5번", desc: "한국어 -> 영어 바꾸기 5번", test: (s) => s.stats.k2e >= 5 }
];

export function badgeList(ctx) {
  const stageBadges = (ctx.stages || []).map(st => ({
    id: `stage:${st.id}`, title: st.badge || st.title, desc: `${st.title} 단계 완료`,
    test: (s) => stageProgress(s, st.unitIds).cleared
  }));
  return [...BASE_BADGES, ...stageBadges];
}

export function checkBadges(s, ctx, now = Date.now()) {
  const fresh = [];
  for (const b of badgeList(ctx)) {
    if (!s.badges[b.id] && b.test(s, ctx)) { s.badges[b.id] = now; fresh.push(b); }
  }
  return fresh;
}

export function starsFor(correct, total) {
  const r = correct / total;
  if (r >= 1) return 3;
  if (r >= 0.85) return 2;
  return 1;
}

// 같은 시험을 되풀이해서 경험치를 쌓지 못하게: 지금까지 가장 많이 맞힌 개수를 넘은 만큼만 정가,
// 나머지는 문제당 1점. 실패한 뒤 다시 풀어도 정가 경험치 합은 처음부터 다 맞힌 것보다 크지 않다.
export function bestScoreXp(s, key, correct, perQ) {
  s.xpBest = s.xpBest || {};
  const prev = s.xpBest[key] || 0;
  const fresh = Math.max(0, correct - prev);
  s.xpBest[key] = Math.max(prev, correct);
  return fresh * perQ + (correct - fresh) * 1;
}
