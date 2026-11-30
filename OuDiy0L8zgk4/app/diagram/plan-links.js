// A drawing the image model drew holds only the nodes (cards and people). The links are the plan's: the app
// draws them over the picture, from card to card, where the cards were found (2026-11-13, 동혁: the image
// model drew a link of the plan to the wrong card, and nothing caught it). Shared by the page and the server
// (the image prompt names each card's kind and its color).
import { partOf, showsGaps, cardTags } from './gaps.js?v=mx2itrg8';
import { isSelfName, personOfFace } from './lab-people.js?v=mx2itrg8';

// The kinds of node, each drawn in its own color. Everything not named here is "그 밖" (ideas, questions,
// hypotheses, decisions, outside schedules): white, so the four kinds and the goal stand out.
export const KIND_GROUPS = {
  person: 'person',
  task: 'task',
  event: 'event', milestone: 'event',
  deliverable: 'deliverable',
  goal: 'goal',
};
export const kindGroup = kind => KIND_GROUPS[kind] || 'other';
// Light fills, so the app's own marks over a card stay clear: deep blue (to do now), orange and red (late,
// blanks, deadlines), dark slate (changed, new) and the gray veil and red stamp of done work.
export const KIND_COLORS = {
  person: { name: '인물', fill: '#EEE8FB', stroke: '#9C88DA', words: '연보라' },
  task: { name: '할 일', fill: '#E8F0FD', stroke: '#7FA3E0', words: '연파랑' },
  event: { name: '일정', fill: '#FFF4CF', stroke: '#D6AE3A', words: '연노랑' },
  deliverable: { name: '결과물', fill: '#E4F4E9', stroke: '#69B184', words: '연초록' },
  goal: { name: '목표', fill: '#FDE9E9', stroke: '#E27D7D', words: '연분홍' },
  other: { name: '그 밖', fill: '#FFFFFF', stroke: '#A9B0BD', words: '흰색' },
};

// Kinds beside the flow (memos): their links are drawn after the work's, as every line, solid with a head.
const SIDE_KINDS = new Set(['question', 'idea', 'hypothesis', 'decision', 'constraint', 'note']);
const kindOf = node => node?.kind || node?.type || 'item';
// The work's own kinds. On a plan board a line between two of them is the flow; a line with a card of any other kind
// at an end (an allocation, the budget items, a rule, a memo) is a side line (2026-11-15, 사용자: in a replay of P09,
// 12 of 30 lines were wrong, doubled or from such cards, and the board was dizzying).
export const WORK_KINDS = new Set(['task', 'event', 'milestone', 'deliverable', 'goal']);
// the user themself ("나", "나 (총괄 실무자)", a node of kind self)
const isSelf = node => kindOf(node) === 'self' || (kindOf(node) === 'person' && isSelfName(node?.name));

// The links the app draws over a drawing: [{ id, from, to, style: 'flow' | 'side' | 'person', head }].
// Everyone who takes part in a piece of work is joined to it, from the face (2026-11-15, 사용자: 누군가 그 업무에 포함되면
// 화살표로 연결되어야 함), but "나" only to their first piece of work: they do most of it, and the lines from one face
// covered the board (사용자: 나한테서 나가는 선은 처음에만 하나).
// A step drawn inside another card has no line of its own, and a line joins two different things once.
// apart: ids of steps the picture drew as cards of their own, outside the card they belong to: their lines are drawn
// (2026-11-15: a tool drawn beside the demo list it belongs to had none, and its worry's line was missing too)
export function drawnLinks(plan, apart = new Set(), showOwner = null) {
  const nodes = new Map((plan?.nodes || []).map(node => [node.id, node]));
  const tagged = showsGaps(plan?.boardStage);
  const seen = new Set(), out = [];
  const firstOf = selfFirstWork(plan, nodes);
  for (const l of plan?.links || []) {
    const a = nodes.get(l.from), b = nodes.get(l.to);
    if (!a || !b || a === b || l.suggest === 'remove' || (partOf(a) && !apart.has(a.id)) || (partOf(b) && !apart.has(b.id))) continue;
    const pa = kindOf(a) === 'person', pb = kindOf(b) === 'person';
    const key = [a.id, b.id].sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    const side = SIDE_KINDS.has(kindOf(a)) || SIDE_KINDS.has(kindOf(b)) || (tagged && (!WORK_KINDS.has(kindOf(a)) || !WORK_KINDS.has(kindOf(b))));
    const style = pa || pb ? 'person' : side ? 'side' : 'flow';
    // a person's line runs from the face to the work they do; a line from a piece of work to a person is a hand-over
    // (the work's result goes to them, and they do the next piece: handoverSteps in plan-model.js), from the card to
    // the face (2026-11-16, 사용자: 템플릿 배포 다음에 김건우·우상영이 들어가야 한다)
    const handover = pb && !pa;
    const [from, to] = [a.id, b.id];
    if (style === 'person' && firstOf.has(from) && firstOf.get(from) !== to && from !== showOwner) continue;
    out.push({ id: l.id || `${a.id}>${b.id}`, from, to, style, head: true, label: l.label || '', ...(handover ? { handover: true } : {}) });
  }
  return fewerArrows(out, nodes);
}

// Only the relations the board needs are drawn (2026-11-15, 동혁: every relation in the plan was an arrow, and the
// board looked tangled; the same day 사용자: 이미 A → B → C면 A → C를 또 잇지 않는다):
// - a memo's line to the goal or an event only when the memo is joined to nothing else;
// - a line from A to C when A already leads to C another way (A to B to C).
// A person's lines are not thinned here: everyone who takes part is joined to the work (사용자). 동혁's rules that left
// an owner's line to the card's 담당 tag, and a person's other lines to those who own nothing, are not taken: the work
// keeps its tags (2026-11-16), but everyone who takes part keeps an arrow too.
function fewerArrows(links, nodes) {
  const kind = id => kindOf(nodes.get(id));
  const goalLike = id => ['goal', 'event', 'milestone'].includes(kind(id));
  const memoOf = l => (SIDE_KINDS.has(kind(l.from)) ? l.from : SIDE_KINDS.has(kind(l.to)) ? l.to : null);
  let kept = links.filter(l => {
    if (l.style === 'person') return true;
    const memo = memoOf(l);
    if (memo && goalLike(memo === l.from ? l.to : l.from)) return !links.some(o => o !== l && (o.from === memo || o.to === memo) && o.style !== 'person');
    return true;
  });
  // A to C beside A handed to a person who does C (A → 김건우 → C): left out
  const through = new Set(links.filter(h => h.handover).flatMap(h => links.filter(o => o.style === 'person' && !o.handover && o.from === h.to).map(o => `${h.from}>${o.to}`)));
  kept = kept.filter(l => l.style === 'person' || !through.has(`${l.from}>${l.to}`));
  // A to C with another way from A to C among the work's and the side cards' lines kept: left out
  const reaches = (from, to, skip) => {
    const seen = new Set([from]), stack = [from];
    while (stack.length) {
      const x = stack.pop();
      for (const o of kept) {
        if (o === skip || o.style === 'person' || o.from !== x) continue;
        if (o.to === to) return true;
        if (!seen.has(o.to)) { seen.add(o.to); stack.push(o.to); }
      }
    }
    return false;
  };
  for (const l of [...kept]) if (l.style !== 'person' && reaches(l.from, l.to, l)) kept = kept.filter(o => o !== l);
  return kept;
}

// "나" -> the one piece of work their line goes to: the first they do. When it happens: its own date; else the latest
// date of the work before it (it comes after that); else just before the earliest date of the work after it. Then the
// flow (the longest way in) and the order of the plan. A step with nothing before it is not first for that alone
// (2026-11-15, P09 again: a notice sent after 11/23 took the line from the template made on 11/16). Map of self id ->
// work id.
function selfFirstWork(plan, nodes) {
  const out = new Map(), links = (plan?.links || []).filter(l => l.suggest !== 'remove');
  const selves = [...nodes.values()].filter(isSelf);
  if (!selves.length) return out;
  const work = id => { const n = nodes.get(id); return n && !isSelf(n) && kindOf(n) !== 'person'; };
  const ids = [...nodes.keys()].filter(work), between = links.filter(l => work(l.from) && work(l.to) && l.from !== l.to);
  const own = id => nodes.get(id)?.date?.start || nodes.get(id)?.date?.end || null;
  const layer = new Map(ids.map(id => [id, 0])), after = new Map(ids.map(id => [id, own(id)])), before = new Map(ids.map(id => [id, own(id)]));
  for (let round = 0; round < ids.length; round++) {
    let moved = false;
    for (const l of between) {
      if (layer.get(l.to) < layer.get(l.from) + 1 && layer.get(l.from) + 1 < ids.length) { layer.set(l.to, layer.get(l.from) + 1); moved = true; }
      const a = after.get(l.from); if (a && !own(l.to) && (!after.get(l.to) || after.get(l.to) < a)) { after.set(l.to, a); moved = true; }
      const b = before.get(l.to); if (b && !own(l.from) && (!before.get(l.from) || before.get(l.from) > b)) { before.set(l.from, b); moved = true; }
    }
    if (!moved) break;
  }
  // [date, 0 just before it | 1 on or after it]; no date at all: last
  const when = id => (own(id) ? [own(id), 1] : after.get(id) ? [after.get(id), 1] : before.get(id) ? [before.get(id), 0] : ['9999', 1]);
  const order = new Map([...nodes.keys()].map((id, i) => [id, i]));
  for (const me of selves) {
    const mine = [...new Set(links.filter(l => l.from === me.id || l.to === me.id).map(l => (l.from === me.id ? l.to : l.from)).filter(work))];
    if (!mine.length) continue;
    mine.sort((a, b) => { const [da, ra] = when(a), [db, rb] = when(b); return da.localeCompare(db) || ra - rb || layer.get(a) - layer.get(b) || order.get(a) - order.get(b); });
    out.set(me.id, mine[0]);
  }
  return out;
}

// Deadlines that only follow one another (a date after a date, with nothing else joining in: the results, the
// camera-ready and the conference after a submission) are drawn as one card on a finished picture, a line each:
// [[id, ...], ...], three or more deadlines each. Drawn one by one they filled a row across the board from the first
// drawing on, and every drawing after, edited from it, kept the row (2026-11-14, a replay of P1's session; 동혁: bundle
// them, their dates are in the schedule under the picture). The deadline they follow (the submission) stays a card of
// its own, and so does any deadline someone takes part in or that sits inside another card.
const DEADLINE_KINDS = new Set(['milestone', 'event']);
export function deadlineBundles(plan) {
  const nodes = new Map((plan?.nodes || []).map(node => [node.id, node]));
  const flowNode = node => node && !SIDE_KINDS.has(kindOf(node)) && kindOf(node) !== 'person';
  const ins = new Map(), outs = new Map(), joined = new Set(), parents = new Set();
  for (const node of nodes.values()) if (partOf(node)) parents.add(partOf(node));
  for (const l of plan?.links || []) {
    const a = nodes.get(l.from), b = nodes.get(l.to);
    if (!a || !b || a === b || l.suggest === 'remove') continue;
    if (kindOf(a) === 'person') joined.add(b.id);
    if (kindOf(b) === 'person') joined.add(a.id);
    if (!flowNode(a) || !flowNode(b)) continue;
    outs.set(a.id, [...(outs.get(a.id) || []), b.id]);
    ins.set(b.id, [...(ins.get(b.id) || []), a.id]);
  }
  const isDeadline = id => DEADLINE_KINDS.has(kindOf(nodes.get(id)));
  // one of the bundle: a dated deadline that follows one deadline and nothing else
  const member = id => { const node = nodes.get(id), from = ins.get(id) || []; return isDeadline(id) && !!node.date?.start && !partOf(node) && !parents.has(id) && !joined.has(id) && from.length === 1 && isDeadline(from[0]); };
  const next = new Map();
  for (const id of nodes.keys()) { const to = outs.get(id) || []; if (member(id) && to.length === 1 && member(to[0])) next.set(id, to[0]); }
  const followers = new Set(next.values()), out = [];
  for (const id of nodes.keys()) {
    if (!member(id) || followers.has(id)) continue;
    const run = [id];
    while (next.has(run.at(-1)) && !run.includes(next.get(run.at(-1)))) run.push(next.get(run.at(-1)));
    if (run.length >= 3) out.push(run);
  }
  return out;
}

// Finished work that only follows finished work, three or more in a row: drawn as one card, its names a line each, so a
// board that has come a long way keeps its size (2026-11-20, P18: 끝난 일과 지난 메모가 계속 쌓여서 참가자가 직접 지워
// 달라고 함. 끝난 일은 한쪽으로 접어 둘 것; the last drawing held 41 items, and the model left some out and drew others
// twice). Not the work in someone's charge alone (a face's line goes to the card) nor a stage with pieces.
export function doneBundles(plan, taken = []) {
  const nodes = new Map((plan?.nodes || []).map(node => [node.id, node])), used = new Set(taken.flat());
  const flowNode = node => node && !SIDE_KINDS.has(kindOf(node)) && kindOf(node) !== 'person';
  const parents = new Set([...nodes.values()].filter(partOf).map(partOf));
  const ins = new Map(), outs = new Map();
  for (const l of plan?.links || []) {
    const a = nodes.get(l.from), b = nodes.get(l.to);
    if (!a || !b || a === b || l.suggest === 'remove' || !flowNode(a) || !flowNode(b)) continue;
    outs.set(a.id, [...(outs.get(a.id) || []), b.id]);
    ins.set(b.id, [...(ins.get(b.id) || []), a.id]);
  }
  const member = id => { const n = nodes.get(id); return flowNode(n) && n.done === true && !partOf(n) && !parents.has(id) && !used.has(id); };
  const next = new Map();
  for (const id of nodes.keys()) { const to = (outs.get(id) || []).filter(member); if (member(id) && to.length === 1 && (ins.get(to[0]) || []).filter(member).length === 1) next.set(id, to[0]); }
  const followers = new Set(next.values()), out = [];
  for (const id of nodes.keys()) {
    if (!member(id) || followers.has(id)) continue;
    const run = [id];
    while (next.has(run.at(-1)) && !run.includes(next.get(run.at(-1)))) run.push(next.get(run.at(-1)));
    if (run.length >= 3) out.push(run);
  }
  return out;
}

// Where a line between two boxes ({ x, y, w, h }, in pixels) leaves and enters them, and the curve between:
// across from side to side when they lie more side by side, else from bottom to top, as a soft S like the
// reference drawing's arrows. `gap` keeps the head clear of the card it points at.
export function linkPath(a, b, gap = 6) {
  const ca = [a.x + a.w / 2, a.y + a.h / 2], cb = [b.x + b.w / 2, b.y + b.h / 2];
  const dx = cb[0] - ca[0], dy = cb[1] - ca[1];
  const across = Math.abs(dx) - (a.w + b.w) / 2 > Math.abs(dy) - (a.h + b.h) / 2;
  if (across) {
    const s = Math.sign(dx) || 1, x1 = s > 0 ? a.x + a.w : a.x, x2 = (s > 0 ? b.x : b.x + b.w) - s * gap;
    const y1 = ca[1], y2 = cb[1], k = Math.max(20, Math.abs(x2 - x1) / 2);
    return { d: `M${x1},${y1} C${x1 + s * k},${y1} ${x2 - s * k},${y2} ${x2},${y2}`, start: [x1, y1], end: [x2, y2], dir: [s, 0] };
  }
  const s = Math.sign(dy) || 1, y1 = s > 0 ? a.y + a.h : a.y, y2 = (s > 0 ? b.y : b.y + b.h) - s * gap;
  const x1 = ca[0], x2 = cb[0], k = Math.max(20, Math.abs(y2 - y1) / 2);
  return { d: `M${x1},${y1} C${x1},${y1 + s * k} ${x2},${y2 - s * k} ${x2},${y2}`, start: [x1, y1], end: [x2, y2], dir: [0, s] };
}

// The image model places the cards without the lines in mind, so the plain curve above can run behind another
// card and look as if it joined that one (2026-11-13, first try: a line to the goal seemed to end on the card it
// passed). Many ways from one card to the other are tried, and the one that runs behind the least of the other
// cards (`obstacles`, boxes; a box's `weight`, 1 when not given, says how bad it is to pass behind it: a card more
// than a face, as a line out from behind a card reads as that card's) is drawn; among those, the shortest, with
// the fewest bends. The ways: soft curves from the middle of a side into the middle of a side (an arch over a row
// when both are the same side), and straight runs with rounded bends (across then up, up then across, across-up-
// across, up-across-up) leaving and entering at a quarter, the middle or three quarters along a side, as the image
// model draws them when it draws the lines itself: so a channel it left between the cards for its own lines is
// used (2026-11-14, 동혁: the curves took the long links to the goal across the board instead).
// `hits`: how much of it (in pixels, weighed) still lies behind something. `bounds` ({ w, h }): the picture; a way
// out of it would be cut off. `taken`: points where other lines already end; a line ends elsewhere if it can.
const SIDES = (b, at = [0.5]) => at.flatMap(t => [
  { p: [b.x + b.w, b.y + b.h * t], n: [1, 0] }, { p: [b.x, b.y + b.h * t], n: [-1, 0] },
  { p: [b.x + b.w * t, b.y], n: [0, -1] }, { p: [b.x + b.w * t, b.y + b.h], n: [0, 1] },
]);
const cubic = (p0, p1, p2, p3, t) => [0, 1].map(i => (1 - t) ** 3 * p0[i] + 3 * (1 - t) ** 2 * t * p1[i] + 3 * (1 - t) * t ** 2 * p2[i] + t ** 3 * p3[i]);
const within = (p, o) => p[0] > o.x && p[0] < o.x + o.w && p[1] > o.y && p[1] < o.y + o.h;
const r1 = v => Math.round(v * 10) / 10;
// a smooth curve through the points (Catmull-Rom as cubic Bezier pieces): a curved line the image model drew
function smoothPath(points) {
  if (points.length < 3) return `M${points.map(p => `${r1(p[0])},${r1(p[1])}`).join(' L')}`;
  let d = `M${r1(points[0][0])},${r1(points[0][1])}`;
  for (let k = 0; k < points.length - 1; k++) {
    const p0 = points[Math.max(0, k - 1)], p1 = points[k], p2 = points[k + 1], p3 = points[Math.min(points.length - 1, k + 2)];
    d += ` C${r1(p1[0] + (p2[0] - p0[0]) / 6)},${r1(p1[1] + (p2[1] - p0[1]) / 6)} ${r1(p2[0] - (p3[0] - p1[0]) / 6)},${r1(p2[1] - (p3[1] - p1[1]) / 6)} ${r1(p2[0])},${r1(p2[1])}`;
  }
  return d;
}
// a polyline with its corners rounded
function rounded(points, radius = 14) {
  let d = `M${r1(points[0][0])},${r1(points[0][1])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [p, q, n] = [points[i - 1], points[i], points[i + 1]];
    const lin = Math.hypot(q[0] - p[0], q[1] - p[1]), lout = Math.hypot(n[0] - q[0], n[1] - q[1]);
    const r = Math.min(radius, lin / 2, lout / 2);
    const a = [q[0] - ((q[0] - p[0]) / (lin || 1)) * r, q[1] - ((q[1] - p[1]) / (lin || 1)) * r];
    const b = [q[0] + ((n[0] - q[0]) / (lout || 1)) * r, q[1] + ((n[1] - q[1]) / (lout || 1)) * r];
    d += ` L${r1(a[0])},${r1(a[1])} Q${r1(q[0])},${r1(q[1])} ${r1(b[0])},${r1(b[1])}`;
  }
  const last = points.at(-1);
  return `${d} L${r1(last[0])},${r1(last[1])}`;
}
// `drawn`: the lines already drawn (polylines): crossing one costs as much as a long way round (2026-11-14, a replay
// of P1's session: lines converging on one card crossed each other, and a line went round the whole board to keep
// from running behind one card's corner). Running behind a card or what else the picture holds still costs most,
// but no longer more than any way round: a way more than half again as long as the straight one costs more too.
const crossings = (pts, drawn) => {
  let n = 0;
  const bx = [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
  for (const D of drawn) {
    if (D.box[0] > bx[2] || D.box[2] < bx[0] || D.box[1] > bx[3] || D.box[3] < bx[1]) continue;
    const ends = [pts[0], pts.at(-1), D.pts[0], D.pts.at(-1)];
    for (let i = 1; i < pts.length; i++) for (let j = 1; j < D.pts.length; j++) {
      const [p, q, r, s] = [pts[i - 1], pts[i], D.pts[j - 1], D.pts[j]];
      const den = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]);
      if (!den) continue;
      const u = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / den, v = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / den;
      if (u <= 0 || u >= 1 || v <= 0 || v >= 1) continue;
      const x = [p[0] + u * (q[0] - p[0]), p[1] + u * (q[1] - p[1])];
      if (!ends.some(e => Math.hypot(e[0] - x[0], e[1] - x[1]) < 16)) n++;
    }
  }
  return n;
};
// how much each fault costs a way, against its length in pixels
export const ROUTE = { behind: 12, detour: 1.5, crossing: 400, along: 8, hook: 160, bend: 40, head: 3, graze: 600, bundle: 900, stub: 300, headEnd: 300, tag: 900, jog: 350, shortHead: 900, underFace: 150 };
// Whether a point of a way, going in direction dir, runs along a line already drawn: within NEAR of one of its
// runs and about parallel to it. Two lines on one track read as one line with branches, and where each starts and
// ends cannot be told (2026-11-14, 동혁: two cards' lines to one deadline shared the run over the cards between).
// A line crossing another is not along it; that is a crossing.
const NEAR = 9;
function runsAlong(pt, dir, drawn) {
  for (const D of drawn) {
    if (pt[0] < D.box[0] - NEAR || pt[0] > D.box[2] + NEAR || pt[1] < D.box[1] - NEAR || pt[1] > D.box[3] + NEAR) continue;
    for (let j = 1; j < D.pts.length; j++) {
      const r = D.pts[j - 1], e = [D.pts[j][0] - r[0], D.pts[j][1] - r[1]], le = Math.hypot(e[0], e[1]);
      if (le < 0.5 || Math.abs(dir[0] * e[0] + dir[1] * e[1]) / le < 0.94) continue;
      const u = Math.max(0, Math.min(1, ((pt[0] - r[0]) * e[0] + (pt[1] - r[1]) * e[1]) / (le * le)));
      if (Math.hypot(pt[0] - (r[0] + u * e[0]), pt[1] - (r[1] + u * e[1])) < NEAR) return true;
    }
  }
  return false;
}
const segmentDistance = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, u = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy); };
export const polyline = pts => ({ pts, box: [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))] });
// Where a card's tags go (public/app.js draws them; linkLayerSvg keeps its lines and heads off them): on the card's top
// border, or under its bottom border when a face stands over the card, or when more of the card's lines come from
// above it than from below (2026-11-16, P10 copy: on a narrow card the tags took most of the top border, and the
// lines from the information cards above went round under the card into its bottom). Boxes in any one unit.
// The tags of a card as a block, in the picture's pixels, side by side: set at the card's right end, or centred on the
// card when they are wider than it (set at its right end they ran over the face standing just left of it; stacked one
// under another they were too tall: 2026-11-16, P10, 사용자: 세로로 쌓지 말고 짧게 줄이거나 가운데로). pic: the tags'
// scale (public/app.js markScale). -> { center, w, h }
export function tagBlock(texts, cardWidth, pic) {
  const widths = texts.map(t => pic * (String(t).length * 7 + 16));
  const w = widths.reduce((a, b) => a + b, 0) + 3 * pic * Math.max(0, widths.length - 1);
  return { center: w + 12 * pic > cardWidth, w, h: 16 * pic };
}
export function tagsGoUnder(id, b, faces, links, boxOf) {
  if (faces.some(f => f.x < b.x + b.w && f.x + f.w > b.x && f.y + f.h <= b.y + b.h * 0.3)) return true;
  let above = 0, below = 0;
  for (const l of links || []) {
    const other = l.to === id ? l.from : l.from === id ? l.to : null, o = other ? boxOf(other) : null;
    if (!o) continue;
    if (o.y + o.h <= b.y) above++; else if (o.y >= b.y + b.h) below++;
  }
  return above > below;
}
// toFace: b is a face (its name under it): a line comes into its side at the face, or its top, not into the name.
// headRoom: the last run of a bent way at least this long, so the head stands clear of the bend.
// faceY: { from, to }: the height of the middle of the face circle when that end is a person (their box holds the name
// under the face, so its middle is below the face's): a line comes into or leaves the face's side there.
export function routeLink(a, b, obstacles = [], gap = 6, bounds = null, { taken = [], drawn = [], at = null, keepOff = [], ports = null, fromFace = false, toFace = false, headRoom = 0, faceY = {} } = {}) {
  let best = null;
  // a head coming up into a person stops clear of the name written under the face (2026-11-16, 사용자: 이름표에 너무 딱 붙음)
  const gapAt = n => (toFace && n[1] > 0 ? gap * 2.5 : gap);
  const direct = Math.hypot(b.x + b.w / 2 - (a.x + a.w / 2), b.y + b.h / 2 - (a.y + a.h / 2));
  const consider = (points, d, to, bends) => {
    // Round an arrowhead: no other line passes close by it, and a line ends where none passes (2026-11-14, 동혁: a line
    // running past a head looked like the head's target; a head beside a passing line seemed to stab that line)
    const R = gap * 4, last = points.at(-1);
    let behind = 0, out = 0, length = 0, along = 0, nearHead = 0;
    for (let i = 1; i < points.length; i++) {
      const [p, q] = [points[i - 1], points[i]], len = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(len / 8));
      const dir = len ? [(q[0] - p[0]) / len, (q[1] - p[1]) / len] : [0, 0];
      length += len;
      for (let j = 1; j <= n; j++) {
        const pt = [p[0] + ((q[0] - p[0]) * j) / n, p[1] + ((q[1] - p[1]) * j) / n];
        behind += (Math.max(0, ...obstacles.filter(o => within(pt, o)).map(o => o.weight ?? 1)) * len) / n;
        // behind its own card, away from where it leaves or comes in: the part behind is cut out, and what is left
        // reads as a hook out of the card (2026-11-14: a line went up behind the card it led to, into its top)
        if ([a, b].some(o => within(pt, { x: o.x + 3, y: o.y + 3, w: o.w - 6, h: o.h - 6 })) && Math.hypot(pt[0] - points[0][0], pt[1] - points[0][1]) > 10 && Math.hypot(pt[0] - points.at(-1)[0], pt[1] - points.at(-1)[1]) > 10) behind += (3 * len) / n;
        if (bounds && (pt[0] < 0 || pt[1] < 0 || pt[0] > bounds.w || pt[1] > bounds.h)) out += len / n;
        if (drawn.length && runsAlong(pt, dir, drawn)) along += len / n;
        if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) > R && Math.hypot(pt[0] - points[0][0], pt[1] - points[0][1]) > R && taken.some(e => Math.hypot(pt[0] - e[0], pt[1] - e[1]) < R)) nearHead += len / n;
      }
    }
    // two heads at one place read as one bundled arrow (2026-11-15, 동혁: "화살표 머리가 번들링 되듯 겹쳤잖아"): worse
    // than a crossing
    const end = points.at(-1), crowded = taken.some(t => Math.hypot(t[0] - end[0], t[1] - end[1]) < R * 1.6);
    // an arrowhead under a card's tags (기한, 담당 on its top border; 바뀜, 새로 on its bottom) cannot be seen
    // (2026-11-14, 동혁): the last stretch of the way keeps off them
    const tail = points.length > 1 ? (() => { const p = points.at(-2), l = Math.hypot(end[0] - p[0], end[1] - p[1]) || 1, k = Math.min(1, (gap * 5) / l); return [end, [end[0] + (p[0] - end[0]) * k, end[1] + (p[1] - end[1]) * k], [end[0] + (p[0] - end[0]) * k / 2, end[1] + (p[1] - end[1]) * k / 2]]; })() : [end];
    // a jog: a run between two bends shorter than a few gaps reads as a wiggle, worst on a short line (2026-11-14, 동혁:
    // a short arrow from a note to the card above it went up, aside and up again)
    let jogs = 0;
    for (let i = 2; i < points.length - 1 && points.length < 12; i++) if (Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]) < gap * 8) jogs++;
    // a stub: a bent way's first or last run much shorter than the rest, a line jerked aside at once (2026-11-15, 동혁:
    // out of a face's side and straight down looked worse than out of its bottom with two bends; runs in balance)
    let stubs = 0;
    let shortHead = 0;
    if (bends && points.length < 12) {
      const run = (i, j) => Math.hypot(points[j][0] - points[i][0], points[j][1] - points[i][1]);
      const n = points.length, longest = Math.max(...points.slice(1).map((q, i) => run(i, i + 1)));
      // (2026-11-15, 동혁, again: "화살표 나오고나서부터 확 꺾이는거 싫다": a line out of a card's side turned at once,
      // up along the card; weighed about as a crossing)
      if (run(0, 1) < Math.max(gap * 6, longest / 6)) stubs++;
      if (run(n - 2, n - 1) < Math.max(gap * 6, longest / 6)) stubs += 1 / 3;
      // a head right at the bend does not read as a bent arrow: the last run shorter than the head's room costs as
      // much as a tag over the head, the shorter the more (2026-11-16, 사용자: 꺾인 화살표 머리가 선에 너무 가까워서
      // 꺾인 화살표라는 느낌을 받지 못함; the last runs were 15 to 23px, the head about 20)
      const last = run(n - 2, n - 1);
      if (headRoom && last < headRoom) shortHead = 1 - last / headRoom;
    }
    const underTag = keepOff.some(z => tail.some(q => q[0] > z.x && q[0] < z.x + z.w && q[1] > z.y && q[1] < z.y + z.h));
    // another line's head beside this one counts too (2026-11-15, 동혁: two heads into one side 20px apart, each seemed
    // to stab the other's line); only a line ending at the very same point is let be
    const passedBy = drawn.some(D => D.pts.some((p, i) => i && segmentDistance(end, D.pts[i - 1], p) < R && Math.hypot(D.pts.at(-1)[0] - end[0], D.pts.at(-1)[1] - end[1]) > 4));
    // a head with a line right beside it (closer than its own width or so) reads as stabbing that line (2026-11-15,
    // 동혁): costs more than a crossing, whichever of the two lines is being routed
    const close = gap * 3, pts = points.length > 60 ? points.filter((_, i) => i % 2 === 0 || i === points.length - 1) : points;
    const grazed = taken.filter(e => pts.some((p, i) => i && Math.hypot(p[0] - points.at(-1)[0], p[1] - points.at(-1)[1]) > 4 && segmentDistance(e, pts[i - 1], p) < close)).length
      + drawn.filter(D => Math.hypot(D.pts.at(-1)[0] - end[0], D.pts.at(-1)[1] - end[1]) > 4 && D.pts.some((p, i) => i && segmentDistance(end, D.pts[i - 1], p) < close)).length;
    const hits = Math.round(behind + out * 100);
    // a curve's points are many: every fourth is enough to tell a crossing
    const coarse = points.length > 12 ? points.filter((_, i) => i % 4 === 0 || i === points.length - 1) : points;
    const crossed = drawn.length ? crossings(coarse, drawn) : 0;
    // A bent way comes into a card's top or bottom, not up (or down) beside it and then into its side: turned into
    // the side at the card's own height it read as a hook (2026-11-14, 동혁: "이런 부분 너무 불편해").
    const [p2, p1, p0] = [points.at(-3), points.at(-2), points.at(-1)];
    // (not into a face: the work handed to a person comes into the face's side, along the flow; taken for a hook, it
    // went up over the face and down into its top: 2026-11-16, P10 copy)
    const hook = !toFace && bends && points.length < 12 && p2 && Math.abs(p1[0] - p2[0]) < 1 && Math.abs(p0[1] - p1[1]) < 1 && Math.abs(p0[0] - p1[0]) > 1 ? 1 : 0;
    const underFace = toFace && to.n[1] > 0 ? 1 : 0;
    const score = behind * ROUTE.behind + out * 1000 + length + Math.max(0, length - 1.5 * direct) * ROUTE.detour + bends * ROUTE.bend + (crowded ? ROUTE.bundle : 0) + crossed * ROUTE.crossing + along * ROUTE.along + hook * ROUTE.hook + nearHead * ROUTE.head + (passedBy ? ROUTE.headEnd : 0) + (underTag ? ROUTE.tag : 0) + grazed * ROUTE.graze + stubs * ROUTE.stub + jogs * ROUTE.jog * (direct < gap * 50 ? 2 : 1) + shortHead * ROUTE.shortHead + underFace * ROUTE.underFace;
    if (!best || score < best.score) best = { score, hits, crossed, grazed, along: Math.round(along), length, d, start: points[0], end, dir: [0 - to.n[0], 0 - to.n[1]], points: coarse };
  };
  // One kind of line (2026-11-14, 동혁: some lines bent at right angles and some curved, and the board looked
  // uneven): straight where the two cards face each other, else straight runs with rounded bends. The soft curves
  // are kept only for two cards no such way joins.
  // straight: the cards face each other and overlap along the other axis; the line runs at the middle of the overlap
  const oy = [Math.max(a.y, b.y), Math.min(a.y + a.h, b.y + b.h)], ox = [Math.max(a.x, b.x), Math.min(a.x + a.w, b.x + b.w)];
  if (!ports && oy[1] - oy[0] >= 16 && (b.x >= a.x + a.w || a.x >= b.x + b.w)) {
    // (at the face's own middle when a person stands at one end and it falls where the two overlap)
    const fy = [faceY.from, faceY.to].find(v => v != null && v > oy[0] + 6 && v < oy[1] - 6);
    const right = b.x >= a.x + a.w, y = fy ?? (oy[0] + oy[1]) / 2, start = [right ? a.x + a.w : a.x, y], end = [right ? b.x - gap : b.x + b.w + gap, y];
    if (Math.abs(end[0] - start[0]) > 2) consider([start, end], `M${r1(start[0])},${r1(y)} L${r1(end[0])},${r1(y)}`, { n: [right ? -1 : 1, 0] }, 0);
  }
  if (!ports && ox[1] - ox[0] >= 16 && (b.y >= a.y + a.h || a.y >= b.y + b.h)) {
    const down = b.y >= a.y + a.h, x = (ox[0] + ox[1]) / 2, start = [x, down ? a.y + a.h : a.y], end = [x, down ? b.y - gap : b.y + b.h + gapAt([0, 1])];
    if (Math.abs(end[1] - start[1]) > 2) consider([start, end], `M${r1(x)},${r1(start[1])} L${r1(x)},${r1(end[1])}`, { n: [0, down ? -1 : 1] }, 0);
  }
  const curves = () => { for (const from of SIDES(a)) for (const to of SIDES(b)) {
    const end = [to.p[0] + to.n[0] * gapAt(to.n), to.p[1] + to.n[1] * gapAt(to.n)];
    const dx = end[0] - from.p[0], dy = end[1] - from.p[1];
    // it leaves toward the other card and comes in from its side; or, out of the same side of both (over the top
    // of the cards between two cards in one row, or under them), an arch
    const arch = from.n[0] === to.n[0] && from.n[1] === to.n[1];
    if (!arch && (dx * from.n[0] + dy * from.n[1] < 0 || -(dx * to.n[0] + dy * to.n[1]) < 0)) continue;
    const chord = Math.hypot(dx, dy), k = Math.max(20, chord / 3);
    const c1 = [from.p[0] + from.n[0] * k, from.p[1] + from.n[1] * k], c2 = [end[0] + to.n[0] * k, end[1] + to.n[1] * k];
    const points = Array.from({ length: 49 }, (_, i) => cubic(from.p, c1, c2, end, i / 48));
    consider(points, `M${r1(from.p[0])},${r1(from.p[1])} C${r1(c1[0])},${r1(c1[1])} ${r1(c2[0])},${r1(c2[1])} ${r1(end[0])},${r1(end[1])}`, to, 0);
  } };
  // straight runs with rounded bends
  const AT = at || [0.25, 0.5, 0.75], OUT = 14;
  // a port given (a side and a place along it, linkLayerSvg) is the only way out or in
  const sidesOf = (box, port, fy = null) => port ? [{ p: port.n[0] ? [port.n[0] > 0 ? box.x + box.w : box.x, box.y + box.h * port.t] : [box.x + box.w * port.t, port.n[1] > 0 ? box.y + box.h : box.y], n: port.n }]
    // a face's sides are come into and left at the face's middle, not at its box's (the name under it pulls that down;
    // 2026-11-16, 사용자: 얼굴을 가로지르는 선이 얼굴 아래쪽으로 들어감, 얼굴 동그라미 가운데로)
    : fy == null ? SIDES(box, AT) : [...SIDES(box, AT).filter(q => q.n[0] === 0), { p: [box.x + box.w, fy], n: [1, 0] }, { p: [box.x, fy], n: [-1, 0] }];
  // the free channels between two coordinates along an axis: just past the edges of the obstacles between them
  const channels = (axis, u, v) => {
    const lo = Math.min(u, v), hi = Math.max(u, v), out = [];
    for (const o of obstacles) for (const e of axis ? [o.y - 10, o.y + o.h + 10] : [o.x - 10, o.x + o.w + 10]) if (e > lo + OUT && e < hi - OUT) out.push(e);
    return [...new Set(out.map(Math.round))].sort((p, q) => Math.abs(p - (u + v) / 2) - Math.abs(q - (u + v) / 2)).slice(0, 8);
  };
  // and beyond them, for a way round: out of the same side of both cards, over (or under, or beside) what stands
  // between them, just past the edges of the cards on that side
  const beyond = (axis, dir, u, v) => {
    const ref = dir < 0 ? Math.min(u, v) : Math.max(u, v), out = [];
    for (const o of obstacles) { const e = axis ? (dir < 0 ? o.y - 10 : o.y + o.h + 10) : (dir < 0 ? o.x - 10 : o.x + o.w + 10); if ((e - ref) * dir > OUT) out.push(Math.round(e)); }
    return [...new Set(out)].sort((p, q) => Math.abs(p - ref) - Math.abs(q - ref)).slice(0, 6);
  };
  // a face's line leaves its side beside the face, not beside the name written under it (2026-11-15, 동혁)
  const faceSide = q => !fromFace || q.n[1] !== 0 || q.p[1] <= a.y + a.h * 0.55;
  // and comes into a face beside it, from above, or from below under the name (the person's box holds the name), not
  // into its side beside the name (2026-11-16, P10 copy: the line handed to 김건우 came in by his name). From below costs
  // a little, so a face on the flow line is still come into from beside; a line from below-left no longer goes past the
  // face and back into its far side in a U (2026-11-16, P11, 사용자: U자로 돌지 말고 아래로 들어가면 된다)
  // From above or below it comes into the middle (2026-11-16, 사용자: 아래쪽 왼쪽으로 치우치면 보기 안 좋다, 가운데로); only
  // when several come into one side does the pass that spreads the ends (ports) move them apart (사용자: 번들링될 때만 조정)
  const intoFace = q => !toFace || (q.n[1] !== 0 ? ports?.to || Math.abs(q.p[0] - (b.x + b.w / 2)) < 1 : q.p[1] <= b.y + b.h * 0.55);
  for (const from of sidesOf(a, ports?.from, faceY.from).filter(faceSide)) for (const to of sidesOf(b, ports?.to, faceY.to).filter(intoFace)) {
    const s = from.p, end = [to.p[0] + to.n[0] * gapAt(to.n), to.p[1] + to.n[1] * gapAt(to.n)];
    const across = n => n[1] === 0;
    // the first run leaves its card outward, the last comes into the other card from outside it
    const leaves = q => (q[0] - s[0]) * from.n[0] + (q[1] - s[1]) * from.n[1] >= OUT;
    const enters = q => (end[0] - q[0]) * -to.n[0] + (end[1] - q[1]) * -to.n[1] >= OUT;
    const ways = [];
    if (across(from.n) && !across(to.n)) ways.push([s, [end[0], s[1]], end]);
    if (!across(from.n) && across(to.n)) ways.push([s, [s[0], end[1]], end]);
    if (across(from.n) && across(to.n)) for (const x of [(s[0] + end[0]) / 2, ...[3, 4.5, 6, 7.5].flatMap(k => [s[0] + from.n[0] * k * OUT, end[0] + to.n[0] * k * OUT]), ...channels(0, s[0], end[0]), ...(from.n[0] === to.n[0] ? beyond(0, from.n[0], s[0], end[0]) : [])]) ways.push([s, [x, s[1]], [x, end[1]], end]);
    if (!across(from.n) && !across(to.n)) for (const y of [(s[1] + end[1]) / 2, ...[3, 4.5, 6, 7.5].flatMap(k => [s[1] + from.n[1] * k * OUT, end[1] + to.n[1] * k * OUT]), ...channels(1, s[1], end[1]), ...(from.n[1] === to.n[1] ? beyond(1, from.n[1], s[1], end[1]) : [])]) ways.push([s, [s[0], y], [end[0], y], end]);
    for (const way of ways) {
      // a run of no length (the two cards already line up) leaves a straight line
      const points = way.filter((q, i) => i === 0 || Math.hypot(q[0] - way[i - 1][0], q[1] - way[i - 1][1]) > 0.5);
      if (points.length < 2 || !leaves(points[1]) || !enters(points.at(-2))) continue;
      consider(points, rounded(points), to, points.length - 2);
    }
  }
  // Only ways behind a card found: one more bend, round the card in the way through the gap beside it (2026-11-14,
  // 동혁: a line out of one card ran down behind the card under it, and seemed to leave from that one). Out of the
  // card, along, across, along and into the other card: the first run's end and the third run are tried at the
  // edges of the cards beyond, and a few steps out.
  if (best?.hits > 0) {
    const steps = (from, axis, dir, at) => [...[3, 4.5, 6].map(k => at + dir * k * OUT), ...beyond(axis, dir, at, at).filter(e => Math.abs(e - at) >= 3 * OUT).slice(0, 3)];
    for (const from of sidesOf(a, ports?.from, faceY.from).filter(faceSide)) for (const to of sidesOf(b, ports?.to, faceY.to).filter(intoFace)) {
      const s = from.p, end = [to.p[0] + to.n[0] * gapAt(to.n), to.p[1] + to.n[1] * gapAt(to.n)];
      const fromAcross = from.n[1] === 0, toAcross = to.n[1] === 0;
      if (fromAcross === toAcross) continue;
      for (const c1 of fromAcross ? steps(from, 0, from.n[0], s[0]) : steps(from, 1, from.n[1], s[1]))
        for (const c2 of toAcross ? steps(to, 0, to.n[0], end[0]) : steps(to, 1, to.n[1], end[1])) {
          const way = fromAcross ? [s, [c1, s[1]], [c1, c2], [end[0], c2], end] : [s, [s[0], c1], [c2, c1], [c2, end[1]], end];
          const points = way.filter((q, i) => i === 0 || Math.hypot(q[0] - way[i - 1][0], q[1] - way[i - 1][1]) > 0.5);
          if (points.length >= 3) consider(points, rounded(points), to, points.length - 2);
        }
    }
  }
  if (!best && !ports) curves();
  // through given ports and no way found: none (the caller keeps its own)
  if (!best && ports) return null;
  return best || { ...linkPath(a, b, gap), hits: 0 };
}

// The plan's links over a drawing the image model drew without them (image.linksByApp; 2026-11-13, 동혁: the model
// drew a link to the wrong card): an SVG over the picture, from card to card where the cards were found
// (image.layout), every line in navy, solid, with a head (a side card's and a person's too), a
// person's to the nearest few of their work. The lines run behind the cards (every card and face is cut out of them), so a line never
// covers a card's words. '' until the cards are found. Used by the page and by tools that draw a board to a file.
const escapeText = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const regionBox = (img, r) => ({ x: r.x * img.width, y: r.y * img.height, w: r.w * img.width, h: r.h * img.height });
// tally (optional): filled with how the lines came out: { lines, crossings, behind } (behind: pixels run behind
// cards and over marks, weighed), for linkTangle.
// img.showOwner: a person picked on the board (public/app.js): their lines to all their work, "나"'s too.
// 동혁's selection pass (the people's lines picked once by their crossings, so that a tick did not bring one in) is
// not taken: everyone's lines are drawn now (2026-11-15, 사용자), and a tick no longer lays the lines out again.
export function linkLayerSvg(img, plan, tally = null) {
  const found = img?.layout?.nodes || {};
  const showOwner = img?.showOwner || null;
  if (tally) Object.assign(tally, { lines: 0, crossings: 0, behind: 0, along: 0 });
  if (!img || !plan || !Object.keys(found).length) return '';
  const W = img.width, H = img.height, s = Math.max(W, H) / 1536;
  // a bundle of deadlines (img.bundles, as the picture was asked for) is one card: its lines' boxes together
  const bundleOf = new Map((img.bundles || []).flatMap(ids => ids.map(id => [id, ids])));
  // Every face drawn is a person's: the one found as the person and each further face with their name (a person drawn
  // by each piece of their work). Each is joined to the work nearest it (2026-11-15, 동혁: faces stood with no line).
  const personNodes = (plan.nodes || []).filter(n => (n.kind || n.type) === 'person');
  const faceBoxes = new Map(), facesOf = new Map();
  const overlaps = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 * Math.min(a.w, b.w) && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5 * Math.min(a.h, b.h);
  // a face's box takes in the name written right under it (a mark, image.layout.ink): a short line out of the face
  // ran down through the name (2026-11-15)
  const inkBoxes = (img.layout?.ink || []).map(r => regionBox(img, r));
  const withName = b => {
    const name = inkBoxes.find(m => m.y >= b.y + b.h - 6 && m.y - (b.y + b.h) < 0.4 * b.h && m.x + m.w / 2 > b.x && m.x + m.w / 2 < b.x + b.w && m.w < 1.6 * b.w && m.h < 0.5 * b.h);
    return name ? { x: Math.min(b.x, name.x), y: b.y, w: Math.max(b.x + b.w, name.x + name.w) - Math.min(b.x, name.x), h: name.y + name.h - b.y } : b;
  };
  for (const p of personNodes) {
    if (found[p.id]) faceBoxes.set(p.id, withName(regionBox(img, found[p.id])));
    const list = found[p.id] ? [[p.id, faceBoxes.get(p.id)]] : [];
    for (const f of img.layout?.faces || []) {
      if (f.name !== p.name && personOfFace(f.name, personNodes) !== p) continue;
      const b = withName(regionBox(img, f));
      if (list.some(([, o]) => overlaps(o, b))) continue;
      const key = list.length ? `${p.id}#${list.length}` : p.id;
      list.push([key, b]);
      faceBoxes.set(key, b);
    }
    facesOf.set(p.id, list);
  }
  const rawBox = id => faceBoxes.get(id) || (found[id] ? regionBox(img, found[id]) : null);
  const card = ids => { const bs = ids.map(rawBox).filter(Boolean); if (!bs.length) return null; const x = Math.min(...bs.map(b => b.x)) - 8 * s, y = Math.min(...bs.map(b => b.y)) - 8 * s; return { x, y, w: Math.max(...bs.map(b => b.x + b.w)) + 8 * s - x, h: Math.max(...bs.map(b => b.y + b.h)) + 8 * s - y }; };
  const box = id => (bundleOf.has(id) ? card(bundleOf.get(id)) : rawBox(id));
  const within = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
  // the goal drawn as the board's header (top right, as in the reference drawing) is what all the work leads to:
  // no line runs up to it (2026-11-13: lines to it crossed the whole board behind other cards)
  const goal = (plan.nodes || []).find(n => (n.kind || n.type) === 'goal');
  const header = goal && box(goal.id) && box(goal.id).y + box(goal.id).h < H * 0.22 ? goal.id : null;
  const center = b => [b.x + b.w / 2, b.y + b.h / 2];
  const nearestFace = (pid, other) => { const o = box(other), list = facesOf.get(pid) || []; if (!o || !list.length) return pid; const c = center(o); return list.slice().sort(([, p], [, q]) => Math.hypot(...center(p).map((v, i) => v - c[i])) - Math.hypot(...center(q).map((v, i) => v - c[i])))[0][0]; };
  const apart = new Set((plan.nodes || []).filter(n => partOf(n) && box(n.id) && !(box(partOf(n)) && within(box(n.id), box(partOf(n))))).map(n => n.id));
  const faceLinks = drawnLinks(plan, apart, showOwner).map(l => l.style !== 'person' ? l : facesOf.has(l.from) ? { ...l, from: nearestFace(l.from, l.to) } : facesOf.has(l.to) ? { ...l, to: nearestFace(l.to, l.from) } : l);
  // A face standing on the flow line between two pieces of work, right before the one the person does: the line
  // between the two goes into the face, and the person's own line goes on to the work (2026-11-16, 사용자: 얼굴은
  // 흐름선 위에 두어야 한다; P10: the line from each team's 작성 to its 컨펌 went round the professor's face between
  // them, under the cards in a U). The line keeps the plan link's id (a click still names that link).
  const onTheWay = (a, f, c) => {
    const [ax, ay] = center(a), [cx, cy] = center(c), [fx, fy] = center(f), len = (cx - ax) ** 2 + (cy - ay) ** 2;
    if (!len) return false;
    const t = ((fx - ax) * (cx - ax) + (fy - ay) * (cy - ay)) / len;
    if (t <= 0.1 || t >= 0.95) return false;
    const px = ax + t * (cx - ax), py = ay + t * (cy - ay);
    return Math.abs(fx - px) < 0.6 * f.w + 0.15 * Math.abs(cx - ax) && Math.abs(fy - py) < 0.6 * f.h && !within(f, a) && !within(f, c);
  };
  const vias = new Set();
  const throughFaces = faceLinks.map(l => {
    if (l.style !== 'flow' || !box(l.from) || !box(l.to)) return l;
    const via = faceLinks.find(p => p.style === 'person' && !p.handover && p.to === l.to && faceBoxes.has(p.from) && onTheWay(box(l.from), faceBoxes.get(p.from), box(l.to)));
    if (!via || faceLinks.some(o => o.from === l.from && o.to === via.from)) return l;
    vias.add(via);
    return { ...l, to: via.from, through: true };
  // the face's own line on to its work is part of the flow now: routed with the work's lines, before the side cards'
  // (2026-11-16, P10 copy: a share's line took the left of RIRO 작성 first, and the line from the face went round under)
  // so is the line on from a person a piece of work is handed to (배포 → 김건우 → RIRO 작성)
  }).map(l => (vias.has(l) || (l.style === 'person' && !l.handover && faceLinks.some(h => h.handover && h.to === l.from)) ? { ...l, onFlow: true } : l));
  const allLinks = throughFaces.filter(l => box(l.from) && box(l.to) && l.from !== header && l.to !== header && !(bundleOf.has(l.from) && bundleOf.get(l.from) === bundleOf.get(l.to)) && !within(box(l.from), box(l.to)) && !within(box(l.to), box(l.from)));
  // The image model's own lines, kept and traced (lib/model-lines.mjs: image.modelLines, the plan links they draw in
  // image.modelLinks): the app draws them, and its own lines only where the flow from work to work is broken, the links
  // the model did not draw (2026-11-18, 사용자: 자홍색 선을 트레이싱해서 옮기고, 틀린 선만 지우고, 흐름이 끊긴 경우에만 그걸
  // 잇는 선을 그린다). A flow through a face keeps the face's line on to its work.
  const modelLines = Array.isArray(img.modelLines) ? img.modelLines : [], byModel = new Set(img.modelLinks || []);
  const broken = l => l.style === 'flow' && !byModel.has(l.id);
  // and a hop of a link the model drew that its traced lines did not join (image.modelGaps: a line too short to trace)
  const gaps = (img.modelGaps || []).filter(([a, b]) => box(a) && box(b)).map(([a, b]) => allLinks.find(l => (l.from === a && l.to === b) || (l.from === b && l.to === a)) || { id: `gap:${a}>${b}`, from: a, to: b, style: 'flow', head: true });
  // and a person no kept line of the model's reaches: joined by the app to their nearest card, one short line (2026-11-20,
  // 사용자, P00: 사람 얼굴이 화살표 없이 떠 있어서 누구 일인지 알 수 없음; one line only, 11/18: 정말 필요한 경우만 사람이랑
  // 연결해). Not the memos: the model sets them by their cards or in a list on purpose, and lines to every one of them
  // made 86 recorded drawings busier (P15: four questions joined one to the next). Only for model lines that know their
  // cards (lib/model-lines.mjs from/to, from 11/20): an older drawing's lines do not say whom they reach.
  const ends = modelLines.some(m => m.from || m.to) ? new Set(modelLines.flatMap(m => [m.from, m.to]).filter(Boolean)) : null;
  const offFlow = l => l.style === 'person' || l.style === 'side';
  const isPerson = id => (plan.nodes || []).some(n => n.id === id && (n.kind || n.type) === 'person');
  const span = l => { const a = box(l.from), b = box(l.to); return Math.hypot(Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w), 0), Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h), 0)); };
  const loners = !ends ? [] : [...new Set(allLinks.filter(offFlow).flatMap(l => [l.from, l.to]))]
    .filter(id => isPerson(id) && !ends.has(id) && allLinks.filter(l => l.from === id || l.to === id).every(offFlow))
    .map(id => allLinks.filter(l => offFlow(l) && (l.from === id || l.to === id) && !(isPerson(l.from) && isPerson(l.to))).sort((a, b) => span(a) - span(b))[0])
    // a short line only: a card the model put far off is left as it stands (P00, P18 drawing 18: a person's line to a
    // card across the board ran over the other lines, busier than the face alone), and no line from person to person
    .filter(l => l && span(l) <= 0.12 * Math.max(W, H));
  const links = !modelLines.length ? allLinks : [...new Set([...allLinks.filter(l => broken(l) || (l.onFlow && allLinks.some(f => f.through && broken(f) && f.to === l.from))), ...gaps, ...loners])];
  // no regions: the dashed groups are gone (2026-11-14, 동혁: "점선 영역 묶기 관련 기능 다 없애줘")
  const regions = [];
  if (!links.length && !regions.length && !modelLines.length) return '';
  // a group's box (with cards inside it) is not cut out: only the cards in it
  const cards = [...new Map(Object.keys(found).map(id => [bundleOf.has(id) ? bundleOf.get(id)[0] : id, id])).values()];
  const leaves = cards.filter(id => !cards.some(o => o !== id && within(box(o), box(id))));
  const cut = 4 * s, head = 15 * s;   // the head grew with the line (13 with a line of 2.2)
  const people = new Set([...personNodes.map(n => n.id), ...faceBoxes.keys()]);
  const boxes = [...leaves.map(id => [id, box(id), people.has(id) ? 1 : 3]), ...(img.layout?.faces || []).map((f, i) => [`face-${i}`, regionBox(img, f), 1])].filter(([, b]) => b);
  // A person's name under the face is often wider than the face ("우상영 연구원 (HUBO Lab)"), and the box found for the
  // person is about the face's width: lines ran over the ends of the name (2026-11-15, 사용자: 사람 이름표를 화살표가
  // 가린다). The lower part of each face's box, where the name is, is kept off and cut out wider, the face's own lines
  // excepted.
  const nameOf = id => `name:${id}`;
  // The name is the part of the person's box under the face drawn in it, a little wider than the box (with no face
  // found in it, the box's lower part). It was the lower 45% of the box widened to 1.6 times: the box already holds a
  // long name ("나 (SketchLab 총괄 실무자)"), so 440px were cut out of the lines and a line passing beside the name was
  // hidden, its head left alone by the face (2026-11-16, P11; 4 lines in 8 drawings that day).
  const rawFaces = (img.layout?.faces || []).map(f => regionBox(img, f));
  // the middle of the face circle in a person's box (null: not a person, or no face found in the box)
  const faceYOf = id => { if (!people.has(id)) return null; const b = box(id); if (!b) return null; const f = rawFaces.find(r => overlaps(r, b) && Math.abs(r.y - b.y) < 0.25 * b.h); return f ? f.y + f.h / 2 : null; };
  for (const id of people) {
    const b = box(id);
    if (!b) continue;
    const f = rawFaces.find(r => overlaps(r, b) && Math.abs(r.y - b.y) < 0.25 * b.h && r.y + r.h < b.y + b.h - 4 * s);
    const top = f ? f.y + f.h : b.y + 0.62 * b.h, pad = Math.max(6 * s, 0.12 * b.w);
    boxes.push([nameOf(id), { x: b.x - pad, y: top, w: b.w + 2 * pad, h: b.y + b.h - top + 2 * s }, 2]);
  }
  // the title, the headings, an unfound face (image.layout.ink, lib/picture-ink.mjs): kept off, not cut out
  const marks = (img.layout?.ink || []).map(r => ({ ...regionBox(img, r), weight: 2 }));
  const holes = boxes.map(([, b]) => `<rect x="${b.x - cut}" y="${b.y - cut}" width="${b.w + 2 * cut}" height="${b.h + 2 * cut}" rx="${12 * s}" fill="black"/>`).join('');
  // One look for every line, solid, with a head (2026-11-14, 동혁: three looks were three rules to learn; a card's
  // own icon or face already says what it is, and an item still to be confirmed is a memo card with a "?").
  // a little thicker than the 2.2 it was, not much (2026-11-16, 사용자: 화살표 선이 좀 굵어지면 좋겠어, 너무 굵게는 말고)
  const LOOK = { stroke: '#34446e', width: 3 };
  // Every person's line is drawn (drawnLinks: "나" has one). The caps of 2026-11-14/15 (the nearest three, none across
  // the board, none crossing another line) are not brought back with the tags: everyone who takes part keeps an arrow.
  const lines = [], heads = [], hits = [], taken = [], drawn = [];
  // the work's lines first, then the side cards', then the people's; short ones first, so the long ones go round them
  const rank = { flow: 0, side: 1, person: 2 }, reach = l => Math.hypot(box(l.from).x - box(l.to).x, box(l.from).y - box(l.to).y);
  const rankOf = l => (l.onFlow ? rank.flow : rank[l.style]);
  links.sort((p, q) => rankOf(p) - rankOf(q) || reach(p) - reach(q));
  // The lines keep off the work's tags (2026-11-16, 사용자: 할 일의 꼬리표는 다 남겨 둔다; gaps.js cardTags) and the
  // 바뀜/새로 dot in a card's top right corner. A tag sits on the card's top border, right of center, or under its bottom
  // border when a face stands over the card's top right (public/app.js renderGapMarks); its size follows the picture.
  const pic = Math.min(2.2, Math.max(1.2, (1.5 * (W / (img.spread || 1))) / 1536));
  const tags = img.gapTexts ? new Map() : cardTags(plan, [], img);
  const faceList = [...people].map(id => box(id)).filter(Boolean);
  const keepOff = [];
  for (const [id] of boxes) {
    const b = box(id);
    if (!b || people.has(id)) continue;
    const list = tags.get(id) || [];
    if (list.length) {
      // as public/app.js: at the card's right end or centred on it (tagBlock), under the card or over it (tagsGoUnder)
      const block = tagBlock(list.map(x => `${x.field}: ${x.value}`), b.w, pic);
      const under = tagsGoUnder(id, b, faceList, plan.links, box);
      keepOff.push({ x: (block.center ? b.x + b.w / 2 - block.w / 2 : b.x + b.w - 12 * pic - block.w) - 6 * s, y: under ? b.y + b.h - 3 * s : b.y - block.h - 4 * pic, w: block.w + 12 * s, h: block.h + 4 * pic + 10 * s });
    }
    // 바뀜/새로: only on the cards that carry one (img.changedIds, given by the page); kept off every card's bottom
    // center, a short straight arrow up into a card was bent aside (2026-11-14)
    if (!img.changedIds?.includes?.(id)) continue;
    // a dot in the card's top right corner, at the picture's size (public/styles.css .change-anchor)
    const cw = 20 * pic;
    keepOff.push({ x: b.x + b.w - cw * 0.7, y: b.y - cw * 0.3, w: cw, h: cw });
  }
  // The way down from a face to the card under it is kept for the person's arrow: the work's lines are routed first,
  // and one leaving the card's top took the place, so "나"'s arrow went out of the face's side and round the board,
  // under the tags (2026-11-16, 사용자: 사람 옆 화살표가 가려진다, 특히 '나'에게서 나가는 화살표). Other lines pass
  // that lane as they would a card.
  const lanes = links.filter(l => l.style === 'person' && !l.handover && people.has(l.from) && box(l.from) && box(l.to)).flatMap(l => {
    const f = box(l.from), c = box(l.to), x = Math.max(f.x, c.x), w = Math.min(f.x + f.w, c.x + c.w) - x, y = f.y + f.h, h = c.y - y;
    return w > 0 && h > 0 ? [{ x: x + w * 0.15, y, w: w * 0.7, h: h + 4 * s, weight: 3, from: l.from, to: l.to }] : [];
  });
  const route = (l, taken, drawn, at = null, ports = null) => {
    const lanesFor = l.style === 'person' ? [] : lanes;
    // the cards it must not run behind: every other card and face, a little larger
    const own = b => [box(l.from), box(l.to)].some(e => within(e, b) || within(b, e));
    // a card it ran behind would seem to be joined, so passing behind a card weighs more than behind a face
    const others = boxes.filter(([id, b]) => id !== l.from && id !== l.to && id !== nameOf(l.from) && id !== nameOf(l.to) && !own(b)).map(([, b, weight]) => ({ x: b.x - cut, y: b.y - cut, w: b.w + 2 * cut, h: b.h + 2 * cut, weight }));
    return routeLink(box(l.from), box(l.to), [...others, ...marks, ...lanesFor], cut + 2 * s, { w: W, h: H }, { taken, drawn, at, keepOff, ports, fromFace: people.has(l.from), toFace: people.has(l.to), headRoom: head * 2.2, faceY: { from: faceYOf(l.from), to: faceYOf(l.to) } });
  };
  const routes = [];
  // A face touching its card leaves no room for even a short arrow: the drawing is asked to leave one (lib/raster-
  // prompt.mjs). A face a little apart gets a short arrow with a smaller head (below): the face sitting right at its
  // card had no line before, and that it took part did not show (2026-11-15, 사용자).
  const roomBetween = (a, b) => Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w), a.y - (b.y + b.h), b.y - (a.y + a.h));
  // A side card (drawnLinks) keeps one line, its nearest, and only a short one: it is asked to stand right by the work
  // it is for, and its lines across the board were most of the tangle (2026-11-15, 사용자: 정보·메모 카드는 관련 카드
  // 옆에 붙이고 짧을 때만 선 하나).
  const planBoard = showsGaps(plan.boardStage), nodeById = new Map((plan.nodes || []).map(n => [n.id, n]));
  const infoEnds = l => [l.from, l.to].filter(id => !WORK_KINDS.has(kindOf(nodeById.get(id))));
  const sideHas = new Set(), far = 0.3 * Math.max(W, H);
  for (const l of links) {
    if (l.style === 'person' && roomBetween(box(l.from), box(l.to)) < 6 * s) continue;
    const p = route(l, routes.map(r => r.p.end), routes.filter(r => r.p.points).map(r => polyline(r.p.points)));
    if (l.style === 'side' && planBoard) {
      const ends = infoEnds(l);
      // information going into a piece of work (a team's share into its 작성) keeps that one arrow however far it is:
      // drawn far away, the share had no line at all (2026-11-16, 사용자: 관련 업무로 들어가는 화살표가 표시되어 있게;
      // P10, HUBO's share at the top right). A memo or a question still gets a short line only.
      const feeds = ends.length === 1 && ends[0] === l.from && kindOf(nodeById.get(l.from)) === 'item' && WORK_KINDS.has(kindOf(nodeById.get(l.to)));
      if ((!feeds && (p.length > far || (p.crossed || 0) > 1)) || (ends.length && ends.every(id => sideHas.has(id)))) continue;
      ends.forEach(id => sideHas.add(id));
    }
    routes.push({ l, p });
  }
  // Two lines into the same card that cross on their way in had their ends the wrong way round: the first drawn took
  // its place on the card before it knew where the other would come from (2026-11-14, 동혁: a line from the left came
  // into a card's top right, over the line coming straight down into its top left). Drawn the other way round, each
  // takes the place on its own side; kept when they no longer cross.
  // any crossing but at the card they share (the general count leaves out crossings near a line's ends, and here a
  // line from a face crossed the other just below the face)
  const crossPair = (a, b) => {
    const A = a.p.points, B = b.p.points;
    if (!A || !B) return false;
    for (let i = 1; i < A.length; i++) for (let j = 1; j < B.length; j++) {
      const [p, q, r, e] = [A[i - 1], A[i], B[j - 1], B[j]];
      const den = (q[0] - p[0]) * (e[1] - r[1]) - (q[1] - p[1]) * (e[0] - r[0]);
      if (!den) continue;
      const u = ((r[0] - p[0]) * (e[1] - r[1]) - (r[1] - p[1]) * (e[0] - r[0])) / den, v = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / den;
      if (u <= 0 || u >= 1 || v <= 0 || v >= 1) continue;
      const x = [p[0] + u * (q[0] - p[0]), p[1] + u * (q[1] - p[1])];
      if (Math.hypot(x[0] - A.at(-1)[0], x[1] - A.at(-1)[1]) > 4 && Math.hypot(x[0] - B.at(-1)[0], x[1] - B.at(-1)[1]) > 4) return true;
    }
    return false;
  };
  for (let i = 0; i < routes.length; i++) for (let j = i + 1; j < routes.length; j++) {
    const a = routes[i], b = routes[j];
    if (a.l.to !== b.l.to || !crossPair(a, b)) continue;
    const rest = routes.filter(r => r !== a && r !== b), taken = rest.map(r => r.p.end), drawn = rest.filter(r => r.p.points).map(r => polyline(r.p.points));
    const near = [0.1, 0.25, 0.5, 0.75, 0.9];
    const pb = route(b.l, taken, drawn, near);
    const pa = route(a.l, [...taken, pb.end], pb.points ? [...drawn, polyline(pb.points)] : drawn, near);
    const na = { l: a.l, p: pa }, nb = { l: b.l, p: pb };
    // and not by a much longer way round (2026-11-15: a straight arrow went down and round into the card's bottom)
    const longer = pa.length > 1.2 * a.p.length + 40 * s || pb.length > 1.2 * b.p.length + 40 * s;
    if (!longer && !crossPair(na, nb) && (pa.crossed || 0) + (pb.crossed || 0) <= (a.p.crossed || 0) + (b.p.crossed || 0) + 1) { routes[i] = na; routes[j] = nb; }
  }
  // Ends spread evenly along a side (2026-11-14, 동혁: one line leaves or comes in at the middle of a side, several
  // at even places along it, in the order of where they come from; lines bunched at one corner looked ugly). The
  // sides the lines were routed to are kept; each line is routed again through its places, and kept when it is no
  // worse for it.
  const sideOf = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1]; return Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dy) || 1]; };
  // a head with another line right beside it counts as a crossing (2026-11-15, 동혁)
  const close = (cut + 2 * s) * 3;
  // two heads at one place (bundled) count too, twice over
  const grazes = (A, B) => { const e = A.at(-1), d = Math.hypot(B.at(-1)[0] - e[0], B.at(-1)[1] - e[1]); if (d < close * 1.6) return 1; return B.some((p, i) => i && segmentDistance(e, B[i - 1], p) < close) ? 1 : 0; };
  const total = list => { let n = 0, al = 0; for (let x = 0; x < list.length; x++) { al += list[x].p.along || 0; for (let y = x + 1; y < list.length; y++) if (list[x].p.points && list[y].p.points) n += crossings(list[x].p.points, [polyline(list[y].p.points)]) + grazes(list[x].p.points, list[y].p.points) + grazes(list[y].p.points, list[x].p.points); } return n * 1000 + al; };
  // one pass: the places on each side from the lines as they are, ordered by `toward` (where each line heads), and
  // every line routed again through its places (unless that runs it behind a card)
  const evenPass = (base, toward) => {
    const groups = new Map();
    base.forEach((r, i) => {
      const pts = r.p.points;
      if (!pts || pts.length < 2) return;
      const add = (id, n, end, q) => { const key = `${id}|${n}`; if (!groups.has(key)) groups.set(key, []); groups.get(key).push({ i, end, n, along: n[0] ? q[1] : q[0] }); };
      add(r.l.from, sideOf(pts[0], pts[1]), 'from', toward(pts, 'from'));
      add(r.l.to, [-r.p.dir[0], -r.p.dir[1]], 'to', toward(pts, 'to'));
    });
    const ports = base.map(() => ({}));
    for (const list of groups.values()) {
      list.sort((p, q) => p.along - q.along);
      list.forEach((e, k) => { ports[e.i][e.end] = { n: e.n, t: (k + 1) / (list.length + 1) }; });
    }
    // Two cards facing each other are joined by a straight line (2026-11-14, 동혁: a note under a card went up with
    // a jog to the card's even place): the end on the side with more ends keeps its place, and the other end goes
    // right across from it when that falls on its side.
    base.forEach((r, i) => {
      const pf = ports[i].from, pt = ports[i].to;
      if (!pf || !pt || pf.n[0] !== -pt.n[0] || pf.n[1] !== -pt.n[1]) return;
      const A = box(r.l.from), B = box(r.l.to), across = pf.n[0] !== 0;
      const size = (id, n) => groups.get(`${id}|${n}`)?.length || 1;
      const place = (fix, fixBox, move, moveBox) => {
        const c = across ? fixBox.y + fixBox.h * fix.t : fixBox.x + fixBox.w * fix.t;
        const [lo, len] = across ? [moveBox.y, moveBox.h] : [moveBox.x, moveBox.w];
        return c > lo + 8 * s && c < lo + len - 8 * s ? (c - lo) / len : null;
      };
      // a face alone on its side keeps its middle (2026-11-15, 동혁: a face is small, and a line leaving it off
      // center looked wrong): the card's end goes right under it, when that keeps the order of the card's ends
      const faceEnd = [[r.l.from, pf, A, r.l.to, pt, B], [r.l.to, pt, B, r.l.from, pf, A]].find(([id, p, , other, q]) =>
        people.has(id) && !people.has(other) && size(id, p.n) === 1);
      if (faceEnd) {
        const [, p, PB, other, q, QB] = faceEnd;
        // (the face's own middle, across: the person's box holds the name under it)
        const fy = across ? faceYOf(faceEnd[0]) : null, pt0 = fy != null ? (fy - PB.y) / PB.h : 0.5;
        const t = place({ t: pt0 }, PB, q, QB);
        const mates = (groups.get(`${other}|${q.n}`) || []).filter(e => e.i !== i).map(e => ports[e.i][e.end].t);
        if (t != null && mates.every(m => (m < q.t) === (m < t) && Math.abs(m - t) > 0.08)) { p.t = pt0; q.t = t; return; }
      }
      // one line on each of the two facing sides: straight, at the middle of where the cards overlap, not at the middle
      // of each side (2026-11-16, P10 copy: HUBO's 컨펌 into the taller 마감 card bent down to its side's middle)
      if (size(r.l.from, pf.n) === 1 && size(r.l.to, pt.n) === 1) {
        const [lo, hi] = across ? [Math.max(A.y, B.y), Math.min(A.y + A.h, B.y + B.h)] : [Math.max(A.x, B.x), Math.min(A.x + A.w, B.x + B.w)];
        if (hi - lo >= 16 * s) {
          const fy = across ? [faceYOf(r.l.from), faceYOf(r.l.to)].find(v => v != null && v > lo + 6 * s && v < hi - 6 * s) : null;
          const mid = fy ?? (lo + hi) / 2, t = bx => (across ? (mid - bx.y) / bx.h : (mid - bx.x) / bx.w);
          pf.t = t(A); pt.t = t(B); return;
        }
      }
      const [fix, fixBox, move, moveBox] = size(r.l.to, pt.n) >= size(r.l.from, pf.n) ? [pt, B, pf, A] : [pf, A, pt, B];
      const t = place(fix, fixBox, move, moveBox);
      if (t != null) move.t = t;
    });
    // A row of cards joined left to right by one line between each two (one end on each of those sides): one height for
    // the whole row, within every card of it, at a face's middle when a face stands in it, so the row's arrows read as
    // one line (2026-11-16, 사용자: 업무 노드 전체 열 화살표 y축 위치도 가운데 와서 선이 한 줄로 보이게). Where a card does not
    // reach that height, the row goes on at a new one.
    const one = (id, n) => (groups.get(`${id}|${n}`)?.length || 0) === 1;
    const rowPairs = base.map((r, i) => {
      const pf = ports[i].from, pt = ports[i].to;
      if (!pf || !pt || pf.n[1] !== 0 || pt.n[1] !== 0 || pf.n[0] !== -pt.n[0] || !one(r.l.from, pf.n) || !one(r.l.to, pt.n)) return null;
      const [left, right] = pf.n[0] > 0 ? [r.l.from, r.l.to] : [r.l.to, r.l.from];
      return { i, left, right };
    }).filter(Boolean);
    const fromLeft = new Map(rowPairs.map(q => [q.left, q])), isRight = new Set(rowPairs.map(q => q.right));
    const span = id => { const b = box(id); return [b.y + 8 * s, b.y + b.h - 8 * s]; };
    for (const start of rowPairs.filter(q => !isRight.has(q.left))) {
      let seg = [], lo = -Infinity, hi = Infinity;
      const flush = () => {
        if (seg.length && hi - lo >= 4 * s) {
          const y = [seg[0].left, ...seg.map(q => q.right)].map(faceYOf).find(v => v != null && v > lo && v < hi) ?? (lo + hi) / 2;
          for (const q of seg) { const r = base[q.i], A = box(r.l.from), B = box(r.l.to); ports[q.i].from.t = (y - A.y) / A.h; ports[q.i].to.t = (y - B.y) / B.h; }
        }
        seg = []; lo = -Infinity; hi = Infinity;
      };
      for (let q = start, n = 0; q && n < 60; q = fromLeft.get(q.right), n++) {
        const ids = seg.length ? [q.right] : [q.left, q.right];
        const nlo = Math.max(lo, ...ids.map(id => span(id)[0])), nhi = Math.min(hi, ...ids.map(id => span(id)[1]));
        if (nhi - nlo < 4 * s && seg.length) { flush(); [lo, hi] = [Math.max(span(q.left)[0], span(q.right)[0]), Math.min(span(q.left)[1], span(q.right)[1])]; seg.push(q); continue; }
        lo = nlo; hi = nhi; seg.push(q);
      }
      flush();
    }
    // a line goes through its places when the whole picture has no more crossings for it (2026-11-14, 동혁: fewer
    // crossings before even places), and none runs behind a card
    const out = base.slice();
    let score = total(out);
    for (let i = 0; i < out.length; i++) {
      const r = out[i], others = out.filter((_, k) => k !== i);
      const p = route(r.l, others.map(x => x.p.end), others.filter(x => x.p.points).map(x => polyline(x.p.points)), null, ports[i]);
      if (!p || (p.hits || 0) > (r.p.hits || 0)) continue;
      // nor a much longer way round for its places (2026-11-15: a straight arrow went down and round into a bottom)
      if (p.length > 1.2 * r.p.length + 40 * s) continue;
      const trial = out.slice(); trial[i] = { l: r.l, p };
      const next = total(trial);
      if (next <= score + 4) { out.splice(0, out.length, ...trial); score = Math.min(score, next); }
    }
    return out;
  };
  // ordered first by where each line's other end is, then again by where it turns once routed through its places;
  // the pass with fewer crossings is kept
  const byEnd = evenPass(routes, (pts, end) => (end === 'from' ? pts.at(-1) : pts[0]));
  const byTurn = evenPass(byEnd, (pts, end) => (end === 'from' ? pts[2] || pts.at(-1) : pts.length > 2 ? pts.at(-3) : pts[0]));
  routes.splice(0, routes.length, ...(total(byTurn) < total(byEnd) ? byTurn : byEnd));
  for (const { l, p } of routes) {
    const look = LOOK;
    // how much of the line runs where a name is cut out of the lines (hidden; 2026-11-16, 사용자: 사람 이름 때문에 화살표가 잘림)
    const underName = tally ? (() => { let n = 0; const pts = p.points || [], names = boxes.filter(([k]) => String(k).startsWith('name:')).map(([, b]) => b);
      for (let k = 1; k < pts.length; k++) { const [x0, y0] = pts[k - 1], [x1, y1] = pts[k], len = Math.hypot(x1 - x0, y1 - y0), m = Math.max(1, Math.ceil(len / 4));
        for (let j = 1; j <= m; j++) { const q = [x0 + ((x1 - x0) * j) / m, y0 + ((y1 - y0) * j) / m]; if (names.some(b => q[0] > b.x - cut && q[0] < b.x + b.w + cut && q[1] > b.y - cut && q[1] < b.y + b.h + cut)) n += len / m; } }
      return Math.round(n); })() : 0;
    if (tally?.detail) tally.detail.push({ from: l.from, to: l.to, style: l.style, hits: p.hits, crossed: p.crossed, points: p.points, d: p.d, underName });
    // a line with too little room between its cards: its head fills it, and the arrow looks squashed (2026-11-14, 동혁)
    const cramped = l.head && p.length < head * 2.6;
    if (tally) { tally.lines++; tally.crossings += p.crossed || 0; tally.behind += p.hits || 0; tally.along += p.along || 0; tally.cramped = (tally.cramped || 0) + (cramped ? 1 : 0); tally.underName = (tally.underName || 0) + underName; tally.cutLines = (tally.cutLines || 0) + (underName > 6 * s ? 1 : 0); }
    // a line with a head stops inside the head's base: its round end showed past a blunt tip
    // a short line (a face right by its card) has a smaller head, so the arrow still shows between them
    const hd = Math.min(head, Math.max(5 * s, p.length / 2.6));
    const tail = l.head ? p.d.replace(/(-?[\d.]+),(-?[\d.]+)\s*$/, () => `${Math.round((p.end[0] - p.dir[0] * hd * 0.7) * 10) / 10},${Math.round((p.end[1] - p.dir[1] * hd * 0.7) * 10) / 10}`) : p.d;
    // data-link: the plan's link, so a click on the line adds it to the chat as a reference, as a card does
    // (2026-11-15, 동혁); a wide clear stroke over it is what the pointer finds (public/app.js)
    const linkId = escapeText(l.id);
    lines.push(`<path d="${tail}" fill="none" stroke="${look.stroke}" stroke-width="${look.width * s}" stroke-linecap="round"${look.dash ? ` stroke-dasharray="${look.dash}"` : ''} data-link="${linkId}"/>`);
    hits.push(`<path class="pl-hit" data-link="${linkId}" d="${p.d}" fill="transparent" stroke="transparent" stroke-width="${16 * s}"/>`);
    if (!l.head) continue;
    const [ex, ey] = p.end, [dx, dy] = p.dir, bx = ex - dx * hd, by = ey - dy * hd, w = hd * 0.36;
    // a sharp head: long and narrow (it was as wide as long, and read as a blunt wedge), mitred at its point
    heads.push(`<path d="M${ex},${ey} L${bx - dy * w},${by + dx * w} L${bx + dy * w},${by - dx * w} Z" fill="${look.stroke}" stroke="none" data-link="${linkId}"/>`);
  }
  // the model's lines, drawn as the app's own (its look, a head where the model drew one); not lines of the plan one by one,
  // so they are not picked by a click. Not cut where a name might be: the model drew them clear of its own text, and the
  // guess at a name with no face found (62% down the person's box) cut a short line into 최인선 in two (improve test
  // server, drawing 1)
  const modelPaths = [];
  modelLines.forEach(m => {
    let pts = (m.pts || []).map(([x, y]) => [x * W, y * H]);
    if (pts.length < 2) return;
    const shape = p => (m.curve ? smoothPath(p) : rounded(p, 10 * s));
    let ends = pts;
    if (m.head) {
      const [a, b] = [pts.at(-2), pts.at(-1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      const total = pts.slice(1).reduce((t, p, i) => t + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0), hd = Math.min(head, Math.max(5 * s, total / 2.6));
      const tip = [b[0] - u[0] * 4 * s, b[1] - u[1] * 4 * s], bx = tip[0] - u[0] * hd, by = tip[1] - u[1] * hd, w = hd * 0.36;
      heads.push(`<path class="pl-model" d="M${r1(tip[0])},${r1(tip[1])} L${r1(bx - u[1] * w)},${r1(by + u[0] * w)} L${r1(bx + u[1] * w)},${r1(by - u[0] * w)} Z" fill="${LOOK.stroke}" stroke="none"/>`);
      ends = [...pts.slice(0, -1), tip];
      pts = [...pts.slice(0, -1), [tip[0] - u[0] * hd * 0.7, tip[1] - u[1] * hd * 0.7]];
    }
    modelPaths.push(`<path class="pl-model" d="${shape(pts)}" fill="none" stroke="${LOOK.stroke}" stroke-width="${LOOK.width * s}" stroke-linecap="round" stroke-linejoin="round"/>`);
    if (tally) { tally.lines++; tally.detail?.push({ from: null, to: null, style: 'model', points: ends, head: !!m.head }); }
  });
  const regionSvg = regions.map(r => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${18 * s}" fill="none" stroke="#9aa6c2" stroke-width="${1.8 * s}" stroke-dasharray="${8 * s} ${6 * s}"/><rect x="${r.x + 8 * s}" y="${r.y + 6 * s}" width="${(r.name.length * 15 + 14) * s}" height="${22 * s}" rx="${6 * s}" fill="#ffffff" fill-opacity="0.9"/><text x="${r.x + 14 * s}" y="${r.y + 22 * s}" font-size="${16 * s}" font-weight="600" fill="#34446e" font-family="-apple-system, 'Apple SD Gothic Neo', sans-serif">${escapeText(r.name)}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${regionSvg}<defs><mask id="pl-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="white"/>${holes}</mask></defs><g mask="url(#pl-cut)">${lines.join('')}</g>${modelPaths.join('')}${heads.join('')}<g mask="url(#pl-cut)">${hits.join('')}</g></svg>`;
}

// How tangled the app's lines are over a picture with its cards at these places: { lines, crossings, behind }.
export function linkTangle(img, plan) { const tally = {}; linkLayerSvg(img, plan, tally); return tally; }
