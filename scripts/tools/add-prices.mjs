#!/usr/bin/env node
/* =========================================================
 * 票价批量写入（只增不减 + 强校验）
 *
 * 用法：
 *   node scripts/tools/add-prices.mjs <data.json>
 *
 * data.json 格式：
 *   { "source": "<台账 source 字段，整批共用>",
 *     "verifiedAt": "YYYY-MM-DD",
 *     "rows": [ ["YYYY-MM-DD","HH:MM","<影院>","<影厅>", <价格元>], ... ] }
 *
 * 行为：
 *   1. key = 日期|时间|影院|影厅，自动从 archive/*.json 取站内片名
 *      （archive 查不到再查 extra-schedule.js 的 2027-01 等延伸场次）
 *   2. key 已存在 -> 跳过（只增不减）
 *   3. key 查无场次 -> 报错退出（unmatched 必须为 0，防错位转录）
 *   4. 与已有条目价格冲突 -> 报错退出（价格矛盾必须人工裁决）
 *   5. 按 date|time|cinema|hall 排序写回
 *
 * 写入后必须跑：node scripts/build-prices.mjs 重建 prices.js
 * ========================================================= */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const dataFile = process.argv[2];
if (!dataFile) { console.error('用法: node scripts/tools/add-prices.mjs <data.json>'); process.exit(1); }

const data = JSON.parse(fs.readFileSync(dataFile, 'utf8').replace(/^\uFEFF/, ''));
if (!Array.isArray(data.rows) || !data.rows.length) { console.error('data.json 缺少 rows 数组'); process.exit(1); }
if (!data.source) { console.error('data.json 缺少 source'); process.exit(1); }
const verifiedAt = data.verifiedAt || new Date().toISOString().slice(0, 10);

// ---- 站内场次索引：key -> name（archive 全部月份 + extra-schedule 延伸场次）----
const idx = new Map();
const archDir = path.join(ROOT, 'archive');
for (const f of fs.readdirSync(archDir).filter(n => /\.json$/.test(n))) {
  const j = JSON.parse(fs.readFileSync(path.join(archDir, f), 'utf8'));
  for (const r of (j.records || [])) {
    const d = r.playTime.slice(0, 10), t = r.playTime.slice(11, 16);
    idx.set(`${d}|${t}|${r.cinema}|${r.hall}`, r.name);
  }
}
const extraSrc = fs.readFileSync(path.join(ROOT, 'extra-schedule.js'), 'utf8');
for (const m of extraSrc.matchAll(/\{ d: '([\d-]+)', t: '([\d:]+)', hall: '([^']+)', title: '([^']+)'[^}]*\}/g)) {
  const k = `${m[1]}|${m[2]}|江南分馆影院|${m[3]}`;
  if (!idx.has(k)) idx.set(k, m[4]);
}

// ---- 台账 ----
const ledgerPath = path.join(ROOT, 'scripts', 'price-ledger.json');
const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8').replace(/^\uFEFF/, ''));
const byKey = new Map(ledger.entries.map(e => [`${e.date}|${e.time}|${e.cinema}|${e.hall}`, e]));
const before = ledger.entries.length;

let added = 0, skipped = 0;
const unmatched = [], conflicts = [];
for (const row of data.rows) {
  const [date, time, cinema, hall, price] = row;
  const key = `${date}|${time}|${cinema}|${hall}`;
  if (byKey.has(key)) {
    const old = byKey.get(key);
    if (old.price !== price) conflicts.push(`${key} 台账=${old.price} 新=${price}`);
    else skipped++;
    continue;
  }
  const name = idx.get(key);
  if (!name) { unmatched.push(key); continue; }
  const entry = { date, time, cinema, hall, name, price, source: data.source, verifiedAt };
  ledger.entries.push(entry);
  byKey.set(key, entry);
  added++;
}

if (unmatched.length) {
  console.error('✗ 站内存档查无此场（转录日期/时间/厅号错位？）：');
  unmatched.forEach(k => console.error('  ' + k));
}
if (conflicts.length) {
  console.error('✗ 与已有条目价格冲突（须人工裁决，禁止静默覆盖）：');
  conflicts.forEach(k => console.error('  ' + k));
}
if (unmatched.length || conflicts.length) process.exit(1);

ledger.entries.sort((a, b) => (a.date + a.time + a.cinema + a.hall).localeCompare(b.date + b.time + b.cinema + b.hall));
fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2), 'utf8');
console.log(`✓ rows=${data.rows.length} 新增=${added} 已有跳过=${skipped} 台账 ${before} -> ${ledger.entries.length}`);
