// 오픽 예상 등급 채점표 (연습용 추정치, 공식 점수 아님)
//
// 근거로 삼은 공개 자료 (내용은 우리말로 요약):
// 1) ACTFL Proficiency Guidelines 2024 말하기: IM은 문장을 이어 붙인 짧은 덩어리, 머뭇거림과 고쳐 말하기가 있음.
//    IH는 단락 길이로 말하고 과거, 현재, 미래를 오가지만 꾸준하지 못하고 무너지는 순간이 있음.
//    AL은 연결된 단락으로 세 시제를 다루고, 예상 못 한 상황(돌발, 문제)에도 핵심은 해결함.
// 2) 오픽 공식 등급표(opic.or.kr)의 한 줄 설명: IM1 문장을 잇기 시작, IM2 익숙한 주제에서 문장 연결,
//    IM3 IM 중 최상위, IH 복잡한 상황 설명과 문제 해결, AL 시제와 단락을 갖춰 설명. IM1~IM3 세부 기준은 공개되지 않음.
// 3) 등급은 답 하나가 아니라 12~15문항 전체에서 꾸준히 보이는지로 정해진다는 점 (ACTFL 평가 방식).
// 글자로 바뀐 답만 보므로 발음, 억양, 말의 속도와 끊김은 거의 반영하지 못한다. 그래서 IH, AL은 특히 부정확하다.
import { tokens } from "./match.js";

export const LEVELS = ["NL", "NM", "NH", "IL", "IM1", "IM2", "IM3", "IH", "AL"];
export const rank = g => LEVELS.indexOf(String(g || "").toUpperCase());

const LINK = ["and", "but", "so", "because", "also", "then", "when", "after", "before", "first", "finally", "actually", "example", "since", "until", "while", "if"];
const ADV = ["however", "although", "though", "whereas", "while", "compared", "unlike", "instead", "overall", "therefore", "moreover", "besides", "otherwise", "unless", "meanwhile", "eventually", "nowadays", "personally", "basically", "anyway",
  "furthermore", "consequently", "nevertheless", "alternatively", "specifically", "ultimately", "frankly", "luckily", "unfortunately", "surprisingly", "definitely", "especially"];
// 과에서 가르치는 여러 단어짜리 연결 표현도 고급 연결어로 센다
const ADV_PHRASES = /\b(in addition|as a result|on the other hand|in contrast|by contrast|for instance|in particular|such as|as soon as|as long as|in other words|what's more|on top of that|at the same time|in the long run|on balance|from my point of view|in my view|it seems to me|from what i've seen|partly because|as a last resort|another option|the thing is|to be more specific|come to think of it|that reminds me|let me put it this way|i wish i had|if i could|if i had|have been)\b/gi;
const OPEN = /\b(well|let me (tell|talk|think)|i('d| would) like to (talk|tell)|to be honest|honestly|okay|i have (a lot|many) (of )?things|to begin with|first of all|looking back|that's an interesting question|that reminds me|it goes without saying|frankly|recently,? i|let me (explain|describe|put it|give you))\b/i;
const CLOSE = /\b(that'?s (all|why|it)|so (that'?s|overall)|overall|in conclusion|anyway|that is all|to sum up|in short|all things considered|on balance|looking ahead|in the end|ultimately|as i said|i hope|let me know|thank you)\b/i;
const PAST = /\b(was|were|went|did|had|ate|saw|met|got|took|made|came|bought|found|lost|felt|thought|told|said|left|became|began|spent|tried|decided|happened|\w{3,}ed)\b/gi;
// -ed로 끝나도 과거 동사가 아닌 흔한 형용사와 단어
const NOT_PAST = new Set(["tired","bored","interested","excited","worried","married","crowded","relaxed","surprised","scared","pleased","satisfied","disappointed","embarrassed","stressed","confused","annoyed","amazed","need","indeed","speed","seed","feed","bed","red","based","limited","advanced","detailed","related","used","supposed","packed","talented","experienced","balanced","organized","skilled","complicated","dedicated","united"]);
const hasPast = raw => (raw.match(PAST) || []).some(w => !NOT_PAST.has(w.toLowerCase()));
const PRESENT = /\b(now|these days|nowadays|today|currently|usually|always|often)\b/i;
const USED = /\b(used to|in the past|back then|before|when i was|years ago)\b/i;
const FUTURE = /\b(will|going to|would|if i|i hope|in the future|someday)\b/i;
const ALTERNATIVE = /\b(how about|what about|could we|can we|instead|another option|or we could|maybe we|why don'?t we|if you want|alternatively|as a last resort|could you|if that's not possible|or i could|i'd be willing to)\b/i;

export function measure(text) {
  const t = tokens(text || "");
  const raw = String(text || "");
  const sentences = raw.split(/[.!?]+|\b(?:and then|so|but)\b/i).map(s => s.trim()).filter(s => s.split(/\s+/).length >= 3).length;
  const link = t.filter(w => LINK.includes(w)).length;
  const phrases = new Set((raw.match(ADV_PHRASES) || []).map(x => x.toLowerCase()));
  const adv = new Set(t.filter(w => ADV.includes(w))).size + phrases.size + (/\bi (think|believe|feel)\b/i.test(raw) && /\bbecause\b/i.test(raw) ? 1 : 0);
  return {
    words: t.length, sentences, link, adv,
    open: OPEN.test(raw), close: CLOSE.test(raw),
    past: hasPast(raw), present: PRESENT.test(raw), usedTo: USED.test(raw), future: FUTURE.test(raw),
    questions: (raw.match(/\?/g) || []).length + (raw.match(/\b(can i|could you|do you|is there|are there|how much|what time|where is|how long|when does)\b/gi) || []).length * (raw.includes("?") ? 0 : 1),
    alternatives: (raw.match(new RegExp(ALTERNATIVE.source, "gi")) || []).length
  };
}

// 질문 하나의 도달 등급. 위 등급은 아래 조건을 모두 갖춰야 한다.
export function answerLevel(type, text) {
  const m = measure(text);
  const needPast = type === "experience";
  const needCompare = type === "compare";
  const timeOk = (!needPast || m.past) && (!needCompare || (m.past || m.usedTo) && (m.present || /\bnow\b/i.test(text || "")));
  const taskOk = type === "roleplay-ask" ? m.questions >= 3 : type === "roleplay-solve" ? m.alternatives >= 2 : true;
  let lv = "NL";
  if (m.words >= 3) lv = "NM";
  if (m.words >= 6 && m.sentences >= 1) lv = "NH";
  if (m.words >= 15 && m.sentences >= 2) lv = "IL";
  if (m.words >= 30 && m.sentences >= 3 && m.link >= 1) lv = "IM1";
  if (m.words >= 55 && m.sentences >= 4 && m.link >= 2) lv = "IM2";
  if (m.words >= 85 && m.sentences >= 5 && m.link >= 3 && timeOk) lv = "IM3";
  if (m.words >= 120 && m.sentences >= 7 && m.link >= 5 && m.adv >= 1 && (m.open || m.close) && timeOk && taskOk) lv = "IH";
  if (m.words >= 160 && m.sentences >= 9 && m.link >= 6 && m.adv >= 3 && m.open && m.close && timeOk && taskOk && (type !== "compare" && type !== "issue" || m.future || m.adv >= 4)) lv = "AL";
  // 과제를 못 하면 그 문항은 IM3를 넘지 못한다 (문제 해결과 질문하기가 IH의 핵심)
  if (!taskOk && rank(lv) > rank("IM3")) lv = "IM3";
  return { level: lv, m, timeOk, taskOk };
}

// 전체 등급: 답 하나의 최고점이 아니라, 대부분의 문항에서 꾸준히 보이는 수준
export function overallLevel(answers) {
  const per = answers.map(a => ({ type: a.type, ...answerLevel(a.type, a.text) }));
  const n = per.length || 1;
  const atLeast = g => per.filter(p => rank(p.level) >= rank(g)).length / n;
  let grade = "NL";
  for (const g of LEVELS) {
    const need = g === "AL" ? 0.8 : g === "IH" ? 0.7 : 0.6;
    if (atLeast(g) >= need) grade = g;
  }
  // 상한: IH 이상은 돌발과 고난도, 롤플레이 문제 해결에서도 버텨야 한다
  const hard = per.filter(p => ["compare", "issue", "roleplay-solve"].includes(p.type));
  if (rank(grade) >= rank("IH") && hard.length && hard.filter(p => rank(p.level) >= rank("IH")).length / hard.length < 0.5) grade = "IM3";
  if (grade === "AL" && hard.length && hard.some(p => rank(p.level) < rank("IH"))) grade = "IH";
  const exp = per.filter(p => p.type === "experience");
  if (rank(grade) >= rank("IM3") && exp.length && exp.filter(p => p.timeOk).length / exp.length < 0.6) grade = "IM2";
  return { grade, per };
}
