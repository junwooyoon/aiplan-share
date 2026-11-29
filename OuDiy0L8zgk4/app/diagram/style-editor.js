// The design workshop's editor (2026-11-24, the user: a workshop with the lab at 21:00 on the look of the app's drawing).
// A right click on a card, a post-it, a face, a line or the background opens a small panel to try its look: fill,
// outline, shape, font, place (⌥ drag), the line's width and kind (as drawn, curve, bent, straight) and head, and the
// background (white, dots, grid, paper). A change can go to one element or to every element of its kind. Every change
// is kept per board in this browser (localStorage), can be undone step by step, and named versions can be saved and
// gone back to. It works on the drawn SVG only (public/diagram/scene-render.js marks its parts: .ed-el, data-el="line",
// .ed-bg); the plan and the published picture are not touched.
import { smoothPath, roundedPath } from './scene-render.js?v=mx2h00am';

const KIND_NAMES = { task: '할 일', milestone: '일정(마감)', event: '일정(행사)', deliverable: '결과물', goal: '목표', memo: '메모(포스트잇)', person: '인물', card: '카드' };
// Korean faces (2026-11-24, the user: only the Latin letters changed): the Nanum faces ship with macOS; the rest come
// from Google Fonts, whose Korean letters load in slices only when asked for (loadFonts below asks for this board's)
const FONTS = [
  ["'Apple SD Gothic Neo','Noto Sans KR',sans-serif", '기본 (애플 산돌고딕)'],
  ["'Nanum Gothic','NanumGothic',sans-serif", '나눔고딕'],
  ["'Nanum Myeongjo','NanumMyeongjo',serif", '나눔명조'],
  ["'Nanum Pen Script','NanumPen',cursive", '나눔손글씨 펜'],
  ["'Nanum Brush Script','NanumBrush',cursive", '나눔손글씨 붓'],
  ["'Gowun Dodum',sans-serif", '고운돋움'],
  ["'Gothic A1',sans-serif", '고딕 A1'],
  ["'Noto Serif KR',serif", '본명조 (Noto Serif KR)'],
  ["'Gaegu',cursive", '개구 (손글씨)'],
  ["'Hi Melody',cursive", '하이멜로디 (손글씨)'],
  ["'Poor Story',cursive", '푸어스토리 (손글씨)'],
  ["'Jua',sans-serif", '주아'],
  ["'Do Hyeon',sans-serif", '도현'],
  ["'Black Han Sans',sans-serif", '검은고딕'],
];
const SHAPES = [['', '그대로'], ['square', '각진'], ['round', '둥근'], ['rounder', '많이 둥근'], ['pill', '알약'], ['ellipse', '타원']];
const FILL_MODES = [['', '그대로'], ['marker', '마커 (어긋나게)'], ['solid', '꽉 채움'], ['none', '칠 없음']];
const LINE_TYPES = [['', '그림대로'], ['curve', '곡선 (베지어)'], ['bent', '꺾인 선 (둥근 모서리)'], ['sharp', '꺾인 선 (직각)'], ['straight', '직선']];
const HEADS = [['', '그대로'], ['solid', '꽉 찬 세모'], ['open', '열린 화살표'], ['dot', '점'], ['none', '없음']];
const BACKGROUNDS = [['white', '흰색'], ['dots', '점 캔버스'], ['grid', '모눈'], ['paper', '종이 (미색)'], ['gray', '연회색']];

const blank = () => ({ bg: 'white', kinds: {}, items: {}, lineAll: {}, lines: {}, pos: {} });
let clip = {}, layer = null, planId = null, state = blank(), history = [], versions = [], panel = null, bar = null;

const key = () => `aiplan-style-editor:${planId}`;
function load() {
  try { const saved = JSON.parse(localStorage.getItem(key()) || 'null'); state = saved?.state || blank(); history = saved?.history || []; versions = saved?.versions || []; } catch { state = blank(); history = []; versions = []; }
}
function save() { try { localStorage.setItem(key(), JSON.stringify({ state, history: history.slice(-80), versions })); } catch { /* private window: kept for this page only */ } }
const clone = x => JSON.parse(JSON.stringify(x));
function change(fn) { history.push(clone(state)); fn(state); save(); apply(); renderBar(); }
function undo() { if (!history.length) return; state = history.pop(); save(); apply(); renderBar(); closePanel(); }

// ---- applying the edits to the drawn SVG -------------------------------------------------------------------------
const svgOf = () => layer?.querySelector('svg.sketch-scene');
const unitOf = svg => Number(svg?.dataset.u) || 22;
const pts = el => (el.dataset.pts || '').split(' ').filter(Boolean).map(p => p.split(',').map(Number));
const boxOf = g => { const [x, y, w, h] = (g.dataset.box || '0,0,0,0').split(',').map(Number); return { x, y, w, h }; };

function ensureDefs(svg) {
  let defs = svg.querySelector('defs');
  if (!defs) { defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs'); svg.prepend(defs); }
  if (!defs.querySelector('#ed-dots')) defs.insertAdjacentHTML('beforeend', `
    <pattern id="ed-dots" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="24" height="24" fill="#ffffff"/><circle cx="12" cy="12" r="1.6" fill="#c3c9d4"/></pattern>
    <pattern id="ed-grid" width="32" height="32" patternUnits="userSpaceOnUse"><rect width="32" height="32" fill="#ffffff"/><path d="M32 0H0V32" fill="none" stroke="#e1e6ee" stroke-width="1.2"/></pattern>`);
  return defs;
}
function marker(svg, kind, color) {
  const defs = ensureDefs(svg), id = `ed-head-${kind}-${String(color).replace(/[^a-z0-9]/gi, '')}`;
  if (!defs.querySelector(`#${id}`)) {
    const shape = kind === 'open' ? `<path d="M1,1 L9.5,5 L1,9" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`
      : kind === 'dot' ? `<circle cx="5" cy="5" r="3.6" fill="${color}"/>` : `<path d="M0,0.8 L10,5 L0,9.2 z" fill="${color}"/>`;
    defs.insertAdjacentHTML('beforeend', `<marker id="${id}" viewBox="0 0 10 10" refX="${kind === 'dot' ? 5 : 9.5}" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse" markerUnits="strokeWidth">${shape}</marker>`);
  }
  return id;
}
// the points with the near-duplicates (a corner traced twice) taken out, so no piece of the curve is a kink
// and the traced pixels' jitter simplified (Douglas-Peucker, 6 px), so each piece of the curve spans a real turn
const dedupe = (p, eps = 6) => {
  if (p.length < 3) return p;
  const [a, b] = [p[0], p.at(-1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let far = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = Math.abs((b[0] - a[0]) * (a[1] - p[i][1]) - (a[0] - p[i][0]) * (b[1] - a[1])) / L; if (d > far) { far = d; at = i; } }
  return far <= eps ? [a, b] : [...dedupe(p.slice(0, at + 1), eps).slice(0, -1), ...dedupe(p.slice(at), eps)];
};
// a piecewise cubic Bezier through the points: at each point the tangent runs from the point before to the point
// after, and each piece's handles are a third of that piece's own length, so a short piece beside a long one never
// swings out (uniform Catmull-Rom overshot past the board's edge)
function piecewise(q) {
  const n = v => { const L = Math.hypot(v[0], v[1]) || 1; return [v[0] / L, v[1] / L]; }, f = v => Math.round(v * 10) / 10;
  let d = `M${f(q[0][0])},${f(q[0][1])}`;
  for (let k = 0; k < q.length - 1; k++) {
    const p0 = q[Math.max(0, k - 1)], p1 = q[k], p2 = q[k + 1], p3 = q[Math.min(q.length - 1, k + 2)];
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 3, t1 = n([p2[0] - p0[0], p2[1] - p0[1]]), t2 = n([p3[0] - p1[0], p3[1] - p1[1]]);
    d += ` C${f(p1[0] + t1[0] * len)},${f(p1[1] + t1[1] * len)} ${f(p2[0] - t2[0] * len)},${f(p2[1] - t2[1] * len)} ${f(p2[0])},${f(p2[1])}`;
  }
  return d;
}
// a line's way for its kind, from its points (the first and last the ends at the cards)
function lineD(type, p, u, curve) {
  const a = p[0], b = p.at(-1);
  if (type === 'straight') return `M${a[0]},${a[1]} L${b[0]},${b[1]}`;
  // a piecewise Bezier through the line's own points (each piece a cubic, joined smoothly: Catmull-Rom), so the line
  // keeps its way and only its turns soften (2026-11-24, the user); a line of two points bends out of the cards' sides
  if (type === 'curve' && p.length > 2) { const q = dedupe(p); if (q.length > 2) return piecewise(q); }
  if (type === 'curve') {
    const dx = b[0] - a[0], dy = b[1] - a[1], h = Math.abs(dx) >= Math.abs(dy);
    const c1 = h ? [a[0] + dx / 2, a[1]] : [a[0], a[1] + dy / 2], c2 = h ? [b[0] - dx / 2, b[1]] : [b[0], b[1] - dy / 2];
    return `M${a[0]},${a[1]} C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${b[0]},${b[1]}`;
  }
  if (type === 'bent' || type === 'sharp') {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const way = Math.abs(dx) >= Math.abs(dy) ? [a, [a[0] + dx / 2, a[1]], [a[0] + dx / 2, b[1]], b] : [a, [a[0], a[1] + dy / 2], [b[0], a[1] + dy / 2], b];
    return roundedPath(way, type === 'bent' ? 1.2 * u : 0, 1.2 * u);
  }
  return curve ? smoothPath(p) : roundedPath(p, 1.2 * u, 1.2 * u);
}
// the end direction of a line's way, for its head
function endWay(type, p, atEnd) {
  const a = p[0], b = p.at(-1);
  if (type === 'straight') return atEnd ? [a, b] : [b, a];
  if (type === 'curve' && p.length > 2 && dedupe(p).length > 2) { const q = dedupe(p); return atEnd ? [q.at(-2), q.at(-1)] : [q[1], q[0]]; }
  if (type === 'curve') { const h = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]); return atEnd ? [h ? [a[0], b[1]] : [b[0], a[1]], b] : [h ? [b[0], a[1]] : [a[0], b[1]], a]; }
  if (type === 'bent' || type === 'sharp') { const h = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]); return atEnd ? [h ? [a[0] + (b[0] - a[0]) / 2, b[1]] : [b[0], a[1] + (b[1] - a[1]) / 2], b] : [h ? [a[0] + (b[0] - a[0]) / 2, a[1]] : [a[0], a[1] + (b[1] - a[1]) / 2], a]; }
  return atEnd ? [p.at(-2), b] : [p[1], a];
}

const asked = new Set();
function loadFonts(svg) {
  const used = new Set([...Object.values(state.kinds), ...Object.values(state.items)].map(p => p?.font).filter(Boolean));
  const sample = [...new Set((svg.textContent || '').replace(/\s+/g, ''))].join('');
  const todo = [...used].filter(f => !asked.has(f));
  if (!todo.length || !document.fonts?.load) return;
  todo.forEach(f => asked.add(f));
  Promise.all(todo.map(f => document.fonts.load(`600 20px ${f}`, sample).catch(() => null))).then(() => apply());
}
function apply() {
  const svg = svgOf(); if (!svg) return;
  loadFonts(svg);
  const u = unitOf(svg);
  // background
  const bg = svg.querySelector('.ed-bg');
  if (bg) { ensureDefs(svg); bg.setAttribute('fill', { white: '#ffffff', dots: 'url(#ed-dots)', grid: 'url(#ed-grid)', paper: '#fbf7ee', gray: '#f3f4f6' }[state.bg] || '#ffffff'); }
  // cards, post-its and faces
  for (const g of svg.querySelectorAll('.ed-el')) {
    const sid = g.dataset.sid, kind = g.dataset.kind, p = { ...(state.kinds[kind] || {}), ...(state.items[sid] || {}) };
    if (!g.dataset.orig) g.dataset.orig = '1';
    const [dx, dy] = state.pos[sid] || [0, 0];
    g.setAttribute('transform', dx || dy ? `translate(${dx} ${dy})` : '');
    for (const b of svg.querySelectorAll(`.ed-badge[data-sid="${CSS.escape(sid)}"]`)) b.setAttribute('transform', dx || dy ? `translate(${dx} ${dy})` : '');
    const box = boxOf(g);
    const rects = [...g.querySelectorAll(':scope > rect, :scope > path, :scope > ellipse, :scope > circle')].filter(e => !e.closest('foreignObject'));
    const outline = rects.filter(e => e.getAttribute('stroke') && e.getAttribute('stroke') !== 'none' && e.tagName !== 'circle' || e.classList.contains('ed-outline'));
    const tint = rects.filter(e => e.getAttribute('filter') || e.classList.contains('ed-tint'));
    const base = rects.filter(e => !outline.includes(e) && !tint.includes(e));
    remember(rects);
    // outline
    for (const e of outline) {
      restore(e, ['stroke', 'stroke-width', 'stroke-dasharray']);
      if (p.stroke) e.setAttribute('stroke', p.stroke);
      if (p.strokeWidth != null) e.setAttribute('stroke-width', p.strokeWidth);
      if (p.dash) e.setAttribute('stroke-dasharray', p.dash === 'dashed' ? '9 6' : p.dash === 'dotted' ? '2 5' : '');
      if (p.strokeWidth === 0) e.setAttribute('stroke', 'none');
    }
    // fill: on the marker shape (or the card itself when it has none)
    const fillTargets = tint.length ? tint : base.length ? base : outline;
    for (const e of [...tint, ...base]) restore(e, ['fill', 'x', 'y', 'cx', 'cy', 'transform', 'opacity']);
    if (p.fill || p.fillMode) {
      for (const e of fillTargets) {
        if (p.fill) e.setAttribute('fill', p.fill);
        if (p.fillMode === 'none') e.setAttribute('opacity', '0');
        if (p.fillMode === 'solid' && tint.includes(e)) {
          if (e.tagName === 'rect') { e.setAttribute('x', box.x); e.setAttribute('y', box.y); }
          else if (e.tagName === 'circle') { const ref = g.querySelector('.ed-outline'); if (ref) { e.setAttribute('cx', ref.getAttribute('cx')); e.setAttribute('cy', ref.getAttribute('cy')); } }
          else e.setAttribute('transform', '');
          e.removeAttribute('filter');
        } else if (tint.includes(e) && e.dataset.f0) e.setAttribute('filter', e.dataset.f0);
      }
      if (p.fill && !tint.length && outline.length && !base.length) for (const e of outline) e.setAttribute('fill', p.fill);
    } else for (const e of tint) if (e.dataset.f0) e.setAttribute('filter', e.dataset.f0);
    // shape: the corners of the card's rectangles
    for (const e of g.querySelectorAll(':scope > rect')) restore(e, ['rx', 'ry']);
    if (p.shape) for (const e of g.querySelectorAll(':scope > rect')) {
      const w = Number(e.getAttribute('width')), h = Number(e.getAttribute('height'));
      const r = { square: [0, 0], round: [0.4 * u, 0.4 * u], rounder: [1.1 * u, 1.1 * u], pill: [h / 2, h / 2], ellipse: [w / 2, h / 2] }[p.shape];
      if (r) { e.setAttribute('rx', r[0]); e.setAttribute('ry', r[1]); }
    }
    // words
    for (const t of g.querySelectorAll('.sc-t, .sc-box')) {
      if (t.dataset.s0 === undefined) t.dataset.s0 = t.getAttribute('style') || '';
      t.setAttribute('style', t.dataset.s0);
      if (p.font) t.style.fontFamily = p.font;
      if (p.color) t.style.color = p.color;
      if (p.weight) t.style.fontWeight = p.weight;
      if (p.fontPx && t.classList.contains('sc-t') && t.style.fontSize) { const top = Math.max(...[...g.querySelectorAll('.sc-t')].map(x => parseFloat((x.dataset.s0 || '').match(/font-size:\s*([\d.]+)/)?.[1] || x.style.fontSize) || 0)) || 1; t.style.fontSize = `${(parseFloat(t.style.fontSize) * p.fontPx) / top}px`; }
    }
    for (const icon of g.querySelectorAll('.sc-row > svg')) icon.style.display = p.icon === 'hide' ? 'none' : '';
  }
  // lines
  for (const l of svg.querySelectorAll('path[data-el="line"]')) {
    const lid = l.dataset.lid, p = { ...state.lineAll, ...(state.lines[lid] || {}) };
    let q = pts(l);
    if (q.length < 2) continue;
    // ends at a moved card or face move with it
    const shift = id => state.pos[id] || null;
    const fs = shift(l.dataset.from), ts = shift(l.dataset.to);
    if (fs) q[0] = [q[0][0] + fs[0], q[0][1] + fs[1]];
    if (ts) q[q.length - 1] = [q.at(-1)[0] + ts[0], q.at(-1)[1] + ts[1]];
    if (!l.dataset.d0) { l.dataset.d0 = l.getAttribute('d'); l.dataset.w0 = l.getAttribute('stroke-width'); l.dataset.c0 = l.getAttribute('stroke'); l.dataset.curve = /C/.test(l.getAttribute('d')) ? '1' : ''; }
    const type = p.type || '';
    l.setAttribute('d', !type && !fs && !ts ? l.dataset.d0 : lineD(type, q, u, !!l.dataset.curve));
    l.setAttribute('stroke-width', p.width ?? l.dataset.w0);
    l.setAttribute('stroke', p.color || l.dataset.c0);
    l.setAttribute('stroke-dasharray', p.dash === 'dashed' ? '9 6' : p.dash === 'dotted' ? '2 5' : '');
    for (const h of svg.querySelectorAll(`path[data-head-of="${lid}"]`)) {
      if (!h.dataset.d0) { h.dataset.d0 = h.getAttribute('d'); h.dataset.m0 = h.getAttribute('marker-end') || h.getAttribute('marker-start') || ''; }
      const atEnd = h.dataset.end === 'end', [from, to] = endWay(type, q, atEnd), len = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1, t = Math.min(len, 1.2 * u) / len;
      const s0 = [to[0] - (to[0] - from[0]) * t, to[1] - (to[1] - from[1]) * t];
      h.setAttribute('d', !type && !fs && !ts ? h.dataset.d0 : atEnd ? `M${s0[0]},${s0[1]} L${to[0]},${to[1]}` : `M${to[0]},${to[1]} L${s0[0]},${s0[1]}`);
      h.setAttribute('stroke-width', p.width ?? l.dataset.w0);
      h.setAttribute('stroke', p.color || l.dataset.c0);
      const attr = atEnd ? 'marker-end' : 'marker-start';
      h.style.display = p.head === 'none' ? 'none' : '';
      h.setAttribute(attr, p.head && p.head !== 'none' ? `url(#${marker(svg, p.head, p.color || l.dataset.c0)})` : h.dataset.m0);
    }
  }
}
function remember(els) {
  for (const e of els) if (!e.dataset.kept) {
    e.dataset.kept = '1';
    for (const a of ['stroke', 'stroke-width', 'stroke-dasharray', 'fill', 'x', 'y', 'cx', 'cy', 'transform', 'opacity', 'rx', 'ry']) e.dataset[`a_${a.replace(/-/g, '_')}`] = e.getAttribute(a) ?? '\u0000';
    if (e.getAttribute('filter')) e.dataset.f0 = e.getAttribute('filter');
  }
}
function restore(e, attrs) {
  for (const a of attrs) { const v = e.dataset[`a_${a.replace(/-/g, '_')}`]; if (v == null) continue; if (v === '\u0000') e.removeAttribute(a); else e.setAttribute(a, v); }
}

// ---- finding what the pointer is on ----------------------------------------------------------------------------
function svgPoint(svg, ev) { const m = svg.getScreenCTM(); if (!m) return null; const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse()); return [p.x, p.y]; }
function hit(ev) {
  const svg = svgOf(); if (!svg) return null;
  const r = svg.getBoundingClientRect();
  if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return null;
  const p = svgPoint(svg, ev); if (!p) return null;
  // a card or face, topmost first
  const els = [...svg.querySelectorAll('.ed-el')].reverse();
  for (const g of els) { const b = boxOf(g), [dx, dy] = state.pos[g.dataset.sid] || [0, 0]; if (p[0] >= b.x + dx && p[0] <= b.x + b.w + dx && p[1] >= b.y + dy && p[1] <= b.y + b.h + dy) return { type: 'el', g, svg, p }; }
  // a line, within a few pixels
  const pt = svg.createSVGPoint(); pt.x = p[0]; pt.y = p[1];
  for (const l of svg.querySelectorAll('path[data-el="line"]')) {
    const w = l.getAttribute('stroke-width'); l.setAttribute('stroke-width', 16);
    const on = l.isPointInStroke(pt); l.setAttribute('stroke-width', w);
    if (on) return { type: 'line', l, svg, p };
  }
  return { type: 'bg', svg, p };
}

// ---- the panel -------------------------------------------------------------------------------------------------
const opt = (list, v) => list.map(([k, n]) => `<option value="${k}"${k === (v ?? '') ? ' selected' : ''}>${n}</option>`).join('');
function closePanel() { panel?.remove(); panel = null; }
function openPanel(h, ev) {
  closePanel();
  panel = document.createElement('div');
  panel.className = 'ed-panel';
  let html = '';
  if (h.type === 'el') {
    const g = h.g, kind = g.dataset.kind, sid = g.dataset.sid, name = KIND_NAMES[kind] || kind;
    const cur = { ...(state.kinds[kind] || {}), ...(state.items[sid] || {}) };
    const words = (g.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    const ol = g.querySelector('.ed-outline') || [...g.querySelectorAll(':scope > rect, :scope > path')].find(e => e.getAttribute('stroke') && e.getAttribute('stroke') !== 'none');
    const now = { stroke: Math.round(Number(ol?.getAttribute('stroke-width') || 1.5) * 10) / 10, font: Math.round(Math.max(0, ...[...g.querySelectorAll('.sc-t')].map(t => parseFloat(t.style.fontSize) || 0)) || 16) };
    html = `<div class="ed-h">${name}${words ? ` · ${words}` : ''}</div>
      <label class="ed-all"><input type="checkbox" name="all" checked> 같은 종류(${name}) 모두에 적용</label>
      <div class="ed-row"><span>칠 색</span><input type="color" name="fill" value="${cur.fill || '#ffffff'}"><select name="fillMode">${opt(FILL_MODES, cur.fillMode)}</select></div>
      <div class="ed-row"><span>바깥선</span><input type="color" name="stroke" value="${cur.stroke || '#111111'}"><input type="number" name="strokeWidth" min="0" max="20" step="0.5" value="${cur.strokeWidth ?? now.stroke}" title="바깥선 굵기(px)"><small>px</small><select name="dash">${opt([['', '실선'], ['dashed', '점선'], ['dotted', '짧은 점선']], cur.dash)}</select></div>
      ${kind === 'person' ? '' : `<div class="ed-row"><span>모양</span><select name="shape">${opt(SHAPES, cur.shape)}</select></div>
      <div class="ed-row"><span>글씨체</span><select name="font">${opt([['', '그대로'], ...FONTS], cur.font)}</select></div>
      <div class="ed-row"><span>글자</span><input type="color" name="color" value="${cur.color || '#111111'}"><select name="weight">${opt([['', '굵기 그대로'], ['400', '보통'], ['600', '약간 굵게'], ['800', '굵게']], cur.weight)}</select><input type="number" name="fontPx" min="6" max="80" step="1" value="${cur.fontPx ?? now.font}" title="글자 크기(px, 이름 줄 기준)"><small>px</small></div>
      <div class="ed-row"><span>아이콘</span><select name="icon">${opt([['', '보이기'], ['hide', '숨기기']], cur.icon)}</select></div>`}
      <div class="ed-note">위치: ⌥(Option)을 누른 채 끌면 옮겨집니다.</div>
      <div class="ed-btns"><button data-act="copy">스타일 복사</button><button data-act="paste"${clip.el ? '' : ' disabled'}>스타일 붙여넣기</button><button data-act="reset-el">원래대로</button><button data-act="reset-pos">위치 원래대로</button></div>`;
    panel.innerHTML = html + common();
    panel.addEventListener('input', e => {
      const f = e.target, k = f.name; if (!k || k === 'all') return;
      const all = panel.querySelector('[name=all]').checked;
      let v = f.type === 'range' || f.type === 'number' ? (f.value === '' ? '' : Number(f.value)) : f.value;
      change(s => { const bag = all ? (s.kinds[kind] ||= {}) : (s.items[sid] ||= {}); if (v === '' || v == null) delete bag[k]; else bag[k] = v; });
    });
    panel.addEventListener('click', e => {
      const a = e.target.dataset.act;
      if (a === 'copy') { clip.el = clone(cur); e.target.textContent = '복사됨'; panel.querySelector('[data-act=paste]').disabled = false; }
      if (a === 'paste' && clip.el) change(s => { const all = panel.querySelector('[name=all]').checked; if (all) s.kinds[kind] = { ...(s.kinds[kind] || {}), ...clone(clip.el) }; else s.items[sid] = { ...(s.items[sid] || {}), ...clone(clip.el) }; });
      if (a === 'reset-el') change(s => { delete s.items[sid]; if (panel.querySelector('[name=all]').checked) delete s.kinds[kind]; });
      if (a === 'reset-pos') change(s => { delete s.pos[sid]; });
    });
  } else if (h.type === 'line') {
    const lid = h.l.dataset.lid, cur = { ...state.lineAll, ...(state.lines[lid] || {}) };
    html = `<div class="ed-h">선 · 화살표</div>
      <label class="ed-all"><input type="checkbox" name="all" checked> 모든 선에 적용</label>
      <div class="ed-row"><span>종류</span><select name="type">${opt(LINE_TYPES, cur.type)}</select></div>
      <div class="ed-row"><span>굵기·색</span><input type="number" name="width" min="0.5" max="20" step="0.5" value="${cur.width ?? Math.round(Number(h.l.getAttribute('stroke-width')) * 10) / 10}" title="선 굵기(px)"><small>px</small><input type="color" name="color" value="${cur.color || '#111111'}"></div>
      <div class="ed-row"><span>모양</span><select name="dash">${opt([['', '실선'], ['dashed', '점선'], ['dotted', '짧은 점선']], cur.dash)}</select></div>
      <div class="ed-row"><span>화살촉</span><select name="head">${opt(HEADS, cur.head)}</select></div>
      <div class="ed-btns"><button data-act="copy-line">스타일 복사</button><button data-act="paste-line"${clip.line ? '' : ' disabled'}>스타일 붙여넣기</button><button data-act="reset-line">원래대로</button></div>`;
    panel.innerHTML = html + common();
    panel.addEventListener('input', e => {
      const f = e.target, k = f.name; if (!k || k === 'all') return;
      const all = panel.querySelector('[name=all]').checked, v = f.type === 'range' || f.type === 'number' ? (f.value === '' ? '' : Number(f.value)) : f.value;
      change(s => { const bag = all ? s.lineAll : (s.lines[lid] ||= {}); if (v === '' || v == null) delete bag[k]; else bag[k] = v; });
    });
    panel.addEventListener('click', e => {
      if (e.target.dataset.act === 'copy-line') { clip.line = clone(cur); e.target.textContent = '복사됨'; panel.querySelector('[data-act=paste-line]').disabled = false; }
      if (e.target.dataset.act === 'paste-line' && clip.line) change(s => { if (panel.querySelector('[name=all]').checked) s.lineAll = { ...s.lineAll, ...clone(clip.line) }; else s.lines[lid] = { ...(s.lines[lid] || {}), ...clone(clip.line) }; });
    });
    panel.addEventListener('click', e => { if (e.target.dataset.act === 'reset-line') change(s => { delete s.lines[lid]; if (panel.querySelector('[name=all]').checked) s.lineAll = {}; }); });
  } else {
    html = `<div class="ed-h">배경 · 전체</div>
      <div class="ed-row"><span>배경</span><select name="bg">${opt(BACKGROUNDS, state.bg)}</select></div>
      <div class="ed-row"><span>모든 글씨체</span><select name="fontAll">${opt([['', '그대로'], ...FONTS], state.kinds.__font || '')}</select></div>`;
    panel.innerHTML = html + common();
    panel.addEventListener('input', e => {
      const f = e.target;
      if (f.name === 'bg') change(s => { s.bg = f.value; });
      if (f.name === 'fontAll') change(s => { for (const k of Object.keys(KIND_NAMES)) { s.kinds[k] ||= {}; if (f.value) s.kinds[k].font = f.value; else delete s.kinds[k].font; } s.kinds.__font = f.value; });
    });
  }
  panel.addEventListener('click', e => {
    const a = e.target.dataset.act;
    if (a === 'undo') undo();
    if (a === 'close') closePanel();
  });
  document.body.append(panel);
  const r = panel.getBoundingClientRect();
  panel.style.left = `${Math.min(ev.clientX + 8, innerWidth - r.width - 8)}px`;
  panel.style.top = `${Math.min(ev.clientY + 8, innerHeight - r.height - 8)}px`;
}
const common = () => `<div class="ed-btns ed-foot"><button data-act="undo"${history.length ? '' : ' disabled'}>되돌리기</button><button data-act="close">닫기</button></div>`;

// ---- the bar: undo, versions -----------------------------------------------------------------------------------
function renderBar() {
  if (!bar) return;
  const edited = JSON.stringify(state) !== JSON.stringify(blank());
  bar.innerHTML = `<span class="ed-title">디자인 편집</span>
    <button data-act="undo"${history.length ? '' : ' disabled'} title="⌘Z">되돌리기</button>
    <button data-act="save">버전 저장</button>
    <select data-act="versions"><option value="">이전 버전으로…</option>${versions.map((v, i) => `<option value="${i}">${v.name} (${new Date(v.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })})</option>`).join('')}</select>
    <button data-act="reset"${edited ? '' : ' disabled'}>처음 그림으로</button>
    <button data-act="explain">다이어그램 구성</button>
    <span class="ed-hint">요소에 마우스 오른쪽 · ⌥ 끌어서 이동</span>`;
}
function onBar(e) {
  const a = e.target.dataset.act;
  if (a === 'undo' && e.type === 'click') undo();
  if (a === 'explain' && e.type === 'click') explain();
  if (a === 'save' && e.type === 'click') { const name = prompt('버전 이름', `버전 ${versions.length + 1}`); if (name) { versions.push({ name, at: Date.now(), state: clone(state) }); save(); renderBar(); } }
  if (a === 'reset' && e.type === 'click') change(s => Object.assign(s, blank()));
  if (a === 'versions' && e.type === 'change' && e.target.value !== '') { const v = versions[Number(e.target.value)]; if (v) change(s => { for (const k of Object.keys(s)) delete s[k]; Object.assign(s, clone(v.state)); }); }
}


// ---- what the drawing is made of, with the thesis's words (for explaining it at the workshop) --------------------
// From the thesis (2026-11-17 그린라이트 제출본, 4.1): the node paragraph, table 4.1 and the link paragraph.
const THESIS_NODES = '노드는 계획의 항목 하나를 나타내며, 인물, 할 일, 일정, 결과물, 목표, 메모의 여섯 종류가 있다(표 4.1, 그림 4.2). 노드의 종류마다 색과 모양이 달라, 사용자는 문구를 읽기 전에 다이어그램이 어떤 노드로 이루어졌는지 가려 본다. 대화에서 나온 질문, 아이디어, 가설처럼 아직 일이 되지 않은 생각은 메모로 그려지고, 대화에 나왔지만 확인이 필요한 항목도 문구 끝에 물음표를 단 메모로 그려진다.';
const THESIS_TABLE = [['인물', '계획에 함께하는 사람', '얼굴과 이름'], ['할 일', '사람이 맡아 하는 일', '연파랑 사각형'], ['일정', '날짜가 정해진 행사, 마감, 마일스톤', '연노랑 사각형'], ['결과물', '일로 만들어지는 문서나 자료', '연초록 사각형'], ['목표', '계획이 이르려는 곳', '연분홍 사각형'], ['메모', '질문, 아이디어, 가설, 일정에 영향을 주는 사정(여행 등), 확인이 필요한 항목', '흰 사각형']];
const THESIS_ROW = { person: ['인물', '계획에 함께하는 사람', '얼굴과 이름', null], task: ['할 일', '사람이 맡아 하는 일', '연파랑 사각형', '#CAE1F8'], milestone: ['일정', '날짜가 정해진 행사, 마감, 마일스톤', '연노랑 사각형', '#FAEFC5'], event: ['일정', '날짜가 정해진 행사, 마감, 마일스톤', '연노랑 사각형', '#FAEFC5'], deliverable: ['결과물', '일로 만들어지는 문서나 자료', '연초록 사각형', '#D0EED5'], goal: ['목표', '계획이 이르려는 곳', '연분홍 사각형', '#FFD2C4'], memo: ['메모', '질문, 아이디어, 가설, 일정에 영향을 주는 사정, 확인이 필요한 항목', '흰 사각형 (포스트잇)', '#FFFFFF'] };
const chip = c => (c ? `<span class="ed-chip" style="background:${c}"></span>` : '<span class="ed-chip ed-face">☺</span>');
const THESIS_LINKS = '링크는 노드 사이의 관계를 나타내는 화살표다. 화살표는 일의 순서와 일이 거쳐 가는 사람, 마감, 메모가 걸린 일처럼 계획을 읽는 데 필요한 관계만 잇는다. 화살표를 따라가면 어떤 일이 끝나야 어떤 일을 시작할 수 있는지, 일들이 누구와 어떤 마감을 거쳐 목표에 닿는지가 보인다.';
const TAGS = '할 일 노드에는 ‘담당’ 꼬리표가 붙어 누가 맡았는지도 함께 보인다. 기한이나 담당이 정해진 노드에는 그 내용이, 정해지지 않은 노드에는 ‘기한: ?’, ‘담당: ?’ 같은 빈칸이 꼬리표로 붙는다.';
let explained = new Set(), info = null, plan = null;
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function sampleOf(kind) {
  const svg = svgOf(), g = svg?.querySelector(`.ed-el[data-kind="${kind}"]`);
  if (!g) return '<div class="ed-sample"></div>';
  const b = boxOf(g), pad = 10, h = kind === 'person' ? b.h * 1.35 : b.h;
  const defs = svg.querySelector('defs')?.outerHTML || '';
  return `<svg class="ed-sample" viewBox="${b.x - pad} ${b.y - pad} ${b.w + 2 * pad} ${h + 2 * pad}" xmlns="http://www.w3.org/2000/svg">${defs}${g.outerHTML.replace(/ transform="[^"]*"/, '')}</svg>`;
}
function explain() {
  info?.remove();
  const svg = svgOf(); if (!svg) return;
  // the plan's own nodes and links (exact names and ends), as the drawing shows them
  const MEMO = new Set(['question', 'idea', 'hypothesis', 'note', 'constraint', 'risk']);
  const nodes = (plan?.nodes || []).filter(n => n.name && !n.data?.partOf);
  const kindOf = n => { const k = n.kind || n.type; return k === 'person' ? 'person' : MEMO.has(k) || n.data?.status === 'open' ? 'memo' : k; };
  const groups = new Map();
  for (const n of nodes) { const k = kindOf(n); groups.set(k, [...(groups.get(k) || []), n.name + (n.date?.start ? ` (${String(n.date.start).slice(5).replace('-', '/')}${n.date.end && n.date.end !== n.date.start ? `~${String(n.date.end).slice(5).replace('-', '/')}` : ''})` : '')]); }
  const order = ['person', 'task', 'milestone', 'event', 'deliverable', 'goal', 'memo'];
  const kinds = [...groups.keys()].sort((x, y) => (order.indexOf(x) + 99) % 99 - (order.indexOf(y) + 99) % 99);
  const byId = new Map(nodes.map(n => [n.id, n]));
  const lines = (plan?.links || []).filter(l => byId.has(l.from) && byId.has(l.to)).map(l => `${esc(byId.get(l.from).name)} → ${esc(byId.get(l.to).name)}${l.label ? ` <span class="ed-lab">(${esc(l.label)})</span>` : ''}`);
  const els = nodes;
  info = document.createElement('div'); info.className = 'ed-info';
  info.innerHTML = `<div class="ed-info-in"><button class="ed-x" data-act="x">닫기</button>
    <h2>이 다이어그램의 구성</h2>
    <p class="ed-sum">노드 ${els.length}개 (${kinds.map(k => `${KIND_NAMES[k] || k} ${groups.get(k).length}`).join(', ')}) · 화살표 ${lines.length}개</p>
    <div class="ed-cols"><div><h3>노드</h3>${kinds.map(k => `<div class="ed-k">${sampleOf(k)}<div><b>${chip(THESIS_ROW[k]?.[3])} ${THESIS_ROW[k] ? `${THESIS_ROW[k][2]} = ${THESIS_ROW[k][0]}` : KIND_NAMES[k] || k} (${groups.get(k).length}개)</b><div class="ed-mean">${THESIS_ROW[k]?.[1] || ''}</div><ul>${groups.get(k).map(t => `<li>${esc(t)}</li>`).join('')}</ul></div></div>`).join('')}</div>
    <div><h3>화살표 (어디에서 어디로)</h3><ul class="ed-lines">${lines.map(t => `<li>${t}</li>`).join('') || '<li>없음</li>'}</ul></div></div>
    <h3>논문 발췌 (4.1 다이어그램의 구성 요소)</h3>
    <p><b>노드.</b> ${THESIS_NODES}</p>
    <figure class="ed-fig"><img src="/assets/thesis/fig4-2.png" alt="논문 그림 4.2: 노드의 종류"></figure>
    <table><caption>표 4.1: 노드의 종류와 표현</caption><tr><th>종류</th><th>나타내는 것</th><th>표현</th></tr>${THESIS_TABLE.map((r, i) => `<tr><td>${chip([null, '#CAE1F8', '#FAEFC5', '#D0EED5', '#FFD2C4', '#FFFFFF'][i])} ${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</table>
    <p>${TAGS}</p>
    <p><b>링크.</b> ${THESIS_LINKS}</p>
    <p class="ed-src">출처: 윤준우, 석사학위논문(2026-11-17 제출본) 4.1절</p></div>`;
  info.addEventListener('click', e => { if (e.target.dataset.act === 'x' || e.target === info) { info.remove(); info = null; } });
  document.body.append(info);
}
// ---- dragging (⌥ + drag) ---------------------------------------------------------------------------------------
let drag = null;
function onDown(ev) {
  if (!ev.altKey || ev.button !== 0) return;
  const h = hit(ev); if (h?.type !== 'el') return;
  ev.preventDefault(); ev.stopImmediatePropagation();
  const sid = h.g.dataset.sid, [dx, dy] = state.pos[sid] || [0, 0];
  drag = { sid, start: h.p, base: [dx, dy], svg: h.svg, before: clone(state) };
}
function onMove(ev) {
  if (!drag) return;
  ev.preventDefault(); ev.stopImmediatePropagation();
  const p = svgPoint(drag.svg, ev); if (!p) return;
  state.pos[drag.sid] = [drag.base[0] + p[0] - drag.start[0], drag.base[1] + p[1] - drag.start[1]];
  apply();
}
function onUp(ev) {
  if (!drag) return;
  ev.preventDefault(); ev.stopImmediatePropagation();
  history.push(drag.before); drag = null; save(); renderBar();
}

// ---- the page's hook -------------------------------------------------------------------------------------------
// Called after each drawing is put on the page: sceneLayer is the element holding the SVG, id the board's id.
export function attachStyleEditor(sceneLayer, id, planDoc = null) {
  layer = sceneLayer; plan = planDoc;
  if (id !== planId) { planId = id; load(); }
  if (!bar) {
    bar = document.createElement('div'); bar.className = 'ed-bar';
    bar.addEventListener('click', onBar); bar.addEventListener('change', onBar);
    document.body.append(bar);
    // on window, capturing: before the drawing's own pan (canvas.js takes the pointer on pointerdown) and the app's
    // pick of a card as a reference (2026-11-24, the user: ⌥ drag moved the canvas; the lines could not be picked)
    window.addEventListener('contextmenu', ev => {
      if (panel?.contains(ev.target) || bar?.contains(ev.target) || info?.contains(ev.target)) return;
      const h = hit(ev); if (!h) return;
      ev.preventDefault(); ev.stopImmediatePropagation(); openPanel(h, ev);
    }, true);
    window.addEventListener('pointerdown', ev => {
      if (panel?.contains(ev.target) || bar?.contains(ev.target) || info?.contains(ev.target)) return;
      if (ev.button === 2) { if (hit(ev)) ev.stopImmediatePropagation(); return; }
      if (panel && ev.button === 0 && !ev.altKey) closePanel();
      onDown(ev);
    }, true);
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    window.addEventListener('mousedown', ev => { if (drag || (ev.altKey && hit(ev)?.type === 'el') || (ev.button === 2 && hit(ev))) ev.stopImmediatePropagation(); }, true);
    window.addEventListener('click', ev => { if (ev.altKey && hit(ev)?.type === 'el') { ev.preventDefault(); ev.stopImmediatePropagation(); } }, true);
    document.addEventListener('keydown', ev => { if ((ev.metaKey || ev.ctrlKey) && ev.key === 'z' && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || '') && !document.activeElement?.isContentEditable) { ev.preventDefault(); undo(); } if (ev.key === 'Escape') closePanel(); });
    const style = document.createElement('style');
    style.textContent = `
      .ed-bar { position: fixed; right: 16px; top: 64px; z-index: 50; display: flex; gap: 6px; align-items: center; padding: 6px 10px; background: #fff; border: 1px solid #d7dce5; border-radius: 10px; box-shadow: 0 4px 14px rgba(20,30,50,.12); font: 13px 'Apple SD Gothic Neo', sans-serif; }
      .ed-bar .ed-title { font-weight: 800; margin-right: 4px; } .ed-bar .ed-hint { color: #7a8396; font-size: 12px; margin-left: 4px; }
      .ed-bar button, .ed-bar select, .ed-panel button, .ed-panel select { font: inherit; padding: 3px 8px; border: 1px solid #cfd5df; border-radius: 6px; background: #fff; cursor: pointer; }
      .ed-bar button:disabled, .ed-panel button:disabled { opacity: .4; cursor: default; }
      .ed-panel { position: fixed; z-index: 60; width: 330px; padding: 10px 12px; background: #fff; border: 1px solid #cfd5df; border-radius: 12px; box-shadow: 0 10px 30px rgba(20,30,50,.18); font: 13px 'Apple SD Gothic Neo', sans-serif; color: #1f2a44; }
      .ed-panel .ed-h { font-weight: 800; margin-bottom: 6px; } .ed-panel .ed-all { display: block; margin: 0 0 8px; color: #34446e; }
      .ed-panel .ed-row { display: flex; align-items: center; gap: 6px; margin: 6px 0; } .ed-panel .ed-row > span { width: 52px; color: #5b6787; flex: none; }
      .ed-panel input[type=range] { flex: 1; } .ed-panel input[type=number] { width: 58px; font: inherit; padding: 2px 4px; border: 1px solid #cfd5df; border-radius: 6px; } .ed-panel small { color: #7a8396; } .ed-panel input[type=color] { width: 34px; height: 26px; padding: 0; border: 1px solid #cfd5df; border-radius: 6px; }
      .ed-panel .ed-note { color: #7a8396; font-size: 12px; margin: 6px 0; } .ed-panel .ed-btns { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; } .ed-panel .ed-foot { border-top: 1px solid #eef1f6; padding-top: 8px; }
      .ed-info { position: fixed; inset: 0; z-index: 70; background: rgba(20,30,50,.35); display: flex; align-items: center; justify-content: center; }
      .ed-info-in { position: relative; width: min(920px, 92vw); max-height: 86vh; overflow: auto; background: #fff; border-radius: 14px; padding: 22px 26px; font: 14px/1.6 'Apple SD Gothic Neo', sans-serif; color: #1f2a44; box-shadow: 0 20px 50px rgba(20,30,50,.25); }
      .ed-info h2 { margin: 0 0 4px; font-size: 20px; } .ed-info h3 { margin: 16px 0 6px; font-size: 15px; } .ed-info .ed-sum { margin: 0; color: #34446e; font-weight: 700; }
      .ed-info .ed-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; } .ed-info ul { margin: 2px 0 8px; padding-left: 18px; } .ed-info .ed-k b { color: #34446e; }
      .ed-info table { border-collapse: collapse; width: 100%; margin: 6px 0 10px; } .ed-info caption { text-align: left; font-weight: 700; margin-bottom: 4px; }
      .ed-info th, .ed-info td { border: 1px solid #dde2ea; padding: 5px 8px; text-align: left; vertical-align: top; } .ed-info th { background: #f4f6fa; }
      .ed-info .ed-src { color: #7a8396; font-size: 12px; }
      .ed-info .ed-k { display: flex; gap: 12px; align-items: flex-start; margin-bottom: 10px; } .ed-info .ed-sample { width: 150px; height: 70px; flex: none; background: #fff; border: 1px solid #eef1f6; border-radius: 8px; }
      .ed-info .ed-mean { color: #5b6787; font-size: 13px; } .ed-info .ed-chip { display: inline-block; width: 14px; height: 14px; border: 1px solid #9aa3b5; border-radius: 3px; vertical-align: -2px; margin-right: 2px; }
      .ed-info .ed-face { border: 0; width: auto; height: auto; } .ed-info .ed-fig { margin: 8px 0; } .ed-info .ed-fig img { width: 100%; border: 1px solid #eef1f6; border-radius: 8px; } .ed-info .ed-x { position: absolute; right: 16px; top: 14px; font: inherit; padding: 3px 10px; border: 1px solid #cfd5df; border-radius: 6px; background: #fff; cursor: pointer; }`;
    document.head.append(style);
    // the handwriting and display fonts offered (Google Fonts)
    const fonts = document.createElement('link'); fonts.rel = 'stylesheet';
    fonts.href = 'https://fonts.googleapis.com/css2?family=Nanum+Gothic:wght@400;700;800&family=Nanum+Myeongjo:wght@400;700&family=Nanum+Pen+Script&family=Nanum+Brush+Script&family=Gowun+Dodum&family=Gothic+A1:wght@400;600;800&family=Noto+Serif+KR:wght@400;600;800&family=Gaegu:wght@400;700&family=Hi+Melody&family=Poor+Story&family=Jua&family=Do+Hyeon&family=Black+Han+Sans&display=swap';
    document.head.append(fonts);
  }
  renderBar();
  apply();
  if (!explained.has(id) && svgOf()?.querySelector('.ed-el')) { explained.add(id); setTimeout(explain, 300); }
}
