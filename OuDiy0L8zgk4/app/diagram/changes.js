// What the latest drawing changed (2026-11-08, 동혁: a plan rewritten in a chat does not say
// what changed). The server keeps a "seen" snapshot of the drawing just before the latest one; the drawing shows
// the old words of a changed item struck through in gray and a "바뀜"/"새로" tag on its card. Pressing the tag
// confirms that item: its snapshot becomes the current one and the marks go. Shared by the server and the page.

// the words of an item as the drawing writes them, from every sheet's drawing
function drawnTexts(plan) {
  const out = new Map();
  const images = [plan?.image, ...(plan?.sheets || []).map(sheet => sheet.image)].filter(Boolean);
  for (const image of images) {
    for (const t of [...(image.textManifest || []), ...(image.scene?.extraTexts || [])]) {
      if (!t?.nodeId || typeof t.text !== 'string' || !t.text.trim()) continue;
      const list = out.get(t.nodeId) || [];
      if (!list.some(x => x.text === t.text)) list.push({ id: t.id, text: t.text });
      out.set(t.nodeId, list);
    }
  }
  // The card board draws no image: an item's words are its name and its date as the card shows them, so a new card wears
  // NEW and a reworded one 바뀜 there too (2026-11-27, the user: "새로 들어오는 요소는 new 표시 원래 하지 않아? 그게
  // 없어졌네": a card drawing drops the image, and with it every mark)
  if (!images.length) for (const node of plan?.nodes || []) {
    const name = String(node?.name || '').trim(); if (!name) continue;
    const date = String(node.date?.label || node.date?.start || '').trim();
    out.set(node.id, [{ id: `${node.id}#name`, text: name }, ...(date ? [{ id: `${node.id}#date`, text: date }] : [])]);
  }
  return out;
}

// { nodeId: { status, texts: [{ id, text }] } } for the items the drawing shows
export function planSnapshot(plan) {
  const texts = drawnTexts(plan), out = {};
  for (const node of plan?.nodes || []) {
    if (!texts.has(node.id)) continue;
    out[node.id] = { status: node.data?.status || null, texts: texts.get(node.id) };
  }
  return out;
}

// whether the plan has a drawing with words on it (a snapshot of an undrawn plan would mark everything)
export const hasDrawnTexts = plan => drawnTexts(plan).size > 0;

// -> Map(nodeId -> { kind: 'new' | 'changed', was: Map(textId -> old text), gone: [old text] })
// Done marks are the user's own progress, not a change of the plan, and are not compared.
export function planChanges(plan, seen) {
  const changes = new Map();
  if (!seen || typeof seen !== 'object') return changes;
  const now = planSnapshot(plan);
  for (const [id, cur] of Object.entries(now)) {
    const before = seen[id];
    if (!before) { changes.set(id, { kind: 'new', was: new Map(), gone: [] }); continue; }
    const kept = new Set(cur.texts.map(t => t.text));
    const old = (before.texts || []).filter(t => !kept.has(t.text));
    const had = new Set((before.texts || []).map(t => t.text));
    const fresh = cur.texts.filter(t => !had.has(t.text));
    if (!old.length && !fresh.length && (before.status || null) === cur.status) continue;
    // an old text goes with the new one that took its id, else with the next new one in order
    const was = new Map(), left = [];
    for (const t of old) {
      const same = fresh.find(f => f.id === t.id && !was.has(f.id));
      if (same) was.set(same.id, t.text); else left.push(t);
    }
    const gone = [];
    for (const t of left) {
      const next = fresh.find(f => !was.has(f.id));
      if (next) was.set(next.id, t.text); else gone.push(t.text);
    }
    changes.set(id, { kind: 'changed', was, gone });
  }
  return changes;
}

// the snapshot with these items confirmed as they are now
export function confirmChanges(seen, plan, nodeIds) {
  const now = planSnapshot(plan), next = { ...(seen || {}) };
  for (const id of nodeIds) {
    if (now[id]) next[id] = now[id]; else delete next[id];
  }
  return next;
}
