// The result document's text as the page draws it, shared by the result window (/result) and the replay pages.
// The text is a small markdown: "## 절", "- 불렛" (two spaces a level), "| 표 |" rows, plain lines.
// A budget table (experiment/public/budget-math.js) works out its own totals: the 합계 row at the bottom (its label
// spread over the empty cells before the total, gray, as in the budget form the user showed) and a person's 합계.
import { computedColumns, computeTable, num, fmt } from './budget-math.js?v=mx2h000w';
export const el = (tag, text) => { const e = document.createElement(tag); if (text) e.textContent = text; else if (['LI', 'TD', 'TH', 'P'].includes(tag.toUpperCase())) e.append(document.createElement('br')); return e; };
export function renderDoc(md, { today } = {}) {
  const frag = document.createDocumentFragment();
  let lists = [], table = null;
  for (const raw of String(md || '').split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) { lists = []; table = null; continue; }
    const h = /^#{1,6}\s+(.*)$/.exec(line.trim());
    if (h) { lists = []; table = null; frag.append(el('h2', h[1])); continue; }
    if (line.trim().startsWith('|')) {
      lists = [];
      const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
      if (cells.every(c => /^:?-{2,}:?$/.test(c))) continue;
      if (!table) { table = el('table'); frag.append(table); }
      const tr = table.insertRow(), head = table.rows.length === 1;
      for (const c of cells) tr.append(el(head ? 'th' : 'td', c));
      continue;
    }
    const b = /^(\s*)-\s?(.*)$/.exec(line);
    if (b) {
      table = null;
      const depth = Math.min(2, Math.floor(b[1].length / 2)), li = el('li', b[2]);
      while (lists.length && lists.at(-1).depth > depth) lists.pop();
      if (!lists.length) { const ul = el('ul'); frag.append(ul); lists.push({ ul, depth: 0 }); }
      while (lists.at(-1).depth < depth) {
        const parent = lists.at(-1).ul.lastElementChild; if (!parent) break;
        const ul = el('ul'); parent.append(ul); lists.push({ ul, depth: lists.at(-1).depth + 1 });
      }
      lists.at(-1).ul.append(li);
      continue;
    }
    lists = []; table = null; frag.append(el('p', line.trim()));
  }
  frag.querySelectorAll('table').forEach(t => decorateTable(t, { today }));
  return frag;
}
const LIST = new Set(['UL', 'OL']);
export function textOf(node) {
  let t = '';
  for (const n of node.childNodes) {
    if (n.nodeType === 3) t += n.nodeValue;
    else if (n.nodeType === 1 && !LIST.has(n.tagName)) t += n.tagName === 'BR' ? ' ' : textOf(n);
  }
  return t.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
}
export function serializeDoc(root) {
  const out = [];
  const list = (ul, depth) => {
    for (const c of ul.children) {
      if (c.tagName === 'LI') { out.push(`${'  '.repeat(Math.min(2, depth))}- ${textOf(c)}`); for (const s of c.children) if (LIST.has(s.tagName)) list(s, depth + 1); }
      else if (LIST.has(c.tagName)) list(c, depth + 1);   // Chrome's indent puts the inner list beside the item
    }
  };
  const block = n => {
    if (n.nodeType === 3) { const t = n.nodeValue.trim(); if (t) out.push(t); return; }
    if (n.nodeType !== 1 || n.tagName === 'BR' || n.classList?.contains('budget-sum')) return;   // the summary is worked out, not written
    if (/^H[1-6]$/.test(n.tagName)) { const t = textOf(n); if (t) { if (out.length) out.push(''); out.push(`## ${t}`); } return; }
    if (LIST.has(n.tagName)) return list(n, 0);
    if (n.tagName === 'TABLE') {
      [...n.rows].forEach((r, i) => { const cells = rowTexts(r); out.push(`| ${cells.map(c => c.replace(/\|/g, '/')).join(' | ')} |`); if (i === 0) out.push(`|${cells.map(() => '---').join('|')}|`); });
      return;
    }
    // a paragraph, unless the browser wrapped blocks in it
    if ([...n.children].some(c => /^(H[1-6]|UL|OL|TABLE|DIV|P)$/.test(c.tagName))) { for (const c of n.childNodes) block(c); return; }
    const t = textOf(n); if (t) out.push(t);
  };
  for (const n of root.childNodes) block(n);
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}


// ---- budget tables ----
// a row's cells by column (a cell spread over several columns stands in each of them)
export function rowCells(row) { const out = []; for (const c of row.cells) for (let k = 0; k < (c.colSpan || 1); k++) out.push(c); return out; }
// a row's texts by column: a spread cell's text in its first column, nothing in the others
export function rowTexts(row) { const out = []; for (const c of row.cells) { out.push(textOf(c)); for (let k = 1; k < (c.colSpan || 1); k++) out.push(''); } return out; }
const isSumRow = row => textOf(row.cells[0] || document.createElement('td')).replace(/\s/g, '') === '합계';
// marks what the table works out itself (not typed: a person's 합계 and 집행액, the 합계 row) and adds up; safe to call
// again. today: the virtual day (kept on the table, so a later recompute uses it too)
export function decorateTable(table, { today } = {}) {
  if (!table.rows.length) return;
  if (today) table.dataset.today = today;
  const head = rowTexts(table.rows[0]), cols = computedColumns(head);
  if (!cols || cols.total < 0) return;
  table.classList.add('budget');
  const width = head.length;
  if (!isSumRow(table.rows[table.rows.length - 1]) || table.rows.length < 2) {
    const tr = table.insertRow(); for (let k = 0; k < width; k++) tr.append(el('td', k === 0 ? '합계' : ''));
  }
  const calcCols = cols.kind === 'people' ? [cols.total, cols.spent].filter(k => k >= 0) : [];
  for (let i = 1; i < table.rows.length; i++) {
    const row = table.rows[i], sum = isSumRow(row);
    row.classList.toggle('sum', sum);
    if (sum) {
      // the label spreads over the empty cells before the first total, once
      if (row.cells.length === width && cols.total > 1) {
        const free = rowTexts(row).slice(1, cols.total).every(t => !t);
        if (free) { for (let k = cols.total - 1; k >= 1; k--) row.deleteCell(k); row.cells[0].colSpan = cols.total; }
      }
      for (const c of row.cells) c.contentEditable = 'false';
      continue;
    }
    while (rowCells(row).length < width) row.append(el('td'));
    rowCells(row).forEach((c, k) => { const calc = calcCols.includes(k); c.classList.toggle('calc', calc); if (calc) c.contentEditable = 'false'; else c.removeAttribute('contenteditable'); });
  }
  recomputeTable(table);
}
// the totals again, from what is in the table now; a 집행액 over its budget turns orange
export function recomputeTable(table) {
  const head = rowTexts(table.rows[0]), cols = computedColumns(head);
  if (!cols || cols.total < 0) return;
  const rows = [...table.rows].map(rowTexts), done = computeTable(rows, { today: table.dataset.today || null }), last = table.rows.length - 1;
  const write = (cell, want) => { if (!cell) return; if (textOf(cell) !== want) cell.textContent = want; if (!want && !cell.firstChild) cell.append(document.createElement('br')); };
  for (let i = 1; i <= last; i++) {
    const cells = rowCells(table.rows[i]);
    if (i === last || cols.kind === 'people') { write(cells[cols.total], done[i]?.[cols.total] ?? ''); if (cols.spent >= 0) write(cells[cols.spent], done[i]?.[cols.spent] ?? ''); }
    if (cols.spent >= 0) { const budget = num(done[i]?.[cols.total]), spent = num(done[i]?.[cols.spent]); cells[cols.spent]?.classList.toggle('over', budget !== null && spent !== null && spent > budget); }
  }
}

// ---- the budget's summary, on top of the page ----
// What each of the four tables comes to and their total, worked out from the tables below whenever they change
// (2026-11-15, 사용자: 예산 총합을 문서 가장 위에, 계산 기능으로 밑의 표를 바꾸면 자동으로; 같은 날: 콜아웃과 위쪽 배정액은 빼고
// 아래 표와 같은 양식으로). It is part of the page as shown, never of the text (serializeDoc leaves it out).
const escHtml = t => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function budgetSummary(root) {
  const sections = [];
  let current = null;
  for (const el of root.children) {
    if (el.classList?.contains('budget-sum')) continue;
    if (el.tagName === 'H2') current = { name: textOf(el), budget: 0, spent: 0, spending: false };
    else if (el.tagName === 'TABLE' && el.classList.contains('budget') && current) {
      const cols = computedColumns(rowTexts(el.rows[0])), sum = rowTexts(el.rows[el.rows.length - 1]);
      current.budget += num(sum[cols.total]) || 0;
      if (cols.spent >= 0) { current.spending = true; current.spent += num(sum[cols.spent]) || 0; }
      if (!sections.includes(current)) sections.push(current);
    }
  }
  let box = root.querySelector(':scope > .budget-sum');
  if (!sections.length) { box?.remove(); return null; }
  const total = sections.reduce((a, x) => a + x.budget, 0), spent = sections.reduce((a, x) => a + x.spent, 0), spending = sections.some(x => x.spending);
  // the same form as the tables below: 비목, 금액 (and 집행액 once the money is being spent), a 합계 row at the bottom
  const cells = (name, b, sp, tag = 'td') => `<tr${name === '합계' ? ' class="sum"' : ''}><${tag}>${name}</${tag}><${tag}>${b}</${tag}>${spending ? `<${tag}>${sp}</${tag}>` : ''}</tr>`;
  const html = `<h2>예산 요약</h2><table class="bs-table">${cells('비목', '금액(만 원)', '집행액(만 원)', 'th')}${sections.map(x => cells(escHtml(x.name), fmt(x.budget), x.spending ? fmt(x.spent) : '')).join('')}${cells('합계', fmt(total), fmt(spent))}</table>`;
  if (!box) { box = document.createElement('div'); box.className = 'budget-sum'; box.contentEditable = 'false'; root.prepend(box); }
  if (box.innerHTML !== html) box.innerHTML = html;
  return { total, spent };
}
