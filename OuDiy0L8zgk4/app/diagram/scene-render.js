// Prototype: draws a scene (read from a sketch) as SVG with the plan's exact texts. Picture parts are cut
// from the sketch: a sprite is drawn at its box, from its own place in the sketch or from `src`.
import { urgencyOf } from './plan-model.js?v=mx2itrg8';
import { iconSvg, iconMark, iconFor } from './scene-icons.js?v=mx2itrg8';
import { isGapText, isSlotText, isGapFace, gapField } from './gaps.js?v=mx2itrg8';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const SIZE = { title: 0.034, large: 0.02, normal: 0.0155, small: 0.0125 };
const inside = (p, s) => { const cx = (p.x0 + p.x1) / 2, cy = (p.y0 + p.y1) / 2; return cx >= s.x0 && cx <= s.x1 && cy >= s.y0 && cy <= s.y1; };

// scene, texts: [{ id, text }], size: { width, height }, sketch: data URI -> { svg, missing }
let renders = 0;
// options: highlight (shape ids), nodes (the plan's items, for the look of each card in a clean drawing),
// photos (Map name -> photo URL, for people the app draws)
// The items with a card on the drawing (a text of theirs written in a shape): where the token can go
export function cardNodeIds(scene, texts) {
  const nodeOf = new Map(texts.map(t => [t.id, t.nodeId]));
  return new Set((scene?.shapes || []).filter(s => s.kind !== 'region').flatMap(s => s.textIds || []).map(id => nodeOf.get(id)).filter(Boolean));
}
// work: done at some time (a task, milestone or event, or anything with a date), or the goal it leads to
const isWork = n => !!n && (['task', 'milestone', 'event', 'goal'].includes(n.kind || n.type) || (!!n.date?.start && !['person', 'question', 'constraint'].includes(n.kind || n.type)));
// where the line between two cards meets them: across when they share a row, down when they share a column,
// else straight from border to border
function lineBetween(a, b) {
  const cy = [Math.max(a.y0, b.y0), Math.min(a.y1, b.y1)], cx = [Math.max(a.x0, b.x0), Math.min(a.x1, b.x1)];
  if (cy[1] - cy[0] > 12) { const y = (cy[0] + cy[1]) / 2; return a.x1 <= b.x0 ? [[a.x1, y], [b.x0 - 3, y]] : [[a.x0, y], [b.x1 + 3, y]]; }
  if (cx[1] - cx[0] > 12) { const x = (cx[0] + cx[1]) / 2; return a.y1 <= b.y0 ? [[x, a.y1], [x, b.y0 - 3]] : [[x, a.y0], [x, b.y1 + 3]]; }
  const ca = [(a.x0 + a.x1) / 2, (a.y0 + a.y1) / 2], cb = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  const edge = (s, from, to, back) => {
    const dx = to[0] - from[0], dy = to[1] - from[1], hw = (s.x1 - s.x0) / 2, hh = (s.y1 - s.y0) / 2;
    const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
    return [from[0] + dx * t + (back ? -Math.sign(dx) * 3 : 0), from[1] + dy * t + (back ? -Math.sign(dy) * 3 : 0)];
  };
  return [edge(a, ca, cb, false), edge(b, cb, ca, true)];
}
export function fitLinksToPlan(scene, planLinks, nodeOf, nodeById) {
  const byShape = new Map(scene.shapes.filter(s => s.kind !== 'region').map(s => [s.id, (s.textIds.map(nodeOf).find(n => n && n.kind !== 'person') || s.textIds.map(nodeOf).find(Boolean))?.id]));
  const shapeOf = new Map(); for (const s of scene.shapes) { const id = byShape.get(s.id); if (id && !shapeOf.has(id)) shapeOf.set(id, s); }
  const has = new Set(planLinks.map(l => `${l.from}>${l.to}`));
  // the items whose lines must be the plan's: work, and the memos (2026-11-24, a P24 board: lines the sketch drew to
  // memos were kept as drawn, so two the plan does not have stayed and one pointed the wrong way)
  const work = id => { const n = nodeById.get(id); return isWork(n) || MEMO_KINDS.has(n?.kind || n?.type); };
  const shown = new Set(), out = [];
  for (const l of scene.links || []) {
    const a = byShape.get(l.from), b = byShape.get(l.to);
    if (!a || !b || a === b || !work(a) || !work(b)) { out.push(l); continue; }
    const pointsTo = l.arrow === 'start' ? [b, a] : [a, b];
    if (has.has(`${pointsTo[0]}>${pointsTo[1]}`)) { out.push(l); shown.add(`${pointsTo[0]}>${pointsTo[1]}`); continue; }
    if (has.has(`${pointsTo[1]}>${pointsTo[0]}`)) {
      // the wrong way round: the head goes to the other end
      const turned = l.arrow === 'start' ? { ...l, arrow: 'end' } : l.arrow === 'end' || !l.arrow || l.arrow === 'none' ? { ...l, arrow: 'start' } : l;
      out.push({ ...turned, turned: true }); shown.add(`${pointsTo[1]}>${pointsTo[0]}`); continue;
    }
    // two pieces of work the plan does not link: the line goes
  }
  for (const l of planLinks) {
    const key = `${l.from}>${l.to}`, a = shapeOf.get(l.from), b = shapeOf.get(l.to);
    if (shown.has(key) || !a || !b || a === b || !work(l.from) || !work(l.to)) continue;
    out.push({ id: `plan-${l.id || key}`, from: a.id, to: b.id, points: lineBetween(a, b), arrow: 'end', added: true });
    shown.add(key);
  }
  return out;
}
export function renderScene(scene, texts, size, sketch, options = {}) {
  if (scene.clean) return renderClean(tidyScene(scene, texts, options.nodes), texts, size, sketch, options);
  return scene.textBoxes ? renderOverlay(scene, texts, size, sketch, options) : renderRedraw(scene, texts, size, sketch, options);
}
const shapeBody = (s, attrsExtra = '') => {
  const x = s.x0, y = s.y0, w = s.x1 - s.x0, h = s.y1 - s.y0;
  const ellipse = s.corner === 'circle' || s.kind === 'circle';
  const r = s.corner === 'circle' || s.kind === 'circle' || s.corner === 'pill' ? Math.min(w, h) / 2 : s.corner === 'round' ? Math.min(18, Math.min(w, h) / 4) : 3;
  const attrs = `fill="${s.fill === 'none' ? 'none' : s.fill}" stroke="${s.stroke === 'none' ? 'none' : s.stroke}" stroke-width="${s.strokeWidth || 1.5}" ${s.dashed ? 'stroke-dasharray="8 6"' : ''} ${attrsExtra}`;
  return ellipse ? `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" ${attrs}/>` : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${attrs}/>`;
};
const linkPath = (l, marker) => `<path d="${l.points.map(([px, py], i) => `${i ? 'L' : 'M'}${px},${py}`).join(' ')}" fill="none" stroke="${l.color}" stroke-width="${Math.max(1.5, l.width || 2)}" ${l.dashed ? 'stroke-dasharray="7 6"' : ''} stroke-linejoin="round" ${['end', 'both'].includes(l.arrow) ? `marker-end="url(#${marker(l.color)})"` : ''} ${['start', 'both'].includes(l.arrow) ? `marker-start="url(#${marker(l.color)})"` : ''}/>`;
const markerDefs = (colors, marker) => [...new Set(colors)].map(c => `<marker id="${marker(c)}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${c}"/></marker>`).join('');
const spriteUse = (s, k) => { const src = s.src || s; return `<svg x="${s.x0}" y="${s.y0}" width="${s.x1 - s.x0}" height="${s.y1 - s.y0}" viewBox="${src.x0} ${src.y0} ${src.x1 - src.x0} ${src.y1 - src.y0}" preserveAspectRatio="xMidYMid meet"><use href="#${k}sketch"/></svg>`; };
const textDiv = (text, st, px) => `<div class="sc-t" style="color:#111111;font-weight:${st.weight === 'bold' ? 700 : 500};font-size:${Math.max(7, Math.round(px * 10) / 10)}px">${esc(text)}</div>`;
const fo = (b, cls, inner, align) => `<foreignObject x="${b.x0}" y="${b.y0}" width="${Math.max(1, b.x1 - b.x0)}" height="${Math.max(1, b.y1 - b.y0)}"><div xmlns="http://www.w3.org/1999/xhtml" class="sc-box ${cls}"${align ? ` style="align-items:${align};text-align:${align === 'flex-start' ? 'left' : 'center'}"` : ''}>${inner}</div></foreignObject>`;

// The sketch stays as it is: only the letters of the sheet's texts are painted over with the color under
// them and written again, exactly, at the size the sketch used. What a plan change took away is painted
// over; what it added or moved is drawn in the sketch's colors.
function renderOverlay(scene, texts, { width: W, height: H }, sketch, { highlight = new Set() } = {}) {
  const k = `r${++renders}`;
  const textById = new Map(texts.map(t => [t.id, t.text]));
  const style = new Map((scene.textStyle || []).map(s => [s.id, s]));
  const marker = c => `${k}a${c.replace(/[^0-9a-z]/gi, '')}`;
  const placed = new Set();
  const cards = scene.shapes.filter(s => s.kind !== 'region');
  const cardOf = b => cards.filter(s => inside(b, s)).sort((a, c) => (a.x1 - a.x0) * (a.y1 - a.y0) - (c.x1 - c.x0) * (c.y1 - c.y0))[0];
  const erase = [...(scene.erased || []).map(e => `<rect x="${e.x0}" y="${e.y0}" width="${e.x1 - e.x0}" height="${e.y1 - e.y0}" fill="${e.bg}"/>`),
    ...(scene.erasedLinks || []).map(e => `<path d="${e.points.map(([px, py], i) => `${i ? 'L' : 'M'}${px},${py}`).join(' ')}" fill="none" stroke="${e.bg}" stroke-width="${(e.width || 2) + 8}" stroke-linecap="round" stroke-linejoin="round"/>`)];
  const vectorShapes = scene.shapes.filter(s => s.added || s.moved).map(s => shapeBody(s));
  const vectorLinks = scene.links.filter(l => l.added || l.moved).map(l => linkPath(l, marker));
  const sprites = scene.sprites.filter(p => p.src).map(p => spriteUse(p, k));
  const marks = scene.shapes.filter(s => highlight.has(s.id)).map(s => `<rect x="${s.x0 - 6}" y="${s.y0 - 6}" width="${s.x1 - s.x0 + 12}" height="${s.y1 - s.y0 + 12}" rx="10" fill="none" stroke="#f59e0b" stroke-width="5"/>`);
  // the sketch's letters are painted over and the text written again at the sketch's place and size; a
  // text longer than the sketch's wording may use the free width of its card. Where the sketch wrote the
  // same text (same) but the exact one would have to shrink a lot, the sketch's letters are kept, unless
  // the plan changed the text since.
  const changed = new Set(scene.changedTexts || []);
  const pad = 2;
  const written = scene.textBoxes.map(b => {
    const c = cardOf(b), m = c ? { x0: c.x0 + 2, y0: c.y0 + 2, x1: c.x1 - 2, y1: c.y1 - 2 } : { x0: 0, y0: 0, x1: W, y1: H };
    const cx0 = Math.max(m.x0, b.dropBadge ? b.x0 : b.x0 - pad), cy0 = Math.max(m.y0, b.y0 - pad), cx1 = Math.min(m.x1, b.x1 + pad), cy1 = Math.min(m.y1, b.y1 + pad);
    const cover = b.fresh ? '' : `<rect x="${cx0}" y="${cy0}" width="${Math.max(0, cx1 - cx0)}" height="${Math.max(0, cy1 - cy0)}" fill="${b.bg || '#ffffff'}"/>`;
    if (!textById.has(b.id)) return cover;
    placed.add(b.id);
    if (b.also && textById.has(b.also)) placed.add(b.also);
    const said = b.also && textById.has(b.also) ? `${textById.get(b.id)} ${textById.get(b.also)}` : textById.get(b.id);
    const st = { ...(style.get(b.id) || {}), ...(b.ink ? { color: b.ink } : {}) }, lines = Math.max(1, Math.round(b.lines || 1));
    let x0 = b.x0, x1 = b.x1, up = b.y0, down = b.y1;
    if (c) {
      // free room above and below, for a text that needs more lines than the sketch's wording
      up = c.y0 + 6; down = c.y1 - 6;
      for (const o of [...scene.sprites.filter(p => inside(p, c)), ...scene.textBoxes.filter(o => o !== b && inside(o, c))]) {
        if (o.x1 <= b.x0 || o.x0 >= b.x1) continue;
        if ((o.y0 + o.y1) / 2 < (b.y0 + b.y1) / 2) up = Math.max(up, o.y1 + 3); else down = Math.min(down, o.y0 - 3);
      }
      up = Math.min(up, b.y0); down = Math.max(down, b.y1);
      let left = c.x0 + 6, right = c.x1 - 6;
      const cx = (b.x0 + b.x1) / 2;
      for (const o of [...scene.sprites.filter(p => inside(p, c)), ...scene.textBoxes.filter(o => o !== b && inside(o, c))]) {
        if (o.y1 <= b.y0 || o.y0 >= b.y1) continue;
        if ((o.x0 + o.x1) / 2 < cx) left = Math.max(left, o.x1 + 3); else right = Math.min(right, o.x0 - 3);
      }
      x0 = Math.min(b.x0, left); x1 = Math.max(b.x1, right);
      const half = Math.min(cx - x0, x1 - cx); x0 = cx - half; x1 = cx + half;
    }
    const align = !c && b.x1 - b.x0 > W * 0.12 ? 'flex-start' : null;
    const keep = b.same && !b.fresh && !changed.has(b.id) && !changed.has(b.also) ? ' data-keep="1"' : '';
    return `<g class="sc-w"${keep} data-grow="${up - 1},${down + 1}">${cover}${fo({ x0, y0: b.y0 - 1, x1, y1: b.y1 + 1 }, 'fit', textDiv(b.dropBadge ? said.replace(/^[\u2460-\u2473]\s*/, '') : said, st, ((b.y1 - b.y0) / lines) * 0.82), align)}</g>`;
  });
  // texts a change added, with no place in the sketch: in the free part of their card, or at their label
  // new writing takes the sketch's usual letter size
  const sizes = scene.textBoxes.map(b => ((b.y1 - b.y0) / Math.max(1, Math.round(b.lines || 1))) * 0.82).sort((a, c) => a - c);
  const sketchSize = sizes.length ? sizes[Math.floor(sizes.length / 2)] : W * SIZE.normal;
  const extra = [], fresh = new Set(scene.addedTexts || []);
  for (const s of scene.shapes) {
    const ids = s.textIds.filter(id => textById.has(id) && !placed.has(id) && (s.added || s.moved || fresh.has(id)));
    if (!ids.length) continue;
    ids.forEach(id => placed.add(id));
    const taken = [...scene.textBoxes.filter(b => inside(b, s)), ...scene.sprites.filter(p => inside(p, s))];
    const bottom = Math.max(s.y0, ...taken.filter(t => (t.x0 + t.x1) / 2 > s.x0).map(t => t.y1));
    const area = s.added || !taken.length ? freeArea(s, scene.sprites) : bottom < s.y1 - 14 ? { x: s.x0, y: bottom, w: s.x1 - s.x0, h: s.y1 - bottom } : freeArea(s, scene.sprites);
    const base = Math.min(sketchSize, (area.h / ids.length) * 0.75);
    extra.push(fo({ x0: area.x, y0: area.y, x1: area.x + area.w, y1: area.y + area.h }, s.kind === 'region' ? 'region' : '', ids.map(id => textDiv(textById.get(id), style.get(id) || {}, base)).join('')));
  }
  for (const l of scene.labels || []) if (textById.has(l.id) && !placed.has(l.id) && fresh.has(l.id)) { placed.add(l.id); extra.push(fo(l, 'label', textDiv(textById.get(l.id), style.get(l.id) || {}, (l.y1 - l.y0) * 0.75))); }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="sketch-scene">
<defs>${markerDefs(scene.links.map(l => l.color), marker)}<image id="${k}sketch" href="${sketch}" width="${W}" height="${H}"/></defs>
<use href="#${k}sketch"/>
${erase.join('\n')}
${vectorShapes.join('\n')}
${vectorLinks.join('\n')}
${sprites.join('\n')}
${marks.join('\n')}
${written.join('\n')}
${extra.join('\n')}
</svg>`;
  return { svg, missing: texts.filter(t => !placed.has(t.id)) };
}
// A layout sketch (look: 'sketch') is the plan of the drawing: the app draws the final picture on its
// cards, regions and lines in its own look. Each card takes its look from the state of its item (open: still
// to be checked, done, the goal, else plain), and every text is the plan's exact text. Of the sketch's pixels only
// its pictures are kept (icons, faces), cut out where the sketch drew them; a lab member's face becomes
// the photo, and a person the sketch drew no face for gets the name's initials.
// an item near its date (D-3 to D-Day) and past it (D+1 on): its border and badge
// Three days ahead an item only gets a gray badge: a note, not an alarm. From D-2 a ring goes round it, orange,
// deeper and thicker each day to D-Day, so the eye goes to what is due first; past its date it is red. Light badges take dark letters. Shared with the page's overlay on drawings the app does
// not redraw.
export const URGENT_RAMP = {
  3: { stroke: null, fill: '#eceff3', edge: '#c3c8d2', ink: '#4f5666' },
  // D-2 to D-Day a wide step each: pale and thin, full orange, then near brown and thick
  2: { stroke: '#f8bf94', width: 2.2, fill: '#fde8d6', edge: '#f3a76d', ink: '#8a3f00' },
  1: { stroke: '#ef7b12', width: 3.8, fill: '#ef7b12', edge: '#ef7b12', ink: '#ffffff' },
  0: { stroke: '#9c3600', width: 5.6, fill: '#9c3600', edge: '#9c3600', ink: '#ffffff' },
  overdue: { stroke: '#d93025', width: 5.6, fill: '#d93025', edge: '#d93025', ink: '#ffffff' },
};
// The first and the next item of the key schedule's to-do list, marked on the drawing by default: a ring and a
// numbered badge in the list's blue, strong for the first, light for the next (2026-11-08, 동혁: with no
// badges at all the drawing did not say where to start; the D-day badges on every card had said too much)
export const NEXT_LOOK = [
  { stroke: '#2f6fe0', width: 4.2, fill: '#2f6fe0', edge: '#2f6fe0', ink: '#ffffff', badge: '1 지금' },
  { stroke: '#9db8e6', width: 2.4, fill: '#eef3ff', edge: '#8fb0e6', ink: '#1f4fae', badge: '2 다음' },
];
// The token: the item to do now is filled deep blue with white letters; the step just after it pale blue
// (coming), the step just before it gray (passed), so the eye lands on where the user stands and which way it goes
// the deepest a card gets is still light enough for dark letters (2026-11-08, 동혁: white letters on a deep card
// were hard to read); its border carries the strength
// The work to do now: a blue card, and a thick blue line out of it to the step it leads into (2026-11-08, 동혁)
export const FOCUS_LOOK = { now: { fill: '#9dbcf3', stroke: '#2f6fe0', width: 2.6, line: '#2f6fe0' } };
// A delay: a wide orange arrow behind the cards, from the late work to the last work it reaches
export const DELAY_BAND = '#f59f5c';
// a change not yet confirmed: the old words in light gray, struck through; the tag a calm dark slate, apart from the
// blue (to do now), orange and red (late, deadline) and the card colors of the states
// dot: the dot on a new or changed card, the app's blue (--accent in public/styles.css)
export const CHANGE_LOOK = { was: '#9aa3b5', tag: '#4a5262', dot: '#2f6fe0' };
// its flow, from where the delay starts to the last work it reaches
// start (pale orange) → middle (orange) → the deadline it reaches (red) (2026-11-08, 동혁: red where it ends, the
// same red as the deadline's border). The shape is drawn solid, so these are the colors seen.
export const DELAY_FLOW = { start: '#fdebd9', middle: '#f6b082', end: '#e8806f', cause: '#e8590c' };
export const delayTone = t => (t <= 0.5 ? mixHex(DELAY_FLOW.start, DELAY_FLOW.middle, t * 2) : mixHex(DELAY_FLOW.middle, DELAY_FLOW.end, (t - 0.5) * 2));
const mixHex = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
// A delay and what it reaches: the same kind of ramp as the token's, in orange, deepest where the delay starts
// and paler each step along the arrows to the deadline it reaches (2026-11-08, 동혁: tags and red lines on every
// late card were a mess; the flow of the color shows which way the delay runs)
// The two ends of the ramp; a path of any length fades evenly from the first to the last (depth / deepest).
export const DELAY_LOOK = [
  { fill: '#f8b07c', stroke: '#e8590c', width: 2.6, line: '#e8590c' },
  { fill: '#fff1e6', stroke: '#f2b98c', line: '#f4ad7a' },
];
const mix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
export const delayLook = (d, deepest = 1) => {
  const t = deepest > 0 ? Math.min(1, d / deepest) : 0, [a, b] = DELAY_LOOK;
  if (t === 0) return a;
  return { fill: mix(a.fill, b.fill, t), stroke: mix(a.stroke, b.stroke, t), line: mix(a.line, b.line, t) };
};
export const urgentLook = u => (u ? (u.level === 'overdue' ? URGENT_RAMP.overdue : URGENT_RAMP[Math.max(0, Math.min(3, u.days))]) : null);
export const CLEAN_LOOK = {
  // every letter is black (2026-11-24, 교수님 via the user: navy, gray and colored words read as many colors)
  background: '#ffffff', ink: '#111111', muted: '#111111', line: '#111111',
  // marker tints (2026-11-24 design guide): the icon hues (#54789A, #E0603A) at OKLCH L 0.90 C 0.040, laid on once,
  // a little down and right of the outline; the post-it's yellow
  // the post-it is white, as the thesis's memo (2026-11-24, the user), its folded corner light gray
  tintBlue: '#CAE1F8', tintRed: '#FFD2C4', postIt: '#FFFFFF', postItFold: '#E4E4E4', calendarBand: '#ECECEC',
  // each kind its color, as the thesis's table 4.1 has it (2026-11-24, the user: back to the thesis until the shapes
  // are decided again), laid on as the same light marker (OKLCH L 0.90-0.95, C 0.04-0.06): work light blue, dated
  // events and deadlines light yellow, results light green, the goal vermilion pink
  kindTint: { task: '#CAE1F8', event: '#FAEFC5', milestone: '#FAEFC5', deliverable: '#D0EED5' },
  region: { fill: '#f5f7fc', stroke: '#b4bdd3', dashed: true },
  decided: { fill: '#ffffff', stroke: '#111111' },
  // still to be confirmed: drawn like any card, its words ending in "?" (2026-11-24, the thesis 4.1: a dashed card said
  // nothing on the screen)
  open: { fill: '#ffffff', stroke: '#111111' },
  // what is still to be filled in (a blank node, like a card still to be confirmed): one look, gray dashed; the
  // app turns it orange while its item is pointed at (2026-11-08, 동혁)
  blank: { fill: '#ffffff', stroke: '#9aa3b5', dashed: true },
  // finished: gray, like a square already passed (2026-11-08, 동혁: one look for all the work behind)
  done: { fill: '#eceef2', stroke: '#a9b0bd', tick: '#6b7385' },
  goal: { fill: '#ffffff', stroke: '#111111', tint: 'red' },
  plain: { fill: '#ffffff', stroke: '#111111' },
};
const AVATAR = ['#7aa6e8', '#e89a7a', '#7cc4a4', '#c49ae0', '#e8c46a', '#8fb8c9', '#e48fb0', '#a3b46c'];
const hue = name => AVATAR[[...String(name)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7) % AVATAR.length];
// the short name on a portrait: the given name of a three-letter Korean name, else the first letters
const initials = name => { const n = String(name).replace(/\(.*?\)/g, '').trim().split(/\s+/)[0] || '?'; return /^[가-힣]{3}$/.test(n) ? n.slice(1) : [...n].slice(0, 2).join(''); };
const PERSON_SPRITE = /사람|얼굴|인물|초상|person|face/i;
// a card's date line ("12/8(화)", "11/24(화)~12/1(화)", "12월 8일")
const DAY = '(\\d{1,2}\\/\\d{1,2}|\\d{1,2}월\\s*\\d{1,2}일)(\\s*\\([월화수목금토일]\\))?(\\s*(오전|오후|\\d{1,2}:\\d{2}))?';
const DATE_LINE = new RegExp(`^\\s*${DAY}(\\s*[~–-]\\s*${DAY})?\\s*(까지)?\\s*$`);
const isDateText = t => DATE_LINE.test(String(t));
// how wide a line of text is at font size f (estimated: the drawing is a string, nothing is measured)
// (measured 2026-11-24 in the app's font at 600: Hangul about 0.87em, a space 0.25em; a little over, to be safe)
const charWidth = (ch, f) => (/[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(ch) ? f * 0.9 : /\s/.test(ch) ? f * 0.28 : /[0-9]/.test(ch) ? f * 0.6 : /[A-Z]/.test(ch) ? f * 0.66 : /[()\/~.,:\-]/.test(ch) ? f * 0.4 : f * 0.55);
const textWidth = (t, f) => [...String(t)].reduce((a, ch) => a + charWidth(ch, f), 0);
// greedy wrap at the spaces: { lines, width } of text t at size f in at most max wide
function wrapText(t, f, max) {
  const lines = [];
  let cur = '';
  for (const word of String(t).split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && textWidth(next, f) > max) { lines.push(cur); cur = word; } else cur = next;
  }
  if (cur) lines.push(cur);
  return { lines: Math.max(1, lines.length), width: Math.max(0, ...lines.map(l => textWidth(l, f))) };
}
// how far a card may reach from its middle, sideways and up/down: it takes at most half of the free space to each
// thing beside it, less gap, so two cards growing toward each other still keep 2 x gap between them
function roomAround(s, obstacles, gap) {
  const hw = (s.x1 - s.x0) / 2, hh = (s.y1 - s.y0) / 2;
  let x = Infinity, y = Infinity;
  for (const o of obstacles) {
    if (o === s || o.id === s.id) continue;
    const overlapY = o.y0 < s.y1 && o.y1 > s.y0, overlapX = o.x0 < s.x1 && o.x1 > s.x0;
    if (overlapY && !overlapX) x = Math.min(x, hw + Math.max(0, (o.x0 >= s.x1 ? o.x0 - s.x1 : s.x0 - o.x1) / 2 - gap));
    if (overlapX && !overlapY) y = Math.min(y, hh + Math.max(0, (o.y0 >= s.y1 ? o.y0 - s.y1 : s.y0 - o.y1) / 2 - gap));
  }
  return { x: Math.max(hw, x), y: Math.max(hh, y) };
}
// Lines meet their nodes at the middle of a side (2026-11-24): the sketch's lines met cards anywhere along an edge.
// A line from a card or circle (from / to) or from a face (an end within a face's picture) is drawn again between
// the two: from the middle of the side of each that faces the other, straight when the two line up, else in right
// angles (side to side through the middle between them). A line to anything else keeps its sketched path.
function centerLinks(scene, faces, u) {
  const byId = new Map(scene.shapes.map(s => [s.id, s]));
  const box = (id, pt) => {
    const s = id && byId.get(id);
    if (s && s.kind !== 'region') return { ...s, face: false };
    const f = pt && faces.find(a => pt[0] >= a.x0 - u && pt[0] <= a.x1 + u && pt[1] >= a.y0 - u && pt[1] <= a.y1 + u);
    return f ? { x0: f.x0, y0: f.y0, x1: f.x1, y1: f.y1, face: true } : null;
  };
  const mid = b => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  // the side of b facing point p: 'h' (left or right) or 'v' (top or bottom), and its middle
  const side = (b, p) => {
    const [cx, cy] = mid(b), dx = p[0] - cx, dy = p[1] - cy, w = b.x1 - b.x0, h = b.y1 - b.y0;
    if (b.face) return { dir: Math.abs(dx) * h >= Math.abs(dy) * w ? 'h' : 'v', at: [cx, cy] };
    return Math.abs(dx) * h >= Math.abs(dy) * w ? { dir: 'h', at: [dx >= 0 ? b.x1 : b.x0, cy] } : { dir: 'v', at: [cx, dy >= 0 ? b.y1 : b.y0] };
  };
  return (scene.links || []).map(l => {
    const pts = l.points;
    if (!pts || pts.length < 2) return l;
    const a = box(l.from, pts[0]), b = box(l.to, pts.at(-1));
    if (!a || !b || a === b) return l;
    const sa = side(a, mid(b)), sb = side(b, mid(a)), p = sa.at, q = sb.at;
    // a face and a card side by side (or one above the other): one straight line at the card's middle, meeting the
    // circle wherever that height (or column) crosses it, instead of a turn
    const straightToFace = (f, sf, card, sc) => {
      if (!f.face || card.face || sf.dir !== sc.dir) return null;
      const [cx, cy] = mid(f), r = Math.min(f.x1 - f.x0, f.y1 - f.y0) / 2, k = sf.dir === 'h' ? 1 : 0, along = sc.at[k], off = along - (k ? cy : cx);
      if (Math.abs(off) > r * 0.8) return null;
      const reach = Math.sqrt(r * r - off * off), toward = sc.at[1 - k] > (k ? cx : cy) ? 1 : -1;
      return k ? [[cx + toward * reach, along], sc.at] : [[along, cy + toward * reach], sc.at];
    };
    const faceLine = straightToFace(a, sa, b, sb) || (() => { const r = straightToFace(b, sb, a, sa); return r && [r[1], r[0]]; })();
    if (faceLine) return { ...l, points: faceLine };
    // a face's end on its edge toward the other, so the line stops at the circle
    const edge = (f, from, to) => { if (!f.face) return from; const r = Math.min(f.x1 - f.x0, f.y1 - f.y0) / 2, dx = to[0] - from[0], dy = to[1] - from[1], n = Math.hypot(dx, dy) || 1; return [from[0] + (dx / n) * r, from[1] + (dy / n) * r]; };
    let path;
    // nearly in line (within half a letter): one straight line at their common middle
    if (sa.dir === 'v' && sb.dir === 'v' && Math.abs(p[0] - q[0]) < 0.5 * u) { const x = (p[0] + q[0]) / 2; path = [[x, p[1]], [x, q[1]]]; }
    else if (sa.dir === 'h' && sb.dir === 'h' && Math.abs(p[1] - q[1]) < 0.5 * u) { const y = (p[1] + q[1]) / 2; path = [[p[0], y], [q[0], y]]; }
    else if (Math.abs(p[0] - q[0]) < 1 || Math.abs(p[1] - q[1]) < 1) path = [p, q];
    else if (sa.dir === 'h' && sb.dir === 'h') { const mx = (p[0] + q[0]) / 2; path = [p, [mx, p[1]], [mx, q[1]], q]; }
    else if (sa.dir === 'v' && sb.dir === 'v') { const my = (p[1] + q[1]) / 2; path = [p, [p[0], my], [q[0], my], q]; }
    else path = sa.dir === 'h' ? [p, [q[0], p[1]], q] : [p, [p[0], q[1]], q];
    path[0] = edge(a, path[0], path[1]); path[path.length - 1] = edge(b, path.at(-1), path.at(-2));
    return { ...l, points: path };
  });
}
// A line's path with its turns rounded (2026-11-24, the user: the turns were sharp; the sketch bends them round).
// Each turn is a curve of radius r, smaller where a stretch is short; the last stretch keeps `keep` straight for the
// arrowhead drawn over it.
// a smooth curve through the points (Catmull-Rom as cubic Bezier pieces), as public/diagram/plan-links.js draws a
// curved line the image model drew
export function smoothPath(points) {
  const f = v => Math.round(v * 10) / 10;
  if (points.length < 3) return `M${points.map(p => `${f(p[0])},${f(p[1])}`).join(' L')}`;
  let d = `M${f(points[0][0])},${f(points[0][1])}`;
  for (let k = 0; k < points.length - 1; k++) {
    const p0 = points[Math.max(0, k - 1)], p1 = points[k], p2 = points[k + 1], p3 = points[Math.min(points.length - 1, k + 2)];
    d += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)},${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)},${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])},${f(p2[1])}`;
  }
  return d;
}
export function roundedPath(pts, r, keep = 0) {
  if (!pts?.length) return '';
  const out = [`M${pts[0][0]},${pts[0][1]}`];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i - 1], [px, py] = pts[i], [bx, by] = pts[i + 1];
    const la = Math.hypot(px - ax, py - ay), lb = Math.hypot(bx - px, by - py);
    const room = Math.min(i === 1 ? la : la / 2, i === pts.length - 2 ? Math.max(0, lb - keep) : lb / 2);
    const rr = Math.min(r, room);
    if (rr < 1 || !la || !lb) { out.push(`L${px},${py}`); continue; }
    const p1 = [px - ((px - ax) / la) * rr, py - ((py - ay) / la) * rr], p2 = [px + ((bx - px) / lb) * rr, py + ((by - py) / lb) * rr];
    out.push(`L${p1[0]},${p1[1]}`, `Q${px},${py} ${p2[0]},${p2[1]}`);
  }
  if (pts.length > 1) out.push(`L${pts.at(-1)[0]},${pts.at(-1)[1]}`);
  return out.join(' ');
}
// the kinds drawn as memos (thesis 4.1: questions, ideas, hypotheses, conditions; an item still to be confirmed too)
const MEMO_KINDS = new Set(['question', 'idea', 'hypothesis', 'note', 'constraint', 'risk']);
// the kinds drawn as a calendar page (thesis 4.1 일정: events, deadlines, milestones), and its band's height in u
// (off for now, 2026-11-24: back to the thesis's colored cards until the kinds' shapes are decided again)
const CALENDAR_KINDS = new Set([]);
const CALENDAR_BAND = 1.6;
// Fit each item's card to its words (the design guide, 2026-11-24). A card keeps its middle; it never grows past the
// sketch's box except to match the height of cards beside it. Lines that ended on a card are carried on to its new edge.
function fitCards(scene, { usual: u, nodeOf, textById, isCircle, bigCircle, boxes = 'fit' }) {
  const changed = new Map(), lineH = 1.3;
  // the items' cards (a person's circle, a region, a card with a person's name in it are left as they are)
  const cards = [];
  const shapes = scene.shapes.map(s => {
    if (s.kind === 'region' || isCircle(s) || bigCircle(s) || !s.textIds?.length) return s;
    const item = s.textIds.map(nodeOf).find(n => n && n.kind !== 'person');
    if (!item || s.textIds.some(id => nodeOf(id)?.kind === 'person')) return s;
    const words = s.textIds.map(id => textById.get(id)).filter(t => t && !isSlotText(t));
    if (!words.length) return s;
    const kind = item.kind || item.type;
    const c = { ...s, words, memo: MEMO_KINDS.has(kind) || item.data?.status === 'open', calendar: CALENDAR_KINDS.has(kind), ox0: s.x0, ox1: s.x1, oy0: s.y0, oy1: s.y1, fitted: true };
    cards.push(c); changed.set(s.id, c);
    return c;
  });
  if (!cards.length) return scene;
  const plain = cards.filter(c => !c.memo);
  // the words a card holds beside its icon (a calendar page's date goes on its band, not here)
  const bodyWords = c => (c.calendar ? c.words.filter(t => !isDateText(t.text)) : c.words);
  // the height the words need at card width w (side padding pad); a calendar page adds its band
  const heightAt = (c, w, pad) => { const room = Math.max(2 * u, w - 2 * u - 2 * pad - 12); let hh = 0; for (const t of bodyWords(c)) { const f = isDateText(t.text) ? 0.8 * u : u; hh += wrapText(t.text, f, room).lines * lineH * f; } return Math.max(hh, 1.5 * u) + 1.7 * u + (c.calendar ? CALENDAR_BAND * u : 0); };
  // the narrowest card in which the words take at most two lines (a date always one), never below the longest word
  const twoLineWidth = (c, pad) => {
    let wt = 0;
    for (const t of bodyWords(c)) {
      const f = isDateText(t.text) ? 0.8 * u : u, full = textWidth(t.text, f);
      // a date whole, or its two ends when it is a span ("11/24(화)~" and "12/1(화)": it may wrap after the "~")
      if (isDateText(t.text)) { wt = Math.max(wt, ...String(t.text).split('~').map((p, i, all) => textWidth(i < all.length - 1 ? `${p}~` : p, f))); continue; }
      if (full <= 2 * u) { wt = Math.max(wt, full); continue; }
      let lo = Math.min(full, 2 * u), hi = full;
      for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (wrapText(t.text, f, mid).lines <= 2) hi = mid; else lo = mid; }
      wt = Math.max(wt, hi, ...String(t.text).split(/\s+/).map(w => textWidth(w, f)));
    }
    return wt + 2 * u + 2 * pad + 12;   // icon 1.5u and its 0.5u gap, the padding, the word box's own 6px each side
  };
  // One size for every card on the drawing (2026-11-24, the user: cards of every size looked uneven): as wide as the
  // widest card's words need in two lines (at most 12u), no wider than the most crowded row of cards allows, and as
  // tall as the tallest words need at that width. A row sketched too short for that narrows the padding to 0.5u.
  const sameRow = (a, b) => Math.min(a.oy1, b.oy1) - Math.max(a.oy0, b.oy0) >= 0.5 * Math.min(a.oy1 - a.oy0, b.oy1 - b.oy0);
  const rows = [];
  for (const c of [...plain].sort((a, b) => (a.oy0 + a.oy1) - (b.oy0 + b.oy1))) {
    const row = rows.find(r => r.some(o => sameRow(o, c)));
    if (row) row.push(c); else rows.push([c]);
  }
  const span = row => [Math.min(...row.map(c => c.ox0)), Math.max(...row.map(c => c.ox1))];
  let pad = u, W = Math.min(12 * u, Math.max(...plain.map(c => twoLineWidth(c, u)), 6 * u));
  const share = Math.min(Infinity, ...rows.filter(r => r.length > 1).map(r => { const [a, b] = span(r); return (b - a - (r.length - 1) * 2 * u) / r.length; }));
  if (share < W) { pad = 0.5 * u; W = Math.max(Math.min(share, Math.min(12 * u, Math.max(...plain.map(c => twoLineWidth(c, pad))))), 5 * u); }
  // the height: what the words need at that width, but never more than two lines of name, a date line and (on a
  // calendar page) its band, so one long card does not make every card tall and empty (2026-11-24, the user)
  const capFor = c => 1.7 * u + 2 * lineH * u + (bodyWords(c).some(t => isDateText(t.text)) ? lineH * 0.8 * u : 0) + (c.calendar ? CALENDAR_BAND * u : 0);
  const H = plain.length ? Math.max(...plain.map(c => Math.min(heightAt(c, W, pad), capFor(c)))) : 4 * u;
  for (const c of plain) c.tight = pad < u;
  // Trial (2026-11-24, the user: "boundingbox에 맞게 노드그려야 할지도?"): the cards stay where the sketch drew them,
  // so the post-its, tags and lines the sketch drew round them still meet them. A row of cards takes the row's
  // middle width (never reaching into a neighbour); 'sketch' also keeps the row's sketched height, 'place' gives every
  // card one height fitted to the words, as above. A post-it sharing a row of cards takes the row's height.
  if (boxes === 'sketch' || boxes === 'place') {
    const median = xs => { const v = [...xs].sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
    const memoRows = new Map();
    // only a post-it standing between the row's cards (a column of post-its beside the row keeps its own boxes;
    // 2026-11-24: two post-its of a column took one row's height and middle and covered each other)
    for (const m of cards.filter(c => c.memo)) { const mx = (m.ox0 + m.ox1) / 2, row = rows.find(r => r.some(o => sameRow(o, m)) && mx > Math.min(...r.map(o => o.ox1)) && mx < Math.max(...r.map(o => o.ox0))); if (row) memoRows.set(m, row); }
    const sized = [];
    for (const row of rows) {
      const all = [...row, ...[...memoRows].filter(([, r]) => r === row).map(([m]) => m)].sort((a, b) => (a.ox0 + a.ox1) - (b.ox0 + b.ox1));
      const wMed = median(row.map(c => c.ox1 - c.ox0)), cy = row.reduce((a, c) => a + (c.oy0 + c.oy1) / 2, 0) / row.length;
      all.forEach((c, i) => {
        const cx = (c.ox0 + c.ox1) / 2, near = [all[i - 1], all[i + 1]].filter(Boolean).map(o => Math.abs((o.ox0 + o.ox1) / 2 - cx) / 2 - u);
        const w = c.memo ? c.ox1 - c.ox0 : Math.min(wMed, ...near.map(d => 2 * d));
        Object.assign(c, { x0: cx - w / 2, x1: cx + w / 2, cy, inRow: true });
        sized.push({ c, row });
      });
    }
    const hOf = row => boxes === 'sketch' ? median(row.map(c => c.oy1 - c.oy0)) : null;
    let Hp = 0;
    if (boxes === 'place') for (const c of plain) { const w = c.x1 - c.x0; c.tight = twoLineWidth(c, u) > w; Hp = Math.max(Hp, Math.min(heightAt(c, w, c.tight ? 0.5 * u : u), capFor(c))); }
    for (const { c, row } of sized) { const h = hOf(row) ?? Hp; Object.assign(c, { y0: c.cy - h / 2, y1: c.cy + h / 2 }); }
    for (const m of cards.filter(c => c.memo && !c.inRow)) Object.assign(m, { x0: m.ox0, x1: m.ox1, y0: m.oy0, y1: m.oy1 });
  } else for (const row of rows) {
    row.sort((a, b) => a.ox0 - b.ox0);
    const [s0, s1] = span(row), n = row.length, cy = row.reduce((a, c) => a + (c.oy0 + c.oy1) / 2, 0) / n;
    const gap = n > 1 ? Math.max(2 * u, (s1 - s0 - n * W) / (n - 1)) : 0;
    let x = n > 1 ? (s0 + s1) / 2 - (n * W + (n - 1) * gap) / 2 : (row[0].ox0 + row[0].ox1) / 2 - W / 2;
    for (const c of row) { Object.assign(c, { x0: x, x1: x + W, y0: cy - H / 2, y1: cy + H / 2 }); x += W + gap; }
  }
  // a memo: a post-it on the box the sketch drew for it, its size and place as the picture has them (2026-11-24, the
  // user: square post-its sized from the cards came out small, their letters tiny, and piled on one another; the
  // post-it should follow the picture, not its words). Its words are fitted into that box like any other.
  if (boxes === 'fit') for (const m of cards.filter(c => c.memo)) Object.assign(m, { x0: m.ox0, x1: m.ox1, y0: m.oy0, y1: m.oy1 });
  if (!changed.size) return scene;
  // A card the row moved sideways takes along the person drawn right above or below it: the face, the name under
  // it and the line between them (2026-11-24, the user: the lines from the faces no longer met their cards)
  let sprites = scene.sprites || [], textBoxes = scene.textBoxes, labels = scene.labels, sceneLinks = scene.links || [];
  const isFace = p => PERSON_SPRITE.test(p.what || '');
  const grow = (b, m) => ({ x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m });
  const near = (b, pt) => pt[0] >= b.x0 && pt[0] <= b.x1 && pt[1] >= b.y0 && pt[1] <= b.y1;
  for (const c of plain) {
    const dx = (c.x0 + c.x1) / 2 - (c.ox0 + c.ox1) / 2;
    if (Math.abs(dx) < 0.5) continue;
    const old = { x0: c.ox0, x1: c.ox1, y0: c.y0, y1: c.y1 };
    const faces = sprites.filter(p => isFace(p) && !p.movedWith && (p.x0 + p.x1) / 2 > c.ox0 && (p.x0 + p.x1) / 2 < c.ox1
      && (p.y1 <= c.y0 + 2 ? c.y0 - p.y1 : p.y0 - c.y1) < 9 * u && (p.y1 <= c.y0 + 2 || p.y0 >= c.y1 - 2));
    for (const f of faces) {
      const zone = grow(f, 2.5 * u), name = b => { const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2; return cx > f.x0 - u && cx < f.x1 + u && cy > f.y0 && cy < f.y1 + 3 * u; };
      sprites = sprites.map(p => (p === f ? { ...p, x0: p.x0 + dx, x1: p.x1 + dx, src: p.src || p, movedWith: c.id } : p));
      if (textBoxes) textBoxes = textBoxes.map(b => (name(b) ? { ...b, x0: b.x0 + dx, x1: b.x1 + dx } : b));
      if (labels) labels = labels.map(b => (name(b) ? { ...b, x0: b.x0 + dx, x1: b.x1 + dx } : b));
      // the line from this face to this card (one end by the face or its name, the other on the card as sketched)
      sceneLinks = sceneLinks.map(l => {
        const a = l.points?.[0], b = l.points?.at(-1);
        if (!a || !b) return l;
        const joins = (near(zone, a) && near(grow(old, u), b)) || (near(zone, b) && near(grow(old, u), a));
        return joins ? { ...l, points: l.points.map(([x, y]) => [x + dx, y]) } : l;
      });
    }
  }
  // a line's end on a card that shrank: carried on along its last stretch to the card's new edge
  const entry = (r, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    let t0 = 0, t1 = Infinity;
    for (const [p, d, lo, hi] of [[a[0], dx, r.x0, r.x1], [a[1], dy, r.y0, r.y1]]) {
      if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return null; continue; }
      let ta = (lo - p) / d, tb = (hi - p) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    }
    return t0 <= t1 && t0 > 0 ? [a[0] + dx * t0, a[1] + dy * t0] : null;
  };
  const inRect = (r, p) => p[0] > r.x0 && p[0] < r.x1 && p[1] > r.y0 && p[1] < r.y1;
  // a stretch that does not point at the card's new box: its end goes to the nearest point of the box's edge
  const nearest = (r, p) => [Math.min(r.x1, Math.max(r.x0, p[0])), Math.min(r.y1, Math.max(r.y0, p[1]))];
  const links = sceneLinks.map(l => {
    if (!l.points || l.points.length < 2) return l;
    const pts = l.points.map(p => [...p]);
    const from = l.from && changed.get(l.from), to = l.to && changed.get(l.to);
    if (from && !inRect(from, pts[1])) pts[0] = entry(from, pts[1], pts[0]) || nearest(from, pts[0]);
    if (to && !inRect(to, pts.at(-2))) pts[pts.length - 1] = entry(to, pts.at(-2), pts.at(-1)) || nearest(to, pts.at(-1));
    return { ...l, points: pts };
  });
  return { ...scene, shapes, links, sprites, ...(textBoxes ? { textBoxes } : {}), ...(labels ? { labels } : {}) };
}

// The image model places a card's caption (its date, "11월 말 가정") by eye and often a card off: it adds a
// card the plan does not have, or writes the dates of a row one column late, and asking it again does not help
// (2026-11-06: four drawings in a row of one plan, each checked and asked to fix). The plan knows whose caption
// each is, so the app decides: a caption stays where the sketch wrote it only when the nearest card there is its
// own item's; otherwise it goes just above its card. A card with no plan text on it is not an item of the
// plan: it goes, with the pictures in it and the lines that end on it.
export function tidyScene(scene, texts, nodes = []) {
  const textById = new Map(texts.map(t => [t.id, t]));
  const people = new Set(nodes.filter(n => n.kind === 'person').map(n => n.id));
  const card = s => s.kind !== 'region' && s.kind !== 'circle' && s.corner !== 'circle';
  const planned = s => s.textIds.some(id => textById.has(id));
  const near = (b, s, pad) => b.x1 >= s.x0 - pad && b.x0 <= s.x1 + pad && b.y1 >= s.y0 - pad && b.y0 <= s.y1 + pad;
  // a slot the sketch drew for a blank ("담당: ?") and the reading took for a card of its own: the blank goes in
  // its item's card (below) and the slot is no card. When the reading missed that card, a card is drawn
  // round the item's own texts and the slots near them.
  const slot = s => card(s) && s.textIds.length && s.textIds.every(id => isSlotText(textById.get(id)));
  const slots = scene.shapes.filter(slot);
  const rebuilt = [];
  for (const s of slots) {
    const nodeId = textById.get(s.textIds[0])?.nodeId;
    if (scene.shapes.some(o => !slot(o) && card(o) && o.textIds.some(id => textById.get(id)?.nodeId === nodeId)) || rebuilt.some(r => r.node === nodeId)) continue;
    const own = [...(scene.textBoxes || []), ...(scene.labels || [])].filter(b => textById.get(b.id)?.nodeId === nodeId && !isGapText(textById.get(b.id)));
    // none of the item's own words were found: no card to draw round them (2026-11-08: a card round the slot and
    // the pictures near it alone spread over half the drawing, held no text, and took the arrows under it away)
    if (!own.length) continue;
    const parts = [...own, ...slots.filter(o => textById.get(o.textIds[0])?.nodeId === nodeId)];
    const pictures = (scene.sprites || []).filter(p => parts.some(b => Math.abs((p.y0 + p.y1) / 2 - (b.y0 + b.y1) / 2) < (b.y1 - b.y0) * 3 && (p.x1 > b.x0 - (p.x1 - p.x0) * 1.6 && p.x0 < b.x1 + 8)));
    const all = [...parts, ...pictures], pad = 18;
    rebuilt.push({ node: nodeId, shape: { ...s, id: `${s.id}-card`, dashed: false, x0: Math.min(...all.map(b => b.x0)) - pad, y0: Math.min(...all.map(b => b.y0)) - pad, x1: Math.max(...all.map(b => b.x1)) + pad, y1: Math.max(...all.map(b => b.y1)) + pad, textIds: own.map(b => b.id).filter((id, i, a) => a.indexOf(id) === i) } });
  }
  // a slot that got no card of its own goes with the lines to it (2026-11-08: a line drawn to the blank of an item
  // that had no card was left pointing at nothing)
  const lost = slots.filter(s => !rebuilt.some(r => r.shape.id === `${s.id}-card`));
  const toLost = l => lost.some(s => s.id === l.from || s.id === l.to || [l.points[0], l.points.at(-1)].some(([px, py]) => px >= s.x0 - 6 && px <= s.x1 + 6 && py >= s.y0 - 6 && py <= s.y1 + 6));
  if (slots.length) scene = { ...scene, shapes: [...scene.shapes.filter(s => !slots.includes(s)), ...rebuilt.map(r => r.shape)], links: (scene.links || []).filter(l => !toLost(l)) };
  // the goal's card the sketch drew with its flag but without its words (2026-11-24, a P24 board: the empty card was
  // left out and the drawing had no goal): the goal's words go into it
  const placed = new Set([...scene.shapes.flatMap(s => s.textIds || []), ...(scene.labels || []).map(l => l.id)]);
  const goalWords = texts.filter(t => t.nodeId && !placed.has(t.id) && !isGapText(t) && nodes.some(n => n.id === t.nodeId && (n.kind || n.type) === 'goal'));
  const flagged = goalWords.length && scene.shapes.find(s => card(s) && !planned(s) && (scene.sprites || []).some(p => /flag|깃발/i.test(p.what || '') && inside(p, s)));
  if (flagged) scene = { ...scene, shapes: scene.shapes.map(s => (s === flagged ? { ...s, textIds: goalWords.map(t => t.id) } : s)) };
  const empty = scene.shapes.filter(s => card(s) && !planned(s));
  const ends = l => [l.points[0], l.points.at(-1)].map(([x, y]) => ({ x0: x, y0: y, x1: x, y1: y }));
  const shapes = scene.shapes.filter(s => !empty.includes(s));
  const sprites = (scene.sprites || []).filter(p => !empty.some(s => inside(p, s)));
  const links = (scene.links || []).filter(l => !empty.some(s => ends(l).some(e => near(e, s, 14))));
  // the cards of each item: the cards its name (any of its texts) is written on
  const cards = shapes.filter(s => card(s) && planned(s));
  const cardsOf = new Map();
  for (const s of cards) for (const id of s.textIds) { const n = textById.get(id)?.nodeId; if (n) cardsOf.set(n, [...(cardsOf.get(n) || []), s]); }
  const gap = (b, s) => Math.hypot(Math.max(0, s.x0 - b.x1, b.x0 - s.x1), Math.max(0, s.y0 - b.y1, b.y0 - s.y1));
  const nearest = b => cards.reduce((best, s) => (!best || gap(b, s) < gap(b, best) ? s : best), null);
  let textBoxes = [...(scene.textBoxes || [])], labels = [...(scene.labels || [])];
  // an item's blanks ("담당자: ?") are part of its card: one the sketch wrote beside the card (or did not write)
  // is written in the card, at its foot
  const blanks = texts.filter(t => isSlotText(t) && cardsOf.has(t.nodeId) && !cards.some(s => s.textIds.includes(t.id)));
  let shapesOut = shapes;
  if (blanks.length) {
    const into = new Map();
    for (const t of blanks) { const s = cardsOf.get(t.nodeId)[0]; into.set(s.id, [...(into.get(s.id) || []), t.id]); }
    const gone = new Set(blanks.map(t => t.id));
    textBoxes = textBoxes.filter(b => !gone.has(b.id)); labels = labels.filter(l => !gone.has(l.id));
    shapesOut = shapes.map(s => (into.has(s.id) ? { ...s, textIds: [...s.textIds, ...into.get(s.id)] } : s));
  }
  // captions: the texts of an item drawn on a card that the card does not hold itself
  const captions = texts.filter(t => t.nodeId && !isGapText(t) && !people.has(t.nodeId) && cardsOf.has(t.nodeId) && !cards.some(s => s.textIds.includes(t.id)));
  const moved = [];
  // a moved caption takes the letter height the sketch gave its captions, so it matches the ones left in place
  const ids = new Set(captions.map(t => t.id));
  const heights = textBoxes.filter(b => ids.has(b.id) && Math.round(b.lines || 1) === 1).map(b => b.y1 - b.y0).sort((a, b) => a - b);
  const usual = heights.length ? heights[Math.floor(heights.length / 2)] : null;
  for (const t of captions) {
    const own = cardsOf.get(t.nodeId);
    const at = [...textBoxes.filter(b => b.id === t.id), ...labels.filter(l => l.id === t.id)];
    const right = b => own.includes(nearest(b));
    if (at.length && at.every(right)) continue;
    textBoxes = textBoxes.filter(b => b.id !== t.id || right(b));
    labels = labels.filter(l => l.id !== t.id || right(l));
    if ([...textBoxes, ...labels].some(b => b.id === t.id)) continue;
    const s = own[0], h = usual || Math.max(18, at[0] ? at[0].y1 - at[0].y0 : 0);
    moved.push({ id: t.id, x0: s.x0, x1: s.x1, y0: s.y0 - 6 - h, y1: s.y0 - 6, lines: 1 });
  }
  if (!empty.length && !moved.length && !blanks.length && textBoxes.length === (scene.textBoxes || []).length && labels.length === (scene.labels || []).length) return scene;
  // with letter boxes the moved captions are letter boxes too (their size is read from them), else labels
  return { ...scene, shapes: shapesOut, sprites, links, ...(scene.textBoxes ? { textBoxes: [...textBoxes, ...moved], labels } : { labels: [...labels, ...moved] }) };
}

// today (the app's date): an unfinished item near or past its date gets a colored border and a D-day badge
function renderClean(scene, texts, { width: W, height: H }, sketch, { highlight = new Set(), nodes = [], photos = new Map(), today = null, urgency = false, next = [], focus = null, delay = null, links: planLinks = null, changes = null, now = null, cardBoxes = 'place', modelLines = null, modelLinks = [], modelGaps = [] } = {}) {
  const k = `c${++renders}`;
  // changed items' tags, in the drawing's pixels, for the page to make them pressable
  const changeTags = [];
  const L = CLEAN_LOOK;
  const textById = new Map(texts.map(t => [t.id, t]));
  const nodeById = new Map(nodes.map(n => [n.id, n]));
  const style = new Map((scene.textStyle || []).map(s => [s.id, s]));
  const nodeOf = id => nodeById.get(textById.get(id)?.nodeId);
  const placed = new Set();
  // letters at the sketch's size: each text where the sketch wrote it, else the sketch's usual size
  const boxes = new Map((scene.textBoxes || []).map(b => [b.id, b]));
  const sizes = [...boxes.values()].map(b => ((b.y1 - b.y0) / Math.max(1, Math.round(b.lines || 1))) * 0.82).sort((a, c) => a - c);
  const usual = sizes.length ? sizes[Math.floor(sizes.length / 2)] : W * SIZE.normal;
  const px = usual / 16;   // one pixel of the design guide (written for u = 16px) at this drawing's letter size
  // in a card every text is one size (2026-11-08, 동혁: cards read the sketch's letter heights and came out
  // 20 to 28px, so like cards did not look alike); a card too small for it shrinks its words to fit
  let inCardText = false;
  const sizeOf = id => {
    const st = style.get(id)?.size;
    if (st === 'title') return Math.max(usual * 1.5, W * 0.022);
    if (inCardText) return usual * (st === 'large' ? 1.15 : st === 'small' ? 0.9 : 1);
    const b = boxes.get(id);
    const own = b ? ((b.y1 - b.y0) / Math.max(1, Math.round(b.lines || 1))) * 0.82 : usual;
    return Math.max(usual * 0.8, Math.min(own, usual * 1.3)) * (st === 'large' ? 1.15 : st === 'small' ? 0.9 : 1);
  };
  const line = (id, extra = '') => {
    placed.add(id);
    const st = style.get(id) || {}, node = nodeOf(id);
    const color = cardInk && st.size !== 'title' ? cardInk : L.ink;
    // a done item's text from before the done mark was the app's own carries its old mark ("형성 연구 완료 ✔ 완료"):
    // the card's ✓ says it now
    // a blank: the field's name and an empty slot, in a dashed box, smaller than the card's words
    if (isGapText(textById.get(id)) && !isSlotText(textById.get(id))) return `<div class="sc-t sc-blank" style="color:${L.ink};font-weight:700;font-size:${Math.round(sizeOf(id) * 10) / 10}px${extra}">${esc(textById.get(id).text)}</div>`;
    if (isSlotText(textById.get(id))) {
      // the card's own words, a little smaller and muted: "날짜 ____"
      const f = Math.round(usual * 0.9 * 10) / 10;
      return `<div class="sc-t sc-blank"><span class="sc-un-pill" data-un="${esc(textById.get(id).nodeId || '')}" style="display:inline-flex;align-items:baseline;gap:${Math.round(f * 0.3)}px;color:${cardInk || '#5b6787'};font-weight:500;font-size:${f}px;line-height:1.3">${esc(gapField(textById.get(id).text))}<span style="display:inline-block;width:${Math.round(f * 2.2)}px;border-bottom:1.5px solid currentColor"></span></span></div>`;
    }
    let said = node?.done ? String(textById.get(id).text).replace(/\s*[✔✓☑]\s*(완료)?\s*$/, '') || textById.get(id).text : textById.get(id).text;
    // an item still to be confirmed ends in a question mark (the thesis 4.1)
    if (inCardText && node?.data?.status === 'open' && !/[?？]\s*$/.test(said)) said = `${said}?`;
    // what these words were before the change the user has not confirmed yet: gray and struck through, before them
    const was = inCardText ? changes?.get(textById.get(id).nodeId)?.was?.get(id) : null;
    const before = was ? `<span class="sc-was" style="color:${CHANGE_LOOK.was};text-decoration:line-through;font-weight:500">${esc(was)}</span> ` : '';
    // the guide's letters: an item's name 600 and its date 0.8u 400 in a card, a person's name 700, titles 700
    const dateLine = inCardText && isDateText(said);
    if (dateLine) said = said.replace(/~/g, '~\u200b');   // a span may wrap after its "~"

    const weight = st.size === 'title' || node?.kind === 'person' ? 700 : inCardText ? (dateLine ? 400 : 600) : st.weight === 'bold' ? 700 : 500;
    const size = dateLine ? usual * 0.8 : sizeOf(id);
    // a word joined by a hyphen ("e-rights") is never broken at it (2026-11-24: "e-" ended a line, "rights" began the next)
    const whole = esc(said).replace(/[A-Za-z0-9]+(?:-[A-Za-z0-9]+)+/g, w => `<span style="white-space:nowrap">${w}</span>`);
    return `<div class="sc-t" style="color:${color};font-weight:${weight};font-size:${Math.round(size * 10) / 10}px${extra}">${before}${whole}</div>`;
  };
  // a card's words, its blanks together on one line at its foot; ink: the card's own letter color (the token's white)
  let cardInk = null;
  const cardLines = (ids, ink = null) => {
    cardInk = ink; inCardText = true;
    // a blank is not written in the card (2026-11-08, 동혁: "날짜 ____" in it read as a box in the card): the card is
    // dashed, and what is missing is a tag on its border while it is pointed at (see blankTags)
    const words = ids.filter(id => !isSlotText(textById.get(id)));
    for (const id of ids) if (isSlotText(textById.get(id))) placed.add(id);
    let out = words.map(id => line(id)).join('');
    // words of a changed item that are gone with nothing in their place: gray, struck through, at the card's foot
    const gone = [...new Set(words.map(id => textById.get(id)?.nodeId).filter(Boolean))].flatMap(id => changes?.get(id)?.gone || []);
    if (gone.length) out += gone.map(text => `<div class="sc-t sc-was" style="color:${CHANGE_LOOK.was};text-decoration:line-through;font-weight:500;font-size:${Math.round(usual * 0.9 * 10) / 10}px">${esc(text)}</div>`).join('');
    cardInk = null; inCardText = false;
    return out;
  };
  // small tags on a card's top border: what it is missing (orange, while pointed at), how late it is and what a
  // delay reaches (red, always). from: 'left' or 'right' end of the border.
  // where a single tag from the left of a border sits (as borderTags puts it)
  const tagBox = (x, y, w, label) => {
    const f = Math.round(usual * 0.78 * 10) / 10, th = f * 1.55, pad = Math.min(14, w * 0.08);
    const tw = [...label].reduce((a, c) => a + f * (/[가-힣]/.test(c) ? 0.98 : 0.6), 0) + f * 1.1;
    return { x: x + pad, y: y - th / 2, w: tw, h: th };
  };
  const borderTags = (x, y, w, labels, { fill, stroke = fill, ink, from = 'left' }) => {
    const f = Math.round(usual * 0.78 * 10) / 10, th = f * 1.55, pad = Math.min(14, w * 0.08);
    const sized = labels.map(label => ({ label, tw: [...label].reduce((a, c) => a + f * (/[가-힣]/.test(c) ? 0.98 : 0.6), 0) + f * 1.1 }));
    let tx0 = from === 'left' ? x + pad : x + w - pad - sized.reduce((a, t) => a + t.tw + f * 0.4, -f * 0.4);
    return sized.map(({ label, tw }) => {
      const out = `<rect x="${tx0}" y="${y - th / 2}" width="${tw}" height="${th}" rx="${th / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1.4"/><text x="${tx0 + tw / 2}" y="${y}" text-anchor="middle" dominant-baseline="central" fill="${ink}" font-weight="700" font-size="${f}">${esc(label)}</text>`;
      tx0 += tw + f * 0.4;
      return out;
    }).join('');
  };
  const lookOf = s => {
    if (s.kind === 'region') return L.region;
    if (s.textIds.some(id => isGapText(textById.get(id)) && !isSlotText(textById.get(id)))) return L.blank;
    const node = s.textIds.map(nodeOf).find(Boolean);
    if (!node) return L.plain;
    // where the user stands, the step passed and the step coming (the goal keeps its look unless it is the one to do now)
    const item = s.textIds.map(nodeOf).find(n => n && n.kind !== 'person') || node;
    // a card missing a date or an owner is drawn as it is, with a "기한: ?" tag on its border (see missing below)
    const unfinishedHere = node.data?.status === 'open';
    const step = focus?.steps?.get(item.id);
    const plain = unfinishedHere ? L.open : L.decided;
    if (step === 0) return { ...FOCUS_LOOK.now, dashed: unfinishedHere };
    // the steps before and after keep their own look: the thick blue line out of the item to do now says where it goes
    // the item to do now is a ring outside its card (see the shapes), not a color: it shows on a delayed card too
    // (2026-11-08, 동혁: an orange delay hid the blue token)
    if (node.done || node.data?.status === 'done') return L.done;
    if (node.kind === 'goal') return L.goal;
    // a card still missing something (a blank written in it) is itself unfinished: dashed like a card still to be
    // confirmed, its blank plain words in it, never a box in the card (2026-11-08, 동혁: no node inside a node)
    const unfinished = node.data?.status === 'open';
    // only what still needs checking looks apart; who proposed an item, or whether it is a hypothesis, is not
    // drawn (2026-11-08, 동혁: the yellow 'proposed' and violet 'hypothesis' cards said nothing the plan needs)
    return unfinished ? L.open : L.decided;
  };
  const isCircle = s => s.kind === 'circle' || s.corner === 'circle';
  const center = b => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  const overlapOf = (a, b) => { const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0); return w > 0 && h > 0 ? (w * h) / Math.max(1, Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0))) : 0; };
  // a place too small for letters (a text the sketch did not draw) is no place
  const sane = b => b.x1 - b.x0 >= 8 && b.y1 - b.y0 >= 6;
  // a big circle (a Venn of teams) is drawn like a region, in a color of its own; its texts go where the
  // sketch wrote them (each part of the Venn), not in its middle
  const VENN = ['#3b6fd8', '#2f9e6a', '#8a5bd1', '#d9822b', '#c0477a'];
  const bigCircle = s => isCircle(s) && s.kind !== 'region' && (s.x1 - s.x0) * (s.y1 - s.y0) > W * H * 0.03;
  // The design guide (2026-11-24, 회의자료/2026-11-24_교수미팅/다이어그램_디자인규칙_초안.md), in u = the usual letter size:
  // a card fits its words (padding 0.75u above and below, 1u at the sides, icon 1.5u and a 0.5u gap, at most 12u
  // wide), cards side by side are as tall as the tallest, a memo is a post-it on the box the sketch drew. The sketch
  // gives each card's place (its middle); the card shrinks round it, and the lines to it are carried on to its new edge.
  scene = fitCards(scene, { usual, nodeOf, textById, isCircle, bigCircle, boxes: cardBoxes });
  // the letter match is exact: every place it found a text, the text is written there (a text the
  // sketch wrote twice is written twice); the reading AI's own places count only for texts it did not find
  // a card's blank is written by its card only: every date blank reads "날짜: ?", so the letter match puts all
  // of them on the first one, and each would come back as a stray second blank (2026-11-08)
  const inCard = new Set(scene.shapes.flatMap(s => s.textIds || []));
  const allBoxes = (scene.textBoxes || []).filter(b => textById.has(b.id) && sane(b) && !(isSlotText(textById.get(b.id)) && inCard.has(b.id)));
  const found = new Map(); for (const b of allBoxes) found.set(b.id, (found.get(b.id) || 0) + 1);
  const multi = new Set([...found].filter(([, n]) => n > 1).map(([id]) => id));
  const aiLabels = (scene.labels || []).filter(l => textById.has(l.id) && sane(l) && !found.has(l.id) && !allBoxes.some(b => overlapOf(l, b) > 0.5));

  // people: an empty circle (or a face the sketch drew anyway) with a name just below or beside it
  const named = [...aiLabels, ...allBoxes];
  const isPerson = id => { const t = textById.get(id), node = nodeOf(id); return node?.kind === 'person' || photos.has(t?.text) || (node && photos.has(node.name)); };
  const anchors = [
    ...scene.shapes.filter(s => isCircle(s) && !bigCircle(s) && s.kind !== 'region' && (!s.textIds.length || s.textIds.every(id => isPerson(id) || isGapFace(textById.get(id))))),
    // a person drawn inside the card of a piece of work is that card's icon, not a face (2026-11-24: "교수님 원고 컨펌"
    // carried a person picture that came out as a face above its words); the card gets the app's icon instead
    ...scene.sprites.filter(p => PERSON_SPRITE.test(p.what || '') && !/icon|아이콘/i.test(p.what || '') && !scene.shapes.some(s => s.kind !== 'region' && !bigCircle(s) && inside(p, s)
      && s.textIds.some(id => { const n = nodeOf(id); return n && n.kind !== 'person'; }) && !s.textIds.some(isPerson))),
  ];
  // one person the sketch reading gave twice (a circle and the face drawn in it): the larger one only; the other is
  // drawn neither as a face nor as a shape
  const faceCircles = new Map();   // a person's name -> the circle drawn for them (for the lines the sketch left out)
  const faceDupes = new Set();
  {
    const area = b => (b.x1 - b.x0) * (b.y1 - b.y0);
    const shared = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)) / Math.min(area(a), area(b));
    const kept = [];
    for (const a of [...anchors].sort((x, y) => area(y) - area(x))) if (!kept.some(k => shared(k, a) > 0.3)) kept.push(a);
    for (const a of anchors) if (!kept.includes(a)) faceDupes.add(a);
    anchors.splice(0, anchors.length, ...anchors.filter(a => kept.includes(a)));
  }
  const portraits = [], taken = new Set();
  // People come first in this person-centered diagram (2026-11-24, the user): a face is larger than the tallest card,
  // 1.2 times it, where the things around leave room; the name under it moves down by as much
  const tallCard = Math.max(0, ...scene.shapes.filter(o => o.fitted && !o.memo).map(o => o.y1 - o.y0));
  const faceObstacles = [...scene.shapes.filter(o => o.kind !== 'region' && !bigCircle(o)), ...anchors];
  const labelShift = new Map();
  for (const a of anchors) {
    const w = a.x1 - a.x0, h = a.y1 - a.y0, [cx] = center(a);
    let name = a.textIds?.find(id => isPerson(id) || isGapFace(textById.get(id)));
    if (!name) {
      const near = named.filter(t => (isPerson(t.id) || isGapFace(textById.get(t.id))) && !taken.has(t.id)).map(t => {
        const [tx, ty] = center(t);
        const below = ty > a.y1 - h * 0.3 && ty < a.y1 + h * 1.3 && Math.abs(tx - cx) < w * 0.9 + (t.x1 - t.x0) / 2;
        const beside = Math.abs(ty - (a.y0 + a.y1) / 2) < h * 0.7 && ((t.x0 > a.x1 - 4 && t.x0 < a.x1 + w * 1.2) || (t.x1 < a.x0 + 4 && t.x1 > a.x0 - w * 1.2));
        return below || beside ? { id: t.id, d: Math.hypot(tx - cx, ty - (a.y0 + a.y1) / 2) } : null;
      }).filter(Boolean).sort((x, y) => x.d - y.d)[0];
      name = near?.id;
    }
    const who = name ? (nodeOf(name)?.name || textById.get(name).text) : null;
    if (name) taken.add(name);
    const d0 = Math.min(w, h), room = roomAround(a, faceObstacles.filter(o => o !== a), usual);
    // 1.35 times the cards' height (2026-11-24, the user: first 1.2 was too big with close-up faces; with the portraits
    // down to the chest, 1.0 came out too small), grown only as far as there is room
    const want = tallCard ? 1.35 * tallCard : d0;
    const d = want <= d0 ? want : Math.max(d0, Math.min(want, 2 * Math.min(room.x - (w - d0) / 2, room.y - (h - d0) / 2)));
    const x = cx - d / 2, y = (a.y0 + a.y1) / 2 - d / 2, r = d / 2, grow = d / d0;
    if (who && !faceCircles.has(who)) faceCircles.set(who, { x0: x, y0: y, x1: x + d, y1: y + d, id: a.id });
    if (grow !== 1 && name) labelShift.set(name, (labelShift.get(name) || 0) + (d - d0) / 2);
    // the place of a person nobody is named for yet: an empty face, dashed, with a question mark
    if (name && isGapFace(textById.get(name))) {
      const g = textById.get(name), un = esc((g.items || [g.nodeId]).filter(Boolean).join(' '));
      portraits.push(`<circle class="sc-un" data-un="${un}" cx="${x + r}" cy="${y + r}" r="${r}" fill="#ffffff" stroke="#9aa3b5" stroke-width="${Math.max(2, d * 0.04)}" stroke-dasharray="${Math.max(4, d * 0.09)} ${Math.max(3, d * 0.06)}"/><text x="${x + r}" y="${y + r}" text-anchor="middle" dominant-baseline="central" class="sc-un-q" data-un="${un}" fill="#9aa3b5" font-weight="800" font-size="${Math.round(d * 0.5)}">?</text>`);
      if (a.textIds?.length) { placed.add(name); portraits.push(`<foreignObject x="${cx - w}" y="${a.y1 + 2}" width="${2 * w}" height="${usual * 1.6}"><div xmlns="http://www.w3.org/1999/xhtml" class="sc-box label">${line(name)}</div></foreignObject>`); }
      continue;
    }
    const photo = who && (photos.get(who) || photos.get(textById.get(name)?.text));
    // every face has the outline the cards have (2026-11-24, the user: the faces stood apart with none)
    const ring = `<circle class="ed-outline" cx="${x + r}" cy="${y + r}" r="${r}" fill="none" stroke="${L.decided.stroke}" stroke-width="${1.5 * px}"/>`;
    // under every face, a light blue marker ring a little down and right (2026-11-24 design guide)
    // the design workshop's editor (style-editor.js) finds each person as one group
    portraits.push(`<g class="ed-el" data-el="person" data-kind="person" data-sid="${esc(a.id || who || name || '')}" data-box="${x},${y},${d},${d}">`);
    portraits.push(`<circle class="ed-tint" cx="${x + r + 2 * px}" cy="${y + r + 2 * px}" r="${r + 5 * px}" fill="${L.tintBlue}" filter="url(#${k}edge)"/>`);
    // The face the sketch drew is not shown (2026-11-24, the user: the faces were going back to a Ghibli look; the
    // sketch draws them after the old anime reference). Until the person's portrait arrives (lib/avatars.mjs, about
    // half a minute) the circle holds a plain figure in the board's ink: a head and shoulders, nothing of anyone's look.
    const wait = !photo && sketch;   // also a circle with the name in it (no colored disc with initials; 2026-11-24, the user)
    portraits.push(wait ? `<clipPath id="${k}f${portraits.length}"><circle cx="${x + r}" cy="${y + r}" r="${r}"/></clipPath><g clip-path="url(#${k}f${portraits.length})"><rect x="${x}" y="${y}" width="${d}" height="${d}" fill="#ffffff"/><path d="M${x + 0.16 * d} ${y + 1.02 * d}C${x + 0.18 * d} ${y + 0.74 * d} ${x + 0.32 * d} ${y + 0.66 * d} ${x + r} ${y + 0.66 * d}C${x + 0.68 * d} ${y + 0.66 * d} ${x + 0.82 * d} ${y + 0.74 * d} ${x + 0.84 * d} ${y + 1.02 * d}Z" fill="${L.tintBlue}" stroke="${L.ink}" stroke-width="${1.5 * px}"/><circle cx="${x + r}" cy="${y + 0.42 * d}" r="${0.17 * d}" fill="#ffffff" stroke="${L.ink}" stroke-width="${1.5 * px}"/></g>${ring}`
      : photo
      // a portrait made apart (lib/avatars.mjs) comes with the square its circle shows, so the head fills the circle
      ? typeof photo === 'object'
        ? `<clipPath id="${k}f${portraits.length}"><circle cx="${x + r}" cy="${y + r}" r="${r}"/></clipPath><g clip-path="url(#${k}f${portraits.length})"><rect x="${x}" y="${y}" width="${d}" height="${d}" fill="#ffffff"/><svg x="${x}" y="${y}" width="${d}" height="${d}" viewBox="${photo.crop.join(' ')} ${photo.crop[2]}" preserveAspectRatio="xMidYMid slice"><image href="${esc(photo.href)}" width="${photo.size[0]}" height="${photo.size[1]}"/></svg></g>${ring}`
        : `<clipPath id="${k}f${portraits.length}"><circle cx="${x + r}" cy="${y + r}" r="${r}"/></clipPath><image href="${esc(photo)}" x="${x}" y="${y}" width="${d}" height="${d}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${k}f${portraits.length})"/>${ring}`
      : `<circle cx="${x + r}" cy="${y + r}" r="${r}" fill="${who ? hue(who) : '#c9cfdc'}"/>${ring}<text x="${x + r}" y="${y + r}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-weight="700" font-size="${Math.round(d * (who && initials(who).length > 1 ? 0.34 : 0.42))}">${esc(who ? initials(who) : '?')}</text>`);
    // a name written inside the circle goes just below it
    if (a.textIds?.length && name) { placed.add(name); portraits.push(`<foreignObject x="${cx - w}" y="${a.y1 + 2}" width="${2 * w}" height="${usual * 1.6}"><div xmlns="http://www.w3.org/1999/xhtml" class="sc-box label">${line(name)}</div></foreignObject>`); }
    portraits.push('</g>');
  }
  const portraitShapes = new Set(anchors.filter(a => a.textIds));
  // The sketch's other pictures (icons, objects) are no longer cut out (2026-11-24, 교수님 via the user: their colors
  // differed card to card and so did their place in the card). Every card of an item carries the app's icon instead,
  // in the same four colors, right before its words with the same gap (cardIcon below).
  const pictures = [];
  const iconSize = Math.round(usual * 1.5), iconGap = Math.round(usual * 0.5);
  const cardIcon = s => {
    if (s.kind === 'region' || s.memo || bigCircle(s) || anchors.some(a => a !== s && inside(a, s))) return null;
    const item = s.textIds.map(nodeOf).find(n => n && n.kind !== 'person');
    // without the plan's item (an older drawing), the icon the app gave the card when it added it (giveIcon)
    return item ? iconFor(item) : (scene.sprites || []).find(p => p.icon && inside(p, s))?.icon || null;
  };

  const radius = (s, w, h) => s.corner === 'pill' ? Math.min(w, h) / 2 : s.kind === 'region' ? 14 : Math.min(12, Math.min(w, h) / 4);
  const drawnIn = new Map();  // text id -> the shapes that wrote it
  const inked = [];  // cards with letters of their own color (the token): their pictures go light on it
  let vennIndex = 0;
  const shapes = scene.shapes.filter(s => !portraitShapes.has(s) && !faceDupes.has(s)).map(s => {
    const x = s.x0, y = s.y0, w = s.x1 - s.x0, h = s.y1 - s.y0;
    if (bigCircle(s)) {
      const c = VENN[vennIndex++ % VENN.length];
      return { region: true, svg: `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${c}" fill-opacity="0.08" stroke="${c}" stroke-width="2.2"/>`, inner: '' };
    }
    const node = s.textIds.map(nodeOf).find(Boolean);
    // a card with faces on it holds the people's names too: its date is the item's, not a person's
    const item = s.textIds.map(nodeOf).find(n => n && n.kind !== 'person') || node;
    // D-day rings and badges only when asked: the key schedule's to-do list says what is due (2026-11-08)
    // the to-do list's first two (next: their ids in order) are marked by default
    const rank = s.kind !== 'region' && item ? next.indexOf(item.id) : -1;
    const dday = rank < 0 && urgency && s.kind !== 'region' ? urgencyOf(item, today) : null;
    const urgent = rank >= 0 ? { level: `next r${rank + 1}`, badge: NEXT_LOOK[rank].badge } : dday, alarm = rank >= 0 ? NEXT_LOOK[rank] : urgentLook(dday);
    // the card keeps its own look (its state); nearness to its date is a ring around it, apart from the card,
    // like the key schedule's highlight (2026-11-06, 동혁: a recolored border was lost among the card colors)
    const look = lookOf(s);
    if (look.ink === '#ffffff') inked.push(s);
    const sw = look.width || (s.kind === 'region' ? 1.6 : 1.5 * px);
    // the marker under the outline: the goal vermilion, the item to do now blue (the outline itself is not filled,
    // so the tint shows; a white card first keeps the lines under it hidden)
    // (a look with a fill of its own, as done or the old focus look, keeps it)
    const ownFill = look.fill && look.fill !== '#ffffff' && !look.tint;
    // the work to do now is not set apart by color (2026-11-24, the user): every card wears its kind's color
    const tint = s.kind === 'region' || s.memo || ownFill ? null : look.tint === 'red' ? L.tintRed : L.kindTint[item?.kind || item?.type] || null;
    // what is still to be filled in carries the items it is for, so pointing at one of them turns it orange
    const gapText = s.textIds.map(id => textById.get(id)).find(t => isGapText(t) && !isSlotText(t));
    const unIds = look.dashed && s.kind !== 'region' ? (gapText ? gapText.items || [gapText.nodeId] : [item?.id]).filter(Boolean) : [];
    const attrs = `fill="${look.fill}" stroke="${look.stroke}" stroke-width="${sw}" ${look.dashed ? 'stroke-dasharray="9 6"' : ''}${unIds.length ? ` class="sc-un" data-un="${esc(unIds.join(' '))}"` : ''}`;
    // the D-day badge, large, on the ring's bottom right corner and half outside it (the top right is a gap's "?")
    let badge = '';
    if (alarm) {
      const g = alarm.stroke ? 5 + alarm.width / 2 : 3;
      const ring = !alarm.stroke ? '' : isCircle(s)
        ? `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2 + g}" ry="${h / 2 + g}" fill="none" stroke="${alarm.stroke}" stroke-width="${alarm.width}"/>`
        : `<rect x="${x - g}" y="${y - g}" width="${w + 2 * g}" height="${h + 2 * g}" rx="${radius(s, w, h) + g}" fill="none" stroke="${alarm.stroke}" stroke-width="${alarm.width}"/>`;
      const f = Math.round(usual * 1.02 * 10) / 10, bh = f * 1.6, bw = [...urgent.badge].reduce((a, c) => a + f * (/[가-힣]/.test(c) ? 0.98 : 0.62), 0) + f * 1.2, bx = x + w + g - bw * 0.72, by = y + h + g - bh / 2;
      badge = `<g class="sc-urgent ${urgent.level}" data-node="${esc(item.id)}">${ring}<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="${bh / 2}" fill="${alarm.fill}" stroke="${alarm.edge}" stroke-width="1.4"/><text x="${bx + bw / 2}" y="${by + bh / 2}" text-anchor="middle" dominant-baseline="central" fill="${alarm.ink}" font-weight="800" font-size="${f}">${urgent.badge}</text></g>`;
    }
    const o = 3 * px, rr = radius(s, w, h);
    // a memo: a post-it as the sketch drew it, its bottom-right corner folded up, its marker laid on once
    const c = 1.1 * usual, sheet = `M${x} ${y}H${x + w}V${y + h - c}L${x + w - c} ${y + h}H${x}Z`, fold = `M${x + w} ${y + h - c}L${x + w - c} ${y + h - c}L${x + w - c} ${y + h}Z`;
    const body = s.memo
      ? `<path d="${sheet}" fill="#ffffff"/><path d="${sheet}" transform="translate(${o} ${o})" fill="${L.postIt}" filter="url(#${k}edge)"/><path d="${fold}" fill="${L.postItFold}"/><path d="${sheet}" fill="none" stroke="${look.stroke}" stroke-width="${sw}" stroke-linejoin="round"/><path d="${fold}" fill="none" stroke="${look.stroke}" stroke-width="${sw}" stroke-linejoin="round"/>`
      : s.calendar ? (() => {
        // a calendar page (2026-11-24): a light gray band on top for its date, two binder rings over its top edge
        const band = CALENDAR_BAND * usual, bandPath = `M${x} ${y + band}V${y + rr}a${rr} ${rr} 0 0 1 ${rr} -${rr}H${x + w - rr}a${rr} ${rr} 0 0 1 ${rr} ${rr}V${y + band}Z`;
        const ring = f => `<rect x="${x + w * f - 3 * px}" y="${y - 0.5 * usual}" width="${6 * px}" height="${usual}" rx="${3 * px}" fill="#ffffff" stroke="${look.stroke}" stroke-width="${sw}"/>`;
        return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rr}" fill="#ffffff"/>${tint ? `<rect x="${x + o}" y="${y + o}" width="${w}" height="${h}" rx="${rr}" fill="${tint}" filter="url(#${k}edge)"/>` : ''}<path d="${bandPath}" fill="${L.calendarBand}"/><path d="M${x} ${y + band}H${x + w}" stroke="${look.stroke}" stroke-width="${sw * 0.7}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rr}" ${attrs.replace(/fill="[^"]*"/, 'fill="none"')}/>${ring(0.28)}${ring(0.72)}`;
      })()
      : isCircle(s) ? `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" ${attrs}/>`
      : tint ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rr}" fill="#ffffff"/><rect x="${x + o}" y="${y + o}" width="${w}" height="${h}" rx="${rr}" fill="${tint}" filter="url(#${k}edge)"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rr}" ${attrs.replace(/fill="[^"]*"/, 'fill="none"')}/>`
      : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rr}" ${attrs}/>`;
    const mark = highlight.has(s.id) ? `<rect x="${x - 6}" y="${y - 6}" width="${w + 12}" height="${h + 12}" rx="${radius(s, w, h) + 6}" fill="none" stroke="#f59e0b" stroke-width="5"/>` : '';
    // the sketch's own check mark on the card says it already
    const ticked = (scene.sprites || []).some(p => /check/i.test(p.what || '') && p.x0 >= x - 2 && p.x1 <= x + w + 2 && p.y0 >= y - 2 && p.y1 <= y + h + 2);
    const tick = node?.done && !ticked ? `<text x="${x + w - 8}" y="${y + 6}" text-anchor="end" dominant-baseline="hanging" fill="${L.done.tick}" font-weight="700" font-size="${Math.round(usual * 1.1)}">✓</text>` : '';
    // texts keep clear of a portrait inside the card
    // the words inside the guide's padding: 0.75u above and below, 1u at the sides (a post-it 0.75u all round)
    let tx = x, ty = y, tw = w, th = h;
    if (s.kind !== 'region' && !isCircle(s) && s.fitted) {
      // the padding gives way before the words do: the box keeps room for the icon (or one line) and a little more
      const least = Math.max(s.memo ? 0 : iconSize, 1.3 * usual) + 6;
      const py0 = Math.max(0, Math.min(0.75 * usual, (h - least) / 2)), px0 = Math.max(0.25 * usual, Math.min(s.memo ? 0.75 * usual : s.tight ? 0.5 * usual : usual, (w - 3 * usual) / 2));
      tx = x + px0; ty = y + py0; tw = Math.max(1, w - 2 * px0); th = Math.max(1, h - 2 * py0);
      if (s.calendar) { const band = CALENDAR_BAND * usual; ty = Math.max(ty, y + band); th = Math.max(1, y + h - py0 - ty); }
    }
    if (s.kind !== 'region') for (const a of [...anchors, ...pictures]) {
      if (a === s || !inside(a, s)) continue;
      const free = [
        { x: tx, y: Math.max(ty, a.y1), w: tw, h: ty + th - Math.max(ty, a.y1) },
        { x: Math.max(tx, a.x1), y: ty, w: tx + tw - Math.max(tx, a.x1), h: th },
        { x: tx, y: ty, w: Math.min(tx + tw, a.x0) - tx, h: th },
      ].filter(r => r.w > 20 && r.h > 14).sort((a, b) => b.w * b.h - a.w * a.h)[0];
      if (free) ({ x: tx, y: ty, w: tw, h: th } = free);
    }
    const ids = s.textIds.filter(id => textById.has(id) && (!placed.has(id) || multi.has(id)));
    for (const id of ids) drawnIn.set(id, [...(drawnIn.get(id) || []), s]);
    // the icon, then the words, as one row in the middle of the card: the icon always just left of the words
    const icon = ids.length ? cardIcon(s) : null;
    const dateIds = s.calendar ? ids.filter(id => isDateText(textById.get(id)?.text)) : [];
    for (const id of dateIds) placed.add(id);
    const bodyIds = ids.filter(id => !dateIds.includes(id));
    const words = bodyIds.length ? cardLines(bodyIds, look.ink || null) : '';
    const bandText = dateIds.length ? `<text x="${x + w / 2}" y="${y + (CALENDAR_BAND * usual) / 2 + px}" text-anchor="middle" dominant-baseline="central" font-weight="700" font-size="${Math.round(usual * 0.85 * 10) / 10}" fill="${L.ink}">${esc(dateIds.map(id => textById.get(id).text).join(' '))}</text>` : '';
    // a post-it's words sit in its middle, as a card's do (2026-11-24, the user: they leaned to the left)
    const content = s.memo ? `<div class="sc-words" style="display:flex;flex-direction:column;align-items:center;text-align:center;gap:2px;width:100%">${words}</div>` : icon
      ? `<div class="sc-row" style="display:flex;flex-direction:row;align-items:center;justify-content:center;gap:${iconGap}px;max-width:100%">${iconMark(icon, iconSize, look.ink || undefined)}<div class="sc-words" style="display:flex;flex-direction:column;align-items:flex-start;text-align:left;gap:2px;min-width:0">${words}</div></div>`
      : words;
    const inner = ids.length ? `<foreignObject x="${tx}" y="${ty}" width="${tw}" height="${th}"><div xmlns="http://www.w3.org/1999/xhtml" class="sc-box ${s.kind === 'region' ? 'region' : ''}${s.fitted ? ' fit-pad' : ''}">${content}</div></foreignObject>` : '';
    // what the card is missing (its slots), drawn as tags on its top border below
    const missing = s.kind === 'region' ? [] : s.textIds.map(id => textById.get(id)).filter(t => isSlotText(t));
    // a late piece of work says so on its border, always (its delay's stream opens when it is picked)
    if (item && s.kind !== 'region' && delay?.late?.has(item.id)) {
      const days = delay.late.get(item.id);
      badge += `<g class="sc-late" data-node="${esc(item.id)}">${borderTags(x, y, w, [days > 0 ? `${days}일 늦음` : '시간 지남'], { fill: DELAY_FLOW.cause, ink: '#ffffff', from: 'right' })}</g>`;
    }
    // a changed item says so with a small blue dot in its top right corner: filled for a new item, a ring for a
    // changed one. A tag with the word on it covered the lines and cards under the card (2026-11-15, 동혁); the page's
    // summary says what the two dots mean. Pressing the dot confirms the item.
    const changed = s.kind === 'region' ? [] : [...new Set(s.textIds.map(id => textById.get(id)?.nodeId).filter(id => id && changes?.has(id)))];
    if (changed.length) {
      const label = changed.every(id => changes.get(id).kind === 'new') ? '새로' : '바뀜';
      const r = Math.round(usual * 0.4 * 10) / 10, cx = x + w - r * 0.5, cy = y + r * 0.5;
      // the place to press is a little larger than the dot
      changeTags.push({ nodeIds: changed, label, x: cx - r * 1.7, y: cy - r * 1.7, w: r * 3.4, h: r * 3.4 });
      badge += `<g class="sc-change" data-change="${esc(changed.join(' '))}"><circle cx="${cx}" cy="${cy}" r="${r}" fill="#ffffff" stroke="#ffffff" stroke-width="${r * 0.5}"/><circle cx="${cx}" cy="${cy}" r="${label === '새로' ? r : r * 0.78}" fill="${label === '새로' ? CHANGE_LOOK.dot : '#ffffff'}" stroke="${CHANGE_LOOK.dot}" stroke-width="${label === '새로' ? 0 : r * 0.44}"/></g>`;
    }
    // what the card is missing, always shown as tags on its top border: "기한: ?", "담당: ?" (2026-11-24, the user: the
    // dashed card these replaced said nothing until it was pointed at); white with black letters like the card
    if (missing.length) {
      // the tags start from the left, or from the right when a line comes into the card's top edge on the left half
      const touches = (scene.links || []).flatMap(l => [l.points?.[0], l.points?.at(-1)]).filter(p => p && Math.abs(p[1] - y) < 4 * px && p[0] > x && p[0] < x + w);
      const from = touches.some(p => p[0] < x + w / 2) && !touches.some(p => p[0] >= x + w / 2) ? 'right' : 'left';
      const tags = borderTags(x, y, w, missing.map(t => `${gapField(t.text)}: ?`), { fill: '#ffffff', stroke: L.ink, ink: L.ink, from });
      badge += `<g class="sc-un-tag" data-un="${esc(item?.id || missing[0].nodeId || '')}">${tags}</g>`;
    }
    return { region: s.kind === 'region', svg: mark + body + bandText + tick, inner, badge, sid: s.id, kind: s.memo ? 'memo' : (item?.kind || item?.type || 'card'), box: [x, y, w, h].map(v => Math.round(v * 10) / 10).join(',') };
  });
  // floating texts (titles, names under portraits, labels on lines, the parts of a Venn): every place the
  // letters were found that no card already wrote, then the reading AI's places for texts not found
  const floating = [...allBoxes, ...aiLabels]
    .filter((t, i, all) => !all.some((o, j) => j < i && o.id === t.id && overlapOf(o, t) > 0.5))
    .filter(t => !(drawnIn.get(t.id) || []).some(s => inside(t, s)) && (!placed.has(t.id) || multi.has(t.id)));
  const labels = floating.map(t => {
    // a text the sketch wrote on several lines keeps the sketch's width and wraps as it did; one line may grow
    const st = style.get(t.id) || {}, lines = Math.max(1, Math.round(t.lines || 1));
    const wide = lines > 1 ? (t.x1 - t.x0) * 1.08 : Math.max(t.x1 - t.x0, sizeOf(t.id) * [...textById.get(t.id).text].length * 0.6);
    const [cx] = center(t), left = st.size === 'title' ? t.x0 : cx - wide / 2;
    return `<foreignObject x="${left}" y="${t.y0 - 2 + (labelShift.get(t.id) || 0)}" width="${wide}" height="${Math.max(t.y1 - t.y0, sizeOf(t.id) * 1.3 * lines) + 4}"><div xmlns="http://www.w3.org/1999/xhtml" class="sc-box label"${st.size === 'title' ? ' style="align-items:flex-start;text-align:left"' : ''}>${line(t.id)}</div></foreignObject>`;
  });
  // the sketch's own writing (a region's name, its title, a word on a line) that matches no plan text:
  // written as it was read, where no plan text or card is
  const own = (scene.ownTexts || []).filter(o => sane(o) && !allBoxes.some(b => overlapOf(o, b) > 0.3) && !floating.some(b => overlapOf(o, b) > 0.3)
    && !scene.shapes.some(s => s.kind !== 'region' && !bigCircle(s) && inside(o, s)));
  const arrow = `${k}arrow`;
  // The arrows between pieces of work follow the plan, not the sketch (2026-11-08, 동혁: a sketch drew 2장 → 3장
  // where the plan said 2장 → the hand-over, and the hand-over backwards): a line the wrong way round is turned,
  // a line between two pieces of work the plan does not link goes, and a link the plan has between two drawn
  // pieces of work that no line shows is drawn. Lines to people, notes, outputs or a contents list stay as drawn.
  if (planLinks) scene = { ...scene, links: fitLinksToPlan(scene, planLinks, nodeOf, nodeById) };
  // every line between two nodes meets each at the middle of the side facing the other (a face at its middle, under
  // the portrait), straight when they line up, else with one or two right-angle turns (2026-11-24, the user)
  scene = { ...scene, links: centerLinks(scene, anchors, usual) };
  // The image model's own lines (lib/model-lines.mjs; 2026-11-24, the user: the lines are to be drawn from the picture,
  // as the earlier picture mode did, not routed again at right angles): traced from the sketch's magenta lines and kept
  // where they make sense, run on to each card's border as fitted here, and drawn the way the model drew them, a curve
  // as a curve. The app draws only the plan's links the model left out (and the hops of them it left open).
  const traced = [];
  if (modelLines?.length) {
    const nodeOfShape = new Map(scene.shapes.map(o => [o.id, (o.textIds.map(nodeOf).find(n => n && n.kind !== 'person') || o.textIds.map(nodeOf).find(Boolean))?.id]));
    const isPerson = id => (nodeById.get(id)?.kind || nodeById.get(id)?.type) === 'person';
    const near = (b, p) => Math.hypot(Math.max(0, b.x0 - p[0], p[0] - b.x1), Math.max(0, b.y0 - p[1], p[1] - b.y1));
    const boxFor = (id, p) => {
      const drawn = isPerson(id) && faceCircles.get(nodeById.get(id)?.name);
      if (drawn) return { ...drawn, round: true };   // the circle as drawn (it may have grown past the sketch's)
      const pool = isPerson(id) ? anchors.filter(a => !faceDupes.has(a)).map(a => ({ ...a, round: true })) : scene.shapes.filter(o => o.kind !== 'region' && nodeOfShape.get(o.id) === id);
      return pool.reduce((best, b) => (!best || near(b, p) < near(best, p) ? b : best), null);
    };
    const inside = (b, p) => (b.round ? Math.hypot(p[0] - (b.x0 + b.x1) / 2, p[1] - (b.y0 + b.y1) / 2) <= Math.min(b.x1 - b.x0, b.y1 - b.y0) / 2 : p[0] >= b.x0 && p[0] <= b.x1 && p[1] >= b.y0 && p[1] <= b.y1);
    // an end run on to its box's border the way the line came, or back to it; one more step to the box when it misses
    const fit = (pts, atEnd, b) => {
      if (!b || pts.length < 2) return;
      const q = atEnd ? pts.at(-1) : pts[0], p = atEnd ? pts.at(-2) : pts[1], len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, d = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
      let to = null;
      if (inside(b, q)) { for (let t = 0; t <= len + 4 * usual && !to; t += 1) { const r = [q[0] - d[0] * t, q[1] - d[1] * t]; if (!inside(b, r)) to = r; } }
      else for (let t = 0; t <= 3 * usual && !to; t += 1) { const r = [q[0] + d[0] * t, q[1] + d[1] * t]; if (inside(b, r)) to = r; }
      if (to) { if (atEnd) pts[pts.length - 1] = to; else pts[0] = to; return; }
      const c = b.round ? (() => { const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, r = Math.min(b.x1 - b.x0, b.y1 - b.y0) / 2, n = Math.hypot(q[0] - cx, q[1] - cy) || 1; return [cx + ((q[0] - cx) / n) * r, cy + ((q[1] - cy) / n) * r]; })() : [Math.min(Math.max(q[0], b.x0), b.x1), Math.min(Math.max(q[1], b.y0), b.y1)];
      if (Math.hypot(c[0] - q[0], c[1] - q[1]) > 1) { if (atEnd) pts.push(c); else pts.unshift(c); }
    };
    // only the model's lines the plan still has (2026-11-24, the user: after cards were added the old line stayed
    // beside the app's new ones); a line whose ends are not named is kept as drawn
    const inPlan = (a, b) => (planLinks || []).some(l => (l.from === a && l.to === b) || (l.from === b && l.to === a));
    const drawnPairs = new Set();
    for (const m of modelLines) {
      if (m.from && m.to && planLinks && !inPlan(m.from, m.to)) continue;
      if (m.from && m.to) { drawnPairs.add(`${m.from}>${m.to}`); drawnPairs.add(`${m.to}>${m.from}`); }
      const pts = (m.pts || []).map(([x, y]) => [x * W, y * H]);
      // an arrowhead traced as a piece of its own (from a card back to it) or a speck: not a line (2026-11-24)
      const run = pts.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0);
      if (pts.length < 2 || (m.from && m.from === m.to) || run < usual) continue;
      if (m.to) fit(pts, true, boxFor(m.to, pts.at(-1)));
      if (m.from) fit(pts, false, boxFor(m.from, pts[0]));
      traced.push({ points: pts, curve: !!m.curve, arrow: m.head ? 'end' : 'none', model: true, from: m.from ? boxFor(m.from, pts[0])?.id : undefined, to: m.to ? boxFor(m.to, pts.at(-1))?.id : undefined, fromNode: m.from, toNode: m.to });
    }
    // the plan's links the model drew are its lines; the app keeps only the others (and the open hops)
    const covered = new Set(modelLinks || []), open = new Set((modelGaps || []).map(([a, b]) => `${a}>${b}`));
    const planOf = (a, b) => (planLinks || []).find(l => (l.from === a && l.to === b) || (l.from === b && l.to === a));
    scene = { ...scene, links: scene.links.filter(l => {
      const a = nodeOfShape.get(l.from), b = nodeOfShape.get(l.to), pl = a && b && planOf(a, b);
      if (!pl) return false;
      const key = `${pl.from}>${pl.to}`;
      if (drawnPairs.has(key)) return false;   // the model's own line shows it already
      return open.has(key) || !(covered.has(key) || (pl.id && covered.has(pl.id)));
    }) };
  }
  // the lines into and out of the item to do now: a gradient from the color of the card they leave to the color
  // of the card they reach, so the way the work goes shows on the line too
  // A person never floats (2026-11-24, the user: every person has an arrow somewhere): a plan link to or from a person
  // that no line on the drawing shows is drawn by the app, from the face's circle to the card's facing side
  {
    const nodeAt = new Map(scene.shapes.map(o => [o.id, (o.textIds.map(nodeOf).find(n => n && n.kind !== 'person') || o.textIds.map(nodeOf).find(Boolean))?.id]));
    const shown = new Set();
    for (const l of scene.links) { const a = nodeAt.get(l.from), b = nodeAt.get(l.to); if (a && b) { shown.add(`${a}>${b}`); shown.add(`${b}>${a}`); } }
    for (const l of traced) { const a = nodeAt.get(l.from) || l.fromNode, b = nodeAt.get(l.to) || l.toNode; if (a && b) { shown.add(`${a}>${b}`); shown.add(`${b}>${a}`); } }
    const isPerson = id => (nodeById.get(id)?.kind || nodeById.get(id)?.type) === 'person';
    const boxOfNode = id => (isPerson(id) ? (c => c && { ...c, round: true })(faceCircles.get(nodeById.get(id)?.name)) : scene.shapes.find(o => o.kind !== 'region' && nodeAt.get(o.id) === id));
    const edge = (b, toward) => {
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, dx = toward[0] - cx, dy = toward[1] - cy, w = b.x1 - b.x0, h = b.y1 - b.y0;
      const across = Math.abs(dx) * h >= Math.abs(dy) * w;
      if (b.round) { const r = Math.min(w, h) / 2; return { at: across ? [cx + Math.sign(dx) * r, cy] : [cx, cy + Math.sign(dy) * r], across }; }
      return { at: across ? [dx >= 0 ? b.x1 : b.x0, cy] : [cx, dy >= 0 ? b.y1 : b.y0], across };
    };
    const added = [];
    for (const pl of planLinks || []) {
      if (!(isPerson(pl.from) || isPerson(pl.to)) || shown.has(`${pl.from}>${pl.to}`)) continue;
      // only a person with no line yet: a link the plan kept from before (나 → 연구 계획서 beside 나 → 디펜스 → 연구 계획서)
      // drawn again ran beside the new ones (2026-11-24, the user)
      const who = isPerson(pl.from) ? pl.from : pl.to;
      if ([...shown].some(k => k.startsWith(`${who}>`))) continue;
      const a = boxOfNode(pl.from), b = boxOfNode(pl.to); if (!a || !b) continue;
      const ca = [(a.x0 + a.x1) / 2, (a.y0 + a.y1) / 2], cb = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
      const ea = edge(a, cb), eb = edge(b, ca), p = [...ea.at], q = [...eb.at];
      // out of a face downward: from under its name; and straight down into the card when the face stands over it
      const under = (box, pt, other) => { if (box.round && pt[1] > (box.y0 + box.y1) / 2 && other[1] > pt[1]) pt[1] += 1.7 * usual; };
      under(a, p, q); under(b, q, p);
      if (!ea.across && !eb.across) { if (a.round && p[0] > b.x0 + usual && p[0] < b.x1 - usual) q[0] = p[0]; else if (b.round && q[0] > a.x0 + usual && q[0] < a.x1 - usual) p[0] = q[0]; }
      const way = Math.abs(p[0] - q[0]) < 1 || Math.abs(p[1] - q[1]) < 1 ? [p, q]
        : ea.across && eb.across ? [p, [(p[0] + q[0]) / 2, p[1]], [(p[0] + q[0]) / 2, q[1]], q]
        : !ea.across && !eb.across ? [p, [p[0], (p[1] + q[1]) / 2], [q[0], (p[1] + q[1]) / 2], q]
        : ea.across ? [p, [q[0], p[1]], q] : [p, [p[0], q[1]], q];
      added.push({ id: `person-${pl.from}-${pl.to}`, from: a.id, to: b.id, points: way, arrow: 'end', added: true });
      shown.add(`${pl.from}>${pl.to}`);
    }
    if (added.length) scene = { ...scene, links: [...scene.links, ...added] };
  }
  const shapeItem = new Map(scene.shapes.map(s => [s.id, (s.textIds.map(nodeOf).find(n => n && n.kind !== 'person') || s.textIds.map(nodeOf).find(Boolean))?.id]));
  const lineDefs = [];
  // the lines out of the work to do now: thick and blue, to the step it leads into (2026-11-08, 동혁: no fill on
  // the steps around it; the line says where the work goes)
  const focusRun = l => {
    const a = shapeItem.get(l.from), b = shapeItem.get(l.to), sa = focus?.steps?.get(a), sb = focus?.steps?.get(b);
    if (sa === 0 && sb === 1) return { forward: true };
    if (sb === 0 && sa === 1) return { forward: false };
    return null;
  };
  // the line goes under the cards; its arrowhead is drawn again over them, on the last stretch, so a card's marker
  // or a tag never hides it (2026-11-24, the user: parts of the arrows were hidden)
  const heads = [];
  const links = [...scene.links, ...traced].map((l, li) => {
    const run = focusRun(l);
    const edAttr = l.points?.length > 1 ? ` data-el="line" data-lid="${li}" data-pts="${l.points.map(p => p.map(v => Math.round(v * 10) / 10).join(',')).join(' ')}" data-from="${esc(l.from || '')}" data-to="${esc(l.to || '')}" data-arrow="${l.arrow || 'none'}"` : '';
    const stroke = run ? FOCUS_LOOK.now.line : L.line, width = run ? 4.6 : 1.6 * px, head = run ? `${k}fh` : arrow;
    const pts = l.points, stub = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, t = Math.min(len, 1.2 * usual) / len; return [b[0] - dx * t, b[1] - dy * t]; };
    if (pts?.length > 1 && ['end', 'both'].includes(l.arrow)) { const s0 = stub(pts.at(-2), pts.at(-1)); heads.push(`<path data-head-of="${li}" data-end="end" d="M${s0[0]},${s0[1]} L${pts.at(-1)[0]},${pts.at(-1)[1]}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" marker-end="url(#${head})"/>`); }
    if (pts?.length > 1 && ['start', 'both'].includes(l.arrow)) { const s0 = stub(pts[1], pts[0]); heads.push(`<path data-head-of="${li}" data-end="start" d="M${pts[0][0]},${pts[0][1]} L${s0[0]},${s0[1]}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" marker-start="url(#${head})"/>`); }
    return `<path${run ? ' class="sc-focus-line"' : ''} d="${l.curve ? smoothPath(pts) : roundedPath(pts, 1.2 * usual, 1.2 * usual)}"${edAttr} fill="none" stroke="${stroke}" stroke-width="${width}" ${l.dashed ? 'stroke-dasharray="7 6"' : ''} stroke-linejoin="round" stroke-linecap="round" ${['end', 'both'].includes(l.arrow) ? `data-head="end"` : ''} ${['start', 'both'].includes(l.arrow) ? `data-head="start"` : ''} />`;
  });
  lineDefs.push(`<marker id="${k}fh" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${FOCUS_LOOK.now.line}"/></marker>`);
  // the delay: one soft shape wrapped round the cards it reaches and the lines between them, from the late work
  // to the last work it reaches, which it leaves through a rounded point (2026-11-08, 동혁: a straight band was
  // crude). Padded cards, the lines' own paths and the point are blurred together and cut at a threshold (a
  // "gooey" filter), so they melt into one outline; it is drawn behind the cards in one translucent orange.
  // The delay is shown one stream at a time, and only when asked (2026-11-08, 동혁): every late card carries a
  // badge; picking one unfolds the stream from it (the page shows it), and nothing is shown before that.
  let bands = 0;
  const delayTags = [];
  const bandFrom = (start, shown) => {
    if (!delay?.edges?.size) return '';
    const cardOf = new Map(); for (const s of scene.shapes) { const id = shapeItem.get(s.id); if (id && s.kind !== 'region' && !cardOf.has(id)) cardOf.set(id, s); }
    const c = s => [(s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2];
    const reach = (s, [dx, dy]) => { const n = Math.hypot(dx, dy) || 1; return Math.min(Math.abs(dx / n) > 1e-6 ? (s.x1 - s.x0) / 2 / Math.abs(dx / n) : Infinity, Math.abs(dy / n) > 1e-6 ? (s.y1 - s.y0) / 2 / Math.abs(dy / n) : Infinity); };
    // only the delay that runs from this late work: the edges reachable from it
    const all = [...delay.edges].map(e => e.split('>')).filter(([a, b]) => cardOf.has(a) && cardOf.has(b) && cardOf.get(a) !== cardOf.get(b));
    const from = new Set([start]);
    for (let grew = true; grew;) { grew = false; for (const [a, b] of all) if (from.has(a) && !from.has(b)) { from.add(b); grew = true; } }
    const edges = all.filter(([a]) => from.has(a));
    if (!edges.length) return '';
    const ids = [...new Set(edges.flat())], outOf = new Set(edges.map(([a]) => a)), pad = 14;
    // the flow: deep where the delay starts (work no other delayed work leads into), paler each step on; the
    // blur blends the colors of the pieces into one smooth gradient along the shape (2026-11-08, 동혁)
    const into = new Set(edges.map(([, b]) => b)), step = new Map(ids.filter(id => !into.has(id)).map(id => [id, 0]));
    for (let grew = true; grew;) { grew = false; for (const [a, b] of edges) if (step.has(a) && (!step.has(b) || step.get(b) < step.get(a) + 1) && step.get(a) + 1 <= ids.length) { step.set(b, step.get(a) + 1); grew = true; } }
    const last = Math.max(1, ...step.values());
    // pale where it starts, deeper toward the deadline it presses on (2026-11-08: deep at the start read as
    // the delay fading away)
    const tone = id => delayTone((step.get(id) ?? 0) / last);
    const cards = ids.map(id => [id, cardOf.get(id)]).map(([id, s]) => `<rect x="${s.x0 - pad}" y="${s.y0 - pad}" width="${s.x1 - s.x0 + 2 * pad}" height="${s.y1 - s.y0 + 2 * pad}" rx="${pad + 10}" fill="${tone(id)}"/>`);
    // the lines as drawn (their own bends), else straight between the cards
    const lineOf = (a, b) => scene.links.find(l => (shapeItem.get(l.from) === a && shapeItem.get(l.to) === b) || (shapeItem.get(l.from) === b && shapeItem.get(l.to) === a));
    const lines = edges.map(([a, b], i) => {
      const l = lineOf(a, b), pts = l ? (shapeItem.get(l.from) === a ? l.points : [...l.points].reverse()) : [c(cardOf.get(a)), c(cardOf.get(b))];
      const [x1, y1] = pts[0], [x2, y2] = pts[pts.length - 1], g = `${k}df${bands}-${i}`;
      lineDefs.push(`<linearGradient id="${g}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2 === x1 && y2 === y1 ? x2 + 1 : x2}" y2="${y2}"><stop offset="0" stop-color="${tone(a)}"/><stop offset="1" stop-color="${tone(b)}"/></linearGradient>`);
      return `<path d="${pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px},${py}`).join(' ')}" fill="none" stroke="url(#${g})" stroke-width="30" stroke-linejoin="round" stroke-linecap="round"/>`;
    });
    // the last work it reaches (no line out of it in this stream): marked as hit below
    const lastIn = new Map(); for (const e of edges) if (!outOf.has(e[1]) && !lastIn.has(e[1])) lastIn.set(e[1], e);
    // no point past the last card: the shape ends round the last work it reaches (2026-11-08, 동혁: once it melted
    // into one shape it was no arrow, and the point read as nothing)
    if (!bands++) lineDefs.push(`<filter id="${k}goo" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><feGaussianBlur in="SourceGraphic" stdDeviation="11"/><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -10"/></filter>`);
    // cause and effect, over the cards: how late the start is, and the last work it reaches marked as hit
    const tagSet = [];
    for (const id of lastIn.keys()) {
      const e = cardOf.get(id), r = radius(e, e.x1 - e.x0, e.y1 - e.y0) + 5;
      tagSet.push(`<rect x="${e.x0 - 5}" y="${e.y0 - 5}" width="${e.x1 - e.x0 + 10}" height="${e.y1 - e.y0 + 10}" rx="${r}" fill="none" stroke="${DELAY_FLOW.end}" stroke-width="3"/>${borderTags(e.x0 - 5, e.y0 - 5, e.x1 - e.x0 + 10, ['영향'], { fill: '#ffffff', stroke: DELAY_FLOW.end, ink: '#c4513f', from: 'right' })}`);
    }
    const [ox, oy] = c(cardOf.get(start)), origin = ` style="transform-origin:${Math.round(ox)}px ${Math.round(oy)}px"`;
    delayTags.push(`<g class="sc-delay-tags${shown ? ' show' : ''}" data-start="${esc(start)}"${shown ? '' : ' display="none"'}${origin}>${tagSet.join('')}</g>`);
    return `<g class="sc-delay-band${shown ? ' show' : ''}" data-start="${esc(start)}"${shown ? '' : ' display="none"'}${origin}><g filter="url(#${k}goo)">${cards.join('')}${lines.join('')}</g></g>`;
  };
  const delayBand = (() => {
    if (!delay?.late?.size) return '';
    const starts = [...delay.late.keys()].filter(id => [...delay.edges].some(e => e.startsWith(`${id}>`)));
    // all folded until a late card is picked (2026-11-08, 동혁: no red area unless asked for)
    return starts.map(id => bandFrom(id, false)).join('');
  })();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="sketch-scene clean" data-u="${usual}">
<defs><marker id="${arrow}" viewBox="0 0 10 10" refX="9.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0,0.8 L10,5 L0,9.2 z" fill="${L.line}"/></marker><filter id="${k}edge" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="${(0.035 / px).toFixed(4)}" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="${(2.2 * px).toFixed(2)}"/></filter>${lineDefs.join('')}${sketch ? `<image id="${k}sketch" href="${esc(sketch)}" width="${scene.sketch?.width || W}" height="${scene.sketch?.height || H}"/>` : ''}</defs>
<rect class="ed-bg" width="${W}" height="${H}" fill="${L.background}"/>
${shapes.filter(s => s.region).map(s => s.svg + s.inner).join('\n')}
${delayBand}
${links.join('\n')}
${shapes.filter(s => !s.region).map(s => `<g class="ed-el" data-el="card" data-sid="${esc(s.sid)}" data-kind="${esc(s.kind)}" data-box="${s.box}">${s.svg + s.inner}</g>`).join('\n')}
${heads.join('\n')}
${shapes.map(s => (s.badge ? `<g class="ed-badge" data-sid="${esc(s.sid)}">${s.badge}</g>` : '')).join('')}
${delayTags.join('')}
${pictures.map(p => { const on = inked.find(s => inside(p, s)); return p.icon ? iconSvg(p.icon, p, on ? '#ffffff' : L.ink) : on ? `<g style="filter:invert(1);mix-blend-mode:screen">${spriteUse(p, k)}</g>` : spriteUse(p, k); }).join('\n')}
${portraits.join('\n')}
${labels.join('\n')}
${own.map(o => fo({ x0: o.x0, y0: o.y0 - 2, x1: o.x0 + Math.max(o.x1 - o.x0, (o.y1 - o.y0) * 0.82 * [...o.text].length * 0.62), y1: o.y1 + 2 }, 'label', `<div class="sc-t" style="color:${L.ink};font-weight:600;font-size:${Math.round((o.y1 - o.y0) * 0.82 * 10) / 10}px">${esc(o.text)}</div>`, 'flex-start')).join('\n')}
</svg>`;
  // circles: big circles drawn like regions; own: the sketch's own writing kept as it was read
  return { svg, missing: texts.filter(t => !placed.has(t.id)), own: own.map(o => o.text), circles: scene.shapes.filter(bigCircle).length, changeTags };
}

// the part of a card that its cut-out pictures leave free
function freeArea(s, sprites) {
  let tx = s.x0, ty = s.y0, tw = s.x1 - s.x0, th = s.y1 - s.y0;
  if (s.kind !== 'region') for (const p of sprites) {
    if (!inside(p, s)) continue;
    const free = [
      { x: tx, y: Math.max(ty, p.y1), w: tw, h: ty + th - Math.max(ty, p.y1) },
      { x: tx, y: ty, w: tw, h: Math.min(ty + th, p.y0) - ty },
      { x: Math.max(tx, p.x1), y: ty, w: tx + tw - Math.max(tx, p.x1), h: th },
      { x: tx, y: ty, w: Math.min(tx + tw, p.x0) - tx, h: th },
    ].filter(r => r.w > 20 && r.h > 14).sort((a, b) => b.w * b.h - a.w * a.h)[0];
    if (free) ({ x: tx, y: ty, w: tw, h: th } = free);
  }
  return { x: tx, y: ty, w: tw, h: th };
}

// Older scenes (no text places): the whole drawing is drawn again from the scene.
function renderRedraw(scene, texts, { width: W, height: H }, sketch, { highlight = new Set() } = {}) {
  const k = `r${++renders}`;  // ids unique to this drawing, so several can share a page
  const textById = new Map(texts.map(t => [t.id, t.text]));
  const style = new Map((scene.textStyle || []).map(s => [s.id, s]));
  const placed = new Set();
  const textHtml = ids => ids.filter(id => textById.has(id)).map(id => {
    placed.add(id);
    const s = style.get(id) || {};
    return `<div class="sc-t" style="color:#111111;font-weight:${s.weight === 'bold' ? 700 : 500};font-size:${Math.round(W * (SIZE[s.size] || SIZE.normal))}px">${esc(textById.get(id))}</div>`;
  }).join('');
  const radius = (s, w, h) => s.corner === 'circle' || s.kind === 'circle' || s.corner === 'pill' ? Math.min(w, h) / 2 : s.corner === 'round' ? Math.min(18, Math.min(w, h) / 4) : 3;
  const shapes = scene.shapes.map(s => {
    const x = s.x0, y = s.y0, w = s.x1 - s.x0, h = s.y1 - s.y0;
    const ellipse = s.corner === 'circle' || s.kind === 'circle';
    const stroke = s.stroke === 'none' ? 'none' : s.stroke, fill = s.fill === 'none' ? 'none' : s.fill;
    const attrs = `fill="${fill}" stroke="${stroke}" stroke-width="${s.strokeWidth || 1.5}" ${s.dashed ? 'stroke-dasharray="8 6"' : ''}`;
    const body = ellipse ? `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" ${attrs}/>` : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius(s, w, h)}" ${attrs}/>`;
    const mark = highlight.has(s.id) ? `<rect x="${x - 6}" y="${y - 6}" width="${w + 12}" height="${h + 12}" rx="${radius(s, w, h) + 6}" fill="none" stroke="#f59e0b" stroke-width="5"/>` : '';
    // text goes in the part of the card that a cut-out picture leaves free
    let tx = x, ty = y, tw = w, th = h;
    if (s.kind !== 'region') for (const p of scene.sprites) {
      if (!inside(p, s)) continue;
      const free = [
        { x: tx, y: Math.max(ty, p.y1), w: tw, h: ty + th - Math.max(ty, p.y1) },
        { x: tx, y: ty, w: tw, h: Math.min(ty + th, p.y0) - ty },
        { x: Math.max(tx, p.x1), y: ty, w: tx + tw - Math.max(tx, p.x1), h: th },
        { x: tx, y: ty, w: Math.min(tx + tw, p.x0) - tx, h: th },
      ].filter(r => r.w > 20 && r.h > 14).sort((a, b) => b.w * b.h - a.w * a.h)[0];
      if (free) ({ x: tx, y: ty, w: tw, h: th } = free);
    }
    const inner = s.textIds.length ? `<foreignObject x="${tx}" y="${ty}" width="${tw}" height="${th}"><div xmlns="http://www.w3.org/1999/xhtml" class="sc-box ${s.kind === 'region' ? 'region' : ''}">${textHtml(s.textIds)}</div></foreignObject>` : '';
    return mark + body + inner;
  }).join('\n');
  const labels = (scene.labels || []).filter(l => textById.has(l.id)).map(l => `<foreignObject x="${l.x0}" y="${l.y0}" width="${l.x1 - l.x0}" height="${l.y1 - l.y0}"><div xmlns="http://www.w3.org/1999/xhtml" class="sc-box label">${textHtml([l.id])}</div></foreignObject>`).join('\n');
  const colorId = c => `${k}a${c.replace(/[^0-9a-z]/gi, '')}`;
  const links = [...scene.links, ...traced].map(l => {
    const d = l.points.map(([px, py], i) => `${i ? 'L' : 'M'}${px},${py}`).join(' ');
    return `<path d="${d}" fill="none" stroke="${l.color}" stroke-width="${Math.max(1.5, l.width || 2)}" ${l.dashed ? 'stroke-dasharray="7 6"' : ''} stroke-linejoin="round" ${['end', 'both'].includes(l.arrow) ? `marker-end="url(#${colorId(l.color)})"` : ''} ${['start', 'both'].includes(l.arrow) ? `marker-start="url(#${colorId(l.color)})"` : ''}/>`;
  }).join('\n');
  const markers = [...new Set(scene.links.map(l => l.color))].map(c => `<marker id="${colorId(c)}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${c}"/></marker>`).join('');
  const sprites = scene.sprites.map(s => {
    const src = s.src || s;
    return `<svg x="${s.x0}" y="${s.y0}" width="${s.x1 - s.x0}" height="${s.y1 - s.y0}" viewBox="${src.x0} ${src.y0} ${src.x1 - src.x0} ${src.y1 - src.y0}" preserveAspectRatio="xMidYMid meet"><use href="#${k}sketch"/></svg>`;
  }).join('\n');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="sketch-scene">
<defs>${markers}<image id="${k}sketch" href="${sketch}" width="${W}" height="${H}"/></defs>
<rect width="${W}" height="${H}" fill="${scene.background || '#ffffff'}"/>
${shapes}
${links}
${sprites}
${labels}
</svg>`;
  return { svg, missing: texts.filter(t => !placed.has(t.id)) };
}

export const PAGE_STYLE = `body { margin: 0; font-family: 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif; background: #eef1f6; color: #1f2a44; }
header { padding: 14px 20px; } h1 { margin: 0 0 4px; font-size: 18px; } p { margin: 0; color: #556; font-size: 13px; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; padding: 0 20px 20px; }
figure { margin: 0; background: #fff; border-radius: 10px; padding: 10px; box-shadow: 0 1px 3px #0002; }
figcaption { font-size: 13px; font-weight: 700; margin-bottom: 6px; } figcaption span { font-weight: 400; color: #556; }
figure img, figure svg { width: 100%; height: auto; display: block; }
.sc-box { width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; line-height: 1.25; gap: 2px; padding: 2px 6px; box-sizing: border-box; overflow: hidden; }
.sc-box.region { justify-content: flex-start; align-items: flex-start; text-align: left; padding: 8px 12px; }
.sc-box.label { padding: 0; }
.sc-box.fit { padding: 0; gap: 0; line-height: 1.22; }
.sc-t { word-break: keep-all; }
@media (max-width: 900px) { .pair { grid-template-columns: 1fr; } }`;
export const FIT_SCRIPT = `for (const box of document.querySelectorAll(".sc-box")) { let guard = 0; { const g = box.closest('.sc-w'), f = box.parentElement; if (g && g.dataset.grow && box.scrollHeight > box.clientHeight + 1) { const [a, z] = g.dataset.grow.split(',').map(Number); f.setAttribute('y', a); f.setAttribute('height', Math.max(1, z - a)); } } while ((box.scrollHeight > box.clientHeight + 1 || box.scrollWidth > box.clientWidth + 1) && guard++ < 30) for (const t of box.querySelectorAll(".sc-t")) t.style.fontSize = (parseFloat(t.style.fontSize) * 0.93) + 'px'; const g = box.closest('.sc-w'); if (g && g.dataset.keep && guard > 5) g.style.display = 'none'; }`;
export { esc };
// Shrinks the texts that overflow their box, once the drawing is in the page.
// A text that overflows the sketch's place first takes the free room above and below it in its card.
function growBox(box) {
  const group = box.closest('.sc-w'), fo = box.parentElement;
  if (!group?.dataset.grow || !(box.scrollHeight > box.clientHeight + 1)) return;
  const [y0, y1] = group.dataset.grow.split(',').map(Number);
  fo.setAttribute('y', y0); fo.setAttribute('height', Math.max(1, y1 - y0));
}
// A text the sketch wrote shorter, which would have to shrink below 70% of the sketch's size, is left to
// the sketch's own letters (data-keep).
export function fitSceneText(root) {
  for (const box of root.querySelectorAll('.sc-box')) {
    let guard = 0;
    growBox(box);
    while ((box.scrollHeight > box.clientHeight + 1 || box.scrollWidth > box.clientWidth + 1) && guard++ < 30)
      for (const t of box.querySelectorAll('.sc-t')) t.style.fontSize = `${parseFloat(t.style.fontSize) * 0.93}px`;
    const group = box.closest('.sc-w');
    if (group?.dataset.keep && guard > 5) group.style.display = 'none';
  }
}
