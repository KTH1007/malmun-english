import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as P from "../js/core/progress.js";
import * as T from "../js/core/today.js";
import { ContentRepository } from "../js/core/content.js";

const root = new URL("../", import.meta.url);
const readJson = p => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const repo = () => new ContentRepository(async p => readJson(p));
const roleplays = readJson("content/packs/roleplays.json");

test("오늘의 학습: 3단계, 문장 3개씩, 같은 날은 같고 겹치지 않는다", async () => {
  const tr = await repo().track("opic-im3");
  const s = P.emptyState();
  const a = T.buildToday(tr, s, roleplays, "2026-12-15");
  const b = T.buildToday(tr, s, roleplays, "2026-12-15");
  assert.deepEqual(T.PARTS.map(p => p.key), ["make", "shadow", "talk"]);
  assert.equal(a.make.length, 3);
  assert.equal(a.shadow.length, 3);
  assert.ok(a.rp && a.rp.script.length > 0);
  assert.deepEqual(a, b);
  const all = [...a.make, ...a.shadow].map(x => x.en.toLowerCase());
  assert.equal(new Set(all).size, all.length);
  for (const x of [...a.make, ...a.shadow]) { assert.ok(x.en && x.ko); }
});

test("오늘의 학습: 처음에는 1과 문장에서, 진도가 나가면 최근 과 문장을 먼저 쓴다", async () => {
  const tr = await repo().track("opic-im3");
  const s = P.emptyState();
  const first = tr.unitsById[tr.order[0]];
  const firstEn = new Set([...first.patterns.map(p => p.en), ...first.dialog.map(l => l[1])]);
  const a = T.buildToday(tr, s, roleplays, "2026-12-15");
  for (const x of [...a.make, ...a.shadow]) assert.ok(firstEn.has(x.en), x.en);
  for (const id of tr.order.slice(0, 5)) { P.unitRec(s, id).done = true; }
  const recent = T.sourceUnits(tr, s).slice(0, 2).map(u => u.id);
  assert.deepEqual(recent, [tr.order[5], tr.order[4]]);
  const pats = new Set(recent.flatMap(id => tr.unitsById[id].patterns.map(p => p.en)));
  const b = T.buildToday(tr, s, roleplays, "2026-12-15");
  for (const x of b.make) assert.ok(pats.has(x.en), x.en);
});

test("오늘의 학습: 날이 바뀌면 롤플레이가 돌아가고, 끝낸 날 표시", async () => {
  const tr = await repo().track("opic-im3");
  const s = P.emptyState();
  const r1 = T.buildToday(tr, s, roleplays, "2026-12-15").rp.id;
  const r2 = T.buildToday(tr, s, roleplays, "2026-12-16").rp.id;
  assert.notEqual(r1, r2);
  assert.equal(T.doneToday(s, "2026-12-15"), false);
  s.stats.todayLast = "2026-12-15";
  assert.equal(T.doneToday(s, "2026-12-15"), true);
  assert.equal(T.doneToday(s, "2026-12-16"), false);
  assert.equal(T.buildToday(tr, s, { items: [] }, "2026-12-15").rp, null);
});

test("수업 단계 순서: 말하기 시험 다음에 대화하기, 마지막은 내 이야기", () => {
  assert.deepEqual(P.STEPS.map(x => x.key), ["words", "patterns", "shadow", "quiz", "role", "answer"]);
  assert.deepEqual(P.STEPS.map(x => x.label).slice(-2), ["대화하기", "내 이야기"]);
});
