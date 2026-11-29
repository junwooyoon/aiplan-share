// The board's time and structure (2026-11-26, grafted from the timeline direction "시간이 보이는 로드맵" onto the design
// system of the card board, docs/디자인시스템_종마다_다른_물건.md §5): the layout agent places every item on its grid
// (lib/card-layout.mjs), and the code then lays the board out the same way every time, before the lines are routed. No
// ruler, no guide lines, no month marks: the time axis stays loose (left is earlier, distances are not days).
// Bands, not one long line (2026-11-26 evening, the user: "느슨한 시간축이긴 하지만 너무 좌우로 길게 늘어지면 사람들이
// 한눈에 보지 못하는 문제도 있어. 적당하게 y축도 잘 이용해야 해"; the gen3 LoP board was 4490px wide and 745px high):
// time is kept inside a group's band, not across the board; every band starts at the board's left, the bands stacked top
// to bottom. No wrapping and no shape to aim for (2026-11-26 night, the user: "위아래로 쌓아 한눈에 보이게 하는 건 그냥
// 희망 사항이지 너무 빡세게 금제 넣지마. 그냥 동시에 진행할 수 있는 다른 일들은 위 아래로 표현해달라는 거였어"): a plain chain
// stays one row however long, and work that can go on at the same time stands one above another in one column. No DOM
// here: the tests run it in node.
import { COL, CARD_W, MARGIN, LANE, cardKind, isMemo, isPerson, isGoal, handovers, chainStarts } from './card-geometry.js?v=mx2h00am';

const DAY = 864e5;
// '2026-12-08' -> a day number (days since 1970)
export const dayNum = iso => (/^\d{4}-\d{2}-\d{2}/.test(String(iso || '')) ? Math.round(Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`) / DAY) : null);
// an item's column on the agent's grid (x 0 = the first column), read from the middle of its visible shape, and back
const colOf = (p, s) => (p.x + (s.cx ?? s.w / 2) - MARGIN - CARD_W / 2) / COL;
const xAt = (col, s) => Math.round(MARGIN + CARD_W / 2 + col * COL - (s.cx ?? s.w / 2));

// The room the layout keeps, in px, on the 8px grid: between two lanes of a band (lines run there), between the faint
// backgrounds of two bands, and between the items of parallel work stacked in one column (besides the room what is
// stuck on an item takes over it)
export const LANE_GAP = 56, BAND_GAP = 32, STACK_GAP = 24;
// the goal stands apart at the top right: this far right of the first band when the board leaves it no room there
const GOAL_GAP_X = 64;
// two 일정 of a band on different lanes may share a column when their days lie this close (2026-11-26 night, the judges:
// on the LoP board 4/7 and 4/9, a column each, made a staircase of the deadlines); further apart, the later one stands
// at least a column right
export const CLOSE_DAYS = 3;
// lanes: items whose middles lie within this much of a lane's first item stand on that lane (the agent's y is in tenths
// of a lane, a person often a tenth or two off the work beside it); two lanes keep LANE_STEP between their middles even
// where nothing of one stands over the other
const LANE_SNAP = 0.45 * LANE, LANE_STEP = 32;
// how far right of its card a stack of notes reaches (card-board.js NOTE_OUT, and a little air)
const NOTE_REACH = 48;
// the people who do one work stand together over or under it, side by side, this many at most (two faces with their
// names fit in a column: 2 × 156 + 16 ≤ 348), FACE_GAP apart
export const SIDE_BY_SIDE = 2, FACE_GAP = 16;
// a person over a card that wears notes on its top right stands this far left of the card's middle, so their line drops
// into the card's left part, clear of the notes (2026-11-26 night, the judges: on the gen3 budget board 컨트롤러 연구실
// 교수님's line detoured round the memo on 세 연구실 교수님 확인 into the side where the arrow comes in)
const CLEAR_OF_NOTES = 86;
// A smaller work inside a bigger one (data.partOf, docs/계획_문법.md: "더 작은 일") stands under it in its column, set in
// this far like a subtask in Reminders, CHILD_GAP under it (or under the one before it), joined to it by a thin tie
// (card-board.js partTie), never an arrow (2026-11-27, the judges: on the gen3 lab demo board 하드웨어 준비, part of 데모
// 준비, stood alone under the seminar's date and read as happening at the seminar; the user: "동시에 진행할 수 있는 다른
// 일들은 위 아래로"). (CHILD_GAP: at 28 the smaller card's 30px hover margin lay over the bigger card's NEW pill, which
// hangs 12px under it when notes sit on its top right, and a press on the pill took the smaller card)
export const CHILD_INDENT = 40, CHILD_GAP = 44;

// Two-way pairs of plan links (A → B and B → A; old boards, the gen1 LoP board's 개발 ↔ 관련연구, or two arrows the user
// drew): the order cannot hold both ways, and the board draws the pair as one line with a head at each end.
// -> Map link id -> the id of the link back (both ways)
export function twoWay(plan) {
  const out = new Map(), by = new Map();
  for (const l of plan?.links || []) if (l.from !== l.to) by.set(`${l.from}>${l.to}`, l.id);
  for (const l of plan?.links || []) { const back = by.get(`${l.to}>${l.from}`); if (back && back !== l.id) out.set(l.id, back); }
  return out;
}

// The pass:
//  1. bands: every data.group is a band; work in no group forms one more band (the whole board when there are no
//     groups). A person goes with the work they do (their own lines first), a memo stuck on nothing with the work
//     nearest to it (a person whose work lies in two groups stands in the gutter left of the bands, never inside one: a
//     band holds only its own group's work and its people). The bands keep the agent's order, top to bottom.
//  2. lanes: inside a band the agent's rows stay rows (its y, snapped to lanes).
//  3. columns: inside a band the agent's order of columns is kept and its empty columns go; work that waits on other
//     work stands right after the latest of it, so work that can go on at the same time stands in one column, one over
//     another; what must finish first stands at least a column left of what waits on it (work handed through a person,
//     A → P → B, orders A before B: the person is no step), 일정 keep their dates' order (two on different lanes a few
//     days apart may share a column), dated work stands on its side of each 일정, the work after the goal right of the
//     band's work before it, and two items never share a cell. Across bands an item only never stands left of what it
//     waits on.
//  4. parallel work (the open ends of a fan: work that leads only into one next item, nothing leading into it) stands
//     in one column just left of that item, stacked, the middle one on its row, when no other item stands in that
//     column; then its arrows share one stem.
//  5. people by the work they do: between two of their works standing one over the other in one column; before their
//     work on its lane at the head of the band, or where nothing stands by that lane in that column; else just over or
//     under it, on the side the agent put them. The people of one work stand there side by side. Memos on nothing stand
//     where the agent put them, in the free cell nearest their work.
//  6. heights from what is there: each lane as high as its tallest item and what is stuck on it (a sticky stack over an
//     item, headroom); a lane comes LANE_GAP under the lanes over it only where their items (or an arrow along a lane
//     past a column) stand over its items; a lane of people alone midway between the lanes round it; a band's name over
//     it, BAND_GAP between bands.
//  7. the goal at the top right of the work it is for, inside the board: the band whose work leads to it (along every
//     link of the plan), else the band whose name and work share the most of the goal's words, else the first band.
//     For the first band, at the
//     board's right edge in the first lane's height where nothing stands there, else just right of the band; for a band
//     further down, just right of that band on its first lane. Never in a strip of its own over the board. A person
//     joined only to the goal stands under it.
// A smaller work inside a bigger one (data.partOf) that has no links of its own in the flow stands under the bigger one
// in its column, set in (CHILD_INDENT), its people beside or under it.
// The user's places are not looked at: the pass runs on the layout's places and the board puts the user's places over
// them, so moving one card by hand never makes the others jump. A link the order cannot hold (a way round: A → B → A)
// orders nothing; a date that contradicts the links gives way to them.
// plan; pos: Map id -> { x, y } (the layout's top left, board px); sizes: id -> { w, h, cx, cy } (cx, cy: the middle of
// the visible shape from the top left); headroom(id): px over an item's top that what is stuck on it takes (its notes);
// footroom(id): px under its bottom.
// -> { pos: Map id -> { x, y }, stacks: [{ to, from: [ids, top to bottom], tight }], goal: { x, y } | null (the goal's
//    place, top right), ties: [{ child, parent }] (smaller work stood under the bigger work it is part of), ratio: the
//    board's width over its height (told, never aimed at), shift: { x: 0, y: 0 } (kept for the board: the layout moves
//    everything, so the agent's turning points never hold) }
export function arrangeTime(plan, pos, sizes, { headroom = () => 0, footroom = () => 0 } = {}) {
  const byId = new Map((plan?.nodes || []).map(n => [n.id, n]));
  const placed = [...pos.keys()].filter(id => byId.has(id) && sizes[id]);
  const on = new Set(placed);
  const kind = id => cardKind(byId.get(id));
  const work = id => kind(id) === 'task' || kind(id) === 'deliverable';
  const tile = id => kind(id) === 'milestone';
  const person = id => isPerson(byId.get(id));
  const links = (plan?.links || []).filter(l => on.has(l.from) && on.has(l.to) && l.from !== l.to);
  const cy = id => sizes[id].cy ?? sizes[id].h / 2;
  const ax = id => colOf(pos.get(id), sizes[id]), ay = id => pos.get(id).y + cy(id);
  const at = new Map(placed.map(id => [id, { ...pos.get(id) }]));
  const near = id => links.filter(l => l.from === id || l.to === id).map(l => (l.from === id ? l.to : l.from));
  // (a memo joined to an item is stuck on it: the board puts it there)
  const stuck = id => isMemo(byId.get(id)) && near(id).some(o => !isMemo(byId.get(o)));
  // the flow: work and dates. A person handed work is no step of it any more (card-geometry.js handovers)
  const flow = id => work(id) || tile(id);
  const items = placed.filter(flow);
  const goals = placed.filter(id => isGoal(byId.get(id)));
  // a person joined only to the goal stands by the goal (no line is drawn to the goal, and beside the work they floated
  // with no line at all: 동혁 선배 on the gen3 CHI poster board, 2026-11-26, the judges)
  const byGoal = placed.filter(id => goals.length && person(id) && near(id).length && near(id).every(o => isGoal(byId.get(o))));
  const sats = placed.filter(id => !flow(id) && !isGoal(byId.get(id)) && !stuck(id) && !byGoal.includes(id));
  if (!items.length) return { pos: at, stacks: [], goal: null, ties: [], ratio: 0, shift: { x: 0, y: 0 } };

  // What comes first: links between work and dates, and work handed through a person (A → P → B: A before B). A
  // person's own line to their work says who does it, not when: never ordered. Two dated 일정 go by their dates, not by
  // a link between them.
  const dated = id => dayNum(byId.get(id)?.date?.start) != null;
  const through = [...handovers({ nodes: [...byId.values()], links })].map(([id, to]) => { const l = links.find(x => x.id === id); return l && flow(l.from) && flow(to) ? { id: `${id}>`, from: l.from, to } : null; }).filter(Boolean);
  const order = [...links.filter(l => flow(l.from) && flow(l.to) && !(tile(l.from) && tile(l.to) && dated(l.from) && dated(l.to))), ...through];
  const loop = loopParts(order);
  // Smaller work inside a bigger one (data.partOf) with no links of its own in the flow and no date of its own: it
  // stands under the bigger work (its child; the bigger one never itself a smaller one's)
  const inOrder = new Set(order.flatMap(l => [l.from, l.to]));
  const partOf = id => String(byId.get(id)?.data?.partOf || '').trim();
  const parentOf = new Map(items.filter(id => { const p = partOf(id); return p && p !== id && on.has(p) && work(id) && work(p) && !partOf(p) && !inOrder.has(id) && !dated(id); }).map(id => [id, partOf(id)]));

  // 1. bands: one, the whole board (no rows by group since 2026-11-27, the user: "y축을 의미기반 그룹핑하라고 지시했는데
  // ... 앞뒤 선후에 있는 일이 멀어지는 문제가 있어 이 지침을 없애주면 좋겠어 마찬가지로 그룹 기능도 없애줘"); data.group on old
  // boards is not read. The pass still speaks of bands: one band, ''
  const groupOf = () => '';
  const bandOf = new Map(items.map(id => [id, groupOf(id)]));
  // (a smaller work goes with the bigger one)
  for (const [c, p] of parentOf) bandOf.set(c, bandOf.get(p));
  const apart = (a, b) => Math.hypot((ax(a) - ax(b)) * COL, ay(a) - ay(b));
  const anchor = new Map();
  for (const s of sats) {
    // (a person by the work they do, their own lines out first: someone handed work by the work they do with it)
    const does = links.filter(l => l.from === s && flow(l.to)).map(l => l.to), mine = does.length ? does : near(s).filter(flow), pool = mine.length ? mine : items;
    anchor.set(s, pool.reduce((a, b) => (apart(s, b) < apart(s, a) ? b : a)));
    bandOf.set(s, bandOf.get(anchor.get(s)));
  }
  // every person stands in the board's first column, left of all the work, where the plan starts from them (2026-11-27,
  // the user: "어떤 계획을 세우든 사람 노드로부터 나가는 선으로 시작하면 좋겠어 즉 사람이 가장 왼쪽에 처음 등장해야 해"; a person
  // by the work they do stood in the middle of the board, and it no longer read as person-centred)
  const gutter = new Set(sats.filter(person)), startOf = chainStarts({ nodes: [...byId.values()], links: plan?.links || [] }), firstOf = new Map();
  const members = new Map();
  for (const [id, b] of bandOf) { if (!members.has(b)) members.set(b, []); members.get(b).push(id); }
  const keyOf = b => { const ids = members.get(b).filter(flow); return [Math.round(Math.min(...ids.map(ay)) / 40), Math.min(...ids.map(ax))]; };
  const bands = [...members.keys()].sort((a, b) => { const p = keyOf(a), q = keyOf(b); return p[0] - q[0] || p[1] - q[1]; });

  // 2. lanes: the agent's rows, top to bottom, in each band
  const laneOf = new Map();
  for (const b of bands) {
    let lane = -1, start = -Infinity;
    for (const id of [...members.get(b)].sort((p, q) => ay(p) - ay(q))) { if (ay(id) - start > LANE_SNAP) { lane++; start = ay(id); } laneOf.set(id, lane); }
  }

  // 3. columns
  const lower = new Map();
  for (const b of bands) {
    const ids = members.get(b).filter(flow), xs = [...new Set(ids.map(id => Math.round(ax(id))))].sort((p, q) => p - q);
    for (const id of ids) lower.set(id, xs.indexOf(Math.round(ax(id))));
  }
  const edges = [], outE = new Map(), cross = [];
  const reaches = (from, to) => {
    const seen = new Set([from]), stack = [from];
    while (stack.length) { const id = stack.pop(); if (id === to) return true; for (const e of outE.get(id) || []) if (!seen.has(e.to)) { seen.add(e.to); stack.push(e.to); } }
    return false;
  };
  // (an edge that would close a way round, a date against the links, is not added)
  const add = (from, to, w) => {
    if (from === to || reaches(to, from)) return false;
    const e = { from, to, w }; edges.push(e); if (!outE.has(from)) outE.set(from, []); outE.get(from).push(e); return true;
  };
  for (const l of order) {
    if (loop.get(l.from) != null && loop.get(l.from) === loop.get(l.to)) continue;
    if (bandOf.get(l.from) === bandOf.get(l.to)) add(l.from, l.to, 1); else cross.push(l);
  }
  // the dates, inside a band: 일정 by their days (the same day may share a column, and two on different lanes a few days
  // apart), then dated work against the 일정 (a task with only a due day is that day; one with a span, its span: it may
  // stand across a date inside it)
  const day = id => dayNum(byId.get(id).date.start);
  for (const b of bands) {
    const ids = members.get(b);
    const tiles = ids.filter(id => tile(id) && dated(id)).sort((p, q) => day(p) - day(q) || lower.get(p) - lower.get(q));
    for (let i = 0; i < tiles.length; i++) for (let j = i + 1; j < tiles.length; j++) {
      const p = tiles[i], q = tiles[j];
      if (day(q) > day(p)) add(p, q, day(q) - day(p) > CLOSE_DAYS || laneOf.get(p) === laneOf.get(q) ? 1 : 0);
    }
    for (const t of ids.filter(id => work(id) && dated(id)).sort((p, q) => day(p) - day(q))) {
      const s = day(t), e = dayNum(byId.get(t).date.end) ?? s;
      for (const p of tiles) { const d = day(p); if (d < s) add(p, t, 1); else if (e <= d) add(t, p, 1); }
    }
  }
  // the work after the goal (old boards whose goal is a dated event): right of the band's work before it
  const after = new Set(), walk = goals.slice();
  while (walk.length) { const id = walk.pop(); for (const l of plan?.links || []) { const t = byId.get(l.to); if (l.from === id && t && !after.has(t.id) && !isGoal(t) && !isMemo(t) && !isPerson(t)) { after.add(t.id); walk.push(t.id); } } }
  const pseudo = [];
  for (const b of bands) {
    const ids = members.get(b).filter(flow);
    if (!ids.some(id => after.has(id))) continue;
    const G = `\u0000goal:${b}`; pseudo.push(G); lower.set(G, -Infinity);
    for (const id of ids) if (!after.has(id)) add(id, G, 0);
    for (const id of ids) if (after.has(id)) add(G, id, 1);
  }
  // Work that waits on other work stands right after the latest of it, not where the agent put it further right, so
  // work that can go on at the same time stands in one column, one over another (2026-11-26 night, the user: "그냥 동시에
  // 진행할 수 있는 다른 일들은 위 아래로 표현해달라는 거였어"; on the gen3 LoP board 보충 영상 만들기 stood a column right of
  // 논문 쓰기, both waiting only on 개발). Work that waits on nothing keeps the agent's column.
  for (const e of edges) lower.set(e.to, -Infinity);
  const col = new Map();
  const solve = () => {
    const all = [...items, ...pseudo], indeg = new Map(all.map(id => [id, 0]));
    for (const e of edges) indeg.set(e.to, indeg.get(e.to) + 1);
    const queue = all.filter(id => !indeg.get(id)), seq = [];
    while (queue.length) { const id = queue.shift(); seq.push(id); for (const e of outE.get(id) || []) { indeg.set(e.to, indeg.get(e.to) - 1); if (!indeg.get(e.to)) queue.push(e.to); } }
    for (const id of all) col.set(id, lower.get(id));
    for (const id of seq) for (const e of outE.get(id) || []) if (col.get(e.from) + e.w > col.get(e.to)) col.set(e.to, col.get(e.from) + e.w);
  };
  // two items of a band never share a cell: on a lane, the right one moves a column right (and what waits on it)
  const unshare = () => {
    for (let guard = 0; guard < 60; guard++) {
      solve();
      let moved = false;
      for (const b of bands) {
        const lanes = new Map();
        // (a smaller work takes no cell of its own: it stands under the bigger one, step 4)
        for (const id of members.get(b).filter(flow)) { if (parentOf.has(id)) continue; const k = laneOf.get(id); if (!lanes.has(k)) lanes.set(k, []); lanes.get(k).push(id); }
        for (const list of lanes.values()) {
          list.sort((p, q) => col.get(p) - col.get(q) || ax(p) - ax(q));
          for (let i = 1; i < list.length; i++) if (col.get(list[i]) < col.get(list[i - 1]) + 1) { col.set(list[i], col.get(list[i - 1]) + 1); lower.set(list[i], col.get(list[i])); moved = true; }
        }
      }
      if (!moved) break;
    }
  };
  unshare();

  // 4. parallel work: the open ends of a fan, each leading only into the same item (work with earlier steps of its own
  // keeps its row, the end of its chain: on the gen2 budget board 예산안 취합 and 교수님 확인 both lead only into 제출,
  // and stacking them tore 취합 from the three budgets it gathers)
  const succ = new Map(), pred = new Set(order.map(l => l.to));
  for (const l of order) { if (!succ.has(l.from)) succ.set(l.from, new Set()); succ.get(l.from).add(l.to); }
  const fans = [];
  for (const s of items) {
    const from = [...new Set(order.filter(l => l.to === s).map(l => l.from))].filter(u => work(u) && succ.get(u)?.size === 1 && !pred.has(u) && bandOf.get(u) === bandOf.get(s));
    if (from.length >= 2) fans.push({ to: s, from: from.sort((p, q) => Math.round(ay(p) / 40) - Math.round(ay(q) / 40) || ax(p) - ax(q)) });
  }
  // A stack of parallel work stands one under another in the column just left of the item it leads into, the middle one
  // on its row, where no other item stands in that column of its band; then its arrows share one stem. A person never
  // stands in it (2026-11-26 night, the judges: on the advisor board 나 stood between the two results, its line meeting the
  // card just under one input's arrowhead and the other input pushed round to the card's bottom): people come after.
  const stacks = [];
  for (const f of fans.sort((p, q) => col.get(q.to) - col.get(p.to))) {
    const c = col.get(f.to) - 1, b = bandOf.get(f.to);
    const blocked = members.get(b).some(id => flow(id) && !parentOf.has(id) && !f.from.includes(id) && col.get(id) === c) || f.from.some(u => col.get(u) > c);
    if (!blocked) for (const u of f.from) { col.set(u, c); lower.set(u, c); }
    stacks.push({ to: f.to, from: f.from, tight: !blocked, order: blocked ? null : f.from });
  }
  const inStack = new Map(stacks.filter(s => s.order).flatMap(s => s.order.map(u => [u, s])));
  // A smaller work stands in the bigger one's column, half a lane under it (several one under another, in the agent's
  // order); a bigger work stacked as parallel input keeps its smaller work where the agent put it
  const kidsOf = new Map();
  for (const [c, p] of [...parentOf]) {
    if (inStack.has(p)) { parentOf.delete(c); continue; }
    if (!kidsOf.has(p)) kidsOf.set(p, []);
    kidsOf.get(p).push(c);
  }
  for (const [p, cs] of kidsOf) cs.sort((u, v) => ay(u) - ay(v) || ax(u) - ax(v)).forEach((c, i) => { col.set(c, col.get(p)); laneOf.set(c, laneOf.get(p) + 0.5 + i * 0.01); });
  // the empty columns of a band go (a stack moved right leaves them at its band's start); then an item never stands left
  // of what it waits on in another band
  for (const b of bands) {
    const ids = members.get(b).filter(flow), used = [...new Set(ids.map(id => col.get(id)))].sort((p, q) => p - q);
    for (const id of ids) col.set(id, used.indexOf(col.get(id)));
  }
  for (let guard = 0; guard < bands.length; guard++) {
    let moved = false;
    for (const l of cross) {
      const need = col.get(l.from) - col.get(l.to); if (need <= 0) continue;
      for (const id of members.get(bandOf.get(l.to)).filter(flow)) col.set(id, col.get(id) + need);
      moved = true;
    }
    if (!moved) break;
  }
  // a stack's items top to bottom with the room over and under each; the middle one on its item's row
  for (const st of stacks.filter(s => s.order)) {
    const m = st.order, offs = [], k = m.length;
    let y = 0;
    m.forEach((u, i) => { if (i) y += headroom(u); offs.push(y); y += sizes[u].h + footroom(u) + STACK_GAP; });
    st.offs = offs;
    st.mid = k % 2 ? offs[(k - 1) / 2] + cy(m[(k - 1) / 2]) : (offs[k / 2 - 1] + sizes[m[k / 2 - 1]].h + footroom(m[k / 2 - 1]) + offs[k / 2]) / 2;
    st.up = st.mid + headroom(m[0]);
    st.down = offs[k - 1] + sizes[m[k - 1]].h + footroom(m[k - 1]) - st.mid;
    st.w = Math.max(...m.map(u => sizes[u].w));
  }

  // 5. People by the work they do (2026-11-26 night, the judges: a face's place said one thing and its line another;
  // 보행 연구실 교수님 stood under 학교 연구팀에 제출 on the budget board, his line running back to 세 연구실 교수님 확인, and
  // 승준 선배 under 데모 먼저 보여 주기 on the lab demo board, his line running sideways to 하드웨어 준비). A place is a band, a
  // lane (a person just over or under a lane stands on a lane of its own, half a lane off) and a column.
  const laneAt = new Map(items.map(id => [id, inStack.has(id) ? laneOf.get(inStack.get(id).to) : laneOf.get(id)]));
  // the lanes the items take in each column of a band (a stack fills its column round its item's lane)
  const filled = new Map();
  for (const id of items) {
    const key = `${bandOf.get(id)}|${col.get(id)}`, k = laneAt.get(id);
    if (!filled.has(key)) filled.set(key, []);
    filled.get(key).push(...(inStack.has(id) ? [k - 1, k, k + 1] : [k]));
  }
  const lanesIn = (b, c) => filled.get(`${b}|${c}`) || [];
  // a place holds the people of one work (or of one pair of works), side by side, SIDE_BY_SIDE at most
  const spot = new Map(), places = new Map();
  const free = (b, k, c, a = null) => {
    if (lanesIn(b, c).includes(k)) return false;
    const p = places.get(`${b}|${k}|${c}`);
    return !p || (a != null && p.a === a && p.ids.length < SIDE_BY_SIDE);
  };
  const put = (s, b, k, c, a = null, over = null) => { const key = `${b}|${k}|${c}`; if (!places.has(key)) places.set(key, { a, ids: [], over }); places.get(key).ids.push(s); spot.set(s, { k, c }); };
  const firstCol = b => Math.min(...members.get(b).filter(flow).map(id => col.get(id)));
  for (const s of sats.slice().sort((p, q) => ay(p) - ay(q) || ax(p) - ax(q))) {
    const a = anchor.get(s), b = bandOf.get(s), k = laneOf.get(s), lo = firstCol(b), ka = laneAt.get(a), ca = col.get(a);
    // (a person in the first column, on the lane of their first work, the leftmost of it, then the top; when another person
    // stands there, the next free half lane under it, so the people of one row stand one under another (a lane of its own,
    // a thousandth off: a smaller work's lane is its bigger work's + 0.5, and a face sharing it pushed the smaller work down)
    if (gutter.has(s)) {
      // (their work as their lines are drawn: where the flow of what they are joined to starts (chainStarts), and the work
      // a memo they are joined to sits on, card-board.js throughNote)
      // (every link of the plan: a memo stuck on a card may not be placed yet)
      const every = (plan?.links || []).filter(l => l.from !== l.to);
      const ends = every.filter(l => l.from === s || l.to === s).map(l => (l.from === s ? startOf.get(l.id) || l.to : l.from));
      // (a memo's work: the first item it is joined to that is not a person, as card-board.js memoHosts sticks it)
      const noteHost = m => every.map(l => (l.from === m ? l.to : l.to === m ? l.from : null)).find(o => o && byId.has(o) && !isPerson(byId.get(o)) && !isMemo(byId.get(o)));
      const mine = [...new Set(ends.map(id => (isMemo(byId.get(id)) ? noteHost(id) : id)))].filter(id => id && flow(id) && col.has(id));
      const first = mine.length ? mine.reduce((p, q) => (col.get(q) < col.get(p) || (col.get(q) === col.get(p) && laneAt.get(q) < laneAt.get(p)) ? q : p)) : a;
      // (a smaller work's lane, its bigger work's + 0.5: the face on a lane of its own beside it, so it never pushes the
      // smaller work off its place right under the bigger one)
      const k0 = laneAt.get(first) ?? k, own = Math.abs(k0 - Math.round(k0)) > 0.01;
      const ks = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, -0.5, -1].map(d => (d || own ? k0 + d + 0.001 : k0));
      if (mine.length) firstOf.set(s, first);
      put(s, b, ks.find(x => free(b, x, lo - 1)) ?? k0, lo - 1);
      continue;
    }
    if (person(s) && !inStack.has(a)) {
      // between two of their works standing one over the other in one column, nothing between them (나 between the
      // thesis board's two rows; on the patent board between 발표 자료 준비 and 변리사 상담, its line had U-turned under
      // its own name)
      const mine = near(s).filter(id => flow(id) && bandOf.get(id) === b && !inStack.has(id));
      let best = null;
      for (const u of mine) for (const v of mine) {
        const c = col.get(u), ku = laneAt.get(u), kv = laneAt.get(v);
        if (c !== col.get(v) || ku >= kv || lanesIn(b, c).some(x => x > ku && x < kv)) continue;
        const pair = `${u}|${v}`, d = apart(s, u) + apart(s, v);
        if (free(b, (ku + kv) / 2, c, pair) && (!best || d < best.d)) best = { k: (ku + kv) / 2, c, d, pair };
      }
      if (best) { put(s, b, best.k, best.c, best.pair); continue; }
      // before its work on the work's lane (after it, where the agent put it after), where nothing stands by that lane in
      // that column, so the person does not read as standing with a card over or under it; at the head of the band too
      // (2026-11-27, the judges: on the LoP board 윤준우, before 12/15 at the band's head, stood right under the thesis
      // draft and read as its owner; he now goes over or under his own 12/15)
      if (k === ka) {
        const c = ca + (ax(s) - ax(a) > 0.2 ? 1 : -1), there = lanesIn(b, c);
        if (!there.some(x => Math.abs(x - ka) <= 1) && free(b, ka, c, a)) { put(s, b, ka, c, a); continue; }
      }
      // just over or under it, on the side the agent put them (under when level), the people of one work side by side;
      // else on the other side, else over or under the columns beside
      const side = k < ka || (k === ka && ay(s) < ay(a) - LANE_SNAP) ? -1 : 1;
      const tries = [[side, ca], [-side, ca], [side, ca + 1], [side, ca - 1], [-side, ca + 1], [-side, ca - 1]];
      const [sd, c] = tries.find(([d, x]) => free(b, ka + d / 2, x, a)) || tries[0];
      put(s, b, ka + sd / 2, c, a, sd < 0 && c === ca ? a : null);
      continue;
    }
    // a memo on nothing (or a person whose work is stacked): on the agent's lane, the free column nearest its work
    const want = k === ka ? ca + (ax(s) - ax(a) > 0.2 ? 1 : -1) : ca, dir = ax(s) >= ax(a) ? 1 : -1;
    put(s, b, k, [0, dir, -dir, 2 * dir, -2 * dir, 3 * dir, -3 * dir].map(d => want + d).filter(x => x >= lo - 1).find(x => free(b, k, x)) ?? want);
  }
  // side by side in one place, the whole group on the column's middle; one person alone over a card that wears notes
  // stands left of its middle (CLEAR_OF_NOTES). A smaller work is set in (CHILD_INDENT), and the people over or under it
  // with it
  const dx = new Map();
  for (const p of places.values()) {
    const kid = p.a != null && parentOf.has(p.a) && spot.get(p.ids[0])?.c === col.get(p.a) ? CHILD_INDENT : 0;
    if (p.ids.length > 1) {
      const ws = p.ids.map(id => sizes[id].w), total = ws.reduce((s, w) => s + w, 0) + FACE_GAP * (ws.length - 1);
      let x = -total / 2;
      p.ids.forEach((id, i) => { dx.set(id, Math.round(x + ws[i] / 2) + kid); x += ws[i] + FACE_GAP; });
    } else if (p.over && headroom(p.over)) dx.set(p.ids[0], -CLEAR_OF_NOTES + kid);
    else if (kid) dx.set(p.ids[0], kid);
  }
  for (const c of parentOf.keys()) dx.set(c, CHILD_INDENT);

  // 6. heights from what stands there
  const lc = new Map(), lk = new Map();
  for (const id of items) { lc.set(id, col.get(id)); lk.set(id, laneAt.get(id)); }
  for (const [s, p] of spot) { lc.set(s, p.c); lk.set(s, p.k); }
  const gut = Math.max(0, -Math.min(...lc.values()));
  const xOf = id => xAt(lc.get(id) + gut, sizes[id]) + (dx.get(id) || 0);
  // A lane comes LANE_GAP under the lanes over it only where their items stand over its items (a stack of parallel
  // work, or a person's face, makes only its own column taller, not the whole row: on the gen3 budget board the three
  // stacked budgets pushed 컨트롤러 연구실 교수님 high over 확인); a lane of people alone stands midway between the lanes
  // round it (나 between the thesis board's two rows)
  const out = new Map(), rowOf = new Map();
  let y = MARGIN, firstRow = null, bottom = MARGIN;
  for (const b of bands) {
    const top = y;
    const ids = members.get(b).filter(id => lk.has(id) && !inStack.has(id));
    const here = stacks.filter(s => s.order && bandOf.get(s.to) === b);
    const lanes = [...new Set([...ids.map(id => lk.get(id)), ...here.map(s => lk.get(s.to))])].sort((p, q) => p - q);
    const boxes = new Map(lanes.map(k => [k, []]));
    const left = (c, w) => MARGIN + CARD_W / 2 + c * COL - w / 2;
    // (fam: a bigger work and its smaller work, CHILD_GAP apart instead of a lane's gap)
    for (const id of ids) { const x = xOf(id); boxes.get(lk.get(id)).push({ fam: parentOf.get(id) ?? (kidsOf.has(id) ? id : null), x0: x, x1: x + sizes[id].w + (headroom(id) ? NOTE_REACH : 0), up: cy(id) + headroom(id), down: sizes[id].h - cy(id) + footroom(id), sat: !flow(id) }); }
    for (const s of here) { const x = left(lc.get(s.from[0]) + gut, s.w); boxes.get(lk.get(s.to)).push({ x0: x, x1: x + s.w + NOTE_REACH, up: s.up, down: s.down }); }
    // (an arrow along a lane past a column takes that column at its height: a person over the work of the lane under it
    // stood on the way of 예산안 취합 → 학교 연구팀에 제출 on the gen2 budget board, and the arrow humped over his face)
    for (const l of order) {
      if (!ids.includes(l.from) || !ids.includes(l.to) || lk.get(l.from) !== lk.get(l.to) || lc.get(l.to) - lc.get(l.from) < 2) continue;
      boxes.get(lk.get(l.from)).push({ x0: xOf(l.from) + sizes[l.from].w, x1: xOf(l.to), up: 14, down: 14 });
    }
    const over = (u, v) => u.x0 < v.x1 + 24 && v.x0 < u.x1 + 24;
    const mid = new Map(), done = [];
    for (const k of lanes) {
      const bs = boxes.get(k);
      let c = top + Math.max(...bs.map(v => v.up));
      for (const p of done) for (const u of boxes.get(p)) for (const v of bs) if (over(u, v)) c = Math.max(c, mid.get(p) + u.down + (u.fam && u.fam === v.fam ? CHILD_GAP : LANE_GAP) + v.up);
      if (done.length) c = Math.max(c, mid.get(done.at(-1)) + LANE_STEP);
      mid.set(k, c); done.push(k);
    }
    lanes.forEach((k, i) => {
      const bs = boxes.get(k);
      if (i === 0 || i === lanes.length - 1 || !bs.every(v => v.sat)) return;
      let lo2 = top + Math.max(...bs.map(v => v.up)), hi = Infinity;
      for (const p of lanes) if (p !== k) for (const u of boxes.get(p)) for (const v of bs) if (over(u, v)) { if (mid.get(p) < mid.get(k)) lo2 = Math.max(lo2, mid.get(p) + u.down + LANE_GAP + v.up); else hi = Math.min(hi, mid.get(p) - u.up - LANE_GAP - v.down); }
      const want = (mid.get(lanes[i - 1]) + mid.get(lanes[i + 1])) / 2;
      if (want >= lo2 && want <= hi) mid.set(k, want);
    });
    firstRow ??= mid.get(lanes[0]);
    rowOf.set(b, mid.get(lanes[0]));
    for (const id of ids) out.set(id, { x: xOf(id), y: Math.round(mid.get(lk.get(id)) - cy(id)) });
    for (const s of here) s.order.forEach((u, i) => out.set(u, { x: xAt(lc.get(s.from[0]) + gut, sizes[u]), y: Math.round(mid.get(lk.get(s.to)) - s.mid + s.offs[i]) }));
    const end = Math.max(...lanes.map(k => mid.get(k) + Math.max(...boxes.get(k).map(v => v.down))));
    bottom = end;
    y = bottom + BAND_GAP;
  }

  // 6b. A face in the first column whose line to its first work would run under another card moves up or down the column
  // to where it runs clear (2026-11-27: 동혁형's line ran under 추가 실험 결과 정리 on its way to 심사용 원고 마무리 and seemed
  // to join it; lines may pass under cards, but a person's first line should not). The line as card-board.js draws it:
  // out of the face's right, into the work's left, its control points half the way along.
  const cardBox = id => { const p = out.get(id); return p && { x: p.x, y: p.y - headroom(id), w: sizes[id].w + (headroom(id) ? NOTE_REACH : 0), h: sizes[id].h + headroom(id) + footroom(id) }; };
  const others = [...out.keys()].filter(id => !gutter.has(id));
  const faces = [...gutter].filter(id => out.has(id)).sort((p, q) => out.get(p).y - out.get(q).y), settled = [];
  for (const sid of faces) {
    const f = out.get(sid), fs = sizes[sid], first = firstOf.get(sid), w = first && out.get(first);
    const room = y => !settled.some(o => y < o.y + o.h + STACK_GAP && o.y < y + fs.h + STACK_GAP);
    if (!w) { settled.push({ y: f.y, h: fs.h }); continue; }
    const Q = { x: w.x, y: w.y + cy(first) }, x0 = f.x + (fs.cx ?? fs.w / 2) + 46;
    const runs = y => {
      const P = { x: x0, y: y + cy(sid) }, k = Math.max(40, (Q.x - P.x) / 2);
      for (let i = 1; i < 24; i++) {
        const t = i / 24, u = 1 - t;
        const x = u * u * u * P.x + 3 * u * u * t * (P.x + k) + 3 * u * t * t * (Q.x - k) + t * t * t * Q.x, yy = u * u * u * P.y + 3 * u * u * t * P.y + 3 * u * t * t * Q.y + t * t * t * Q.y;
        if (others.some(id => id !== first && (() => { const b = cardBox(id); return b && x > b.x && x < b.x + b.w && yy > b.y - 2 && yy < b.y + b.h + 2; })())) return false;
      }
      return true;
    };
    const level = Math.round(Q.y - cy(sid));
    const tries = [f.y, level, ...Array.from({ length: 16 }, (_, i) => f.y + (i % 2 ? -1 : 1) * 24 * Math.ceil((i + 1) / 2))].filter(y => y >= MARGIN);
    const y = tries.find(t => room(t) && runs(t)) ?? tries.find(room) ?? f.y;
    out.set(sid, { x: f.x, y }); settled.push({ y, h: fs.h });
    bottom = Math.max(bottom, y + fs.h);
  }

  // 7. The goal at the top right of the work it is for, inside the board (2026-11-26 night: over the rest it stood alone
  // in an empty strip of its own on the thesis, budget, patent and lab demo boards; 2026-11-27, the judges: on the LoP
  // board it stood at the end of the CHI 포스터 band's row, right after the poster's deadline, as if the poster led to the
  // UIST paper, and made the board a column wider). Its band: the one whose work leads to it along every link of the
  // plan (the arrows into it are never drawn), else the one that shares the most of its words, else the first. In the
  // first band: at the board's right edge in the first lane's height where nothing stands there, else just right of the
  // band; in a band further down: just right of that band, on its first lane; further right while something reaches
  // there. A person joined only to the goal stands under it; more goals under the first.
  const leads = new Set(), into = new Map();
  for (const l of plan?.links || []) if (byId.has(l.from) && byId.has(l.to) && l.from !== l.to) { if (!into.has(l.to)) into.set(l.to, []); into.get(l.to).push(l.from); }
  for (const next = [...goals]; next.length;) { const id = next.pop(); for (const f of into.get(id) || []) if (on.has(f) && flow(f) && !leads.has(f)) { leads.add(f); next.push(f); } }
  // (when no link says it: the band whose name holds more of the goal's words than any other band's name, as "Library of
  // Papers로 UIST 2027 투고" and the bands "UIST 논문" (gen3), "Library of Papers (UIST 27)" (gen5, whose UIST deadlines
  // carry no date) and "Library of Papers / UIST 27" (gen4). Not the words of the work: every band has some (제출, 2027,
  // and 투고 in the gen4 CHI band's "CHI 2027 Poster 투고 마감"). Not the band of the plan's latest date: on the gen5 board
  // of a professor's three students the goal is for all three bands, and that put it by the last one at the bottom)
  const words = s => String(s || '').toLowerCase().split(/[\s·,.()[\]/:~-]+/).map(w => w.replace(/(으로|로|을|를|의|에|와|과|은|는)$/, '')).filter(w => w.length >= 2);
  const goalWords = [...new Set(goals.flatMap(id => words(byId.get(id)?.name)))];
  const [top, next] = bands.map(b => [b, goalWords.filter(w => b.toLowerCase().includes(w)).length]).sort((p, q) => q[1] - p[1]);
  const named = top?.[1] > 0 && top[1] > (next?.[1] ?? 0) ? top[0] : null;
  const home = bands.find(b => members.get(b).some(id => leads.has(id))) ?? named ?? bands[0];
  let right = 0;
  for (const [id, p] of out) right = Math.max(right, p.x + sizes[id].w);
  const solid = [...out].map(([id, p]) => ({ x: p.x, y: p.y - headroom(id), w: sizes[id].w + (headroom(id) ? NOTE_REACH : 0), h: sizes[id].h + headroom(id) + footroom(id) }));
  const hits = r => solid.filter(o => r.x < o.x + o.w + 32 && o.x < r.x + r.w + 32 && r.y < o.y + o.h + 32 && o.y < r.y + r.h + 32);
  let goal = null, w = right + MARGIN, h = bottom + MARGIN;
  if (goals.length) {
    const g = goals[0], gs = sizes[g], gh = headroom(g);
    const tall = goals.reduce((sum, id, i) => sum + sizes[id].h + (i ? headroom(id) + LANE_GAP : 0), 0) + byGoal.reduce((sum, id) => sum + 24 + sizes[id].h, 0);
    const area = (x, y) => ({ x, y: y - gh, w: gs.w + (gh ? NOTE_REACH : 0), h: tall + gh });
    const rowY = row => Math.max(MARGIN + gh, Math.round(row - (gs.cy ?? gs.h / 2)));
    // (just right of a band, further right while something reaches there)
    const past = (b, y) => {
      let x = Math.max(...[...out].filter(([id]) => bandOf.get(id) === b && !gutter.has(id)).map(([id, p]) => p.x + sizes[id].w + (headroom(id) ? NOTE_REACH - 4 : 0))) + GOAL_GAP_X;
      for (let guard = 0; guard < 40; guard++) { const hit = hits(area(x, y)); if (!hit.length) break; x = Math.max(x + 8, ...hit.map(o => o.x + o.w + GOAL_GAP_X)); }
      return x;
    };
    // the top right, as for the first band: at the board's right edge in the first lane's height, else just right of the
    // first band. A band further down: just right of it on its first lane, unless that widens the board more than the top
    // right does (the gen4 LoP board's UIST band is its widest: the goal would add a column; standing at the board's edge
    // inside that band, it split the band's background in two)
    const topY = rowY(firstRow), topX = (x => (hits(area(x, topY)).length ? past(bands[0], topY) : x))(Math.round(right - gs.w));
    const low = home !== bands[0] && rowY(rowOf.get(home)), lowX = low !== false && past(home, low);
    const wider = x => Math.max(0, x + gs.w - right);
    const [x, gy] = low !== false && wider(lowX) <= wider(topX) ? [lowX, low] : [topX, topY];
    goal = { x, y: gy };
    let gy2 = gy;
    goals.forEach((id, i) => { if (i) gy2 += headroom(id); at.set(id, { x, y: gy2 }); gy2 += sizes[id].h + LANE_GAP; });
    let below = gy2 - LANE_GAP + 24;
    for (const id of byGoal) { at.set(id, { x: Math.round(x + gs.w / 2 - (sizes[id].cx ?? sizes[id].w / 2)), y: below }); below += sizes[id].h + 24; }
    w = Math.max(w, x + gs.w + (gh ? NOTE_REACH : 0) + MARGIN); h = Math.max(h, gy + tall + MARGIN);
  }
  for (const [id, p] of out) at.set(id, p);
  return { pos: at, stacks: stacks.map(({ to, from, tight }) => ({ to, from, tight })), goal, ties: [...parentOf].map(([child, parent]) => ({ child, parent })), ratio: Math.round((w / h) * 100) / 100, shift: { x: 0, y: 0 } };
}


// the strongly connected parts of the order's links with more than one item (Tarjan): id -> part number
function loopParts(links) {
  const out = new Map(), adj = new Map();
  for (const l of links) { if (!adj.has(l.from)) adj.set(l.from, []); adj.get(l.from).push(l.to); }
  const index = new Map(), low = new Map(), stack = [], on = new Set();
  let i = 0, part = 0;
  const visit = v => {
    index.set(v, i); low.set(v, i); i++; stack.push(v); on.add(v);
    for (const w of adj.get(v) || []) {
      if (!index.has(w)) { visit(w); low.set(v, Math.min(low.get(v), low.get(w))); }
      else if (on.has(w)) low.set(v, Math.min(low.get(v), index.get(w)));
    }
    if (low.get(v) === index.get(v)) {
      const comp = [];
      let w;
      do { w = stack.pop(); on.delete(w); comp.push(w); } while (w !== v);
      if (comp.length > 1) { for (const x of comp) out.set(x, part); part++; }
    }
  };
  for (const v of adj.keys()) if (!index.has(v)) visit(v);
  return out;
}

// The goal's short name for the small flags at the work that leads only to it or only follows it (2026-11-26: a bare
// flag did not say it was the goal): its last words up to ten letters, whole words only, never cut with "…"
// ("석사 학위논문 디펜스" -> "학위논문 디펜스", "Library of Papers로 UIST 27 투고" -> "UIST 27 투고")
export function goalShort(name, max = 10) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '최종 목표';
  let out = words.at(-1);
  for (let i = words.length - 2; i >= 0; i--) { const next = `${words[i]} ${out}`; if (next.length > max) break; out = next; }
  return out;
}

// ---------- Held places ----------
// A tick moves nothing, an arrow drawn or removed by the user moves nothing (2026-11-27, the user: "체크하면 전체
// 다이어그램이 막 꿀렁거리고, 화살표 하나 새로 그리니깐 막 전체 다이어그램이 다 움직여. 이런점이 일관성을 헤치는 것 같아"). The
// board was laid out anew from the layout agent's places on every drawing (arrangeTime), so a card 26px shorter after a
// tick slid its row by 13px, and an arrow between two stacked works pushed the whole chain after them a column right.
// Now the board keeps the places last settled on screen (card-board.js, held) and lays itself out anew only when its
// structure changed: an item came or went, an item's kind, group or day changed, the layout agent gave new places (the
// AI's change, 자동 배치), or the board is shown another way (the paper figure, a look). Links are compared apart from
// that: an arrow the user drew keeps every place unless it contradicts the order (makeRoom); one removed keeps them all
// (gaps close only with 자동 배치).

// a short stable hash of a string (FNV-1a), for keys kept in the browser
export function hashText(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
const LAYOUT_RULES = 3;
// what the board's places hang on: its items (id, kind, days) and the layout agent's places (and when they were
// made); mode: how the board is shown (the paper figure, a look), which changes the items' sizes
export function structureKey(plan, layout, mode = '') {
  const items = (plan?.nodes || []).map(n => [n.id, n.kind || n.type || '', n.date?.start || '', n.date?.end || ''].join('|')).sort();
  const agent = layout?.nodes ? Object.entries(layout.nodes).map(([id, p]) => `${id}@${p?.x},${p?.y}`).sort() : [];
  // (LAYOUT_RULES: the version of the pass; places held under older rules are laid anew once: 2 since 2026-11-27, no
  // bands, people in the first column; 3 the same evening, a person's line never under another card)
  return hashText(`${LAYOUT_RULES}#${items.join(';')}#${agent.join(';')}#${layout?.at || ''}#${mode}`);
}
// a link as compared between two drawings (a line whose end was moved to another card is another link)
export const linkSig = l => `${l.id}:${l.from}>${l.to}`;

// An arrow drawn by the user (added: links not there when the places were settled) moves nothing when its end stands in
// the same column as its start (stacked work) or right of it. Only when its end stands left of its start (the order the
// board shows is contradicted) does the end move right by whole columns to one column past the start, and what follows
// it moves too where it would otherwise stand left of what it waits on (what already stood left, a band wrapped onto a
// next line, stays); their notes and the people who do only that work go along; nobody else, no other band. An arrow
// that closes a loop moves nothing. A moved card that would land on another item goes a column further.
// pos: id -> { x, y } (the places now, the user's own included); sizes: id -> { w, h, cx? }; host: memo id -> its
// item; fixed: ids placed by hand (never moved). -> Map id -> { x, y } of what moves
export function makeRoom(plan, pos, sizes, added, { host = new Map(), fixed = new Set() } = {}) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n]));
  const work = id => { const n = nodes.get(id); return !!n && !isPerson(n) && !isMemo(n) && !host.has(id); };
  const order = (plan?.links || []).filter(l => work(l.from) && work(l.to) && l.from !== l.to);
  const next = new Map();
  for (const l of order) { if (!next.has(l.from)) next.set(l.from, []); next.get(l.from).push(l.to); }
  const mid = id => pos.get(id).x + (sizes[id]?.cx ?? (sizes[id]?.w || CARD_W) / 2);
  const reaches = (a, b) => { const seen = new Set([a]), q = [a]; while (q.length) { const c = q.shift(); if (c === b) return true; for (const d of next.get(c) || []) if (!seen.has(d)) { seen.add(d); q.push(d); } } return false; };
  const shift = new Map();
  for (const l of added || []) {
    if (!work(l.from) || !work(l.to) || !pos.has(l.from) || !pos.has(l.to) || fixed.has(l.to)) continue;
    if (reaches(l.to, l.from)) continue;
    const at = mid(l.from) + (shift.get(l.from) || 0), mine = mid(l.to) + (shift.get(l.to) || 0);
    if (mine >= at - COL / 2) continue;
    shift.set(l.to, (shift.get(l.to) || 0) + (Math.round((at - mine) / COL) + 1) * COL);
  }
  if (!shift.size) return new Map();
  const box = (id, dx = 0) => { const p = pos.get(id), s = sizes[id] || {}; return { x: p.x + dx, y: p.y, w: s.w || CARD_W, h: s.h || 80 }; };
  const meets = (a, b, m = 8) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
  let riders = new Map();
  for (let round = 0; round < 8; round++) {
    // what follows a moved card, where it would now stand left of it (it stood right of it before)
    const q = [...shift.keys()];
    for (let guard = 0; q.length && guard < 2000; guard++) {
      const c = q.shift(), at = mid(c) + shift.get(c);
      for (const s of next.get(c) || []) {
        if (fixed.has(s) || !pos.has(s) || mid(s) < mid(c) + COL / 2) continue;
        const mine = mid(s) + (shift.get(s) || 0);
        if (mine >= at + COL / 2) continue;
        shift.set(s, (shift.get(s) || 0) + (Math.round((at - mine) / COL) + 1) * COL); q.push(s);
      }
    }
    // the notes on a moved item, and a person whose work all moved by the same amount, go along
    riders = new Map();
    for (const id of pos.keys()) {
      const n = nodes.get(id); if (!n || !isPerson(n) || fixed.has(id)) continue;
      const mine = [...new Set((plan.links || []).flatMap(l => (l.from === id ? [l.to] : l.to === id ? [l.from] : [])).filter(work))];
      const by = new Set(mine.map(w => shift.get(w)));
      if (mine.length && by.size === 1 && !by.has(undefined)) riders.set(id, [...by][0]);
    }
    for (const [m, h] of host) if (pos.has(m) && !fixed.has(m) && (shift.has(h) || riders.has(h))) riders.set(m, shift.get(h) ?? riders.get(h));
    // a moved card that would land on an item that stays goes one column further (and what follows it, next round)
    const staying = [...pos.keys()].filter(id => !shift.has(id) && !riders.has(id) && sizes[id]).map(id => box(id));
    let bumped = false;
    for (const [id, dx] of shift) if (staying.some(b => meets(box(id, dx), b))) { shift.set(id, dx + COL); bumped = true; }
    if (!bumped) break;
  }
  const out = new Map();
  for (const [id, dx] of [...shift, ...riders]) if (dx) out.set(id, { x: pos.get(id).x + dx, y: pos.get(id).y });
  return out;
}
