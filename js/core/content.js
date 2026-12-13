// 콘텐츠 저장소: index.json -> 코스(track) -> 단계별 팩(pack) 순서로 읽는다.
// 새 과는 팩 파일에, 새 단계는 코스 파일에, 새 코스는 index.json에 한 줄 추가하면 된다.

export class ContentRepository {
  constructor(fetchJson) {
    this.fetchJson = fetchJson; // (path) => Promise<object>
    this.cache = new Map();
  }
  async load(path) {
    if (!this.cache.has(path)) this.cache.set(path, this.fetchJson(path).catch(e => { this.cache.delete(path); throw e; }));
    return this.cache.get(path);
  }
  index() { return this.load("content/index.json"); }

  async track(trackId) {
    const idx = await this.index();
    const open = idx.tracks.filter(t => t.status === "open");
    const meta = open.find(t => t.id === trackId) || open.find(t => t.id === idx.defaultTrack) || open[0];
    const track = await this.load(`content/${meta.file}`);
    const packs = await Promise.all(track.stages.map(st => this.load(`content/${st.pack}`)));
    const unitsById = {};
    const stages = track.stages.map((st, i) => {
      const units = packs[i].units;
      units.forEach(u => { unitsById[u.id] = { ...u, stageId: st.id }; });
      return { ...st, unitIds: units.map(u => u.id) };
    });
    const order = stages.flatMap(s => s.unitIds);
    const allWords = Object.values(unitsById).flatMap(u => u.words);
    return { id: track.id, title: track.title, level: track.level, target: meta.target || track.level, stages, order, unitsById, allWords, contentVersion: idx.contentVersion };
  }
  async extra(name) {
    const idx = await this.index();
    const p = idx.extras && idx.extras[name];
    return p ? this.load(`content/${p}`) : null;
  }
}

// 콘텐츠 검사: 빠진 필드, 중복 id, 깨진 참조를 찾는다. 오류 문자열 목록을 돌려준다.
export function validateUnit(u, where) {
  const errs = [];
  const need = (cond, msg) => { if (!cond) errs.push(`${where} ${u && u.id}: ${msg}`); };
  need(u && typeof u.id === "string" && /^[a-z0-9-]+$/.test(u.id), "id 형식");
  need(u.title, "title 없음");
  need(Array.isArray(u.words) && u.words.length >= 5, "words 5개 이상 필요");
  (u.words || []).forEach((w, i) => need(Array.isArray(w) && w[0] && w[1], `words[${i}] 형식`));
  need(Array.isArray(u.patterns) && u.patterns.length >= 3, "patterns 3개 이상 필요");
  (u.patterns || []).forEach((p, i) => need(p.en && p.ko, `patterns[${i}] en/ko`));
  need(Array.isArray(u.dialog) && u.dialog.length >= 4, "dialog 4줄 이상 필요");
  (u.dialog || []).forEach((l, i) => need(Array.isArray(l) && (l[0] === "A" || l[0] === "B") && l[1] && l[2], `dialog[${i}] 형식`));
  need((u.dialog || []).some(l => l[0] === "B"), "학습자(B) 대사가 없음");
  need(u.task && u.task.q && u.task.template && u.task.sample, "task 필드");
  if (u.task && u.task.template) need(/\{[^}]+\}/.test(u.task.template), "template 빈칸 없음");
  const ws = new Set();
  (u.words || []).forEach(w => { need(!ws.has(w[0]), `단어 중복 ${w[0]}`); ws.add(w[0]); });
  return errs;
}

export function validateAll({ index, tracks, packs, extras }) {
  const errs = [];
  const unitPack = new Map(); // 과 id -> 처음 나온 팩 (팩은 여러 코스가 같이 쓸 수 있다)
  const checkedPacks = new Set();
  for (const t of index.tracks) {
    if (t.status !== "open") continue;
    const tr = tracks[t.file];
    if (!tr) { errs.push(`코스 파일 없음: ${t.file}`); continue; }
    if (tr.id !== t.id) errs.push(`코스 id 불일치: ${t.id} != ${tr.id}`);
    if (t.requires && !index.tracks.some(x => x.id === t.requires)) errs.push(`없는 선행 코스: ${t.requires}`);
    const stageIds = new Set();
    const inTrack = new Set();
    for (const st of tr.stages) {
      if (stageIds.has(st.id)) errs.push(`${t.id} 단계 id 중복: ${st.id}`);
      stageIds.add(st.id);
      const pk = packs[st.pack];
      if (!pk) { errs.push(`팩 파일 없음: ${st.pack}`); continue; }
      if (!pk.units.length) errs.push(`빈 팩: ${st.pack}`);
      for (const u of pk.units) {
        if (inTrack.has(u.id)) errs.push(`${t.id} 안에서 과 id 중복: ${u.id}`);
        inTrack.add(u.id);
        if (unitPack.has(u.id) && unitPack.get(u.id) !== st.pack) errs.push(`과 id가 두 팩에 있음: ${u.id}`);
        unitPack.set(u.id, st.pack);
        if (!checkedPacks.has(st.pack)) errs.push(...validateUnit(u, st.pack));
      }
      checkedPacks.add(st.pack);
    }
  }
  if (extras.roleplays) extras.roleplays.items.forEach(r => { if (!r.id || !r.title || !r.script || !r.script.length) errs.push(`롤플레이 형식: ${r.id}`); });
  if (extras.daily) extras.daily.items.forEach((d, i) => { if (!d.en || !d.ko || !Array.isArray(d.dialog)) errs.push(`오늘의 표현 ${i}`); });
  if (extras.mock) {
    const slots = extras.mock.sets.map(s => s.slot);
    for (const need of ["intro", "survey", "unexpected", "roleplay", "advanced", "advanced-hard"]) if (!slots.includes(need)) errs.push(`모의고사 슬롯 없음: ${need}`);
  }
  return errs;
}
