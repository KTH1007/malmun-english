// 오늘의 학습: 하루 5~10분에 끝나는 한 묶음.
// 1) 내 말로 만들기: 한국어 뜻만 보고 영어로 말하기 (3문장)
// 2) 따라 말하기: 영어를 듣고 바로 따라 말하기 (3문장)
// 3) 대화하기: 상황 롤플레이 하나를 대본으로 주고받기
// 같은 날에는 같은 묶음이 나오고, 날이 바뀌면 문장과 상황이 바뀐다.
import { shuffle, rng } from "./quiz.js";
import * as P from "./progress.js";

export const TODAY_SIZE = { make: 3, shadow: 3 };
export const PARTS = [
  { key: "make", label: "내 말로 만들기", desc: "한국어 뜻만 보고 영어로 말해요" },
  { key: "shadow", label: "따라 말하기", desc: "영어를 듣고 바로 따라 말해요" },
  { key: "talk", label: "대화하기", desc: "상황 속에서 상대와 주고받아요" }
];

const seedOf = today => [...today].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 11);
const short = en => en.split(/\s+/).length <= 12;
const uniq = list => { const seen = new Set(); return list.filter(x => { const k = x.en.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }); };

// 문장 재료: 지금 배우는 과와 바로 앞 과에서 먼저, 모자라면 그 전에 연 과에서
export function sourceUnits(track, state) {
  const open = track.order.filter(id => P.isUnlocked(state, track.order, id));
  return open.slice(-2).reverse().concat(open.slice(0, -2).reverse()).map(id => track.unitsById[id]).filter(Boolean);
}

export function buildToday(track, state, roleplays, today) {
  const r = rng(seedOf(today));
  const units = sourceUnits(track, state);
  const recent = units.slice(0, 2), older = units.slice(2);
  const pats = us => uniq(us.flatMap(u => u.patterns.map(p => ({ en: p.en, ko: p.ko, type: "sentence" }))));
  const lines = us => uniq(us.flatMap(u => u.dialog.filter(l => short(l[1])).map(l => ({ en: l[1], ko: l[2], type: "sentence" }))));
  const pick = (first, rest, n, used) => {
    const ok = x => !used.has(x.en.toLowerCase());
    const out = [...shuffle(first.filter(ok), r), ...shuffle(rest.filter(ok), r)].slice(0, n);
    out.forEach(x => used.add(x.en.toLowerCase()));
    return out;
  };
  const used = new Set();
  const make = pick(pats(recent), pats(older), TODAY_SIZE.make, used);
  const shadow = pick(lines(recent), lines(older), TODAY_SIZE.shadow, used);
  const items = (roleplays && roleplays.items) || [];
  const day = Math.floor(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10)) / 864e5);
  const rp = items.length ? items[day % items.length] : null;
  return { make, shadow, rp };
}

export function doneToday(state, today) { return state.stats.todayLast === today; }
