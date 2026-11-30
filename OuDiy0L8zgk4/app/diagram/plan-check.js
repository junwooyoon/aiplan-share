// Rule checks on a plan the AI proposed, fixed automatically where the fix is unambiguous (code, not a model).
// Returns the fixed plan and one short Korean line per fix, shown under the AI's reply.
//   R1 a task that writes or makes something (작성, 완성, 제작, 만들기) leads on through its result
//   R3 a task, result or event that leads nowhere is joined to the goal (on a split plan, to its period's gather point)
// Not fixed here: reversed dates (which date is wrong is unknown), task size (needs a split the user decides).
import { normalizePlan } from './plan-model.js?v=mx2itrg8';

const MAKES = /\s*(작성|완성|제작|만들기)$/;
const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? a : b; };

export function checkPlan(input) {
  const plan = structuredClone(normalizePlan(input));
  const fixes = [];
  const live = () => plan.links.filter(l => l.suggest !== 'remove');
  const node = id => plan.nodes.find(n => n.id === id);
  const ids = new Set(plan.nodes.map(n => n.id));
  const freshId = base => { let id = base, i = 2; while (ids.has(id)) id = `${base}-${i++}`; ids.add(id); return id; };
  const linkId = (a, b) => freshId(`${a}-to-${b}`);

  // R1: "서론 초안 작성" -> (서론 초안) -> next
  for (const t of plan.nodes.filter(n => n.type === 'task' && MAKES.test(n.name))) {
    const outs = live().filter(l => l.from === t.id);
    if (!outs.length || outs.some(l => node(l.to)?.type === 'deliverable')) continue;
    const name = t.name.replace(MAKES, '').trim();
    if (!name) continue;
    let d = plan.nodes.find(n => n.type === 'deliverable' && n.name === name);
    if (!d) {
      d = { id: freshId(`${t.id}-result`), type: 'deliverable', name, kind: /자료|슬라이드|발표/.test(name) ? 'presentation' : 'document', date: null, memo: [], role: '', face: null, done: false, suggest: t.suggest || null };
      plan.nodes.splice(plan.nodes.indexOf(t) + 1, 0, d);
    }
    for (const l of outs) l.from = d.id;                                   // the result carries what the task passed on
    if (!plan.links.some(l => l.from === t.id && l.to === d.id)) plan.links.push({ id: linkId(t.id, d.id), from: t.id, to: d.id, label: '', suggest: t.suggest || null });
    fixes.push(`'${t.name}'에서 결과물 '${name}'${josa(name, '을', '를')} 거쳐 다음으로 이어지게 했어요.`);
  }

  // R3: a dead end that is not a person or the goal flows into the goal, or, in a plan drawn on several canvases,
  // into the point where its period gathers (the first split point whose part reaches its date), so it stays on
  // its own canvas
  const goal = plan.nodes.find(n => n.type === 'goal');
  if (goal) {
    const preds = id => live().filter(l => l.to === id).map(l => l.from);
    const ancestors = id => { const seen = new Set([id]); const st = [id]; while (st.length) for (const p of preds(st.pop())) if (!seen.has(p)) { seen.add(p); st.push(p); } return seen; };
    const dateOf = (id, seen = new Set()) => { const n = node(id); if (n?.date?.start) return n.date.end || n.date.start; if (seen.has(id)) return null; seen.add(id); return preds(id).map(p => dateOf(p, seen)).filter(Boolean).sort().at(-1) || null; };
    const chain = [];
    for (const c of plan.commits.filter(c => node(c)).map(c => ({ id: c, closure: ancestors(c) })).sort((a, b) => a.closure.size - b.closure.size)) {
      if (!chain.length || (!chain.at(-1).closure.has(c.id) && [...chain.at(-1).closure].every(id => c.closure.has(id)))) chain.push(c);
    }
    // where the part after each split point starts: the earliest date among what follows it
    const succs = id => live().filter(l => l.from === id).map(l => l.to);
    const after = id => { const seen = new Set(); const st = [id]; while (st.length) for (const x of succs(st.pop())) if (!seen.has(x)) { seen.add(x); st.push(x); } return seen; };
    for (const c of chain) c.next = [...after(c.id)].map(id => node(id)?.date?.start).filter(Boolean).sort()[0] || null;
    for (const n of plan.nodes) {
      if (n.type === 'person' || n.type === 'goal' || n.sideEnd || live().some(l => l.from === n.id)) continue;   // a side branch may end
      if (!live().some(l => l.to === n.id)) continue;                       // a node with no links at all is left alone
      const d = dateOf(n.id);
      const to = (d && chain.find(c => c.id !== n.id && c.next && d < c.next && !ancestors(n.id).has(c.id))) || null;
      const target = to ? node(to.id) : goal;
      plan.links.push({ id: linkId(n.id, target.id), from: n.id, to: target.id, label: '', suggest: n.suggest || null });
      fixes.push(to ? `어디로도 이어지지 않던 '${n.name}'${josa(n.name, '을', '를')} 그 시기가 모이는 '${target.name}'${josa(target.name, '으로', '로')} 이었어요.` : `어디로도 이어지지 않던 '${n.name}'${josa(n.name, '을', '를')} 최종 목표로 이었어요.`);
    }
  }
  return { plan: fixes.length ? normalizePlan(plan) : normalizePlan(input), fixes };
}
