import { effectiveDesign, finite, normalizeDocument } from './document.js?v=mx2itrg8';
import { measure, wrap } from './text.js?v=mx2itrg8';

const intersects = (a, b, pad = 0) => a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
const bounds = n => ({ x: n.cx - n.hw, y: n.cy - n.hh, w: n.hw * 2, h: n.hh * 2 });
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const dateText = date => date?.label || (date?.start ? `${date.start}${date.end ? ` – ${date.end}` : ''}${date.part ? ` ${date.part}` : ''}` : '');

function sizeNode(raw, design) {
  const style = { ...design.node, ...(raw.style || {}) }, fontSize = finite(style.fontSize, design.fontSize, 10, 36), padding = finite(style.padding, 16, 8, 48);
  let width = finite(style.width, 170, 80, 640);
  const textWidth = width - padding * 2;
  const lines = [];
  const add = (value, size, weight, role) => { for (const text of wrap(value, size, weight, textWidth, design.fontFamily)) lines.push({ text, size, weight, role, height: Math.ceil(size * design.lineHeight) }); };
  add(raw.name, fontSize, 700, 'name');
  if (raw.detail) add(raw.detail, fontSize - 1, 400, 'detail');
  for (const memo of raw.memo || []) add(memo, fontSize - 2, 400, 'detail');
  if (dateText(raw.date)) add(dateText(raw.date), fontSize - 2, 600, 'date');
  const visualSize = raw.visual ? finite(raw.visual.size, 88, 28, 200) : 0;
  let height = Math.max(finite(style.height, 0, 0, 1200), padding * 2 + lines.reduce((total, line) => total + line.height, 0) + (visualSize ? visualSize + 10 : 0));
  const contentHeight = height;
  if (style.shape === 'circle') width = height = Math.hypot(width, height);
  else if (style.shape === 'ellipse') { width *= Math.SQRT2; height *= Math.SQRT2; }
  else if (style.shape === 'diamond') { width *= 1.8; height *= 1.8; }
  return { ...raw, type: raw.kind || raw.type || 'node', style, fontSize, padding, lines, visualSize, contentHeight, w: width, h: height, hw: width / 2, hh: height / 2, r: Math.min(width, height) / 2, below: 0 };
}

function ranksFor(nodes, links) {
  const ranks = new Map(), children = new Map(nodes.map(n => [n.id, []])), incoming = new Set();
  for (const link of links) { children.get(link.from)?.push(link.to); incoming.add(link.to); }
  const visit = root => {
    const queue = [root]; ranks.set(root, 0);
    for (let i = 0; i < queue.length; i++) for (const child of children.get(queue[i]) || []) if (!ranks.has(child)) { ranks.set(child, ranks.get(queue[i]) + 1); queue.push(child); }
  };
  for (const node of nodes) if (!incoming.has(node.id) && !ranks.has(node.id)) visit(node.id);
  for (const node of nodes) if (!ranks.has(node.id)) visit(node.id); // cycles are valid relationships
  return ranks;
}

function pathAt(points, fraction) {
  const lengths = points.slice(1).map((point, index) => distance(points[index], point)), total = lengths.reduce((a, b) => a + b, 0);
  let left = total * Math.max(0, Math.min(1, fraction));
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] || i === lengths.length - 1) { const t = lengths[i] ? left / lengths[i] : 0; return { x: points[i].x + (points[i + 1].x - points[i].x) * t, y: points[i].y + (points[i + 1].y - points[i].y) * t }; }
    left -= lengths[i];
  }
  return points[0];
}
function roundedPath(points) {
  const p = points.filter((point, i) => !i || distance(point, points[i - 1]) > .01);
  let d = `M${p[0].x},${p[0].y}`;
  for (let i = 1; i < p.length - 1; i++) {
    const radius = Math.min(12, distance(p[i - 1], p[i]) / 2, distance(p[i], p[i + 1]) / 2);
    const before = { x: p[i].x + (p[i - 1].x - p[i].x) * radius / distance(p[i - 1], p[i]), y: p[i].y + (p[i - 1].y - p[i].y) * radius / distance(p[i - 1], p[i]) };
    const after = { x: p[i].x + (p[i + 1].x - p[i].x) * radius / distance(p[i + 1], p[i]), y: p[i].y + (p[i + 1].y - p[i].y) * radius / distance(p[i + 1], p[i]) };
    d += ` L${before.x},${before.y} Q${p[i].x},${p[i].y} ${after.x},${after.y}`;
  }
  return d + ` L${p.at(-1).x},${p.at(-1).y}`;
}

function route(link, nodes, design, labelBoxes, index, vertical) {
  const a = nodes.find(n => n.id === link.from), b = nodes.find(n => n.id === link.to);
  if (!a || !b) return null;
  const project = point => vertical ? { x: point.y, y: point.x } : point;
  const A = project({ x: a.cx, y: a.cy }), B = project({ x: b.cx, y: b.cy });
  const forward = B.x >= A.x, sign = forward ? 1 : -1;
  const p = { x: A.x + sign * (vertical ? a.hh : a.hw), y: A.y }, q = { x: B.x - sign * (vertical ? b.hh : b.hw), y: B.y };
  const gap = Math.max(8, Math.min(26, Math.abs(q.x - p.x) / 4));
  const boxes = nodes.filter(n => (n.id !== a.id && n.id !== b.id) || (a.id === b.id && n.id === a.id)).map(bounds);
  const all = nodes.map(n => project({ x: n.cx, y: n.cy }));
  const top = Math.min(...all.map((point, i) => point.y - (vertical ? nodes[i].hw : nodes[i].hh)));
  const bottom = Math.max(...all.map((point, i) => point.y + (vertical ? nodes[i].hw : nodes[i].hh)));
  const lanes = [(p.y + q.y) / 2, p.y - 60, p.y + 60, q.y - 60, q.y + 60, top - 40 - index * 8, bottom + 40 + index * 8];
  const candidates = [];
  if (forward && q.x > p.x + 8) candidates.push([p, { x: (p.x + q.x) / 2, y: p.y }, { x: (p.x + q.x) / 2, y: q.y }, q]);
  for (const lane of lanes) candidates.push([p, { x: p.x + sign * gap, y: p.y }, { x: p.x + sign * gap, y: lane }, { x: q.x - sign * gap, y: lane }, { x: q.x - sign * gap, y: q.y }, q]);
  const penalty = points => {
    let score = 0;
    for (let i = 1; i < points.length; i++) {
      score += distance(points[i - 1], points[i]);
      const segment = { x: Math.min(points[i - 1].x, points[i].x) - 2, y: Math.min(points[i - 1].y, points[i].y) - 2, w: Math.abs(points[i].x - points[i - 1].x) + 4, h: Math.abs(points[i].y - points[i - 1].y) + 4 };
      score += boxes.filter(box => intersects(segment, box, 5)).length * 100000;
      score += labelBoxes.filter(box => intersects(segment, box, 3)).length * 10000;
    }
    return score;
  };
  const points = candidates.map(candidate => candidate.map(project)).sort((x, y) => penalty(x) - penalty(y))[0];
  const at = fraction => pathAt(points, fraction), fontSize = finite(link.style?.fontSize, design.fontSize - 2, 10, 28);
  let labelBox = null, labelLines = [];
  if (link.label) {
    labelLines = wrap(link.label, fontSize, 500, 200, design.fontFamily);
    const w = Math.max(...labelLines.map(line => measure(line, fontSize, 500, design.fontFamily))) + 16, h = labelLines.length * fontSize * design.lineHeight + 10;
    const options = [];
    for (const t of [.5, .35, .65, .2, .8, .1, .9]) {
      const point = at(t);
      for (const dx of [0, -w / 2 - 12, w / 2 + 12, -w - 20, w + 20]) for (const dy of [0, -h - 8, h + 8, -h * 2 - 16, h * 2 + 16]) {
        const box = { x: point.x - w / 2 + dx, y: point.y - h / 2 + dy, w, h };
        if (nodes.every(node => !intersects(box, bounds(node), 6)) && labelBoxes.every(other => !intersects(box, other, 6))) options.push({ box, distance: Math.hypot(dx, dy) + Math.abs(t - .5) * 20, anchor: point });
      }
    }
    options.sort((a, b) => a.distance - b.distance);
    if (options.length) labelBox = { ...options[0].box, anchor: options[0].distance > h ? options[0].anchor : null };
    if (!labelBox) { const point = at(.5); labelBox = { x: point.x - w / 2, y: Math.max(...nodes.map(node => node.cy + node.hh), ...labelBoxes.map(box => box.y + box.h)) + 28, w, h }; }
    labelBoxes.push(labelBox);
  }
  const last = points.at(-1), prior = [...points.slice(0, -1)].reverse().find(point => distance(point, last) > .01) || points[0];
  return { ...link, points, d: roundedPath(points), end: last, start: points[0], angle: Math.atan2(last.y - prior.y, last.x - prior.x), at, labelBox, labelLines, fontSize, style: { ...design.link, ...(link.style || {}) } };
}

export function layoutDocument(raw, { positions = {}, chrome = true } = {}) {
  const doc = normalizeDocument(raw), design = effectiveDesign(doc), nodes = doc.nodes.map(node => sizeNode(node, design));
  const vertical = doc.layout.direction === 'down', gap = finite(doc.layout.nodeGap, 56, 24, 240), rankGap = finite(doc.layout.rankGap, 130, 40, 400);
  const ranks = ranksFor(nodes, doc.links), columns = new Map();
  for (const node of nodes) { const rank = Number.isFinite(node.rank) ? Math.max(0, Math.floor(node.rank)) : ranks.get(node.id); if (!columns.has(rank)) columns.set(rank, []); columns.get(rank).push(node); }
  let along = 80;
  for (const [, column] of [...columns].sort((a, b) => a[0] - b[0])) {
    const extent = Math.max(...column.map(node => vertical ? node.hh : node.hw)); let across = 80;
    for (const node of column) {
      const half = vertical ? node.hw : node.hh;
      node.cx = vertical ? across + half : along + extent; node.cy = vertical ? along + extent : across + half;
      across += half * 2 + gap;
    }
    along += extent * 2 + rankGap;
  }
  if (doc.layout.mode === 'radial' && nodes.length) {
    const radius = Math.max(180, nodes.length * Math.max(...nodes.map(n => n.hw)) / Math.PI);
    nodes.forEach((node, index) => { const angle = -Math.PI / 2 + index * Math.PI * 2 / nodes.length; node.cx = radius + 200 + Math.cos(angle) * radius; node.cy = radius + 200 + Math.sin(angle) * radius; });
  }
  const placed = [];
  for (const node of [...nodes].sort((a, b) => Number(!!(positions[b.id] || b.position)) - Number(!!(positions[a.id] || a.position)))) {
    const anchor = positions[node.id] || node.position;
    if (anchor && Number.isFinite(anchor.x) && Number.isFinite(anchor.y)) { node.cx = anchor.x; node.cy = anchor.y; }
    if (!positions[node.id] && !node.position?.pinned) {
      for (let attempt = 0; attempt <= nodes.length && placed.some(other => intersects(bounds(node), bounds(other), gap / 2)); attempt++) node.cy += node.hh * 2 + gap;
    }
    node.baseX = node.cx; node.baseY = node.cy; placed.push(node);
  }
  const groups = doc.groups.map(group => {
    const members = nodes.filter(node => (group.nodes || []).includes(node.id) || node.group === group.id);
    if (!members.length) return null;
    const x = Math.min(...members.map(n => n.cx - n.hw)) - 24;
    const w = Math.max(...members.map(n => n.cx + n.hw)) - x + 24;
    const lines = wrap(group.name, design.fontSize, 600, w - 32, design.fontFamily);
    const y = Math.min(...members.map(n => n.cy - n.hh)) - 28 - lines.length * design.fontSize * design.lineHeight;
    return { ...group, lines, x, y, w, h: Math.max(...members.map(n => n.cy + n.hh)) - y + 24 };
  }).filter(Boolean);
  const labelBoxes = [], edges = doc.links.map((link, index) => route(link, nodes, design, labelBoxes, index, vertical)).filter(Boolean);
  let bottom = Math.max(160, ...nodes.map(node => node.cy + node.hh), ...labelBoxes.map(box => box.y + box.h));
  const notes = doc.notes.map(note => { const lines = wrap(note.text, design.fontSize - 1, 400, finite(note.width, 300, 100, 640) - 24, design.fontFamily); const n = { ...note, lines, x: note.position?.x ?? 80, y: note.position?.y ?? bottom + 32, w: finite(note.width, 300, 100, 640), h: lines.length * design.fontSize * design.lineHeight + 24 }; bottom = Math.max(bottom, n.y + n.h); return n; });
  const allBoxes = [...nodes.map(bounds), ...labelBoxes, ...groups, ...notes, ...edges.flatMap(edge => edge.points.map(point => ({ ...point, w: 0, h: 0 })))];
  const margin = 48, minX = Math.min(0, ...allBoxes.map(box => box.x)), minY = Math.min(0, ...allBoxes.map(box => box.y));
  const offset = { x: margin - minX, y: margin - minY + (chrome && doc.title ? 48 : 0) };
  const width = Math.max(400, ...allBoxes.map(box => box.x + box.w)) + offset.x + margin;
  const height = Math.max(240, bottom, ...allBoxes.map(box => box.y + box.h)) + offset.y + margin;
  const shiftBox = box => { box.x += offset.x; box.y += offset.y; };
  for (const node of nodes) { node.cx += offset.x; node.cy += offset.y; }
  for (const box of [...groups, ...notes]) shiftBox(box);
  for (const edge of edges) {
    edge.points = edge.points.map(point => ({ x: point.x + offset.x, y: point.y + offset.y }));
    edge.d = roundedPath(edge.points); edge.at = t => pathAt(edge.points, t); edge.end = edge.points.at(-1); edge.start = edge.points[0];
    if (edge.labelBox) { shiftBox(edge.labelBox); if (edge.labelBox.anchor) { edge.labelBox.anchor.x += offset.x; edge.labelBox.anchor.y += offset.y; } }
  }
  const dates = new Map();
  if (doc.schedule.visible) for (const node of nodes) if (node.date?.start) {
    const key = node.date.start; if (!dates.has(key)) dates.set(key, []); dates.get(key).push({ id: node.id, name: node.name, done: !!node.done });
  }
  const calendarDays = [...dates].sort((a, b) => a[0].localeCompare(b[0])).map(([date, items]) => ({ date, label: date, items, nums: [], summary: items.map(item => item.name).join(', '), text: items.map(item => item.name).join(', '), goal: false, done: items.every(item => item.done) }));
  return { format: 'document-v4', document: doc, design, nodes, edges, groups, notes, width, height, calendarDays, chrome, bands: [{ index: 0, from: 'start', top: 0, bottom: height, width }], title: chrome && doc.title ? { x: margin, y: 36, text: doc.title } : null };
}
