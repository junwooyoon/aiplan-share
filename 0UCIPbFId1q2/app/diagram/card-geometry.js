// What the card board and its layout agent share (2026-11-25, after the design workshop and a talk with 동혁):
// the board's units, the thesis's six kinds, which links are drawn as the plan's flow, what a picked item touches,
// and the preset portraits. No DOM here: the server (lib/card-layout.mjs) uses it too.

// One unit on the layout agent's grid: x 1 = a card column, y 1 = a lane. A position is the middle of the card,
// so x + 0.5 and y + 0.5 are the empty corridors between cards, where lines can run.
// (larger cards and type since 2026-11-26, the user: the text was too small to read on the board)
export const CARD_W = 252, COL = 348, LANE = 176, MARGIN = 40;
// a person: the face and a name that wraps rather than being cut (2026-11-26: "우리 연구실 교..."); the goal is the one
// card a little wider, its name long and standing apart (2026-11-26 evening: every other kind is the 할 일's card)
export const PERSON_W = 156, PERSON_H = 140, GOAL_W = 300;
// (the first lane's middle is half a usual 할 일 card below the board's top margin; 45 since 2026-11-26, the card lost its
// kind row and its tick row)
const FIRST = 45;
export const toPx = ({ x, y }) => ({ x: MARGIN + CARD_W / 2 + x * COL, y: MARGIN + FIRST + y * LANE });
const tenth = v => Math.round(v * 10) / 10 + 0;   // (+ 0: never -0)
export const toUnits = ({ x, y }) => ({ x: tenth((x - MARGIN - CARD_W / 2) / COL), y: tenth((y - MARGIN - FIRST) / LANE) });

// (an item, a thing the plan names, is a 결과물 on the board: never ticked. As a 할 일 it carried a checkbox and the lens
// took it for work to do now; 2026-11-26, the judges: the patent board's 스케치 인터페이스 아이디어)
const KIND_OF = { task: 'task', item: 'deliverable', decision: 'task', milestone: 'milestone', event: 'milestone', deliverable: 'deliverable', goal: 'goal', person: 'person' };
export const cardKind = n => KIND_OF[n?.kind || n?.type] || 'memo';
export const isMemo = n => cardKind(n) === 'memo';
export const isPerson = n => cardKind(n) === 'person';
export const isGoal = n => cardKind(n) === 'goal';
// The goal stands apart at the board's top right, with no arrow into it or out of it: it is what the whole plan is for,
// not one more step (2026-11-25, the user: "최종 목표에는 화살표 안들어가게 ... 일부러 그렇게 디자인 한거야"). Its links stay in
// the plan (the order of the work still knows what leads to it); they are only never drawn. A memo about the goal keeps
// its dotted line (a note, not an arrow).
export const goalArrow = (l, nodes) => (isGoal(nodes.get(l.from)) || isGoal(nodes.get(l.to))) && !isMemo(nodes.get(l.from)) && !isMemo(nodes.get(l.to));
// Two 일정 are not joined by an arrow: their order is their place on the loose time axis, and an arrow between them read
// as if no work lay between (2026-11-25, 상현; docs/계획_문법.md R1). The link stays in the plan; an arrow the user drew
// by hand is kept.
const drawnByHand = l => l.data?.byUser || /^u\d+$/.test(l.id);
const dateLink = (l, nodes) => cardKind(nodes.get(l.from)) === 'milestone' && cardKind(nodes.get(l.to)) === 'milestone';
export const scheduleChain = (l, nodes) => dateLink(l, nodes) && !drawnByHand(l);
// an arrow between two 일정 is drawn always, as one drawn by hand is, and never counts as the other way that hides an arrow
// (2026-11-30, with the rule off: '논문 쓰기 → 3/19' would have vanished behind '논문 쓰기 → 3/12 → 3/19')
const alwaysDrawn = (l, nodes) => drawnByHand(l) || dateLink(l, nodes);
// links never drawn: none since 2026-11-30 (the minutes of the 11/30 experiment design: "일정끼리 화살표 규칙 끄기"; the 11/27
// meeting saw an arrow between two 일정 vanish). An arrow the plan keeps between two 일정 is drawn like any other, and the
// plan agent links two 일정 only when the first must happen before the second can (CARD_GRAMMAR). scheduleChain still
// names such a link for the checks that read dates. The goal takes its arrows since 2026-11-27 evening (the user:
// "최종목표는 화살표로 연결시켜야 함"): the work and the 일정 before it lead into it like into any card (goalArrow is kept for
// what still treats the goal apart)
export const undrawn = () => false;
// Work handed to a person who does the next work with it (할 일 → 인물 → 할 일, docs/계획_문법.md §4) is drawn as an arrow
// from the work before to the work the person does, the person over or under that work on their own thin line, never a
// step of the flow (2026-11-26 evening, the judges: on the patent board the arrow from 발표 자료 준비 ended with its head on
// 상현 선배's face, the flow went on from him as a grey line with no head, and he took a whole column). The plan keeps its
// links; only the drawing and the board's order read them so (card-time.js, card-board.js).
// -> Map link id (work → person) -> the work the person does next (the first of their lines out to work or a date)
export function handovers(plan) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n])), out = new Map();
  const links = (plan?.links || []).filter(l => nodes.has(l.from) && nodes.has(l.to) && l.from !== l.to);
  const handed = n => ['task', 'deliverable'].includes(cardKind(n));
  for (const l of links) {
    if (!isPerson(nodes.get(l.to)) || !handed(nodes.get(l.from))) continue;
    const next = links.find(x => x.from === l.to && x.to !== l.from && ['task', 'deliverable', 'milestone'].includes(cardKind(nodes.get(x.to))));
    if (next) out.set(l.id, next.to);
  }
  return out;
}

// An item's height, about, before the board has drawn it (2026-11-26 evening, one card for every kind): the card's
// padding, its title (some 10 Korean letters a line beside a checkbox or a page, 7 beside a 일정's big date, 13 on the
// wider goal card) and its secondary line; a person a face and a name; a note its words.
const lines = (n, per, max = 4) => Math.min(max, Math.max(1, Math.ceil(String(n?.name || '').length / per)));
// A 일정 whose title would take three lines beside its date is the goal's width, so the title keeps to two and the date
// stays the hero (2026-11-27, the judges: '심사위원 교수님들께 원고 보내기' took three lines beside the 66px leaf; the board
// measures the title, card-board.js, this is the estimate before it is drawn)
export const wideDate = n => cardKind(n) === 'milestone' && lines(n, 7) >= 3;
export function cardHeight(n) {
  const kind = cardKind(n);
  if (kind === 'person') return PERSON_H;
  if (kind === 'memo') return 20 + 22 * lines(n, 11, 5);
  if (kind === 'milestone') return 56 + 25 * (wideDate(n) ? lines(n, 10) : lines(n, 7));
  if (kind === 'goal') return 56 + 25 * lines(n, 13);
  return 56 + 25 * lines(n, 10);
}
// The point of an item that stands on the layout agent's place, from its top left: the middle of its visible shape (a
// card's middle; a face's, its name hanging under it)
export function anchorOf(n) {
  const kind = cardKind(n);
  if (kind === 'person') return { x: PERSON_W / 2, y: 46 };
  return { x: (kind === 'goal' || wideDate(n) ? GOAL_W : CARD_W) / 2, y: cardHeight(n) / 2 };
}

// The links drawn as the plan's flow when nothing is picked: a link that another way already reaches is left out
// (A→C when A→B→C), so the board shows the order of the work, not every relation (2026-11-25: "조금이라도 관계가
// 있는 계획들은 모두 연결되어서 너무 난잡하게"). A memo keeps its line to its item, and a person keeps one line.
export function reducedLinks(plan) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n]));
  const links = (plan?.links || []).filter(l => nodes.has(l.from) && nodes.has(l.to) && l.from !== l.to && !undrawn(l, nodes));
  // an arrow drawn by hand never hides another: the other ways are counted without them (2026-11-25, the user drew 나 →
  // Garden of Papers and 나 → Library of Papers vanished)
  const out = new Map();
  for (const l of links) { if (alwaysDrawn(l, nodes)) continue; if (!out.has(l.from)) out.set(l.from, []); out.get(l.from).push(l.to); }
  // is `to` reachable from `from` without the direct link?
  const reachable = (from, to) => {
    const seen = new Set([from]), stack = (out.get(from) || []).filter(t => t !== to);
    while (stack.length) {
      const id = stack.pop(); if (id === to) return true;
      if (seen.has(id)) continue; seen.add(id);
      for (const t of out.get(id) || []) if (!seen.has(t)) stack.push(t);
    }
    return false;
  };
  // A person's line to their work: drawn to the first of each run of their own work, left out where another item of theirs
  // leads to it. Only their own items count (and results and dates between them), with every link, by hand or not: before,
  // any way at all across the board hid it, so deleting or moving an arrow anywhere on that way brought out a person's
  // lines to all the work after it (2026-11-26, the user: "화살표 없애거나 새로 만들면 갑자기 인물노드에서 막 실선들이 생기더라").
  const all = (plan?.links || []).filter(l => nodes.has(l.from) && nodes.has(l.to) && l.from !== l.to);
  const owners = new Map();
  // (a person's line drawn by hand is always drawn and hides none of their other lines: 2026-11-25, the user drew 나 →
  // Garden of Papers and 나 → Library of Papers vanished)
  for (const l of all) if (isPerson(nodes.get(l.from)) && !isMemo(nodes.get(l.to)) && !drawnByHand(l)) { if (!owners.has(l.to)) owners.set(l.to, new Set()); owners.get(l.to).add(l.from); }
  const next = new Map();
  for (const l of all) if (!isPerson(nodes.get(l.from)) && !isPerson(nodes.get(l.to)) && !isMemo(nodes.get(l.from)) && !isMemo(nodes.get(l.to))) { if (!next.has(l.from)) next.set(l.from, []); next.get(l.from).push(l.to); }
  // does another item of person p lead to `to`, through their own work or work nobody holds (never through other people's work)?
  const ownLead = (p, to) => {
    const mine = id => owners.get(id)?.has(p);
    const passable = id => mine(id) || !owners.has(id);
    const starts = [...owners.entries()].filter(([id, ps]) => id !== to && ps.has(p)).map(([id]) => id);
    const seen = new Set(starts), stack = [...starts];
    while (stack.length) {
      const id = stack.pop();
      for (const t of next.get(id) || []) {
        if (t === to) return true;
        if (!seen.has(t) && passable(t)) { seen.add(t); stack.push(t); }
      }
    }
    return false;
  };
  return links.filter(l => {
    const a = nodes.get(l.from), b = nodes.get(l.to);
    if (isMemo(a) || isMemo(b)) return true;
    if (isPerson(a) && !isPerson(b)) return !ownLead(l.from, l.to);
    return !reachable(l.from, l.to);
  }).map(l => l.id);
}

// The links to draw: the reduced flow, less the ones the layout agent hid as clutter (a hidden link stays only hidden
// while both its cards keep another line). A memo keeps its line and a person never floats (2026-11-24, the user:
// "사람은 그냥 떠있으면 안되고"). (2026-11-25: asked to pick the lines itself, the agent once picked 2 of 11.)
export function flowLinkIds(plan, hide = null) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n]));
  const links = (plan?.links || []).filter(l => nodes.has(l.from) && nodes.has(l.to) && l.from !== l.to && !undrawn(l, nodes));
  const shown = new Set(reducedLinks(plan));
  // an arrow the user drew or moved by hand is always drawn, even where another way already joins the two
  // (an arrow drawn on the board before the mark was kept has an id u1, u2…)
  // (only an arrow drawn by hand is added back; an arrow between two 일정 is kept from the agent's hide list but, if another
  // way already joins its two ends, reduced like any other: 2026-11-30 review)
  const byUser = l => alwaysDrawn(l, nodes);
  for (const l of links) if (drawnByHand(l)) shown.add(l.id);
  for (const id of Array.isArray(hide) ? hide : []) {
    const l = links.find(x => x.id === id); if (!l || !shown.has(id) || byUser(l)) continue;
    // (a person's line to their work is never hidden as clutter: whoever is in the work is joined to it (2026-11-15, the
    // user), and a far one becomes their name on the work (farLines). On the gen3 LoP board the agent hid 나's lines to
    // the UIST work and the band showed no one, 2026-11-26, the judges)
    if (isPerson(nodes.get(l.from)) && !isMemo(nodes.get(l.to))) continue;
    const keeps = end => links.some(x => x.id !== id && shown.has(x.id) && (x.from === end || x.to === end));
    if (keeps(l.from) && keeps(l.to)) shown.delete(id);
  }
  for (const n of nodes.values()) {
    if (!isMemo(n) && !isPerson(n)) continue;
    const mine = links.filter(l => l.from === n.id || l.to === n.id);
    if (!mine.length || mine.some(l => shown.has(l.id))) continue;
    const pick = isPerson(n) ? mine.find(l => l.from === n.id) : mine.find(l => !isMemo(nodes.get(l.from === n.id ? l.to : l.from)));
    shown.add((pick || mine[0]).id);
  }
  return shown;
}

// What a picked item touches, along every link of the plan (also the ones not drawn): the work that comes after it
// and would feel a change to it (down), and what it waits on (up). Memos are not affected by anything. A link between
// two 일정, never drawn on the resting board (R1), counts too, and shows while the pick lasts (2026-11-27, the judges:
// picking the thesis defense did not mark '심사위원 교수님들께 원고 보내기' as 먼저, and its lane looked like a dead end);
// the goal's links still never do.
export function impactOf(plan, picked) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n]));
  const links = (plan?.links || []).filter(l => nodes.has(l.from) && nodes.has(l.to) && l.from !== l.to);
  const walk = (start, next) => {
    const seen = new Set(), stack = [...start];
    while (stack.length) {
      const id = stack.pop();
      for (const l of links) {
        const [a, b] = next(l);
        if (a === id && !seen.has(b) && !start.has(b) && !isMemo(nodes.get(b))) { seen.add(b); stack.push(b); }
      }
    }
    return seen;
  };
  const sel = new Set([...picked].filter(id => nodes.has(id)));
  const down = walk(sel, l => [l.from, l.to]), up = walk(sel, l => [l.to, l.from]);
  for (const id of down) up.delete(id);
  const on = id => sel.has(id) || down.has(id) || up.has(id);
  const lines = links.filter(l => on(l.from) && on(l.to) && ((sel.has(l.from) || down.has(l.from)) && down.has(l.to) || (up.has(l.from) && (up.has(l.to) || sel.has(l.to))))).map(l => ({ id: l.id, from: l.from, to: l.to, way: down.has(l.to) ? 'down' : 'up' }));
  // a memo about a picked item is shown with it
  for (const l of links) if (sel.has(l.to) && isMemo(nodes.get(l.from))) lines.push({ id: l.id, from: l.from, to: l.to, way: 'memo' });
  return { sel, down, up, lines };
}

// A person joined to nothing but the goal (and their notes): their line to the goal is drawn, a person's thin line with
// no head, and its label under their name ("공저자"), so they never float (2026-11-24, the user: "사람은 그냥 떠있으면
// 안되고"; 2026-11-27, the judges: 동혁 선배 stood under the CHI poster board's goal with no line and no role). The goal
// still takes no arrow. -> Map person id -> { link: the link's id, label }
export function goalPeople(plan) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n])), out = new Map();
  const links = (plan?.links || []).filter(l => nodes.has(l.from) && nodes.has(l.to) && l.from !== l.to);
  for (const n of nodes.values()) {
    if (!isPerson(n)) continue;
    const mine = links.filter(l => l.from === n.id || l.to === n.id), other = l => nodes.get(l.from === n.id ? l.to : l.from);
    const toGoal = mine.filter(l => isGoal(other(l)));
    if (toGoal.length && mine.every(l => isGoal(other(l)) || isMemo(other(l)))) out.set(n.id, { link: toGoal[0].id, label: String(toGoal[0].label || '').trim() });
  }
  return out;
}

// A person's chain (2026-11-27, the user: "사람 노드에서 나가는 선이 그 흐름에 영향을 주는 여러 병렬적인 일인데 논문 초안으로
// 연결되어야 하지 않을까?" and, picking 나: "왜 논문 보완은 내 일이 아닌 것 처럼 표시되는거야?"). The plan joins a person to
// the work they do (나 → 논문 보완); the flow of that work starts earlier, at the 결과물 it takes up (논문 초안 → 논문 보완).
// The person's line is drawn to where their flow starts: back from their work through the 결과물 that lead into it and
// that nobody else is joined to. -> Map person link id -> the item its line is drawn to (only where it differs)
const flowEdge = (l, nodes) => { const a = nodes.get(l?.from), b = nodes.get(l?.to); return !!a && !!b && a !== b && ![a, b].some(n => isPerson(n) || isMemo(n) || isGoal(n)); };
function joined(plan, nodes) {
  const out = new Map();
  for (const l of plan?.links || []) { const t = nodes.get(l.to); if (isPerson(nodes.get(l.from)) && t && !isPerson(t) && !isMemo(t) && !isGoal(t)) (out.get(l.to) || out.set(l.to, new Set()).get(l.to)).add(l.from); }
  return out;
}
export function chainStarts(plan) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n])), people = joined(plan, nodes), into = new Map(), out = new Map();
  for (const l of plan?.links || []) if (flowEdge(l, nodes)) (into.get(l.to) || into.set(l.to, []).get(l.to)).push(l.from);
  for (const l of plan?.links || []) {
    const p = l.from, w = l.to;
    if (!isPerson(nodes.get(p)) || !['task', 'deliverable'].includes(cardKind(nodes.get(w)))) continue;
    let at = w;
    for (const seen = new Set([w]); ; ) {
      const prev = (into.get(at) || []).find(id => !seen.has(id) && cardKind(nodes.get(id)) === 'deliverable' && [...(people.get(id) || [])].every(o => o === p));
      if (!prev) break;
      at = prev; seen.add(at);
    }
    if (at !== w) out.set(l.id, at);
  }
  return out;
}
// What a person's chain holds besides what they are joined to (2026-11-27, the user, picking 나: "왜 논문 보완은 내 일이
// 아닌 것 처럼 표시되는거야?", then: "심사위원께 원고보내고 리허설하는 건 또 내 일인데 표시가 잘 안돼"): the plan joins a person
// to the first work of a flow they start (docs/계획_문법.md, 사람에서 시작), and the work after it is theirs too. From each
// flow they start (an item of theirs that nothing leads into, or where their line is drawn, chainStarts), every 할 일 and
// 결과물 after it, through work another person is also in (교수님께 보여 드리기, where 지도교수님 takes part), up to a 일정 or
// the goal. A person joined in the middle of a flow (지도교수님) holds only what they are joined to; work handed to a
// person is no step of the walk (the link goes through the person). -> Set of ids
export function chainWork(plan, pid) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n])), next = new Map(), into = new Map();
  for (const l of plan?.links || []) if (flowEdge(l, nodes)) { (next.get(l.from) || next.set(l.from, []).get(l.from)).push(l.to); (into.get(l.to) || into.set(l.to, []).get(l.to)).push(l.from); }
  const starts = chainStarts(plan), out = new Set();
  const heads = (plan?.links || []).filter(l => l.from === pid && nodes.has(l.to)).flatMap(l => [l.to, starts.get(l.id)].filter(Boolean));
  const step = id => ['task', 'deliverable'].includes(cardKind(nodes.get(id)));
  for (const id of heads) out.add(id);
  const queue = heads.filter(id => step(id) && !(into.get(id) || []).length), walked = new Set(queue);
  while (queue.length) {
    const id = queue.shift();
    for (const t of next.get(id) || []) {
      if (walked.has(t) || !step(t)) continue;
      walked.add(t); out.add(t); queue.push(t);
    }
  }
  return out;
}

// A picked person: only the work they are in, the items joined to them directly and their chain (chainWork) (2026-11-25,
// the user: the arrows drawn again over the board for a person were too busy). -> the same shape as impactOf, with `mine`
// and no lines of its own
export function personWork(plan, picked) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n]));
  const sel = new Set([...picked].filter(id => isPerson(nodes.get(id)))), mine = new Set();
  for (const l of plan?.links || []) {
    const other = sel.has(l.from) ? l.to : sel.has(l.to) ? l.from : null, n = other && nodes.get(other);
    if (n && !isPerson(n) && !isMemo(n) && !isGoal(n)) mine.add(other);
  }
  for (const p of sel) for (const id of chainWork(plan, p)) mine.add(id);
  return { sel, down: new Set(), up: new Set(), lines: [], mine };
}

// The people's faces: ten pictures made beforehand (2026-11-25, the user: drawn from these, not generated), five
// women and five men. A person shows the one picked for them on the board, else one of their gender (data.gender
// 'female' / 'male', set when the user says it; "나" a man's), else any; two people on a board never share one.
export const PORTRAITS = { female: ['f1', 'f2', 'f3', 'f4', 'f5'], male: ['m1', 'm2', 'm3', 'm4', 'm5'] };
export const PORTRAIT_KEYS = [...PORTRAITS.female.map(id => `female/${id}`), ...PORTRAITS.male.map(id => `male/${id}`)];
export const portraitUrl = key => `assets/portraits/${key}-face.png`;
const GENDER = { female: 'female', f: 'female', woman: 'female', 여: 'female', 여성: 'female', 여자: 'female', male: 'male', m: 'male', man: 'male', 남: 'male', 남성: 'male', 남자: 'male' };
// "나", the user, is a man's face unless a gender is set (2026-11-27, the user: "나라고 지칭할 때 나오는 인물 노드 이미지는
// 남자로 부탁해 내가 남자라서 자꾸 여성 캐릭터가 나오니깐 이입이 안된다"); a face picked by hand still wins
export const isSelf = n => /^나(\s|\(|$)/.test(String(n?.name || '').trim());
export const genderOf = n => GENDER[String(n?.data?.gender || '').trim().toLowerCase()] || (isSelf(n) ? 'male' : null);
const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
export function assignPortraits(plan, avatars = {}) {
  const people = (plan?.nodes || []).filter(isPerson), out = new Map(), taken = new Set();
  for (const n of people) { const key = avatars?.[n.id]?.portrait; if (PORTRAIT_KEYS.includes(key)) { out.set(n.id, key); taken.add(key); } }
  for (const n of people) {
    if (out.has(n.id)) continue;
    const g = genderOf(n), pool = g ? PORTRAITS[g].map(id => `${g}/${id}`) : PORTRAIT_KEYS;
    const start = hash(`${n.id}:${n.name}`) % pool.length;
    const key = [...pool.slice(start), ...pool.slice(0, start)].find(k => !taken.has(k)) || pool[start];
    out.set(n.id, key); taken.add(key);
  }
  return out;
}
