// 아이폰 오디오 세션 정리.
// 재생할 때는 "playback": 무음 스위치와 상관없이 미디어 볼륨으로 나온다.
// 마이크를 쓸 때만 "play-and-record"로 바꾸고, 끝나면 바로 "playback"으로 돌린다.
// 재생용으로 둔 채 음성 인식을 켜면 아이폰이 마이크를 제대로 못 열어 두 번째부터 못 알아듣는 일이 있었다.
let capturing = 0;
function set(type) {
  try { if (typeof navigator !== "undefined" && navigator.audioSession && navigator.audioSession.type !== type) navigator.audioSession.type = type; } catch {}
}
export function forPlayback() { if (!capturing) set("playback"); }
export function captureStart() { capturing++; set("play-and-record"); }
export function captureEnd() { capturing = Math.max(0, capturing - 1); if (!capturing) set("playback"); }
export function sessionType() { try { return (navigator.audioSession && navigator.audioSession.type) || "없음"; } catch { return "없음"; } }
