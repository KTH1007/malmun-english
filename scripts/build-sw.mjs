// sw.js 만들기: 앱 파일 목록과 내용 해시로 캐시 버전을 정한다.
// 콘텐츠나 코드를 바꾼 뒤 `node scripts/build-sw.mjs`를 돌리면, 설치된 앱에 "업데이트" 알림이 뜬다.
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { createHash } from "node:crypto";

const root = new URL("..", import.meta.url).pathname;
const include = ["index.html", "manifest.webmanifest", "css", "js", "content", "icons", "sfx", "audio/index.json"];
const files = [];
const walk = p => statSync(p).isDirectory() ? readdirSync(p).sort().forEach(n => walk(join(p, n))) : files.push(p);
include.forEach(n => walk(join(root, n)));
const rel = files.map(f => relative(root, f).split("\\").join("/"));
const hash = createHash("sha256");
files.forEach(f => hash.update(readFileSync(f)));
const version = hash.digest("hex").slice(0, 12);
const tpl = readFileSync(join(root, "scripts/sw.template.js"), "utf8");
writeFileSync(join(root, "sw.js"), tpl.replace("__VERSION__", version).replace("__FILES__", JSON.stringify(["./", ...rel], null, 0)));
console.log(`sw.js 버전 ${version}, 파일 ${rel.length}개`);
