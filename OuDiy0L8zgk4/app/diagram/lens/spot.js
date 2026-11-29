// Lens display variant "spot" (2026-11-27 night, STRATEGY §3): the answer comes forward. One grammar for the three
// questions, "지금 할 일" (now), "챙겨 볼 곳" (watch), "일의 순서" (flow): the cards that answer rise (the hover shadow, e2)
// with their own arrows, one after another along their order (200ms each, 90ms apart), marked in the one lens blue, and
// the rest of the board steps back without going pale. Chosen by ?lens-look=spot or localStorage aiplan.lensLook (app.js,
// dev/cards.html); the bar, the kept memos and people come from board-lens.js.
//   now:   at most 3 lit, each with a 3px ring; no numbers (the bar counts them), no reasons
//   watch: the same, and one reason line under each (a white capsule, not a sand note: the board's notes are sand, and a
//          reason mistaken for a note would be a second note form; the first sentence only, the advice after it stays in
//          the chat's answer); a reason said of several lit cards is one capsule under the lowest of them
//   flow:  the numbered cards rise in their order with the same ring and a 20px badge 1 … n (2026-11-27 night, round 1:
//          numbers alone, 10px at 50%, did not register), and the arrows between lit cards thicken to 3px as they rise
// The rest keeps its ink and colour: only the arrows and the notes step back (2026-11-27 night, round 1: greyed cards,
// faces and goal flag read as 'done'; public/lens/spot.css).
// When the lens goes (one press on the board, 닫기, Esc), everything settles back together in 200ms, then the classes go.
// Nothing here moves a card or changes a card's box (lens-check counts a card moved by > 1px): the rise is a shadow.
import * as base from '../board-lens.js?v=mx2h00am';
import { cardKind, handovers } from '../card-geometry.js?v=mx2h00am';

export const barClearance = base.barClearance;
export const placeBar = base.placeBar;

const LEAVE_MS = 210;
const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

// what to watch and what to do now light three places at most (STRATEGY §3; the dev page passes every watch item): the
// heaviest when the items are weighed, else the first three, in the order given
function atMost3(items) {
  if (items.length <= 3) return items;
  const weighed = items.some(x => x.weight != null);
  const top = new Set((weighed ? [...items].sort((a, b) => (b.weight || 0) - (a.weight || 0)) : items).slice(0, 3).map(x => x.id));
  return items.filter(x => top.has(x.id));
}
const reasonsOf = item => (Array.isArray(item.why) ? item.why : String(item.why || '').split(' · ')).map(r => String(r).trim()).filter(Boolean);

export function paintLens(stage, viewport, plan, lens, opts = {}) {
  if (!lens?.items?.length) return leave(stage, viewport, plan, opts);
  clearTimeout(stage.__spotLeave); stage.__spotLeave = 0;
  stage.classList.remove('spot-leaving');
  const flow = lens.intent === 'flow', watch = lens.intent === 'watch';
  // The order's contract (2026-11-27 night, shared with plan-lens.js): a number only from a numeric step, one sequence
  // for the whole board; a 일정 comes as a date anchor (anchor: true, no step), lit without a number; the work done in
  // between comes with between: true and no step, a thin outline without a number (a step-less item that is no anchor
  // is in-between work too: the side work of today's plan-flow). Now and watch: no numbers, three at most.
  const stepOf = x => (Number.isFinite(+x.step) && +x.step > 0 ? +x.step : null);
  const items = flow ? lens.items.map(x => ({ ...x, step: stepOf(x) })) : atMost3(lens.items).map(x => ({ ...x, step: null }));
  const between = new Set(flow ? items.filter(x => !x.step && !x.anchor).map(x => x.id) : []);
  // (board-lens.js paints the classes, the kept notes and people, the lines between lit cards and the bar; spot's
  // reasons are its own capsules, so it gets the items without them)
  base.paintLens(stage, viewport, plan, { ...lens, items: items.map(x => ({ ...x, why: '' })) }, opts);
  viewport.querySelector('.cb-lens-bar')?.classList.remove('spot-out');
  // (no in-between work, no sentence about it: a 일정 anchor has no number either, and the bar spoke of unmarked cards)
  const said0 = flow && !between.size && !lens.fromAnswer && viewport.querySelector('.cb-lens-bar .cb-lens-head span');
  if (said0) said0.textContent = '번호 순서대로 하면 돼요';
  const els = new Map([...stage.querySelectorAll('.cb-card.lens-on')].map(el => [el.dataset.id, el]));
  stage.querySelectorAll('.cb-card.spot-between').forEach(el => { if (!between.has(el.dataset.id)) el.classList.remove('spot-between'); });
  for (const id of between) els.get(id)?.classList.add('spot-between');
  // each lit card's turn along the order
  const turn = flow ? flowTurns(lens.flow, items) : new Map(items.map((x, i) => [x.id, i]));
  for (const [id, el] of els) el.style.setProperty('--lens-i', String(turn.get(id) ?? 0));
  // the first card rises in the same frame as the camera starts its glide (app.js frameLens): waiting 300ms for the
  // camera to arrive read as a freeze, the board zooming out with nothing lit (2026-11-27 night, round 1: 준협, 윤준우)
  stage.__spotWait = 0; stage.style.removeProperty('--spot-wait');
  // (numbers only on the order; on now and watch the ring alone says "this one", and the bar counts them)
  if (!flow) stage.querySelectorAll('.cb-lens-no').forEach(x => x.remove());
  const shown = stage.__spotWhy || new Set(), next = new Set(), near = new Set();
  if (watch) {
    // one capsule per reason, under the lowest of the cards it is said of
    const said = new Map();
    for (const item of items) {
      const words = reasonsOf(item); if (!words.length || !els.has(item.id)) continue;
      // (one line: the first sentence of the first reason, the why; the advice after it stays in the chat's answer)
      const text = words[0].split(/(?<=[.!?])\s+/)[0];
      if (!said.has(text)) said.set(text, []);
      said.get(text).push(item);
    }
    const marks = boardMarks(stage, viewport), placed = [];
    for (const [text, group] of said) {
      const hosts = group.map(x => els.get(x.id)).sort((a, b) => a.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom);
      const host = hosts.at(-1), key = `${group.map(x => x.id).join(',')}|${text}`;
      const w = document.createElement('div'); w.className = 'cb-lens-why spot';
      if (/지났어요|지남$|늦었어요/.test(text)) w.classList.add('late');
      w.textContent = text;
      w.style.setProperty('--lens-i', String(Math.max(...group.map(x => turn.get(x.id) ?? 0))));
      // (a capsule already shown before this render stays put without coming in again)
      if (shown.has(key)) w.classList.add('kept');
      next.add(key);
      host.append(w);
      // (no free side by its card: no capsule; the chat's answer says it)
      if (!placeWhy(stage, host, hosts, w, marks, placed)) { w.remove(); next.delete(key); continue; }
      placed.push(w.getBoundingClientRect());
      // a reason about the work before ("앞의 두 가지가 끝나 있어야 해요"): those cards get the thin outline, their arrows
      // come forward (round 1, 연구실 R5, 윤준우 R5: the two it spoke of were faded, and one had no arrow in sight)
      if (/끝나야|끝나 있어야/.test(text)) for (const x of group) for (const id of before(plan, x.id)) if (!els.has(id)) near.add(id);
    }
    // the bar is placed again now that the capsules are there (board-lens.js keeps it off them)
    const bar = viewport.querySelector('.cb-lens-bar');
    if (bar && stage.querySelector('.cb-lens-why.spot')) base.placeBar(bar, stage, viewport, opts.top ?? null);
  }
  stage.__spotWhy = next;
  stage.querySelectorAll('.cb-card.spot-near').forEach(el => { if (!near.has(el.dataset.id)) el.classList.remove('spot-near'); });
  for (const el of stage.querySelectorAll('.cb-card')) if (near.has(el.dataset.id)) el.classList.add('spot-near');
  lineRules(plan, new Set(els.keys()), flow, turn, stage.__spotWait || 0, near);
}

// The open work just before an item, as plan-lens.js counts it for its reasons: work, 일정 and results with a link into
// it, and work handed to a person who does the item with it (할 일 → 인물 → 할 일, card-geometry.js handovers)
function before(plan, id) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n]));
  const work = n => ['task', 'milestone', 'deliverable'].includes(cardKind(n));
  const open = n => !n?.done && n?.data?.status !== 'done';
  const out = new Set();
  for (const l of plan?.links || []) if (l.to === id && work(nodes.get(l.from)) && open(nodes.get(l.from))) out.add(l.from);
  let hand = new Map(); try { hand = handovers(plan); } catch {}
  const byId = new Map((plan?.links || []).map(l => [l.id, l]));
  for (const [lid, to] of hand) { const l = byId.get(lid); if (to === id && l && work(nodes.get(l.from)) && open(nodes.get(l.from))) out.add(l.from); }
  out.delete(id);
  return out;
}

// The lens goes: the lit cards settle, the rest comes back and the capsules, numbers and bar fade, all in 200ms, then
// board-lens.js takes the classes off (a press on the board, 닫기, Esc; no delay when motion is reduced)
function leave(stage, viewport, plan, opts) {
  const finish = () => {
    stage.__spotLeave = 0; stage.classList.remove('spot-leaving'); base.paintLens(stage, viewport, plan, null, opts);
    stage.querySelectorAll('.cb-card.spot-between, .cb-card.spot-near').forEach(el => el.classList.remove('spot-between', 'spot-near'));
    stage.__spotWhy = new Set(); stage.__spotKey = null; stage.__spotWait = 0; stage.style.removeProperty('--spot-wait'); lineRules(null);
  };
  if (!stage.classList.contains('lensing') || reducedMotion()) { clearTimeout(stage.__spotLeave); finish(); return; }
  if (stage.__spotLeave) return;
  stage.classList.add('spot-leaving');
  viewport.querySelector('.cb-lens-bar')?.classList.add('spot-out');
  stage.__spotLeave = setTimeout(finish, LEAVE_MS);
}

// The lines that come forward, as rules on the lines' ids, not classes on the lines: the board draws its lines anew on
// every step of a camera glide and every settle (card-board.js zoomed, drawLinks), and a class set here was gone by the
// time the view stopped (the app's order lit its cards with their arrows still faded). A lit card comes forward with its
// own arrows (what comes before it and after it: "앞의 두 가지가 끝나 있어야 해요" spoke of two arrows the lens had faded),
// its people's lines and its memos' lines; on the order, the arrows between lit cards thicken to 3px when the card they
// lead to rises. lineRules(null) takes them away.
const STEP_MS = 90, NOTE_KINDS = ['note', 'question', 'constraint', 'idea', 'hypothesis'];
function lineRules(plan, lit, flow, turn, wait = 0, before = new Set()) {
  let style = document.getElementById('spot-lens-lines');
  if (!plan) { if (style) style.textContent = ''; return; }
  if (!style) { style = document.createElement('style'); style.id = 'spot-lens-lines'; document.head.append(style); }
  const nodes = new Map((plan.nodes || []).map(n => [n.id, n]));
  const kindOf = id => nodes.get(id)?.kind || nodes.get(id)?.type;
  const keep = new Set([...lit, ...before]);
  for (const l of plan.links || []) {
    if (lit.has(l.to) && ['person', ...NOTE_KINDS].includes(kindOf(l.from))) keep.add(l.from);
    if (lit.has(l.from) && NOTE_KINDS.includes(kindOf(l.to))) keep.add(l.to);
  }
  const at = 'html[data-lens-look="spot"] .cb-stage.lensing:not(.spot-leaving) .cb-links';
  const sel = id => `[data-link="${CSS.escape(String(id))}"]`;
  const near = [], thick = [];
  for (const l of plan.links || []) {
    if (!(lit.has(l.from) || lit.has(l.to) || (keep.has(l.from) && keep.has(l.to)))) continue;
    near.push(`${at} path${sel(l.id)}, ${at} .cb-assign-end${sel(l.id)}`);
    if (flow && lit.has(l.from) && lit.has(l.to)) thick.push(`${at} .flow path${sel(l.id)}:not(.assign):not(.memo):not(.tie) { stroke-width: 3; transition-delay: ${wait + (turn.get(l.to) ?? 0) * STEP_MS}ms; }`);
  }
  style.textContent = (near.length ? `${near.join(',\n')} { opacity: 1; }\n` : '') + thick.join('\n');
}

// The order's turns: a path card at its step (each band's path from its own first step, the bands side by side), a side
// work just after the path card it forks off, one more for each card along its chain
function flowTurns(flow, items) {
  const turn = new Map();
  const steps = flow?.steps || {};
  for (const x of items) if (x.step) turn.set(x.id, x.step - 1);
  for (const b of flow?.branches || []) {
    const start = b.forks && steps[b.forks] ? steps[b.forks] : b.joins && steps[b.joins] ? Math.max(0, steps[b.joins] - 1 - b.ids.length) : 0;
    b.ids.forEach((id, j) => { if (!turn.has(id)) turn.set(id, start + j); });
  }
  let i = 0;
  for (const x of items) if (!turn.has(x.id)) turn.set(x.id, i++);
  return turn;
}

// What a capsule must not lie on, in the page's px: every card's visible shape (a face, not the box round it and its
// name), names, notes, the goal's flags, the bar; the board's line ends, and its lines as dots every 10px
function boardMarks(stage, viewport) {
  const r = stage.getBoundingClientRect(), k = r.width / (stage.offsetWidth || 1) || 1;
  const parts = c => [c.querySelector(':scope > .cb-shape') || c, c.querySelector(':scope > .cb-pname')].filter(Boolean);
  const solid = [...stage.querySelectorAll('.cb-card')].flatMap(c => parts(c).map(e => ({ r: e.getBoundingClientRect(), dim: c.classList.contains('lens-dim') && !c.classList.contains('kind-person') && !c.classList.contains('cb-note'), card: c })));
  for (const g of stage.querySelectorAll('.cb-links .cb-stub')) solid.push({ r: g.getBoundingClientRect(), dim: false, card: null });
  const bar = viewport.querySelector('.cb-lens-bar'); if (bar) solid.push({ r: bar.getBoundingClientRect(), dim: false, card: null });
  const dots = [], ends = [];
  for (const p of stage.querySelectorAll('.cb-links .flow path:not(.twin), .cb-links .stubs path:not(.flag)')) {
    let L = 0; try { L = p.getTotalLength(); } catch { continue; }
    const at = t => { const q = p.getPointAtLength(t); return { x: r.left + q.x * k, y: r.top + q.y * k }; };
    ends.push(at(0), at(L));
    for (let t = 0; t <= L; t += 10) dots.push({ ...at(t), end: t < 30 || L - t < 30 });
  }
  return { solid: solid.filter(s => s.r.width || s.r.height), dots, ends, stage: r, k };
}

// Where a reason capsule goes (2026-11-27 night, round 1: the capsules lay against a memo and across arrows, 8px at 60%):
// right beside its card, on a side with no arrow, no note and no other card: under it (left, middle, right), over it,
// right of it, left of it. Nothing it may touch: no card, face, name, note (12px clear), flag, the bar or another
// capsule, and no line at all (a side an arrow or a person's line runs through is not free). With no free side it is
// not shown: the chat's answer carries the reason. -> true when placed
const GAP = 8, NOTE_CLEAR = 12;
function placeWhy(stage, host, hosts, w, { solid, dots, ends, stage: s, k }, placed) {
  w.style.left = '0px'; w.style.top = '0px';
  const box = host.getBoundingClientRect();
  const shapes = hosts.map(h => (h.querySelector(':scope > .cb-shape') || h).getBoundingClientRect());
  const around = { left: Math.min(...shapes.map(r => r.left)), top: Math.min(...shapes.map(r => r.top)), right: Math.max(...shapes.map(r => r.right)), bottom: Math.max(...shapes.map(r => r.bottom)) };
  const size = w.getBoundingClientRect(), nw = size.width, nh = size.height, g = GAP * k;
  const own = new Set(hosts);
  const rect = (x, y) => ({ left: x, top: y, right: x + nw, bottom: y + nh });
  const meets = (a, b, m) => a.left < b.right + m && b.left < a.right + m && a.top < b.bottom + m && b.top < a.bottom + m;
  const inside = (p, a, pad) => p.x > a.left - pad && p.x < a.right + pad && p.y > a.top - pad && p.y < a.bottom + pad;
  const free = a => {
    if (a.left < s.left || a.top < s.top || a.right > s.right) return false;
    for (const o of solid) if (!own.has(o.card) && meets(a, o.r, (o.card?.classList.contains('cb-note') ? NOTE_CLEAR : 4) * k)) return false;
    for (const o of placed) if (meets(a, o, 6 * k)) return false;
    for (const p of ends) if (inside(p, a, 6 * k)) return false;
    for (const d of dots) if (inside(d, a, 2 * k)) return false;
    return true;
  };
  const cx = (around.left + around.right - nw) / 2, cy = (around.top + around.bottom - nh) / 2;
  const under = around.bottom + g, over = around.top - nh - g, right = around.right + g * 1.5, left = around.left - nw - g * 1.5;
  const places = [
    [around.left, under], [around.left, over], [cx, under], [cx, over], [around.right - nw, under], [around.right - nw, over],
    [right, cy], [right, around.top], [right, around.bottom - nh], [left, cy], [left, around.top], [left, around.bottom - nh],
  ];
  for (const [x, y] of places) {
    const a = rect(x, y);
    if (!free(a)) continue;
    w.style.left = `${Math.round((a.left - box.left) / k)}px`;
    w.style.top = `${Math.round((a.top - box.top) / k)}px`;
    return true;
  }
  return false;
}

// ---- the chat's half (2026-11-27 night, round 1: 교수님 fix 6, the words and the marks tied) ----------------------------
// decorateChat(box, lens, { plan }): called by app.js after the chat is drawn and after the lens is painted; under the
// answer to the question, one quiet card says what the board shows: "보드에 표시한 …", each lit card by name with the
// same mark as on the board (the ring; on the order its number), and its reason in a line. Lens null takes it away.
export function decorateChat(box, lens, { plan = null } = {}) {
  if (!box) return;
  box.querySelectorAll('.spot-key').forEach(el => el.remove());
  if (!lens?.items?.length || !plan) return;
  const answer = answerOf(box, lens.question);
  if (!answer.length) return;
  const flow = lens.intent === 'flow';
  const names = new Map((plan.nodes || []).map(n => [n.id, n.name || n.title || n.id]));
  const stepOf = x => (Number.isFinite(+x.step) && +x.step > 0 ? +x.step : null);
  const items = (flow ? lens.items : atMost3(lens.items)).filter(x => names.has(x.id));
  if (!items.length) return;
  const key = document.createElement('div'); key.className = 'spot-key'; key.setAttribute('role', 'note');
  const head = document.createElement('div'); head.className = 'spot-key-h';
  head.textContent = `보드에 표시한 ${flow ? '일의 순서' : lens.intent === 'watch' ? '챙겨 볼 곳' : '지금 할 일'}`;
  key.append(head);
  const row = (mark, id, why = '') => {
    const r = document.createElement('div'); r.className = 'spot-key-row';
    const t = document.createElement('span'); t.className = 'spot-key-text';
    const b = document.createElement('b'); b.textContent = names.get(id); t.append(b);
    if (why) { const w = document.createElement('span'); w.className = 'spot-key-why'; w.textContent = why; t.append(w); }
    r.append(mark, t); return r;
  };
  const ring = () => { const m = document.createElement('i'); m.className = 'spot-key-ring'; m.setAttribute('aria-hidden', 'true'); return m; };
  if (flow) {
    const steps = items.filter(x => stepOf(x)).sort((a, b) => stepOf(a) - stepOf(b));
    for (const x of steps) { const m = document.createElement('i'); m.className = 'spot-key-no'; m.textContent = String(stepOf(x)); key.append(row(m, x.id)); }
    const group = (title, list) => {
      if (!list.length) return;
      const h = document.createElement('div'); h.className = 'spot-key-band'; h.textContent = title; key.append(h);
      const p = document.createElement('div'); p.className = 'spot-key-side'; p.textContent = list.map(x => names.get(x.id)).join(', '); key.append(p);
    };
    group('날짜가 정해진 일정', items.filter(x => !stepOf(x) && x.anchor));
    group('그사이에 함께 할 일 (얇은 테두리)', items.filter(x => !stepOf(x) && !x.anchor));
  } else {
    for (const x of items) key.append(row(ring(), x.id, reasonsOf(x)[0] || ''));
  }
  const last = answer.at(-1), tail = last.querySelector(':scope > .fix, :scope > .badge');
  if (tail) last.insertBefore(key, tail); else last.append(key);
}

// the assistant's messages after the user's question (the last one asked with these words)
function answerOf(box, question) {
  const users = [...box.querySelectorAll('.msg.user')];
  const own = el => [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
  const q = String(question || '').trim();
  const asked = (q ? users.filter(el => own(el) === q || own(el).includes(q)) : users).at(-1);
  if (!asked) return [];
  const out = [];
  for (let el = asked.nextElementSibling; el && !el.matches('.msg.user'); el = el.nextElementSibling) {
    if (el.matches('.msg.assistant') && !el.matches('.pending, .thought, .done-note, .thinking-indicator') && el.textContent.trim()) out.push(el);
  }
  return out;
}
