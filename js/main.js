import { App } from "./app.js";
const app = new App(document.getElementById("app"));
window.__malmun = app; // 테스트와 문제 확인용
app.boot();
