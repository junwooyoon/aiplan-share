// The budget's four tables add themselves up (2026-11-15, 사용자: 합계는 마지막 줄에 따로 계산되어야 한다). Shared by the
// result window (live, as the participant types) and the server (on what the agent writes). No DOM here.
//   학생인건비          | 성명 | 과정 | 월 급여(만 원) | 집행 시기 | 합계(만 원) | 집행액(만 원) |
//                       a row's 합계 = 월 급여 × months; its 집행액 = 월 급여 × the months paid by the virtual day
//   연구활동비 and the others  | 비목 | 금액(만 원) | 집행액(만 원) | 집행 목적 | 집행 예정 시기 | 집행 시기 |
//                       one row is one spending (a trip, a workshop, a part): 집행 예정 시기 is the month planned, 집행 시기
//                       the day it was spent, there in the 결산안 only (2026-11-16, 11/15 논의: 예산안은 월로만, 집행할 때는
//                       카드 긁히듯 날짜까지)
// The last row is "합계": the budget column (합계 or 금액) and the 집행액 column summed. The 예산안 has no 집행액 column;
// it comes once the budget is done and the money is being spent, and turns the 예산안 into the 결산안 little by little
// (2026-11-15, 사용자: 처음 예산안 작성할 때는 집행액 없고, 예산안을 다 완료하고 일을 진행할 때 집행액 열 추가).

// "2,000", "250만", "250 만 원" -> number; "" or "미정" -> null
export function num(text) {
  const t = String(text ?? '').replace(/[,\s]/g, '').replace(/만원|천원|만|원/g, '');
  const m = /^-?\d+(\.\d+)?/.exec(t);
  return m ? Number(m[0]) : null;
}
export const fmt = n => (Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 1 }) : '');
// "2027.02~2027.07" (also "2027-02 ~ 2027-7", "27.02~27.07", "2027.03") -> the months it covers, inclusive
export function months(text) {
  const parts = [...String(text ?? '').matchAll(/(\d{2,4})\s*[.\-/년]\s*(\d{1,2})/g)].map(m => { let y = Number(m[1]); if (y < 100) y += 2000; return y * 12 + Number(m[2]) - 1; });
  if (!parts.length || parts.some(p => !Number.isFinite(p))) return null;
  const n = (parts.length > 1 ? parts[1] : parts[0]) - parts[0] + 1;
  return n >= 1 && n <= 120 ? n : null;
}
const squash = s => String(s ?? '').replace(/\s/g, '');
// the months of a span already paid by `today` ('YYYY-MM-DD'): a month is paid once it is over (paid at its end)
export function monthsPaid(text, today) {
  const span = [...String(text ?? '').matchAll(/(\d{2,4})\s*[.\-/년]\s*(\d{1,2})/g)].map(m => { let y = Number(m[1]); if (y < 100) y += 2000; return y * 12 + Number(m[2]) - 1; });
  const t = /^(\d{4})-(\d{2})-\d{2}$/.exec(today || '');
  if (!span.length || !t) return null;
  const start = span[0], end = span.length > 1 ? span[1] : span[0], before = Number(t[1]) * 12 + Number(t[2]) - 1 - 1;   // the last month that is over
  return Math.max(0, Math.min(end, before) - start + 1);
}
// which kind of budget table, by its header row: 'people', 'items' or null (not a budget table)
export function tableKind(header) {
  const h = (header || []).map(squash);
  if (h.some(c => c.startsWith('월급여')) && h.some(c => c.startsWith('합계'))) return 'people';
  if (h.some(c => c.startsWith('금액'))) return 'items';
  return null;
}
const isSum = row => squash(row?.[0]) === '합계';
// the columns the table works out itself: [{ col, rows: 'body' | 'sum' }]
export function computedColumns(header) {
  const h = (header || []).map(squash), kind = tableKind(header);
  const spent = h.findIndex(c => c.startsWith('집행액'));
  if (kind === 'people') return { kind, pay: h.findIndex(c => c.startsWith('월급여')), when: h.findIndex(c => c.startsWith('집행시기')), total: h.findIndex(c => c.startsWith('합계')), spent };
  if (kind === 'items') return { kind, total: h.findIndex(c => c.startsWith('금액')), spent };
  return null;
}
// rows (the header first) -> the same rows with the totals worked out and a 합계 row at the end; today: the virtual day
// (a person's 집행액 is worked out from it; without it, it stays as written)
export function computeTable(rows, { today = null } = {}) {
  const out = rows.map(r => [...r]), cols = computedColumns(out[0]);
  if (!cols || cols.total < 0) return out;
  const width = out[0].length;
  for (const r of out) while (r.length < width) r.push('');
  let sumAt = out.findIndex((r, i) => i > 0 && isSum(r));
  if (sumAt < 0) { out.push(['합계', ...Array(width - 1).fill('')]); sumAt = out.length - 1; }
  else if (sumAt !== out.length - 1) { const [row] = out.splice(sumAt, 1); out.push(row); sumAt = out.length - 1; }
  let total = 0, any = false, spent = 0, anySpent = false;
  for (let i = 1; i < sumAt; i++) {
    const r = out[i];
    if (cols.kind === 'people' && cols.pay >= 0 && cols.when >= 0) {
      const pay = num(r[cols.pay]), m = months(r[cols.when]);
      if (pay !== null && m !== null) r[cols.total] = fmt(pay * m);
      const paid = monthsPaid(r[cols.when], today);
      if (cols.spent >= 0 && pay !== null && paid !== null) r[cols.spent] = paid ? fmt(pay * paid) : '';
    }
    const v = num(r[cols.total]);
    if (v !== null) { total += v; any = true; }
    const s = cols.spent >= 0 ? num(r[cols.spent]) : null;
    if (s !== null) { spent += s; anySpent = true; }
  }
  out[sumAt][0] = '합계';
  out[sumAt][cols.total] = any ? fmt(total) : '';
  if (cols.spent >= 0) out[sumAt][cols.spent] = anySpent ? fmt(spent) : '';
  return out;
}
// each budget table of a markdown text through fn(rows) -> rows (rows: the header first)
function mapTables(md, fn) {
  const lines = String(md || '').split('\n'), out = [];
  for (let i = 0; i < lines.length;) {
    if (!lines[i].trim().startsWith('|')) { out.push(lines[i]); i++; continue; }
    const block = [];
    while (i < lines.length && lines[i].trim().startsWith('|')) block.push(lines[i++].trim());
    const cells = l => l.replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
    const rows = block.map(cells).filter(r => !r.every(c => /^:?-{2,}:?$/.test(c)));
    if (!rows.length || !tableKind(rows[0])) { out.push(...block); continue; }
    const done = fn(rows);
    done.forEach((r, k) => { out.push(`| ${r.join(' | ')} |`); if (k === 0) out.push(`|${r.map(() => '---').join('|')}|`); });
  }
  return out.join('\n');
}
// every budget table in a markdown text, added up (today: the virtual day, for the people's 집행액)
export const fixBudgetMarkdown = (md, today = null) => mapTables(md, rows => computeTable(rows, { today }));
// the 집행액 column in (on) or out: it goes right after the budget column (합계 or 금액); in the other tables a 집행 시기
// column (the day it was spent) goes last with it. An older table whose month column was named 집행 시기 has it renamed
// 집행 예정 시기 first.
export function setSpentColumn(md, on) {
  return mapTables(md, rows => {
    const cols = computedColumns(rows[0]);
    if (!cols || cols.total < 0) return rows;
    let out = rows.map(r => [...r]);
    if (cols.kind === 'items') {
      const h = out[0].map(squash);
      if (!h.some(c => c.startsWith('집행예정시기'))) { const k = h.findIndex(c => c.startsWith('집행시기')); if (k >= 0) out[0][k] = '집행 예정 시기'; }
      const day = out[0].map(squash).findIndex(c => c.startsWith('집행시기'));
      if (on && day < 0) out = out.map((r, i) => [...r, i === 0 ? '집행 시기' : '']);
      if (!on && day >= 0) out = out.map(r => r.filter((_, k) => k !== day));
    }
    const spent = computedColumns(out[0]).spent;
    if (on && spent < 0) out = out.map((r, i) => { const x = [...r]; x.splice(cols.total + 1, 0, i === 0 ? '집행액(만 원)' : ''); return x; });
    if (!on && spent >= 0) out = out.map(r => r.filter((_, k) => k !== spent));
    return out;
  });
}
// what a page's budget tables come to: { budget, spent, spending (a 집행액 column is there), tables }
export function pageMoney(md, today = null) {
  const out = { budget: 0, spent: 0, spending: false, tables: 0 };
  mapTables(md, rows => {
    const done = computeTable(rows, { today }), cols = computedColumns(done[0]), sum = done.at(-1);
    out.tables++; out.budget += num(sum[cols.total]) || 0;
    if (cols.spent >= 0) { out.spending = true; out.spent += num(sum[cols.spent]) || 0; }
    return done;
  });
  return out;
}
// Each team's tables come to its share (2026-11-15, 사용자: 예산 특성상 한 곳이 줄면 다른 곳이 늘어 전체 합계는 알아서 맞춘다).
// What is over or under is taken from, or given to, the rows of 연구활동비, 연구시설·장비비 and 연구재료비 in proportion to
// their amounts, leaving out the rows in keep (lines the participant wrote; spaces do not count) and the people's pay.
// -> the markdown, added up again, or as it was when there is nothing to move
export function balanceBudget(md, target, keep = new Set(), today = null) {
  const now = pageMoney(md, today).budget, diff = now - target;
  if (!Number.isFinite(target) || !diff) return md;
  const norm = l => String(l).trim().replace(/\s+/g, ' ');
  const rows = [];   // [{ table, row, amount }] the rows that may move
  const tables = [];
  mapTables(md, r => { tables.push(r); return r; });
  tables.forEach((t, ti) => {
    const cols = computedColumns(t[0]);
    if (cols?.kind !== 'items') return;
    t.forEach((r, ri) => {
      if (ri === 0 || String(r[0]).replace(/\s/g, '') === '합계') return;
      const amount = num(r[cols.total]);
      if (amount === null || amount <= 0 || keep.has(norm(`| ${r.join(' | ')} |`))) return;
      rows.push({ ti, ri, col: cols.total, amount });
    });
  });
  const pool = rows.reduce((a, x) => a + x.amount, 0);
  if (!rows.length || pool - diff < 0) return md;
  let left = diff;
  rows.forEach(x => { const cut = Math.round((diff * x.amount) / pool); x.next = Math.max(0, x.amount - cut); left -= x.amount - x.next; });
  if (left) { const big = rows.reduce((a, x) => (x.next > a.next ? x : a)); big.next = Math.max(0, big.next - left); }
  rows.forEach(x => { tables[x.ti][x.ri][x.col] = fmt(x.next); });
  let k = 0;
  return fixBudgetMarkdown(mapTables(md, () => tables[k++]), today);
}
