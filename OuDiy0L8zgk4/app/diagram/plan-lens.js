// What the board lights up when the user asks in the chat what to do now, or what to watch out for (2026-11-26, the
// user and 승준: the lists under the board were removed so that the board itself answers "지금 해야 하는 일은?",
// "주의해야 하는 일은?"; it stays lit until the user lets it go). Computed from the plan, never guessed: the same plan
// gives the same answer (docs research ③: 'now' is the front of the topological order, the risks are flags with reasons).
// No DOM here.
import { cardKind, handovers, undrawn } from './card-geometry.js?v=mx2h00am';

const DAY = 86400e3;
// the last sound of a word, for 을/를, 이/가, 와/과, 로/으로: the final consonant's index of its last Korean letter (0:
// none, 8: ㄹ); digits and Latin letters as they are read (8 팔, 3 삼, L 엘, M 엠); anything else as if it had one
const DIGIT_END = { 0: 21, 1: 8, 3: 16, 6: 1, 7: 8, 8: 8 }, LATIN_END = { l: 8, r: 8, m: 16, n: 4 };
const lastSound = w => {
  w = String(w).replace(/['"’”」)\]\s]+$/, ''); const ch = w.slice(-1), c = ch.charCodeAt(0);
  if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28;
  if (/[0-9]/.test(ch)) return DIGIT_END[ch] || 0;
  if (/[a-zA-Z]/.test(ch)) return LATIN_END[ch.toLowerCase()] || 0;
  return 1;
};
const josa = (w, withFinal, without) => (lastSound(w) ? withFinal : without);
const obj = w => `${w}${josa(w, '을', '를')}`, subj = w => `${w}${josa(w, '이', '가')}`;
// 로 after a vowel or ㄹ, 으로 after any other final (the watch note once showed its template's '(으)로' as it was)
const toward = w => `${w}${[0, 8].includes(lastSound(w)) ? '로' : '으로'}`;
// a small count in words ("두 갈래", "세 가지"), bigger ones in figures
const COUNT = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
const count = n => COUNT[n] || String(n);
const kindOf = n => n?.kind || n?.type;
const dayMs = s => (s ? Date.parse(`${String(s).slice(0, 10)}T00:00:00Z`) : null);
// A rough date as the user said it ("12월 말", "1월 초": a date.label that is not a day itself, as card-board.js
// roughDate reads it): the lens says it as it is, never a D-day the user did not give (2026-11-27 night, audit C3: the
// budget's "12월 말" was told "D-34")
const roughDate = n => { const l = String(n?.date?.label || '').trim().replace(/^~\s*/, ''); return l && !/^\d{1,2}\s*\/\s*\d{1,2}/.test(l) ? l : ''; };

// A lens note is two short lines at most (2026-11-27 night, the judges: the budget board's fifth reason ran to five
// lines, a paragraph and not a note): one item's words are at most NOTE_MAX characters, spaces counted. Each wording is
// given named first and shorter after; the first that fits is said. Whole sentences end with a period.
export const NOTE_MAX = 46;
const chars = s => [...String(s || '')].length;
const fits = s => chars(s) <= NOTE_MAX;
const firstFit = (...ways) => { const w = ways.filter(Boolean); return w.find(fits) || w.at(-1); };

// Work side by side, said together (2026-11-27 night, audit F4: after the notice the budget board's lens said "다음은
// '컨트롤러 인터페이스(우리 연구실) 예산안 작성'", the first of the three labs' drafts that come next): names that end in
// the same words are those words with their count ("세 연구실 예산안 작성", "세 연구실 교수님 확인"). Two words at least,
// or one date's word ("두 마감"): one shared verb is not a phrase ("두 만들기"). -> the phrase, or '' when they share none
const DATE_WORD = /^(마감|발표|미팅|회의|심사|디펜스|행사|세미나|학회)$/;
function common(names) {
  const ws = names.map(s => String(s).replace(/[()[\]·・,]/g, ' ').split(/\s+/).filter(Boolean));
  if (ws.length < 2 || ws.some(w => !w.length)) return '';
  if (names.every(x => x === names[0])) return `'${names[0]}'`;
  let k = 0;
  while (ws.every(w => w.length > k) && ws.every(w => w[w.length - 1 - k] === ws[0][ws[0].length - 1 - k])) k++;
  const tail = ws[0].slice(ws[0].length - k);
  return k >= 2 || (k === 1 && DATE_WORD.test(tail[0])) ? `${count(names.length)} ${tail.join(' ')}` : '';
}

// Which way a chat message asks: 'now' (what to do), 'watch' (what to watch out for), or null.
export function lensIntent(text) {
  const t = String(text || '').replace(/\s+/g, ' ');
  if (/(주의|조심|위험|놓치|신경\s?써|걱정|빠듯|급한\s?(일|거|것)|챙겨야)/.test(t)) return 'watch';
  if (/((지금|당장|오늘|이번\s?주|먼저|다음에?)\s?(내가\s?)?(뭐|무엇|뭘|어떤\s?일)|뭐부터|무엇부터|(지금|당장|오늘|이번\s?주).{0,12}(해야|할\s?일)|할\s?일(이|은)?\s?뭐)/.test(t)) return 'now';
  return null;
}

// The words over the lit board (board-lens.js's bar): what is lit, and in plain words why those (2026-11-27 night, the
// user: an element that needs explaining is one too many; "계획의 짜임" was such a word, and "앞선 일이 끝난 일을 마감 순으로
// 골랐어요" read as a tangle)
export const lensWords = {
  now: { title: n => `지금 할 일 ${n}개`, sub: '앞일이 끝나서 지금 시작할 수 있는 일이에요.' },
  // (true of a fixed-date 일정 too, whose day does not move: "늦어지면 다른 일까지 밀리는 곳" was wrong of the defense;
  // 2026-11-27 night, 교수님)
  watch: { title: n => `챙겨 볼 곳 ${n}군데`, sub: '미리 챙겨 두면 좋은 곳이에요.' },
};

// The lens contract (2026-11-27 night, decided so the shared painter, board-lens.js, and the lens display variants,
// diagram/lens/<id>.js, agree: this side produces it, they only read it): paintLens(stage, viewport, plan, lens, opts)
// gets lens = { intent: 'now' | 'watch' | 'flow', items: [{ id, why, step, between, anchor }] }. For 'flow' (plan-flow.js
// flowItems) step is 1 … n once for the whole board, a 일정 comes with anchor and no step, the side work done alongside
// the numbered path with between and no step. For 'now' and 'watch' nothing is numbered (step null) and at most three
// are lit (the judges: numbers on a "what now" answer read as an order that is not there).
export const LENS_MAX = 3;
export function lensContract(intent, items = []) {
  const all = (items || []).filter(x => x?.id);
  if (intent === 'flow') return all.map(x => ({ id: x.id, why: x.why || '', step: Number.isFinite(x.step) && x.step > 0 && !x.anchor ? x.step : null, between: !!x.between && !x.anchor, anchor: !!x.anchor }));
  return all.slice(0, LENS_MAX).map(x => ({ id: x.id, why: x.why || '', step: null, between: false, anchor: false }));
}

// The order of the work, as the board draws it: links between work, 일정 and the goal, and work handed to a person who
// does the next work with it (할 일 → 인물 → 할 일) as one step from the work before to that next work, the board's own
// hand-off (card-geometry.js handovers). Without it the reviewer's work looked ready to do now while the work handed to
// them was still open (2026-11-26 evening, the judges on the patent board). `drawnIn` keeps only the steps drawn as
// arrows (no arrow joins two 일정 or reaches the goal), for the words that point at arrows.
function graph(plan) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n]));
  // (a dated goal, like a defense made the goal, counts as a date the work after it waits for)
  const work = id => ['task', 'milestone', 'deliverable', 'goal'].includes(cardKind(nodes.get(id)));
  const links = (plan?.links || []).filter(l => nodes.has(l.from) && nodes.has(l.to) && l.from !== l.to);
  const steps = links.filter(l => work(l.from) && work(l.to)).map(l => ({ from: l.from, to: l.to, drawn: !undrawn(l, nodes) }));
  const hand = handovers(plan);
  for (const l of links) if (hand.has(l.id) && work(l.from) && work(hand.get(l.id))) steps.push({ from: l.from, to: hand.get(l.id), drawn: true });
  const inn = new Map(), out = new Map(), drawnIn = new Map();
  const add = (m, k, v) => { const a = m.get(k) || m.set(k, []).get(k); if (!a.includes(v)) a.push(v); };
  for (const e of steps) { add(inn, e.to, e.from); add(out, e.from, e.to); if (e.drawn) add(drawnIn, e.to, e.from); }
  // a 결과물 no work makes is already there (the idea on the patent board, a recording): it holds no work back and is
  // nothing to watch (the patent board lit no work to do now, its idea counted as unfinished)
  const given = id => cardKind(nodes.get(id)) === 'deliverable' && !(inn.get(id) || []).length;
  return { nodes, links, inn, out, drawnIn, given };
}

// Who is who on the board: me (the person called 나, or the only person), who holds each item (a person's line to it),
// and whether an item is mine to do: held by me, or by no one (work no one holds is the user's to do or to hand out);
// with no 나 on the board, every item is.
function peopleOf(nodes, links) {
  const person = id => cardKind(nodes.get(id)) === 'person';
  const people = [...nodes.values()].filter(n => cardKind(n) === 'person');
  const me = people.find(n => /^(나|저|내가|me)$/i.test(String(n.name).trim()))?.id || (people.length === 1 ? people[0].id : null);
  const owners = new Map();
  for (const l of links) if (person(l.from) && !person(l.to)) (owners.get(l.to) || owners.set(l.to, new Set()).get(l.to)).add(l.from);
  const nameOf = id => nodes.get(id)?.name || '';
  const others = id => [...(owners.get(id) || [])].filter(x => x !== me).map(nameOf);
  // (a board with no 나: every item may be the user's to do, but no one's work is known to be mine)
  const held = id => !owners.has(id) || owners.get(id).has(me);
  const mine = id => me == null || held(id);
  // held by someone else and not by me too (work I share is mine as well: the lab demo board said "한비의 '데모
  // 준비'를 받아야 시작해요" of the demo 나 and 한비 make together)
  const othersOnly = id => owners.has(id) && !owners.get(id).has(me);
  return { person, me, owners, nameOf, others, mine, held, othersOnly };
}

// is an item finished (or passed): ticked, a result already made, or a date already gone by for a 일정
const finished = (n, today) => !!n?.done || n?.data?.status === 'done' || (['milestone', 'goal'].includes(cardKind(n)) && dayMs(n.date?.start) != null && dayMs(n.date.start) < dayMs(today)) || (cardKind(n) === 'goal' && !n.date?.start);

// The work to do now: my unfinished tasks whose earlier items are all finished, the nearest deadline after them first,
// then the ones more work waits on. At most `max` (lighting everything lights nothing). Work only someone else holds is
// not my work to do now (the budget board lit the other labs' drafts as the user's three things to do); when none of
// mine is ready, the ready work of others that mine waits on is shown as theirs, to ask after. Each reason says by when
// and what comes next, in at most two short lines (' · ' between them, NOTE_MAX characters in all).
// -> [{ id, why }]
export function nowSet(plan, { today, max = 3 } = {}) {
  const { nodes, links, inn, out, given } = graph(plan);
  const who = peopleOf(nodes, links);
  const done = id => finished(nodes.get(id), today) || given(id);
  const after = id => { const seen = new Set(), stack = [...(out.get(id) || [])]; while (stack.length) { const x = stack.pop(); if (seen.has(x)) continue; seen.add(x); stack.push(...(out.get(x) || [])); } return seen; };
  const ready = [...nodes.values()].filter(n => cardKind(n) === 'task' && !finished(n, today) && (inn.get(n.id) || []).every(done));
  // by when, as the cards say it: a D-day, or the rough date as the user said it
  const when = x => { const r = roughDate(x); if (r) return r; const days = Math.round((dayMs(x.date.start) - dayMs(today)) / DAY); return days >= 0 ? `D-${days}` : `${-days}일 지남`; };
  // how soon an item must be done: its own day, or the first day after it
  const soonest = id => Math.min(dayMs(nodes.get(id)?.date?.start) ?? Infinity, ...[...after(id)].map(x => dayMs(nodes.get(x)?.date?.start)).filter(v => v != null));
  const rows = ready.map(n => {
    const later = after(n.id);
    // (any dated item after it is a date it must meet: a 할 일 with its own day too, "심사위원께 원고 보내기 12/8", which the
    // thesis board's lens skipped for the defense a week later; 2026-11-26 night, gen5)
    const deadlines = [...later].map(id => nodes.get(id)).filter(x => x && cardKind(x) !== 'person' && x.date?.start && !finished(x, today)).map(x => ({ x, d: dayMs(x.date.start) }));
    const own = n.date?.start ? dayMs(n.date.start) : null;
    const first = [own, ...deadlines.map(x => x.d)].filter(v => v != null).sort((a, b) => a - b)[0] ?? Infinity;
    const next = deadlines.sort((a, b) => a.d - b.d)[0];
    // what comes right after it, the date already said aside, the most pressing first; side by side work said together
    const steps = (out.get(n.id) || []).map(id => nodes.get(id)).filter(x => ['task', 'deliverable', 'milestone'].includes(cardKind(x)) && !finished(x, today) && x !== next?.x)
      .sort((a, b) => (soonest(a.id) - soonest(b.id)) || 0);
    const parts = [];
    // (its own due first when that comes first: the CHI board said "포스터 제출 마감까지 D-45", the 45 days being the
    // draft's own "1월 초")
    if (own != null && (!next || own <= next.d)) parts.push([`기한 ${when(n)}`]);
    else if (next) parts.push([roughDate(next.x) ? `${next.x.name} ${roughDate(next.x)}` : `${next.x.name}까지 ${when(next.x)}`]);
    if (steps.length === 1) parts.push([`다음은 '${steps[0].name}'`]);
    else if (steps.length) parts.push([common(steps.map(x => x.name)), steps.length === 2 ? `'${steps[0].name}'${josa(`'${steps[0].name}'`, '과', '와')} '${steps[1].name}'` : '', `'${steps[0].name}' 등 ${count(steps.length)} 가지`].filter(Boolean).map(p => `다음은 ${p}`));
    // (no '뒤에 N개가 기다림': a count that only frightens, 준협, round 2; the count stays in waiting for the order)
    // (not "앞선 일이 모두 끝남" of work with nothing before it, and no 끝남: the word the user read as "completed")
    if (!parts.length) parts.push([(inn.get(n.id) || []).length ? '앞일이 다 끝났어요.' : '바로 시작할 수 있어요.']);
    const mineToo = who.mine(n.id), mineAfter = [...later].some(id => cardKind(nodes.get(id)) === 'task' && who.mine(id));
    return { id: n.id, first, waiting: later.size, parts, mine: mineToo, mineAfter, others: who.others(n.id) };
  });
  rows.sort((a, b) => a.first - b.first || b.waiting - a.waiting);
  let pick = rows.filter(r => r.mine);
  if (!pick.length) pick = rows.filter(r => r.mineAfter).map(r => ({ ...r, parts: [[`${r.others.join(', ')} 차례`], ...r.parts] }));
  // (work standing side by side with the very same reasons, like three labs' drafts, gives the same words, and the board
  // says them once, in one note by all of them: board-lens.js)
  return pick.slice(0, max).map(r => ({ id: r.id, why: joinFit(r.parts, ' · ') }));
}
// two parts at most, each the first of its wordings that still fits beside the parts before it; the first part always
function joinFit(parts, sep) {
  const said = [];
  for (const ways of parts) {
    if (said.length >= 2) break;
    const w = ways.find(x => fits([...said, x].join(sep)));
    if (w) said.push(w); else if (!said.length) said.push(ways.at(-1));
  }
  return said.join(sep);
}

// What to watch out for, from the shape of the work, not from blanks (2026-11-26, the user: an item is not a risk just
// because it has no date; tell the person where the plan really turns, and where other people come in, what to get
// from them early or hand over quickly). Signals, heaviest first (docs research ③):
//   late (4) · a close deadline with more steps left than the time allows (3) · work to get from someone else (2) ·
//   work someone else waits for (2) · a professor's confirmation to pass (2) · a junction every way to the deadline or
//   the goal goes through (2) · several unfinished lines meeting (k-1) · a branch point (1) · much work waiting after (1)
// At most `max` cards are lit, the heaviest first, none saying a reason another has said (the same words twice in one
// answer are noise: 2026-11-26 evening, the judges, '늦어지면 뒤의 3개가 함께 밀려요' twice on the CHI board). Items with the
// very same words, like the budget board's three professors' checks, are lit together or not at all (only the first lit
// read as the only one: 2026-11-26 night), and they count as many cards as they are (2026-11-27 night, the judges: the
// budget board lit 5 of its 11 work cards, half the board "to watch"). Each item says its first reason, and a second
// when both fit two short lines (NOTE_MAX). Numbered in the order of the work (left to right on the board; by weight
// they once ran right to left on the patent board). -> [{ id, why: [..], weight }]
export function watchSet(plan, { today, max = 3, soon = 21 } = {}) {
  const { nodes, links: all, inn, out, drawnIn, given } = graph(plan);
  const { person, me, owners, nameOf, others, held, othersOnly } = peopleOf(nodes, all);
  const flags = new Map();
  // a reason: its weight and its wordings (named first, shorter after; the first that fits a note is kept)
  const flag = (id, w, ...ways) => { const text = firstFit(...ways); const f = flags.get(id) || { id, weight: 0, why: [] }; f.weight += w; if (!f.why.some(r => r.text === text)) f.why.push({ text, w }); flags.set(id, f); };
  const t0 = dayMs(today);
  const open = id => !finished(nodes.get(id), today) && !given(id);
  const walk = (id, next) => { const seen = new Set(), stack = [...(next.get(id) || [])]; while (stack.length) { const x = stack.pop(); if (seen.has(x)) continue; seen.add(x); stack.push(...(next.get(x) || [])); } return seen; };
  // the longest run of unfinished steps from x to `to` (for time left against steps left)
  const stepsTo = (to) => { const memo = new Map(); const len = id => { if (memo.has(id)) return memo.get(id); memo.set(id, 0); const v = Math.max(0, ...(inn.get(id) || []).filter(open).map(p => len(p) + (cardKind(nodes.get(p)) === 'task' ? 1 : 0))); memo.set(id, v); return v; }; return len(to); };
  const targets = [...nodes.values()].filter(n => ['milestone', 'goal'].includes(cardKind(n)) && open(n.id));
  const sources = [...nodes.keys()].filter(id => !(inn.get(id) || []).length);
  // reachable from the sources to `to` without passing `skip`
  const reaches = (to, skip) => { const seen = new Set(sources.filter(s => s !== skip)), stack = [...seen]; while (stack.length) { const x = stack.pop(); if (x === to) return true; for (const y of out.get(x) || []) if (y !== skip && !seen.has(y)) { seen.add(y); stack.push(y); } } return false; };
  const handed = id => ['task', 'deliverable'].includes(cardKind(nodes.get(id)));
  const q = id => `'${nameOf(id)}'`;
  for (const n of nodes.values()) {
    const k = cardKind(n);
    if (!['task', 'milestone', 'deliverable'].includes(k) || !open(n.id)) continue;
    const d = dayMs(n.date?.start), rough = roughDate(n);
    if (k === 'task' && d != null && d < t0) flag(n.id, 4, rough ? '기한이 지났어요.' : `기한이 ${Math.round((t0 - d) / DAY)}일 지났어요.`);
    if (k === 'milestone' && d != null && d >= t0) {
      const days = Math.round((d - t0) / DAY), steps = stepsTo(n.id);
      if (steps && days <= soon && steps * 4 > days) flag(n.id, 3, rough ? `${rough}까지 남은 단계가 ${steps}개예요.` : `${days}일 남았는데 남은 단계가 ${steps}개예요.`);
    }
    // other people: work I must get from them first, work they wait for from me, a professor's confirmation
    if (held(n.id)) {
      // (a professor's confirmation is said once, on the confirmation itself, not again on the work after it: the
      // defense board said "교수님 확인을 거쳐야" on 보여 드리기 and "'보여 드리기'를 거쳐야 … 교수님 일정을" on 원고 보내기)
      for (const p of k === 'milestone' ? [] : inn.get(n.id) || []) {
        if (!open(p) || !handed(p) || !othersOnly(p)) continue;
        const who = others(p);
        // (not "한비의 '한비 DIS 초록 쓰기'": a work named after its person says the name once)
        const whose = who.length === 1 && nameOf(p).startsWith(who[0]) ? '' : `${who.join(', ')}의 `;
        if (!who.some(w => /교수/.test(w))) flag(n.id, 2, `${whose}${obj(q(p))} 받아야 시작해요. 미리 부탁해 두세요.`, `${who.join(', ')}에게서 앞일을 받아야 시작해요. 미리 부탁해 두세요.`);
      }
    }
    // people waiting for it: those it is handed to, and those who hold the work after it, unless they share this work;
    // said only of work I hold myself (the budget board told the user to hand over another lab's draft, held by no one)
    if (me != null && owners.get(n.id)?.has(me)) {
      const mates = owners.get(n.id) || new Set();
      const waiters = [...new Set(all.filter(l => l.from === n.id && (person(l.to) || handed(l.to))).flatMap(l => (person(l.to) ? [l.to] : [...(owners.get(l.to) || [])])).filter(x => x !== me && !mates.has(x)))].map(nameOf);
      const who = waiters.length > 2 ? `${waiters[0]} 등 ${waiters.length}명` : waiters.join(', ');
      if (waiters.length) flag(n.id, 2, `${subj(who)} 이걸 받아야 다음 일을 해요. 빨리 넘겨 주세요.`, `${count(waiters.length)} 사람이 이걸 받아야 다음 일을 해요. 빨리 넘겨 주세요.`);
    }
    // a professor's confirmation is a step of work (a 할 일 or a 결과물 a professor holds); a meeting or a seminar a
    // professor comes to is already set, so it asks for what to bring, not for time to be booked (the advisor meeting
    // and the patent seminar were told "확인 받을 시간을 미리 잡아 두세요")
    const prof = others(n.id).some(w => /교수/.test(w));
    if (prof && k !== 'milestone') flag(n.id, 2, '교수님 확인을 거쳐야 넘어가요. 확인 받을 시간을 미리 잡아 두세요.');
    else if (prof) flag(n.id, 1, '교수님이 함께하는 자리예요. 보여 드릴 것과 여쭐 것을 미리 정리해 두세요.');
    // work done together with someone: agree early who does what, and share the draft early (our lab shares often)
    else if (k === 'task' && owners.get(n.id)?.has(me) && others(n.id).length) {
      const mates = `${others(n.id).join(', ')}${josa(others(n.id).at(-1), '과', '와')}`;
      flag(n.id, 1, `${mates} 함께 하는 일이에요. 나눌 부분을 먼저 정하고 초안을 일찍 보여 주세요.`, `${mates} 함께 하는 일이에요. 나눌 부분을 먼저 정해 두세요.`);
    }
    // two dates of different work close together for the same hands (2026-11-26 night, the professor's board: 한비's DIS
    // review before 1/11 and 민지's CHI review before 1/21, ten days apart, both the professor's): said once, on the earlier
    if (k === 'task' && me != null && owners.get(n.id)?.has(me) && n.data?.group) {
      const due = id => { const own = dayMs(nodes.get(id)?.date?.start); if (own != null) return own; const ds = [...walk(id, out)].map(x => dayMs(nodes.get(x)?.date?.start)).filter(v => v != null); return ds.length ? Math.min(...ds) : null; };
      const mine = due(n.id), downstream = walk(n.id, out);
      // (other work: not on the same path, before or after this one, and at least a day later; 2026-11-27 night check,
      // LoP: 'Library of Papers 개발' was told its deadline was "0일" from the CHI row it feeds, whose date it took)
      const near = mine == null ? null : [...nodes.values()].filter(m => m.id !== n.id && cardKind(m) === 'task' && open(m.id) && owners.get(m.id)?.has(me) && m.data?.group && m.data.group !== n.data.group && !downstream.has(m.id) && !walk(m.id, out).has(n.id))
        .map(m => ({ m, d: due(m.id) })).filter(x => x.d != null && Math.round((x.d - mine) / DAY) >= 1 && x.d - mine <= 10 * DAY).sort((a, b) => a.d - b.d)[0];
      if (near) { const gap = Math.round((near.d - mine) / DAY), o = q(near.m.id); flag(n.id, 2, `${o}${josa(o, '과', '와')} 마감이 ${gap}일 차이예요. 몰리지 않게 이쪽을 먼저 끝내 두세요.`, `다른 일과 마감이 ${gap}일 차이예요. 이쪽을 먼저 끝내 두세요.`); }
    }
    // the shape of the work. Lines meeting: two are named, more are said together by their shared words or counted
    // ("앞의 세 가지"), and the first two named when one of them is not drawn as an arrow (no arrow joins two 일정), so the
    // board and the words agree (the thesis board said "2가지가 모두 끝나야" of a defense with one arrow in). What a late
    // one does depends on the item: work waits ("하나만 늦어도 같이 늦어져요"), but a 일정's day does not move, so it comes
    // with less ready (2026-11-27 night, audit F3: the defense on 12/15 was told it would be late)
    // (a step another way already makes, a → b → c besides a → c, is no branch or meeting of its own: the board draws no
    // arrow for it (reducedLinks); 2026-11-27 night check, LoP: '여기서 일이 두 갈래로' on a card with one arrow out)
    const shortcut = (a, b) => (out.get(a) || []).some(y => y !== b && walk(y, out).has(b));
    const ins = (inn.get(n.id) || []).filter(p => open(p) && !shortcut(p, n.id)), outs = (out.get(n.id) || []).filter(x => open(x) && !shortcut(n.id, x));
    if (ins.length >= 2) {
      const hidden = ins.some(p => !(drawnIn.get(n.id) || []).includes(p));
      // (a 일정's names in one sentence when the two do not fit: "'원고 보내기'와 '리허설'이 늦으면 준비가 덜 된 채 그날을 맞아요")
      const date = k === 'milestone';
      const tail = date ? '끝나 있어야 해요. 늦으면 준비가 덜 된 채 그날을 맞아요.' : k === 'deliverable' ? '모두 끝나야 만들 수 있어요. 하나만 늦어도 같이 늦어져요.' : '모두 끝나야 시작해요. 하나만 늦어도 같이 늦어져요.';
      const brief = date ? '늦으면 준비가 덜 된 채 그날을 맞아요.' : k === 'deliverable' ? '모두 끝나야 만들 수 있어요.' : '모두 끝나야 시작해요.';
      const both = ins.length === 2 ? `${q(ins[0])}${josa(q(ins[0]), '과', '와')} ${subj(q(ins[1]))}` : '';
      const shared = common(ins.map(nameOf)), firstTwo = ins.length > 2 && hidden ? `${q(ins[0])}·${q(ins[1])} 등 ${count(ins.length)} 가지가` : '';
      // (the two named whenever their names fit, in the shortest words last, before "앞의 두 가지" says nothing of which;
      // 2026-11-27 night, 교수님)
      flag(n.id, Math.max(1, ins.length - 1), both && `${both} ${tail}`, shared && `${subj(shared)} ${tail}`, both && `${both} ${brief}`, both && `${both} 먼저 끝나야 해요.`, firstTwo && `${firstTwo} ${tail}`, firstTwo && `${firstTwo} ${brief}`, `앞의 ${count(ins.length)} 가지가 ${tail}`);
    }
    if (k !== 'milestone' && (ins.length >= 2 || outs.length >= 2)) {
      const through = targets.filter(t => t.id !== n.id && walk(n.id, out).has(t.id) && !reaches(t.id, n.id));
      if (through.length && (ins.length >= 2 || through.length >= 2)) {
        // (one place named, or its first sentence alone: never "한 곳으로")
        const way = '가는 길이 모두 이 일을 지나요.', tail = `${way} 막히면 다 멈춰요.`, shared = common(through.map(t => t.name));
        const named = through.length <= 2 ? toward(through.map(t => `'${t.name}'`).join('·')) : '';
        flag(n.id, 2, named && `${named} ${tail}`, shared && `${toward(shared)} ${tail}`, through.length === 1 ? `${named} ${way}` : `${toward(`${count(through.length)} 곳`)} ${tail}`);
      }
    }
    if (outs.length >= 2) flag(n.id, 1, `여기서 일이 ${count(outs.length)} 갈래로 나뉘어요.`);
    // (not of a 일정: its day stays where it is)
    const after = [...walk(n.id, out)].filter(id => open(id) && cardKind(nodes.get(id)) === 'task');
    if (k !== 'milestone' && after.length >= 3) flag(n.id, 1, `늦어지면 뒤의 ${after.length}개가 함께 밀려요.`);
  }
  // each item's words: its reasons in the order they are read above (time, people, then the shape of the work), the first
  // always, a second when both fit
  const fitWhy = rs => rs.reduce((a, r) => (!a.length || (a.length < 2 && fits([...a, r].join(' '))) ? [...a, r] : a), []);
  const items = [...flags.values()].map(f => { const rs = f.why.map(r => r.text); return { id: f.id, weight: f.weight, rs, words: fitWhy(rs) }; });
  // items side by side with the very same words are one place, lit whole or not at all (one after the other on a path,
  // like Library of Papers 개발 and 논문 쓰기 on the way to the same deadlines, they are two places, the later saying its
  // next reason); the heaviest first, the smaller first of two as heavy (more places fit), a reason already said not
  // said again
  const groups = [];
  const apart = (a, b) => !walk(a, out).has(b) && !walk(b, out).has(a);
  for (const it of items) { const key = it.words.join('\n'), g = groups.find(x => x.key === key && x.m.every(o => apart(o.id, it.id))); if (g) g.m.push(it); else groups.push({ key, m: [it] }); }
  const places = groups.map(({ m }) => ({ m, weight: Math.max(...m.map(x => x.weight)) })).sort((a, b) => b.weight - a.weight || a.m.length - b.m.length);
  const said = new Set(), chosen = [];
  for (const { m } of places) {
    if (chosen.length + m.length > max) continue;
    const why = m.length === 1 ? fitWhy(m[0].rs.filter(x => !said.has(x))) : m[0].words.filter(x => !said.has(x));
    if (!why.length) continue;
    why.forEach(x => said.add(x));
    for (const it of m) chosen.push({ id: it.id, weight: it.weight, why });
  }
  // (a place of more cards than `max` alone, four labs' checks with the same words: its first ones, so the answer is not
  // empty)
  if (!chosen.length && places.length) for (const it of places[0].m.slice(0, max)) chosen.push({ id: it.id, weight: it.weight, why: it.words });
  // numbered along the work: how many steps lead to it, then its date
  const depth = new Map(), deep = id => { if (depth.has(id)) return depth.get(id); depth.set(id, 0); const v = Math.max(0, ...(inn.get(id) || []).map(p => deep(p) + 1)); depth.set(id, v); return v; };
  const at = id => dayMs(nodes.get(id)?.date?.start) ?? Infinity;
  return chosen.sort((a, b) => deep(a.id) - deep(b.id) || at(a.id) - at(b.id));
}

// The cards an answer names (2026-11-26: bold words first, **…**, then a card's name written in the answer). An answer
// written finer than the cards names them too (2026-11-27 night, the audit: on the LoP board the chat's "LoP 첫 버전 범위
// 정하기" and "AIPlanDiagram 초안의 관련연구 목록 뽑기" lit nothing, being "Library of Papers 개발" and "관련연구 다시
// 파악하고 글 수정"): a part of the answer, each bold part first and then each sentence, names the card it shares the most
// words with, two at least (words of two syllables or more, particles off; an abbreviation stands for the words it is made
// of, "LoP" for "Library of Papers"); in a bold part one word of three syllables or more that no other card has is
// enough ("관련연구"). Cards tied in one part are all named ("세 연구실 교수님 확인"). What is over is not named (a done
// 할 일, a passed 일정, a 결과물 already there), and for 'now' only work is (a 일정 is not done by anyone). At most `max`,
// as many as the lens lights, in the answer's order. -> [id]
export function namedIn(plan, text, { max = 3, intent = null, today = null } = {}) {
  const norm = s => String(s || '').replace(/[\s·・,.()\[\]?!:~'"‘’“”-]/g, '').toLowerCase();
  const said = String(text || ''), flat = norm(said);
  const { nodes, given } = graph(plan);
  const over = n => finished(n, today) || given(n.id);
  const cards = [...nodes.values()].filter(n => (intent === 'now' ? ['task', 'deliverable'] : ['task', 'milestone', 'deliverable']).includes(cardKind(n)) && norm(n.name).length >= 3 && !over(n));
  const hits = new Map();
  const hit = (id, rank) => { if (!hits.has(id) || hits.get(id) > rank) hits.set(id, rank); };
  // a card's whole name: in a bold part (or a bold part within its name), or anywhere in the answer
  const boldParts = [...said.matchAll(/\*\*(.+?)\*\*/g)].map(m => ({ text: m[1], at: m.index }));
  const bold = boldParts.map(b => norm(b.text));
  for (const n of cards) {
    const k = norm(n.name);
    const b = bold.findIndex(x => x && (x === k || x.includes(k) || (k.includes(x) && x.length >= 4)));
    const at = flat.indexOf(k);
    if (b >= 0) hit(n.id, b); else if (at >= 0) hit(n.id, 100 + at);
  }
  // shared words, part by part
  const vocab = new Map(cards.map(n => [n.id, cardWords(n.name)]));
  const rare = w => [...vocab.values()].filter(v => v.words.has(w)).length === 1;
  const parts = [...boldParts.map((b, i) => ({ text: b.text, rank: i, bold: true })),
    ...said.replace(/\*\*(.+?)\*\*/g, m => ' '.repeat(m.length)).split(/\n|(?<=[.!?])\s+/).map(s => ({ text: s, rank: 100 + Math.max(0, flat.indexOf(norm(s).slice(0, 12))), bold: false }))];
  for (const p of parts) {
    const pf = norm(p.text), abbr = abbreviations(p.text);
    if (!pf) continue;
    const scored = [];
    for (const n of cards) {
      const v = vocab.get(n.id), got = new Set([...v.words].filter(w => pf.includes(w)));
      for (const a of abbr) for (const w of v.abbr.get(a) || []) got.add(w);
      const score = got.size >= 2 ? got.size : got.size === 1 && p.bold && [...got].every(w => (/^[가-힣]+$/.test(w) ? chars(w) >= 3 : w.length >= 4) && rare(w)) ? 1 : 0;
      if (score) scored.push({ id: n.id, score, got });
    }
    // the best (all of them when tied), and another only with a word of its own no better one shares: "원고를 마무리하고
    // 교수님께 보여 드리세요" names both 원고 마무리 and 보여 드리기, "우리 연구실 교수님 확인" not the other labs' checks
    scored.sort((a, b) => b.score - a.score);
    const top = scored[0]?.score;
    for (const s of scored) if (s.score === top || (s.score >= 2 && [...s.got].some(w => !scored.some(o => o.score > s.score && [...o.got].some(x => x.includes(w)))))) hit(s.id, p.rank);
  }
  return [...hits].sort((a, b) => a[1] - b[1]).slice(0, max).map(([id]) => id);
}
// A card's words for namedIn: two syllables or more (a Latin word two letters or more), particles off, words every card
// may have aside; and its abbreviations: the first letters of two or more Latin words in a row ("lop" -> library, papers)
const PARTICLE = /(에서는|에게서|으로는|에서|에게|께서|으로|까지|부터|처럼|보다|이랑|하고|은|는|이|가|을|를|의|에|께|로|와|과|도|만|랑)$/;
const FILLER = new Set(['지금', '오늘', '내일', '이번', '다음', '먼저', '우선', '바로', '이제', '당장', '정도', '같이', '함께', '모두', '다시', '미리', '일찍', '가장', '제일', '이후', '이전', '동안', '기준', '위해', '위한', '대한', '통해', '가지', 'of', 'the', 'and', 'for', 'to', 'in', 'on', 'an', 'by', 'with']);
function cardWords(name) {
  const raw = String(name || '').split(/[\s·・,.()\[\]?!:;~'"‘’“”/\-–—]+/).flatMap(w => w.split(/(?<=[A-Za-z0-9])(?=[가-힣])|(?<=[가-힣])(?=[A-Za-z0-9])/)).filter(Boolean);
  const clean = w => { let x = w.toLowerCase(); if (/^[가-힣]+$/.test(x)) { const m = PARTICLE.exec(x); if (m && chars(x) - chars(m[0]) >= 2) x = x.slice(0, -m[0].length); } return x; };
  const isWord = x => !FILLER.has(x) && (/^[가-힣]+$/.test(x) ? chars(x) >= 2 : /^[a-z][a-z0-9]+$/.test(x));
  const words = new Set(raw.map(clean).filter(isWord)), abbr = new Map();
  const latin = raw.map(w => (/^[A-Za-z][A-Za-z0-9]*$/.test(w) ? w : null));
  for (let i = 0; i < latin.length; i++) for (let j = i + 2; j <= latin.length && latin.slice(i, j).every(Boolean); j++) {
    const run = latin.slice(i, j); abbr.set(run.map(w => w[0]).join('').toLowerCase(), run.map(w => w.toLowerCase()).filter(isWord));
  }
  return { words, abbr };
}
// the abbreviations an answer writes: Latin words of two to six letters with two capitals or more ("LoP", "UIST")
const abbreviations = s => [...String(s || '').matchAll(/(?<![A-Za-z])[A-Za-z]{2,6}(?![A-Za-z])/g)].map(m => m[0]).filter(w => (w.match(/[A-Z]/g) || []).length >= 2).map(w => w.toLowerCase());
