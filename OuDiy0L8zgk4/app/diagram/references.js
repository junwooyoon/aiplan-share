// Resolve references against the plan, never against client-supplied names.
import { splitBands } from './layout.js?v=mx2itrg8';
import { normalizePlan } from './plan-model.js?v=mx2itrg8';

export const MAX_REFERENCES = 12;
export const referenceKey = ref => `${ref.kind}:${ref.id}`;
export const referenceLabel = ref => ref.kind === 'link'
  ? `${ref.fromName} → ${ref.toName}${ref.label ? ` (${ref.label})` : ''}` : ref.name;

export function resolveReferences(plan, requested) {
  if (!plan || !Array.isArray(requested)) return [];
  if (!Array.isArray(plan.nodes)) plan = normalizePlan(plan);
  const nodes = new Map(plan.nodes.map(n => [n.id, n]));
  const links = new Map(plan.links.map(l => [l.id, l]));
  let bands;
  const seen = new Set(), resolved = [];
  for (const item of requested.slice(0, MAX_REFERENCES)) {
    if (!item || !['node', 'link'].includes(item.kind) || typeof item.id !== 'string' || item.id.length > 200) continue;
    const key = referenceKey(item); if (seen.has(key)) continue;
    let ref;
    if (item.kind === 'node') {
      const n = nodes.get(item.id);
      if (n) ref = { kind: 'node', id: n.id, type: n.kind || n.type || 'node', name: n.name, date: n.date || null, memo: [...(n.memo || [])], role: n.role || n.detail || '' };
    } else {
      let l = links.get(item.id), displayOnly = false;
      // Later canvases can draw an additional self-to-task arrow. Its endpoints
      // must also come from the deterministic layout, not from the request.
      if (!l && plan.version !== 4 && item.id.startsWith('__me~')) {
        bands ||= splitBands(plan);
        for (const band of bands) {
          const candidate = band.plan.links.find(edge => edge.id === item.id && edge.added);
          if (!candidate) continue;
          const source = band.plan.nodes.find(n => n.id === candidate.from), target = band.plan.nodes.find(n => n.id === candidate.to);
          l = { ...candidate, from: source?.ref || source?.id, to: target?.ref || target?.id }; displayOnly = true; break;
        }
      }
      if (l && nodes.has(l.from) && nodes.has(l.to)) ref = { kind: 'link', id: l.id, from: l.from, to: l.to, fromName: nodes.get(l.from).name, toName: nodes.get(l.to).name, label: l.label || '', ...(displayOnly ? { displayOnly: true } : {}) };
    }
    if (ref) { resolved.push(ref); seen.add(key); }
  }
  return resolved;
}
