// The board grows like Garden of Papers (2026-11-14, 동혁): an edit keeps the cards where they are, and what it moves
// (a band opened for a new card or a group's name) or adds should be seen to move or come, so the user keeps their
// place. The drawing is drawn anew as one picture: each of its parts is matched to the card it is on or by (within
// 40px; a face, a date, an icon go with their card), and a card that moved is slid from its old place; a new card
// fades in, and the lines fade in after the cards have arrived.
export function animateSceneEdit(layer, was, now) {
  if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const svg = layer.querySelector('svg');
  if (!svg || !was?.shapes || !now?.shapes) return;
  const old = new Map(was.shapes.map(s => [s.id, s]));
  const cards = now.shapes.filter(s => s.kind !== 'region');
  const moves = new Map(), fresh = new Set();
  for (const s of cards) {
    const o = old.get(s.id);
    if (!o) fresh.add(s);
    else if (Math.abs(o.x0 - s.x0) > 1 || Math.abs(o.y0 - s.y0) > 1) moves.set(s, { dx: s.x0 - o.x0, dy: s.y0 - o.y0 });
  }
  const regionsChanged = now.shapes.some(s => s.kind === 'region' && (!old.has(s.id) || ['x0', 'y0', 'x1', 'y1'].some(k => old.get(s.id)[k] !== s[k])));
  if (!moves.size && !fresh.size && !regionsChanged) return;
  const area = s => (s.x1 - s.x0) * (s.y1 - s.y0);
  const gapTo = (b, s) => Math.hypot(Math.max(0, s.x0 - (b.x + b.width), b.x - s.x1), Math.max(0, s.y0 - (b.y + b.height), b.y - s.y1));
  const owner = b => {
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    const on = cards.filter(s => cx >= s.x0 && cx <= s.x1 && cy >= s.y0 && cy <= s.y1).sort((p, q) => area(p) - area(q))[0];
    if (on) return b.width * b.height > area(on) * 1.6 ? null : on;
    const by = cards.map(s => [s, gapTo(b, s)]).filter(([, d]) => d < 40).sort((p, q) => p[1] - q[1])[0];
    return by && b.width * b.height < area(by[0]) ? by[0] : null;
  };
  const kids = [...svg.children].slice(2);  // past the markers and the background
  const run = (el, from, to, delay = 0) => {
    el.style.transition = 'none';
    Object.assign(el.style, from);
    requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transition = `transform 650ms cubic-bezier(.2,.7,.2,1) ${delay}ms, opacity 450ms ease ${delay}ms`; Object.assign(el.style, to); }));
    el.addEventListener('transitionend', () => { el.style.transition = ''; el.style.transform = ''; el.style.opacity = ''; }, { once: true });
  };
  for (const el of kids) {
    if (el.tagName === 'path' && el.getAttribute('fill') === 'none') { run(el, { opacity: '0' }, { opacity: '1' }, 450); continue; }
    let b; try { b = el.getBBox(); } catch { continue; }
    if (!b || (!b.width && !b.height)) continue;
    const s = owner(b);
    if (s && moves.has(s)) { const { dx, dy } = moves.get(s); run(el, { transform: `translate(${-dx}px, ${-dy}px)` }, { transform: 'translate(0px, 0px)' }); }
    else if (s && fresh.has(s)) run(el, { opacity: '0' }, { opacity: '1' }, 250);
    else if (!s && regionsChanged && b.width * b.height > 0) run(el, { opacity: '0.35' }, { opacity: '1' }, 150);
  }
}
