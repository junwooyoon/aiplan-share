// Layout v3: plan -> scene. Rules from the 2026-10-14 design workshop:
//  - nodes are people, events, tasks, deliverables and one goal; links are the flow of information
//  - the person making the plan (or the start event) sits top left: where information starts
//  - the goal sits right and low: where information ends
//  - x is a loose timeline: links run left to right and a later date is never left of an earlier one
//  - branches are separated by following paths (layered layout, long links get their own track)
//  - at a commit node the plan continues; a dashed line marks it and earlier parts stay in place
//  - under the diagram, a calendar lists the numbered events and tasks under each day
import { C, SIZE } from './theme.js?v=mx2h00am';
import { measure, wrap, lineHeight } from './text.js?v=mx2h00am';
import { formatDate, numberSteps, deriveCalendar, assignFaces, gatherNodes, finishedNodes } from './plan-model.js?v=mx2h00am';
import { layoutDocument } from './document-layout.js?v=mx2h00am';

const M = SIZE.margin;
const box = (x, y, w, h) => ({ x, y, w, h });
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const f1 = v => Math.round(v * 10) / 10;
const dayOf = n => (n.date ? Date.parse(n.date.start + 'T00:00:00Z') / 864e5 : null);

export function layoutPlan(plan, { positions = {}, chrome = true, today = plan.today, wrap: fitArea = null, highlight = null, screen = null } = {}) {
  if (plan.version === 4) return layoutDocument(plan, { positions, chrome, screen });
  // chrome=false: the title and the key schedule are drawn by the app as screen overlays, not in the diagram
  // today: the day marked "오늘" in the key schedule data
  // wrap: width/height of the visible area; the long row is cut into rows that fit it ("한눈에 보기")
  // screen: width/height of the visible area; every canvas takes the screen's proportions where it can
  // highlight: { nodes, links } new in a proposal awaiting confirmation; drawn as a soft area underneath
  const scene = { width: 900, height: 400, nodes: [], edges: [], bands: [], highlights: [], calendar: null, empty: !plan.nodes.length };
  scene.chrome = chrome;
  scene.title = chrome && plan.title ? { x: M, y: M + SIZE.title, text: plan.title } : null;
  const headerBottom = chrome ? M + SIZE.title + 30 : M + 24;
  if (scene.empty) { scene.height = headerBottom + 40; return scene; }
  // a short title above each canvas (the AI's canvases list, keyed by where the canvas starts)
  const canvasTitle = new Map((plan.canvases || []).map(c => [c.from, c.title]));

  // shared across bands: faces, reading-order numbers, gather points, finished parts
  const depth = flowDepth(plan);
  const numbers = numberSteps(plan, id => depth.get(id) ?? 0);
  const ctx = { positions, fitArea, faces: assignFaces(plan), numbers, gathers: gatherNodes(plan), finished: finishedNodes(plan), committed: new Set(plan.commits) };

  // A plan continued from a gather node is drawn as stacked canvases: the part up to that node (it is the
  // aim of that part, rightmost) and below it the new part starting from the same node (leftmost).
  // Every canvas has the same width, and each spreads its columns across it with no empty side: the widest
  // canvas sets the width, or, when the screen is given, a canvas as wide as the screen's proportions make it.
  const parts = splitBands(plan);
  const titled = parts.some(b => canvasTitle.get(b.from));
  const natural = parts.map(b => layoutBand(b.plan, { ...ctx, top: 0, startId: b.startId }));
  const aspect = screen && screen.w > 0 && screen.h > 0 ? screen.w / screen.h : 0;
  const width = Math.ceil(Math.max(1100, ...natural.map(r => r.right + M + 10), ...natural.map(r => (r.bottom + 2 * BAND_PAD) * aspect)));
  const gap = Math.max(BAND_GAP, Math.round(width * 0.03));
  let top = headerBottom + 10 + (titled ? CANVAS_TITLE : 0), wrappedRows = 0;
  parts.forEach((b, k) => {
    const r = layoutBand(b.plan, { ...ctx, top, startId: b.startId, width });
    for (const n of r.nodes) n.band = k;
    scene.nodes.push(...r.nodes); scene.edges.push(...r.edges);
    scene.bands.push({ index: k, top: top - BAND_PAD, bottom: r.bottom + BAND_PAD, right: r.right, from: b.from, title: canvasTitle.get(b.from) || '' });
    wrappedRows += r.rows;
    top = r.bottom + BAND_PAD * 2 + gap + (titled ? CANVAS_TITLE - 20 : 0);
  });
  scene.wrapped = wrappedRows > scene.bands.length;
  scene.rows = wrappedRows;
  const byId = new Map(scene.nodes.map(n => [n.id, n]));
  // a person is faint on a canvas where everything they lead into there is finished
  for (const n of scene.nodes) if (n.type === 'person') {
    const outs = scene.edges.filter(e => e.from === n.id).map(e => byId.get(e.to)).filter(Boolean);
    n.finished = outs.length > 0 && outs.every(m => m.finished);
  }
  for (const e of scene.edges) e.faded = byId.get(e.from).finished && byId.get(e.to).finished;

  // labels: one word on the line, slid along it to stay clear of nodes and other labels
  const nodeBoxes = scene.nodes.flatMap(n => [{ id: n.id, b: box(n.cx - n.hw, n.cy - n.hh, 2 * n.hw, 2 * n.hh) }, ...(n.below ? [{ id: n.id, b: box(n.cx - n.w / 2, n.cy + n.hh * 0.7, n.w, n.below + n.hh * 0.3) }] : [])]);
  const placed = [];
  for (const e of scene.edges) {
    if (!e.label) continue;
    const w = measure(e.label, SIZE.label, 600) + 10, h = 19;
    let best = null;
    for (const t of [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82]) {
      const p = e.at(t);
      for (const oy of [0, -13, 13]) {
        const b = box(p.x - w / 2, p.y + oy - h / 2, w, h);
        let s = Math.abs(t - 0.5) * 30 + Math.abs(oy);
        for (const nb of nodeBoxes) s += overlap(nb.b, b) * 4;
        for (const o of placed) s += overlap(o, b) * 8;
        if (!best || s < best.s) best = { s, b };
      }
    }
    e.labelBox = best.b; placed.push(best.b);
  }

  // new parts of a proposal: one soft area under the new nodes and the links between them
  if (highlight) {
    for (const n of scene.nodes) if (highlight.nodes.has(n.ref || n.id)) scene.highlights.push({ kind: 'node', n });
    for (const e of scene.edges) if (highlight.links.has(e.id)) scene.highlights.push({ kind: 'link', e });
  }

  // ---------- size and calendar ----------
  for (const b of scene.bands) b.width = width;
  const contentBottom = scene.bands.at(-1).bottom;
  const cal = deriveCalendar(plan, numbers, today);
  scene.calendarDays = cal ? cal.days : [];
  if (cal && chrome) scene.calendar = calendarBlock(cal, M, contentBottom + 30, width - 2 * M);
  scene.width = Math.ceil(width);
  scene.height = (scene.calendar ? scene.calendar.y + scene.calendar.h : contentBottom) + M + 10;
  scene.ranks = Math.max(...scene.nodes.map(n => n.rank)) + 1;
  return scene;
}

const BAND_PAD = 26, BAND_GAP = 80, CANVAS_TITLE = 50;

// Longest path from the sources: a flow order used to break ties when numbering steps of the same day.
function flowDepth(plan) {
  const d = new Map(plan.nodes.map(n => [n.id, 0]));
  for (let i = 0; i < plan.nodes.length; i++) {
    let changed = false;
    for (const l of plan.links) if (d.get(l.to) < d.get(l.from) + 1 && d.get(l.from) < plan.nodes.length) { d.set(l.to, d.get(l.from) + 1); changed = true; }
    if (!changed) break;
  }
  return d;
}

// Split a plan at its commit nodes. Each part becomes its own band; a link between parts is drawn inside the
// later part, with the earlier end shown again there (the commit node always starts the later part). When the
// later part has no "나", one is added before the user's first new task(s), since the user starts it.
export function splitBands(plan) {
  const ids = new Set(plan.nodes.map(n => n.id));
  const preds = new Map([...ids].map(id => [id, []]));
  for (const l of plan.links) preds.get(l.to)?.push(l.from);
  const ancestors = id => { const seen = new Set([id]); const st = [id]; while (st.length) { const x = st.pop(); for (const p of preds.get(x) || []) if (!seen.has(p)) { seen.add(p); st.push(p); } } return seen; };
  // split points must follow one another along the flow (each later one reached through the earlier one);
  // one that is off that line would leave a canvas empty, so it is left out
  const commits = [];
  for (const c of plan.commits.filter(c => ids.has(c)).map(c => ({ id: c, closure: ancestors(c) })).sort((a, b) => a.closure.size - b.closure.size)) {
    if (!commits.length || commits.at(-1).closure.has(c.id) === false && [...commits.at(-1).closure].every(id => c.closure.has(id))) commits.push(c);
  }
  if (!commits.length) return [{ plan: { ...plan, links: personFirstOnly(plan.nodes, plan.links) }, startId: null, from: 'start' }];
  // a node that leads into a split point belongs to the part ending there; one that leads into none (a side branch)
  // stays in the part where its inputs are, or after the latest split point it comes from
  const inClosure = id => commits.some(c => c.closure.has(id));
  const after = new Map(commits.map(c => [c.id, (() => { const out = new Map(); for (const l of plan.links) out.set(l.from, [...(out.get(l.from) || []), l.to]); const seen = new Set(), st = [c.id]; while (st.length) for (const x of out.get(st.pop()) || []) if (!seen.has(x)) { seen.add(x); st.push(x); } return seen; })()]));
  const segMemo = new Map();
  const seg = (id, stack = new Set()) => {
    if (segMemo.has(id)) return segMemo.get(id);
    let k;
    if (inClosure(id) || stack.has(id)) k = commits.filter(c => !c.closure.has(id)).length;
    else {
      stack.add(id);
      const fromCommit = commits.reduce((m, c, i) => (after.get(c.id).has(id) ? i + 1 : m), 0);
      const fromInputs = Math.max(0, ...(preds.get(id) || []).filter(p => ids.has(p)).map(p => seg(p, stack)));
      k = (preds.get(id) || []).length ? Math.max(fromCommit, fromInputs) : commits.length;
      stack.delete(id);
    }
    segMemo.set(id, k);
    return k;
  };
  const byId = new Map(plan.nodes.map(n => [n.id, n]));
  const bands = commits.concat([null]).map(() => ({ nodes: [], links: [], copies: new Map(), startId: null }));
  for (const n of plan.nodes) bands[seg(n.id)].nodes.push(n);
  const copyIn = (k, id, extra = {}) => {
    const b = bands[k];
    if (!b.copies.has(id)) { const c = { ...byId.get(id), id: `${id}~${k}`, ref: id, copy: true, ...extra }; b.copies.set(id, c); b.nodes.push(c); }
    return b.copies.get(id).id;
  };
  commits.forEach((c, i) => { bands[i + 1].startId = copyIn(i + 1, c.id); });
  for (const l of plan.links) {
    const a = seg(l.from), b = seg(l.to), k = Math.max(a, b);
    bands[k].links.push({ ...l, from: a === k ? l.from : copyIn(k, l.from), to: b === k ? l.to : copyIn(k, l.to) });
  }
  // only a "나" who takes part in the plan (has links) is drawn again on a later canvas
  const self = plan.nodes.find(n => n.type === 'person' && n.kind === 'self' && plan.links.some(l => l.from === n.id || l.to === n.id));
  bands.forEach((B, k) => {
    if (!k || !self || B.nodes.some(n => n.type === 'person' && n.kind === 'self')) return;
    const first = B.nodes.filter(n => n.type === 'task' && B.links.some(l => l.to === n.id) && B.links.filter(l => l.to === n.id).every(l => l.from === B.startId));
    if (!first.length) return;
    const me = copyIn(k, self.id, { added: true });
    for (const t of first) B.links.push({ id: `__me~${k}~${t.id}`, from: me, to: t.id, label: '', suggest: null, added: true });
  });
  return bands.map((b, k) => ({ plan: { ...plan, nodes: b.nodes, links: personFirstOnly(b.nodes, b.links), commits: [] }, startId: b.startId, from: k ? commits[k - 1].id : 'start' }));
}

// On one canvas a person is drawn into the first step of each stream they take part in, not again into every
// later step of the same stream: a link person -> B is left out when the same person also leads into a step A from
// which B is reached on this canvas, and everyone on A is also on B (the same team carries on). When the team
// changes (a shared step, then a step a few of them do), the arrows into B stay, so who did B remains visible.
// (The plan keeps every link; only the drawing leaves the repeats out.)
export function personFirstOnly(nodes, links) {
  const type = new Map(nodes.map(n => [n.id, n.type]));
  const out = new Map();
  for (const l of links) if (type.get(l.from) !== 'person' && type.get(l.to) !== 'person') out.set(l.from, [...(out.get(l.from) || []), l.to]);
  const reach = new Map();
  const below = id => {
    if (reach.has(id)) return reach.get(id);
    const seen = new Set(), st = [...(out.get(id) || [])];
    while (st.length) { const x = st.pop(); if (seen.has(x)) continue; seen.add(x); st.push(...(out.get(x) || [])); }
    reach.set(id, seen); return seen;
  };
  const team = new Map();
  for (const l of links) if (type.get(l.from) === 'person') team.set(l.to, new Set([...(team.get(l.to) || []), l.from]));
  const sameTeam = (a, b) => [...(team.get(a) || [])].every(p => team.get(b)?.has(p));
  return links.filter(l => {
    if (type.get(l.from) !== 'person') return true;
    return !links.some(o => o !== l && o.from === l.from && o.to !== l.to && type.get(o.to) !== 'person' && below(o.to).has(l.to) && sameTeam(o.to, l.to));
  });
}

// One band: the layered layout of one part of the plan, placed from y = top.
function layoutBand(plan, ctx) {
  const { positions = {}, fitArea = null, top } = ctx;
  const scene = { edges: [], commitLines: [] };
  // ---------- graph ----------
  const ref = n => n.ref || n.id;
  const nodes = new Map(plan.nodes.map(n => [n.id, { ...n, face: ctx.faces.get(ref(n)) }]));
  const ids = [...nodes.keys()];
  const links = plan.links.filter(l => nodes.has(l.from) && nodes.has(l.to));
  const start = (ctx.startId && nodes.get(ctx.startId)) || [...nodes.values()].find(n => n.type === 'person' && n.kind === 'self') || [...nodes.values()].find(n => !links.some(l => l.to === n.id)) || nodes.get(ids[0]);
  const goal = [...nodes.values()].find(n => n.type === 'goal') || null;

  // break cycles: depth first from the start, then by date; a link into a node on the stack goes backwards
  const order0 = [start.id, ...ids.filter(id => id !== start.id).sort((a, b) => (dayOf(nodes.get(a)) ?? 1e9) - (dayOf(nodes.get(b)) ?? 1e9))];
  const outL = new Map(ids.map(id => [id, links.filter(l => l.from === id)]));
  const state = new Map(), back = new Set();
  const dfs = id => { state.set(id, 1); for (const l of outL.get(id)) { const s = state.get(l.to); if (s === 1) back.add(l.id); else if (!s) dfs(l.to); } state.set(id, 2); };
  for (const id of order0) if (!state.get(id)) dfs(id);
  const fwd = links.filter(l => !back.has(l.id));
  const preds = new Map(ids.map(id => [id, []])), succs = new Map(ids.map(id => [id, []]));
  for (const l of fwd) { preds.get(l.to).push(l.from); succs.get(l.from).push(l.to); }

  // commit segments: a node belongs to an earlier segment when it leads into that commit node
  const ancestors = id => { const seen = new Set([id]); const st = [id]; while (st.length) { const x = st.pop(); for (const p of preds.get(x)) if (!seen.has(p)) { seen.add(p); st.push(p); } } return seen; };
  const commits = plan.commits.filter(c => nodes.has(c)).map(c => ({ id: c, closure: ancestors(c) })).sort((a, b) => a.closure.size - b.closure.size);
  const seg = new Map(ids.map(id => [id, commits.filter(c => !c.closure.has(id)).length]));

  // ---------- ranks (x order) ----------
  const desc = new Map(ids.map(id => { const seen = new Set(); const st = [id]; while (st.length) { const x = st.pop(); for (const c of succs.get(x)) if (!seen.has(c)) { seen.add(c); st.push(c); } } return [id, seen]; }));
  const rank = new Map(ids.map(id => [id, 0]));
  const dated = ids.filter(id => nodes.get(id).date && nodes.get(id).type !== 'person').sort((a, b) => dayOf(nodes.get(a)) - dayOf(nodes.get(b)));
  let dateConflict = false;
  for (let iter = 0; iter < 80; iter++) {
    let changed = false;
    // the date rule must never fight the links; if ranks keep growing, drop it (constraint cycle)
    if (Math.max(...rank.values()) > ids.length + 2) { dateConflict = true; rank.forEach((_, k) => rank.set(k, 0)); }
    const bump = (id, r) => { if (r > rank.get(id)) { rank.set(id, r); changed = true; } };
    for (let k = 0; k < ids.length; k++) for (const l of fwd) bump(l.to, rank.get(l.from) + 1);
    commits.forEach((c, ci) => { const cr = rank.get(c.id); for (const id of ids) if (seg.get(id) > ci) bump(id, cr + 1); });
    // loose timeline: a node never sits left of a node dated on an earlier day, unless the links say
    // otherwise (a link into an earlier-dated node wins; the plan has a date problem there)
    for (const id of dated) {
      const d = dayOf(nodes.get(id));
      for (const m of dated) if (dayOf(nodes.get(m)) < d && !desc.get(id).has(m) && seg.get(m) <= seg.get(id) && !dateConflict) bump(id, rank.get(m));
    }
    // sources other than the start sit just before what they feed
    for (const id of ids) if (id !== start.id && !preds.get(id).length && succs.get(id).length) bump(id, Math.min(...succs.get(id).map(s => rank.get(s))) - 1);
    if (goal) bump(goal.id, Math.max(0, ...ids.filter(id => id !== goal.id).map(id => rank.get(id))) + 1);
    if (!changed) break;
  }

  // ---------- measure node blocks (professor style) ----------
  // tasks: rounded cards on the flow (red date, number and name, small memo inside)
  // events and deliverables: pastel circles with an icon and the name inside, memo underneath
  // people: circles with a cartoon face and a name box underneath; goal: the "완료!" circle
  for (const n of nodes.values()) {
    n.rank = rank.get(n.id); n.seg = seg.get(n.id); n.num = ctx.numbers.get(ref(n)) || null;
    n.dateText = n.type === 'deliverable' || n.type === 'person' ? '' : formatDate(n.date);
    // finished: green date and number, the rest of the node faint
    n.finished = ctx.finished.has(ref(n));
    if (n.type === 'task') {
      n.shape = 'rect';
      const w = SIZE.cardW, inner = w - 24;
      n.nameLines = wrap(n.name, SIZE.name, 800, inner - 30).slice(0, 2);
      n.memoLines = (n.memo || []).flatMap(m => wrap(m, SIZE.memo, 500, inner)).slice(0, 3);
      n.hw = w / 2;
      n.hh = (12 + (n.dateText ? lineHeight(SIZE.date) : 0) + n.nameLines.length * lineHeight(SIZE.name) + (n.memoLines.length ? 4 + n.memoLines.length * lineHeight(SIZE.memo) : 0) + 12) / 2;
      n.w = w; n.shapeH = 2 * n.hh; n.below = 0;
    } else {
      n.shape = 'circle';
      n.r = n.type === 'person' ? SIZE.rPerson : n.type === 'goal' ? SIZE.rGoal : SIZE.rItem;
      n.hw = n.hh = n.r;
      n.memoLines = (n.memo || []).flatMap(m => wrap(m, SIZE.memo, 500, SIZE.labelW - 10)).slice(0, 3);
      const memoH = n.memoLines.length ? 6 + n.memoLines.length * lineHeight(SIZE.memo) : 0;
      if (n.type === 'person') {
        n.nameLines = wrap(n.name, SIZE.name, 800, SIZE.labelW).slice(0, 2);
        n.roleText = n.role ? `(${n.role})` : '';
        n.labelW = Math.max(...n.nameLines.map(t => measure(t, SIZE.name, 800)), n.roleText ? measure(n.roleText, 14, 500) : 0) + 26;
        n.labelH = 10 + n.nameLines.length * lineHeight(SIZE.name) + (n.roleText ? lineHeight(14) : 0);
        n.below = n.labelH - n.r * 0.3 + memoH;
      } else if (n.type === 'goal') {
        n.inner = [{ t: '완료!', size: 26, weight: 900, color: C.red }, ...wrap(n.name, 15, 800, n.r * 1.5).slice(0, 2).map(t => ({ t, size: 15, weight: 800, color: C.ink })), ...(n.dateText ? [{ t: n.dateText, size: 14.5, weight: 700, color: C.date }] : [])];
        n.below = memoH;
      } else {
        n.nameLines = wrap(n.name, 15.5, 800, n.r * 1.5).slice(0, 3);
        n.below = (n.type === 'event' && n.dateText ? 8 + lineHeight(SIZE.date) : 0) + memoH;
      }
      n.w = Math.max(2 * n.r, n.labelW || 0, n.memoLines.length ? SIZE.labelW : 0, n.dateText && n.type === 'event' ? measure(n.dateText, SIZE.date, 700) + 10 : 0);
      n.shapeH = 2 * n.r;
    }
    n.blockH = n.shapeH + n.below;
  }

  // ---------- layers with path tracks ----------
  const maxRank = Math.max(...ids.map(id => rank.get(id)));
  const layers = Array.from({ length: maxRank + 1 }, () => []);
  const V = new Map(); // layout vertices: real nodes and dummies on long links
  for (const n of nodes.values()) { V.set(n.id, { id: n.id, real: n, rank: n.rank, h: n.blockH, top: n.shapeH / 2, up: [], down: [] }); layers[n.rank].push(n.id); }
  const chains = new Map();
  let dn = 0;
  for (const l of fwd) {
    const a = rank.get(l.from), b = rank.get(l.to);
    let prev = l.from;
    const chain = [];
    for (let r = a + 1; r < b; r++) {
      const id = `__d${dn++}`;
      V.set(id, { id, real: null, rank: r, h: 16, top: 8, up: [], down: [] });
      layers[r].push(id); chain.push(id);
      V.get(prev).down.push(id); V.get(id).up.push(prev);
      prev = id;
    }
    V.get(prev).down.push(l.to); V.get(l.to).up.push(prev);
    chains.set(l.id, chain);
  }

  // initial order: depth first from the start following link order, then barycentre sweeps
  const visit = new Map(); let vi = 0;
  const walk = id => { if (visit.has(id)) return; visit.set(id, vi++); for (const d of V.get(id).down) walk(d); };
  walk(start.id);
  for (const id of V.keys()) walk(id);
  for (const L of layers) L.sort((a, b) => visit.get(a) - visit.get(b));
  const pos = new Map();
  layers.forEach(L => L.forEach((id, i) => pos.set(id, i)));
  for (let it = 0; it < 12; it++) {
    const down = it % 2 === 0;
    const rs = down ? layers.map((_, r) => r).slice(1) : layers.map((_, r) => r).reverse().slice(1);
    for (const r of rs) {
      const L = layers[r];
      const bc = new Map(L.map(id => { const nb = down ? V.get(id).up : V.get(id).down; return [id, nb.length ? nb.reduce((s, x) => s + pos.get(x), 0) / nb.length : pos.get(id)]; }));
      L.sort((a, b) => (a === start.id ? -1 : b === start.id ? 1 : bc.get(a) - bc.get(b)));
      L.forEach((id, i) => pos.set(id, i));
    }
  }

  // ---------- y: pack each layer, pull towards neighbours ----------
  const gap = SIZE.rowGap;
  const cy = new Map();
  for (const L of layers) { let y = 0; for (const id of L) { const v = V.get(id); cy.set(id, y + v.top); y += v.h + gap; } }
  const pack = (L, desired) => {
    let prevBottom = -Infinity;
    const placed = L.map(id => { const v = V.get(id); let c = desired.get(id); if (c - v.top < prevBottom + gap) c = prevBottom + gap + v.top; prevBottom = c - v.top + v.h; return c; });
    const push = L.reduce((s, id, i) => s + (placed[i] - desired.get(id)), 0) / L.length;
    let pb = -Infinity;
    L.forEach((id, i) => { const v = V.get(id); let c = placed[i] - push; if (c - v.top < pb + gap) c = pb + gap + v.top; cy.set(id, c); pb = c - v.top + v.h; });
  };
  const median = a => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  for (let it = 0; it < 10; it++) {
    const down = it % 2 === 0;
    const rs = down ? layers.map((_, r) => r) : layers.map((_, r) => r).reverse();
    for (const r of rs) {
      const L = layers[r];
      const want = new Map(L.map(id => { const nb = down ? V.get(id).up : V.get(id).down; return [id, nb.length ? median(nb.map(x => cy.get(x))) : cy.get(id)]; }));
      pack(L, want);
    }
  }
  // start level with its highest follower (top left); goal level with its lowest feeder (right, low)
  {
    const first = V.get(start.id).down.map(x => cy.get(x));
    const want = new Map(layers[start.rank].map(id => [id, cy.get(id)]));
    if (first.length) want.set(start.id, Math.min(...first));
    pack(layers[start.rank], want);
    if (goal) { const ups = V.get(goal.id).up.map(x => cy.get(x)); if (ups.length) { const w2 = new Map(layers[goal.rank].map(id => [id, cy.get(id)])); w2.set(goal.id, Math.max(...ups)); pack(layers[goal.rank], w2); } }
  }
  let minTop = Infinity;
  for (const [id, v] of V) minTop = Math.min(minTop, cy.get(id) - v.top);
  const dy = top - minTop;
  for (const id of V.keys()) cy.set(id, cy.get(id) + dy);

  // ---------- x: ranks left to right, extra space at commit lines ----------
  const rankW = layers.map(L => Math.max(18, ...L.map(id => (V.get(id).real ? V.get(id).real.w : 0))));
  const rankSeg = layers.map(L => Math.max(0, ...L.filter(id => V.get(id).real).map(id => V.get(id).real.seg)));
  const xs = [];
  let x = M + 10;
  for (let r = 0; r < layers.length; r++) {
    if (r > 0 && rankSeg[r] > rankSeg[r - 1]) { scene.commitLines.push({ x: x - SIZE.colGap / 2 + SIZE.commitGap / 2, segment: rankSeg[r], rank: r }); x += SIZE.commitGap; }
    xs[r] = x + rankW[r] / 2;
    x += rankW[r] + SIZE.colGap;
  }
  // fill the canvas: spread the columns so the last one ends at the right edge (gaps only grow)
  if (ctx.width && !fitArea && layers.length > 1) {
    const extra = ctx.width - M - 10 - (xs[layers.length - 1] + rankW[layers.length - 1] / 2);
    if (extra > 0) for (let r = 0; r < layers.length; r++) xs[r] += extra * r / (layers.length - 1);
  }
  for (const [id, v] of V) { v.x = xs[v.rank]; v.y = cy.get(id); }
  // "한눈에 보기": cut the long row between ranks into rows that fit the visible area
  const rows = fitArea ? wrapRows() : null;
  for (const n of nodes.values()) { const v = V.get(n.id); n.cx = v.x; n.cy = v.y; n.autoX = v.x; n.autoY = v.y; }
  // positions the user dragged win over the automatic layout (kept per plan, outside the plan data)
  for (const n of nodes.values()) { const p = positions[n.id]; if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) { n.cx = Math.max(M + n.hw, p.x); n.cy = Math.max(top - 30 + n.hh, p.y); n.moved = true; } }
  for (const n of nodes.values()) { n.gather = ctx.gathers.has(ref(n)); n.committed = ctx.committed.has(ref(n)); }

  // ---------- links: one gentle arc each, bent only as far as needed to clear other nodes ----------
  const boundary = (n, toward, pad) => {
    const dx = toward.x - n.cx, dy = toward.y - n.cy, L = Math.hypot(dx, dy) || 1;
    if (n.shape === 'circle') return { x: n.cx + dx / L * (n.r + pad), y: n.cy + dy / L * (n.r + pad) };
    const t = Math.min((n.hw + pad) / Math.abs(dx || 1e-9), (n.hh + pad) / Math.abs(dy || 1e-9));
    return { x: n.cx + dx * t, y: n.cy + dy * t };
  };
  const obstacles = [...nodes.values()];
  const hits = (pts, ends) => {
    let h = 0;
    for (const p of pts) for (const n of obstacles) {
      if (ends.includes(n.id)) continue;
      if (n.shape === 'circle' ? Math.hypot(p.x - n.cx, p.y - n.cy) < n.r + 10 : Math.abs(p.x - n.cx) < n.hw + 10 && Math.abs(p.y - n.cy) < n.hh + 10) h++;
      // the number badge at the top left of the shape
      if (n.num) { const bx = n.shape === 'circle' ? n.cx - n.r * 0.82 : n.cx - n.hw + 4, by = n.shape === 'circle' ? n.cy - n.r * 0.82 : n.cy - n.hh + 4; if (Math.hypot(p.x - bx, p.y - by) < 28) h++; }
      // the name box and memo under a node
      if (n.below && Math.abs(p.x - n.cx) < n.w / 2 && p.y > n.cy + n.hh * 0.7 && p.y < n.cy + n.hh + n.below) h++;
    }
    return h;
  };
  const quad = (p, c, q, t) => ({ x: (1 - t) ** 2 * p.x + 2 * (1 - t) * t * c.x + t * t * q.x, y: (1 - t) ** 2 * p.y + 2 * (1 - t) * t * c.y + t * t * q.y });
  // Ports: a forward link leaves from the middle of the right side of its source and enters the middle of
  // the left side of its target, so every node has one exit and one entrance (2026-10-19 user request: the
  // spread exits looked tangled). Backward links leave and enter over the top.
  const isBackL = l => back.has(l.id) || nodes.get(l.to).rank <= nodes.get(l.from).rank;
  const port = new Map(); // link id -> { out: {x,y,dx,dy}, in: {x,y,dx,dy} }
  const sidePoint = (n, side, k, m, pad) => {
    const t = m === 1 ? 0 : (k + 0.5) / m - 0.5;           // -0.5 .. 0.5, top to bottom
    if (n.shape === 'circle') {
      const spread = Math.min(Math.PI * 0.62, m * 0.36);    // radians across the side
      const th = t * spread;
      return { x: n.cx + side * (n.r + pad) * Math.cos(th), y: n.cy + (n.r + pad) * Math.sin(th), dx: side * Math.cos(th), dy: Math.sin(th) };
    }
    const span = Math.min(2 * n.hh - 18, m * 22);
    return { x: n.cx + side * (n.hw + pad), y: n.cy + t * span, dx: side, dy: 0 };
  };
  for (const n of nodes.values()) {
    const outs = links.filter(l => l.from === n.id && !isBackL(l)).sort((a, b) => nodes.get(a.to).cy - nodes.get(b.to).cy || nodes.get(a.to).cx - nodes.get(b.to).cx);
    const ins = links.filter(l => l.to === n.id && !isBackL(l)).sort((a, b) => nodes.get(a.from).cy - nodes.get(b.from).cy || nodes.get(b.from).cx - nodes.get(a.from).cx);
    // every outgoing arrow leaves from one point too (middle of the right side), so a node has one exit
    outs.forEach(l => { const e = port.get(l.id) || {}; e.out = sidePoint(n, 1, 0, 1, 5); port.set(l.id, e); });
    // every incoming arrow enters at the same point (middle of the left side), so a node has one entrance
    ins.forEach(l => { const e = port.get(l.id) || {}; e.in = sidePoint(n, -1, 0, 1, 9); port.set(l.id, e); });
  }
  const cubicAt = (p, c1, c2, q, t) => { const u = 1 - t; return { x: u ** 3 * p.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t ** 3 * q.x, y: u ** 3 * p.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t ** 3 * q.y }; };
  // Arrows that cross each other read as a tangle. Short arrows are placed first; each later arrow picks the
  // gentle bend that crosses the fewest nodes and the fewest arrows already placed (crossings right next to a
  // shared end, where arrows meet anyway, do not count).
  const drawn = [];
  const segX = (a, b, c, d) => {
    const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
    if (!den) return null;
    const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den, u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den;
    return t > 0 && t < 1 && u > 0 && u < 1 ? { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) } : null;
  };
  const crossings = line => {
    let n = 0;
    const lx0 = Math.min(...line.map(p => p.x)), lx1 = Math.max(...line.map(p => p.x)), ly0 = Math.min(...line.map(p => p.y)), ly1 = Math.max(...line.map(p => p.y));
    for (const o of drawn) {
      if (o.x1 < lx0 || o.x0 > lx1 || o.y1 < ly0 || o.y0 > ly1) continue;
      for (let i = 0; i < line.length - 1; i++) for (let j = 0; j < o.pts.length - 1; j++) {
        const x = segX(line[i], line[i + 1], o.pts[j], o.pts[j + 1]);
        if (x && ![line[0], line.at(-1), o.pts[0], o.pts.at(-1)].some(p => Math.hypot(p.x - x.x, p.y - x.y) < 40)) n++;
      }
    }
    return n;
  };
  const remember = pts => drawn.push({ pts, x0: Math.min(...pts.map(p => p.x)), x1: Math.max(...pts.map(p => p.x)), y0: Math.min(...pts.map(p => p.y)), y1: Math.max(...pts.map(p => p.y)) });
  const span = l => Math.abs(nodes.get(l.to).cx - nodes.get(l.from).cx);
  for (const l of [...links].sort((a, b) => span(a) - span(b))) {
    const A = nodes.get(l.from), B = nodes.get(l.to);
    if (rows && !isBackL(l) && rows.rowOf[A.rank] < rows.rowOf[B.rank]) { scene.edges.push(wrapEdge(l, A, B)); continue; }
    if (isBackL(l)) {
      // backward: from the top of the source, over, into the top of the target
      const p = { x: A.cx, y: A.cy - A.hh - 5 }, q = { x: B.cx, y: B.cy - B.hh - 9 };
      const lift = Math.max(60, Math.abs(p.x - q.x) * 0.25);
      const c = { x: (p.x + q.x) / 2, y: Math.min(p.y, q.y) - lift };
      scene.edges.push(quadEdge(l, A, B, p, c, q, true));
      continue;
    }
    const { out: po, in: pi } = port.get(l.id);
    const p = { x: po.x, y: po.y }, q = { x: pi.x, y: pi.y };
    const dx = Math.max(40, q.x - p.x);
    // always one smooth curve (never a detour along a long track): try gentle lifts first and keep the
    // one that crosses the fewest nodes; a small crossing is better than a loop around the board
    let best = null;
    for (const lift of [0, -0.08, 0.08, -0.16, 0.16, -0.25, 0.25]) {
      const k = dx * 0.42, off = lift * Math.min(dx, 600);
      const c1 = { x: p.x + po.dx * k, y: p.y + po.dy * k + off }, c2 = { x: q.x - Math.abs(pi.dx) * k, y: q.y - pi.dy * k + off };
      const pts = []; for (let i = 1; i < 30; i++) pts.push(cubicAt(p, c1, c2, q, i / 30));
      const score = hits(pts, [A.id, B.id]) * 10 + crossings([p, ...pts, q]) * 8 + Math.abs(lift) * 40;
      if (!best || score < best.score) best = { score, c1, c2, pts };
    }
    // a link that skips columns may also pass through the gap the layered layout kept for it in each
    // column it crosses; that is used only when it crosses clearly less than the single curve
    const track = (chains.get(l.id) || []).map(id => V.get(id)).filter(v => v && v.x > p.x + 20 && v.x < q.x - 20);
    if (track.length && best.score > 0) {
      const e = smoothEdge(l, A, B, [p, ...track.map(v => ({ x: v.x, y: v.y })), q]);
      const turns = e.pts.slice(2).filter((pt, i) => Math.sign(pt.y - e.pts[i + 1].y) * Math.sign(e.pts[i + 1].y - e.pts[i].y) < 0).length;
      const score = hits(e.pts, [A.id, B.id]) * 10 + crossings([p, ...e.pts, q]) * 8 + 16 + turns * 12;
      if (score < best.score) { remember([p, ...e.pts, q]); scene.edges.push(e); continue; }
    }
    remember([p, ...best.pts, q]);
    scene.edges.push(cubicEdge(l, A, B, p, best.c1, best.c2, q));
  }


  let right = 0, bottom = 0;
  for (const n of nodes.values()) { right = Math.max(right, n.cx + n.w / 2); bottom = Math.max(bottom, n.cy - n.shapeH / 2 + n.blockH); }
  for (const e of scene.edges) for (const p of e.pts) { bottom = Math.max(bottom, p.y); if (rows) right = Math.max(right, p.x + 16); }
  return { nodes: [...nodes.values()], edges: scene.edges, right, bottom, rows: rows ? rows.list.length : 1 };

  // Cut ranks into rows. For 1..6 rows, cut near equal widths (fewer links across a cut is better) and
  // keep the count that lets the drawing appear largest in the visible area. Each row then starts at
  // the left again under the one before; links across a cut get their own lane in the gap between rows.
  function wrapRows() {
    const L = layers.length;
    if (L < 3) return null;
    const left = r => xs[r] - rankW[r] / 2, right = r => xs[r] + rankW[r] / 2;
    const ext = layers.map(Ly => {
      let t = Infinity, b = -Infinity;
      for (const id of Ly) { const v = V.get(id), y0 = v.y - v.top - (v.real ? 22 : 0); t = Math.min(t, y0); b = Math.max(b, v.y - v.top + v.h); }
      return { t, b };
    });
    const commitAt = new Map(scene.commitLines.map(c => [c.rank, c]));
    const across = c => fwd.filter(l => rank.get(l.from) < c && rank.get(l.to) >= c).length;
    const S = 14, total = right(L - 1) - left(0);
    const build = cuts => {
      const bounds = [0, ...cuts, L];
      const list = [];
      for (let i = 0; i < bounds.length - 1; i++) {
        const a = bounds[i], b = bounds[i + 1];
        let t = Infinity, bt = -Infinity;
        for (let r = a; r < b; r++) { t = Math.min(t, ext[r].t); bt = Math.max(bt, ext[r].b); }
        list.push({ a, b, t, bt, w: right(b - 1) - left(a) + (commitAt.has(a) && a > 0 ? SIZE.commitGap : 0), n: i ? across(a) : 0 });
      }
      const maxN = Math.max(0, ...list.map(r => r.n));
      const W = Math.max(...list.map(r => r.w)) + (list.length > 1 ? 2 * (34 + maxN * S) : 0);
      const H = list.reduce((s, r, i) => s + (r.bt - r.t) + (i ? 64 + r.n * S : 0), 0);
      return { list, W, H, maxN };
    };
    let best = null;
    for (let k = 1; k <= Math.min(6, L); k++) {
      const cuts = [];
      for (let m = 1; m < k; m++) {
        const ideal = left(0) + (m * total) / k;
        let bc = null;
        for (let c = (cuts.at(-1) ?? 0) + 1; c <= L - (k - m); c++) {
          const sc = Math.abs(left(c) - SIZE.colGap / 2 - ideal) + across(c) * 40;
          if (!bc || sc < bc.sc) bc = { c, sc };
        }
        if (bc) cuts.push(bc.c);
      }
      if (cuts.length !== k - 1) continue;
      const cand = build(cuts);
      cand.score = Math.min(fitArea.w / cand.W, fitArea.h / cand.H);
      if (!best || cand.score > best.score * 1.04) best = cand;
    }
    if (!best || best.list.length < 2) return null;
    const { list, maxN } = best;
    const X0 = M + 10 + 34 + maxN * S;
    const rowOf = [];
    let y = top;
    list.forEach((row, i) => {
      if (i) y += 64 + row.n * S;
      row.dx = X0 - left(row.a) + (commitAt.has(row.a) ? SIZE.commitGap : 0);
      row.dy = y - row.t; row.y = y; row.h = row.bt - row.t;
      for (let r = row.a; r < row.b; r++) rowOf[r] = i;
      y += row.h;
    });
    for (const v of V.values()) { const row = list[rowOf[v.rank]]; v.x += row.dx; v.y += row.dy; }
    for (const c of scene.commitLines) {
      const row = list[rowOf[c.rank]];
      c.x = Math.max(X0 - 20, c.x + row.dx); c.y0 = row.y - 34; c.y1 = row.y + row.h + 10;
    }
    list.forEach((row, i) => { row.right = Math.max(...Array.from({ length: row.b - row.a }, (_, k) => right(row.a + k) + row.dx)); row.left = X0; row.index = i; });
    // lanes in the gap above each row: the link leaving highest takes the outer lane on the right and
    // the lowest lane in the gap, then the inner lane on the left, so links across one cut never cross
    const crossing = new Map(); // row index -> links entering it from above
    for (const l of fwd) {
      const i = rowOf[rank.get(l.from)], j = rowOf[rank.get(l.to)];
      if (i < j) { if (!crossing.has(j)) crossing.set(j, []); crossing.get(j).push(l); }
    }
    const lane = new Map();
    for (const [j, ls] of crossing) {
      const exitY = l => { const ch = chains.get(l.id).filter(d => rowOf[V.get(d).rank] === rowOf[rank.get(l.from)]); return ch.length ? V.get(ch.at(-1)).y : V.get(l.from).y; };
      const entryY = l => { const ch = chains.get(l.id).filter(d => rowOf[V.get(d).rank] === j); return ch.length ? V.get(ch[0]).y : V.get(l.to).y; };
      ls.sort((a, b) => exitY(a) - exitY(b) || entryY(a) - entryY(b));
      ls.forEach((l, k) => lane.set(l.id, { k, n: ls.length }));
    }
    return { list, rowOf, lane, X0, S };
  }
  // A link across a cut: through its reserved track to the right end of its row, down past the row in
  // its lane, back left in the gap, down beside the next row and through its track into the target.
  function wrapEdge(l, A, B) {
    const { list, rowOf, lane: lanes, X0, S } = rows;
    const i = rowOf[A.rank], j = rowOf[B.rank];
    const { k, n } = lanes.get(l.id);
    const ch = chains.get(l.id).map(id => V.get(id));
    const pr = port.get(l.id) || {};
    const p = pr.out ? { x: pr.out.x, y: pr.out.y } : { x: A.cx + A.hw + 5, y: A.cy };
    const q = pr.in ? { x: pr.in.x, y: pr.in.y } : { x: B.cx - B.hw - 9, y: B.cy };
    const before = ch.filter(v => rowOf[v.rank] === i), after = ch.filter(v => rowOf[v.rank] === j);
    const exitY = before.length ? before.at(-1).y : p.y, entryY = after.length ? after[0].y : q.y;
    let xr = -Infinity; for (let r = i; r < j; r++) xr = Math.max(xr, list[r].right);
    xr += 34 + (n - 1 - k) * S;
    const yg = list[j].y - 64 - n * S + 30 + (n - 1 - k) * S;
    const xl = X0 - 24 - k * S;
    const way = [p, ...before.map(v => ({ x: v.x, y: v.y })), { x: xr, y: exitY }, { x: xr, y: yg }, { x: xl, y: yg }, { x: xl, y: entryY }, ...after.map(v => ({ x: v.x, y: v.y })), q];
    return roundedEdge(l, A, B, way.filter((w, idx) => idx === 0 || Math.hypot(w.x - way[idx - 1].x, w.y - way[idx - 1].y) > 0.5));
  }
  // straight runs with rounded corners; the last run is trimmed for the arrowhead
  function roundedEdge(l, A, B, way) {
    const R = 30, dense = [way[0]];
    let d = `M${f1(way[0].x)},${f1(way[0].y)}`;
    let cur = way[0];
    for (let i = 1; i < way.length - 1; i++) {
      const a = way[i - 1], b = way[i], c = way[i + 1];
      const l1 = Math.hypot(b.x - a.x, b.y - a.y), l2 = Math.hypot(c.x - b.x, c.y - b.y);
      const r = Math.min(R, l1 / 2, l2 / 2);
      const s = { x: b.x + (a.x - b.x) / l1 * r, y: b.y + (a.y - b.y) / l1 * r }, e = { x: b.x + (c.x - b.x) / l2 * r, y: b.y + (c.y - b.y) / l2 * r };
      d += ` L${f1(s.x)},${f1(s.y)} Q${f1(b.x)},${f1(b.y)} ${f1(e.x)},${f1(e.y)}`;
      dense.push(s); for (let t = 1; t <= 6; t++) dense.push(quad(s, b, e, t / 6));
      cur = e;
    }
    const q = way.at(-1);
    const ang = 0, t2 = base(q);
    d += ` L${f1(t2.x)},${f1(t2.y)}`;
    dense.push(q);
    const cum = [0]; for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y));
    const at = t => {
      const target = t * cum.at(-1);
      let i = 1; while (i < cum.length - 1 && cum[i] < target) i++;
      const u = (target - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
      return { x: dense[i - 1].x + (dense[i].x - dense[i - 1].x) * u, y: dense[i - 1].y + (dense[i].y - dense[i - 1].y) * u };
    };
    const pts = []; for (let i = 1; i < 60; i++) pts.push(at(i / 60));
    return { id: l.id, from: l.from, to: l.to, label: l.label, suggest: l.suggest, blue: isBlue(l, A, B), back: false, wrapped: true, d, pts, at, end: q, angle: ang };
  }
  function quadEdge(l, A, B, p, c, q, isBack) {
    const at = t => quad(p, c, q, t);
    const pts = []; for (let i = 1; i < 40; i++) pts.push(at(i / 40));
    const ang = Math.atan2(q.y - c.y, q.x - c.x), t2 = trim(q, ang), cs = { x: c.x + t2.x - q.x, y: c.y + t2.y - q.y };
    return { id: l.id, from: l.from, to: l.to, label: l.label, suggest: l.suggest, blue: isBlue(l, A, B), back: isBack,
      d: `M${f1(p.x)},${f1(p.y)} Q${f1(cs.x)},${f1(cs.y)} ${f1(t2.x)},${f1(t2.y)}`, pts, at, end: q, angle: ang };
  }
  function cubicEdge(l, A, B, p, c1, c2, q) {
    const at = t => cubicAt(p, c1, c2, q, t);
    const pts = []; for (let i = 1; i < 40; i++) pts.push(at(i / 40));
    const t2 = base(q);
    return { id: l.id, from: l.from, to: l.to, label: l.label, suggest: l.suggest, blue: isBlue(l, A, B), back: false,
      d: `M${f1(p.x)},${f1(p.y)} C${f1(c1.x)},${f1(c1.y)} ${f1(c2.x)},${f1(c2.y)} ${f1(t2.x)},${f1(t2.y)}`, pts, at, end: q, angle: 0 };
  }
  function smoothEdge(l, A, B, way) {
    // Catmull-Rom through the reserved track, converted to cubic segments
    const segs = [];
    let d = `M${f1(way[0].x)},${f1(way[0].y)}`;
    for (let i = 0; i < way.length - 1; i++) {
      const p0 = way[Math.max(0, i - 1)], p1 = way[i], p2 = way[i + 1], p3 = way[Math.min(way.length - 1, i + 2)];
      const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }, c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
      segs.push([p1, c1, c2, p2]);
      if (i === way.length - 2) {
        const t2 = base(p2);
        d += ` C${f1(c1.x)},${f1(c1.y)} ${f1(c2.x)},${f1(c2.y)} ${f1(t2.x)},${f1(t2.y)}`;
      } else d += ` C${f1(c1.x)},${f1(c1.y)} ${f1(c2.x)},${f1(c2.y)} ${f1(p2.x)},${f1(p2.y)}`;
    }
    const cub = ([p, c1, c2, q], t) => { const u = 1 - t; return { x: u ** 3 * p.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t ** 3 * q.x, y: u ** 3 * p.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t ** 3 * q.y }; };
    const at = t => { const k = Math.min(segs.length - 1, Math.floor(t * segs.length)); return cub(segs[k], t * segs.length - k); };
    const pts = []; for (let i = 1; i < 40; i++) pts.push(at(i / 40));
    const last = segs[segs.length - 1];
    return { id: l.id, from: l.from, to: l.to, label: l.label, suggest: l.suggest, blue: isBlue(l, A, B), back: false, d, pts, at, end: last[3], angle: 0 };
  }
  // the line stops where the arrowhead begins, so only the head reaches the tip
  function trim(q, ang) { return { x: q.x - Math.cos(ang) * 13, y: q.y - Math.sin(ang) * 13 }; }
  // Arrows into a node all enter its one entrance from the left: they end at the base of one level arrowhead,
  // so several arrows meeting there share a single head instead of a cluster of tilted ones.
  function base(q) { return { x: q.x - 13, y: q.y }; }
  function isBlue(l, A, B) { return l.suggest === 'add' || A.suggest === 'add' || B.suggest === 'add'; }
}

export const circled = n => (n >= 1 && n <= 20 ? String.fromCodePoint(0x245f + n) : n ? `(${n})` : '');

function calendarBlock(cal, x, y, w) {
  // one column per working day, wrapping to a new row after 8 days; each cell holds the day's summary
  const per = Math.min(8, cal.days.length), colW = (w - 16) / per, pad = 10;
  const rows = [];
  for (let i = 0; i < cal.days.length; i += per) {
    const cells = cal.days.slice(i, i + per).map(c => ({ ...c, lines: wrap(c.text, 14.5, c.goal ? 800 : 500, colW - pad * 2 - 6).map(t => ({ t, it: { goal: c.goal, done: c.done } })) }));
    rows.push({ cells, h: 34 + Math.max(1, ...cells.map(c => c.lines.length)) * 21 + 14 });
  }
  const h = 40 + rows.reduce((s, r) => s + r.h + 8, 0);
  return { x, y, w, h, colW, rows, title: '주요 일정' };
}
