// The plan grammar's checks in code (docs/계획_문법.md §4, 2026-11-26). What a plan leaves out is shown on the board
// as a question memo stuck on the card it is about; nothing is guessed or filled in by the app. No DOM here.
//   (R2, a deadline with no work before it, was dropped on 2026-11-26: the user found "앞에 할 일이 있나요?" no help)
//   R3 a result going straight into a deadline, or into another result: the work between is missing
//   R4 an arrow whose first card is dated after its second
//   R5 a task or result joined to no other work
// (R1, no arrow between two 일정, is card-geometry.js scheduleChain.)
import { cardKind, isGoal, scheduleChain } from './card-geometry.js';

const josa = (w, a, b) => { const c = String(w).charCodeAt(String(w).length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? a : b; };
const kindOf = n => n?.kind || n?.type;
const work = n => ['task', 'milestone', 'deliverable'].includes(cardKind(n));
const deadline = n => kindOf(n) === 'milestone';
const q = name => `'${String(name).length > 16 ? `${String(name).slice(0, 15)}…` : name}'`;

// -> [{ id, rule, host, text }] at most `max` (two on the board: only what helps now), the most pressing first (a wrong date, a missing hand-in, a deadline
// with nothing before it, then a loose card); one question a card
export function grammarQuestions(plan, { today = null, max = 2 } = {}) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n]));
  const links = (plan?.links || []).filter(l => nodes.has(l.from) && nodes.has(l.to) && l.from !== l.to);
  const out = [];
  const add = (rule, host, text) => { if (!out.some(x => x.host === host)) out.push({ id: `q:${rule}:${host}`, rule, host, text }); };
    // R4
  for (const l of links) {
    const a = nodes.get(l.from), b = nodes.get(l.to);
    if (work(a) && work(b) && !a.done && !b.done && !scheduleChain(l, nodes) && a.date?.start && b.date?.start && a.date.start > b.date.start) add('R4', b.id, `앞의 ${q(a.name)}보다 날짜가 빨라요. 맞나요?`);
  }
  // R3
  const into = new Map();
  for (const l of links) {
    const a = nodes.get(l.from), b = nodes.get(l.to);
    // (a result already made or received, done, is what the next step starts from; nothing is left to hand in, 2026-11-26:
    // the board asked how an already published paper would be handed in)
    if (cardKind(a) !== 'deliverable' || a.done || b.done) continue;
    if (deadline(b)) { if (!into.has(b.id)) into.set(b.id, []); into.get(b.id).push(a); }
    else if (cardKind(b) === 'deliverable') add('R3', b.id, `${q(a.name)}에서 여기까지 할 일이 있나요?`);
  }
  for (const [id, made] of into) {
    const names = made.slice(0, 3).map(n => q(n.name)).join('·') + (made.length > 3 ? ` 외 ${made.length - 3}개` : '');
    add('R3', id, `${names}${josa(names.replace(/'$/, ''), '은', '는')} 어떻게 내나요?`);
  }
  // R5
  for (const n of nodes.values()) {
    if (!['task', 'deliverable'].includes(cardKind(n)) || n.done) continue;
    const joined = links.some(l => (l.from === n.id && (work(nodes.get(l.to)) || isGoal(nodes.get(l.to)))) || (l.to === n.id && work(nodes.get(l.from))));
    if (!joined) add('R5', n.id, '어떤 일과 이어지나요?');
  }
  return out.slice(0, max);
}

// the plan with each question as a memo joined to its card (data.asked: made by the app, not in the plan)
export function withQuestions(plan, opts = {}) {
  const asked = grammarQuestions(plan, opts);
  if (!asked.length) return plan;
  return {
    ...plan,
    nodes: [...(plan.nodes || []), ...asked.map(a => ({ id: a.id, kind: 'question', name: a.text, data: { status: 'open', asked: a.rule } }))],
    links: [...(plan.links || []), ...asked.map(a => ({ id: `${a.id}:on`, from: a.id, to: a.host }))],
  };
}

// An arrow means "the earlier one must finish first", so a way round (A → B → A) cannot be a plan: two items that help
// each other were drawn as arrows both ways (2026-11-26: 관련연구 수정 ⇄ Library of Papers 개발, a "synergy"). The
// plan agent's links that close a loop are dropped (its own links only; one the user drew by hand stays): of two
// arrows both ways, the one against the dates goes, else the later one. -> the ids dropped
export function breakLoops(document) {
  const nodes = new Map((document?.nodes || []).map(n => [n.id, n]));
  const links = document?.links || [];
  const byHand = l => l.data?.byUser || /^u\d+$/.test(l.id);
  const flow = l => nodes.has(l.from) && nodes.has(l.to) && l.from !== l.to && !['person', 'memo'].includes(cardKind(nodes.get(l.from))) && !['person', 'memo'].includes(cardKind(nodes.get(l.to)));
  const day = id => nodes.get(id)?.date?.start || null;
  const dropped = new Set();
  // two arrows both ways
  for (const l of links) {
    if (!flow(l) || dropped.has(l.id)) continue;
    const back = links.find(x => x !== l && x.from === l.to && x.to === l.from && !dropped.has(x.id));
    if (!back) continue;
    const against = x => day(x.from) && day(x.to) && day(x.from) > day(x.to);
    const cut = [l, back].filter(x => !byHand(x));
    if (!cut.length) continue;
    const pick = cut.find(against) || (cut.length === 2 ? back : cut[0]);
    dropped.add(pick.id);
  }
  // longer ways round: drop the agent's link that closes each one (a back edge of a depth-first walk)
  const out = new Map();
  for (const l of links) if (flow(l) && !dropped.has(l.id)) { if (!out.has(l.from)) out.set(l.from, []); out.get(l.from).push(l); }
  const state = new Map();
  const walk = id => {
    state.set(id, 1);
    for (const l of out.get(id) || []) {
      if (dropped.has(l.id)) continue;
      const s = state.get(l.to);
      if (s === 1) { if (!byHand(l)) dropped.add(l.id); }
      else if (!s) walk(l.to);
    }
    state.set(id, 2);
  };
  for (const id of nodes.keys()) if (!state.get(id)) walk(id);
  if (dropped.size) document.links = links.filter(l => !dropped.has(l.id));
  return [...dropped];
}
