// 듣기 훈련 문제 만들기. 화면과 나눠 두어 테스트하기 쉽게 한다.
import { shuffle } from "./quiz.js";

// 소리 속도. native는 원어민 속도로 따로 읽은 파일을 쓴다
export const SPEEDS = [
  { id: "normal", label: "보통", rate: 1, native: false },
  { id: "native", label: "원어민", rate: 1.1, native: true },
  { id: "fast", label: "빠르게", rate: 1.25, native: true },
];
export const speedOf = id => SPEEDS.find(s => s.id === id) || SPEEDS[1];

// 문제로 낼 문장 모음. lessons: 지금까지 연 과의 대화, fresh: 수업에 없는 원어민 말투 문장
export const SOURCES = [
  { id: "lessons", label: "수업 대화", desc: "지금까지 연 과의 대화에서 나와요." },
  { id: "fresh", label: "처음 듣는 문장", desc: "수업에 없는 실제 말투 문장이에요. 공항, 식당, 가게 같은 곳에서 들을 말이에요." },
];

export function lessonLines(track, reachIds) {
  return reachIds.flatMap(id => (track.unitsById[id].dialog || []).map(l => ({ en: l[1], ko: l[2] })));
}
export function freshLines(pack) {
  return ((pack && pack.items) || []).map(x => ({ en: x.en, ko: x.ko, tag: x.tag }));
}

// n문제: 문장마다 뜻 보기 4개(정답 1개). 같은 뜻 보기는 겹치지 않는다
export function listenQuestions(lines, n, r) {
  const uniq = [...new Map(lines.map(l => [l.en.toLowerCase(), l])).values()];
  const picks = shuffle(uniq, r).slice(0, n);
  return picks.map(q => {
    const wrongs = [...new Set(shuffle(uniq.filter(x => x.ko !== q.ko), r).map(x => x.ko))].slice(0, 3);
    return { ...q, choices: shuffle([q.ko, ...wrongs], r) };
  });
}
