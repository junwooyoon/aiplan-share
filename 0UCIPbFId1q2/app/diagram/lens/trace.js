// Lens display variant "trace" (길 따라 긋기, 2026-11-27 night, STRATEGY §3): the board's own arrows answer. Nothing on
// the board steps back (the default painter's faded board read as empty ghost boxes, and the user disliked a 26% ghost
// board before); the answer is drawn ON the board in one colour, the accent blue, with one grammar for the three
// questions:
//   a ring        round a card the answer names (2px, like the default painter's), and on it a small tab with the
//                 answer's word for that card: "지금" (what to do now) or the one reason line (what to watch);
//   a band        a highlighter stroke (16px, blue 30%) laid UNDER the arrows the answer runs along, drawn in the arrows'
//                 direction, so the drawing of the line is the animation and explains itself:
//     now    the arrows from the finished work into the cards to do now (the ring comes as the band arrives);
//     watch  what the reason is about: from a 할 일 forward, everything that slips if it is late ("늦으면 여기까지"); into
//            a 일정 the open steps still left before its fixed day ("남은 단계가 2개예요");
//     flow   the main path of every band from its start to its end (900ms, one stretch after another), then the side
//            work (400ms, a thinner band); the cards to do now on it keep the ring and the "지금" tab.
// The bar's words say which question was answered. Nothing is pushed down: the bar takes a free place along the top or
// the bottom of the board; no tab lies on a face. One press on the board or Esc (app.js) lets it go: everything fades in
// 200ms. The camera, when it must move to show the lit cards (app.js frameLens), moves first and the band is drawn after.
// Same contract as board-lens.js: paintLens(stage, viewport, plan, lens, { onClose, top, board }); lit cards carry
// .lens-on (app.js frames them, tools/lens-check.mjs counts them).
import { cardKind, handovers } from '../card-geometry.js?v=mx2h000w';
import { barClearance as baseClearance } from '../board-lens.js?v=mx2h000w';

const SVG = 'http://www.w3.org/2000/svg';
const WORK = ['task', 'milestone', 'deliverable', 'goal'];
const SPINE_MS = 900, BRANCH_MS = 400, IN_MS = 420, OUT_MS = 700, CAMERA_MS = 420, FADE_MS = 200;
const dayMs = s => (s ? Date.parse(`${String(s).slice(0, 10)}T00:00:00Z`) : null);

export function paintLens(stage, viewport, plan, lens, { onClose, top = null, board = null } = {}) {
  const st = stage.__trace || (stage.__trace = { key: '', leave: 0 });
  // the default painter's marks, if it painted before this look loaded
  stage.classList.remove('lensing', 'lens-watch', 'lens-flow');
  stage.querySelectorAll('.lens-dim').forEach(el => el.classList.remove('lens-dim'));
  stage.querySelectorAll('.cb-lens-no').forEach(el => el.remove());
  if (!lens?.items?.length) { letGo(stage, viewport, st, board); return; }
  if (st.leave) { clearTimeout(st.leave); st.leave = 0; clearAll(stage, viewport); }
  const intent = ['now', 'watch', 'flow'].includes(lens.intent) ? lens.intent : 'now';
  const today = String(lens.today || lens.since || new URLSearchParams(location.search).get('today') || new Date().toISOString()).slice(0, 10);
  const g = graphOf(plan, today);
  // (at most three lit for now and watch, the heaviest when weights come: the dev page passes every watch item)
  const all = lens.items.filter(x => g.nodes.has(x.id));
  const top3 = new Set([...all].sort((a, b) => (b.weight || 0) - (a.weight || 0)).slice(0, 3).map(x => x.id));
  const items = intent === 'flow' ? all : all.filter(x => top3.has(x.id));
  const els = new Map([...stage.querySelectorAll('.cb-card[data-id]')].map(el => [el.dataset.id, el]));
  // the cards with a ring and their tab's words; on the order, the cards to do now on the path
  const here = new Set(intent === 'flow' ? (lens.flow?.here || []) : items.map(x => x.id));
  const ringed = items.filter(x => here.has(x.id));
  // the arrows the answer runs along: [{ from, to, links, at, part }] (at: the stretch's place in the drawing, 0 … 1)
  const runs = intent === 'flow' ? flowRuns(g, lens.flow, items) : intent === 'watch' ? watchRuns(g, items) : nowRuns(g, items);
  // links never drawn on the resting board that the band needs (between two 일정, docs/계획_문법.md R1): drawn while the
  // lens lasts, as the default painter does for a lit 일정's inputs
  const hidden = [...new Set(runs.flatMap(r => r.links).filter(id => { const l = g.byId.get(id); return l && g.kind(l.from) === 'milestone' && g.kind(l.to) === 'milestone'; }))];
  board?.lensLines?.(hidden);
  const key = JSON.stringify([intent, items.map(x => [x.id, x.why || '', x.step || 0]), [...here]]);
  const fresh = key !== st.key;
  st.key = key;
  stage.classList.add('trace-on');
  // (the dev page, dev/cards.html, gives no top: it draws stills, so the answer is drawn whole at once)
  stage.classList.toggle('trace-still', top == null);
  stage.classList.toggle('trace-flow', intent === 'flow');
  // (the camera must move first when a lit card is off the board's visible part: the band waits for it)
  const wait = fresh && top != null && offScreen(viewport, items.map(x => els.get(x.id)).filter(Boolean), top) ? CAMERA_MS : 0;
  if (fresh) st.wait = wait;
  // lit cards: .lens-on for the app and the checks; the ring only where the answer names the card itself
  const lit = new Set(items.map(x => x.id)), ring = new Set(ringed.map(x => x.id));
  for (const [id, el] of els) {
    el.classList.toggle('lens-on', lit.has(id));
    el.classList.toggle('trace-ring', ring.has(id));
    el.classList.toggle('trace-path', lit.has(id) && !ring.has(id));
    if (!ring.has(id)) el.querySelectorAll(':scope > .trace-tab').forEach(t => t.remove());
  }
  // the band, under the arrows
  drawBand(stage, runs, fresh, st);
  // when the ring comes: as the band reaches the card (now), at once (watch, flow)
  const into = new Map();
  for (const r of runs) if (r.part === 'in') into.set(r.to, Math.max(into.get(r.to) || 0, IN_MS * 0.7));
  // the tabs, on the rings
  const taken = [];
  for (const item of ringed) {
    const el = els.get(item.id); if (!el) continue;
    if (fresh) el.style.setProperty('--trace-ring-d', `${st.wait + (into.get(item.id) || 0)}ms`);
    const words = intent === 'watch' ? reasonLine(item.why) : '지금';
    let tab = el.querySelector(':scope > .trace-tab');
    if (tab && tab.dataset.words !== words) { tab.remove(); tab = null; }
    if (!words) { tab?.remove(); continue; }
    if (!tab) {
      tab = document.createElement('div');
      tab.className = `cb-lens-why trace-tab ${intent === 'watch' ? 'reason' : 'now'}`;
      tab.dataset.words = words; tab.textContent = words;
      if (/지났어요|지남$/.test(words)) tab.classList.add('late');
      el.append(tab);
    }
    placeTab(el, tab, stage, taken);
    taken.push(tab.getBoundingClientRect());
  }
  // the bar: what was asked, in plain words; never a reason
  let bar = viewport.querySelector('.cb-lens-bar');
  if (bar?.classList.contains('trace-out')) { bar.remove(); bar = null; }
  if (!bar) {
    bar = document.createElement('div'); bar.className = 'cb-lens-bar trace-bar'; bar.setAttribute('role', 'status');
    bar.addEventListener('pointerdown', e => e.stopPropagation());
    viewport.append(bar);
  }
  const n = items.length, branches = intent === 'flow' && runs.some(r => r.part === 'branch');
  const title = intent === 'flow' ? '일의 순서' : intent === 'watch' ? `챙겨 볼 곳 ${n}군데` : `지금 할 일 ${n}개`;
  const why = intent === 'flow' ? (branches ? '굵은 파란 길이 순서예요. 가는 길은 그사이에 함께 해요' : '파란 길을 따라 순서대로 하면 돼요')
    : lens.fromAnswer ? 'AI 답에 나온 카드예요'
      : intent === 'watch' ? '미리 챙겨 두면 좋은 곳이에요' : '앞일이 끝나서 지금 시작할 수 있는 일이에요';
  bar.classList.toggle('watch', intent === 'watch'); bar.classList.toggle('flow', intent === 'flow');
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = `<div class="cb-lens-head"><i aria-hidden="true"></i><b>${esc(title)}</b><span>${esc(why)}</span><button type="button">닫기</button></div>`;
  if (bar.dataset.html !== html) { bar.innerHTML = html; bar.dataset.html = html; }
  placeBar(bar, stage, viewport, top);
  bar.querySelector('button').onclick = e => { e.stopPropagation(); onClose?.(); };
}

// How far the board would have to move down for nothing to lie under the bar (app.js frameLens; the dev page): the
// default painter's measure, which counts the tabs too (.cb-lens-why)
export function barClearance(stage, viewport) { return baseClearance(stage, viewport); }

// Where the bar goes: along the top under the plan's title (middle, left, right), else along the bottom (middle, left),
// wherever nothing of the board lies under it, so nothing is pushed down; only when every place has something under it
// does it stay in the middle of the top (app.js then glides the view, and back on dismiss). Without a top (the dev page)
// it stays in the middle, and the page moves the board. -> where it went
const BAR_PLACES = ['center', 'left', 'right', 'bottom', 'bottom-left'];
export function placeBar(bar, stage, viewport, top = null) {
  bar.style.top = top != null ? `${Math.round(top)}px` : '';
  for (const at of top != null ? BAR_PLACES : ['center']) {
    bar.dataset.at = at;
    bar.style.top = at.startsWith('bottom') ? '' : top != null ? `${Math.round(top)}px` : '';
    if (!baseClearance(stage, viewport)) return at;
  }
  bar.dataset.at = 'center'; bar.style.top = top != null ? `${Math.round(top)}px` : '';
  return 'center';
}

// ---------------------------------------------------------------------------------------------------------------------
// the plan as steps between work (links, and work handed through a person: card-geometry.js handovers)
function graphOf(plan, today) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n]));
  const kind = id => cardKind(nodes.get(id));
  const work = id => WORK.includes(kind(id));
  const links = (plan?.links || []).filter(l => nodes.has(l.from) && nodes.has(l.to) && l.from !== l.to);
  const byId = new Map(links.map(l => [l.id, l]));
  const steps = links.filter(l => work(l.from) && work(l.to)).map(l => ({ from: l.from, to: l.to, links: [l.id] }));
  const hand = handovers(plan);
  for (const l of links) {
    if (!hand.has(l.id) || !work(l.from)) continue;
    const to = hand.get(l.id), l2 = links.find(x => x.from === l.to && x.to === to);
    steps.push({ from: l.from, to, links: [l.id, l2?.id].filter(Boolean) });
  }
  const inn = new Map(), out = new Map(), add = (m, k, v) => (m.get(k) || m.set(k, []).get(k)).push(v);
  for (const s of steps) { add(inn, s.to, s); add(out, s.from, s); }
  const t0 = dayMs(today);
  const finished = id => { const n = nodes.get(id); return !!n?.done || n?.data?.status === 'done' || (['milestone', 'goal'].includes(kind(id)) && dayMs(n?.date?.start) != null && dayMs(n.date.start) < t0); };
  const given = id => kind(id) === 'deliverable' && !(inn.get(id) || []).length;
  const open = id => !finished(id) && !given(id);
  return { nodes, kind, byId, steps, inn, out, open };
}

// now: the arrows into each card to do now (all its earlier work is finished)
function nowRuns(g, items) {
  return items.flatMap(x => (g.inn.get(x.id) || []).map(s => ({ ...s, at: 0, part: 'in' })));
}

// watch: the arrows its reason speaks of (plan-lens.js watchSet's words), so the band says what the tab says: the open
// steps still left before a date ("남은 단계가 2개예요": back to where the work stands), the work it waits for ("앞의 두
// 가지가 끝나 있어야 해요", "…받아야 시작해요": the arrows into it), the next work that waits for it ("…이걸 받아야 다음
// 일을 해요", "교수님 확인을 거쳐야 넘어가요", "여기서 일이 세 갈래로 나뉘어요", a passed due day: the arrows out of it),
// everything that slips or stops with it ("뒤의 5개가 함께 밀려요"; "…가는 길이 모두 이 일을 지나요": on to those dates);
// a reason about people or time alone ("함께 하는 일이에요", "마감이 3일 차이예요") draws none. (Before, every lit card
// drew all it led to or came from, and three lit cards painted the whole thesis board blue.)
export function reach(reason) {
  const r = String(reason || '');
  if (/남은 단계/.test(r)) return { back: true, depth: Infinity };
  if (/가는 길이 모두 이 일을 지나요/.test(r)) return { back: false, depth: Infinity, toDates: true };
  if (/뒤의 \d+개가 함께 밀려요/.test(r)) return { back: false, depth: Infinity };
  if (/끝나야 시작|끝나야 만들|끝나 있어야|받아야 시작/.test(r)) return { back: true, depth: 1 };
  if (/받아야 다음 일|확인을 거쳐야|갈래로 나뉘어요|기한이 .*지났어요/.test(r)) return { back: false, depth: 1 };
  return null;
}
function watchRuns(g, items) {
  const runs = [], seen = new Set(), date = id => ['milestone', 'goal'].includes(g.kind(id));
  for (const x of items) {
    const how = reach(reasonLine(x.why)); if (!how) continue;
    const { back } = how;
    // ("…가는 길이 모두 이 일을 지나요": only the ways to the dates that cannot be reached without this work, as
    // plan-lens.js counts them; the LoP board's band ran on into the poster's band, whose deadline has a way of its own)
    const only = how.toDates ? waysThrough(g, x.id) : null;
    const depth = new Map([[x.id, 0]]), queue = [x.id], mine = [];
    while (queue.length) {
      const id = queue.shift(), d = depth.get(id);
      if (d >= how.depth || (how.toDates && id !== x.id && date(id))) continue;
      for (const s of (back ? g.inn : g.out).get(id) || []) {
        const next = back ? s.from : s.to;
        if (!g.open(next) || (only && !only.has(next))) continue;
        const k = `${s.from}>${s.to}`; if (seen.has(k)) continue; seen.add(k);
        mine.push({ ...s, depth: d });
        if (!depth.has(next)) { depth.set(next, d + 1); queue.push(next); }
      }
    }
    const deep = Math.max(1, ...mine.map(r => r.depth + 1));
    // (drawn in the arrows' direction: into the card from the farthest step first; out of it from the card on)
    for (const r of mine) runs.push({ from: r.from, to: r.to, links: r.links, at: back ? (deep - 1 - r.depth) / deep : r.depth / deep, span: 1 / deep, part: 'watch' });
  }
  return runs;
}
// the items on the ways from `id` to the dates every way to which passes through it -> Set
function waysThrough(g, id) {
  const date = x => ['milestone', 'goal'].includes(g.kind(x));
  const walk = (from, next, skip = null) => { const seen = new Set(), stack = [...from]; while (stack.length) { const x = stack.pop(); for (const y of next(x)) if (y !== skip && !seen.has(y)) { seen.add(y); stack.push(y); } } return seen; };
  const outs = x => (g.out.get(x) || []).map(s => s.to), ins = x => (g.inn.get(x) || []).map(s => s.from);
  const ahead = walk([id], outs);
  const sources = [...g.nodes.keys()].filter(x => !(g.inn.get(x) || []).length && (g.out.get(x) || []).length && x !== id);
  const around = walk(sources, outs, id);
  sources.forEach(x => around.add(x));
  const through = [...ahead].filter(t => date(t) && g.open(t) && !around.has(t));
  const before = walk(through, ins);
  return new Set([...through, ...[...ahead].filter(x => before.has(x))]);
}

// flow: the main paths one stretch after another, then the side work (plan-flow.js flowSet)
function flowRuns(g, flow, items) {
  const runs = [], step = (a, b) => g.steps.find(s => s.from === a && s.to === b);
  let spines = flow?.spines;
  if (!spines?.length) { const ids = items.filter(x => x.step).map(x => x.id); spines = ids.length ? [{ ids }] : []; }
  const pairs = spines.flatMap(s => s.ids.slice(1).map((b, i) => [s.ids[i], b])).map(([a, b]) => step(a, b)).filter(Boolean);
  pairs.forEach((s, i) => runs.push({ ...s, at: i / pairs.length, span: 1 / pairs.length, part: 'spine' }));
  const side = (flow?.branches || []).flatMap(b => {
    const ids = [b.forks, ...b.ids, b.joins].filter(Boolean);
    return ids.slice(1).map((y, i) => step(ids[i], y)).filter(Boolean);
  });
  side.forEach((s, i) => runs.push({ ...s, at: i / side.length, span: 1 / side.length, part: 'branch' }));
  return runs;
}

// the band: one highlighter stroke under each arrow the answer runs along, on the arrow's own drawn path (an arrow the
// board does not draw, like the goal's, gives none); kept, not drawn anew, while the same answer shows, and following
// the arrows when the board redraws them (a tick, a card moved)
function drawBand(stage, runs, fresh, st) {
  const svg = stage.querySelector('svg.cb-links'); if (!svg) return;
  let g = svg.querySelector(':scope > g.cb-trace');
  if (g && fresh) { g.remove(); g = null; }
  if (!g) { g = document.createElementNS(SVG, 'g'); g.setAttribute('class', 'cb-trace'); svg.insertBefore(g, svg.querySelector(':scope > g.flow')); }
  if (fresh) {
    const done = new Set();
    for (const r of runs) for (const id of r.links) {
      if (done.has(id)) continue; done.add(id);
      const p = document.createElementNS(SVG, 'path');
      p.setAttribute('class', `trace-band ${r.part}`); p.setAttribute('pathLength', '1'); p.dataset.link = id;
      const [start, len] = timing(r);
      p.style.setProperty('--trace-d', `${Math.round(st.wait + start)}ms`); p.style.setProperty('--trace-t', `${Math.round(len)}ms`);
      g.append(p);
    }
  }
  syncBand(stage);
  // the board redraws its lines on every move and render: the band follows
  const groups = [...svg.querySelectorAll(':scope > g.flow, :scope > g.impact')];
  if (!st.observer || st.observed?.some((x, i) => x !== groups[i])) {
    st.observer?.disconnect();
    st.observer = new MutationObserver(() => syncBand(stage));
    groups.forEach(x => st.observer.observe(x, { childList: true }));
    st.observed = groups;
  }
}
// -> [delay, duration] of a stretch, in ms
function timing(r) {
  if (r.part === 'spine') return [r.at * SPINE_MS, Math.max(140, r.span * SPINE_MS)];
  if (r.part === 'branch') return [SPINE_MS + r.at * BRANCH_MS, Math.max(140, r.span * BRANCH_MS)];
  if (r.part === 'watch') return [180 + r.at * OUT_MS, Math.max(160, r.span * OUT_MS)];
  return [0, IN_MS];
}
function syncBand(stage) {
  for (const p of stage.querySelectorAll('svg.cb-links > g.cb-trace > path')) {
    const id = p.dataset.link, src = stage.querySelector(`svg.cb-links > g.flow path[data-link="${CSS.escape(id)}"]:not(.twin), svg.cb-links > g.impact path.lens-in[data-link="${CSS.escape(id)}"]`);
    const d = src?.getAttribute('d') || '';
    if (p.getAttribute('d') !== d) { if (d) p.setAttribute('d', d); else p.removeAttribute('d'); }
  }
}

// the lens let go: everything fades together (200ms), then goes
function letGo(stage, viewport, st, board) {
  const any = stage.classList.contains('trace-on') || stage.querySelector('.lens-on, .trace-ring, .trace-tab, svg.cb-links > g.cb-trace') || viewport.querySelector('.cb-lens-bar:not(.trace-out)');
  if (!any) return;
  st.key = '';
  board?.lensLines?.([]);
  stage.querySelectorAll('.cb-card.lens-on').forEach(el => el.classList.remove('lens-on'));
  stage.classList.remove('trace-on', 'trace-flow');
  stage.classList.add('trace-leaving');
  viewport.querySelector('.cb-lens-bar')?.classList.add('trace-out');
  clearTimeout(st.leave);
  st.leave = setTimeout(() => { st.leave = 0; if (!st.key) clearAll(stage, viewport); }, FADE_MS + 20);
}
function clearAll(stage, viewport) {
  stage.classList.remove('trace-leaving');
  stage.querySelectorAll('.cb-card').forEach(el => { el.classList.remove('lens-on', 'trace-ring', 'trace-path'); el.style.removeProperty('--trace-ring-d'); });
  stage.querySelectorAll('.trace-tab').forEach(el => el.remove());
  stage.querySelector('svg.cb-links > g.cb-trace')?.remove();
  viewport.querySelectorAll('.cb-lens-bar').forEach(el => el.remove());
}

// a watch reason as one line on the tab: its first sentence (the reasons come as a list, or joined by ' · ')
function reasonLine(why) {
  const all = (Array.isArray(why) ? why : String(why || '').split(' · ')).map(r => String(r?.text ?? r).trim()).filter(Boolean);
  return all[0] || '';
}

// is any of these cards off the board's visible part (under the plan's title bar, or past an edge)?
function offScreen(viewport, cards, top) {
  const v = viewport.getBoundingClientRect(), m = 8;
  return cards.some(el => { const r = (el.querySelector(':scope > .cb-shape') || el).getBoundingClientRect(); return r.width && (r.left < v.left + m || r.right > v.right - m || r.top < v.top + top || r.bottom > v.bottom - m); });
}

// Where a tab goes on its ring: over the card's top left, like a folder's tab, else hanging under it, else beside it;
// the first place that covers no card, face, name, note or other tab (a face weighs most, then a name); the place
// covering least when none is free
function placeTab(card, tab, stage, taken) {
  const k = stage.getBoundingClientRect().width / (stage.offsetWidth || 1) || 1;
  const box = card.getBoundingClientRect(), shape = (card.querySelector(':scope > .cb-shape') || card).getBoundingClientRect();
  tab.style.left = '0px'; tab.style.top = '0px'; tab.style.maxWidth = `${Math.max(232, Math.round(shape.width / k) + 24)}px`;
  const size = tab.getBoundingClientRect(), w = size.width, h = size.height, R = 5 * k, inset = 12 * k;
  const places = [
    ['top', shape.left - R + inset, shape.top - R - h + 2 * k],
    ['bottom', shape.left - R + inset, shape.bottom + R - 2 * k],
    ['right', shape.right + R + 6 * k, shape.top],
    ['left', shape.left - R - 6 * k - w, shape.top],
  ];
  const others = [...stage.querySelectorAll('.cb-card')].filter(c => c !== card);
  const rects = [];
  for (const c of others) {
    for (const el of [c.matches('.cb-cell, .cb-note') ? c : c.querySelector(':scope > .cb-shape'), c.querySelector(':scope > .cb-pname')]) {
      if (!el) continue;
      const r = el.getBoundingClientRect(); if (!r.width) continue;
      rects.push({ r, w: el.classList.contains('cb-face') ? 1000 : el.classList.contains('cb-pname') ? 60 : 10 });
    }
    c.querySelectorAll(':scope > .trace-tab').forEach(t => rects.push({ r: t.getBoundingClientRect(), w: 10 }));
  }
  for (const el of stage.querySelectorAll('.cb-links .cb-stub, .cb-legend')) { const r = el.getBoundingClientRect(); if (r.width) rects.push({ r, w: 5 }); }
  // (where a person's line meets a card: a tab on it hid who does the work, the thesis board's 지도교수님 → 보여 드리기)
  for (const el of stage.querySelectorAll('.cb-links circle.cb-assign-end')) { const r = el.getBoundingClientRect(); if (r.width) rects.push({ r: { left: r.left - 6, right: r.right + 6, top: r.top - 6, bottom: r.bottom + 6 }, w: 40 }); }
  for (const r of taken) rects.push({ r, w: 10 });
  const s = stage.getBoundingClientRect(), m = 8 * k;
  const cost = (x, y) => {
    let c = x < s.left || y < s.top || x + w > s.right ? 1e6 : 0;
    for (const { r, w: weight } of rects) {
      const ox = Math.min(x + w + m, r.right) - Math.max(x - m, r.left), oy = Math.min(y + h + m, r.bottom) - Math.max(y - m, r.top);
      if (ox > 0 && oy > 0) c += weight * ox * oy;
    }
    return c;
  };
  let best = null;
  for (const [side, x, y] of places) { const c = cost(x, y); if (!best || c < best.c) best = { side, x, y, c }; if (!c) break; }
  tab.dataset.side = best.side;
  tab.style.left = `${Math.round((best.x - box.left) / k)}px`; tab.style.top = `${Math.round((best.y - box.top) / k)}px`;
}
