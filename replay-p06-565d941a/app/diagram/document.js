// v4 is an editable drawing document. Kinds describe the user's domain; they
// never select a prescribed planning grammar or invent nodes/relationships.
export const isDiagramDocument = value => value?.version === 4;
export const emptyDocument = () => ({ version: 4, title: '', nodes: [], links: [], design: {}, layout: {}, symbols: {}, groups: [], notes: [], schedule: { visible: false } });
export const DEFAULT_DESIGN = { background: '#ffffff', foreground: '#243247', accent: '#4267a5', fontFamily: '"Pretendard Variable", Pretendard, "Noto Sans KR", sans-serif', fontSize: 15, lineHeight: 1.45, node: { shape: 'roundRect', fill: '#edf3fa', stroke: '#d0dce9', color: '#243247', width: 170, padding: 16, radius: 14 }, link: { color: '#617c9e', width: 2, arrow: 'end' } };
export const finite = (value, fallback, min = -100000, max = 100000) => Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
export const color = (value, fallback) => typeof value === 'string' && /^(?:#[0-9a-f]{3,8}|[a-z]{1,24}|rgba?\([\d.,%\s]+\)|hsla?\([\d.,%\s]+\))$/i.test(value) ? value : fallback;
export const safeAsset = value => typeof value === 'string' && ((/^\/assets\/[a-z0-9_./-]+$/i.test(value) && !value.includes('..')) || /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(value)) ? value : null;

export function normalizeDocument(raw) {
  const doc = structuredClone(raw || emptyDocument());
  doc.version = 4; doc.title = typeof doc.title === 'string' ? doc.title : '';
  doc.nodes ||= []; doc.links ||= []; doc.design ||= {}; doc.layout ||= {};
  doc.symbols ||= {}; doc.groups ||= []; doc.notes ||= []; doc.schedule ||= { visible: false };
  return doc;
}

export function documentFromPlan(plan) {
  if (isDiagramDocument(plan)) return normalizeDocument(plan);
  return normalizeDocument({ version: 4, title: plan.title || '',
    nodes: (plan.nodes || []).map(n => ({ id: n.id, name: n.name, kind: n.type, ...(n.role ? { detail: n.role } : {}), ...(n.memo?.length ? { memo: n.memo } : {}), ...(n.date ? { date: n.date } : {}), ...(n.done ? { done: true } : {}), ...(n.type === 'person' ? { style: { shape: 'circle', fill: '#edf3fa' } } : {}) })),
    links: (plan.links || []).filter(l => l.suggest !== 'remove').map(l => ({ id: l.id, from: l.from, to: l.to, label: l.label || '' })),
    design: {}, layout: {}, schedule: { visible: (plan.nodes || []).some(n => n.date?.start) },
  });
}

export function effectiveDesign(doc) {
  const input = doc.design || {};
  return { ...DEFAULT_DESIGN, ...input,
    background: color(input.background, DEFAULT_DESIGN.background), foreground: color(input.foreground, DEFAULT_DESIGN.foreground), accent: color(input.accent, DEFAULT_DESIGN.accent),
    fontFamily: typeof input.fontFamily === 'string' && /^[a-z0-9가-힣 ,'"_-]{1,160}$/i.test(input.fontFamily) ? input.fontFamily : DEFAULT_DESIGN.fontFamily,
    fontSize: finite(input.fontSize, 15, 10, 36), lineHeight: finite(input.lineHeight, 1.45, 1.1, 2),
    node: { ...DEFAULT_DESIGN.node, ...(input.node || {}), fill: color(input.node?.fill, DEFAULT_DESIGN.node.fill), stroke: color(input.node?.stroke, DEFAULT_DESIGN.node.stroke) }, link: { ...DEFAULT_DESIGN.link, ...(input.link || {}), color: color(input.link?.color, DEFAULT_DESIGN.link.color) },
  };
}
