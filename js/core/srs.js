// 틀린 단어와 문장을 간격을 늘려 가며 다시 내는 복습 큐 (라이트너 상자 방식)
import { addDays } from "./dates.js";

export const INTERVALS = [0, 0, 1, 3, 7, 14, 30]; // 상자 번호 -> 다음 복습까지 일수
export const MAX_BOX = 6;

export function keyOf(item) {
  return `${item.type}:${String(item.en).toLowerCase().trim()}`;
}

// 틀리거나 헷갈린 항목을 넣는다. 이미 있으면 1번 상자로 되돌린다.
export function addMiss(state, item, today, now = Date.now()) {
  const k = keyOf(item);
  const old = state.srs[k];
  state.srs[k] = {
    type: item.type, en: item.en, ko: item.ko || (old && old.ko) || "", src: item.src || (old && old.src) || "",
    box: 1, due: today, miss: ((old && old.miss) || 0) + 1, ok: (old && old.ok) || 0, t: now
  };
  return k;
}

export function markResult(state, k, correct, today, now = Date.now()) {
  const it = state.srs[k];
  if (!it) return null;
  if (correct) {
    it.box = Math.min(MAX_BOX, (it.box || 1) + 1);
    it.ok = (it.ok || 0) + 1;
    it.due = addDays(today, INTERVALS[it.box]);
  } else {
    // 복습 시험에서 또 틀리면 내일 다시 낸다 (같은 날 바로 다시 내면 복습 수가 줄지 않는다)
    it.box = 1;
    it.miss = (it.miss || 0) + 1;
    it.due = addDays(today, 1);
  }
  it.t = now;
  return it;
}

export function isMastered(it) { return (it.box || 0) >= MAX_BOX; }

export function dueItems(state, today, limit = 15) {
  return Object.entries(state.srs)
    .filter(([, it]) => !isMastered(it) && it.due <= today)
    .sort((a, b) => (a[1].due < b[1].due ? -1 : a[1].due > b[1].due ? 1 : (a[1].box - b[1].box)))
    .slice(0, limit)
    .map(([k, it]) => ({ key: k, ...it }));
}

export function counts(state, today) {
  const all = Object.values(state.srs);
  return {
    due: all.filter(it => !isMastered(it) && it.due <= today).length,
    learning: all.filter(it => !isMastered(it)).length,
    mastered: all.filter(isMastered).length
  };
}
