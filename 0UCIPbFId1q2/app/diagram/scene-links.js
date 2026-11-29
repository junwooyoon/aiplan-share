// A scene read from a sketch records each line as the points it was drawn along, nothing more. To keep the
// drawing's composition while a plan is carried out (2026-11-06, 동혁) the app must move cards and keep their
// lines, so each line is bound to the cards its ends touch, and a card moves with what belongs to it: the
// pictures and letters inside it, the caption just above it (its date), and the ends of its lines.
// Shared by the server (scenes are bound when read) and the page.
const card = s => s.kind !== 'region';
const gap = ([x, y], s) => Math.hypot(Math.max(0, s.x0 - x, x - s.x1), Math.max(0, s.y0 - y, y - s.y1));
const inside = (p, s, m = 0) => { const cx = (p.x0 + p.x1) / 2, cy = (p.y0 + p.y1) / 2; return cx >= s.x0 - m && cx <= s.x1 + m && cy >= s.y0 - m && cy <= s.y1 + m; };

// the card a line's end touches: the nearest within `reach` (an arrowhead stops a little short of its card)
export function cardAt(shapes, point, reach = 22, not = null) {
  let best = null, d = Infinity;
  for (const s of shapes) if (card(s) && s !== not) { const g = gap(point, s); if (g <= reach && (g < d || (g === d && best && area(s) < area(best)))) { best = s; d = g; } }
  return best;
}
const area = b => (b.x1 - b.x0) * (b.y1 - b.y0);

// -> the scene with each line's from / to set to the ids of the cards its first and last points touch (null
// for an end on nothing: a line to a region's edge, or one the sketch left open)
export function bindLinks(scene) {
  const shapes = scene.shapes || [];
  return { ...scene, links: (scene.links || []).map(l => {
    const from = cardAt(shapes, l.points[0]);
    // a line does not join a card to itself: its far end goes to another card in reach (a line from a card to a
    // card drawn inside or against it), else it is open
    let to = cardAt(shapes, l.points.at(-1));
    if (to && to === from) to = cardAt(shapes, l.points.at(-1), 22, from);
    return { ...l, from: from?.id ?? null, to: to?.id ?? null };
  }) };
}

// What belongs to a card and moves with it: boxes inside it, and a caption sitting just above it (within `above`
// pixels, overlapping it across).
function belongs(b, s, above = 40) {
  if (inside(b, s, 2)) return true;
  const across = Math.min(b.x1, s.x1) - Math.max(b.x0, s.x0);
  return across > Math.min(b.x1 - b.x0, s.x1 - s.x0) * 0.5 && b.y1 <= s.y0 + 4 && b.y1 >= s.y0 - above;
}

// The faces that belong to a card: a person's circle or face picture outside every card, touching this card (its
// edge within a third of the face's size, at least 24px) and nearer to it than to any other card: the people the
// sketch drew on a card's edge (its assignees). They move and go with their card.
const FACE = /사람|얼굴|인물|초상|person|face|portrait/i;
const isFace = (b, scene) => (b.kind === 'circle' || b.corner === 'circle' || FACE.test(b.what || '')) && !(scene.shapes || []).some(s => card(s) && s !== b && s.kind !== 'circle' && s.corner !== 'circle' && inside(b, s));
const edgeGap = (a, b) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1));
// The faces a card holds: the person circles and face pictures (outside every card) on its edge (within 14px, or put
// there by the app: on), and the ones its
// lines lead to (a line from the card up to a face or to the name under it, through bends and brackets, that
// reaches no other card). A face held by two cards belongs to neither. -> { faces, links (the tether lines) }
const held = new WeakMap();
const segGap = ([x, y], [ax, ay], [bx, by]) => { const dx = bx - ax, dy = by - ay, t = dx || dy ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0; return Math.hypot(x - ax - t * dx, y - ay - t * dy); };
const touches = (p, l) => l.points.slice(1).some((q, i) => segGap(p, l.points[i], q) <= 6);
function holdings(scene) {
  if (held.has(scene)) return held.get(scene);
  const shapes = scene.shapes || [], cards = shapes.filter(c => card(c) && c.kind !== 'circle' && c.corner !== 'circle');
  const faces = [...shapes.filter(c => card(c) && (c.kind === 'circle' || c.corner === 'circle')), ...(scene.sprites || [])].filter(b => isFace(b, scene));
  const faceIds = new Set(faces.map(f => f.id).filter(id => shapes.some(x => x.id === id)));
  const names = [...(scene.textBoxes || []), ...(scene.labels || [])];
  const links = scene.links || [];
  const near = (p, f) => edgeGap({ x0: p[0], y0: p[1], x1: p[0], y1: p[1] }, f) <= 22 || names.some(n => isNameOf(scene, n, f) && edgeGap({ x0: p[0], y0: p[1], x1: p[0], y1: p[1] }, n) <= 22);
  const byCard = new Map();
  for (const s of cards) {
    const got = new Set(), chain = new Set();
    // on its edge, nearer to it than to any other card
    for (const f of faces) { const g = edgeGap(f, s); if (f.on === s.id || (g <= 14 && !cards.some(c => c !== s && edgeGap(f, c) < g))) got.add(f); }
    // along its lines: a line from it that ends on nothing (or on a face), and the lines joined to that one
    const other = l => [l.from, l.to].some(id => id && id !== s.id && !faceIds.has(id));
    let frontier = links.filter(l => (l.from === s.id || l.to === s.id) && !other(l) && (!l.from || !l.to || faceIds.has(l.from) || faceIds.has(l.to)));
    let shared = false;
    for (let depth = 0; depth < 4 && frontier.length; depth++) {
      for (const l of frontier) chain.add(l);
      const next = [];
      const ends = x => [x.points[0], x.points.at(-1)];
      for (const l of links) if (!chain.has(l) && !next.includes(l) && frontier.some(f => ends(l).some(p => touches(p, f)) || ends(f).some(p => touches(p, l)))) { if (other(l)) shared = true; else next.push(l); }
      frontier = next;
    }
    if (shared) chain.clear();
    for (const l of chain) for (const p of [l.points[0], l.points.at(-1)]) for (const f of faces) if ((l.from === f.id || l.to === f.id) || near(p, f)) got.add(f);
    byCard.set(s.id, { faces: got, links: chain });
  }
  // a face held by two cards belongs to neither
  const count = new Map();
  for (const { faces: fs } of byCard.values()) for (const f of fs) count.set(f, (count.get(f) || 0) + 1);
  for (const v of byCard.values()) { v.faces = new Set([...v.faces].filter(f => count.get(f) === 1)); if (!v.faces.size) v.links = new Set(); }
  held.set(scene, byCard);
  return byCard;
}
// the faces whose name a box is (written under or beside them, outside every card)
export function facesNamedBy(scene, b) {
  const cards = (scene.shapes || []).filter(c => card(c) && c.kind !== 'circle' && c.corner !== 'circle');
  if (cards.some(c => inside(b, c))) return [];
  return facesIn(scene).filter(f => isNameOf(scene, b, f));
}
export function holdingsOf(scene, s) {
  const h = holdings(scene).get(s.id);
  return h ? { faces: [...h.faces], links: [...h.links] } : { faces: [], links: [] };
}
export const satellitesOf = (scene, s) => holdingsOf(scene, s).faces;
// One name belongs to one face: of the faces it could name, the nearest (a face picture inside a person's circle
// is the same face). A name inside a card is no face's.
const facesCache = new WeakMap();
function facesIn(scene) {
  if (!facesCache.has(scene)) facesCache.set(scene, [...(scene.shapes || []).filter(c => card(c) && (c.kind === 'circle' || c.corner === 'circle')), ...(scene.sprites || [])].filter(b => isFace(b, scene)));
  return facesCache.get(scene);
}
export function isNameOf(scene, b, f) {
  if (b === f || (scene.shapes || []).some(c => card(c) && c.kind !== 'circle' && c.corner !== 'circle' && inside(b, c))) return false;
  const best = facesIn(scene).filter(g => g !== b && nameUnder(b, g)).sort((g, h) => edgeGap(b, g) - edgeGap(b, h))[0];
  return !!best && (best === f || inside(best, f, 2) || inside(f, best, 2));
}
// a person's name written just below their face
// (or just beside it, as the app's drawing reads names)
export const nameUnder = (b, f) => {
  const [cx, cy] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], w = f.x1 - f.x0, h = f.y1 - f.y0;
  const under = cy > f.y1 - h * 0.3 && cy < f.y1 + h * 1.1 && Math.abs(cx - (f.x0 + f.x1) / 2) < w * 0.9;
  const beside = Math.abs(cy - (f.y0 + f.y1) / 2) < h * 0.7 && ((b.x0 > f.x1 - 4 && b.x0 < f.x1 + w * 1.2) || (b.x1 < f.x0 + 4 && b.x1 > f.x0 - w * 1.2));
  return under || beside;
};

// moves: Map or object of card id -> { dx, dy }. -> a new scene, the cards moved with what belongs to them. A line
// whose both ends moved alike moves whole; a line with one end moved keeps its other end, and the segment next to
// the moved end stays straight (a level or upright segment stays so).
export function moveShapes(input, moves) {
  const delta = new Map(moves instanceof Map ? moves : Object.entries(moves));
  if (!delta.size) return input;
  const scene = (input.links || []).some(l => !('from' in l)) ? bindLinks(input) : input;
  const by = new Map(scene.shapes.map(s => [s.id, s]));
  const shift = (b, d) => ({ ...b, x0: b.x0 + d.dx, x1: b.x1 + d.dx, y0: b.y0 + d.dy, y1: b.y1 + d.dy });
  // a moved card's faces move with it, and the names under them (unless a face's card did not move)
  const inCard = b => scene.shapes.some(s => card(s) && s.kind !== 'circle' && s.corner !== 'circle' && inside(b, s));
  const faceMoves = new Map(), tethers = new Map();
  for (const [id, d] of [...delta]) { const s = by.get(id); if (!s) continue; const h = holdingsOf(scene, s); for (const f of h.faces) if (!delta.has(f.id) || !by.has(f.id)) faceMoves.set(f, d); if (h.faces.length) for (const l of h.links) tethers.set(l, d); }
  for (const [f, d] of faceMoves) if (by.get(f.id) === f) delta.set(f.id, d);
  const faceOf = b => [...faceMoves.keys()].find(f => f !== b && (inside(b, f, 2) || isNameOf(scene, b, f)));
  // each box goes with the smallest moved card it belongs to (a face's name goes with its face: a name under a
  // face that stays is not the caption of the card below it)
  const allFaces = [...scene.shapes.filter(c => card(c) && (c.kind === 'circle' || c.corner === 'circle')), ...(scene.sprites || [])].filter(b => isFace(b, scene));
  const staysName = b => allFaces.some(f => f !== b && !faceMoves.has(f) && !delta.has(f.id) && isNameOf(scene, b, f));
  const owner = b => (staysName(b) ? null : [...delta.keys()].map(id => by.get(id)).filter(s => s && belongs(b, s)).sort((a, c) => area(a) - area(c))[0]);
  const deltaOf = b => { if (faceMoves.has(b)) return faceMoves.get(b); const s = owner(b); if (s) return delta.get(s.id); const f = faceOf(b); return f ? faceMoves.get(f) : null; };
  const carry = list => (list || []).map(b => { const d = deltaOf(b); return d ? shift(b, d) : b; });
  // a picture is cut from the sketch at its own place: a moved one keeps where it is cut from (src)
  const carryPictures = list => (list || []).map(b => { const d = deltaOf(b); return d ? { ...shift(b, d), src: b.src || { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 } } : b; });
  const links = (scene.links || []).map(l => {
    if (tethers.has(l)) { const d = tethers.get(l); return { ...l, points: l.points.map(([x, y]) => [x + d.dx, y + d.dy]) }; }
    const a = l.from && delta.get(l.from), z = l.to && delta.get(l.to);
    if (!a && !z) return l;
    if (a && z && a.dx === z.dx && a.dy === z.dy) return { ...l, points: l.points.map(([x, y]) => [x + a.dx, y + a.dy]) };
    const pts = l.points.map(p => [...p]);
    const end = (i, j, d) => {
      if (!d) return;
      const [x, y] = pts[i], level = pts.length > 1 && Math.abs(pts[j][1] - y) < 2, upright = pts.length > 1 && Math.abs(pts[j][0] - x) < 2;
      pts[i] = [x + d.dx, y + d.dy];
      // the neighbor bend keeps the segment straight; a two-point line simply follows its moved end
      if (pts.length > 2) { if (level) pts[j][1] += d.dy; if (upright) pts[j][0] += d.dx; }
    };
    end(0, 1, a); end(pts.length - 1, pts.length - 2, z);
    return { ...l, points: pts };
  });
  return {
    ...scene,
    shapes: scene.shapes.map(s => (delta.has(s.id) ? shift(s, delta.get(s.id)) : s)),
    sprites: carryPictures(scene.sprites), textBoxes: carry(scene.textBoxes), labels: carry(scene.labels),
    ...(scene.readBoxes ? { readBoxes: carry(scene.readBoxes) } : {}),
    links,
  };
}
