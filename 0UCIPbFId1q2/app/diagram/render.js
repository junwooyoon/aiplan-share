// Render: scene -> SVG markup in the professor's diagram style. Every element is its own
// <g class="el" data-kind data-id> so it can be picked, highlighted or edited later.
import { C, NODE, SIZE } from './theme.js?v=mx2h000w';
import { lineHeight } from './text.js?v=mx2h000w';
import { icon } from './icons.js?v=mx2h000w';
import { facePath } from './plan-model.js?v=mx2h000w';
import { circled } from './layout.js?v=mx2h000w';
import { renderDocumentScene } from './document-render.js?v=mx2h000w';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n1 = v => (Math.round(v * 10) / 10).toString();
const text = (x, y, t, size, weight, color, anchor = 'start') => `<text x="${n1(x)}" y="${n1(y)}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}">${esc(t)}</text>`;
const el = (kind, id, body, extra = '') => `<g class="el" data-kind="${kind}" data-id="${esc(id)}"${extra}>${body}</g>`;
const ICON = { event: 'calendar', task: 'task', document: 'document', system: 'system', data: 'data', presentation: 'presentation', email: 'email', other: 'document' };

export function renderScene(scene, { assetBase = 'assets/faces/', interactive = false } = {}) {
  if (scene.format === 'document-v4') return renderDocumentScene(scene, { interactive });
  let defs = '', out = '';
  // one canvas per part of the plan; a plan continued from a gather node gets a new canvas underneath
  if (scene.chrome !== false || !scene.bands?.length) out += `<rect class="page" x="0" y="0" width="${scene.width}" height="${n1(scene.height)}" fill="${C.page}"/>`;
  else for (const b of scene.bands) out += `<rect class="page band" data-band="${b.index}" x="0" y="${n1(b.top)}" width="${n1(b.width)}" height="${n1(b.bottom - b.top)}" rx="14" fill="${C.page}"/>`;
  if (scene.chrome !== false && scene.bands?.length > 1) for (const b of scene.bands.slice(1)) out += `<path d="M${SIZE.margin},${n1(b.top - (b.title ? 62 : 18))} H${n1(b.width - SIZE.margin)}" stroke="${C.line}" stroke-width="2"/>`;
  for (const b of scene.bands || []) if (b.title) out += el('canvas-title', b.from, text(SIZE.margin - 6, b.top - 16, b.title, SIZE.canvasTitle, 800, C.ink));
  if (scene.title) out += el('title', 'title', text(scene.title.x, scene.title.y, scene.title.text, SIZE.title, 800, C.ink));
  if (scene.highlights?.length) out += highlightSvg(scene, d => (defs += d));

  for (const e of scene.edges) {
    const color = e.blue ? C.ai : C.arrow;
    let body = (interactive ? `<path class="link-hit" d="${e.d}" fill="none" stroke="transparent" stroke-width="16" vector-effect="non-scaling-stroke" pointer-events="stroke"/>` : '') +
      `<path class="link-line" d="${e.d}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="butt"${e.blue ? ' stroke-dasharray="10 6"' : ''}/>` + arrowHead(e.end, e.angle, color);
    if (e.suggest === 'remove') {
      const p = e.at(0.32);
      body += `<path d="M${n1(p.x - 11)},${n1(p.y - 11)} L${n1(p.x + 11)},${n1(p.y + 11)} M${n1(p.x + 11)},${n1(p.y - 11)} L${n1(p.x - 11)},${n1(p.y + 11)}" stroke="${C.ai}" stroke-width="4" stroke-linecap="round"/>`;
    }
    const from = scene.nodes.find(n => n.id === e.from)?.name || e.from, to = scene.nodes.find(n => n.id === e.to)?.name || e.to;
    out += el('link', e.id, body, (interactive ? ` tabindex="0" role="button" aria-pressed="false" aria-label="${esc(`링크: ${from} → ${to}${e.label ? ` (${e.label})` : ''}`)}"` : '') + (e.suggest ? ` data-suggest="${e.suggest}"` : '') + (e.faded ? ' opacity=".32" data-faded="1"' : ''));
  }

  for (const n of scene.nodes) out += nodeSvg(n, assetBase, d => (defs += d), interactive);

  for (const e of scene.edges) {
    if (!e.labelBox) continue;
    const b = e.labelBox;
    out += el('link-label', e.id, `<rect x="${n1(b.x)}" y="${n1(b.y)}" width="${n1(b.w)}" height="${n1(b.h)}" rx="6" fill="#eef2f8" fill-opacity=".96"/>` +
      text(b.x + b.w / 2, b.y + b.h / 2 + 5, e.label, SIZE.label, 600, e.blue ? C.ai : C.text, 'middle'), e.faded ? ' opacity=".4" data-faded="1"' : '');
  }

  if (scene.calendar) out += calendarSvg(scene.calendar);
  return `<defs>${defs}</defs>${out}`;
}

// reading-order number: same place on every step (top-left of the shape), large and high-contrast
// navy normally, green when done
const badge = (x, y, n) => `<g class="num"><circle cx="${n1(x)}" cy="${n1(y)}" r="17" fill="${C.tag}" stroke="#fff" stroke-width="3"/>` + text(x, y + 6.5, String(n.num), String(n.num).length > 1 ? 16 : 18, 800, '#ffffff', 'middle') + '</g>';
const doneChip = (x, y) => `<rect x="${n1(x)}" y="${n1(y - 10)}" width="40" height="20" rx="10" fill="${C.tag}"/>` + text(x + 20, y + 4.5, '완료', 12, 700, '#ffffff', 'middle');
const aiChip = (x, y) => `<rect x="${n1(x)}" y="${n1(y)}" width="60" height="22" rx="11" fill="${C.ai}"/>` + text(x + 30, y + 15.5, 'AI 추천', 12.5, 700, '#fff', 'middle');

function nodeSvg(n, assetBase, addDef, interactive) {
  let body = '';
  if (n.type === 'task') {
    // professor-style card: red date, number and bold name, small memo
    const x = n.cx - n.hw, y = n.cy - n.hh, w = 2 * n.hw, h = 2 * n.hh;
    if (n.suggest === 'add') body += `<rect x="${n1(x - 6)}" y="${n1(y - 6)}" width="${n1(w + 12)}" height="${n1(h + 12)}" rx="16" fill="none" stroke="${C.ai}" stroke-width="2.5" stroke-dasharray="7 5"/>`;
    // a finished node keeps its colours and is drawn faint as a whole (number and date included)
    body += `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" rx="12" fill="${C.card}"${n.gather ? ` stroke="${C.arrow}" stroke-width="2.5"` : ''}/>`;
    let ty = y + 12;
    if (n.dateText) { body += text(x + (n.num ? 22 : 14), ty + SIZE.date * 0.95, n.dateText, SIZE.date, 700, C.date); ty += lineHeight(SIZE.date); }
    n.nameLines.forEach(t => { body += text(x + 14, ty + SIZE.name * 0.95, t, SIZE.name, 800, C.ink); ty += lineHeight(SIZE.name); });
    if (n.memoLines.length) { ty += 4; for (const t of n.memoLines) { body += text(x + 14, ty + SIZE.memo * 0.95, t, SIZE.memo, 500, C.text); ty += lineHeight(SIZE.memo); } }
    if (n.num) body += badge(x + 4, y + 4, n);
    if (n.committed && !n.copy) body += icon('flag', x + w - 6, y - 14, 36, C.tag);
    if (n.done) body += doneChip(x + w - 50, y + 22);
    if (n.suggest === 'add') body += aiChip(x + w - 62, y - 18);
    return el('task', n.id, faintIf(n, body), nodeAttrs(n, interactive));
  }

  const st = NODE[n.type === 'person' ? n.kind : n.type] || NODE.other;
  if (n.suggest === 'add') body += `<circle cx="${n1(n.cx)}" cy="${n1(n.cy)}" r="${n.r + 8}" fill="none" stroke="${C.ai}" stroke-width="2.5" stroke-dasharray="7 5"/>`;
  body += `<circle cx="${n1(n.cx)}" cy="${n1(n.cy)}" r="${n.r}" fill="${st.fill}" stroke="${n.gather ? C.arrow : st.ring}" stroke-width="${n.gather ? 3 : 2}"/>`;
  let below = n.cy + n.r;
  if (n.type === 'person') {
    const clip = `clip-${n.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    addDef(`<clipPath id="${clip}"><circle cx="${n1(n.cx)}" cy="${n1(n.cy)}" r="${n.r - 1}"/></clipPath>`);
    const unknown = n.face?.startsWith('unknown');
    const s = unknown ? n.r * 1.62 : n.r * 2;
    const fy = unknown ? n.cy - n.r * 0.82 : n.cy - n.r;
    body += `<image href="${facePath(n.face)}" x="${n1(n.cx - s / 2)}" y="${n1(fy)}" width="${n1(s)}" height="${n1(s)}" clip-path="url(#${clip})" preserveAspectRatio="xMidYMid slice"/>`;
    const top = n.cy + n.r * 0.7;
    body += `<rect x="${n1(n.cx - n.labelW / 2)}" y="${n1(top)}" width="${n1(n.labelW)}" height="${n1(n.labelH)}" rx="11" fill="${st.label}"/>`;
    let y = top + 5;
    for (const t of n.nameLines) { body += text(n.cx, y + SIZE.name * 0.95, t, SIZE.name, 800, C.ink, 'middle'); y += lineHeight(SIZE.name); }
    if (n.roleText) body += text(n.cx, y + 14 * 0.95, n.roleText, 14, 500, C.text, 'middle');
    below = top + n.labelH;
  } else if (n.type === 'goal') {
    const ic = 26, total = ic + 4 + n.inner.reduce((s, l) => s + lineHeight(l.size), 0);
    let y = n.cy - total / 2;
    body += icon('done', n.cx, y + ic / 2, ic, C.red);
    y += ic + 4;
    for (const l of n.inner) { body += text(n.cx, y + l.size * 0.95, l.t, l.size, l.weight, l.color, 'middle'); y += lineHeight(l.size); }
    body += icon('flag', n.cx + n.r * 0.8, n.cy - n.r * 0.88, 42, C.red);
  } else {
    // icon and name inside the circle, as in the reference
    const ic = n.r * (n.nameLines.length > 2 ? 0.48 : 0.62), H = n.nameLines.length * lineHeight(15.5);
    const top = n.cy - (ic + 4 + H) / 2;
    body += icon(ICON[n.type === 'deliverable' ? n.kind : n.type] || 'document', n.cx, top + ic / 2, ic, st.icon);
    n.nameLines.forEach((t, i) => (body += text(n.cx, top + ic + 4 + i * lineHeight(15.5) + 15.5 * 0.95, t, 15.5, 800, C.ink, 'middle')));
    if (n.type === 'event' && n.dateText) { body += text(n.cx, n.cy + n.r + 8 + SIZE.date * 0.95, n.dateText, SIZE.date, 700, C.date, 'middle'); below = n.cy + n.r + 8 + lineHeight(SIZE.date); }
  }
  if (n.memoLines.length) {
    let y = below + 6;
    for (const t of n.memoLines) { body += text(n.cx, y + SIZE.memo * 0.95, t, SIZE.memo, 500, C.text, 'middle'); y += lineHeight(SIZE.memo); }
  }
  if (n.num) {
    // number at the top left of the circle's bounding box, like the task cards; "완료" at the top right
    body += badge(n.cx - n.r * 0.82, n.cy - n.r * 0.82, n);
    if (n.done) body += doneChip(n.cx + n.r * 0.82 - 20, n.cy - n.r * 0.82);
  }
  // the node a plan was continued from is the aim of the part above: a flag, navy (red is the final goal)
  if (n.committed && !n.copy) body += icon('flag', n.cx + n.r * 0.8, n.cy - n.r * 0.88, 38, C.tag);
  if (n.suggest === 'add') body += aiChip(n.cx + n.r * 0.3, n.cy - n.r - 18);
  return el(n.type, n.id, faintIf(n, body), nodeAttrs(n, interactive));
}
const faintIf = (n, body) => (n.finished ? `<g class="faint" opacity=".42">${body}</g>` : body);
const nodeAttrs = (n, interactive) => ` data-node="1" data-num="${n.num || ''}"${interactive ? ` tabindex="0" role="button" aria-pressed="false" aria-label="노드: ${esc(n.name)}"` : ''}${n.done ? ' data-done="1"' : ''}${n.finished ? ' data-finished="1"' : ''}${n.suggest ? ' data-suggest="add"' : ''}${n.gather ? ' data-gather="1"' : ''}${n.committed ? ' data-committed="1"' : ''}${n.moved ? ' data-moved="1"' : ''}`;

function arrowHead(p, a, color) {
  // plain solid triangle; the line ends at its base
  const L = 15, Wd = 7.5;
  const bx = p.x - Math.cos(a) * L, by = p.y - Math.sin(a) * L;
  const nx = -Math.sin(a) * Wd, ny = Math.cos(a) * Wd;
  return `<path d="M${n1(p.x)},${n1(p.y)} L${n1(bx + nx)},${n1(by + ny)} L${n1(bx - nx)},${n1(by - ny)}z" fill="${color}"/>`;
}

// New parts of a proposal: thick soft strokes along the new links and pads under the new nodes, merged by a
// blur-and-threshold filter into one organic area. Element colours stay as they are.
function highlightSvg(scene, addDef) {
  addDef(`<filter id="hl-goo" filterUnits="userSpaceOnUse" x="0" y="0" width="${n1(scene.width)}" height="${n1(scene.height)}"><feGaussianBlur in="SourceGraphic" stdDeviation="14" result="b"/><feColorMatrix in="b" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9"/></filter>`);
  let body = '';
  for (const h of scene.highlights) {
    if (h.kind === 'link') body += `<path d="${h.e.d}" fill="none" stroke="${C.newArea}" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>`;
    else {
      const n = h.n, pad = 26;
      body += `<rect x="${n1(n.cx - n.w / 2 - pad)}" y="${n1(n.cy - n.hh - pad)}" width="${n1(n.w + 2 * pad)}" height="${n1(2 * n.hh + (n.below || 0) + 2 * pad)}" rx="40" fill="${C.newArea}"/>`;
    }
  }
  return `<g class="new-area" filter="url(#hl-goo)" pointer-events="none">${body}</g>`;
}

function calendarSvg(c) {
  let body = `<rect x="${n1(c.x)}" y="${n1(c.y)}" width="${n1(c.w)}" height="${n1(c.h)}" rx="12" fill="#fff" stroke="${C.line}" stroke-width="1.4"/>`;
  body += text(c.x + 16, c.y + 26, c.title, 18, 800, C.ink);
  let y = c.y + 40;
  for (const row of c.rows) {
    row.cells.forEach((cell, i) => {
      const x0 = c.x + 8 + i * c.colW + 3, w = c.colW - 6;
      body += `<rect x="${n1(x0)}" y="${n1(y)}" width="${n1(w)}" height="${n1(row.h)}" rx="8" fill="#fff" stroke="${cell.goal ? C.red : C.line}" stroke-width="${cell.goal ? 2 : 1.2}"/>`;
      body += `<rect x="${n1(x0 + 1)}" y="${n1(y + 1)}" width="${n1(w - 2)}" height="30" rx="7" fill="${cell.goal ? C.redSoft : C.head}"/>`;
      body += text(x0 + w / 2, y + 21, cell.label, 15, 800, cell.goal ? C.red : C.ink, 'middle');
      let ly = y + 54;
      for (const ln of cell.lines) {
        const color = ln.it.goal ? C.red : ln.it.done ? C.muted : C.text;
        body += text(x0 + 12, ly, ln.t, 14.5, ln.it.goal ? 800 : 500, color);
        ly += 21;
      }
    });
    y += row.h + 8;
  }
  return el('calendar', 'calendar', body);
}

export { circled };
