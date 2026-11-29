#!/usr/bin/env node
/* =========================================================
 * 票价覆盖率校验（发布前必跑）
 *
 * 用法：
 *   node scripts/tools/verify-prices.mjs            # 校验 archive 全部月份
 *   node scripts/tools/verify-prices.mjs 2026-12    # 只校验指定月
 *
 * 逻辑：对 archive 每条场次按 build-prices 的 4 级 key 回退
 * （日期|时间|影院|影厅|片名 → 日期|影院|影厅|片名 → 日期|影厅|片名 → 日期|片名，
 *   全部经 norm 归一化：去空白+小写）查 prices.js，统计有价/无价。
 * 有价数 + 无价数 = 存档总数；无价 > 0 时列出明细并 exit 1。
 * ========================================================= */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const onlyMonth = process.argv[2] || '';
const norm = s => String(s == null ? '' : s).replace(/\s+/g, '').trim().toLowerCase();

global.window = {};
const pricesSrc = fs.readFileSync(path.join(ROOT, 'prices.js'), 'utf8');
(0, eval)(pricesSrc);
const P = window.PRICES || {};
if (!Object.keys(P).length) { console.error('✗ prices.js 未加载或为空'); process.exit(1); }

const archDir = path.join(ROOT, 'archive');
const months = fs.readdirSync(archDir).filter(n => /\.json$/.test(n) && (!onlyMonth || n === onlyMonth + '.json'));
if (!months.length) { console.error('✗ 找到月份: ' + (onlyMonth || '(全部)')); process.exit(1); }

let total = 0, hit = 0;
const miss = [];
for (const f of months) {
  const j = JSON.parse(fs.readFileSync(path.join(archDir, f), 'utf8'));
  for (const r of (j.records || [])) {
    total++;
    const d = r.playTime.slice(0, 10), t = r.playTime.slice(11, 16);
    const keys = [
      `${d}|${t}|${r.cinema}|${r.hall}|${r.name}`,
      `${d}|${r.cinema}|${r.hall}|${r.name}`,
      `${d}|${r.hall}|${r.name}`,
      `${d}|${r.name}`
    ].map(norm);
    if (keys.some(k => P[k] != null)) hit++;
    else miss.push(`${d} ${t} ${r.cinema} ${r.hall} ${r.name}`);
  }
}
console.log(`${months.map(m => m.replace('.json', '')).join(',')} 存档 ${total} 场：有价=${hit} 无价=${miss.length}`);
if (miss.length) {
  console.error('✗ 无价明细（补录或确认 unknown 后重跑 build-prices）:');
  miss.forEach(m => console.error('  ' + m));
  process.exit(1);
}
console.log('✓ 覆盖率 100%');
