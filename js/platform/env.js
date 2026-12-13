// 실행 환경 판별과 Claude 기능 불러오기.
// 같은 코드가 두 곳에서 돈다: Claude 페이지(아티팩트) 안, 그리고 폰에 설치하는 웹앱(PWA).

export const env = {
  inFrame: (() => { try { return window.self !== window.top; } catch { return true; } })(),
  hasClaude: typeof window.claude === "object" && window.claude && typeof window.claude.use === "function",
  standalone: (() => { try { return matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; } catch { return false; } })(),
  ios: /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
  android: /Android/.test(navigator.userAgent),
  secure: window.isSecureContext === true
};
env.artifact = env.hasClaude || env.inFrame;
env.canSw = !env.inFrame && env.secure && "serviceWorker" in navigator;

const caps = new Map();
// claude.use는 응답이 늦으면 오래 걸릴 수 있어 시간 제한을 둔다. 늦게 오면 그때 켠다.
export function capability(name, timeoutMs = 8000) {
  if (!env.hasClaude) return Promise.resolve(null);
  if (!caps.has(name)) {
    const p = Promise.resolve().then(() => window.claude.use(name)).catch(() => null);
    caps.set(name, { promise: p, value: undefined });
    p.then(v => { caps.get(name).value = v; });
  }
  const c = caps.get(name);
  return Promise.race([c.promise, new Promise(r => setTimeout(() => r(c.value === undefined ? null : c.value), timeoutMs))]);
}
// 이미 받아 둔 기능 (클릭 직후 동기로 써야 하는 받아쓰기용)
export function capabilityNow(name) {
  const c = caps.get(name);
  return c ? c.value || null : null;
}
