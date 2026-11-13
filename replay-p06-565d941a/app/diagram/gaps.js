// Missing information shown as blanks on a drawing. The diagram agent reports what is missing and,
// when it belongs to an item on the board, which item and what (날짜, 담당자 …). The app, not the image
// model, draws the blank next to that item, so a known gap is always visible.
// Server (kept on the plan with each published drawing) and app (drawn over the image) share this.

export const GAP_FIELD_MAX = 12;
// a date blank is dropped once the item has a date, even before the board is drawn again
const DATE_FIELD = /날짜|일정|기한|마감|언제|시작일|종료일/;
const field = value => typeof value === 'string' ? value.trim().slice(0, GAP_FIELD_MAX) : '';

// Work that is done at some time: with no date it gets a date blank of its own, whether or not the diagram agent
// reported it (2026-11-08, 동혁: the unfinished parts of a plan are drawn, so the user fills them in; a date the
// AI made up, or no mark at all, hides that the time is not known)
export const DATED_KINDS = new Set(['task', 'milestone', 'event']);
// every date blank reads the same, however the diagram agent named it (2026-11-11, 동혁: "날짜: ?" next to
// "언제까지: ?" looked like two different things)
export const DATE_BLANK = '기한';
const asField = name => DATE_FIELD.test(name) ? DATE_BLANK : name;

// The plan with each item's data.missing set from this drawing's requirements (the full list of gaps
// still open: an item not named in it has none), and a date blank on each unfinished task, milestone or
// event without a date. Items without gaps keep their data untouched.
// stage: the board's stage (spread, cluster or plan). What is still undecided is drawn only once the board is a
// concrete plan with dates and deadlines (2026-11-11, 동혁): before that, no blanks at all.
export const BOARD_STAGES = ['spread', 'cluster', 'plan'];
export const showsGaps = stage => !stage || stage === 'plan';
// A step drawn inside another card (data.partOf: that card's id) is part of that card, not a unit of work of its own:
// the card it is in gets the 기한 and 담당자 blanks, the step none (2026-11-11, 동혁).
export const partOf = node => typeof node?.data?.partOf === 'string' && node.data.partOf ? node.data.partOf : null;
// On an image the app did not draw, the cards found inside another card's box (boxes: id -> {x, y, w, h}).
export function nestedIds(boxes = {}) {
  const list = Object.entries(boxes || {}).filter(([, b]) => b && b.w > 0 && b.h > 0), out = new Set();
  for (const [id, b] of list) for (const [other, a] of list) {
    if (other === id || a.w * a.h < 1.5 * b.w * b.h) continue;
    const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (w > 0 && h > 0 && (w * h) / (b.w * b.h) >= 0.8) { out.add(id); break; }
  }
  return out;
}
export function withGaps(document, requirements = [], stage = 'plan') {
  const byNode = new Map();
  const inner = new Set((document.nodes || []).filter(partOf).map(node => node.id));
  if (showsGaps(stage)) for (const node of document.nodes || []) {
    if (inner.has(node.id) || !DATED_KINDS.has(node.kind || node.type) || node.done || node.data?.status === 'done' || node.date?.start || node.date?.label) continue;
    byNode.set(node.id, [{ field: DATE_BLANK, information: '기한이 정해지지 않았어요' }]);
  }
  for (const r of showsGaps(stage) ? requirements || [] : []) {
    const name = asField(field(r?.field));
    if (typeof r?.nodeId !== 'string' || !name || inner.has(r.nodeId)) continue;
    const list = byNode.get(r.nodeId) || [];
    // the agent's own date blank is the same blank as the automatic one
    if (!list.some(g => g.field === name)) list.push({ field: name, information: String(r.information || '') });
    byNode.set(r.nodeId, list);
  }
  return { ...document, nodes: (document.nodes || []).map(node => {
    const gaps = byNode.get(node.id);
    if (gaps) return { ...node, data: { ...(node.data || {}), missing: gaps } };
    if (!node.data || !('missing' in node.data)) return node;
    const { missing, ...data } = node.data;
    return { ...node, data };
  }) };
}

// The blanks as texts of the drawing itself (2026-11-08, 동혁: a blank should be part of the diagram from the
// sketch on, not a chip the app lays over it): "담당자: ?" on the item's card, one per missing field, for the
// items that have a card on the sheet (nodeIds). The sketch draws it as an empty slot and the app's drawing
// writes it as one; an item that gets its date, is done or loses the gap drops it at once.
//
// Three kinds (2026-11-08, 동혁: the drawing itself should help the user see what is left to decide):
//   a slot in the card ("예산: ?")              a field of one item (id gap-…)
//   an empty face beside the card ("담당자 ?")   nobody is named for one item yet (id gapf-…); a person is a
//                                               face on these drawings, so the place a person will take shows
//   one node joined to every item it is for     the same field is missing on two items or more (id gaps-…):
//   ("담당자 ?", "예산 ?")                       one thing to decide, not the same blank on every card; for
//                                               people an empty face, else a dashed card
export const isGapText = t => !!t && (t.gap === true || /^gap[sf]?-/.test(String(t.id || '')));
export const isSlotText = t => isGapText(t) && /^gap-/.test(String(t.id || ''));
export const isGapFace = t => isGapText(t) && t.shape === 'face' || /^gapf-/.test(String(t?.id || '')) || (/^gaps-/.test(String(t?.id || '')) && PERSON_FIELD.test(String(t?.text || '')));
export const PERSON_FIELD = /담당|맡을|맡는|누가|사람|책임자|인원/;
export const gapField = text => String(text || '').replace(/:?\s*\?$/, '');
export function gapTexts(plan, nodeIds = null) {
  const keep = nodeIds ? new Set(nodeIds) : null, byField = new Map(), out = [];
  for (const [id, g] of itemGaps(plan)) if (!keep || keep.has(id)) for (const f of g.fields) byField.set(f, [...(byField.get(f) || []), id]);
  for (const [f, ids] of byField) {
    const person = PERSON_FIELD.test(f);
    // each item's date is its own: a date blank stays in its card, never one node for many
    if (DATE_FIELD.test(f)) { for (const id of ids) out.push({ id: `gap-${id}-${f}`, text: `${f}: ?`, nodeId: id, gap: true }); continue; }
    if (ids.length > 1) out.push({ id: `gaps-${f}`, text: `${f} ?`, items: ids, gap: true, shape: person ? 'face' : 'card' });
    else if (person) out.push({ id: `gapf-${ids[0]}-${f}`, text: `${f} ?`, nodeId: ids[0], gap: true, shape: 'face' });
    else out.push({ id: `gap-${ids[0]}-${f}`, text: `${f}: ?`, nodeId: ids[0], gap: true });
  }
  return out;
}

// The tags on a card's border (2026-11-11, 동혁: every tag of a card goes on its border, small, clear of its words):
// per item id, [{ field, value, open }] in this order: 기한, 담당, the other blanks. 담당 is filled ("담당: 나") from the
// people linked to the item (a link without a label, or one that says 담당/맡), else a blank ("담당: ?") when it
// is missing. Only once the board is a plan, never on a step inside another card (partOf), a person, a goal or a question.
const OWNER_LINK = /담당|맡/;
const NO_TAGS = new Set(['person', 'goal', 'question', 'constraint']);   // nor an outside schedule (a trip)
export function cardTags(plan, extra = []) {
  const out = new Map();
  if (!showsGaps(plan?.boardStage)) return out;
  const nodes = new Map((plan?.nodes || []).map(node => [node.id, node]));
  const isPerson = node => (node?.kind || node?.type) === 'person';
  const owners = new Map();
  for (const l of plan?.links || []) {
    if (l.label && !OWNER_LINK.test(l.label)) continue;
    const [person, item] = isPerson(nodes.get(l.from)) ? [nodes.get(l.from), nodes.get(l.to)] : isPerson(nodes.get(l.to)) ? [nodes.get(l.to), nodes.get(l.from)] : [];
    if (!person || !item || isPerson(item)) continue;
    owners.set(item.id, [...new Set([...(owners.get(item.id) || []), person.name])]);
  }
  const gaps = itemGaps(plan, extra);
  for (const node of nodes.values()) {
    if (NO_TAGS.has(node.kind || node.type) || partOf(node) || node.done || node.data?.status === 'done') continue;
    const fields = gaps.get(node.id)?.fields || [];
    const tags = [];
    if (fields.includes(DATE_BLANK)) tags.push({ field: DATE_BLANK, value: '?', open: true });
    if (owners.has(node.id)) tags.push({ field: '담당', value: owners.get(node.id).join(', '), open: false });
    else if (fields.some(f => PERSON_FIELD.test(f))) tags.push({ field: '담당', value: '?', open: true });
    for (const f of fields) if (f !== DATE_BLANK && !PERSON_FIELD.test(f)) tags.push({ field: f, value: '?', open: true });
    if (tags.length) out.set(node.id, tags);
  }
  return out;
}

// Per item id: the blanks to draw ({ open, fields }). open: the item itself is still to be confirmed.
// extra: gaps reported since the drawing (shown on the latest drawing only).
export function itemGaps(plan, extra = []) {
  if (!showsGaps(plan?.boardStage)) return new Map();
  const nodes = new Map((plan?.nodes || []).map(node => [node.id, node]));
  const out = new Map();
  const entry = id => { if (!out.has(id)) out.set(id, { open: false, fields: [] }); return out.get(id); };
  const add = (node, value) => {
    const name = asField(field(value));
    if (!name || (DATE_FIELD.test(name) && (node.date?.start || node.date?.label))) return;
    const g = entry(node.id);
    if (!g.fields.includes(name)) g.fields.push(name);
  };
  for (const node of nodes.values()) {
    if (node.done || node.data?.status === 'done') continue;
    // a question card is itself the missing information: it gets the "?" only, no blank under it
    if (node.kind !== 'question') for (const g of node.data?.missing || []) add(node, g?.field);
    if (node.data?.status === 'open') entry(node.id).open = true;
  }
  for (const r of extra || []) { const node = nodes.get(r?.nodeId); if (node && !node.done && node.kind !== 'question') add(node, r.field); }
  return out;
}
