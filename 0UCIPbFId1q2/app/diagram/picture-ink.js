// What a picture the image model drew holds besides its cards: a title, a heading ("2026년 11월"), a face or a mark
// the cards' places do not cover. The app's lines keep off them as off the cards (public/diagram/plan-links.js): found
// only by the cards' places, a line ran through the title and the month headings (2026-11-14, a replay of P1's
// session). The marks are found once per picture, from its pixels: patches of ink on a grid, joined where they
// touch; a thin long line (a region's edge, the faint trace of an erased line) is left out, as is anything on a card.
// Pure: on the server from a PNG (lib/picture-ink.mjs), on the page from the shown picture. img: { width, height,
// channels, pixels } (RGB or RGBA, a canvas's data too). -> [{ x, y, w, h }] as fractions of the picture.
const CELL = 8;

export function pictureInk(img, layout = {}) {
  const { width: W, height: H, channels: c, pixels } = img;
  const page = pageColor(img);
  const gw = Math.ceil(W / CELL), gh = Math.ceil(H / CELL), on = new Uint8Array(gw * gh);
  const covered = [...Object.values(layout.nodes || {}), ...(layout.faces || [])].map(b => ({ x0: b.x * W - 6, y0: b.y * H - 6, x1: (b.x + b.w) * W + 6, y1: (b.y + b.h) * H + 6 }));
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const cx = gx * CELL + CELL / 2, cy = gy * CELL + CELL / 2;
    if (covered.some(b => cx > b.x0 && cx < b.x1 && cy > b.y0 && cy < b.y1)) continue;
    let n = 0, hit = 0;
    for (let y = gy * CELL; y < Math.min(H, gy * CELL + CELL); y += 2) for (let x = gx * CELL; x < Math.min(W, gx * CELL + CELL); x += 2) {
      const i = (y * W + x) * c; n++;
      if (Math.max(Math.abs(pixels[i] - page[0]), Math.abs(pixels[i + 1] - page[1]), Math.abs(pixels[i + 2] - page[2])) > 60) hit++;
    }
    if (hit / n > 0.06) on[gy * gw + gx] = 1;
  }
  const seen = new Uint8Array(gw * gh), out = [];
  for (let s = 0; s < gw * gh; s++) {
    if (!on[s] || seen[s]) continue;
    const stack = [s]; seen[s] = 1;
    let n = 0, x0 = gw, y0 = gh, x1 = 0, y1 = 0;
    while (stack.length) {
      const k = stack.pop(), x = k % gw, y = (k - x) / gw; n++;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      // letters of a word are a cell or two apart: they join across a one-cell gap
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy, kk = yy * gw + xx; if (xx >= 0 && yy >= 0 && xx < gw && yy < gh && on[kk] && !seen[kk]) { seen[kk] = 1; stack.push(kk); } }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, fill = n / (bw * bh);
    // a speck, or a thin long line (an edge, a trace): left out
    if (n < 4 || (fill < 0.2 && Math.max(bw, bh) > 6) || Math.min(bw, bh) <= 1 && Math.max(bw, bh) > 6) continue;
    const r = v => Math.round(v * 10000) / 10000;
    out.push({ x: r((x0 * CELL) / W), y: r((y0 * CELL) / H), w: r((bw * CELL) / W), h: r((bh * CELL) / H) });
  }
  return out;
}

// the page: the most common color along the picture's edge
export function pageColor(img) {
  const { width: W, height: H, channels: c, pixels } = img, counts = new Map();
  const add = (x, y) => { const i = (y * W + x) * c, k = `${pixels[i] >> 3},${pixels[i + 1] >> 3},${pixels[i + 2] >> 3}`; const e = counts.get(k) || { n: 0, rgb: [pixels[i], pixels[i + 1], pixels[i + 2]] }; e.n++; counts.set(k, e); };
  for (let x = 0; x < W; x += 3) { add(x, 0); add(x, H - 1); }
  for (let y = 0; y < H; y += 3) { add(0, y); add(W - 1, y); }
  return [...counts.values()].sort((a, b) => b.n - a.n)[0]?.rgb || [255, 255, 255];
}

// How much of each side of a box (fractions of the picture) is drawn: [top, bottom, left, right], 0 to 1, each at
// its best line within 8px of where the box says it is; [] for a box too small to tell.
export function cardEdges(img, b) {
  const { width: W, height: H, channels: c, pixels } = img, page = pageColor(img);
  const inked = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return false; const i = (y * W + x) * c; return Math.max(Math.abs(pixels[i] - page[0]), Math.abs(pixels[i + 1] - page[1]), Math.abs(pixels[i + 2] - page[2])) > 40; };
  // how much of one side is inked, at its best line within `band` of where the box says the side is
  const side = (fixed, from, to, horizontal, band) => {
    let best = 0;
    for (let d = -band; d <= band; d++) {
      let hit = 0, n = 0;
      for (let t = from; t < to; t++) { n++; const at = fixed + d; if ([-1, 0, 1].some(e => (horizontal ? inked(t, at + e) : inked(at + e, t)))) hit++; }
      if (n) best = Math.max(best, hit / n);
    }
    return best;
  };
  const x0 = Math.round(b.x * W), y0 = Math.round(b.y * H), x1 = Math.round((b.x + b.w) * W), y1 = Math.round((b.y + b.h) * H);
  if (x1 - x0 < 30 || y1 - y0 < 24) return [];
  // the middle of each side: the round corners left out
  const mx = Math.round((x1 - x0) * 0.18), my = Math.round((y1 - y0) * 0.22), band = 8;
  return [side(y0, x0 + mx, x1 - mx, true, band), side(y1, x0 + mx, x1 - mx, true, band), side(x0, y0 + my, y1 - my, false, band), side(x1, y0 + my, y1 - my, false, band)];
}

// Each card's box moved onto the border the picture drew, side by side: the box the locator gave can stand off the
// card by a few dozen pixels, and the app's arrowheads then stopped short of the card, in the air (2026-11-15, 동혁:
// the heads into the goal's right side floated). A side moves to the drawn line nearest it, within a band, when the
// line runs along most of the side; a side with none near keeps its place. nodes: { id: {x,y,w,h} } as fractions;
// skip: ids left as they are (the people: a face has no border to find).
export function snapCards(img, nodes, skip = new Set()) {
  const { width: W, height: H, channels: c, pixels } = img, page = pageColor(img);
  const inked = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return false; const i = (y * W + x) * c; return Math.max(Math.abs(pixels[i] - page[0]), Math.abs(pixels[i + 1] - page[1]), Math.abs(pixels[i + 2] - page[2])) > 40; };
  const out = {};
  for (const [id, b] of Object.entries(nodes || {})) {
    let x0 = Math.round(b.x * W), y0 = Math.round(b.y * H), x1 = Math.round((b.x + b.w) * W), y1 = Math.round((b.y + b.h) * H);
    if (skip.has(id) || x1 - x0 < 40 || y1 - y0 < 30) { out[id] = b; continue; }
    const mx = Math.round((x1 - x0) * 0.2), my = Math.round((y1 - y0) * 0.25);
    const cover = (at, from, to, horizontal) => { let hit = 0, n = 0; for (let t = from; t < to; t += 2) { n++; if (horizontal ? inked(t, at) : inked(at, t)) hit++; } return n ? hit / n : 0; };
    // the drawn line nearest `at` (a column or a row), within band, covering most of the side
    const nearest = (at, from, to, horizontal, band) => { for (let d = 0; d <= band; d++) for (const e of d ? [at - d, at + d] : [at]) if (cover(e, from, to, horizontal) >= 0.6) return e; return at; };
    const bandX = Math.round(Math.min(48, Math.max(12, (x1 - x0) * 0.2))), bandY = Math.round(Math.min(40, Math.max(10, (y1 - y0) * 0.25)));
    const nx0 = nearest(x0, y0 + my, y1 - my, false, bandX), nx1 = nearest(x1, y0 + my, y1 - my, false, bandX);
    const ny0 = nearest(y0, x0 + mx, x1 - mx, true, bandY), ny1 = nearest(y1, x0 + mx, x1 - mx, true, bandY);
    if (nx1 - nx0 < 0.6 * (x1 - x0) || ny1 - ny0 < 0.6 * (y1 - y0)) { out[id] = b; continue; }
    const r = v => Math.round(v * 10000) / 10000;
    out[id] = { ...b, x: r(nx0 / W), y: r(ny0 / H), w: r((nx1 - nx0) / W), h: r((ny1 - ny0) / H) };
  }
  return out;
}
