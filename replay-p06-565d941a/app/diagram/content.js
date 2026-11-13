// v5 records what the plan means. Appearance lives in the generated bitmap.
export const emptyContent = () => ({ version: 5, title: '', nodes: [], links: [], notes: [], visualIntent: '' });
export function normalizeContent(raw) { return { ...emptyContent(), ...structuredClone(raw), version: 5 }; }
export function contentFromPlan(plan) {
  const pick = (item, keys) => Object.fromEntries(keys.filter(key => Object.hasOwn(item, key)).map(key => [key, structuredClone(item[key])]));
  return normalizeContent({ title: plan.title || '',
    nodes: (plan.nodes || []).filter(n => n.suggest !== 'remove').map(n => ({ ...pick(n, ['id', 'name', 'detail', 'memo', 'date', 'done', 'data', 'sources']), kind: n.type || n.kind || 'item', ...(n.role && !n.detail ? { detail: n.role } : {}) })),
    links: (plan.links || []).filter(l => l.suggest !== 'remove').map(l => pick(l, ['id', 'from', 'to', 'label', 'data', 'sources'])),
    notes: (plan.notes || []).map(note => pick(note, ['id', 'text', 'sources'])), visualIntent: plan.visualIntent || '',
  });
}
