// 미리 만든 음성 파일 이름 계산. scripts/audio_texts.py의 file_of와 같아야 한다.
export function audioKey(text) { return String(text).trim().replace(/\s+/g, " ").toLowerCase(); }
function fnv(t, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
export function audioFile(text) {
  const k = audioKey(text);
  return fnv(k, 0x811C9DC5).toString(16).padStart(8, "0") + fnv(k, 0x050C5D1F).toString(16).padStart(8, "0");
}
