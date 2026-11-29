// When arrows start to tangle, the system offers to split the plan at a node where every flow gathers: the part up
// to it stays as one canvas and the rest continues on a canvas below (the same as continuing a plan from there).
// Tangle = arrow crossings (not right next to a shared end) + arrows that run across most of the canvas.
// People are inputs: a split point is a node every non-person flow passes through, and a person who also joins
// something after it is drawn again on the lower canvas (as continuing a plan does).
import { normalizePlan, gatherNodes } from './plan-model.js?v=mx2h000w';
import { layoutPlan } from './layout.js?v=mx2h000w';

export const SPLIT_FROM = 6;        // tangle from which a split is offered
const SCREEN = { w: 1100, h: 700 };  // a typical board, for a layout comparable between candidates

const seg = (a, b, c, d) => {
  const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
  if (!den) return null;
  const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den, u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den;
  return t > 0 && t < 1 && u > 0 && u < 1 ? { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) } : null;
};

export function tangle(plan) {
  const s = layoutPlan(normalizePlan(plan), { chrome: false, screen: SCREEN });
  const E = s.edges.map(e => [e.at(0), ...e.pts, e.at(1)]);
  // long arrows: wider than 45% of the widest canvas
  let n = E.filter(P => Math.abs(P.at(-1).x - P[0].x) > s.width * 0.45).length;
  for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) {
    const A = E[i], B = E[j];
    for (let a = 0; a < A.length - 1; a++) for (let b = 0; b < B.length - 1; b++) {
      const x = seg(A[a], A[a + 1], B[b], B[b + 1]);
      if (x && ![A[0], A.at(-1), B[0], B.at(-1)].some(p => Math.hypot(p.x - x.x, p.y - x.y) < 40)) n++;
    }
  }
  return n;
}

// The gather node whose split leaves the fewest crossings, when the plan tangles and the split clearly helps
// (at least a third fewer). null otherwise.
// Also offered when one canvas runs much wider than the screen (WIDE_FROM screens): then the split that leaves the
// narrowest canvases (and the fewest crossings) is chosen.
export const WIDE_FROM = 2.2;
const widest = plan => { const s = layoutPlan(normalizePlan(plan), { chrome: false, screen: SCREEN }); return Math.max(...(s.bands?.length ? s.bands.map(b => b.width) : [s.width])) / SCREEN.w; };
export function splitSuggestion(input) {
  const plan = normalizePlan(input);
  const before = tangle(plan), wide = widest(plan);
  if (before < SPLIT_FROM && wide < WIDE_FROM) return null;
  let best = null;
  for (const id of splitPoints(plan)) {
    const q = { ...plan, commits: [...plan.commits, id] };
    const after = tangle(q), w = widest(q), score = after + w * 4;
    if (!best || score < best.score) best = { nodeId: id, name: plan.nodes.find(n => n.id === id).name, before, after, wide, w, score };
  }
  if (!best) return null;
  return best.after <= before * 2 / 3 || (wide >= WIDE_FROM && best.w <= wide * 2 / 3) ? best : null;
}

// Nodes every flow from a non-person start passes through on its way to the goal (people left out as inputs).
export function splitPoints(input) {
  const plan = normalizePlan(input);
  const people = new Set(plan.nodes.filter(n => n.type === 'person' && n.kind !== 'self').map(n => n.id));
  const pts = gatherNodes({ ...plan, nodes: plan.nodes.filter(n => !people.has(n.id)), links: plan.links.filter(l => !people.has(l.from) && !people.has(l.to)) });
  return [...pts].filter(id => !plan.commits.includes(id));
}

// A plan's shape, to remember that the user declined a split for it.
export const planShape = plan => normalizePlan(plan).nodes.map(n => n.id).sort().join(',') + '|' + normalizePlan(plan).links.length;
