// 문장 비교: 음성 인식 결과나 입력한 문장이 목표 문장과 얼마나 맞는지 단어 단위로 본다.
// 발음 자체(음소)를 채점하지는 않는다. 인식기가 알아들은 단어가 맞는지만 본다.

const CONTRACTIONS = {
  "i'm": "i am", "you're": "you are", "it's": "it is", "that's": "that is", "what's": "what is",
  "how's": "how is", "there's": "there is", "here's": "here is", "let's": "let us", "don't": "do not",
  "doesn't": "does not", "didn't": "did not", "can't": "can not", "cannot": "can not", "won't": "will not",
  "i'd": "i would", "i'll": "i will", "we're": "we are", "they're": "they are", "he's": "he is",
  "she's": "she is", "isn't": "is not", "aren't": "are not", "wasn't": "was not", "weren't": "were not",
  "i've": "i have", "you'll": "you will", "we'll": "we will", "you've": "you have", "who's": "who is",
  "where's": "where is", "o'clock": "oclock", "gonna": "going to", "wanna": "want to", "ok": "okay"
};

const NUMBERS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, hundred: 100
};

export function tokens(text) {
  const s = String(text || "").toLowerCase().replace(/[‘’`]/g, "'").replace(/(\d),(\d)/g, "$1$2");
  const out = [];
  for (const raw of s.split(/[^a-z0-9']+/)) {
    const w = raw.replace(/^'+|'+$/g, "");
    if (!w) continue;
    const expanded = CONTRACTIONS[w] || w;
    for (const part of expanded.split(" ")) {
      const p = part.replace(/'s$/, "").replace(/'/g, "");
      if (!p) continue;
      out.push(NUMBERS[p] !== undefined ? String(NUMBERS[p]) : p);
    }
  }
  return out;
}

function lcsMatches(a, b) {
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const hit = new Array(n).fill(false);
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { hit[i] = true; i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return { count: dp[0][0], hit };
}

// expected 문장의 원래 단어마다 맞았는지 표시하고, 0~1 점수를 돌려준다.
export function compare(expected, said) {
  const words = String(expected || "").trim().split(/\s+/).filter(Boolean);
  const owners = [];
  const exp = [];
  words.forEach((w, idx) => { for (const t of tokens(w)) { exp.push(t); owners.push(idx); } });
  const got = tokens(said);
  if (!exp.length) return { score: 0, words: [], missed: [] };
  const { count, hit } = lcsMatches(exp, got);
  const ok = words.map(() => true);
  hit.forEach((h, k) => { if (!h) ok[owners[k]] = false; });
  // 길게 말하거나 엉뚱한 단어가 많으면 살짝 깎는다 (F1 방식)
  const recall = count / exp.length;
  const precision = got.length ? count / got.length : 0;
  const score = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
  const list = words.map((w, i) => ({ w, ok: ok[i] }));
  return { score: Math.round(score * 100) / 100, recall, words: list, missed: list.filter(x => !x.ok).map(x => x.w) };
}

export const PASS = 0.7;

export function verdict(score) {
  if (score >= 0.9) return { label: "아주 좋아요", tone: "great" };
  if (score >= PASS) return { label: "통과! 조금만 더 다듬어요", tone: "good" };
  if (score >= 0.4) return { label: "거의 다 왔어요. 빨간 단어를 다시 들어 봐요", tone: "close" };
  return { label: "다시 들어 보고 천천히 말해 봐요", tone: "retry" };
}
