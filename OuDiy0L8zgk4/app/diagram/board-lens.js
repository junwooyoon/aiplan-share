// The board's answer to "지금 해야 하는 일은?" / "주의해야 하는 일은?" (2026-11-26, the user and 승준: the board shows it,
// for a while, until the user lets it go with a click). The cards to light come from plan-lens.js (the plan's own
// order and flags) or from the cards the AI's answer names; this file only paints them on the board the card board
// drew: lit cards with a short reason, the rest faded, and a bar at the top saying what is shown. Drawn again after
// every render of the board, since a render rebuilds the cards.
// A reason is the board's one note form (2026-11-26 night: the reasons were white speech bubbles with a tail and an
// amber bar beside the sand notes, a second kind of note): a sand note, its number in the leading slot, beside its card
// where it covers no card, no face or name, no note and no line's end, and where it lies nearer its own card than any
// other (2026-11-27, the judges: with no tail, nearness is the only link). A reason that finds no such place within reach
// goes under its own card, wrapping, never into the bar as a paragraph (2026-11-27 night, the audit: two reasons on the
// board and one in the bar).
// The third answer, the order of the work (2026-11-27, the user: "업무 전체 흐름을 강조해서 보여줘 혹은 어떤 순서로
// 일해야해?", plan-flow.js): the main paths numbered 1 … n, lit one after another along the order, the side work lit
// without a number, the rest stepping back; no reasons. This is the plain default the lens display variants
// (public/diagram/lens/<id>.js, chosen in app.js) are measured against; they keep this function's contract.
import { cardKind } from './card-geometry.js?v=mx2itrg8';

//   lens: { intent: 'now' | 'watch' | 'flow', items: [{ id, why, step, between, anchor }], flow?, fromAnswer } | null (the
//   lens contract, plan-lens.js lensContract): lit cards carry .lens-on, the rest .lens-dim (but a lit card's notes and
//   people); on the order a numbered card carries data-lens="step", a 일정 data-lens="anchor" (lit, no number), the side
//   work data-lens="between" (a thin outline, no number); 'now' and 'watch' are never numbered
//   top: the bar's distance from the viewport's top (under the plan's title bar); board: the card board, which draws a
//   lit 일정's inputs from other 일정 while the lens lasts (lensLines)
export function paintLens(stage, viewport, plan, lens, { onClose, top = null, board = null } = {}) {
  stage.classList.toggle('lensing', !!lens?.items?.length);
  stage.classList.toggle('lens-watch', lens?.intent === 'watch');
  stage.classList.toggle('lens-flow', lens?.intent === 'flow');
  // (a lit item's inputs from other 일정: R1 draws no arrow between two 일정, and a reason that named one stood by no line;
  // 2026-11-27, the judges, the thesis board's defense)
  board?.lensLines?.(lens?.items?.length ? hiddenInputs(plan, lens.items.map(x => x.id)) : []);
  // (a number already shown is kept, not made anew, so a render while the lens lasts does not pop it again)
  const lit0 = new Map((lens?.items || []).map(x => [x.id, x]));
  for (const el of stage.querySelectorAll('.cb-card')) {
    el.classList.remove('lens-on', 'lens-dim'); el.style.removeProperty('--lens-i'); delete el.dataset.lens;
    el.querySelectorAll('.cb-lens-why').forEach(x => x.remove());
    if (!lit0.has(el.dataset.id)) el.querySelectorAll('.cb-lens-no').forEach(x => x.remove());
  }
  for (const p of stage.querySelectorAll('.cb-links path')) p.classList.remove('lens-line');
  const key = stage.querySelector('.cb-legend');
  if (key) key.style.top = '';
  let bar = viewport.querySelector('.cb-lens-bar');
  if (!lens?.items?.length) { bar?.remove(); return; }
  const flow = lens.intent === 'flow';
  const lit = new Map(lens.items.map(x => [x.id, x]));
  // a lit card's memos, its people and the lines between lit cards stay clear
  const keep = new Set(lit.keys());
  for (const l of plan?.links || []) {
    const from = plan.nodes.find(n => n.id === l.from), to = plan.nodes.find(n => n.id === l.to);
    if (lit.has(l.to) && ['person', 'note', 'question', 'constraint', 'idea', 'hypothesis'].includes(from?.kind || from?.type)) keep.add(l.from);
    if (lit.has(l.from) && ['note', 'question', 'constraint', 'idea', 'hypothesis'].includes(to?.kind || to?.type)) keep.add(l.to);
  }
  const els = new Map([...stage.querySelectorAll('.cb-card')].map(el => [el.dataset.id, el]));
  for (const [id, el] of els) {
    const item = lit.get(id);
    if (item) {
      el.classList.add('lens-on');
      // (the order lights the path one after another: its place along the path, the side work after the path's first)
      const at = lens.items.indexOf(item);
      if (flow) el.style.setProperty('--lens-i', String(item.step ? item.step - 1 : 1 + lens.items.slice(0, at).filter(x => !x.step).length));
      if (flow) el.dataset.lens = item.step ? 'step' : item.anchor ? 'anchor' : 'between';
      // the ring and the number sit on the visible shape (a face), not on the box round the shape and its name; only the
      // order's steps are numbered (2026-11-27 night, the lens contract: a 일정 is a date anchor, the side work and the
      // 'now' / 'watch' answers carry no number)
      const label = flow && item.step ? String(item.step) : '';
      const host = el.querySelector(':scope > .cb-shape') || el;
      let no = el.querySelector('.cb-lens-no');
      if (!label) no?.remove();
      else { if (!no) { no = document.createElement('span'); no.className = 'cb-lens-no'; host.append(no); } if (no.textContent !== label) no.textContent = label; }
    } else if (!keep.has(id)) el.classList.add('lens-dim');
  }
  // A reason said of several lit cards is one note, on the middle one of them, its slot the numbers of all (2026-11-26
  // night, the judges: '뒤에 4개가 기다림' three times over the budget board's three stacked budgets, one copy on 취합's
  // checkbox)
  const reasons = item => (Array.isArray(item.why) ? item.why : String(item.why || '').split(' · ')).map(r => String(r).trim()).filter(Boolean);
  const said = new Map();
  for (const item of lens.items) { const words = reasons(item); if (!words.length || !els.has(item.id)) continue; const k = words.join('\n'); if (!said.has(k)) said.set(k, []); said.get(k).push(item); }
  // where the board's lines run, and their ends, in the page's px (a note keeps off the ends, and rather off the lines)
  const { dots, ends } = lineMarks(stage), notes = [];
  for (const group of said.values()) {
    const hosts = group.map(x => els.get(x.id)).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    const host = hosts[Math.floor((hosts.length - 1) / 2)];
    // (its slot holds the numbers of the cards it speaks of when they carry one, the order's steps; else it is left out:
    // nearness is the link, as for the board's own notes)
    const nos = group.map(x => x.step).filter(Boolean).sort((a, b) => a - b);
    const label = nos.length > 2 && nos.at(-1) - nos[0] === nos.length - 1 ? `${nos[0]}–${nos.at(-1)}` : nos.join('·');
    const w = document.createElement('div'); w.className = 'cb-lens-why';
    const text = document.createElement('div'); text.className = 'cb-lens-text';
    for (const r of reasons(group[0])) { const p = document.createElement('p'); p.textContent = r; if (/지났어요|지남$/.test(r)) p.className = 'late'; text.append(p); }
    if (label) { const n = document.createElement('span'); n.className = 'cb-lens-n'; n.textContent = label; w.append(n); }
    w.append(text); host.append(w);
    // (placed by all the cards it speaks of, the stack round them, not by the middle one alone; the cards it speaks of are
    // its own when nearness is weighed)
    const shapes = hosts.map(h => (h.querySelector(':scope > .cb-shape') || h).getBoundingClientRect());
    const around = { left: Math.min(...shapes.map(r => r.left)), top: Math.min(...shapes.map(r => r.top)), right: Math.max(...shapes.map(r => r.right)), bottom: Math.max(...shapes.map(r => r.bottom)) };
    // (no place nearer its own card than any other: the nearest free place all the same, then under its card)
    const own = new Set(group.map(x => x.id));
    if (!placeNote(host, w, stage, dots, ends, notes, around, own) && !placeNote(host, w, stage, dots, ends, notes, around, own, false)) underCard(host, w, stage);
    notes.push(w.getBoundingClientRect());
  }
  const ends2 = new Map((plan?.links || []).map(l => [l.id, l]));
  for (const p of stage.querySelectorAll('.cb-links path')) {
    const l = ends2.get(p.dataset.id || p.dataset.link || '');
    if (l && keep.has(l.from) && keep.has(l.to)) p.classList.add('lens-line');
  }
  // The paper figure's key (card-board.js) lies just under the lowest card, so a note hanging under that card would lie
  // on it (2026-11-26): the key steps down under the notes while they show, and back when the lens is let go
  if (key?.offsetHeight) {
    const k = stage.getBoundingClientRect().width / (stage.offsetWidth || 1) || 1, top = key.getBoundingClientRect().top;
    const low = Math.max(-Infinity, ...[...stage.querySelectorAll('.cb-lens-why')].map(x => x.getBoundingClientRect().bottom));
    if (low + 20 * k > top) key.style.top = `${Math.ceil((low - top) / k + 20)}px`;
  }
  if (!bar) {
    bar = document.createElement('div'); bar.className = 'cb-lens-bar'; bar.setAttribute('role', 'status');
    bar.addEventListener('pointerdown', e => e.stopPropagation());
    viewport.append(bar);
  }
  const count = lens.items.length;
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  bar.classList.toggle('watch', lens.intent === 'watch');
  bar.classList.toggle('flow', flow);
  bar.classList.remove('more');
  // what is shown and why, in plain words (2026-11-27 night: "계획의 짜임" needed explaining, and "앞선 일이 끝난 일을 마감
  // 순으로 골랐어요" read in a knot)
  const branches = lens.items.some(x => x.between);
  const title = flow ? '일의 순서' : lens.intent === 'watch' ? `챙겨 볼 곳 ${count}군데` : `지금 할 일 ${count}개`;
  const why = lens.fromAnswer ? 'AI 답에 나온 카드예요' : flow ? (branches ? '번호 순서대로 하고, 테두리만 있는 일은 그사이에 함께 해요' : '번호 순서대로 하면 돼요') : lens.intent === 'watch' ? '미리 챙겨 두면 좋은 곳이에요' : '앞일이 끝나서 지금 시작할 수 있는 일이에요';
  // (no dot before the title: a blue dot that meant nothing, 2026-11-27 night, 교수님 and 윤준우)
  bar.innerHTML = `<div class="cb-lens-head"><b>${esc(title)}</b><span>${esc(why)}</span><button type="button">닫기</button></div>`;
  placeBar(bar, stage, viewport, top);
  bar.querySelector('button').onclick = e => { e.stopPropagation(); onClose?.(); };
}

// How far the board must move down so no card, face, name or reason lies under the lens bar (2026-11-27, the judges:
// the bar lay over the budget board's top edge and hid the top of 컨트롤러 인터페이스 연구실 교수님's face). 0 when nothing
// is under it. viewport: where the bar is; stage: the board
export function barClearance(stage, viewport) {
  const bar = viewport.querySelector('.cb-lens-bar'); if (!bar) return 0;
  const b = bar.getBoundingClientRect(), m = 12;
  if (!b.width) return 0;
  const under = [...stage.querySelectorAll('.cb-card > .cb-shape, .cb-card.cb-cell, .cb-card.cb-note, .cb-card > .cb-pname, .cb-lens-why')].map(el => el.getBoundingClientRect())
    .filter(r => r.width && r.right > b.left - m && r.left < b.right + m && r.bottom > b.top - m && r.top < b.bottom + m);
  return under.length ? Math.ceil(b.bottom + m - Math.min(...under.map(r => r.top))) : 0;
}

// Where the bar goes (2026-11-27 night: the board was pushed down under it, 65px more after three lenses): under the
// plan's title bar in the middle, else at the left or the right end of that strip, wherever nothing of the board lies
// under it. When every place has something under it, it stays in the middle and app.js glides the view (and back when
// the lens goes). Without a top (the dev page, dev/cards.html, sized only after the lens is painted) it stays in the
// middle and the page moves the board down instead, as before. -> where it went
const BAR_PLACES = ['center', 'left', 'right'];
export function placeBar(bar, stage, viewport, top = null) {
  bar.style.top = top != null ? `${Math.round(top)}px` : '';
  for (const at of top != null ? BAR_PLACES : ['center']) { bar.dataset.at = at; if (!barClearance(stage, viewport)) return at; }
  bar.dataset.at = 'center';
  return 'center';
}

// A reason with no free place near its card goes under the card itself, as wide as the card, wrapping (it may lie over a
// line; it never becomes a paragraph in the bar)
function underCard(card, note, stage) {
  const k = stage.getBoundingClientRect().width / (stage.offsetWidth || 1) || 1;
  const box = card.getBoundingClientRect(), shape = (card.querySelector(':scope > .cb-shape') || card).getBoundingClientRect();
  const bottom = Math.max(shape.bottom, ...[...card.querySelectorAll(':scope > .cb-pname')].map(e => e.getBoundingClientRect().bottom));
  note.style.width = `${Math.max(200, Math.round(shape.width / k))}px`;
  note.style.left = `${Math.round((shape.left - box.left) / k)}px`;
  note.style.top = `${Math.round((bottom - box.top) / k + 10)}px`;
}

// a lit item's inputs from other 일정 (links between two 일정 are never drawn, docs/계획_문법.md R1) -> [link id]
function hiddenInputs(plan, ids) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n]));
  const date = id => nodes.has(id) && cardKind(nodes.get(id)) === 'milestone';
  const lit = new Set(ids);
  return (plan?.links || []).filter(l => lit.has(l.to) && l.from !== l.to && date(l.from) && date(l.to)).map(l => l.id);
}

// The board's lines as dots every 10px, and their two ends, in the page's px (the lines are drawn in the stage's own
// units); a dot within END_RUN px of an end is part of that end (a note on it hid where a person's line met its work)
const END_RUN = 28;
function lineMarks(stage) {
  const r = stage.getBoundingClientRect(), k = r.width / (stage.offsetWidth || 1) || 1, dots = [], ends = [];
  for (const p of stage.querySelectorAll('.cb-links .flow path:not(.twin), .cb-links .stubs path, .cb-links .impact path.lens-in')) {
    let L = 0; try { L = p.getTotalLength(); } catch { continue; }
    const at = t => { const q = p.getPointAtLength(t); return { x: r.left + q.x * k, y: r.top + q.y * k }; };
    if (!p.classList.contains('flag')) for (const t of [0, L]) ends.push(at(t));
    for (let t = 0; t <= L; t += 10) dots.push({ ...at(t), end: t < END_RUN || L - t < END_RUN });
  }
  return { dots, ends };
}
// Where a reason note goes (2026-11-26 night, the judges: notes lay over 양손 조작 연구실 교수님's face, over the end of
// 나's line into Library of Papers 개발, over 세 연구실 예산안 취합's checkbox): the place nearest its card, on a grid round
// it, that covers no card, no face or name, no note, no goal flag and no line's end, and stays on the board (its left,
// top and right edges: nothing can be panned to past them); lines it may cross, the fewer the better; under the card
// first, then right of it, over it, left of it. Never on its own card. And never as near another card, face or name as
// its own, or within NEAR_SLACK px of it (2026-11-27, the judges: with no tail, nearness is the only link; on the budget
// board two reasons read as notes on 학교 연구팀에 제출, one on the LoP board as a note on 윤준우 석사 디펜스); then the
// places over and left of the card win. own: the ids of the cards it speaks of. -> true when placed, false when no place
// within reach does all that (the caller tries once more without the nearness rule, strict false, then puts it under its
// card)
const NOTE_STEP = 12, NOTE_REACH = 300, NEAR_SLACK = 8, NEARER = 2e5;
function placeNote(card, note, stage, dots, ends, placed, around = null, own = new Set(), strict = true) {
  const s = stage.getBoundingClientRect(), k = s.width / (stage.offsetWidth || 1) || 1;
  const box = card.getBoundingClientRect(), shape = around || (card.querySelector(':scope > .cb-shape') || card).getBoundingClientRect();
  note.style.left = '0px'; note.style.top = '0px';
  const size = note.getBoundingClientRect(), nw = size.width, nh = size.height;
  const parts = c => [c.querySelector(':scope > .cb-shape') || c, c.querySelector(':scope > .cb-pname')].filter(Boolean).map(e => e.getBoundingClientRect());
  const cards = [...stage.querySelectorAll('.cb-card')];
  // (the second try may lie over a card stepped back by the lens, so it stays by its own card: on the thesis board the
  // reason for 보여 드리기, boxed in by a face, a memo and two cards, went 200px away beside 발표 자료 만들기)
  const solid = [...cards.filter(c => strict || !c.classList.contains('lens-dim')).flatMap(parts), ...[...stage.querySelectorAll('.cb-links .cb-stub')].map(g => g.getBoundingClientRect()), ...placed];
  // (the other items a reader could take the note for: every card, face and name but the ones it speaks of; notes aside)
  const others = cards.filter(c => !own.has(c.dataset.id) && !c.classList.contains('cb-note')).flatMap(parts);
  const m = 8 * k, e = 14 * k;
  const meets = (r, o) => r.left < o.right + m && o.left < r.right + m && r.top < o.bottom + m && o.top < r.bottom + m;
  const inside = (p, r, pad) => p.x > r.left - pad && p.x < r.right + pad && p.y > r.top - pad && p.y < r.bottom + pad;
  const gap = (r, o) => Math.hypot(Math.max(o.left - r.right, 0, r.left - o.right), Math.max(o.top - r.bottom, 0, r.top - o.bottom)) / k;
  const cost = r => {
    let c = r.left < s.left || r.top < s.top || r.right > s.right ? 1e9 : 0;
    for (const o of solid) if (meets(r, o)) c += 1e7;
    for (const p of ends) if (inside(p, r, e)) c += 1e7;
    for (const d of dots) if (inside(d, r, 4)) c += d.end ? 1e6 : 150;
    return c;
  };
  const rect = (x, y) => ({ left: x, top: y, right: x + nw, bottom: y + nh });
  // (how far a place lies from the card, and which side: under 0, right 12, over 20, left 30)
  const away = r => gap(r, shape);
  const side = r => (r.top >= shape.bottom ? 0 : r.left >= shape.right ? 12 : r.bottom <= shape.top ? 20 : 30);
  // (another item as near as its own card, or nearly)
  const nearer = (r, d) => others.some(o => gap(r, o) <= d + NEAR_SLACK);
  let best = null;
  const g = NOTE_STEP * k, R = NOTE_REACH * k;
  for (let y = shape.top - nh - R; y <= shape.bottom + R; y += g) for (let x = shape.left - nw - R; x <= shape.right + R; x += g) {
    const r = rect(x, y), d = away(r); if (d < 10) continue;
    const base = cost(r) + d * 3 + side(r) + Math.abs(r.left - shape.left) / k * 0.15;
    if (best && base >= best.c) continue;
    const c = base + (strict && nearer(r, d) ? NEARER : 0);
    if (!best || c < best.c) best = { r, c };
  }
  // (strict: nearer its own card than any other; else only clear of cards, faces, names, notes and line ends)
  if (!best || best.c >= (strict ? NEARER : 1e6)) return false;
  note.style.left = `${Math.round((best.r.left - box.left) / k)}px`; note.style.top = `${Math.round((best.r.top - box.top) / k)}px`;
  return true;
}
