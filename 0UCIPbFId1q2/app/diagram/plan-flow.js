// The board's third answer, "the order / the whole flow" (2026-11-27, the user: "업무 전체 흐름을 강조해서 보여줘 혹은 어떤
// 순서로 일해야해?"), computed from the plan like the other two (plan-lens.js nowSet, watchSet), never guessed: the same
// plan gives the same flow. From the night audit's prototype ($N/audit-lens/scripts/flow-proto.mjs), for boards of
// several bands (data.group: one main path per band, the bands in the order of their first date) and parallel rows
// (the professor's winter board: three students' rows, each its own path).
//   spines:   [{ band, ids }] the main path of each band: the longest chain of open work ending at the band's goal or
//             at its last open item (most work before it, then the latest date)
//   spine:    every spine's ids in that order (what the lens lights with numbers)
//   steps:    { id: n } on the spines, 1 … n along each path
//   branches: [{ ids, forks, joins }] open work off the paths, walked into chains, with the path item they fork off and
//             the one they join back into
//   handoffs: [{ from, person, to }] work handed to a person who does the next work with it (card-geometry.js handovers)
//   here:     the work to do now (nowSet), where the user stands on the path
// No DOM here.
import { cardKind, handovers } from './card-geometry.js?v=mx2h000w';
import { nowSet } from './plan-lens.js?v=mx2h000w';

const dayMs = s => (s ? Date.parse(`${String(s).slice(0, 10)}T00:00:00Z`) : null);
const WORK = ['task', 'milestone', 'deliverable', 'goal'];

export function flowSet(plan, { today } = {}) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n]));
  const kind = id => cardKind(nodes.get(id));
  const work = id => WORK.includes(kind(id));
  const links = (plan?.links || []).filter(l => nodes.has(l.from) && nodes.has(l.to) && l.from !== l.to);
  const steps = links.filter(l => work(l.from) && work(l.to)).map(l => [l.from, l.to]);
  const hand = handovers(plan), handoffs = [];
  for (const l of links) if (hand.has(l.id) && work(l.from) && work(hand.get(l.id))) { steps.push([l.from, hand.get(l.id)]); handoffs.push({ from: l.from, person: l.to, to: hand.get(l.id) }); }
  const inn = new Map(), out = new Map(), add = (m, k, v) => { const a = m.get(k) || m.set(k, []).get(k); if (!a.includes(v)) a.push(v); };
  for (const [a, b] of steps) { add(inn, b, a); add(out, a, b); }
  // finished: ticked, made, or a 일정 whose day has gone by; a 결과물 no work makes is already there (plan-lens.js)
  const finished = n => !!n?.done || n?.data?.status === 'done' || (['milestone', 'goal'].includes(cardKind(n)) && dayMs(n.date?.start) != null && dayMs(n.date.start) < dayMs(today));
  const given = id => kind(id) === 'deliverable' && !(inn.get(id) || []).length;
  const open = id => !finished(nodes.get(id)) && !given(id);
  const ids = [...nodes.keys()].filter(id => work(id) && ((inn.get(id) || []).length || (out.get(id) || []).length || kind(id) === 'goal'));
  // the open work left before an item, its own included when it is a 할 일 or a 결과물 to make (cycles cut by the memo)
  const memo = new Map(), load = id => { if (memo.has(id)) return memo.get(id); memo.set(id, 0); const own = open(id) && ['task', 'deliverable'].includes(kind(id)) ? 1 : 0; const v = own + Math.max(0, ...(inn.get(id) || []).filter(open).map(load)); memo.set(id, v); return v; };
  const date = id => dayMs(nodes.get(id)?.date?.start);
  const band = id => String(nodes.get(id)?.data?.group || '').trim();
  // the bands that hold work, in the order of their first date (a band with no date after those with one)
  const bands = [...new Set(ids.filter(id => kind(id) !== 'goal').map(band))];
  const first = b => Math.min(...ids.filter(id => band(id) === b).map(date).filter(v => v != null));
  bands.sort((a, b) => first(a) - first(b) || (Number.isFinite(first(a)) ? 0 : 1) - (Number.isFinite(first(b)) ? 0 : 1));
  const spines = [], onSpine = new Set();
  for (const b of bands) {
    const mine = id => band(id) === b || kind(id) === 'goal';
    // its end: a goal the band's work leads into, else its open item with no open work after it in the band, the one
    // with the most work before it, then the latest date
    const goal = ids.find(id => kind(id) === 'goal' && open(id) && (inn.get(id) || []).some(p => band(p) === b && open(p)));
    const sinks = ids.filter(id => band(id) === b && kind(id) !== 'goal' && open(id) && !(out.get(id) || []).some(y => open(y) && mine(y)));
    const end = goal || sinks.sort((x, y) => load(y) - load(x) || (date(y) ?? -Infinity) - (date(x) ?? -Infinity))[0];
    if (!end) continue;
    const path = [];
    for (let x = end, seen = new Set(); x && !seen.has(x) && !onSpine.has(x); ) {
      seen.add(x); path.unshift(x);
      const ps = (inn.get(x) || []).filter(p => open(p) && mine(p) && kind(p) !== 'goal');
      x = ps.sort((p, q) => load(q) - load(p) || (date(p) ?? Infinity) - (date(q) ?? Infinity))[0];
    }
    // (a path of one item with nothing before it is no order: a lone 일정 in a band of finished work)
    if (path.length < 2 && !(inn.get(end) || []).some(open) && bands.length > 1 && !['task', 'deliverable'].includes(kind(end))) continue;
    path.forEach(id => onSpine.add(id));
    spines.push({ band: b, ids: path });
  }
  // branches: open work off the paths, walked into chains; each says where it forks off and joins back
  const depth = new Map(), deep = id => { if (depth.has(id)) return depth.get(id); depth.set(id, 0); const v = Math.max(0, ...(inn.get(id) || []).map(p => deep(p) + 1)); depth.set(id, v); return v; };
  ids.forEach(deep);
  const off = ids.filter(id => open(id) && !onSpine.has(id) && kind(id) !== 'goal'), used = new Set(), branches = [];
  for (const s of off.sort((a, b) => depth.get(a) - depth.get(b) || (date(a) ?? Infinity) - (date(b) ?? Infinity))) {
    if (used.has(s)) continue;
    const chain = [];
    for (let x = s; x && !used.has(x) && !onSpine.has(x) && open(x) && kind(x) !== 'goal'; x = (out.get(x) || []).find(y => !used.has(y) && open(y) && !onSpine.has(y) && kind(y) !== 'goal') || null) { used.add(x); chain.push(x); }
    if (!chain.length) continue;
    const last = chain.at(-1);
    branches.push({ ids: chain, forks: (inn.get(chain[0]) || []).find(y => onSpine.has(y)) || null, joins: (out.get(last) || []).find(y => onSpine.has(y)) || null });
  }
  // One order for the whole board (2026-11-27 night, all four judges: the LoP board showed two 1s, one per band, and 일정
  // numbered as steps): the paths' work numbered 1 … n in one sequence that follows the links, across bands too; of the
  // work ready to go, first what the earliest day waits for (its own date or the first date after it), then the bands'
  // order, then the place along its path. A 일정 is a date anchor, never a step (docs/계획_문법.md: work leads to it).
  const spine = spines.flatMap(s => s.ids), stepOf = {};
  const bandAt = new Map(), posAt = new Map();
  spines.forEach((s, bi) => s.ids.forEach((id, i) => { bandAt.set(id, bi); posAt.set(id, i); }));
  const dueMemo = new Map(), due = id => { if (dueMemo.has(id)) return dueMemo.get(id); dueMemo.set(id, Infinity); const v = Math.min(date(id) ?? Infinity, ...(out.get(id) || []).map(due)); dueMemo.set(id, v); return v; };
  const reach = new Map(), after = id => { if (reach.has(id)) return reach.get(id); const r = new Set(); reach.set(id, r); for (const y of out.get(id) || []) { r.add(y); for (const z of after(y)) r.add(z); } return r; };
  // The side work is numbered too, in the same one sequence (2026-11-27, the user: "발표자료나 이런건 업무 순서에
  // 안들어가는게 불편해": 발표 자료 만들기 and 연구실 리허설, alongside the manuscript's path, stood with a thin outline and no
  // number). Of the work ready to go: first what the earliest day waits for, then the one with the most work still after
  // it (the longer way first), then the paths before the side work, then the place along it.
  const restMemo = new Map(), rest = id => { if (restMemo.has(id)) return restMemo.get(id); restMemo.set(id, 0); const v = (kind(id) === 'milestone' ? 0 : 1) + Math.max(0, ...(out.get(id) || []).filter(open).map(rest)); restMemo.set(id, v); return v; };
  const sideAt = new Map(); branches.forEach((b, bi) => b.ids.forEach((id, i) => { if (!sideAt.has(id)) sideAt.set(id, bi * 1000 + i); }));
  const rank = id => (bandAt.has(id) ? bandAt.get(id) * 1000 + posAt.get(id) : 1e6 + (sideAt.get(id) ?? 0));
  const left = new Set([...spine, ...branches.flatMap(b => b.ids)].filter(id => kind(id) !== 'milestone' && kind(id) !== 'goal'));
  for (let n = 1; left.size; n++) {
    const all = [...left], ready = all.filter(y => !all.some(x => x !== y && after(x).has(y) && !after(y).has(x)));
    const pick = (ready.length ? ready : all).sort((a, b) => (due(a) - due(b) || 0) || rest(b) - rest(a) || rank(a) - rank(b))[0];
    stepOf[pick] = n; left.delete(pick);
  }
  const lit = new Set([...spine, ...branches.flatMap(b => b.ids)]);
  return { spines, spine, steps: stepOf, branches, handoffs, anchors: [...lit].filter(id => kind(id) === 'milestone' || kind(id) === 'goal'), here: nowSet(plan, { today }).map(x => x.id) };
}

// The lens items for the flow answer, in the lens contract (2026-11-27 night, decided for the shared painter and the lens
// display variants alike; plan-lens.js lensContract): all the open work numbered 1 … n once for the whole board, the
// side work too (2026-11-27), a 일정 lit as a date anchor with no number (anchor); between is left only for work the
// sequence did not reach.
// -> [{ id, why: '', step: n | null, between, anchor }]
export function flowItems(flow) {
  const items = [], seen = new Set(), anchors = new Set(flow?.anchors || []);
  const item = (id, onPath) => anchors.has(id) ? { id, why: '', step: null, between: false, anchor: true }
    : flow.steps?.[id] ? { id, why: '', step: flow.steps[id], between: false, anchor: false } : { id, why: '', step: null, between: true, anchor: false };
  for (const s of flow?.spines || []) for (const id of s.ids) if (!seen.has(id)) { seen.add(id); items.push(item(id, true)); }
  for (const b of flow?.branches || []) for (const id of b.ids) if (!seen.has(id)) { seen.add(id); items.push(item(id, false)); }
  return items;
}
