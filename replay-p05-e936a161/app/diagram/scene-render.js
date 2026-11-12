// Prototype: draws a scene (read from a sketch) as SVG with the plan's exact texts. Picture parts are cut
// from the sketch: a sprite is drawn at its box, from its own place in the sketch or from `src`.
import { urgencyOf } from './plan-model.js';
import { iconSvg } from './scene-icons.js';
import { isGapText, isSlotText, isGapFace, gapField } from './gaps.js';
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
  const work = id => isWork(nodeById.get(id));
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
const textDiv = (text, st, px) => `<div class="sc-t" style="color:${st.color || '#1f2a44'};font-weight:${st.weight === 'bold' ? 700 : 500};font-size:${Math.max(7, Math.round(px * 10) / 10)}px">${esc(text)}</div>`;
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
export const CHANGE_LOOK = { was: '#9aa3b5', tag: '#4a5262' };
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
  background: '#ffffff', ink: '#1f2a44', muted: '#5b6787', line: '#4a5a80',
  region: { fill: '#f5f7fc', stroke: '#b4bdd3', dashed: true },
  decided: { fill: '#ffffff', stroke: '#34446e' },
  open: { fill: '#ffffff', stroke: '#9aa3b5', dashed: true },
  // what is still to be filled in (a blank node, like a card still to be confirmed): one look, gray dashed; the
  // app turns it orange while its item is pointed at (2026-11-08, 동혁)
  blank: { fill: '#ffffff', stroke: '#9aa3b5', dashed: true },
  // finished: gray, like a square already passed (2026-11-08, 동혁: one look for all the work behind)
  done: { fill: '#eceef2', stroke: '#a9b0bd', tick: '#6b7385' },
  goal: { fill: '#e8eefc', stroke: '#2f5fd0', width: 2.6 },
  plain: { fill: '#ffffff', stroke: '#9aa3b5' },
};
const AVATAR = ['#7aa6e8', '#e89a7a', '#7cc4a4', '#c49ae0', '#e8c46a', '#8fb8c9', '#e48fb0', '#a3b46c'];
const hue = name => AVATAR[[...String(name)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7) % AVATAR.length];
// the short name on a portrait: the given name of a three-letter Korean name, else the first letters
const initials = name => { const n = String(name).replace(/\(.*?\)/g, '').trim().split(/\s+/)[0] || '?'; return /^[가-힣]{3}$/.test(n) ? n.slice(1) : [...n].slice(0, 2).join(''); };
const PERSON_SPRITE = /사람|얼굴|인물|초상|person|face/i;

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
function renderClean(scene, texts, { width: W, height: H }, sketch, { highlight = new Set(), nodes = [], photos = new Map(), today = null, urgency = false, next = [], focus = null, delay = null, links: planLinks = null, changes = null } = {}) {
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
    const color = cardInk && st.size !== 'title' ? cardInk : st.size === 'title' ? L.ink : node?.done ? L.muted : L.ink;
    // a done item's text from before the done mark was the app's own carries its old mark ("형성 연구 완료 ✔ 완료"):
    // the card's ✓ says it now
    // a blank: the field's name and an empty slot, in a dashed box, smaller than the card's words
    if (isGapText(textById.get(id)) && !isSlotText(textById.get(id))) return `<div class="sc-t sc-blank" style="color:#5b6787;font-weight:700;font-size:${Math.round(sizeOf(id) * 10) / 10}px${extra}">${esc(textById.get(id).text)}</div>`;
    if (isSlotText(textById.get(id))) {
      // the card's own words, a little smaller and muted: "날짜 ____"
      const f = Math.round(usual * 0.9 * 10) / 10;
      return `<div class="sc-t sc-blank"><span class="sc-un-pill" data-un="${esc(textById.get(id).nodeId || '')}" style="display:inline-flex;align-items:baseline;gap:${Math.round(f * 0.3)}px;color:${cardInk || '#5b6787'};font-weight:500;font-size:${f}px;line-height:1.3">${esc(gapField(textById.get(id).text))}<span style="display:inline-block;width:${Math.round(f * 2.2)}px;border-bottom:1.5px solid currentColor"></span></span></div>`;
    }
    const said = node?.done ? String(textById.get(id).text).replace(/\s*[✔✓☑]\s*(완료)?\s*$/, '') || textById.get(id).text : textById.get(id).text;
    // what these words were before the change the user has not confirmed yet: gray and struck through, before them
    const was = inCardText ? changes?.get(textById.get(id).nodeId)?.was?.get(id) : null;
    const before = was ? `<span class="sc-was" style="color:${CHANGE_LOOK.was};text-decoration:line-through;font-weight:500">${esc(was)}</span> ` : '';
    return `<div class="sc-t" style="color:${color};font-weight:${st.weight === 'bold' || st.size === 'title' ? 700 : 500};font-size:${Math.round(sizeOf(id) * 10) / 10}px${extra}">${before}${esc(said)}</div>`;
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
    const unfinishedHere = node.data?.status === 'open' || s.textIds.some(id => isSlotText(textById.get(id)));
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
    const unfinished = node.data?.status === 'open' || s.textIds.some(id => isSlotText(textById.get(id)));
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
    ...scene.sprites.filter(p => PERSON_SPRITE.test(p.what || '')),
  ];
  const portraits = [], taken = new Set();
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
    const d = Math.min(w, h), x = cx - d / 2, y = (a.y0 + a.y1) / 2 - d / 2, r = d / 2;
    // the place of a person nobody is named for yet: an empty face, dashed, with a question mark
    if (name && isGapFace(textById.get(name))) {
      const g = textById.get(name), un = esc((g.items || [g.nodeId]).filter(Boolean).join(' '));
      portraits.push(`<circle class="sc-un" data-un="${un}" cx="${x + r}" cy="${y + r}" r="${r}" fill="#ffffff" stroke="#9aa3b5" stroke-width="${Math.max(2, d * 0.04)}" stroke-dasharray="${Math.max(4, d * 0.09)} ${Math.max(3, d * 0.06)}"/><text x="${x + r}" y="${y + r}" text-anchor="middle" dominant-baseline="central" class="sc-un-q" data-un="${un}" fill="#9aa3b5" font-weight="800" font-size="${Math.round(d * 0.5)}">?</text>`);
      if (a.textIds?.length) { placed.add(name); portraits.push(`<foreignObject x="${cx - w}" y="${a.y1 + 2}" width="${2 * w}" height="${usual * 1.6}"><div xmlns="http://www.w3.org/1999/xhtml" class="sc-box label">${line(name)}</div></foreignObject>`); }
      continue;
    }
    const photo = who && (photos.get(who) || photos.get(textById.get(name)?.text));
    const ring = `<circle cx="${x + r}" cy="${y + r}" r="${r}" fill="none" stroke="#ffffff" stroke-width="${Math.max(2, d * 0.05)}"/><circle cx="${x + r}" cy="${y + r}" r="${r + Math.max(1, d * 0.02)}" fill="none" stroke="#c5cbd8" stroke-width="1"/>`;
    const face = !photo && sketch && !a.textIds ? a : null;  // the face the sketch drew for this person
    portraits.push(face ? spriteUse(face, k)
      : photo
      ? `<clipPath id="${k}f${portraits.length}"><circle cx="${x + r}" cy="${y + r}" r="${r}"/></clipPath><image href="${esc(photo)}" x="${x}" y="${y}" width="${d}" height="${d}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${k}f${portraits.length})"/>${ring}`
      : `<circle cx="${x + r}" cy="${y + r}" r="${r}" fill="${who ? hue(who) : '#c9cfdc'}"/>${ring}<text x="${x + r}" y="${y + r}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-weight="700" font-size="${Math.round(d * (who && initials(who).length > 1 ? 0.34 : 0.42))}">${esc(who ? initials(who) : '?')}</text>`);
    // a name written inside the circle goes just below it
    if (a.textIds?.length && name) { placed.add(name); portraits.push(`<foreignObject x="${cx - w}" y="${a.y1 + 2}" width="${2 * w}" height="${usual * 1.6}"><div xmlns="http://www.w3.org/1999/xhtml" class="sc-box label">${line(name)}</div></foreignObject>`); }
  }
  const portraitShapes = new Set(anchors.filter(a => a.textIds));
  // the sketch's other pictures (icons, objects), cut out at their place
  const pictures = scene.sprites.filter(p => (sketch || p.icon) && !anchors.includes(p) && p.x1 > p.x0 && p.y1 > p.y0);

  const radius = (s, w, h) => s.corner === 'pill' ? Math.min(w, h) / 2 : s.kind === 'region' ? 14 : Math.min(12, Math.min(w, h) / 4);
  const drawnIn = new Map();  // text id -> the shapes that wrote it
  const inked = [];  // cards with letters of their own color (the token): their pictures go light on it
  let vennIndex = 0;
  const shapes = scene.shapes.filter(s => !portraitShapes.has(s)).map(s => {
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
    const sw = look.width || (s.kind === 'region' ? 1.6 : 1.8);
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
    const body = isCircle(s) ? `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" ${attrs}/>` : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius(s, w, h)}" ${attrs}/>`;
    const mark = highlight.has(s.id) ? `<rect x="${x - 6}" y="${y - 6}" width="${w + 12}" height="${h + 12}" rx="${radius(s, w, h) + 6}" fill="none" stroke="#f59e0b" stroke-width="5"/>` : '';
    // the sketch's own check mark on the card says it already
    const ticked = (scene.sprites || []).some(p => /check/i.test(p.what || '') && p.x0 >= x - 2 && p.x1 <= x + w + 2 && p.y0 >= y - 2 && p.y1 <= y + h + 2);
    const tick = node?.done && !ticked ? `<text x="${x + w - 8}" y="${y + 6}" text-anchor="end" dominant-baseline="hanging" fill="${L.done.tick}" font-weight="700" font-size="${Math.round(usual * 1.1)}">✓</text>` : '';
    // texts keep clear of a portrait inside the card
    let tx = x, ty = y, tw = w, th = h;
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
    const inner = ids.length ? `<foreignObject x="${tx}" y="${ty}" width="${tw}" height="${th}"><div xmlns="http://www.w3.org/1999/xhtml" class="sc-box ${s.kind === 'region' ? 'region' : ''}">${cardLines(ids, look.ink || null)}</div></foreignObject>` : '';
    // what the card is missing, as orange tags on its top border, shown only while its item is pointed at or picked
    const missing = s.kind === 'region' ? [] : s.textIds.map(id => textById.get(id)).filter(t => isSlotText(t));
    // a late piece of work says so on its border, always (its delay's stream opens when it is picked)
    if (item && s.kind !== 'region' && delay?.late?.has(item.id)) {
      const days = delay.late.get(item.id);
      badge += `<g class="sc-late" data-node="${esc(item.id)}">${borderTags(x, y, w, [days > 0 ? `${days}일 늦음` : '시간 지남'], { fill: DELAY_FLOW.cause, ink: '#ffffff', from: 'right' })}</g>`;
    }
    // a changed item says so on its bottom border, left (the other places on the border are taken); pressing it confirms
    const changed = s.kind === 'region' ? [] : [...new Set(s.textIds.map(id => textById.get(id)?.nodeId).filter(id => id && changes?.has(id)))];
    if (changed.length) {
      const label = changed.every(id => changes.get(id).kind === 'new') ? '새로' : '바뀜';
      const box = tagBox(x, y + h, w, label);
      changeTags.push({ nodeIds: changed, label, ...box });
      badge += `<g class="sc-change" data-change="${esc(changed.join(' '))}">${borderTags(x, y + h, w, [label], { fill: CHANGE_LOOK.tag, ink: '#ffffff' })}</g>`;
    }
    if (missing.length) {
      const tags = borderTags(x, y, w, missing.map(t => `${gapField(t.text)} 미정`), { fill: '#d98a3a', ink: '#ffffff' });
      badge += `<g class="sc-un-tag" data-un="${esc(item?.id || missing[0].nodeId || '')}" visibility="hidden">${tags}</g>`;
    }
    return { region: s.kind === 'region', svg: mark + body + tick, inner, badge };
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
    return `<foreignObject x="${left}" y="${t.y0 - 2}" width="${wide}" height="${Math.max(t.y1 - t.y0, sizeOf(t.id) * 1.3 * lines) + 4}"><div xmlns="http://www.w3.org/1999/xhtml" class="sc-box label"${st.size === 'title' ? ' style="align-items:flex-start;text-align:left"' : ''}>${line(t.id)}</div></foreignObject>`;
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
  // the lines into and out of the item to do now: a gradient from the color of the card they leave to the color
  // of the card they reach, so the way the work goes shows on the line too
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
  const links = scene.links.map(l => {
    const run = focusRun(l);
    const stroke = run ? FOCUS_LOOK.now.line : L.line, width = run ? 4.6 : 2.2, head = run ? `${k}fh` : arrow;
    return `<path${run ? ' class="sc-focus-line"' : ''} d="${l.points.map(([px, py], i) => `${i ? 'L' : 'M'}${px},${py}`).join(' ')}" fill="none" stroke="${stroke}" stroke-width="${width}" ${l.dashed ? 'stroke-dasharray="7 6"' : ''} stroke-linejoin="round" stroke-linecap="round" ${['end', 'both'].includes(l.arrow) ? `marker-end="url(#${head})"` : ''} ${['start', 'both'].includes(l.arrow) ? `marker-start="url(#${head})"` : ''}/>`;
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
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="sketch-scene clean">
<defs><marker id="${arrow}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${L.line}"/></marker>${lineDefs.join('')}${sketch ? `<image id="${k}sketch" href="${esc(sketch)}" width="${scene.sketch?.width || W}" height="${scene.sketch?.height || H}"/>` : ''}</defs>
<rect width="${W}" height="${H}" fill="${L.background}"/>
${shapes.filter(s => s.region).map(s => s.svg + s.inner).join('\n')}
${delayBand}
${links.join('\n')}
${shapes.filter(s => !s.region).map(s => s.svg + s.inner).join('\n')}
${shapes.map(s => s.badge || '').join('')}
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
    return `<div class="sc-t" style="color:${s.color || '#1f2a44'};font-weight:${s.weight === 'bold' ? 700 : 500};font-size:${Math.round(W * (SIZE[s.size] || SIZE.normal))}px">${esc(textById.get(id))}</div>`;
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
  const links = scene.links.map(l => {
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
