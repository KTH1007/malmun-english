// 혼자 말하기의 규칙: 단계별 목표, 질문 고르기, 질문 유형, 오늘 했는지.
import { shuffle, rng } from "./quiz.js";
import * as P from "./progress.js";
import { ymd } from "./dates.js";

// 단계(0부터)별 목표: 초, 문장 수
export const TALK_GOALS = [[30, 2], [45, 3], [60, 4], [75, 5], [90, 6], [120, 8]];
export const LINKERS = ["And", "Also,", "Because", "For example,", "So", "Actually,", "But", "One more thing,"];

export function talkGoal(track, state) {
  const next = P.nextUnit(state, track.order) || track.order[track.order.length - 1];
  const si = Math.max(0, track.stages.findIndex(st => st.unitIds.includes(next)));
  const [secs, sentences] = TALK_GOALS[Math.min(si, TALK_GOALS.length - 1)];
  return { secs, sentences, stage: si };
}

// 질문 후보: 이미 연 과의 오픽 질문들. 같은 날에는 같은 순서로 나온다.
export function talkPool(track, state, today) {
  const open = track.order.filter(id => P.isUnlocked(state, track.order, id));
  const qs = open.map(id => track.unitsById[id]).filter(u => u.task && u.task.q).map(u => ({ unitId: u.id, title: u.title, ...u.task }));
  const seed = [...today].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  // 가장 최근에 연 과 질문을 먼저, 나머지는 섞어서
  const last = qs.slice(-1), rest = shuffle(qs.slice(0, -1), rng(seed));
  return [...last, ...rest];
}

export function questionType(q) {
  return /last time|remember|experience|ever |happened|memorable|when you were/i.test(q) ? "experience"
    : /compare|different from|changed|used to/i.test(q) ? "compare" : "describe";
}

export function talkedToday(state, today) { return !!state.stats.talkLast && ymd(new Date(state.stats.talkLast)) === today; }
