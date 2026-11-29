// The card board (2026-11-25, after the design workshop with 한비 and 태규): the plan drawn by the app itself, and moved
// by hand like objects on a Figma board.
// One object, varied where the meaning differs (2026-11-26 evening, docs/디자인시스템_종마다_다른_물건.md; the user:
// "전체적으로 카드 디자인 좀 너무 난잡해보여 ... 애플 디자인 가이드 생각하면서 다시 만들어봐", and earlier the same day
// "현재 다 카드 베이스로 너무 구분이 안되니깐"): every kind is the same white rounded card, one material, one font, one
// grey scale, and a leading slot on its left says what it is before a word is read, the title and one secondary line
// beside it:
//  - 할 일: a round checkbox (as in Apple's Reminders), the only thing ticked; under the title "~12/8 화" or "기한 ?"
//  - 일정: a small calendar leaf, the weekday on top and the date big under it ("화" over "12/15"; "?" when it has no
//    date); under the title only where it stands in time (D-12, 오늘, and D+1 in the tertiary grey once its day has
//    passed, the title and date as they were: a 일정 is never late and never done by time)
//  - 결과물: a page with a folded corner as tall as the title and its line, blank while to be made, filled with written
//    lines once made; under the title 미완성 or 완성, nothing more (만들 것 / 만듦 until 2026-11-27). Never ticked
//  - 목표: the same card on a light warm surface, an orange bar down its leading edge (as Calendar marks an event), a
//    filled flag and a bolder title, at the top right of the work it is for
//  - people are round faces with their names under them
//  - a memo, a board note (advice or a question) and a reference are one note form: a sand note on its card's top right
//    corner, several stacked; a question starts with a "?" glyph, advice with a light bulb (both go to the chat when
//    pressed), a reference with a link glyph
//  - lines meet the card's sides (a face's, a person's name hanging under it)
//  - no frame and no title inside the drawing: the board is open
//  - the layout agent places the items and picks the lines drawn as the plan's flow (lib/card-layout.mjs); an item
//    dragged by hand keeps its place; when the plan changes, items slide to their new places
//  - then the board lays itself out (card-time.js): time left to right, a chain one row however long, work that can go
//    on at the same time one over another, every person in the first column, where the plan starts from them (no group
//    bands since 2026-11-27)
//  - only the flow is drawn; picking an item shows what it touches: the work a change to it would reach, what it waits on
//  - a line's end is dragged onto another item to join it there
import { DONE_KINDS } from './plan-model.js?v=mx2h00am';
import { CARD_W, COL, MARGIN, PERSON_W, toPx, cardKind, isMemo, isPerson, isGoal, flowLinkIds, impactOf, personWork, assignPortraits, portraitUrl, PORTRAITS, handovers, goalPeople, chainStarts } from './card-geometry.js?v=mx2h00am';
import { arrangeTime, twoWay, goalShort, structureKey, linkSig, makeRoom, hashText } from './card-time.js?v=mx2h00am';
export { cardKind };
export const cardMarkup = (...a) => cardHtml(...a);

const GAP_Y = 28, MEMO_GAP = 18, BAND_GAP = 84;
// Notes on an item (2026-11-26 evening, one note form for memos, questions and references; the user: "원래 내 가이드에
// 메모밖에 없었는데 ... 이 모든 정보를 잘 표현할 수 있는 통일된 형태여야 해"): a stack of sand notes on the shape's top
// right corner. The lowest reaches NOTE_OUT past the corner and NOTE_DOWN down over the card's empty top margin (above
// its words), most of it on the card (hung 112px off the corner a sticky floated between two cards); each next note
// lies NOTE_GAP over the one under it. (NOTE_DOWN 6 since 2026-11-26 night, the judges: at 12 the note cut through the
// card's edge on paper and ended a few px over the title; it still reads as stuck on)
export const NOTE_OUT = 44, NOTE_DOWN = 6, NOTE_GAP = 6;

// the thesis's six kinds (table 4.1). The board does not colour a kind; the colours stay for the key schedule's marks
// (app.js)
export const CARD_KINDS = {
  task: { label: '할 일', color: '#4C7CF0' },
  milestone: { label: '일정', color: '#E9A23B' },
  deliverable: { label: '결과물', color: '#2EAD76' },
  goal: { label: '목표', color: '#EE5F45' },
  memo: { label: '메모', color: '#9A84E6' },
  person: { label: '인물', color: '#5B6475' },
};
// a question, an idea, a hypothesis or a constraint is a memo on the board, one of the thesis's six kinds (2026-11-25,
// the user: "질문이 아니라 메모라고")
const kindLabel = n => CARD_KINDS[cardKind(n)].label;

// The glyphs: monoline marks in the manner of SF Symbols, on one 20px grid with one 1.6 stroke and round ends, in the
// colour of the words beside them (currentColor); never emoji, never pictures (no pole, no pennant, no seal)
const SVG = (box, body) => `<svg class="g" viewBox="${box}" aria-hidden="true" focusable="false">${body}</svg>`;
const LINE = 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
export const GLYPH = {
  check: SVG('0 0 20 20', '<path d="M5.7 10.3l2.9 2.9 5.7-6.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'),
  // (the goal's flag is filled, as SF Symbols' flag.fill: on the goal's warm surface a line flag read as a faint mark in
  // a squint, 2026-11-26 night)
  flag: SVG('0 0 20 20', `<path d="M4.6 17.8V3" ${LINE}/><path d="M4.6 3.7c1.9-1.1 3.8-1.1 5.7 0s3.8 1.1 5.7 0v7.4c-1.9 1.1-3.8 1.1-5.7 0s-3.8-1.1-5.7 0z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`),
  ask: SVG('0 0 20 20', `<circle cx="10" cy="10" r="7.7" ${LINE}/><path d="M7.85 8a2.2 2.2 0 1 1 3.15 2c-.62.33-1.02.85-1.02 1.52v.38" ${LINE}/><circle cx="10" cy="14.3" r="1" fill="currentColor"/>`),
  link: SVG('0 0 20 20', `<path d="M8.5 11.5a3 3 0 0 0 4.25 0l2.6-2.6a3 3 0 0 0-4.25-4.25l-1.15 1.15" ${LINE}/><path d="M11.5 8.5a3 3 0 0 0-4.25 0l-2.6 2.6a3 3 0 0 0 4.25 4.25l1.15-1.15" ${LINE}/>`),
  // (a board note that is advice, not a question: something to keep in mind, the lead's "보드 노트", 2026-11-26)
  tip: SVG('0 0 20 20', `<path d="M7.4 13.4c-1.6-1.1-2.6-2.9-2.6-4.9a5.2 5.2 0 0 1 10.4 0c0 2-1 3.8-2.6 4.9v1.4H7.4z" ${LINE}/><path d="M7.8 17.6h4.4" ${LINE}/>`),
};
// a note phrased as a question starts with "?"; a board note pressed goes to the chat (data.asked), and one that is not a
// question (advice from a capable colleague, something to keep in mind: what the plan agent mostly writes now) starts
// with a light bulb. The words decide, not the kind the agent gave it (2026-11-26 night: a board note of kind question
// that gave advice showed "?")
const isAsk = n => /[?？]\s*$/.test(String(n?.name || ''));
// the glyph a note starts with: 'ask', 'tip', 'link' or '' (a plain memo, its words alone)
export function noteGlyph(n) {
  if (refLinks(n).length) return 'link';
  if (n?.data?.asked || n?.data?.ask) return isAsk(n) ? 'ask' : 'tip';
  return isAsk(n) || (n?.kind || n?.type) === 'question' ? 'ask' : '';
}
// a 결과물's thumbnail: a page with its top right corner folded, as tall as the title and the line under it, blank while
// the result is still to be made, filled and written once made (2026-11-26 night, the judges: the small grey outline
// page and the round checkbox became one faint smudge in a squint and in grey, and a 결과물 passed for a 할 일 whose box
// was missing)
const docSvg = made => `<svg class="cb-doc${made ? ' made' : ''}" viewBox="0 0 32 40" aria-hidden="true" focusable="false"><path class="pg" d="M5 1.5h14.8l10.2 10.2v23.8a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3v-31a3 3 0 0 1 3-3z"/><path class="fold" d="M19.6 1.7v7a3 3 0 0 0 3 3h7.2"/>${made ? '<path class="ln" d="M8 19.5h16M8 25h16M8 30.5h10"/>' : ''}</svg>`;

const esc = t => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const dayOf = n => (n.date?.start ? Date.parse(`${n.date.start}T00:00:00Z`) : null);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
// the day an item was ticked, on the board's own clock ("11/25")
// an undated item that started done because the user said it was already done (store.mjs stamps it noon of the day it
// was drawn): it was done before, not on that day (2026-11-26, the user: "11/26 완료" for a paper published long ago)
export const doneBefore = n => !!n.done && !n.date?.start && /T03:00:00\.000Z$/.test(n.doneAt || '');
export const tickDay = n => (n.doneAt && !doneBefore(n) ? new Date(n.doneAt).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' }).replace(/\.\s*/g, '/').replace(/\/$/, '') : '');
const isDone = n => !!n?.done || n?.data?.status === 'done';

// One date language (2026-11-26, the user: a 일정's big date block and a 할 일's small 기한 tag looked unrelated): the
// month and day bold in even figures, the weekday light beside it, never under it ("12/15 화"); big in a 일정's leading
// slot (the 일정 is its date), small in a 할 일's secondary line ("~12/8 화")
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
export function dateToken(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); if (!m) return null;
  return { md: `${+m[2]}/${+m[3]}`, wd: WEEK[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()] };
}
const dateHtml = (iso, lead = '') => { const t = dateToken(iso); return t ? `<span class="cb-dt">${lead ? `<i>${lead}</i>` : ''}<b>${t.md}</b><small>${t.wd}</small></span>` : ''; };
// A rough date as the user said it ("1월 초", "12월 말": date.label; 2026-11-26, the plan agent writes a rough date there
// and no longer in the name, the judges: "원고 초안 완성 (1월 초)" showed "? 날짜" beside its own words) stands where a day
// would, in the same token; a label that is a day itself ("12/15(화)") is left to the day
// (a label written with its own "~", "~12/14(월)", is the day too: the board drew "~ ~12/14(월)", 2026-11-26 night, gen4)
export const roughDate = n => { const l = String(n?.date?.label || '').trim().replace(/^~\s*/, ''); return l && !/^\d{1,2}\s*\/\s*\d{1,2}/.test(l) ? l : ''; };
// A rough date an older plan agent left in the name ("예산안 제출 마감 (12월 말)", "원고 초안 완성 (1월 초)"; 2026-11-26
// night, the judges: such a 일정 showed an empty date slot beside its own words) is lifted out of the title into the
// date's place, as date.label is, when the item has no date of its own. -> { name, rough } or null
const ROUGH_IN_NAME = /\s*\((\d{1,2}\s*월(?:\s*(?:초|중순|중|말|첫째\s*주|마지막\s*주))?)\)\s*$/;
export function nameRough(n) {
  if (dateToken(n?.date?.start) || roughDate(n)) return null;
  const name = String(n?.name || ''), m = ROUGH_IN_NAME.exec(name);
  return m && m.index > 0 ? { name: name.slice(0, m.index).trim(), rough: m[1].replace(/\s+/g, ' ') } : null;
}
// A 일정's leading slot: a small calendar leaf (2026-11-26 night, the judges and the user: in a squint and in grey an
// undated 일정 passed for a 할 일, and on most 일정 the title outweighed the date beside it): a rounded tile, the weekday
// small on top and the date big under it ("화" over "12/15", the one date language); a range its end on top ("~10/29"
// over "10/27"); a rough date its month on top and the rest big ("12월" over "말"); no date "날짜" over a big "?". The
// date is the 일정's hero on every 일정.
function calHtml(n, rough) {
  const t = dateToken(n.date?.start), end = n.date?.end && n.date.end !== n.date.start ? dateToken(n.date.end) : null;
  // (the words the user said come first, though the plan agent also gives the period's end day for the order: "12월 말"
  // showed as "12/31", 2026-11-26 night, gen5; a 할 일 already said "~1월 초")
  const m = rough && /^(\d{1,2}\s*월)\s*(\S.{0,2})$/.exec(rough);
  if (m) return `<span class="cb-cal rough"><small>${esc(m[1])}</small><b>${esc(m[2])}</b></span>`;
  if (rough) return `<span class="cb-cal rough long"><small>날짜</small><b>${esc(rough)}</b></span>`;
  if (t) return `<span class="cb-cal"><small>${end ? `~${end.md}` : t.wd}</small><b>${t.md}</b></span>`;
  return '<span class="cb-cal none" title="날짜 미정"><small>날짜</small><b>?</b></span>';
}
// Where an item stands in time from the board's today (its end day, or its one day), in the Korean D-day words: D-12
// before, 오늘 on the day, D+1 after it (2026-11-27, the user: "마감이라고 날짜 나올 필요없어 D-day는 좋은 것 같아").
// -> { level: 'ahead' | 'soon' | 'today' | 'past' | 'late' | 'done', days, text } or null (no date)
export function timeState(n, today) {
  const due = n?.date?.end || n?.date?.start;
  if (!ISO.test(due || '') || !ISO.test(today || '')) return null;
  const days = Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 864e5);
  const text = days > 0 ? `D-${days}` : days === 0 ? '오늘' : `D+${-days}`;
  if (isDone(n)) return { level: 'done', days, text };
  // a 일정 whose day has passed is neither late (red is for work a tick can clear, and a 일정 has no tick: the 11/26
  // 마감 said "1일 지남" in red at 1 a.m. on the 27th) nor done: "끝남" looked like a completion nobody had marked
  // (2026-11-27, the user: "완료됐다는 표시도 없는데 저게 나올필요가?"). It is past, D+1 in the tertiary grey
  if (days < 0) return { level: cardKind(n) === 'milestone' ? 'past' : 'late', days, text };
  if (days === 0) return { level: 'today', days, text };
  return { level: days <= 3 ? 'soon' : 'ahead', days, text };
}
// A 할 일 with no date of its own that leads by arrows (straight, or through other open work with no date) into a 일정
// whose day has passed is late, counted from that 일정's day: it had to be done before it (2026-11-27 night, the judges:
// the open work before the passed '발표자료·스크립트 완성' kept a plain open ring). A tick clears it as always.
// -> { days, text: 'D+n' } (from the earliest such 일정) or null
export function lateBy(n, plan, today) {
  if (!n || cardKind(n) !== 'task' || isDone(n) || ISO.test(n.date?.end || n.date?.start || '') || !ISO.test(today || '')) return null;
  const nodes = new Map((plan?.nodes || []).map(x => [x.id, x]));
  const outs = new Map(); for (const l of plan?.links || []) if (l.from !== l.to) outs.set(l.from, [...(outs.get(l.from) || []), l.to]);
  let days = 0;
  for (let q = [n.id], seen = new Set(q); q.length; ) {
    const id = q.shift();
    for (const to of outs.get(id) || []) {
      const m = nodes.get(to); if (!m || seen.has(to)) continue; seen.add(to);
      const k = cardKind(m);
      if (k === 'milestone') { const t = timeState(m, today); if (t?.level === 'past') days = Math.max(days, -t.days); }
      else if (['task', 'deliverable'].includes(k) && !isDone(m) && !ISO.test(m.date?.end || m.date?.start || '')) q.push(to);
    }
  }
  return days > 0 ? { days, text: `D+${days}` } : null;
}
// A 결과물 is made when it is marked done or when the work that makes it (a 할 일 with an arrow into it) is ticked; it is
// never ticked itself (2026-11-26, 태규: a 결과물 and a 일정 with a tick looked like 할 일)
// Two words only: 완성 or 미완성 (2026-11-27, the user: "이전에 완성 이런식으로 중간 결과물에 사족을 붙이는데 그냥 만들어진 건
// 완성, 아직 안만들어진 것은 미완성 이렇게 2개로만"; '이전에 완성', '11/25 완성' went)
export function madeState(n, plan) {
  const said = () => '완성';
  if (isDone(n)) return { made: true, text: said(n) };
  const nodes = new Map((plan?.nodes || []).map(x => [x.id, x]));
  const by = (plan?.links || []).map(l => (l.to === n.id ? nodes.get(l.from) : null)).find(t => t && cardKind(t) === 'task' && isDone(t));
  return by ? { made: true, text: said(by), by: by.id } : { made: false, text: '미완성' };
}
// only a 할 일 is ticked (2026-11-26, the user): a 일정 is done by time, a 결과물 by being made
export const tickable = n => cardKind(n) === 'task' && DONE_KINDS.has(n.kind || n.type);
// the card's finished look (the title, and a 일정's date, in grey): a ticked item only; a 일정 whose day has passed keeps
// its title and date (2026-11-27, the user: a passed 일정 is not done)
export const looksDone = n => !!n?.done;
// The look "ready" only (night of 2026-11-27, gated on html[data-cb-look="ready"], public/looks/ready.css): the 할 일
// that can start now, by plan-lens.js nowSet's rule: every item before it (through a hand-over too) ticked or made, a
// 결과물 no work makes, or a 일정 (a dated goal) whose day has passed. -> Set of ids, worn as .ready
export function readyIds(plan, today) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n])), hand = handovers(plan), inn = new Map();
  const work = id => ['task', 'milestone', 'deliverable', 'goal'].includes(cardKind(nodes.get(id)));
  for (const l of plan?.links || []) for (const to of [l.to, hand.get(l.id)]) if (to && to !== l.from && work(l.from) && work(to)) inn.set(to, [...(inn.get(to) || []), l.from]);
  const over = id => { const n = nodes.get(id), k = cardKind(n), d = String(n?.date?.start || '').slice(0, 10); return isDone(n) || (k === 'deliverable' && !inn.has(id)) || (['milestone', 'goal'].includes(k) && ISO.test(d) && ISO.test(today || '') && d < today) || (k === 'goal' && !n?.date?.start); };
  return new Set([...nodes.values()].filter(n => cardKind(n) === 'task' && !over(n.id) && (inn.get(n.id) || []).every(over)).map(n => n.id));
}

// four arrow handles, one on each side of the shape, shown when the pointer comes near: dragged onto another item, a
// new arrow (2026-11-25, the user: "노드 상하좌우 옆에 있는 화살표 가까이 가져가면 생성")
const ARROWS = { top: '↑', right: '→', bottom: '↓', left: '←' };
const connectors = n => Object.keys(ARROWS).map(side => `<button type="button" class="cb-connect ${side}" data-connect="${esc(n.id)}" title="끌어서 다른 카드로 화살표 잇기" aria-label="${esc(n.name)}에서 화살표 잇기"></button>`).join('');
// an item new since the user last looked (or changed): a NEW pill at its shape's top right, pressed (or the item picked)
// to clear it
// (a dot on the card's top right corner, filled for a new item, hollow for a changed one, one colour: 2026-11-27 night, the
// user: the 새로 / 바뀜 pills were too loud; the words stay for screen readers and the tooltip)
const newPill = (n, change) => (change ? `<button type="button" class="cb-new${change === 'new' ? '' : ' chg'}" data-confirm="${esc(n.id)}" title="${change === 'new' ? '새로 생김' : '바뀜'} · 눌러서 확인" aria-label="${change === 'new' ? '새로 생김' : '바뀜'}, 눌러서 확인">${change === 'new' ? '새로' : '바뀜'}</button>` : '');
// A reference memo: links worth reading for the work it is stuck on (2026-11-26, the user: a "write the paper" card
// should carry the CHI template site and what to refer to). Only http(s) links are shown; the server keeps only links
// from the lab's reference list or from the conversation (lib/lab-knowledge.mjs).
export const refLinks = n => (Array.isArray(n?.data?.links) ? n.data.links : []).filter(l => /^https?:\/\/[^\s"'<>]+$/.test(String(l?.url || '')));
const hostOf = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
// The words of a reference note (2026-11-26): a note named as its one link, or nearly ("CHI 2027 포스터 안내" for the
// page "CHI 2027 포스터", "PCS 제출 시스템" for "PCS"), is one link in the note's own words; else the note's name, then a
// line for each link. A name that only says it is a reference ("참고 자료") is left out.
// -> { head: the note's name over its links ('' for none), links: [{ url, title, site }] }
export function refNote(n) {
  const links = refLinks(n).slice(0, 3).map(l => ({ url: l.url, title: String(l.title || '').trim() || hostOf(l.url), site: hostOf(l.url) }));
  const name = String(n?.name || '').trim(), plain = /^참고\s*(자료|링크|사이트)?$/.test(name);
  if (links.length === 1 && (plain || sameWords(name, links[0].title))) return { head: '', links: [{ ...links[0], title: plain ? links[0].title : name }] };
  return { head: plain ? '' : name, links };
}
// two names for the same thing: one holds the other, or they share half their words
function sameWords(a, b) {
  const flat = s => String(s || '').replace(/\s+/g, '').toLowerCase(), words = s => String(s || '').toLowerCase().split(/[\s·,()[\]-]+/).filter(Boolean);
  if (!flat(a) || !flat(b)) return false;
  if (flat(a).includes(flat(b)) || flat(b).includes(flat(a))) return true;
  const wa = words(a), wb = new Set(words(b)), shared = wa.filter(w => wb.has(w)).length;
  return shared * 2 >= Math.min(wa.length, wb.size);
}
// does a person take part in this item: a person's line to it (drawn, or left out for their name on it), or a 일정's
// line to a person
const hasPerson = (n, plan) => {
  const nodes = new Map((plan?.nodes || []).map(x => [x.id, x]));
  return (plan?.links || []).some(l => (l.to === n.id && isPerson(nodes.get(l.from))) || (l.from === n.id && cardKind(n) === 'milestone' && isPerson(nodes.get(l.to))));
};
// the soft tags in a secondary line: what is still missing ("담당자 ?"), and "확인 필요"
function tags(n, missing, { skip = [] } = {}) {
  const out = [];
  if (!isDone(n)) for (const f of missing) if (!skip.includes(f)) out.push(`<span class="cb-tag">${esc(f)} ?</span>`);
  if (!isDone(n) && n.data?.status === 'open' && !isMemo(n)) out.push('<span class="cb-tag">확인 필요</span>');
  return out;
}
// a 할 일 whose next item is a dated 일정: its "기한 ?" stays when the board shows only those (html[data-cb-due="near"],
// styles.css; public/looks/look.js); every other "기한 ?" is marked far. A class, so a card's size never waits on the
// switch (2026-11-27, the design audit E1: 50 of the 54 할 일 on the nine boards wore "기한 ?")
const beforeDated = (n, plan) => {
  const nodes = new Map((plan?.nodes || []).map(x => [x.id, x]));
  return (plan?.links || []).some(l => { const m = l.from === n.id && nodes.get(l.to); return !!m && cardKind(m) === 'milestone' && !!dateToken(m.date?.start || m.date?.end); });
};
// a due day in a secondary line: "~12/8 화 · D-11", in the 일정's D-day words (within 3 days at 650, 오늘, D+2 in red
// once it has passed: 2026-11-27, the design audit C5, a 일정 always said D-n and a 할 일 only within 3 days, two date
// languages on one board); a rough day ("~1월 초") never with a D-day, only red once its period is over (audit C3)
function dueParts(n, today, rough = roughDate(n)) {
  const iso = n.date?.end || n.date?.start; if (!dateToken(iso) && !rough) return [];
  const t = timeState(n, today), late = t?.level === 'late' ? ' late' : '';
  const said = rough ? `<span class="cb-dt"><i>~</i><b>${esc(rough)}</b></span>` : dateHtml(iso, '~');
  return [`<span class="cb-st due${late}">${said}</span>`, ...(t && !rough && t.level !== 'done' ? [`<span class="cb-st ${t.level}">${esc(t.text)}</span>`] : [])];
}
// A person whose line to this work would cross the board (farLines): their name, a secondary word at the end of the
// work's secondary line, "기한 ? · 나" (2026-11-26, the design review: a face alone on the card's corner read as a stray
// avatar; 2026-11-27, the judges: a portrait squeezed into a 16px disc in a white pill was a smudge and a third pill
// beside the grey tags, and its key mark looked like the 할 일's). The face stays for the person on the board.
const whoWords = owners => owners.map(o => `<span class="cb-st who" title="${esc(o.name)} 담당">${esc(o.name)}</span>`);
// A note: memo, board question and reference in one form (2026-11-26 evening: a speech bubble, a footnote and a sticky
// were three things to explain). The note's words are its .cb-title (renamed like any memo); a question starts with a
// "?" glyph (a board question goes to the chat when pressed), a reference with a link glyph, its link title opening in a
// new tab and its site under it in the secondary tone.
function noteHtml(n, change) {
  const pill = newPill(n, change);
  if (refLinks(n).length) {
    const { head, links } = refNote(n);
    // (a link reads as the memo's own words, 16px like any note, the site a quiet word after it; the link glyph says it
    // opens: an underlined title with the address under it read as a separate hyperlink element, 2026-11-26 night)
    // (a long site breaks after its dots, never in the middle of a word: "new.precisionconference.co / m")
    const a = (l, title) => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" data-link title="${esc(l.url)}">${title} <small>${esc(l.site).replace(/\./g, '.<wbr>')}</small></a>`;
    const only = !head && links.length === 1 && links[0].title === String(n.name || '').trim();
    const name = head ? `<div class="cb-title">${esc(head)}</div>` : only ? '' : `<span class="cb-title cb-sr">${esc(n.name)}</span>`;
    return `<span class="cb-note-g" role="img" aria-label="참고 링크">${GLYPH.link}</span><div class="cb-note-text">${name}${links.map(l => a(l, `<span class="cb-link${only ? ' cb-title' : ''}">${esc(l.title)}</span>`)).join('')}</div>${pill}`;
  }
  const g = noteGlyph(n);
  // (a board note the AI wrote is a note like any other, picked, moved, edited, deleted; its glyph is the button that
  // takes it to the chat, 2026-11-27, the user: "AI가 생성한 메모도 움직이고 없앨 수도 있게 해줘야 할듯. 모든 상호작용을 다
  // 막아놨네?")
  const glyph = !g ? '' : n.data?.asked ? `<button type="button" class="cb-note-g cb-ask" data-ask="${esc(n.id)}" title="채팅에서 이어 이야기하기" aria-label="${g === 'ask' ? '질문' : '챙길 것'}: 채팅에서 이어 이야기하기">${GLYPH[g]}</button>` : `<span class="cb-note-g" role="img" aria-label="${g === 'ask' ? '질문' : '챙길 것'}">${GLYPH[g]}</span>`;
  return `${glyph}<div class="cb-note-text"><div class="cb-title">${esc(n.name)}</div></div>${pill}`;
}
// A day the user types on a card (the board's date box, 2026-11-30): "12/8", "12/8~12/12", "12.8", "12월 8일",
// "2027-01-08" -> { start[, end] }; empty -> null (the date taken off); undefined when it does not read as a day. A day
// without its year is the first such day from two months before the board's day on (on 12/2, "1/8" is next January and
// "11/30" two days ago); a range's end, the first on or after its start.
const two = v => String(v).padStart(2, '0');
const realDay = v => { const t = Date.parse(`${v}T00:00:00Z`); return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v; };
const daysFrom = (iso, k) => new Date(Date.parse(`${iso}T00:00:00Z`) + k * 864e5).toISOString().slice(0, 10);
export function readDay(words, today = null) {
  // (the board's own forms read too: "~12/8", "12/8 화", "12/8(화)")
  const s = String(words ?? '').replace(/\s+/g, '').replace(/^~/, '').replace(/\(?[일월화수목금토]\)?(?=~|$)/g, '').replace(/[–—-](?=\d{1,2}[./월])/g, '~');
  if (!s) return null;
  const base = /^\d{4}-\d{2}-\d{2}$/.test(today || '') ? today : new Date().toISOString().slice(0, 10);
  const parts = s.split('~');
  if (parts.length > 2 || !parts[0]) return undefined;
  const one = (w, after) => {
    let x = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\.?$/.exec(w);
    if (x) { const v = `${x[1]}-${two(x[2])}-${two(x[3])}`; return realDay(v) ? v : undefined; }
    x = /^(\d{1,2})[./](\d{1,2})\.?$/.exec(w) || /^(\d{1,2})월(\d{1,2})일?$/.exec(w);
    if (!x) return undefined;
    const from = after || daysFrom(base, -60), y0 = Number(from.slice(0, 4));
    for (let y = y0; y <= y0 + 4; y++) { const v = `${y}-${two(x[1])}-${two(x[2])}`; if (realDay(v) && v >= from) return v; }
    return undefined;
  };
  const start = one(parts[0]);
  if (!start) return undefined;
  if (parts.length === 1 || !parts[1]) return { start };
  const end = one(parts[1], start);
  // (a yearless end half a year past its start is a range typed backwards, "12/12~12/8", not a year-long one)
  if (end && !/^\d{4}/.test(parts[1]) && end > daysFrom(start, 183)) return undefined;
  if (end && end < start) return undefined;
  return !end ? undefined : end === start ? { start } : { start, end };
}
// a card's date in the words the box shows: "12/8", "12/8~12/12", with its year when the board's day would read it otherwise
export function dayWords(d, today = null) {
  const a = d?.start || d?.end; if (!/^\d{4}-\d{2}-\d{2}$/.test(a || '')) return '';
  const b = d.end && d.end !== a && /^\d{4}-\d{2}-\d{2}$/.test(d.end) ? d.end : null;
  const md = v => `${Number(v.slice(5, 7))}/${Number(v.slice(8, 10))}`;
  const short = b ? `${md(a)}~${md(b)}` : md(a), back = readDay(short, today);
  return back && back.start === a && (back.end || null) === b ? short : b ? `${a}~${b}` : a;
}
// (exported for the tests as cardMarkup: an item's markup, no DOM needed)
export function cardHtml(n, { portrait, change, tickable: canTick, gaps, today, plan, owners = [], role = '' } = {}) {
  const kind = cardKind(n);
  const missing = new Set([...(n.data?.missing || []).map(m => m.field), ...(gaps || [])]);
  // (a person known to take part is no blank: the gen3 lab demo board's '데모 먼저 보여 주고 피드백 받기' said 담당자 ? with
  // 나's line to it in the plan, left undrawn because 나 already does the work before it; 2026-11-27, the judges)
  if (missing.has('담당자') && hasPerson(n, plan)) missing.delete('담당자');
  if (kind === 'person') {
    // a person is a round face in a white ring, the name under it, whole: it wraps, never cut short with "…"
    // (2026-11-25, the user: "원 카드"; 2026-11-26: "우리 연구실 교..." was cut); a person joined only to the goal says
    // their part under their name in the secondary tone ("공저자", goalPeople)
    const face = portrait ? `<img src="${esc(portraitUrl(portrait))}" alt="" draggable="false">` : '';
    const name = role ? `<span class="cb-pn">${esc(n.name)}</span><small class="cb-role">${esc(role)}</small>` : esc(n.name);
    return `<span class="cb-shape cb-face">${face}${connectors(n)}</span><button type="button" class="cb-face-edit" data-face="${esc(n.id)}" title="얼굴 바꾸기" aria-label="${esc(n.name)} 얼굴 바꾸기">↻</button><span class="cb-pname">${name}</span>${newPill(n, change)}`;
  }
  if (kind === 'memo') return noteHtml(n, change);
  // the one card: its leading slot says what it is, then the title and one secondary line
  let lead = '';
  const sub = [];
  const due = n.date?.end || n.date?.start;
  // (a rough date left in an old name goes to the date's place: nameRough)
  const lifted = nameRough(n), title = lifted?.name ?? n.name, rough = roughDate(n) || lifted?.rough || '';
  if (kind === 'task') {
    // the only thing ticked: a round checkbox (a ticked one fills); under the title the due day, or what is missing
    const late = lateBy(n, plan, today);
    const tickTitle = n.done ? `${tickDay(n) ? `${tickDay(n)}에 ` : ''}완료 · 다시 누르면 완료 취소` : '완료로 표시';
    lead = canTick && tickable(n) ? `<button type="button" class="cb-check${n.done ? ' on' : ''}" data-tick="${esc(n.id)}" aria-pressed="${!!n.done}" title="${esc(tickTitle)}">${GLYPH.check}</button>` : `<span class="cb-check${isDone(n) ? ' on' : ''}" aria-hidden="true">${GLYPH.check}</span>`;
    // (a done one says when it was done, not when it was due: 2026-11-25, the user, "체크된 날짜도 뜨게")
    // (the done words take the place of what the line said before the tick, and show or hide with it: a 할 일 whose only
    // second line was a 기한 ? hidden by html[data-cb-due] does not grow when ticked, so no card moves; 2026-11-27 night,
    // 52 board checks failed at ?due=near)
    const slot = isDone(n) && !dateToken(due) && !rough && missing.has('기한') && !tags({ ...n, done: false, data: { ...(n.data || {}), status: n.data?.status === 'done' ? undefined : n.data?.status } }, missing, { skip: ['기한'] }).length ? ` due-slot${beforeDated(n, plan) ? '' : ' far'}` : '';
    if (isDone(n)) sub.push(`<span class="cb-st done${slot}">${doneBefore(n) ? '이전에 완료' : tickDay(n) ? `<b>${esc(tickDay(n))}</b> 완료` : '완료'}</span>`);
    else if (dateToken(due) || rough) sub.push(...dueParts(n, today, rough));
    else if (late && missing.has('기한')) sub.push(`<span class="cb-st late" title="뒤의 일정이 지났어요">${esc(late.text)}</span>`);
    else if (missing.has('기한')) sub.push(`<span class="cb-tag due${beforeDated(n, plan) ? '' : ' far'}">기한 ?</span>`);
    const rest = tags(n, missing, { skip: ['기한'] });
    // (late with no 기한 ? to stand in for: before its other tags, on the line it already has; never a new line, so the
    // card's box stays as the layout agent placed it)
    if (late && !isDone(n) && !dateToken(due) && !rough && !missing.has('기한') && rest.length) sub.push(`<span class="cb-st late" title="뒤의 일정이 지났어요">${esc(late.text)}</span>`);
    sub.push(...rest);
  } else if (kind === 'milestone') {
    // its calendar leaf (calHtml) and, under the title, only where it stands in time: D-18, 오늘, D+1. No 마감 or 행사
    // word (2026-11-27, the user: "마감이라고 날짜 나올 필요없어 D-day는 좋은 것 같아"; the title most often says it)
    lead = calHtml(n, rough);
    // (a rough date, "12월 말", has no D-day: the period's end day the plan agent gives for the order is not a day the
    // user said, and "D-34" made up a precision the leaf's "12월 말" does not have; 2026-11-27, the design audit C3)
    const st = rough ? null : timeState(n, today);
    if (st) sub.push(`<span class="cb-st ${st.level}">${esc(st.text)}</span>`);
    sub.push(...tags(n, missing, { skip: ['기한', '날짜'] }));
  } else if (kind === 'deliverable') {
    // a page, filled and written once made; 미완성 or 완성 under the title (2026-11-27, the user: "만들 것 글씨를 미완성이라고
    // 바꾸고, 만듦을 완성이라고"), and the due day while it is still to be made
    const m = madeState(n, plan);
    lead = docSvg(m.made);
    sub.push(`<span class="cb-st${m.made ? ' made' : ''}">${esc(m.text)}</span>`);
    if (!m.made) sub.push(...dueParts(n, today, rough));
    sub.push(...tags(n, missing, { skip: ['기한'] }));
  } else {
    // the goal: the same card, the only one filled (a light warm tint) and marked as Calendar marks an event, a bar of
    // its colour down its leading edge, with a filled flag and a bolder title (2026-11-26 night, the user had accepted
    // such a tinted goal that morning; the pennant on a pole was tacky, and the quiet grey surface read as a disabled
    // card; 2026-11-27, the judges: in grey the tint was the board's own grey, styles.css); what the whole plan is for, at
    // the top right of its work with no line into it (2026-11-25, the user)
    lead = GLYPH.flag;
    sub.push('<span class="cb-st kind">최종 목표</span>');
    if (rough || dateToken(n.date?.start)) sub.push(`<span class="cb-st">${rough ? `<span class="cb-dt"><b>${esc(rough)}</b></span>` : dateHtml(n.date.start)}</span>`);
    if (isDone(n)) sub.push('<span class="cb-st made">이룸</span>');
  }
  sub.push(...whoWords(owners));
  const slot = { task: 'check', milestone: 'date', deliverable: 'doc', goal: 'flag' }[kind];
  return `<div class="cb-lead ${slot}${kind === 'milestone' && !dateToken(n.date?.start) && !rough ? ' undated' : ''}">${lead}</div><div class="cb-text"><div class="cb-title">${esc(title)}</div>${sub.length ? `<div class="cb-sub">${sub.join('')}</div>` : ''}</div>${newPill(n, change)}${connectors(n)}`;
}

// ---------- the paper figure's key ----------
// The key under a paper figure (2026-11-26, the lab took the ink direction's key into the paper figure): the kinds and
// the lines this board shows and nothing else, each by a small drawing of its own mark in the figure's ink, so a board
// taken into a paper says what its marks mean without a caption. The marks are the cards' leading slots (a round box, a
// bold date behind a hairline, a page, a flag on a filled card), the note with its glyph (hatched on paper), a face, and
// the lines. Each mark is drawn on a 46 × 32 box with classes the paper figure's tokens colour (styles.css, .cb-key),
// never colours of its own.
const KEY_SVG = body => `<svg class="cb-key-g" viewBox="0 0 46 32" aria-hidden="true" focusable="false">${body}</svg>`;
// (a person: a head and shoulders in a ring, the faces of the figure being grey drawings)
const k1 = v => Math.round(v * 10) / 10;
const KEY_HEAD = (cx, cy, r) => `<circle class="k-skin" cx="${cx}" cy="${k1(cy - r * 0.3)}" r="${k1(r * 0.36)}"/><path class="k-skin" d="M${k1(cx - r * 0.62)} ${k1(cy + r * 0.74)}C${k1(cx - r * 0.55)} ${k1(cy + r * 0.3)} ${k1(cx - r * 0.3)} ${k1(cy + r * 0.3)} ${cx} ${k1(cy + r * 0.3)}S${k1(cx + r * 0.55)} ${k1(cy + r * 0.3)} ${k1(cx + r * 0.62)} ${k1(cy + r * 0.74)}A${k1(r * 0.95)} ${k1(r * 0.95)} 0 0 1 ${k1(cx - r * 0.62)} ${k1(cy + r * 0.74)}Z"/>`;
// the one card, the leading slots (a round box, a calendar leaf, a page), a note
const KEY_CARD = '<rect class="k-edge" x="1.5" y="6.5" width="43" height="19" rx="5.5"/>';
const KEY_PAGE = 'M8 9.5h5.2l3.3 3.3v9.2a1.2 1.2 0 0 1-1.2 1.2H8a1.2 1.2 0 0 1-1.2-1.2V10.7A1.2 1.2 0 0 1 8 9.5z';
const KEY_DOC = `<path class="k-paper k-glyph" d="${KEY_PAGE}"/><path class="k-glyph" d="M13 9.7v2.4a.8.8 0 0 0 .8.8h2.5"/>`;
const KEY_MADE = `<path class="k-docfill" d="${KEY_PAGE}"/><path class="k-docline" d="M9 16.2h5.2M9 18.9h5.2M9 21.6h3.2"/>`;
// (a calendar leaf with its weekday strip, "12" under it in strokes: the key draws, it writes no words smaller than 14px)
const KEY_CAL = '<rect class="k-cal" x="5" y="8.5" width="13" height="15" rx="2.6"/><path class="k-calhead" d="M5.6 12.2h11.8"/><path class="k-num" d="M7.6 15.6l1.4-1v7M11.4 15.7a1.6 1.6 0 0 1 3.1.4c0 1.4-3.2 2.8-3.2 5.5h3.4"/>';
// the one note with its three marks: a question, advice, a reference (2026-11-26 night: the key listed 메모, 질문 and
// 참고 링크 as three kinds, the note being one form)
const KEY_NOTE = '<rect class="k-note" x="2.5" y="3.5" width="41" height="25" rx="3"/><path class="k-hatch" d="M3.5 8.5l4-4M7 8.5l4-4M10.5 8.5l4-4M14 8.5l4-4M17.5 8.5l4-4M21 8.5l4-4M24.5 8.5l4-4M28 8.5l4-4M31.5 8.5l4-4M35 8.5l4-4M38.5 8.5l4-4"/>';
const KEY_NOTE_MARKS = '<circle class="k-glyph" cx="11" cy="18.5" r="4.2"/><path class="k-glyph" d="M9.75 17.45a1.3 1.3 0 1 1 1.85 1.15c-.36.2-.6.48-.6.86v.2M11 21.1v.1"/>'
  + '<path class="k-glyph" d="M21.2 21c-.95-.67-1.55-1.73-1.55-2.9a3.1 3.1 0 0 1 6.2 0c0 1.17-.6 2.23-1.55 2.9v.85h-3.1zM21.4 23.6h2.7"/>'
  + '<path class="k-glyph" d="M32.4 19.6a1.85 1.85 0 0 0 2.6 0l1.55-1.55a1.85 1.85 0 0 0-2.6-2.6l-.68.68M34.6 17.4a1.85 1.85 0 0 0-2.6 0l-1.55 1.55a1.85 1.85 0 0 0 2.6 2.6l.68-.68"/>';
const KEY_FLAG = (x, y) => `<path class="k-glyph k-flag" d="M${x} ${y + 9}V${y - 6.5}M${x} ${y - 6}c1.3-.75 2.6-.75 3.9 0s2.6.75 3.9 0v5c-1.3.75-2.6.75-3.9 0s-2.6-.75-3.9 0z"/>`;
export const KEY_MARKS = {
  task: KEY_SVG(`${KEY_CARD}<circle class="k-glyph" cx="10.5" cy="16" r="4.2"/><path class="k-text" d="M19 16h19"/>`),
  date: KEY_SVG(`${KEY_CARD}${KEY_CAL}<path class="k-text" d="M22.5 16h16"/>`),
  page: KEY_SVG(`${KEY_CARD}${KEY_DOC}<path class="k-text" d="M20.5 16h17.5"/>`),
  made: KEY_SVG(`${KEY_CARD}${KEY_MADE}<path class="k-text" d="M20.5 16h17.5"/>`),
  goal: KEY_SVG(`<rect class="k-goal" x="1.5" y="6.5" width="43" height="19" rx="5.5"/><rect class="k-goal-rule" x="1.5" y="6.5" width="43" height="19" rx="5.5"/>${KEY_FLAG(8.5, 16)}<path class="k-text k-bold" d="M20 16h18"/>`),
  note: KEY_SVG(`${KEY_NOTE}${KEY_NOTE_MARKS}`),
  person: KEY_SVG(`<circle class="k-paper" cx="23" cy="16" r="13.5"/>${KEY_HEAD(23, 16, 13.5)}<circle class="k-ring" cx="23" cy="16" r="13.5"/>`),
  flow: KEY_SVG('<path class="k-flow" d="M2.5 16H31"/><path class="k-ink" d="M29.5 10.5 42 16l-12.5 5.5z"/>'),
  // (a small face with a long thin line: a ring and a line looked like the 할 일's round box, 2026-11-27, the judges)
  assign: KEY_SVG(`<path class="k-assign k-who" d="M15.5 16H41"/><circle class="k-who-end" cx="42" cy="16" r="2"/><circle class="k-paper" cx="8.5" cy="16" r="7"/>${KEY_HEAD(8.5, 16, 7)}<circle class="k-ring" cx="8.5" cy="16" r="7"/>`),
  // (a smaller work set in under the bigger one it is part of, on a thin tie: partTie)
  part: KEY_SVG('<rect class="k-edge" x="1.5" y="2.5" width="31" height="11" rx="4"/><rect class="k-edge" x="13.5" y="18.5" width="31" height="11" rx="4"/><path class="k-assign" d="M7.5 13.5v6.5a4 4 0 0 0 4 4h2"/>'),
  stubOut: KEY_SVG(`<path class="k-flow" d="M2.5 16H20"/><path class="k-ink" d="M18.5 11 29 16l-10.5 5z"/>${KEY_FLAG(34.5, 16)}`),
  stubIn: KEY_SVG(`${KEY_FLAG(4.5, 16)}<path class="k-flow" d="M17.5 16H34"/><path class="k-ink" d="M32.5 11 43 16l-10.5 5z"/>`),
};
// plan: the board's plan; drawn: the lines the board drew besides the items ({ flow, assign, part, stubOut, stubIn };
// part: a smaller work's tie to the bigger one). -> [{ key, label }] in the thesis's order of the kinds (table 4.1), then
// the lines. A 마감 and a 행사 share one mark (the card says which in words); a memo, a question, a board note and a
// reference are one note, listed once with its marks (2026-11-26 night). A far person's name on the work is a word on the
// card and needs no key (2026-11-27)
export function legendItems(plan, drawn = {}) {
  const nodes = plan?.nodes || [], some = f => nodes.some(f), of = k => n => cardKind(n) === k;
  const pages = nodes.filter(of('deliverable')).map(n => madeState(n, plan).made);
  const items = [
    [some(of('task')), 'task', '할 일'],
    [some(of('milestone')), 'date', '일정'],
    [pages.includes(false), 'page', '결과물(미완성)'],
    [pages.includes(true), 'made', '결과물(완성)'],
    [some(of('goal')), 'goal', '최종 목표'],
    [some(isMemo), 'note', '메모 · 질문 · 참고'],
    [some(of('person')), 'person', '인물'],
    [!!drawn.flow, 'flow', '먼저 끝나야 함'],
    // (a person's line is anyone the work involves, not only who does it: 2026-11-27 night, 교수님)
    [!!drawn.assign, 'assign', '관련된 사람'],
    [!!drawn.part, 'part', '큰 일의 일부'],
    [!!drawn.stubOut, 'stubOut', '최종 목표로 이어짐'],
    [!!drawn.stubIn, 'stubIn', '최종 목표 다음'],
  ];
  return items.filter(([on]) => on).map(([, key, label]) => ({ key, label }));
}
export const legendHtml = items => items.map(({ key, label }) => `<span class="cb-key" role="listitem" data-key="${key}">${KEY_MARKS[key]}<span>${esc(label)}</span></span>`).join('');
// the key stands this far under the lowest item, at least this wide (a narrow board's key wraps less)
const KEY_GAP = 44, KEY_MIN_W = 560;

// The first places by rules, when the layout agent has not laid the board out (mock AI, or it failed): a loose
// timeline left to right along the links, branches one under another, memos on the item they are about.
// sizes: id -> {w, h}. -> { pos: id -> {x, y} (top left), host: memo -> item, memosOf: item -> [memo] }
export function layoutCards(plan, sizes, { maxCols = Infinity } = {}) {
  const nodes = plan.nodes || [], byId = new Map(nodes.map(n => [n.id, n]));
  const links = (plan.links || []).filter(l => byId.has(l.from) && byId.has(l.to) && l.from !== l.to);
  const { host, memosOf } = memoHosts(plan);
  const flow = nodes.filter(n => !host.has(n.id));
  const flowIds = new Set(flow.map(n => n.id));
  const out = new Map(flow.map(n => [n.id, []])), inn = new Map(flow.map(n => [n.id, []]));
  for (const l of links) if (flowIds.has(l.from) && flowIds.has(l.to)) { out.get(l.from).push(l.to); inn.get(l.to).push(l.from); }
  const rank = new Map(), visiting = new Set();
  const rankOf = id => {
    if (rank.has(id)) return rank.get(id);
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const r = Math.max(-1, ...inn.get(id).map(rankOf)) + 1;
    visiting.delete(id); rank.set(id, r); return r;
  };
  const linked = flow.filter(n => out.get(n.id).length || inn.get(n.id).length);
  for (const n of linked) rankOf(n.id);
  const dated = linked.filter(n => dayOf(n) != null);
  for (const n of flow) if (!rank.has(n.id)) {
    const d = dayOf(n), before = d == null ? [] : dated.filter(m => dayOf(m) <= d);
    rank.set(n.id, before.length ? Math.max(...before.map(m => rank.get(m.id))) : 0);
  }
  const last = Math.max(0, ...[...rank.values()]);
  const goals = flow.filter(n => cardKind(n) === 'goal' && !out.get(n.id).length);
  const lastOthers = flow.some(m => !goals.includes(m) && rank.get(m.id) === last);
  for (const n of goals) rank.set(n.id, lastOthers ? last + 1 : last);
  const columns = new Map();
  for (const n of flow) { const r = rank.get(n.id); if (!columns.has(r)) columns.set(r, []); columns.get(r).push(n); }
  const memoStack = id => (memosOf.get(id) || []).reduce((s, m) => s + (sizes[m]?.h || 60) + MEMO_GAP, 0);
  const pos = {}, order = [...columns.keys()].sort((a, b) => a - b);
  const index = new Map(nodes.map((n, i) => [n.id, i]));
  for (const r of order) {
    const col = columns.get(r);
    const want = n => { const ys = inn.get(n.id).filter(p => pos[p]).map(p => pos[p].y + (sizes[p]?.h || 80) / 2); return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : null; };
    col.sort((a, b) => (want(a) ?? 1e9) - (want(b) ?? 1e9) || (dayOf(a) ?? 1e15) - (dayOf(b) ?? 1e15) || index.get(a.id) - index.get(b.id));
    let y = -Infinity;
    const items = col.map(n => { const h = sizes[n.id]?.h || 80, top = memoStack(n.id), c = want(n); return { n, h, top, wantTop: c == null ? null : c - h / 2 - top }; });
    for (const it of items) { const t = Math.max(y, it.wantTop ?? Math.max(y, -it.top)); it.y = t; y = t + it.top + it.h + GAP_Y; }
    if (items.every(it => it.wantTop == null) && order.length > 1) {
      const total = y - GAP_Y, middle = Math.max(0, ...Object.values(pos).map(p => p.y + 40)) / 2;
      const shift = Math.max(0, middle - total / 2);
      for (const it of items) it.y += shift;
    }
    for (const it of items) pos[it.n.id] = { x: r * COL + Math.max(0, (CARD_W - (sizes[it.n.id]?.w || CARD_W)) / 2), y: it.y + it.top, r };
  }
  const cols = Math.max(1, Math.min(maxCols, order.length ? order.at(-1) + 1 : 1));
  const bands = new Map();
  for (const [id, p] of Object.entries(pos)) { const b = Math.floor(p.r / cols); if (!bands.has(b)) bands.set(b, []); bands.get(b).push(id); }
  let cursor = 0;
  for (const b of [...bands.keys()].sort((a, c) => a - c)) {
    const ids = bands.get(b);
    const top = Math.min(...ids.map(id => pos[id].y - memoStack(id))), bottom = Math.max(...ids.map(id => pos[id].y + (sizes[id]?.h || 80)));
    for (const id of ids) { const p = pos[id]; p.x += ((p.r % cols) - p.r) * COL + MARGIN; p.y += cursor - top + MARGIN; delete p.r; }
    cursor += bottom - top + BAND_GAP;
  }
  return { pos, host, memosOf };
}
// a memo joined to an item sits on that item: on work, a 일정 or the goal before a person's face (2026-11-27, the user's
// defense board: "동혁형 전체 스토리라인 반영", joined to 동혁형 and to two works, sat on his face and its links to the works
// were drawn as arrows)
export function memoHosts(plan) {
  const byId = new Map((plan.nodes || []).map(n => [n.id, n])), host = new Map(), memosOf = new Map();
  for (const face of [false, true]) for (const l of plan.links || []) {
    const a = byId.get(l.from), b = byId.get(l.to); if (!a || !b) continue;
    if (isMemo(a) && !isMemo(b) && isPerson(b) === face && !host.has(a.id)) host.set(a.id, b.id);
    else if (isMemo(b) && !isMemo(a) && isPerson(a) === face && !host.has(b.id)) host.set(b.id, a.id);
  }
  // A memo joined only to another memo sticks to that memo's card (2026-11-26 night, gen5 patent: "변리사 상담" → "특허로
  // 낼 수 있을까?" → the idea memo on 제안 자료 만들기 were drawn as a tower of notes joined by arrows): it takes the host
  // of the memo it is joined to, as often as the chain is long
  for (let changed = true; changed;) {
    changed = false;
    for (const l of plan.links || []) {
      const a = byId.get(l.from), b = byId.get(l.to); if (!a || !b || !isMemo(a) || !isMemo(b)) continue;
      if (!host.has(a.id) && host.has(b.id)) { host.set(a.id, host.get(b.id)); changed = true; }
      else if (!host.has(b.id) && host.has(a.id)) { host.set(b.id, host.get(a.id)); changed = true; }
    }
  }
  for (const [m, h] of host) { if (!memosOf.has(h)) memosOf.set(h, []); memosOf.get(h).push(m); }
  return { host, memosOf };
}

// ---------- lines ----------
const f1 = v => Math.round(v * 10) / 10;
const pt = q => `${f1(q.x)},${f1(q.y)}`;
// the bottom of a shape, under the name hanging from it (a face's, a tile's)
const foot = b => b.foot ?? b.y + b.h;
const length = pts => pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0);

// Work that leads only to the goal, or that only comes after it (2026-11-26, the thesis board: arrows into the goal are
// never drawn, so 발표 자료 만들기 seemed to lead nowhere, and 디펜스 후 논문 수정 to come from nowhere): a short arrow to a
// small flag at its right, or from one at its left. The goal itself still stands apart with no line into it.
// drawn: the flow's lines drawn ({ from, to }). -> [{ id, way: 'out' | 'in', goal }]
export function goalStubs(plan, drawn) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n])), out = [], seen = new Set();
  // (never a person: a person is not a step of the work, and no arrow comes out of a person; 2026-11-26, the judges: the
  // thesis board's 심사위원 교수님들 carried the goal's flag)
  const work = n => n && !isMemo(n) && !isGoal(n) && !isPerson(n);
  for (const l of plan?.links || []) {
    const a = nodes.get(l.from), b = nodes.get(l.to); if (!a || !b || a === b) continue;
    // nothing drawn leaves it (a line to a person counts: a 일정 → person line, a hand-over)
    if (isGoal(b) && work(a) && !seen.has(`out:${a.id}`) && !drawn.some(x => x.from === a.id)) { out.push({ id: a.id, way: 'out', goal: b.id }); seen.add(`out:${a.id}`); }
    // nothing drawn comes into it but the lines of the people who do it
    if (isGoal(a) && work(b) && !isPerson(b) && !seen.has(`in:${b.id}`) && !drawn.some(x => x.to === b.id && !isPerson(nodes.get(x.from)))) { out.push({ id: b.id, way: 'in', goal: a.id }); seen.add(`in:${b.id}`); }
  }
  return out;
}
// The flag says which goal (2026-11-26, the judges of the three designs: a bare flag at the end of a short arrow did not
// read as the goal): the flag and the goal's short name (goalShort) after a short arrow out of the work's right side,
// or before a short arrow into its left side. Where the name would lie on another item it goes over the arrow, else
// under it. b: the work's shape box; textW: the name's width (px); boxes: [id, box] it keeps off.
// -> { line: [p, q], flag: { x, y } (the pole's foot of the flag mark, its middle), text: { x, y } (start, baseline),
//    box: the flag and the name }
export const STUB = 26, STUB_H = 22;
export function stubLayout(b, way, textW, boxes = []) {
  const y = b.y + b.h / 2, w = 16 + textW;
  const free = r => !boxes.some(([, o]) => r.x < o.x + o.w + 6 && o.x < r.x + r.w + 6 && r.y < o.y + o.h + 4 && o.y < r.y + r.h + 4);
  const line = way === 'out' ? [{ x: b.x + b.w, y }, { x: b.x + b.w + STUB, y }] : [{ x: b.x - STUB, y }, { x: b.x, y }];
  // beside the arrow's free end, over the arrow, under it
  const lx = way === 'out' ? b.x + b.w + STUB + 6 : b.x - STUB - 6 - w, ox = way === 'out' ? b.x + b.w + 6 : b.x - w - 6;
  const cands = [{ x: lx, y: y - STUB_H / 2 }, { x: ox, y: y - STUB_H - 9 }, { x: ox, y: y + 9 }].map(r => ({ ...r, w, h: STUB_H }));
  const r = cands.find(free) || cands[0];
  return { line, flag: { x: r.x + 2, y: r.y + STUB_H / 2 }, text: { x: r.x + 16, y: r.y + STUB_H / 2 + 5 }, box: r };
}
// The tie between a bigger work and a smaller work inside it (data.partOf; card-time.js stands the smaller one under the
// bigger one, set in): a thin line out of the bigger card's bottom near its left edge, down and round a small turn into
// the smaller card's left side, as an outline nests a subtask (2026-11-27, the judges: on the gen3 lab demo board 하드웨어
// 준비 stood alone, no line, under the seminar's date). Never an arrow: the smaller work is not a step after the bigger
// one. TIE_X from the bigger card's left edge: at 26, under its checkbox, it lay in line with the line of 한비, who stands
// over 데모 준비 left of its memo, and read as one line through the card. Moved apart by hand, a straight thin line between
// their facing sides. a, b: the two shapes' boxes -> { d: the path, box: what other lines keep clear of }
export const TIE_X = 14, TIE_R = 8;
export function partTie(a, b) {
  const x = a.x + TIE_X, y0 = a.y + a.h, cy = b.y + b.h / 2;
  if (b.y >= y0 + 8 && b.x >= x + TIE_R + 4 && b.x <= a.x + a.w) return { d: `M${f1(x)},${f1(y0)} V${f1(cy - TIE_R)} Q${f1(x)},${f1(cy)} ${f1(x + TIE_R)},${f1(cy)} H${f1(b.x)}`, box: { x: x - 2, y: y0, w: b.x - x + 2, h: cy - y0 + 2 } };
  const [sa, sb] = lineSides(a, b);
  return { d: `M${pt(sidePoint(a, sa))} L${pt(sidePoint(b, sb))}`, box: null };
}
// a person's line longer than this (two columns) gives way to their face and name on the work, when they keep a nearer
// line
const FAR_OWNER = 2 * COL;
// A line that says who takes part, not what comes first, drawn thin and without a head (docs/계획_문법.md D2): a person's
// line to their work, and a 일정's line to a person (2026-11-26, the judges: on the thesis board 원고 송부 → 심사위원
// 교수님들 was an arrow into the professors' faces). A 할 일 → person line stays an arrow: it hands the work over (계획
// 문법 §4, 할 일 → 인물 → 할 일). nodes: id -> node
export const assignLink = (l, nodes) => isPerson(nodes.get(l.from)) || (isPerson(nodes.get(l.to)) && cardKind(nodes.get(l.from)) === 'milestone');
// the radius of the dot a person's line ends in on its card's side (a 7px dot on the dashed line, as wide as an arrow;
// styles.css colours it)
export const ASSIGN_DOT = 3.5;
// The person lines that give way (2026-11-26, the thesis board: 나's line to 디펜스 후 논문 수정 ran across the whole
// board): every line of a person but their shortest, when longer than `far`. Decided when the board is drawn, so a card
// never grows or shrinks while something is dragged. lines: [{ id, person, len }] -> Set of ids
export function farLines(lines, far = FAR_OWNER) {
  const by = new Map(), out = new Set();
  for (const l of lines) { if (!by.has(l.person)) by.set(l.person, []); by.get(l.person).push(l); }
  for (const ls of by.values()) for (const l of [...ls].sort((a, b) => a.len - b.len).slice(1)) if (l.len > far) out.add(l.id);
  return out;
}

// ---------- what is stuck on an item: its notes ----------
const meets = (a, b, m = 0) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
// how far point p lies from box b (0 inside it)
const awayFrom = (p, b) => Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h));
// Where the notes on a shape may go, the best first (2026-11-26 evening: a memo, a board question and a reference are
// one note form, and several on one card stack neatly instead of a sticky, a bubble over it and a footnote under it):
// a stack over the shape's top right corner, the lowest note lying on a card for all but its last NOTE_OUT px and over
// the card's empty top margin only (NOTE_DOWN, above the words), each next note NOTE_GAP over the one under it, their
// right edges in one line; on a face over its top right. Then a little further in, then the top left corner, the left
// edges in one line. sh: the shape's box; ss: the notes' sizes, the lowest first -> [{ side, boxes: [{ x, y, w, h }] }]
export function noteSpots(sh, ss) {
  const wide = sh.w >= 200, w = Math.max(...ss.map(s => s.w));
  const tuck = wide ? Math.min(sh.w - 24, w - NOTE_OUT) : Math.round(sh.w * 0.5);
  const stack = (x, side) => {
    let y = sh.y + NOTE_DOWN;
    return { side, boxes: ss.map(s => { y -= s.h; const r = { x: side === 'right' ? x + w - s.w : x, y, w: s.w, h: s.h }; y -= NOTE_GAP; return r; }) };
  };
  const right = sh.x + sh.w - tuck;
  // (a face also takes its notes right over its middle: a person in the gutter left of the bands has no room on its
  // right, where the first band's card stands, nor on its left, the board's edge)
  return [stack(right, 'right'), ...(wide ? [stack(right - 32, 'right')] : [stack(Math.round(sh.x + sh.w / 2 - w / 2), 'right')]), stack(sh.x + tuck - w, 'left')];
}
// the room a stack of notes takes over its shape's top (headroom for the layout): the notes, the gaps between them, less
// what lies on the card's top margin
export const notesHeight = ss => (ss.length ? ss.reduce((sum, s) => sum + s.h, 0) + NOTE_GAP * (ss.length - 1) - NOTE_DOWN : 0);
// the goal's flag at the end of a short line: the cards' own flag glyph, small, its pole at x, its middle at y
const flagAt = (x, y) => `<path class="flag" d="M${f1(x)},${f1(y + 8)} V${f1(y - 8)} M${f1(x)},${f1(y - 7.3)} c1.6,-0.9 3.2,-0.9 4.8,0 s3.2,0.9 4.8,0 v6.2 c-1.6,0.9 -3.2,0.9 -4.8,0 s-3.2,-0.9 -4.8,0"/>`;
// a text's width in the board's font (the stubs' names, measured before they are drawn; the stub's name is meta type,
// 14px: nothing on the board that means something is smaller, the user said twice the text was too small)
const STUB_FONT = "600 14px 'Pretendard Variable', Pretendard, system-ui, sans-serif";
let measureCtx = null;
const textWidth = (s, font) => { try { measureCtx ||= document.createElement('canvas').getContext('2d'); measureCtx.font = font; return measureCtx.measureText(s).width; } catch { return String(s).length * 14; } };
// where a shape lies inside its item (offsets up to the item, which is the shape's offset parent)
const offsetIn = (el, root) => { let x = 0, y = 0; for (let e = el; e && e !== root; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; } return { x, y }; };

// ---------- the lines: one curve for every line ----------
// Every line of the board is one shape (2026-11-27, the user: "화살표 곡률이 다달라서 어떤 건 라운드 렉텡글 라인이고 어떤건
// 베지어 라인이라 산만하다는 지적을 받았어. 피스와이스 베지어 커브로 모두 통일하고 제어점 위치도 고정해서 ... 대신 노드를
// 가로 지를 수 있게 풀어줘"): a cubic Bezier from a side of one shape to a side of the other, leaving and arriving square
// to the sides, each control point half the way along that axis (at least BEZ_MIN). Where the two sides do not face each
// other (a way back to work on the left, a side the user fixed), two such cubics through a point between them, in the
// gap under the two shapes when they stand on one row, smooth where they meet. Lines lie under the cards and may pass
// beneath them: no line goes round anything, so the same two places always give the same curve.
export const BEZ_MIN = 40, BEZ_OUT = 64, BEZ_DIP = 44;
// every line leaves and meets its sides straight for this long, so an arrowhead (12px) lies on a straight run and the
// curve never bends under it (2026-11-27, the user: "화살표 끝 또 망가졌다": a steep curve into a card's left side turned in
// its last few px and the head stood off the line)
export const BEZ_LEAD = 14;
// where ends meet on one side: arrows into a side meet at its middle (and arrows out of a side leave from it); a person's
// line keeps PORT_STEP off them, the people's lines of one side PORT_STEP apart
export const PORT_STEP = 16;
const NORMAL = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 } };
export const sidePoint = (b, side, off = 0) => ({ left: { x: b.x, y: b.y + b.h / 2 + off }, right: { x: b.x + b.w, y: b.y + b.h / 2 + off }, top: { x: b.x + b.w / 2 + off, y: b.y }, bottom: { x: b.x + b.w / 2 + off, y: foot(b) } })[side];
// The sides a line joins: out of the right of the first into the left of the second, also back to work on the left (a
// loop); top and bottom only for two shapes one over the other in a column. -> [from side, to side]
export function lineSides(a, b) {
  if (b.x >= a.x + a.w + 16 || b.x + b.w <= a.x - 16) return ['right', 'left'];
  return b.y + b.h / 2 >= a.y + a.h / 2 ? ['bottom', 'top'] : ['top', 'bottom'];
}
const along = (p, n, d) => ({ x: p.x + n.x * d, y: p.y + n.y * d });
const unit = v => { const L = Math.hypot(v.x, v.y) || 1; return { x: v.x / L, y: v.y / L }; };
const cubicAt = ([p, c, d, q], t) => { const u = 1 - t; return { x: u * u * u * p.x + 3 * u * u * t * c.x + 3 * u * t * t * d.x + t * t * t * q.x, y: u * u * u * p.y + 3 * u * u * t * c.y + 3 * u * t * t * d.y + t * t * t * q.y }; };
// A line's curve from box a's side sa to box b's side sb (offsets along the sides: fromOff, toOff). -> { pieces: [[p,
// c1, c2, q]], pts: points along it (its length, its ends' directions), d: the path }
export function bezierRoute(a, b, sa, sb, { fromOff = 0, toOff = 0 } = {}) {
  const P0 = sidePoint(a, sa, fromOff), Q0 = sidePoint(b, sb, toOff), n = NORMAL[sa], m = NORMAL[sb];
  // (the straight runs at both ends, as cubic pieces with their control points on the run; shorter between two sides
  // close together, a stack's 24px)
  const gap = Math.min((Q0.x - P0.x) * n.x + (Q0.y - P0.y) * n.y, (P0.x - Q0.x) * m.x + (P0.y - Q0.y) * m.y);
  const L = gap > 16 ? Math.min(BEZ_LEAD, gap / 4) : BEZ_LEAD;
  const P = along(P0, n, L), Q = along(Q0, m, L);
  const run = (p, q) => [p, { x: p.x + (q.x - p.x) / 3, y: p.y + (q.y - p.y) / 3 }, { x: p.x + (2 * (q.x - p.x)) / 3, y: p.y + (2 * (q.y - p.y)) / 3 }, q];
  const ahead = (Q.x - P.x) * n.x + (Q.y - P.y) * n.y, back = (P.x - Q.x) * m.x + (P.y - Q.y) * m.y;
  let pieces;
  if (gap > 16) {
    const k = Math.max(BEZ_MIN, Math.min(ahead, back) / 2);
    pieces = [[P, along(P, n, k), along(Q, m, k), Q]];
  } else {
    const P1 = along(P, n, BEZ_OUT), Q1 = along(Q, m, BEZ_OUT), level = !n.y && !m.y;
    let M = { x: (P1.x + Q1.x) / 2, y: (P1.y + Q1.y) / 2 };
    // (two shapes on one row: the way back runs in the gap under both)
    if (level && Math.abs(P.y - Q.y) < (a.h + b.h) / 2 + BEZ_DIP) M = { x: M.x, y: Math.max(foot(a), foot(b)) + BEZ_DIP };
    const t = level ? { x: Math.sign(Q1.x - P1.x) || -1, y: 0 } : unit({ x: Q1.x - P1.x, y: Q1.y - P1.y });
    const h = Math.max(BEZ_MIN / 2, Math.hypot(Q1.x - P1.x, Q1.y - P1.y) / 4);
    pieces = [[P, P1, along(M, t, -h), M], [M, along(M, t, h), Q1, Q]];
  }
  return curveOf([run(P0, P), ...pieces, run(Q, Q0)]);
}
const curveOf = pieces => {
  const pts = [pieces[0][0]];
  for (const c of pieces) for (let i = 1; i <= 16; i++) pts.push(cubicAt(c, i / 16));
  return { pieces, pts, d: `M${pt(pieces[0][0])}${pieces.map(([, c, d, q]) => ` C${pt(c)} ${pt(d)} ${pt(q)}`).join('')}`, curve: true };
};
// the same curve drawn the other way (a line drawn from its link's start: a 일정 → person line from the tile)
export const reverseRoute = r => curveOf([...r.pieces].reverse().map(([p, c, d, q]) => [q, d, c, p]));

// Where every line of the board runs (bezierRoute), tested on real plans without a page. The goal's stubs come first
// (stubLayout: a short line to a small flag with the goal's name, placed clear of the items). Then every line gets its
// sides (lineSides, or the sides the user fixed) and its place on them: arrows into one side meet at its middle, arrows
// out of one side leave from its middle; a person's line keeps off the arrows' ends on its work's side, the people's
// lines on one side spread by where their faces stand (PORT_STEP). A two-way pair of links (A → B and B → A) is one line
// with a head at each end (2026-11-26, the judges: drawn as two lines they crossed in an X); the link back gets the same
// curve, reversed, so it can still be picked and its ends moved. A picked item's other lines (extra) come the same way,
// so a pick never moves the flow.
// plan; links: the plan's links between two items on the board; flowIds: the links drawn as the flow; host: memo ->
// the item it is stuck on; box: id -> its shape's box (foot: the bottom of the name under it); boxes: the items' boxes
// (the stubs keep clear of them); skip: flow lines left out (a person's far line, shown as a chip on the work); textW: a
// stub name's width
// -> { route: Map link id -> { pts, d, pieces, curve }, fanIds (none now), stubs: goalStubs laid out, pairOf: the drawn
//    link of a two-way pair -> the link back, twinOf: the link back -> the drawn one, boxes: boxes and the stubs }
export function placeRoutes({ plan, links, flowIds, host = new Map(), box, boxes, extra = [], skip = new Set(), textW = s => textWidth(s, STUB_FONT) }) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n])), byId = new Map(links.map(l => [l.id, l]));
  // (a memo's line to its card, or between two memos on one card)
  const memoLine = l => host.get(l.from) === l.to || host.get(l.to) === l.from || (host.has(l.from) && host.get(l.from) === host.get(l.to));
  // a line that says who takes part (a person's to their work, a 일정's to a person: assignLink); personOf / workOf: the
  // face and the item it joins
  const assign = l => assignLink(l, nodes);
  const personOf = l => (isPerson(nodes.get(l.from)) ? l.from : l.to), workOf = l => (personOf(l) === l.from ? l.to : l.from);
  const flowAll = links.filter(l => flowIds.has(l.id) && !memoLine(l));
  // two-way pairs, both drawn as the flow: pairOf the first of the two -> the link back, twinOf the other way
  const backOf = twoWay(plan), pairOf = new Map(), twinOf = new Map();
  for (const l of flowAll) {
    const b = byId.get(backOf.get(l.id));
    if (!b || !flowAll.includes(b) || assign(l) || assign(b) || twinOf.has(l.id) || pairOf.has(b.id)) continue;
    pairOf.set(l.id, b.id); twinOf.set(b.id, l.id);
  }
  const drawn = [...flowAll.filter(l => !twinOf.has(l.id) && !skip.has(l.id)), ...extra.filter(l => !twinOf.has(l.id) && !flowAll.includes(l))];
  // the goal's stubs, laid out clear of the items
  const all = [...boxes];
  const stubs = goalStubs(plan, flowAll).map(s => {
    const b = box(s.id); if (!b) return null;
    const name = goalShort(nodes.get(s.goal)?.name);
    return { ...s, name, ...stubLayout(b, s.way, textW(name), boxes.filter(([id]) => id !== s.id && id !== `${s.id}#label`)) };
  }).filter(Boolean);
  for (const s of stubs) {
    const xs = [s.line[0].x, s.line[1].x, s.box.x, s.box.x + s.box.w], ys = [s.line[0].y - 2, s.line[0].y + 2, s.box.y, s.box.y + s.box.h];
    const x0 = Math.min(...xs) + (s.way === 'out' ? 6 : 0), x1 = Math.max(...xs) - (s.way === 'in' ? 6 : 0), y0 = Math.min(...ys);
    all.push([`stub:${s.id}`, { x: x0, y: y0, w: x1 - x0, h: Math.max(...ys) - y0 }]);
  }
  // each line's two ends: [line, start id, end id, start box, end box, sides]; a person's line from the face
  const ends = [];
  for (const l of drawn) {
    const [u, v] = assign(l) ? [personOf(l), workOf(l)] : [l.from, l.to];
    const a = box(u), b = box(v); if (!a || !b) continue;
    let [sa, sb] = lineSides(a, b);
    // (a side the user fixed is kept, out of it or into it; from the link's own start)
    const fs = l.data?.fromSide, ts = l.data?.toSide, flip = u !== l.from;
    if (NORMAL[flip ? ts : fs]) sa = flip ? ts : fs;
    if (NORMAL[flip ? fs : ts]) sb = flip ? fs : ts;
    ends.push({ l, u, v, a, b, sa, sb, flip, person: assign(l) });
  }
  // the places on the sides: arrows at the middle; people's lines off it, spread by where the other end lies
  const sideKey = (id, side) => `${id}|${side}`, bySide = new Map();
  const note = (key, e, at) => { if (!bySide.has(key)) bySide.set(key, []); bySide.get(key).push({ e, at }); };
  for (const e of ends) { note(sideKey(e.u, e.sa), e, 'from'); note(sideKey(e.v, e.sb), e, 'to'); }
  const offs = new Map();
  for (const [key, list] of bySide) {
    const side = key.slice(key.lastIndexOf('|') + 1), vertical = side === 'left' || side === 'right';
    const people = list.filter(x => x.e.person && x.at === 'to'), arrows = list.some(x => !x.e.person);
    if (!people.length) continue;
    const other = x => { const o = x.at === 'to' ? x.e.a : x.e.b; return vertical ? o.y + o.h / 2 : o.x + o.w / 2; };
    people.sort((p, q) => other(p) - other(q));
    const b = people[0].e.b, half = (vertical ? b.h : b.w) / 2 - 10, mid = vertical ? b.y + b.h / 2 : b.x + b.w / 2;
    const clamp = v => Math.max(-half, Math.min(half, v));
    if (!arrows) people.forEach((x, i) => offs.set(`${x.e.l.id}|to`, clamp((i - (people.length - 1) / 2) * PORT_STEP)));
    else {
      const up = people.filter(x => other(x) < mid), down = people.filter(x => other(x) >= mid);
      up.forEach((x, i) => offs.set(`${x.e.l.id}|to`, clamp(-(up.length - i) * PORT_STEP)));
      down.forEach((x, i) => offs.set(`${x.e.l.id}|to`, clamp((i + 1) * PORT_STEP)));
    }
  }
  // A person's line that would run under another card on its way into its work's side comes in from the work's top or
  // bottom instead, where that runs clear (2026-11-27: 동혁형's line ran under 추가 실험 결과 정리, the card before 심사용
  // 원고 마무리 on its row, and seemed to join it). The same curve, square to the side it meets.
  const under = (r, e) => r.pts.some(p => all.some(([id, b]) => id !== e.u && id !== e.v && id !== `${e.u}#label` && id !== `${e.v}#label` && !id.startsWith('stub:') && p.x > b.x + 2 && p.x < b.x + b.w - 2 && p.y > b.y + 2 && p.y < b.y + b.h - 2));
  const route = new Map();
  for (const e of ends) {
    let r = bezierRoute(e.a, e.b, e.sa, e.sb, { toOff: offs.get(`${e.l.id}|to`) || 0 });
    if (e.person && !e.l.data?.fromSide && !e.l.data?.toSide && under(r, e)) {
      const above = e.a.y + e.a.h / 2 <= e.b.y + e.b.h / 2;
      const alt = (above ? ['top', 'bottom'] : ['bottom', 'top']).map(side => bezierRoute(e.a, e.b, e.sa, side)).find(x => !under(x, e));
      if (alt) r = alt;
    }
    route.set(e.l.id, e.flip ? reverseRoute(r) : r);
  }
  for (const [lead, twin] of pairOf) if (route.has(lead)) route.set(twin, reverseRoute(route.get(lead)));
  return { route, fanIds: new Set(), stubs, pairOf, twinOf, boxes: all };
}

// stage: the element the board's pan and zoom move. scale(): the board's zoom (to turn pointer moves into board units).
export function createCardBoard(stage, { scale = () => 1, onMove, onPick, onTick, onConfirm, onRelink, onPickLink, onPortrait, onConnect, onRename, onDate, onMarquee, onAsk } = {}) {
  stage.classList.add('cb-stage');
  // arrowheads in the line's own colour token (the ink, or the pick's blue), so the paper figure keeps them crisp
  // (cb-arrow-ink: the paper figure's head, a step bigger for its heavier flow lines; styles.css puts it on the flow)
  const marker = (id, color, size = 12) => `<marker id="${id}" viewBox="0 0 10 10" refX="8.6" refY="5" markerUnits="userSpaceOnUse" markerWidth="${size}" markerHeight="${size}" orient="auto-start-reverse"><path d="M0.6,1 L9.6,5 L0.6,9 z" style="fill:${color};stroke:none"/></marker>`;
  // (the group bands lie under everything, the lines included; a group's name over the lines, under the items)
  stage.innerHTML = `<div class="cb-bands"></div><svg class="cb-links" aria-hidden="true"><defs>${marker('cb-arrow', 'var(--cb-line, #2A2F3A)')}${marker('cb-arrow-down', 'var(--cb-blue, #2F5FD6)')}${marker('cb-arrow-up', 'var(--cb-ink-3, #666C78)')}${marker('cb-arrow-ink', 'var(--cb-line, #000)', 14)}</defs><g class="flow"></g><g class="stubs"></g><g class="impact"></g></svg><svg class="cb-hitlayer" aria-hidden="true"><g class="hits"></g></svg><div class="cb-groups"></div><div class="cb-cards"></div><svg class="cb-over"><path class="cb-drag" d=""/><g class="snap"></g><g class="knobs"></g></svg><div class="cb-caption" hidden></div><div class="cb-legend" role="list" aria-label="범례"></div>`;
  const flowG = stage.querySelector('.cb-links .flow'), impactG = stage.querySelector('.cb-links .impact'), stubsG = stage.querySelector('.cb-links .stubs');
  // the paper figure's key under the board (legendItems), and what the board last drew besides its items (the goal's
  // stubs' boxes too: a flag's name may reach past the last item, and the board's bounds take it in)
  const legendEl = stage.querySelector('.cb-legend');
  let drawnKinds = {}, stubBoxes = [];
  // (the lines' hit areas lie under the cards, so a card and its blue handles always take a press first, and a line is
  // picked wherever it shows; 2026-11-27 night: over the cards they took presses meant for a card or a handle)
  const hitLayer = stage.querySelector('.cb-hitlayer'), over = stage.querySelector('.cb-over'), hitsG = hitLayer.querySelector('.hits'), knobsG = over.querySelector('.knobs'), dragPath = over.querySelector('.cb-drag'), snapG = over.querySelector('.snap');
  const layer = stage.querySelector('.cb-cards'), caption = stage.querySelector('.cb-caption'), groupsEl = stage.querySelector('.cb-groups'), bandsEl = stage.querySelector('.cb-bands');
  const els = new Map();
  // links: the plan's links between two items on the board; view: the same as drawn, work handed through a person
  // (handovers) drawn from the work before to the work the person does, the link keeping its id (handTo: the person)
  let shown = new Map(), plan = null, links = [], view = [], flowIds = new Set(), host = new Map(), memosOf = new Map(), pinned = {}, anim = null, bounds = { w: 0, h: 0 };
  let agentAt = new Map(), picked = new Set(), pickedLinks = new Set(), impact = null, nodesById = new Map(), settleAt = 0;
  // far: the person lines left out for the person's name chip on the work (farLines), decided when the board is drawn
  let hover = null, relink = null, locked = false, editing = null, zoomFrame = 0, far = new Set(), boardToday = null;
  // the stacks of parallel work the time pass made (card-time.js arrangeTime): their arrows come in on one stem; the
  // smaller work it stood under the bigger work it is part of (ties: partTie); the people joined only to the goal
  // (goalPeople); the links a lens shows besides the flow (lensLines: a lit 일정's inputs from other 일정)
  let stacks = [], ties = [], goalPpl = new Map(), lensIds = [];
  // the motion of a change: cards still to pop in (their lines wait), when each card came in (its lines fade in), the
  // marks of the last change (a card newly changed pulses once)
  const entering = new Set(), appearAt = new Map();
  let lastChange = new Map(), motionTimers = [];
  // Held places (card-time.js, 2026-11-27, the user: "체크하면 전체 다이어그램이 막 꿀렁거리고, 화살표 하나 새로 그리니깐 막
  // 전체 다이어그램이 다 움직여"): the places last settled on screen and the sizes they were settled for, kept while the
  // board's structure stays, and in this browser (aiplan.places.<board>) so a reload shows the same board; the lines the
  // user just drew come in with a fade (lineAt); relayout: 자동 배치 lays the board out anew at the next drawing
  let held = null, relayout = false;
  const lineAt = new Map();
  const placesKey = id => `aiplan.places.${id}`;
  const loadHeld = id => {
    try {
      const j = JSON.parse(localStorage.getItem(placesKey(id)) || 'null'); if (!j?.key || !j.pos) return null;
      return { id, key: j.key, links: new Set(j.links || []), pos: new Map(Object.entries(j.pos).map(([k, [x, y]]) => [k, { x, y }])), size: new Map(Object.entries(j.size || {}).map(([k, [w, h]]) => [k, { w, h }])), stacks: j.stacks || [], ties: j.ties || [] };
    } catch { return null; }
  };
  const saveHeld = h => {
    try { localStorage.setItem(placesKey(h.id), JSON.stringify({ key: h.key, links: [...h.links], pos: Object.fromEntries([...h.pos].map(([k, p]) => [k, [Math.round(p.x), Math.round(p.y)]])), size: Object.fromEntries([...h.size].map(([k, s]) => [k, [s.w, s.h]])), stacks: h.stacks, ties: h.ties })); } catch { /* private window, storage full: the board still works */ }
  };
  // (자동 배치, the app's button: what the user asked for is a new layout, gaps closed)
  globalThis.document?.addEventListener('click', e => { if (e.target?.closest?.('#reset-layout')) relayout = true; }, true);
  // a line's hit area and its end knobs keep their size on screen at any zoom
  const hitWidth = () => f1(Math.max(16, 16 / (scale() || 1)));
  const knobR = () => Math.max(7, 8 / (scale() || 1));

  // Lines meet the visible shape, not the box round a shape and its name (2026-11-26): a card is its own shape; a
  // 일정's tile, a 결과물's page, a person's face and the goal's banner are marked .cb-shape. shapes / labels: id -> the
  // shape's (the name's) place inside its item, measured when the items are drawn
  const shapes = new Map(), labels = new Map();
  const box = id => {
    const el = els.get(id), p = shown.get(id); if (!el || !p) return null;
    const s = shapes.get(id), l = labels.get(id);
    const b = s ? { x: p.x + s.x, y: p.y + s.y, w: s.w, h: s.h } : { x: p.x, y: p.y, w: el.offsetWidth, h: el.offsetHeight };
    // (met from below under its name)
    if (l) b.foot = p.y + l.y + l.h;
    return b;
  };
  // the name under a shape (a 일정's, a 결과물's, a person's): lines go round it like round any item
  const labelBox = id => { const s = labels.get(id), p = shown.get(id); return s && p ? { x: p.x + s.x, y: p.y + s.y, w: s.w, h: s.h } : null; };
  // the whole item: shape, name and all
  const fullBox = id => { const el = els.get(id), p = shown.get(id); return el && p ? { x: p.x, y: p.y, w: el.offsetWidth, h: el.offsetHeight } : null; };
  // what the goal's stubs keep clear of (stubLayout): every shape and every name, and the ties of smaller work
  const obstacles = () => [...[...shown.keys()].flatMap(id => {
    const b = box(id), l = labelBox(id);
    return [...(b ? [[id, b]] : []), ...(l ? [[`${id}#label`, l]] : [])];
  }), ...tieShapes().filter(t => t.box).map(t => [`tie:${t.child}`, t.box])];
  // the ties of smaller work to the bigger work, where both stand (partTie)
  const tieShapes = () => ties.map(t => { const a = box(t.parent), b = box(t.child); return a && b ? { ...t, ...partTie(a, b) } : null; }).filter(Boolean);
  // a link as drawn (view): a handed-over line ends at the work, not on the face
  const linkById = id => view.find(l => l.id === id);
  // decide: only work out which person lines give way to name chips (farLines) at the places now shown, and draw nothing
  function drawLinks({ decide = false } = {}) {
    // (a memo's line to its card, or between two memos on one card)
    // A memo is a post-it beside its card, not an item of the flow: no line of its own at all, never an arrow, not even
    // a dotted line when the user moves it away (2026-11-27, the user: "메모에서 일정으로 화살표가 들어가면 안될 것 같아. 메모는
    // 말그대로 그냥 붙여서 정보를 보는 포스트잇이야", then: "메모에서는 점선도 안나간다고 그냥 옆에 붙어있는 말그대로 메모야.
    // 이제 노드 아니야 메모는"). memoLine: a line not drawn because it touches a memo.
    const noteOf = l => (isMemo(nodesById.get(l.from)) ? l.from : isMemo(nodesById.get(l.to)) ? l.to : null);
    const memoLine = l => !!noteOf(l);
    const noteLine = memoLine;
    const drawn = [];
    // where every line runs (placeRoutes); a picked card's other lines come after the whole flow, and the lines a lens
    // shows besides the flow (lensLines)
    const picks = (impact?.lines || []).filter(x => x.way !== 'memo').map(x => linkById(x.id)).filter(l => l && !flowIds.has(l.id) && !memoLine(l));
    const lensOnly = lensIds.map(linkById).filter(l => l && !flowIds.has(l.id) && !memoLine(l) && !picks.includes(l));
    const extra = [...picks, ...lensOnly];
    // (a person's far line is left out, its person's name chip on the work, unless it is picked; deciding, every line; and
    // a handed-over line where an arrow of its own already joins the same two)
    // (and a person's line drawn to where their flow starts, where they have a line there already)
    const own = x => !x.handTo && !x.startOf && !x.viaNote, drawnTo = new Set();
    const twice = view.filter(l => (l.handTo || l.startOf || l.viaNote) && view.some(x => own(x) && x.from === l.from && x.to === l.to && flowIds.has(x.id))).map(l => l.id);
    for (const l of view) if ((l.startOf || l.viaNote) && flowIds.has(l.id) && !twice.includes(l.id)) { const k = `${l.from}>${l.to}`; if (drawnTo.has(k)) twice.push(l.id); else drawnTo.add(k); }
    const skip = new Set([...(decide ? [] : [...far].filter(id => !pickedLinks.has(id))), ...twice]);
    const { route, stubs, pairOf, twinOf } = placeRoutes({ plan, links: view.filter(l => !memoLine(l)), flowIds, box, boxes: obstacles(), extra, skip });
    // (a two-way pair is drawn once, by the first of its two links; the link back has a hidden copy, pairOf; picked lines
    // last, so a bundle's shared stem shows them)
    const flow = view.filter(l => flowIds.has(l.id) && !memoLine(l) && !twinOf.has(l.id)).sort((x, y) => pickedLinks.has(x.id) - pickedLinks.has(y.id));
    // a line that says who takes part (assignLink): thin, without a head
    const assign = l => assignLink(l, nodesById);
    // A person's line to work far from them is left out while they keep a nearer one; the work wears their face and name
    // in its tail instead (2026-11-26, the thesis board: 나's line to 디펜스 후 논문 수정 ran across the whole board). It is
    // decided when the board is drawn and then kept (far), so a card never changes size while things move; a picked
    // line still shows, and a picked person still lights all their work (personWork).
    // (a line to where a flow starts, an item no arrow comes into, never gives way: the plan starts from the person's lines,
    // to each of the flows they begin, 2026-11-27)
    const flowHead = id => !view.some(x => x.to === id && flowIds.has(x.id) && !assign(x) && !memoLine(x) && !isMemo(nodesById.get(x.from)));
    if (decide) return farLines(flow.filter(l => assign(l) && route.has(l.id) && !isPerson(nodesById.get(l.to))).map(l => ({ id: l.id, person: l.from, len: flowHead(l.to) ? 0 : length(route.get(l.id).pts) })));
    // every line one curve (bezierRoute): no stems, no shared runs, no turns to match
    const pathOf = id => route.get(id)?.d || null;
    // a line of a card still to pop in waits for it; a card that just came in brings its lines in with a fade
    const now = performance.now();
    const motionOf = l => {
      if (entering.has(l.from) || entering.has(l.to)) return { cls: 'fresh', style: '' };
      const at = Math.max(appearAt.get(l.from) || 0, appearAt.get(l.to) || 0, lineAt.get(l.id) || 0), age = now - at;
      return at && age < 420 ? { cls: 'appear', style: ` style="animation-delay:-${Math.round(age)}ms"` } : { cls: '', style: '' };
    };
    const inImpact = id => !!impact?.lines.some(x => x.id === id);
    // a person's line ends in a small filled dot just outside its card's side (the lines lie under the cards), so it
    // reads as joined to the card, not as an arrow that lost its head (2026-11-27, the user: "사람한테 나가는 선이 너무
    // 얇아"; the design audit D2: 나's line into 발표 자료 만들기's left side read as an order)
    const assignEnd = (l, cls, style) => {
      const pts = route.get(l.id)?.pts || [], atEnd = isPerson(nodesById.get(l.from)), q = atEnd ? pts.at(-1) : pts[0];
      let k = atEnd ? pts.length - 2 : 1;
      while (q && pts[k] && Math.hypot(pts[k].x - q.x, pts[k].y - q.y) < 0.5) k += atEnd ? -1 : 1;
      if (!q || !pts[k]) return '';
      const c = along(q, unit({ x: pts[k].x - q.x, y: pts[k].y - q.y }), ASSIGN_DOT);
      return `<circle class="cb-assign-end ${cls}" data-link="${esc(l.id)}" cx="${f1(c.x)}" cy="${f1(c.y)}" r="${ASSIGN_DOT}"${style}/>`;
    };
    flowG.innerHTML = flow.map(l => {
      const d = pathOf(l.id); if (!d) return '';
      const twin = pairOf.get(l.id);
      // (a two-way line's hit area is split: the half by its start picks it, the half by its other end the link back; an
      // implied arrow to the goal has none)
      if (!l.implied) drawn.push([l.id, d, !!twin]);
      const mo = motionOf(l);
      // a picked person keeps only the lines between them and their work clear
      const own = impact?.mine && ((impact.sel.has(l.from) && impact.mine.has(l.to)) || (impact.sel.has(l.to) && impact.mine.has(l.from)));
      // a person's line says who does the work, not what comes first: thin, no arrowhead (docs/계획_문법.md D2)
      const thin = assign(l);
      const cls = [noteLine(l) && 'memo', thin && 'assign', twin && 'both', (pickedLinks.has(l.id) || pickedLinks.has(twin)) && 'selected', impact && !own && !inImpact(l.id) && !inImpact(twin) && 'dim', mo.cls].filter(Boolean).join(' ');
      const marks = noteLine(l) || thin ? '' : ` marker-end="url(#cb-arrow)"${twin ? ' marker-start="url(#cb-arrow)"' : ''}`;
      const back = twin && pathOf(twin);
      if (back) drawn.push([twin, back, true]);
      return `<path d="${d}" class="${cls}" data-link="${esc(l.id)}"${mo.style}${marks}/>${back ? `<path d="${back}" class="twin" data-link="${esc(twin)}"/>` : ''}${thin ? assignEnd(l, cls, mo.style) : ''}`;
    }).join('') + tieShapes().map(t => {
      // (a smaller work's tie: thin, no head, no link of its own to pick; it steps back with the rest when a pick does not
      // reach either end)
      const dim = impact && ![t.parent, t.child].some(id => impact.sel.has(id) || impact.down.has(id) || impact.up.has(id) || impact.mine?.has(id)) ? ' dim' : '';
      return `<path d="${t.d}" class="tie${dim}" data-tie="${esc(t.child)}"/>`;
    }).join('');
    // what a picked card touches, along every link of the plan (also the ones not drawn as the flow); a person's line
    // there still has no head (no arrow comes out of a person)
    impactG.innerHTML = (impact?.lines || []).map(x => {
      const l = linkById(x.id); if (!l || x.way === 'memo' || memoLine(l)) return '';
      const d = pathOf(l.id); if (!d) return '';
      if (!flowIds.has(l.id) && !twinOf.has(l.id) && !pairOf.has(l.id)) drawn.push([l.id, d, false]);
      const thin = assign(l);
      return `<path d="${d}" class="impact ${x.way}${thin ? ' assign' : ''}" data-link="${esc(l.id)}"${thin ? '' : ` marker-end="url(#cb-arrow-${x.way === 'down' ? 'down' : 'up'})"`}/>`;
    }).join('') + lensOnly.map(l => {
      // (a lit 일정's input from another 일정, a link never drawn on the resting board: what it waits on, while the lens
      // lasts; 2026-11-27, the judges: the thesis defense's reason named 12/8 and no line showed it)
      const d = pathOf(l.id); if (!d) return '';
      drawn.push([l.id, d, false]);
      return `<path d="${d}" class="impact up lens-in" data-link="${esc(l.id)}" marker-end="url(#cb-arrow-up)"/>`;
    }).join('');
    stubsG.innerHTML = stubs.map(s => {
      const goal = nodesById.get(s.goal)?.name || '', [p, q] = s.line;
      const dim = impact && !(impact.sel.has(s.id) || impact.down.has(s.id) || impact.up.has(s.id) || impact.mine?.has(s.id)) ? ' dim' : '';
      return `<g class="cb-stub${dim}" data-stub="${esc(s.id)}"><title>최종 목표 '${esc(goal)}'${s.way === 'out' ? '(으)로 이어짐' : ' 다음'}</title><path d="M${pt(p)} H${f1(q.x)}" marker-end="url(#cb-arrow)"/>${flagAt(s.flag.x, s.flag.y)}<text x="${f1(s.text.x)}" y="${f1(s.text.y)}">${esc(s.name)}</text></g>`;
    }).join('');
    // the lines the paper figure's key lists (legendItems): the flow's arrows and the people's lines as drawn, the ties of
    // smaller work, the goal's stubs (what a pick lights besides is passing, never in the key)
    drawnKinds = { flow: flow.some(l => route.has(l.id) && !assign(l)), assign: flow.some(l => route.has(l.id) && assign(l)), part: tieShapes().length > 0, stubOut: stubs.some(s => s.way === 'out'), stubIn: stubs.some(s => s.way === 'in') };
    stubBoxes = stubs.map(s => s.box);
    // (no hit areas while a card is dragged: nothing can be pressed then, and measuring them on every move made the card
    // lag behind the pointer on a board of many lines; they come back when it is let go)
    if (drag?.moved) { hitsG.innerHTML = ''; return; }
    hitsG.innerHTML = drawn.map(([id, d, half]) => `<path d="${d}" class="cb-hit" data-link="${esc(id)}"${half ? ' data-half="1"' : ''} style="stroke-width:${hitWidth()}"/>`).join('');
    trimHits();
    if (!relink) { if (pickedLinks.size) showPickedKnobs(); else if (hover) showKnobs(hover); else if (hoverCard) showCardKnobs(hoverCard); }
  }
  // (since the hit areas lie under the cards, 2026-11-27 night, a line keeps its whole length to be picked by, a short
  // one between two stacked cards too; only a two-way line's two links each take the half by their own start)
  function trimHits() {
    for (const h of hitsG.querySelectorAll('.cb-hit[data-half]')) {
      const L = h.getTotalLength(), n = Math.max(2, Math.ceil(L / 12)), pts = [];
      for (let i = 0; i <= n; i++) pts.push(h.getPointAtLength((L / 2) * (i / n)));
      h.setAttribute('d', `M${pts.map(pt).join(' L')}`);
    }
  }
  // a drawn line by its link (the flow, else the picked card's impact lines)
  const linePath = id => stage.querySelector(`.cb-links [data-link="${CSS.escape(id)}"]`);
  function place() {
    for (const [id, p] of shown) { const el = els.get(id); if (el) el.style.transform = `translate(${p.x}px,${p.y}px) rotate(var(--tilt, 0deg))`; }
    placeGroups(); drawLinks(); placeCaption();
  }
  // No group bands since 2026-11-27 (the user: "그룹 기능도 없애줘"): data.group on old boards draws nothing
  function placeGroups() { bandsEl.innerHTML = ''; groupsEl.innerHTML = ''; }
  function measureBounds() {
    let w = 0, h = 0, x0 = Infinity;
    for (const [id, p] of shown) { const el = els.get(id); if (el) { w = Math.max(w, p.x + el.offsetWidth); h = Math.max(h, p.y + el.offsetHeight); x0 = Math.min(x0, p.x); } }
    for (const b of stubBoxes) { w = Math.max(w, b.x + b.w); h = Math.max(h, b.y + b.h); x0 = Math.min(x0, b.x); }
    // the paper figure's key (legendItems), under everything and from the drawing's left edge; only in the paper figure
    const keys = document.documentElement.dataset.boardMode === 'print' && shown.size ? legendItems(plan, drawnKinds) : [];
    legendEl.innerHTML = legendHtml(keys);
    if (keys.length) {
      // (one row in its own widths when it fits; else a table, its columns as wide as its widest entry, so a key that
      // wraps does not leave one entry alone under the others)
      const widths = [...legendEl.children].map(k => k.offsetWidth), width = Math.round(Math.max(KEY_MIN_W, w - x0)), gap = parseFloat(getComputedStyle(legendEl).columnGap) || 0;
      legendEl.style.width = `${width}px`;
      legendEl.style.setProperty('--key-col', `${Math.ceil(Math.max(...widths))}px`);
      legendEl.classList.toggle('rows', widths.reduce((s, x) => s + x, 0) + gap * (widths.length - 1) > width);
      legendEl.style.transform = `translate(${Math.round(x0)}px,${Math.round(h + KEY_GAP)}px)`;
      w = Math.max(w, x0 + legendEl.offsetWidth); h += KEY_GAP + legendEl.offsetHeight;
    }
    bounds = { w: w + MARGIN, h: h + MARGIN };
    stage.style.width = `${bounds.w}px`; stage.style.height = `${bounds.h}px`;
  }

  // Where each card goes: the user's own place, else the layout agent's, else (a card the agent has not placed) beside
  // a card it is linked to; with no agent layout at all, the rules. Cards the user did not place never overlap.
  function targets(sizes, layout) {
    const nodes = plan?.nodes || [], target = new Map();
    agentAt = new Map();
    const agent = layout?.nodes && Object.keys(layout.nodes).length ? layout : null;
    const rule = agent ? null : layoutCards(plan || { nodes: [] }, sizes);
    for (const n of nodes) {
      const s = sizes[n.id];
      if (agent?.nodes[n.id]) { const c = toPx(agent.nodes[n.id]); const p = { x: Math.round(c.x - (s.cx ?? s.w / 2)), y: Math.round(c.y - (s.cy ?? s.h / 2)) }; agentAt.set(n.id, { ...p }); target.set(n.id, p); }
      else if (rule?.pos[n.id]) target.set(n.id, { x: rule.pos[n.id].x, y: rule.pos[n.id].y });
    }
    // The board's layout (card-time.js, 2026-11-26 evening, the user: "너무 좌우로 길게 늘어지면 사람들이 한눈에 보지 못하는
    // 문제도 있어. 적당하게 y축도 잘 이용해야 해"): time left to right, parallel work stacked before what it leads into,
    // every person in the first column (no group bands since 2026-11-27), the goal at the top right. On the layout's
    // places, before the user's are put over them, so moving a card by hand never moves the others. (headroom: how far over an item its notes reach, a stack on its corner; the lanes and a stack of
    // parallel work leave that room)
    const noteRank = m => (nodesById.get(m)?.data?.asked ? 2 : refLinks(nodesById.get(m)).length ? 1 : 0);
    const byNote = (a, b) => noteRank(a) - noteRank(b);
    const headroom = id => notesHeight((memosOf.get(id) || []).filter(m => sizes[m] && !pinned[m]).map(m => sizes[m]));
    const time = arrangeTime(plan || { nodes: [], links: [] }, target, sizes, { headroom });
    for (const [id, p] of time.pos) target.set(id, p);
    stacks = time.stacks; ties = time.ties || [];
    // A person the agent put a little off the lane (or the column) of a card it is joined to stands on it, so the line
    // between them is straight: the agent's places are in tenths of a lane, and a tenth (16px) bent the line (2026-11-25)
    if (agent) for (const n of nodes) {
      if (!isPerson(n) || pinned[n.id] || !agentAt.has(n.id)) continue;
      const me = target.get(n.id), s = sizes[n.id], fc = { x: me.x + s.cx, y: me.y + s.cy };
      let best = null;
      for (const l of links) {
        if (!flowIds.has(l.id) || (l.from !== n.id && l.to !== n.id)) continue;
        const o = l.from === n.id ? l.to : l.from, op = target.get(o), os = sizes[o];
        if (!op || !os || pinned[o] || isPerson(nodesById.get(o))) continue;
        const oc = { x: op.x + os.w / 2, y: op.y + os.h / 2 }, beside = fc.x < op.x || fc.x > op.x + os.w;
        const d = beside ? oc.y - fc.y : oc.x - fc.x;
        if (Math.abs(d) <= 24 && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, beside };
      }
      if (best) { const p = best.beside ? { x: me.x, y: me.y + best.d } : { x: me.x + best.d, y: me.y }; target.set(n.id, p); }
    }
    for (const [id, p] of Object.entries(pinned)) if (sizes[id]) target.set(id, { ...p });
    // the rest beside a placed card they are linked to (right of what leads into them, else left of what follows)
    const all = plan?.links || [];
    for (const n of nodes) {
      if (target.has(n.id)) continue;
      const before = all.find(l => l.to === n.id && target.has(l.from)), after = all.find(l => l.from === n.id && target.has(l.to));
      const ref = before ? target.get(before.from) : after ? target.get(after.to) : null;
      const right = Math.max(MARGIN, ...[...target.values()].map(p => p.x + COL));
      target.set(n.id, ref ? { x: Math.max(MARGIN, ref.x + (before ? COL : -COL)), y: ref.y } : { x: right, y: MARGIN });
    }
    // the goal stands at the board's top right, apart from the rest: it is what the whole plan is for (2026-11-25, the
    // user). The layout put it there (right of the rest, or over it, whichever keeps the board's shape); a goal it could
    // not place goes right of every other card; a goal moved by hand stays where it was put
    if (!time.goal) {
      const goals = nodes.filter(n => isGoal(n) && !pinned[n.id]), others = nodes.filter(n => !isGoal(n) && !host.has(n.id) && target.has(n.id));
      if (goals.length && others.length) {
        const right = Math.max(...others.map(n => target.get(n.id).x + sizes[n.id].w));
        let y = Math.max(MARGIN + headroom(goals[0].id), Math.min(...others.map(n => target.get(n.id).y)));
        for (const g of goals) { target.set(g.id, { x: right + 64, y }); y += sizes[g.id].h + GAP_Y; }
      }
    }
    // The notes on an item (2026-11-26 evening, one note form for memos, board questions and references): a stack of sand
    // notes on its shape's top right corner, the memos lowest, then the references, the board questions on top; never on
    // another item nor on another item's notes, never nearer another item than its own; nothing the user moved is moved.
    const stuck = id => host.has(id) && !pinned[id] && target.has(host.get(id));
    const shapeOf = id => { const p = target.get(id), b = sizes[id].shape; return { x: p.x + b.x, y: p.y + b.y, w: b.w, h: b.h }; };
    const itemOf = id => { const p = target.get(id), s = sizes[id]; return { x: p.x, y: p.y, w: s.w, h: s.h }; };
    // an item's visible parts where it stands now, its shape and a person's name (finer than its box: a face's box is as
    // wide as the longest name it could have)
    const partsOf = id => { const p = target.get(id), s = sizes[id], lb = labels.get(id); return [{ x: p.x + s.shape.x, y: p.y + s.shape.y, w: s.shape.w, h: s.shape.h }, ...(lb ? [{ x: p.x + lb.x, y: p.y + lb.y, w: lb.w, h: lb.h }] : [])]; };
    // (the items that stand on their own, not stuck on another)
    const standing = [...target.keys()].filter(id => sizes[id] && !stuck(id));
    // overlaps: an item the user did not place moves down below the item it overlaps (the layout leaves none; an item
    // pinned by hand can). A stack of parallel work keeps its column (arrangeTime): placed right after the user's
    // places, what overlaps it moves
    const inStack = new Set(stacks.filter(s => s.tight).flatMap(s => s.from).filter(id => !pinned[id]));
    const order = standing.slice().sort((a, b) => (pinned[b] ? 1 : 0) - (pinned[a] ? 1 : 0) || (inStack.has(b) ? 1 : 0) - (inStack.has(a) ? 1 : 0) || target.get(a).y - target.get(b).y || target.get(a).x - target.get(b).x);
    const placed = [];
    for (const id of order) {
      const p = target.get(id), s = sizes[id];
      if (!pinned[id]) {
        for (let guard = 0; guard < 60; guard++) {
          const o = placed.find(q => p.x < q.x + q.w + 16 && q.x < p.x + s.w + 16 && p.y < q.y + q.h + 16 && q.y < p.y + s.h + 16);
          if (!o) break;
          p.y = o.y + o.h + 20;
        }
      }
      placed.push({ x: p.x, y: p.y, w: s.w, h: s.h });
    }
    // what notes keep clear of: the shapes and names of the items, and the notes placed before them
    const fixed = standing.flatMap(id => partsOf(id).map(r => ({ id, ...r })));
    const taken = [];
    const clear = (r, h) => !fixed.some(b => b.id !== h && meets(r, b, 8)) && !taken.some(b => b.id !== r.id && meets(r, b, 6));
    const put = (m, h, r) => { const t = { id: m, host: h, x: Math.round(r.x), y: Math.round(r.y), w: r.w, h: r.h }; target.set(m, { x: t.x, y: t.y }); taken.push(t); };
    for (const [h, ms] of memosOf) {
      const notes = ms.filter(stuck).sort(byNote); if (!notes.length || !sizes[h]) continue;
      const sh = shapeOf(h), mine = itemOf(h);
      const nearer = r => { const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 }, own = awayFrom(c, mine); return fixed.some(b => b.id !== h && awayFrom(c, b) < own); };
      const spots = noteSpots(sh, notes.map(m => sizes[m]));
      // (never past the board's left or top edge: on the gen2 LoP board a memo on 나, standing in the gutter, went out
      // past the left edge, 2026-11-26 night)
      const onBoard = sp => sp.boxes.every(r => r.x >= 4 && r.y >= 4);
      const ok = sp => onBoard(sp) && sp.boxes.every((r, i) => clear({ ...r, id: notes[i] }, h));
      const c = spots.find(sp => ok(sp) && !nearer(sp.boxes[0])) || spots.find(ok) || spots.find(onBoard) || spots[0];
      c.boxes.forEach((r, i) => put(notes[i], h, r));
      // (a card wearing notes on its top right wears its NEW pill on the left)
      const el = els.get(h); el?.classList.toggle('note-right', c.side === 'right'); el?.classList.toggle('note-left', c.side === 'left');
    }
    return target;
  }

  function render(next, { positions = {}, layout = null, avatars = {}, changes = new Map(), tickable = true, gaps = new Map(), animate = true, today = null, icons = false, id = null } = {}) {
    // The board's questions (2026-11-25, 동혁: questions on the board without asking in the chat) are chosen by the plan
    // agent for where the conversation is (data.ask on a question memo; 2026-11-26, the user: rule-made questions about
    // details missed the context); shown as small tags, pressed they go to the chat
    plan = next?.nodes?.some(n => n.data?.ask) ? { ...next, nodes: next.nodes.map(n => (n.data?.ask && isMemo(n) ? { ...n, data: { ...n.data, asked: 'ask' } } : n)) } : next; pinned = { ...positions };
    boardToday = today || boardToday;
    stage.style.setProperty('--inv', String(Math.max(1, 1 / (scale() || 1))));
    const nodes = plan?.nodes || [];
    nodesById = new Map(nodes.map(n => [n.id, n]));
    const ids = new Set(nodes.map(n => n.id));
    const faces = assignPortraits(plan, avatars);
    let gone = 0;
    for (const [id, el] of els) if (!ids.has(id)) { gone++; el.classList.add('leaving'); setTimeout(() => el.remove(), 320); els.delete(id); shown.delete(id); entering.delete(id); }
    const fresh = new Set();
    ({ host, memosOf } = memoHosts(plan || { nodes: [] }));
    links = (plan?.links || []).filter(l => ids.has(l.from) && ids.has(l.to) && l.from !== l.to);
    // (work handed through a person, 할 일 → 인물 → 할 일, is drawn from the work before to the work the person does:
    // card-geometry.js handovers; the person stands over or under that work on their own line)
    const hand = handovers({ nodes, links });
    // (a person's line is drawn to where the flow of their work starts, the 결과물 it takes up: card-geometry.js
    // chainStarts; startOf: the work the plan joins them to, which wears their name)
    const starts = chainStarts({ nodes, links });
    // (a person joined to a memo is joined to the work the memo sits on: the plan agent joined 동혁형 only to a note about
    // his part, and he stood with no line, 2026-11-27; viaNote: the memo)
    const nodeOf = id => nodes.find(n => n.id === id);
    const throughNote = l => {
      const [p, m] = isPerson(nodeOf(l.from)) && isMemo(nodeOf(l.to)) ? [l.from, l.to] : isPerson(nodeOf(l.to)) && isMemo(nodeOf(l.from)) ? [l.to, l.from] : [];
      const h = m && host.get(m), w = h && nodeOf(h);
      return w && !isPerson(w) && !isMemo(w) ? { ...l, from: p, to: h, viaNote: m } : null;
    };
    view = links.map(l => (hand.has(l.id) ? { ...l, to: hand.get(l.id), handTo: l.to } : starts.has(l.id) ? { ...l, to: starts.get(l.id), startOf: l.to } : throughNote(l) || l));
    // The goal takes an arrow from where the flow ends when the plan joins nothing to it (2026-11-27 evening, the user:
    // "최종목표는 화살표로 연결시켜야 함"; plans written before the rule join nothing to the goal): from each step with no step
    // after it, not the work that comes after the goal; drawn like an arrow, but no link of the plan (implied: no hit, no
    // knob, never moved)
    const goalsOn = nodes.filter(isGoal);
    if (goalsOn.length === 1) {
      const g = goalsOn[0].id, steps = new Set(nodes.filter(n => ['task', 'deliverable', 'milestone'].includes(cardKind(n))).map(n => n.id));
      const outs = new Map();
      for (const l of view) if (steps.has(l.from) && (steps.has(l.to) || l.to === g)) (outs.get(l.from) || outs.set(l.from, []).get(l.from)).push(l.to);
      if (![...outs.values()].some(t => t.includes(g))) {
        const after = new Set(), next = [g];
        while (next.length) { const id = next.pop(); for (const l of view) if (l.from === id && steps.has(l.to) && !after.has(l.to)) { after.add(l.to); next.push(l.to); } }
        const joined = new Set(view.filter(l => steps.has(l.from) && steps.has(l.to)).flatMap(l => [l.from, l.to]));
        for (const id of steps) if (!(outs.get(id) || []).length && joined.has(id) && !after.has(id)) view.push({ id: `~goal:${id}`, from: id, to: g, implied: true });
      }
    }
    flowIds = flowLinkIds(plan, layout?.hide || null);
    for (const l of view) if (l.implied) flowIds.add(l.id);
    // (a person joined only to the goal keeps that line, thin and headless, and says their part under their name)
    goalPpl = goalPeople(plan);
    for (const { link } of goalPpl.values()) flowIds.add(link);
    // the person lines left out for name chips the last time, while still drawn as the flow (decided again below)
    far = new Set([...far].filter(id => flowIds.has(id) && links.some(l => l.id === id)));
    const ownersOn = id => links.filter(l => (far.has(l.id) || starts.has(l.id)) && l.to === id).map(l => ({ name: nodesById.get(l.from)?.name || '', portrait: faces.get(l.from) }));
    // (the look "ready" only: the 할 일 that can start now wear .ready, readyIds)
    // (the work to do first wears .ready on every look: the depth look draws it blue, 2026-11-27 evening, the user)
    const ready = readyIds(plan, today);
    const draw = n => {
      let el = els.get(n.id);
      if (!el) { el = document.createElement('div'); el.dataset.id = n.id; layer.append(el); els.set(n.id, el); fresh.add(n.id); }
      const keep = ['selected', 'hl', 'dim', 'entering', 'pulse'].filter(c => el.classList.contains(c)), wide = el.classList.contains('wide');
      const change = changes.get(n.id)?.kind === 'new' ? 'new' : changes.get(n.id) ? 'changed' : null;
      // (the one card, cb-cell, for every kind but a person and a note; a note, cb-note: a memo, a board question, a
      // reference)
      // (a 일정 whose day has passed: its tile steps back, its words stay D+n; 2026-11-27 night, the judges)
      if (cardKind(n) === 'milestone' && !roughDate(n) && timeState(n, today)?.level === 'past') el.dataset.passed = ''; else delete el.dataset.passed;
      el.className = ['cb-card', `kind-${cardKind(n)}`, isMemo(n) ? `cb-note ${n.data?.asked ? 'asked' : refLinks(n).length ? 'ref' : 'sticky'}` : !isPerson(n) && 'cb-cell', looksDone(n, today) && 'done', ready?.has(n.id) && 'ready', n.data?.status === 'open' && 'open', change && `is-${change}`, ...keep].filter(Boolean).join(' ');
      if (editing?.id === n.id) { el.classList.toggle('wide', wide); return; }
      el.innerHTML = cardHtml(n, { portrait: faces.get(n.id), change, tickable, gaps: gaps.get(n.id), today, plan, owners: ownersOn(n.id), role: goalPpl.get(n.id)?.label || '' });
      el.setAttribute('role', 'button'); el.setAttribute('aria-label', `${kindLabel(n)} ${n.name}`);
      // A 일정 whose title takes three lines beside its date is the goal's width, so the title keeps to two and the date
      // stays the hero (2026-11-27, the judges: '심사위원 교수님들께 원고 보내기'; card-geometry.js wideDate estimates it)
      if (cardKind(n) === 'milestone') { const t = el.querySelector('.cb-title'); if (t && t.offsetHeight > 2.5 * (parseFloat(getComputedStyle(t).lineHeight) || 24)) el.classList.add('wide'); }
    };
    for (const n of nodes) draw(n);
    // Held places (card-time.js): the same items on the same layout keep the places last settled on screen, and every
    // item keeps the size it was settled at as its least height, so a ticked card does not get shorter and its row does
    // not slide; the board is laid out anew when its structure changed, an item grew, or 자동 배치 was pressed. (id: the
    // board's id when the page gives it, else its title; mode: the paper figure, the look, which 기한 ? tags show)
    const boardId = id || `t:${hashText(String(plan?.title || ''))}`, mode = ['boardMode', 'cbLook', 'cbDue'].map(k => document.documentElement.dataset[k] || '').join('|');
    const sKey = structureKey(plan, layout, mode);
    // (an earlier version shown read-only, tickable false, is laid out on its own and leaves the board's held places be)
    const holding = tickable !== false;
    if (holding && held?.id !== boardId) held = loadHeld(boardId);
    let keep = holding && !relayout && !!held && held.key === sKey && nodes.every(n => held.pos.has(n.id));
    relayout = false;
    const leastHeights = on => { for (const n of nodes) { const el = els.get(n.id), s = on && held.size.get(n.id); if (el) el.style.minHeight = s ? `${s.h}px` : ''; } };
    leastHeights(keep);
    // the held places, the user's own over them, and room made for an arrow the user drew against the order (makeRoom)
    const heldPlaces = sizes => {
      const pos = new Map(nodes.map(n => [n.id, { ...held.pos.get(n.id) }]));
      for (const [k, p] of Object.entries(pinned)) if (sizes[k] && pos.has(k)) pos.set(k, { ...p });
      const added = links.filter(l => !held.links.has(linkSig(l)));
      for (const [k, p] of makeRoom(plan, pos, sizes, added, { host, fixed: new Set(Object.keys(pinned)) })) pos.set(k, p);
      for (const l of added) lineAt.set(l.id, performance.now());
      stacks = held.stacks; ties = held.ties;
      return pos;
    };
    // (cx, cy: the point that stands on the layout agent's place: the middle of the visible shape, a card's or a face's,
    // so shapes on one lane line up and the lines between them run straight; a person's name hangs under the face. A
    // face's middle, not the middle of face and name, which put the face 17px above the cards beside it, 2026-11-25)
    const measure = () => {
      shapes.clear(); labels.clear();
      return Object.fromEntries(nodes.map(n => {
        const el = els.get(n.id), w = el.offsetWidth || (isPerson(n) ? PERSON_W : CARD_W), h = el.offsetHeight || 80;
        const sh = el.querySelector('.cb-shape'), nm = el.querySelector(':scope > .cb-pname');
        const shape = sh?.offsetWidth ? { ...offsetIn(sh, el), w: sh.offsetWidth, h: sh.offsetHeight } : { x: 0, y: 0, w, h };
        if (sh?.offsetWidth) shapes.set(n.id, shape);
        if (nm?.offsetWidth) labels.set(n.id, { ...offsetIn(nm, el), w: nm.offsetWidth, h: nm.offsetHeight });
        const lb = labels.get(n.id);
        return [n.id, { w, h, cx: shape.x + shape.w / 2, cy: shape.y + shape.h / 2, shape, foot: lb ? lb.y + lb.h : undefined }];
      }));
    };
    let sizes = measure();
    // (an item that grew, a name made longer, could cover the one under it: the board is laid out anew)
    if (keep && nodes.some(n => { const s = held.size.get(n.id); return !s || sizes[n.id].h > s.h + 8 || Math.abs(sizes[n.id].w - s.w) > 8; })) { keep = false; leastHeights(false); sizes = measure(); }
    let target = targets(sizes, layout);
    if (keep) target = heldPlaces(sizes);
    picked = new Set([...picked].filter(id => ids.has(id)));
    impact = impactFor(picked);
    markImpact();
    const from = new Map(shown);
    // Which far person lines give way to name chips, from the lines at the new places (farLines); the items that gain or
    // lose a chip are drawn again and everything is placed once more, so what hangs under them makes room for the chip
    shown = target;
    const now = drawLinks({ decide: true });
    shown = from;
    if (now.size !== far.size || [...now].some(id => !far.has(id))) {
      const touched = new Set([...far, ...now].map(id => linkById(id)?.to));
      far = now;
      for (const n of nodes) if (touched.has(n.id)) draw(n);
      sizes = measure(); target = targets(sizes, layout);
      if (keep) target = heldPlaces(sizes);
    }
    // what is now settled on screen is held (the sizes as they were when the board was last laid out anew)
    if (holding) { held = { id: boardId, key: sKey, links: new Set(links.map(linkSig)), pos: new Map([...target].map(([k, p]) => [k, { x: p.x, y: p.y }])), size: keep ? held.size : new Map(nodes.map(n => [n.id, { w: sizes[n.id].w, h: sizes[n.id].h }])), stacks, ties }; saveHeld(held); }
    cancelAnimationFrame(anim);
    // A change moves in steps one can follow (2026-11-25, the user: the board's change was hard to see): what goes fades
    // out first, the cards that stay glide to their new places, then the new cards pop in one after another with their
    // lines, and a card whose words changed gives one pink pulse. A board opened anew just shows.
    const motion = animate && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // (a move under 4px is put at once: only a real change glides, 2026-11-27)
    const moving = motion && [...target].some(([id, p]) => from.has(id) && (Math.abs(from.get(id).x - p.x) > 4 || Math.abs(from.get(id).y - p.y) > 4));
    const start = moving && gone ? 180 : 0, dur = 760, enterAt = motion ? start + (moving ? dur : 0) + 60 : 0;
    const changedNow = motion ? nodes.filter(n => !fresh.has(n.id) && changes.get(n.id) && changes.get(n.id).kind !== 'new' && !lastChange.get(n.id)).map(n => n.id) : [];
    lastChange = new Map(nodes.filter(n => changes.get(n.id)).map(n => [n.id, true]));
    [...fresh].forEach((id, i) => {
      const el = els.get(id);
      if (!motion) { el.classList.remove('entering'); entering.delete(id); return; }
      el.classList.add('entering'); entering.add(id);
      motionTimers.push(setTimeout(() => { el.classList.remove('entering'); entering.delete(id); appearAt.set(id, performance.now()); drawLinks(); }, enterAt + i * 80));
    });
    for (const id of changedNow) motionTimers.push(setTimeout(() => { const el = els.get(id); if (!el) return; el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); setTimeout(() => el.classList.remove('pulse'), 1400); }, enterAt));
    settleAt = performance.now() + enterAt + fresh.size * 80 + 360;
    if (!moving) { shown = target; place(); measureBounds(); return; }
    const t0 = performance.now() + start;
    const step = now => {
      const t = Math.max(0, Math.min(1, (now - t0) / dur)), e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      shown = new Map([...target].map(([id, p]) => { const o = from.get(id) || p; return [id, { x: o.x + (p.x - o.x) * e, y: o.y + (p.y - o.y) * e }]; }));
      place();
      if (t < 1) anim = requestAnimationFrame(step); else { shown = target; place(); measureBounds(); }
    };
    measureBounds();
    anim = requestAnimationFrame(step);
  }

  // ---------- picking: what a card touches ----------
  function markImpact() {
    stage.classList.toggle('impacting', !!impact);
    for (const [id, el] of els) {
      const on = !!impact && (impact.sel.has(id) || impact.down.has(id) || impact.up.has(id) || !!impact.mine?.has(id) || impact.lines.some(x => x.from === id || x.to === id));
      el.classList.toggle('imp-mine', !!impact?.mine?.has(id));
      el.classList.toggle('imp-sel', !!impact?.sel.has(id));
      el.classList.toggle('imp-down', !!impact?.down.has(id));
      el.classList.toggle('imp-up', !!impact?.up.has(id));
      el.classList.toggle('imp-dim', !!impact && !on);
    }
  }
  function placeCaption() {
    const one = impact && impact.sel.size === 1 ? [...impact.sel][0] : null, n = one && nodesById.get(one);
    const b = n && !isMemo(n) && box(one);
    if (!b) { caption.hidden = true; return; }
    caption.textContent = isPerson(n) ? `참여하는 일 ${impact.mine?.size || 0}개` : impact.down.size ? `이 일이 바뀌면 영향을 받는 일 ${impact.down.size}개` : '이 일 뒤로 이어지는 일은 없어요';
    caption.hidden = false;
    caption.style.transform = `translate(${f1(b.x + b.w / 2)}px,${f1(b.y - 12)}px) translate(-50%,-100%)`;
  }
  // what to show for the picked cards: a person alone shows only the work they are in; anything else what it touches
  // several cards picked (to move or remove them together): no impact view, the picks alone stand out
  // the goal picked: no impact view either (no arrows reach it)
  const impactFor = set => (!set.size ? null : [...set].every(id => isPerson(nodesById.get(id))) ? personWork(plan, set) : set.size === 1 && !isGoal(nodesById.get([...set][0])) ? impactOf(plan, set) : null);
  function select(ids) {
    picked = new Set([...ids].filter(id => nodesById.has(id)));
    for (const [id, el] of els) el.classList.toggle('selected', picked.has(id));
    impact = impactFor(picked);
    markImpact(); drawLinks(); placeCaption();
  }

  // ---------- dragging a card; a press that does not move is a click ----------
  let drag = null;
  layer.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const el = e.target.closest('.cb-card'); if (!el) return;
    e.stopPropagation();
    if (e.target.closest('[contenteditable="true"]')) return;
    // the chat input lets go of the keyboard, so Backspace reaches the board (a pick used to put the cursor in the chat)
    if (document.activeElement?.matches?.('input, textarea')) document.activeElement.blur();
    const dot = e.target.closest('[data-connect]');
    // a reference link opens in a new tab: no drag, no pick
    if (e.target.closest('a[data-link]')) return;
    if (locked && (dot || e.target.closest('[data-tick], [data-confirm], [data-face]'))) return;
    if (dot) {
      // a blue dot draws a new arrow; a line's own end is moved by its white knob (shown on the card's lines on hover)
      const id = dot.dataset.connect;
      relink = { connect: true, end: 'to', fixed: id, fromSide: ['top', 'right', 'bottom', 'left'].find(c => dot.classList.contains(c)), pid: e.pointerId, target: null };
      stage.classList.add('relinking'); try { dot.setPointerCapture(e.pointerId); } catch {} armRelink(); return;
    }
    if (e.target.closest('[data-tick], [data-confirm], [data-face], [data-ask]')) return;
    const id = el.dataset.id, p = shown.get(id); if (!p) return;
    cancelAnimationFrame(anim);
    // a picked card dragged with others picked: they all move together (2026-11-25, the user)
    const group = picked.has(id) && picked.size > 1 ? [...picked].filter(x => x !== id && shown.get(x)) : [];
    const moving = new Set([id, ...group]);
    const riders = [...moving].flatMap(h => (memosOf.get(h) || []).filter(m => !pinned[m] && !moving.has(m) && shown.get(m))).map(m => [m, { ...shown.get(m) }]);
    drag = { id, el, pid: e.pointerId, x0: e.clientX, y0: e.clientY, p0: { ...p }, group: group.map(g => [g, { ...shown.get(g) }]), riders, moved: false, shift: e.shiftKey };
    el.setPointerCapture(e.pointerId);
  });
  layer.addEventListener('pointermove', e => {
    if (!drag || drag.pid !== e.pointerId) return;
    const k = scale() || 1, dx = (e.clientX - drag.x0) / k, dy = (e.clientY - drag.y0) / k;
    if (locked || (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 4)) return;
    if (!drag.moved) { drag.moved = true; drag.el.classList.add('dragging'); }
    shown.set(drag.id, { x: drag.p0.x + dx, y: drag.p0.y + dy });
    for (const [m, p] of [...drag.group, ...drag.riders]) shown.set(m, { x: p.x + dx, y: p.y + dy });
    place();
  });
  const end = e => {
    if (!drag || drag.pid !== e.pointerId) return;
    const d = drag; drag = null; d.el.classList.remove('dragging');
    // (a board note too: picked, so Delete removes it; dragged, it stays where it is put; its glyph takes it to the chat)
    if (!d.moved) return onPick?.(d.id, { shift: d.shift || e.shiftKey });
    const moved = {};
    for (const id of [d.id, ...d.group.map(([m]) => m), ...d.riders.map(([m]) => m)]) { const p = shown.get(id), q = { x: Math.round(p.x), y: Math.round(p.y) }; pinned[id] = q; shown.set(id, q); moved[id] = q; }
    measureBounds(); place();
    onMove?.(moved);
  };
  layer.addEventListener('pointerup', end);
  layer.addEventListener('pointercancel', end);
  layer.addEventListener('click', e => {
    if (locked) return;
    const t = e.target.closest('[data-tick]'); if (t) { e.stopPropagation(); return onTick?.(t.dataset.tick); }
    const c = e.target.closest('[data-confirm]'); if (c) { e.stopPropagation(); return onConfirm?.(c.dataset.confirm); }
    if (e.target.closest('a[data-link]')) { e.stopPropagation(); return; }
    const f = e.target.closest('[data-face]'); if (f) { e.stopPropagation(); return openPicker(f); }
    const q = e.target.closest('[data-ask]'); if (q) { e.stopPropagation(); return onAsk?.(nodesById.get(q.dataset.ask)?.name || ''); }
  });

  // ---------- a line: click to refer to it, drag one of its ends onto another card to join it there ----------
  const boardPoint = e => { const r = stage.getBoundingClientRect(), k = scale() || 1; return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k }; };
  function lineEnds(id) {
    const path = linePath(id); if (!path) return null;
    const len = path.getTotalLength();
    return { from: path.getPointAtLength(0), to: path.getPointAtLength(len) };
  }
  // a picked line shows the knobs of its two ends, and nothing else does: no other line's knobs, no new-arrow dots
  // (2026-11-25, the user moved the right line and the line below it, starting at the same spot, was taken)
  // No line end is moved by hand any more, and no knob shows on a line (2026-11-27 night, the user: "파란색 핸들 잡으려고
  // 하면 저 파란 핸들이 사라져 버린다 ... 그냥 아예 화살표 옮기는거 없애줘 ... 파란 핸들만 보이도록 그래서 핸들 잡기 편하도록":
  // the white knobs on the line ends lay over the blue new-arrow dots and took the pointer). A line is still picked by a
  // click (and removed with Delete); a new arrow is drawn from a card's blue dot. To join another card, draw a new arrow.
  function showPickedKnobs() { knobsG.innerHTML = ''; }
  function showKnobs() { knobsG.innerHTML = ''; }
  function showCardKnobs() { knobsG.innerHTML = ''; }
  let hoverCard = null;
  const keepsHover = el => !!el?.closest?.('.cb-knob') || (hoverCard && el?.closest?.('.cb-card')?.dataset.id === hoverCard);
  layer.addEventListener('pointerover', e => {
    const card = e.target.closest('.cb-card');
    if (!card || relink || drag || pickedLinks.size || card.dataset.id === hoverCard) return;
    hoverCard = card.dataset.id; hover = null; showCardKnobs(hoverCard);
  });
  layer.addEventListener('pointerout', e => {
    if (relink || pickedLinks.size || keepsHover(e.relatedTarget)) return;
    hoverCard = null; if (!hover) knobsG.innerHTML = '';
  });
  hitLayer.addEventListener('pointerover', e => { const t = e.target.closest('[data-link]'); if (t && !relink && !pickedLinks.size && t.classList.contains('cb-hit')) { hover = t.dataset.link; hoverCard = null; showKnobs(hover); } });
  hitLayer.addEventListener('pointerout', e => {
    if (relink || pickedLinks.size) return;
    const to = e.relatedTarget;
    if (to?.closest?.('.cb-knob') || to?.closest?.('.cb-hitlayer [data-link]')?.dataset.link === hover) return;
    if (hoverCard && to?.closest?.('.cb-card')?.dataset.id === hoverCard) return;
    hover = null; if (!hoverCard) knobsG.innerHTML = '';
  });
  hitLayer.addEventListener('pointerdown', e => {
    const t = e.target.closest('[data-link]'); if (!t || e.button !== 0) return;
    e.stopPropagation();
    const id = t.dataset.link, l = linkById(id); if (!l) return;
    if (document.activeElement?.matches?.('input, textarea')) document.activeElement.blur();
    // pressed along the line: a click picks it (no end is dragged any more, 2026-11-27 night)
    {
      relink = { id, click: true, el: t, pid: e.pointerId, x0: e.clientX, y0: e.clientY };
      try { t.setPointerCapture(e.pointerId); } catch {}
      armRelink();
    }
  });
  const relinkMove = e => {
    if (!relink || relink.click || relink.pid !== e.pointerId) return;
    const p = boardPoint(e), a = box(relink.fixed); if (!a) return;
    const card = document.elementsFromPoint(e.clientX, e.clientY).find(el => el.classList?.contains('cb-card'));
    // (never onto a memo: it is no item of the flow, 2026-11-27)
    const id = card?.dataset.id, ok = !!id && id !== relink.fixed && els.has(id) && !isGoal(nodesById.get(id)) && !isMemo(nodesById.get(id));
    for (const el of els.values()) el.classList.toggle('drop-ok', ok && el.dataset.id === id);
    relink.target = ok ? id : null;
    // a snap: near a side (always on the line's own card) the side's anchor fills and the line ends on it; elsewhere on a
    // card the app picks the side (2026-11-25, the user: no feeling of the line catching on)
    const l = relink.connect ? null : linkById(relink.id), own = l && (relink.end === 'to' ? l.to : l.from);
    relink.side = ok ? dropSide(id, e, id === own) : null;
    // (the line being dragged is the board's one curve too, bezierRoute, to the pointer or to the side it would join)
    const b = ok && box(id), at = b || { x: p.x, y: p.y, w: 0, h: 0 };
    const [u, v] = relink.end === 'to' ? [a, at] : [at, a], [su, sv] = lineSides(u, v);
    const keep = relink.connect && relink.fromSide ? relink.fromSide : null, snap = b && relink.side;
    const sides = relink.end === 'to' ? [keep || su, snap || sv] : [snap || su, sv];
    dragPath.setAttribute('d', bezierRoute(u, v, sides[0], sides[1]).d);
    dragPath.classList.toggle('snapped', !!b);
    showSnap(ok ? id : null, relink.side);
  };
  function showSnap(id, side) {
    const b = id && box(id); if (!b) { snapG.innerHTML = ''; return; }
    const r = knobR();
    snapG.innerHTML = ['top', 'right', 'bottom', 'left'].map(s => {
      const q = sidePoint(b, s), on = s === side;
      return `${on ? `<circle class="cb-snap-halo" cx="${f1(q.x)}" cy="${f1(q.y)}" r="${f1(r * 2.2)}"/>` : ''}<circle class="cb-snap${on ? ' on' : ''}" cx="${f1(q.x)}" cy="${f1(q.y)}" r="${f1(on ? r * 1.1 : r * 0.7)}"/>`;
    }).join('');
  }
  // while a line's end (or a new arrow) is dragged, its moves and release are taken from the whole window, so the drag
  // holds whatever the pointer passes over (2026-11-25: a dragged knob let go of the pointer)
  const winUp = e => relinkEnd(e);
  function armRelink() { window.addEventListener('pointermove', relinkMove, true); window.addEventListener('pointerup', winUp, true); window.addEventListener('pointercancel', winUp, true); }
  function disarmRelink() { window.removeEventListener('pointermove', relinkMove, true); window.removeEventListener('pointerup', winUp, true); window.removeEventListener('pointercancel', winUp, true); }
  // the side of a card a drop lands on: the nearest side when the drop is close to it (or always on the same card)
  const dropSide = (id, e, always) => {
    const b = box(id); if (!b) return null;
    const p = boardPoint(e), d = { top: Math.abs(p.y - b.y), bottom: Math.abs(p.y - (b.y + b.h)), left: Math.abs(p.x - b.x), right: Math.abs(p.x - (b.x + b.w)) };
    const side = Object.keys(d).sort((x, y) => d[x] - d[y])[0];
    // near a side: within 30px on screen, and within a third of the card's smaller size (a low card's middle is no side)
    return always || d[side] < Math.min(30 / (scale() || 1), Math.min(b.w, b.h) * 0.3) ? side : null;
  };
  const relinkEnd = e => {
    if (!relink || relink.pid !== e.pointerId) return;
    const r = relink; relink = null; disarmRelink(); snapG.innerHTML = ''; dragPath.classList.remove('snapped');
    if (r.connect) {
      stage.classList.remove('relinking'); dragPath.setAttribute('d', '');
      for (const el of els.values()) el.classList.remove('drop-ok');
      if (r.target && !links.some(l => l.from === r.fixed && l.to === r.target)) onConnect?.(r.fixed, r.target, { fromSide: r.fromSide || null, toSide: r.side || null });
      return;
    }
    stage.classList.remove('relinking'); dragPath.setAttribute('d', '');
    for (const el of els.values()) el.classList.remove('drop-ok');
    // a press that did not move picks the line, also on a knob or near an end (a short line's middle is near its ends)
    if (r.click || (r.x0 != null && Math.hypot(e.clientX - r.x0, e.clientY - r.y0) < 4)) { if (Math.hypot(e.clientX - r.x0, e.clientY - r.y0) < 4) onPickLink?.(r.id, { shift: e.shiftKey }); if (pickedLinks.size) showPickedKnobs(); return; }
    const l = linkById(r.id), now = l && (r.end === 'to' ? l.to : l.from);
    const next = l && (r.end === 'to' ? { from: l.from, to: r.target } : { from: r.target, to: l.to });
    // dropped back on its own card: the line now meets that card on the side it was dropped by (a handed-over line's
    // end is still the person in the plan: only the side is kept)
    if (r.target && r.target === now) { const side = r.side || dropSide(now, e, true); if (side && side !== l.data?.[`${r.end}Side`]) onRelink?.(r.id, r.end, r.end === 'to' && l.handTo ? l.handTo : now, side); }
    // dropped where the same arrow already is: nothing to do
    else if (r.target && !links.some(x => x.id !== r.id && x.from === next.from && x.to === next.to)) onRelink?.(r.id, r.end, r.target, r.side || null);
    hover = null; knobsG.innerHTML = '';
    if (pickedLinks.size) showPickedKnobs();
  };


  // ---------- a card's words, changed by the user (double click; Enter keeps, Escape leaves as it was) ----------
  layer.addEventListener('dblclick', e => {
    if (locked) return;
    const el = e.target.closest('.cb-card'); if (!el || e.target.closest('button')) return;
    const n = nodesById.get(el.dataset.id); if (!n || e.target.closest('[data-ask]')) return;
    // (on its date line, or a 일정's calendar leaf: its date, 2026-11-30)
    // (a 할 일 with no second line at all: anywhere but its title)
    if (datable(n) && (e.target.closest('.cb-sub, .cb-lead.date') || (!el.querySelector('.cb-sub') && !e.target.closest('.cb-title')))) { e.stopPropagation(); return editDate(el, n); }
    // (a person's name alone, not their part under it: .cb-pn when the name carries one)
    const text = isPerson(n) ? el.querySelector('.cb-pn') || el.querySelector('.cb-pname') : el.querySelector('.cb-title'); if (!text) return;
    e.stopPropagation();
    editing = { id: n.id, was: n.name };
    el.classList.add('editing');
    text.contentEditable = 'true'; text.spellcheck = false; text.textContent = n.name; text.focus();
    const range = document.createRange(); range.selectNodeContents(text); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
    const finish = keep => {
      if (!editing || editing.id !== n.id) return;
      const value = text.textContent.replace(/\s+/g, ' ').trim().slice(0, isMemo(n) ? 300 : 120), was = editing.was;
      editing = null; text.contentEditable = 'false'; el.classList.remove('editing');
      text.removeEventListener('keydown', key); text.removeEventListener('blur', blur);
      if (keep && value && value !== was) { text.textContent = value; onRename?.(n.id, value); } else text.textContent = was;
    };
    const key = ev => { ev.stopPropagation(); if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); finish(true); } else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); } };
    const blur = () => finish(true);
    text.addEventListener('keydown', key); text.addEventListener('blur', blur);
  });

  // ---------- a card's date, put in by the user (2026-11-30, the user: "사용자가 날짜도 직접 입력하는 시나리오로 가자") ----------
  // A double click on a card's date line (a 일정's calendar leaf too) opens a small box in that line: "12/8", "12/8~12/12",
  // "2027-01-08" or "1월 8일"; Enter keeps, Escape leaves it as it was, an empty box takes the date off. A day without its
  // year is read from the board's day (readDay). Not a done 할 일 (its line says when it was done), never a person, the goal
  // or a memo.
  const datable = n => ['task', 'milestone', 'deliverable'].includes(cardKind(n)) && !(cardKind(n) === 'task' && isDone(n));
  function editDate(el, n) {
    const text = el.querySelector('.cb-text'); if (!text) return;
    const line = el.querySelector('.cb-sub'), had = !!line, box = line || Object.assign(document.createElement('div'), { className: 'cb-sub' });
    const before = had ? [...box.childNodes] : [];
    if (!had) text.append(box);
    editing = { id: n.id, date: true };
    el.classList.add('editing');
    const input = Object.assign(document.createElement('input'), { type: 'text', className: 'cb-date-in', value: dayWords(n.date, boardToday), placeholder: '12/8 또는 12/8~12/12', spellcheck: false, autocomplete: 'off' });
    input.setAttribute('aria-label', `${n.name} 날짜 (비우면 지움)`);
    box.replaceChildren(input); input.focus(); input.select();
    const same = date => JSON.stringify(date) === JSON.stringify(readDay(dayWords(n.date, boardToday), boardToday));
    const finish = keep => {
      if (!editing || editing.id !== n.id) return true;
      const date = keep ? readDay(input.value, boardToday) : undefined;
      if (keep && date === undefined) { input.classList.add('bad'); input.title = '예: 12/8, 12/8~12/12, 2027-01-08 · 비우면 날짜를 지웁니다'; return false; }
      editing = null; el.classList.remove('editing');
      input.removeEventListener('keydown', key); input.removeEventListener('blur', blur);
      if (had) box.replaceChildren(...before); else box.remove();
      if (keep && !same(date)) onDate?.(n.id, date);
      return true;
    };
    const key = ev => { ev.stopPropagation(); if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); finish(true); } else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); } };
    // (leaving a box that does not read as a day leaves the date as it was)
    const blur = () => { if (!finish(true)) finish(false); };
    input.addEventListener('keydown', key); input.addEventListener('blur', blur);
    // (a press in the box is the box's: never a drag, a pick or the board's pan)
    for (const type of ['pointerdown', 'mousedown', 'click', 'dblclick']) input.addEventListener(type, ev => ev.stopPropagation());
  }

  // ---------- picking many at once: Shift and drag on the empty board draws a box; the cards it touches are added ----------
  const viewport = stage.parentElement;
  let marquee = null;
  viewport.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !e.shiftKey || e.target.closest('.cb-card, .cb-hit, .cb-knob, button')) return;
    // before the board's pan: a Shift drag selects instead of moving the view
    e.stopImmediatePropagation(); e.preventDefault();
    const r = viewport.getBoundingClientRect(), box0 = document.createElement('div');
    box0.className = 'cb-marquee'; viewport.append(box0);
    marquee = { pid: e.pointerId, x0: e.clientX, y0: e.clientY, el: box0, r };
    try { viewport.setPointerCapture(e.pointerId); } catch {}
  }, true);
  const marqueeRect = (e, m) => ({ x: Math.min(m.x0, e.clientX), y: Math.min(m.y0, e.clientY), w: Math.abs(e.clientX - m.x0), h: Math.abs(e.clientY - m.y0) });
  viewport.addEventListener('pointermove', e => {
    if (!marquee || marquee.pid !== e.pointerId) return;
    e.stopImmediatePropagation();
    const q = marqueeRect(e, marquee);
    Object.assign(marquee.el.style, { left: `${q.x - marquee.r.left}px`, top: `${q.y - marquee.r.top}px`, width: `${q.w}px`, height: `${q.h}px` });
  }, true);
  const marqueeEnd = e => {
    if (!marquee || marquee.pid !== e.pointerId) return;
    e.stopImmediatePropagation();
    const m = marquee; marquee = null; m.el.remove();
    const q = marqueeRect(e, m); if (q.w < 4 && q.h < 4) return;
    const ids = [...els].filter(([, el]) => { const b = el.getBoundingClientRect(); return b.right > q.x && b.left < q.x + q.w && b.bottom > q.y && b.top < q.y + q.h; }).map(([id]) => id);
    if (ids.length) onMarquee?.(ids);
  };
  viewport.addEventListener('pointerup', marqueeEnd, true);
  viewport.addEventListener('pointercancel', marqueeEnd, true);

  // ---------- a person's face, picked from the ten made beforehand ----------
  let picker = null;
  const outside = e => { if (picker && !picker.contains(e.target)) closePicker(); };
  const escape = e => { if (e.key === 'Escape') closePicker(); };
  function closePicker() { picker?.remove(); picker = null; document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', escape); }
  function openPicker(button) {
    closePicker();
    const id = button.dataset.face, n = nodesById.get(id); if (!n) return;
    const r = button.getBoundingClientRect();
    picker = document.createElement('div'); picker.className = 'cb-picker';
    const row = (g, label) => `<div class="cb-picker-row"><span>${label}</span>${PORTRAITS[g].map(k => `<button type="button" data-portrait="${g}/${k}" title="${label} ${k.slice(1)}"><img src="${portraitUrl(`${g}/${k}`)}" alt=""></button>`).join('')}</div>`;
    picker.innerHTML = `<div class="cb-picker-head">${esc(n.name)} 얼굴 고르기</div>${row('female', '여성')}${row('male', '남성')}<button type="button" class="cb-picker-auto" data-portrait="">자동으로 고르기</button>`;
    document.body.append(picker);
    picker.style.left = `${Math.min(window.innerWidth - picker.offsetWidth - 12, Math.max(12, r.left + r.width / 2 - picker.offsetWidth / 2))}px`;
    picker.style.top = `${Math.min(window.innerHeight - picker.offsetHeight - 12, r.bottom + 8)}px`;
    picker.addEventListener('click', e => { const b = e.target.closest('[data-portrait]'); if (!b) return; onPortrait?.(id, b.dataset.portrait || null); closePicker(); });
    setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', escape); }, 0);
  }

  return {
    render,
    get bounds() { return bounds; },
    box,
    select,
    selectLinks(ids) { pickedLinks = new Set(ids); stage.classList.toggle('link-picked', pickedLinks.size > 0); hover = null; hoverCard = null; knobsG.innerHTML = ''; drawLinks(); },
    // the links a lens shows besides the flow while it lasts (board-lens.js: a lit item's inputs from other 일정, never
    // drawn on the resting board), [] when it is let go
    lensLines(ids = []) { const next = [...new Set(ids)]; if (next.join('\n') === lensIds.join('\n')) return; lensIds = next; drawLinks(); },
    // while the AI changes the board it can only be looked at: panned, zoomed and picked, not changed (2026-11-25)
    // when the last change's motion is over (ms from now)
    get settling() { return Math.max(0, settleAt - performance.now()); },
    // label: the words on the frame's tab (2026-11-25: after a demo the frame alone did not say what was going on, so a
    // tab hangs from its top edge: "AI가 다이어그램을 수정하는 중입니다", white words on the frame's colors)
    setLocked(on, label = '') {
      locked = !!on; viewport.classList.toggle('locked', locked); stage.classList.toggle('locked', locked);
      let tag = viewport.querySelector(':scope > .cb-lock-tag');
      if (!tag) { tag = document.createElement('div'); tag.className = 'cb-lock-tag'; tag.setAttribute('role', 'status'); tag.setAttribute('aria-live', 'polite'); viewport.append(tag); }
      // (its words are there while hidden too, so its place can be worked out before it shows; only read out while shown)
      const words = `<i aria-hidden="true"></i>${esc(label || 'AI가 다이어그램을 수정하는 중입니다')}`;
      if (tag.innerHTML !== words) tag.innerHTML = words;
      tag.setAttribute('aria-hidden', String(!locked));
      if (locked) { knobsG.innerHTML = ''; if (editing) document.activeElement?.blur(); }
    },
    get locked() { return locked; },
    get editing() { return !!editing; },
    // the hit areas keep their size on screen when the board is zoomed
    // 자동 배치: the next drawing lays the board out anew (the held places go; the app's button also says it by its click)
    relayout() { relayout = true; },
    zoomed() { stage.style.setProperty('--inv', String(Math.max(1, 1 / (scale() || 1)))); cancelAnimationFrame(zoomFrame); zoomFrame = requestAnimationFrame(() => { if (!drag && !relink) drawLinks(); }); },
    // a schedule row or a person picked in the key schedule: those cards clear, and what they are joined to; the rest faded
    focus(ids) {
      stage.classList.toggle('focusing', !!ids?.size);
      if (!ids?.size) { for (const el of els.values()) el.classList.remove('hl', 'dim'); flowG.querySelectorAll('path').forEach(p => p.classList.remove('fdim')); return null; }
      const near = new Set(ids);
      for (const l of links) { if (ids.has(l.from)) near.add(l.to); if (ids.has(l.to)) near.add(l.from); }
      for (const [id, el] of els) { el.classList.toggle('hl', ids.has(id)); el.classList.toggle('dim', !near.has(id)); }
      flowG.querySelectorAll('path').forEach(p => { const l = linkById(p.dataset.link); p.classList.toggle('fdim', !(l && (ids.has(l.from) || ids.has(l.to)))); });
      const bs = [...ids].map(box).filter(Boolean);
      if (!bs.length) return null;
      const x0 = Math.min(...bs.map(b => b.x)), y0 = Math.min(...bs.map(b => b.y)), x1 = Math.max(...bs.map(b => b.x + b.w)), y1 = Math.max(...bs.map(b => b.y + b.h));
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    },
  };
}
