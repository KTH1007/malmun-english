// 매일 학습 알림.
// 안드로이드 크롬에 설치한 앱: 주기적 백그라운드 동기화로 하루 한 번쯤 알림 (정확한 시각은 폰이 정한다).
// 아이폰과 그 밖의 경우: 서버 없이 정해진 시각 알림은 불가능해서, 매일 반복 캘린더 일정(.ics)을 대신 만든다.
import { env } from "./env.js";

export class Notifier {
  constructor(swReg) { this.reg = swReg || null; }
  status() {
    if (env.artifact) return { mode: "none", why: "Claude 페이지 안에서는 알림을 보낼 수 없어요. 설치한 앱에서 켜 주세요." };
    if (this.reg && "periodicSync" in this.reg && "Notification" in window) {
      if (!env.standalone) return { mode: "install-first", why: "홈 화면에 설치한 앱에서 알림을 켤 수 있어요." };
      return { mode: "periodic", why: "하루 한 번쯤 오늘의 수업을 알려 드려요. 정확한 시각은 폰이 배터리 상황에 맞춰 정해요." };
    }
    return { mode: "calendar", why: env.ios ? "아이폰 웹앱은 서버 없이 정해진 시각 알림을 보낼 수 없어서, 매일 반복 캘린더 알림으로 대신해요." : "이 브라우저는 백그라운드 알림을 지원하지 않아서, 매일 반복 캘린더 알림으로 대신해요." };
  }
  async enablePeriodic(payload) {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return { ok: false, why: "알림 권한이 허용되지 않았어요." };
    try {
      const st = await navigator.permissions.query({ name: "periodic-background-sync" });
      if (st.state !== "granted") return { ok: false, why: "폰이 이 앱의 백그라운드 실행을 아직 허용하지 않았어요. 앱을 며칠 자주 쓰면 허용되는 경우가 많아요." };
    } catch {}
    await this.reg.periodicSync.register("malmun-daily", { minInterval: 12 * 60 * 60 * 1000 });
    this.updatePayload(payload);
    return { ok: true };
  }
  async disablePeriodic() { try { await this.reg.periodicSync.unregister("malmun-daily"); } catch {} }
  // 서비스 워커가 알림에 쓸 오늘의 수업 정보
  async updatePayload(payload) {
    if (!("caches" in window)) return;
    try { const c = await caches.open("malmun-meta"); await c.put("/__daily.json", new Response(JSON.stringify(payload), { headers: { "content-type": "application/json" } })); } catch {}
  }
  icsFile(time = "20:00", url = location.href.split("#")[0]) {
    const [h, m] = time.split(":").map(n => String(n).padStart(2, "0"));
    const d = new Date(); const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//malmun//daily//KO", "BEGIN:VEVENT",
      `UID:malmun-daily-${Date.now()}@malmun`, `DTSTAMP:${ymd}T000000Z`, `DTSTART:${ymd}T${h}${m}00`, `DURATION:PT10M`,
      "RRULE:FREQ=DAILY", "SUMMARY:말문 영어 오늘의 수업", `DESCRIPTION:10분만 말해 봐요. ${url}`, `URL:${url}`,
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:말문 영어 오늘의 수업", "TRIGGER:PT0M", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    return new Blob([ics], { type: "text/calendar" });
  }
}
