// Plan data model (v3, 2026-10-14 design workshop rules).
// Nodes: person, event, task, deliverable, goal. Links: the flow of information, with a short memo label.
// Events and tasks carry dates and get reading-order numbers. Done items turn purple.
// AI recommendations are drawn in blue until the user accepts them.
// A commit node is a point where all information gathers; the plan continues from there and
// earlier parts of the board stay as they are.
// Positions are never stored; the layout engine derives them.

import { normalizeDocument } from './document.js?v=mx2itrg8';
import { normalizeContent } from './content.js?v=mx2itrg8';
export const NODE_TYPES = ['person', 'event', 'task', 'deliverable', 'goal'];
export const PERSON_KINDS = ['self', 'supervisor', 'expert', 'peer', 'client', 'other'];
export const DELIVERABLE_KINDS = ['document', 'system', 'data', 'presentation', 'email', 'other'];

// Faces available for people. The first four are cut from the professor's reference diagram.
export const FACES = [
  { id: 'me', file: 'me.png', hint: '젊은 남성 학생, 짧은 검은 머리, 남색 티셔츠 (나/연구자 기본)' },
  { id: 'supervisor', file: 'supervisor.png', hint: '중년 남성, 안경, 갈색 재킷 (지도교수 기본)' },
  { id: 'expert-a', file: 'expert-a.png', hint: '여성, 단발 검은 머리, 보라 셔츠' },
  { id: 'expert-b', file: 'expert-b.png', hint: '남성, 안경, 남색 정장' },
  { id: 'unknown-short-hair', file: 'unknown-short-hair.png', hint: '얼굴 모름, 짧은 머리 남성' },
  { id: 'unknown-side-part', file: 'unknown-side-part.png', hint: '얼굴 모름, 회색 머리 중년' },
  { id: 'unknown-bob-hair', file: 'unknown-bob-hair.png', hint: '얼굴 모름, 단발 여성' },
  { id: 'unknown-long-hair', file: 'unknown-long-hair.png', hint: '얼굴 모름, 긴 머리 여성' },
  { id: 'unknown-ponytail', file: 'unknown-ponytail.png', hint: '얼굴 모름, 포니테일 여성' },
  { id: 'unknown-curly-hair', file: 'unknown-curly-hair.png', hint: '얼굴 모름, 곱슬머리' },
  { id: 'unknown-wavy-hair', file: 'unknown-wavy-hair.png', hint: '얼굴 모름, 웨이브 머리 여성' },
  { id: 'unknown-bald', file: 'unknown-bald.png', hint: '얼굴 모름, 민머리 남성' },
];
import { findLabMemberIn, isSelfName } from './lab-people.js?v=mx2itrg8';
// A hand-over: a piece of work passes its result to a person, who does the next piece (2026-11-16, 사용자: 템플릿 배포는
// 김건우·우상영에게 직접 하는 것이니 배포 다음에 두 사람이 들어가고, 두 사람에게 예산안 작성이 이어진다). Recorded as
// work → person and person → their work, with no work → work link between. The order of the work, the delay it carries
// and the flow's columns run through the person: -> [{ from, to }] the work-to-work steps it stands for. Not through
// "나" (they take part in most of the work), nor to work that leads back into the work handed over.
export function handoverSteps(plan) {
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n])), links = plan?.links || [];
  const person = id => (nodes.get(id)?.kind || nodes.get(id)?.type) === 'person';
  const self = id => person(id) && isSelfName(nodes.get(id)?.name);
  const plain = links.filter(l => nodes.has(l.from) && nodes.has(l.to) && !person(l.from) && !person(l.to));
  const leadsTo = (from, to) => { const seen = new Set([from]), stack = [from]; while (stack.length) { const x = stack.pop(); if (x === to) return true; for (const l of plain) if (l.from === x && !seen.has(l.to)) { seen.add(l.to); stack.push(l.to); } } return false; };
  const out = [], key = new Set();
  for (const h of links) {
    if (!nodes.has(h.from) || person(h.from) || !person(h.to) || self(h.to)) continue;
    for (const l of links) {
      if (l.from !== h.to || !nodes.has(l.to) || person(l.to) || l.to === h.from || leadsTo(l.to, h.from)) continue;
      const k = `${h.from}>${l.to}`;
      if (!key.has(k)) { key.add(k); out.push({ from: h.from, to: l.to, via: h.to }); }
    }
  }
  return out;
}
const FACE_IDS = new Set(FACES.map(f => f.id));
// Image path for a face id: lab portraits are 'lab:<file>', the rest are cartoon faces.
export const facePath = id => (id?.startsWith('lab:') ? `assets/people/${id.slice(4)}` : `assets/faces/${(FACES.find(f => f.id === id) || FACES[4]).file}`);

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const PART_ORDER = ['오전', '점심', '오후', '저녁', '밤'];

export function emptyPlan() {
  return { version: 3, title: '', today: null, goal: null, nodes: [], links: [], commits: [], canvases: [], days: [], phases: [] };
}

// The user's writing rule: no middle dots in text that goes out under their name.
const str = (v, max = 200) => (typeof v === 'string' ? v.replace(/\s*[·•ㆍ]\s*/g, ', ').trim().slice(0, max) : '');
const list = (v, max, fn) => (Array.isArray(v) ? v.slice(0, max).map(fn).filter(x => x != null && x !== '') : []);
const isoDate = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z')) ? v : null);
const SUGGEST = ['add', 'remove'];

export function normDate(d) {
  if (!d || typeof d !== 'object') return null;
  const start = isoDate(d.start);
  if (!start) return null;
  let end = isoDate(d.end);
  if (end && end <= start) end = null;
  const part = str(d.part, 20) || null;
  return { start, end, part };
}

function slug(s, used) {
  const base = String(s || 'n').toLowerCase().replace(/[^a-z0-9가-힣_-]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'n';
  let id = base, i = 2;
  while (used.has(id)) id = `${base}-${i++}`;
  used.add(id);
  return id;
}

// Accepts loosely shaped input (AI output, fixtures, v1 plans) and returns a consistent v3 plan.
export function normalizePlan(raw) {
  if (raw?.version === 5) return normalizeContent(raw);
  if (raw?.version === 4) return normalizeDocument(raw);
  let p = raw && typeof raw === 'object' ? raw : {};
  if (!Array.isArray(p.nodes) && (Array.isArray(p.people) || Array.isArray(p.items))) p = fromV1(p);
  const used = new Set(), idMap = new Map();
  const nodes = list(p.nodes, 600, x => {   // a plan over months on several canvases runs to well over a hundred
    if (!x || !str(x.name)) return null;
    const type = NODE_TYPES.includes(x.type) ? x.type : 'task';
    const n = { id: slug(x.id || x.name, used), type, name: str(x.name, 40), memo: list(x.memo, 3, m => str(m, 60)) };
    if (type === 'person') {
      n.kind = PERSON_KINDS.includes(x.kind) ? x.kind : 'other';
      n.role = str(x.role, 20);
      n.face = FACE_IDS.has(x.face) ? x.face : null;
    } else {
      n.date = type === 'deliverable' ? null : normDate(x.date);
      if (type === 'deliverable') n.kind = DELIVERABLE_KINDS.includes(x.kind) ? x.kind : 'document';
      if (type === 'event' || type === 'task') n.done = x.done === true;
      // the end of a side branch: it stops there on purpose and does not lead to the goal
      if (type !== 'goal' && x.sideEnd === true) n.sideEnd = true;
    }
    n.suggest = SUGGEST.includes(x.suggest) && x.suggest === 'add' ? 'add' : null;
    idMap.set(x.id || x.name, n.id);
    return n;
  });
  // only one goal node; the last one wins
  const goals = nodes.filter(n => n.type === 'goal');
  for (const g of goals.slice(0, -1)) g.type = 'event';
  const ids = new Set(nodes.map(n => n.id));
  const byType = id => nodes.find(n => n.id === id)?.type;
  const ref = v => (ids.has(v) ? v : idMap.get(v) || null);
  const linkIds = new Set();
  const seen = new Set();
  const links = list(p.links, 1200, x => {
    if (!x) return null;
    const from = ref(x.from), to = ref(x.to);
    if (!from || !to || from === to) return null;
    const key = `${from}>${to}`;
    if (seen.has(key)) return null;
    seen.add(key);
    return { id: slug(x.id || key, linkIds), from, to, label: str(x.label, 16), suggest: SUGGEST.includes(x.suggest) ? x.suggest : null };
  }).filter(l => !(byType(l.from) === 'person' && byType(l.to) === 'goal')); // attending the final event is not a flow of information
  const g = p.goal && typeof p.goal === 'object' ? p.goal : null;
  const goalNode = nodes.find(n => n.type === 'goal');
  const goal = g || goalNode ? { text: str(g?.text, 60) || goalNode?.name || '', due: normDate(g?.due) || goalNode?.date || null, dueText: str(g?.dueText, 30) } : null;
  if (goalNode && !goalNode.date && goal?.due) goalNode.date = goal.due;
  return {
    version: 3,
    title: str(p.title, 60),
    today: isoDate(p.today),
    goal,
    nodes,
    links,
    commits: list(p.commits, 15, c => ref(c)),
    // a short title per canvas: the first canvas is from 'start', each later one from the commit node it starts at
    canvases: list(p.canvases, 16, c => (c && str(c.title, 24) && (c.from === 'start' || ref(c.from)) ? { from: c.from === 'start' ? 'start' : ref(c.from), title: str(c.title, 24) } : null)),
    // one-sentence summary per day for the key schedule ("what for, what to do"); numbers are added by the app
    // (only for days that still have steps; a summary left on an emptied day would come back wrong later)
    days: list(p.days, 40, d => (d && isoDate(d.date) && str(d.summary, 90) && stepDates(nodes).has(d.date) ? { date: d.date, summary: str(d.summary, 90) } : null)),
    // a long plan's steps grouped into phases of similar work over adjacent dates (for the key schedule)
    phases: list(p.phases, 10, ph => {
      const steps = [...new Set((Array.isArray(ph?.steps) ? ph.steps : []).map(ref).filter(id => ['task', 'event'].includes(byType(id))))];
      return str(ph?.name, 20) && steps.length ? { name: str(ph.name, 20), summary: str(ph?.summary, 90), steps } : null;
    }),
    // false when the user set "today" to another day in the conversation (a rehearsal or a look back);
    // then that day stays today. Otherwise the plan follows the real calendar.
    ...(p.liveToday === false ? { liveToday: false } : {}),
  };
}

// Plans saved before v3 (people / items / flows) are shown through this conversion.
// It is lossy: tasks lived on arrow labels then, so each dated flow becomes a task node.
function fromV1(p) {
  const nodes = [], links = [];
  for (const x of p.people || []) nodes.push({ id: x.id, type: 'person', name: x.name, kind: x.kind, role: x.role, face: x.face });
  for (const x of p.items || []) {
    if (x.kind === 'done') continue;
    const type = x.kind === 'meeting' ? 'event' : 'deliverable';
    nodes.push({ id: x.id, type, name: x.name, kind: x.kind, memo: (x.notes || []).slice(0, 2) });
  }
  let k = 0;
  for (const f of p.flows || []) {
    const date = f.date || f.originalDate;
    if (f.kind === 'work' && f.label && date) {
      const tid = `v1-task-${++k}`;
      nodes.push({ id: tid, type: 'task', name: f.label, date });
      links.push({ from: f.from, to: tid }, { from: tid, to: f.to });
    } else links.push({ from: f.from, to: f.to, label: (f.label || '').slice(0, 8) });
  }
  if (p.goal) nodes.push({ id: 'goal', type: 'goal', name: p.goal.text || '최종 목표', date: p.goal.due });
  const hasOut = new Set(links.map(l => l.from));
  if (p.goal) for (const n of nodes) if (n.type !== 'goal' && n.type !== 'person' && !hasOut.has(n.id)) links.push({ from: n.id, to: 'goal' });
  return { title: p.title, today: p.today, goal: p.goal, nodes, links, commits: [] };
}

// ---- dates ----
const toUTC = iso => new Date(iso + 'T00:00:00Z');
export const weekday = iso => WEEKDAYS[toUTC(iso).getUTCDay()];
const md = iso => { const d = toUTC(iso); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };
export const addDays = (iso, n) => new Date(toUTC(iso).getTime() + n * 864e5).toISOString().slice(0, 10);

// "10/14 (수)", "10/14–10/15", "10/14 (수) 15:00"
export function formatDate(d) {
  if (!d) return '';
  const base = d.end ? `${md(d.start)}–${md(d.end)}` : `${md(d.start)} (${weekday(d.start)})`;
  return d.part ? `${base} ${d.part}` : base;
}
export const formatDay = iso => `${md(iso)} (${weekday(iso)})`;

export function dateKey(d) {
  if (!d) return null;
  const day = toUTC(d.start).getTime() / 864e5;
  const m = d.part && /(\d{1,2}):(\d{2})/.exec(d.part);
  if (m) return day + (Number(m[1]) * 60 + Number(m[2])) / 1440;
  const p = d.part ? PART_ORDER.findIndex(x => d.part.startsWith(x)) : -1;
  return day + (p < 0 ? 0 : (p + 1) / 10);
}

// Reading-order numbers for events and tasks (the goal is an event too and comes last). Sorted by date,
// then by position in the flow; items with the same name on the same day (one request sent to three
// people) share a number.
export function numberSteps(plan, rankOf = () => 0) {
  const steps = plan.nodes.filter(n => n.type === 'event' || n.type === 'task' || n.type === 'goal');
  const keyOf = n => `${n.name}|${n.date?.start || ''}`;
  // a step without a date takes the date of its latest dated predecessor, so it is numbered in flow order
  const byId = new Map(plan.nodes.map(n => [n.id, n]));
  const preds = new Map(plan.nodes.map(n => [n.id, []]));
  for (const l of plan.links) preds.get(l.to)?.push(l.from);
  const memo = new Map();
  const inherit = (id, seen = new Set()) => {
    if (memo.has(id)) return memo.get(id);
    if (seen.has(id)) return -Infinity;
    seen.add(id);
    let best = -Infinity;
    for (const p of preds.get(id) || []) { const n = byId.get(p); const d = n?.date ? toUTC(n.date.start).getTime() / 864e5 : inherit(p, seen); best = Math.max(best, d); }
    memo.set(id, best);
    return best;
  };
  const day = n => { if (n.date) return toUTC(n.date.start).getTime() / 864e5; const d = inherit(n.id); return d === -Infinity ? Infinity : d + 0.5; };
  steps.sort((a, b) => (a.type === 'goal') - (b.type === 'goal') || day(a) - day(b) || rankOf(a.id) - rankOf(b.id) || (dateKey(a.date) ?? 0) - (dateKey(b.date) ?? 0));
  const out = new Map(), byKey = new Map();
  let k = 0;
  for (const n of steps) {
    const key = keyOf(n);
    if (byKey.has(key)) { out.set(n.id, byKey.get(key)); continue; }
    out.set(n.id, ++k);
    byKey.set(key, k);
  }
  return out;
}

// Key schedule under the diagram: only the days that have events or tasks (and the goal day),
// in date order, each listing its numbered steps.
export function deriveCalendar(plan, numbers, today = plan.today) {
  const steps = plan.nodes.filter(n => (n.type === 'event' || n.type === 'task' || n.type === 'goal') && n.date && n.suggest !== 'add');
  if (!steps.length) return null;
  const days = new Map();
  // the goal is one cell even when it is a range ("12월 예정"): its first day, labelled with the range
  const goalLabel = new Map();
  for (const n of steps) {
    let d = n.date.start;
    const end = n.type === 'goal' ? d : n.date.end || d;
    if (n.type === 'goal' && n.date.end && n.date.end !== d) goalLabel.set(d, plan.goal?.dueText || `${md(d)} – ${md(n.date.end)}`);
    for (let i = 0; d <= end && i < 31; i++, d = addDays(d, 1)) {
      if (!days.has(d)) days.set(d, []);
      const arr = days.get(d);
      const num = numbers.get(n.id);
      if (!arr.some(x => x.num === num && x.name === n.name)) arr.push({ id: n.id, ids: [n.id], num, name: n.name, done: !!n.done, goal: n.type === 'goal', time: n.date.part || '' });
      else arr.find(x => x.num === num && x.name === n.name).ids.push(n.id);
    }
  }
  const list = [...days.keys()].sort().map(d => {
    const items = days.get(d).sort((a, b) => a.num - b.num);
    const nums = [...new Set(items.map(x => x.num).filter(Boolean))];
    const written = (plan.days || []).find(x => x.date === d)?.summary;
    const summary = written || items.map(x => x.name).join(', ');
    return { date: d, label: goalLabel.get(d) || formatDay(d), items, nums, summary, written: !!written, text: nums.length ? `${summary} (${nums.join(', ')})` : summary, today: d === today, goal: items.some(x => x.goal), done: items.length > 0 && items.every(x => x.done) };
  });
  return { days: list };
}

// Face to use for a person: explicit choice, else a stable default by kind and order.
// The same person may appear more than once (a new plan from a commit point); same name, same face.
// A lab member (by name) gets their portrait. "나" is whoever the user said they are in the chat: the AI
// names the self node with that name, and only then is it a portrait; unnamed, it stays a cartoon face.
export function assignFaces(plan) {
  const people = plan.nodes.filter(n => n.type === 'person');
  const byName = new Map();
  const taken = new Set(people.map(p => p.face).filter(Boolean));
  const pool = FACES.map(f => f.id).filter(id => !taken.has(id));
  const pick = pref => { const i = pool.indexOf(pref); return i >= 0 ? pool.splice(i, 1)[0] : null; };
  const out = new Map();
  for (const p of people) {
    if (byName.has(p.name)) { out.set(p.id, byName.get(p.name)); continue; }
    const lab = findLabMemberIn(p.name);  // the name as written on the board, with a description or a label
    if (lab) { const id = `lab:${lab.file}`; byName.set(p.name, id); out.set(p.id, id); continue; }
    let face = p.face;
    if (!face) {
      const pref = p.kind === 'self' ? 'me' : p.kind === 'supervisor' ? 'supervisor' : p.kind === 'expert' ? (pool.includes('expert-a') ? 'expert-a' : 'expert-b') : null;
      face = (pref && pick(pref)) || pool.shift() || 'unknown-short-hair';
    }
    byName.set(p.name, face);
    out.set(p.id, face);
  }
  return out;
}

// Gather points: nodes every flow passes through on its way to the goal ("모든 정보가 모이는 노드").
// A node qualifies when removing it cuts the goal off from every starting node. The plan can be
// committed at such a node and continued from there. People, the goal and nodes without a goal are excluded.
export function gatherNodes(plan) {
  const goal = plan.nodes.find(n => n.type === 'goal');
  if (!goal) return new Set();
  const live = plan.links.filter(l => l.suggest !== 'remove');
  const out = new Map(plan.nodes.map(n => [n.id, []]));
  const hasIn = new Set();
  for (const l of live) { out.get(l.from)?.push(l.to); hasIn.add(l.to); }
  const sources = plan.nodes.filter(n => !hasIn.has(n.id)).map(n => n.id);
  const reaches = skip => {
    const seen = new Set(sources.filter(id => id !== skip)), st = [...seen];
    while (st.length) { const x = st.pop(); if (x === goal.id) return true; for (const y of out.get(x) || []) if (y !== skip && !seen.has(y)) { seen.add(y); st.push(y); } }
    return false;
  };
  if (!reaches(null)) return new Set();
  const res = new Set();
  for (const n of plan.nodes) if (n.type !== 'person' && n.type !== 'goal' && n.suggest !== 'add' && hasIn.has(n.id) && !reaches(n.id)) res.add(n.id);
  return res;
}

// Apply every blue recommendation: suggested nodes and links become normal, removals disappear.
export function acceptSuggestions(plan) {
  const p = structuredClone(plan);
  const inserted = p.nodes.filter(n => n.suggest === 'add').map(n => n.id);
  for (const n of p.nodes) n.suggest = null;
  p.links = p.links.filter(l => l.suggest !== 'remove').map(l => ({ ...l, suggest: null }));
  return dropBypassed(p, inserted);
}

// When a suggested step X is accepted between A and B (A -> X -> B), the direct link A -> B it replaces goes.
export function dropBypassed(plan, insertedIds) {
  if (!insertedIds.length) return plan;
  const ins = new Set(insertedIds);
  const drop = new Set();
  for (const x of ins) {
    const from = plan.links.filter(l => l.to === x).map(l => l.from);
    const to = plan.links.filter(l => l.from === x).map(l => l.to);
    for (const l of plan.links) if (from.includes(l.from) && to.includes(l.to) && !ins.has(l.from) && !ins.has(l.to)) drop.add(l.id);
  }
  return drop.size ? { ...plan, links: plan.links.filter(l => !drop.has(l.id)) } : plan;
}

// Steps that were AI suggestions in the previous plan and are plain in the next one (accepted).
export function acceptedSince(prev, next) {
  if (!prev) return [];
  const was = new Set(prev.nodes.filter(n => n.suggest === 'add').map(n => n.id));
  return next.nodes.filter(n => was.has(n.id) && !n.suggest).map(n => n.id);
}
export const hasSuggestions = plan => plan.nodes.some(n => n.suggest) || plan.links.some(l => l.suggest);

// ---- progress against the calendar ----
// Items the user can tick done on the diagram: things to carry out, not people, ideas or questions. A goal is
// ticked too: on a board it is mostly a milestone on the way (2026-11-11, 윤준우: "CHI 2027 포스터 논문 쓰기" drawn as
// the goal could not be ticked and was left out of the to-do list), and whether it was reached has to be checked.
// A result (deliverable) is ticked too (2026-11-20, P18: "연구 제안서 완료할수있는 UI가 빠져있어"; the finished proposal stayed
// first in 먼저 할 일, 35 days overdue in red).
export const DONE_KINDS = new Set(['task', 'milestone', 'item', 'decision', 'event', 'goal', 'deliverable']);
// A time the user is away or busy with something outside the plan ("일본 여행, 작업 불가"): a constraint the plan
// works around, not work. It is never ticked, never on the to-do list or the key schedule (2026-11-11, 진태규's
// pilot: the trip stayed first on the to-do list and could not be ticked), and a delay does not run through it.
export const EXTERNAL_KINDS = new Set(['constraint']);
export const isExternal = n => EXTERNAL_KINDS.has(n?.kind || n?.type);
// kinds that are never work, whatever their date
const NOT_WORK = ['person', 'question', ...EXTERNAL_KINDS];
// How close an unfinished item is to its date (its end, or its one day), from the app's today:
// { level: 'overdue' | 'soon', days, badge: 'D+2' | 'D-Day' | 'D-3' } within SOON_DAYS before and any time after,
// else null. People and finished items have none.
export const SOON_DAYS = 3;
export function urgencyOf(node, today) {
  const due = node?.date?.end || node?.date?.start;
  if (!today || !/^\d{4}-\d{2}-\d{2}$/.test(due || '') || node.kind === 'person' || node.type === 'person' || node.done || node.data?.status === 'done') return null;
  const days = Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 864e5);
  if (days > SOON_DAYS) return null;
  return { level: days < 0 ? 'overdue' : 'soon', days, badge: days === 0 ? 'D-Day' : days > 0 ? `D-${days}` : `D+${-days}` };
}
// The order to do the unfinished work in (2026-11-08, 동혁: badges on every card near its date made everything
// look urgent at once, and did not say what comes first). The work with a date (and tasks without one, last):
// the earliest due first, past ones before all, and never before an unfinished step that leads into it. A goal
// without a date is on the list too, after the dated work (it is reached when what leads into it is done).
// -> [{ node, due, days, label, waits }]: days to the due date (negative: past), the label to show
// ("3일 지남", "D-Day", "D-2", or the date further off), waits: the name of an unfinished step it comes after.
// (The order is the PoC's, 2026-11-15: an item's effective date also counts the work after it; our P06 order by start
// day and its "work under way is now" were left out with it.)
const dated = n => !!(n?.date?.start || n?.date?.end);
const shortMD = iso => { const [, m, d] = String(iso).split('-').map(Number); return `${m}/${d}`; };
export function todoOrder(plan, today) {
  const nodes = plan?.nodes || [], order = new Map(nodes.map((n, i) => [n.id, i]));
  // the work's order also runs through a person a piece of work is handed to (handoverSteps)
  const flowSteps = [...(plan?.links || []), ...handoverSteps(plan)];
  // work to do: the kinds that are done, and anything else with a date (a dated hand-over the agent called a
  // "hypothesis" was left out, so the work after it looked free to start)
  const isWork = n => DONE_KINDS.has(n.kind || n.type) || (dated(n) && !NOT_WORK.includes(n.kind || n.type));
  const open = n => isWork(n) && !n.done && n.data?.status !== 'done';
  const dueOf = n => n.date?.end || n.date?.start || null;
  const startOf = n => n.date?.start || n.date?.end || null;
  // undated work is on the list too, in the order of the arrows (2026-11-25, the user: an undated result before a
  // deadline came after it; its place now comes from the dates after it, the "effective" date below)
  // 계획 순서 (2026-11-25, the user): schedule items, tasks, results, decisions, also undated or still to be confirmed
  // (an undated schedule item is one whose date must be settled); never a memo, a question, an idea or a hypothesis,
  // even with a date; not an undated "item" (a thing, often one that already exists, like an earlier system)
  const MEMO = new Set(['note', 'memo', 'idea', 'hypothesis', 'question', 'constraint']);
  const items = nodes.filter(n => open(n) && !MEMO.has(n.kind || n.type) && (dueOf(n) || ['task', 'goal', 'deliverable', 'decision', 'milestone', 'event'].includes(n.kind || n.type)));
  const ids = new Set(items.map(n => n.id)), byId = new Map(nodes.map(n => [n.id, n]));
  const before = new Map(items.map(n => [n.id, flowSteps.filter(l => l.to === n.id && ids.has(l.from) && l.from !== n.id).map(l => l.from)]));
  const days = due => (today && due ? Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 864e5) : null);
  // What else decides the order besides an item's own date (2026-11-14, 동혁: by date alone the list was flat):
  // - how much waits on it: the unfinished items reached by the arrows from it, and the people other than its own
  //   who do them (a hand-over: someone cannot start until it is done);
  // - its slack: the work after it has dates too, one day a step at the least, so an item is due by the earliest
  //   of its own date and each later date less the steps to it ("effective" date, the tighter one shown as why).
  const owners = new Map(), people = new Map(nodes.filter(n => (n.kind || n.type) === 'person').map(n => [n.id, n.name]));
  // who does a piece of work: a line from the person to it (a line from the work to a person is a hand-over to them)
  for (const l of plan.links || []) { const [p, w] = people.has(l.from) ? [l.from, l.to] : []; if (p && !people.has(w)) owners.set(w, [...(owners.get(w) || []), people.get(p)]); }
  const unfinished = new Set(nodes.filter(n => !n.done && n.data?.status !== 'done' && !people.has(n.id) && !isExternal(n)).map(n => n.id));
  const after = new Map(nodes.map(n => [n.id, flowSteps.filter(l => l.from === n.id && unfinished.has(l.to) && !people.has(l.to)).map(l => l.to)]));
  const reach = new Map();
  for (const n of items) {
    const steps = new Map([[n.id, 0]]), queue = [n.id];
    while (queue.length) { const id = queue.shift(); for (const next of after.get(id) || []) if (!steps.has(next)) { steps.set(next, steps.get(id) + 1); queue.push(next); } }
    steps.delete(n.id);
    const own = new Set(owners.get(n.id) || []);
    // a hand-over: the people who do the work right after it (not anyone further on, nor who reviews an event:
    // 김하늘 교수님, joined to the pre-demo, was "waiting" on every item before it)
    const waiting = [...new Set((after.get(n.id) || []).filter(id => DONE_KINDS.has(byId.get(id)?.kind || byId.get(id)?.type) && (byId.get(id)?.kind || byId.get(id)?.type) === 'task').flatMap(id => owners.get(id) || []))].filter(p => !own.has(p));
    let effective = dueOf(n), by = null;
    for (const [id, k] of steps) { const d = dueOf(byId.get(id)); if (!d) continue; const latest = new Date(Date.parse(`${d}T00:00:00Z`) - k * 864e5).toISOString().slice(0, 10); if (!effective || latest < effective) { effective = latest; by = byId.get(id); } }
    reach.set(n.id, { count: steps.size, waiting, effective, by, mine: own.has('나') });
  }
  const key = n => { const r = reach.get(n.id); return [days(dueOf(n)) !== null && days(dueOf(n)) < 0 ? 0 : 1, r.effective || '9999', -r.count, r.waiting.length ? 0 : 1, r.mine ? 0 : 1, order.get(n.id)]; };
  const cmp = (a, b) => { const ka = key(a), kb = key(b); for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1; return 0; };
  // why it stands where it does, in a few words
  const why = n => {
    const r = reach.get(n.id), parts = [];
    if (r.by && r.effective !== dueOf(n)) { const [, m, dd] = r.effective.split('-').map(Number); parts.push(`'${r.by.name}'에 맞추려면 ${m}/${dd}까지`); }
    if (r.waiting.length) parts.push(`${r.waiting.join('·')} 기다림`);
    else if (r.count) parts.push(`뒤에 ${r.count}개`);
    return parts.filter(Boolean).slice(0, 2).join(', ');
  };
  const out = [], done = new Set();
  while (out.length < items.length) {
    const ready = items.filter(n => !done.has(n.id) && before.get(n.id).every(id => done.has(id)));
    // a loop in the links: the earliest of what is left goes on
    const pool = ready.length ? ready : items.filter(n => !done.has(n.id));
    const next = pool.sort(cmp)[0];
    done.add(next.id);
    const d = days(dueOf(next)), [, m, dd] = String(dueOf(next) || '').split('-').map(Number);
    const label = d === null ? '' : d < 0 ? `${-d}일 지남` : d === 0 ? 'D-Day' : d <= SOON_DAYS ? `D-${d}` : `${m}/${dd}`;
    out.push({ node: next, due: dueOf(next), days: d, label, waits: null, why: why(next) });
  }
  // an item waits for an unfinished step that leads into it (shown so the order is understood)
  for (const o of out) { const p = before.get(o.node.id).map(id => byId.get(id))[0]; o.waits = p ? p.name : null; }
  return out;
}
// Where the user stands on the board, like a token on a board game square (2026-11-08, 동혁): the to-do list's
// first item, the step just before it (passed: drawn gray) and the step just after it (coming: pale blue).
// People are no step (one person leads into much of the plan). drawn: the ids with a card on the drawing; the
// token goes on the first item that has one (a step with no card would leave the drawing without it).
// -> { now: id, steps: Map(id -> 0 now | 1 after | -1 before) } or null when nothing is left to do.
// Every piece of work that can be done now is marked, not only the first (2026-11-08, 동혁: 윤준우's own steps,
// which wait on nothing of 마동혁's, were not marked): work no unfinished work leads into, due within the next
// READY_DAYS days or already past. now: the first of them in the to-do order; nows: all of them.
export const READY_DAYS = 2;
export function todoFocus(plan, today, drawn = null) {
  const order = todoOrder(plan, today).filter(t => !drawn || drawn.has(t.node.id));
  const first = order[0];
  if (!first) return null;
  const ready = order.filter(t => !t.waits && t.days !== null && t.days <= READY_DAYS).map(t => t.node.id);
  const nows = new Set(ready.length ? ready : [first.node.id]);
  const byId = new Map((plan.nodes || []).map(n => [n.id, n]));
  const person = id => (byId.get(id)?.kind || byId.get(id)?.type) === 'person';
  const now = [...nows][0], steps = new Map([...nows].map(id => [id, 0]));
  // the steps before and after are work too: not a contents list or a note an arrow points at
  const work = id => { const n = byId.get(id), k = n?.kind || n?.type; return ['task', 'milestone', 'event', 'decision', 'goal'].includes(k) || (dated(n) && !NOT_WORK.includes(k)); };
  for (const l of plan.links || []) {
    if (!byId.has(l.from) || !byId.has(l.to) || person(l.from) || person(l.to) || l.from === l.to || !work(l.from) || !work(l.to)) continue;
    if (nows.has(l.from) && !steps.has(l.to)) steps.set(l.to, 1);
    if (nows.has(l.to) && !steps.has(l.from)) steps.set(l.from, -1);
  }
  return { now, nows, steps };
}
// What a delay reaches (2026-11-08, 동혁: the board should show the effect of a delay, which a plan written in
// a chat cannot): each unfinished item past its date, and from it along the arrows every unfinished item that
// waits on it, up to the next fixed deadline (a dated milestone or event, or the goal), where it stops. People
// are no way through. The plan has no durations, so this is what is caught up in the delay, not by how much.
// -> { late: Map(id -> days past), edges: Set('from>to'), ends: Set(id), reached: Set(id) } or null
// nowTime: the app's time of day ('14:49'): an item due today is late once its time ('09:30', or a range's end) is past
export function delayImpact(plan, today, nowTime = null) {
  if (!today) return null;
  const nodes = plan?.nodes || [], byId = new Map(nodes.map(n => [n.id, n]));
  const kind = n => n?.kind || n?.type;
  const open = n => n && !n.done && n.data?.status !== 'done';
  const days = due => Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 864e5);
  // (an item with a date is work too, whatever kind the agent gave it: "hypothesis" on a dated hand-over left it out)
  const work = n => ['task', 'milestone', 'event'].includes(kind(n)) || (dated(n) && !['goal', ...NOT_WORK].includes(kind(n))), ok = id => work(byId.get(id)) || kind(byId.get(id)) === 'goal';
  const late = new Map();
  for (const n of nodes) {
    const due = n.date?.end || n.date?.start;
    if (!work(n) || !open(n) || !/^\d{4}-\d{2}-\d{2}$/.test(due || '')) continue;
    const at = String(n.date?.part || n.date?.label || '').match(/\d{1,2}:\d{2}(?!.*\d{1,2}:\d{2})/)?.[0]?.padStart(5, '0');
    if (days(due) < 0 || (days(due) === 0 && nowTime && at && at < nowTime)) late.set(n.id, -days(due));
  }
  if (!late.size) return null;
  // it runs only through work done at some time (tasks, milestones, events) into the goal: not through people,
  // and not through notes, outputs or a table of contents an arrow points at (2026-11-08: a paper's chapter list
  // was colored as if the delay reached it)
  const next = new Map();
  // also through a person the work is handed to (handoverSteps)
  for (const l of [...(plan.links || []), ...handoverSteps(plan)]) {
    if (!byId.has(l.from) || !byId.has(l.to) || !work(byId.get(l.from)) || !ok(l.to)) continue;
    next.set(l.from, [...(next.get(l.from) || []), l.to]);
  }
  const deadline = n => kind(n) === 'goal' || (['milestone', 'event'].includes(kind(n)) && !!n.date?.start);
  // depth: 0 on every late item (each is itself late, deepest), then the steps from the nearest late item for
  // the work it reaches, so the drawing fades it along the arrows (2026-11-08, 동혁: with the clock past every
  // date, late items further on came out pale as if only reached)
  const depth = new Map([...late.keys()].map(id => [id, 0]));
  const edges = new Set(), ends = new Set(), reached = new Set();
  const queue = [...depth.keys()];
  while (queue.length) {
    const id = queue.shift();
    if (ends.has(id)) continue;
    for (const to of next.get(id) || []) {
      const n = byId.get(to);
      if (!open(n)) continue;
      edges.add(`${id}>${to}`);
      if (depth.has(to)) continue;
      depth.set(to, depth.get(id) + 1);
      if (deadline(n)) ends.add(to); else if (!late.has(to)) reached.add(to);
      queue.push(to);
    }
  }
  return { late, edges, ends, reached, depth };
}
// The day marked "오늘": the real date, unless the user fixed "today" in the conversation.
export function refToday(plan, realToday) {
  return plan.liveToday === false && plan.today ? plan.today : realToday || plan.today || null;
}
// Nodes whose part of the flow is behind us: finished steps, and deliverables whose every input (the steps that
// make them, or the finished results they are put together from) is finished. Drawn faint.
// People are faded per canvas by the layout: on a canvas where everything they lead into is finished
// (2026-10-23, 동혁: only people and results left dark when all is done looked odd; a person with work still
// ahead on that canvas stays clear, which was the reason for the 2026-10-20 rule).
export function finishedNodes(plan) {
  const byId = new Map(plan.nodes.map(n => [n.id, n]));
  const out = new Set(plan.nodes.filter(n => n.done && (n.type === 'task' || n.type === 'event')).map(n => n.id));
  const ins = id => plan.links.filter(l => l.to === id && l.suggest !== 'add').map(l => byId.get(l.from)).filter(Boolean);
  for (let changed = true; changed;) {
    changed = false;
    for (const n of plan.nodes) if (n.type === 'deliverable' && !out.has(n.id)) {
      const inputs = ins(n.id).filter(m => m.type !== 'person');
      if (inputs.length && inputs.every(m => out.has(m.id))) { out.add(n.id); changed = true; }
    }
  }
  return out;
}

// ---- proposals awaiting confirmation ----
// What a proposed plan adds to the confirmed one. A node is new when its id is not in the base and it does not
// replace a base node of the same type and name that left the proposal (a step whose date alone moved is not
// new); a link is new when no base link joins the same two nodes.
export function planDiff(base, next) {
  const nodes = new Set(), links = new Set();
  if (!next) return { nodes, links };
  const baseIds = new Set((base?.nodes || []).map(n => n.id));
  const nextIds = new Set(next.nodes.map(n => n.id));
  // a renamed id still counts as the same step, but only against a base node that is gone from the proposal
  const gone = new Map();
  for (const n of base?.nodes || []) if (!nextIds.has(n.id)) { const k = `${n.type}|${n.name}`; if (!gone.has(k)) gone.set(k, []); gone.get(k).push(n.id); }
  const toBase = new Map();
  for (const n of next.nodes) {
    const k = `${n.type}|${n.name}`;
    if (baseIds.has(n.id)) toBase.set(n.id, n.id);
    else if (gone.get(k)?.length) toBase.set(n.id, gone.get(k).shift());
    else nodes.add(n.id);
  }
  const baseLinks = new Set((base?.links || []).map(l => `${l.from}>${l.to}`));
  for (const l of next.links) if (!baseLinks.has(`${toBase.get(l.from) ?? '?'}>${toBase.get(l.to) ?? '?'}`)) links.add(l.id);
  return { nodes, links };
}

// "1, 2, 3, 5, 7, 8" -> "1–3, 5, 7–8"
export function numRanges(nums) {
  const s = [...new Set(nums.filter(Boolean))].sort((a, b) => a - b), out = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(j > i ? `${s[i]}–${s[j]}` : `${s[i]}`);
    i = j;
  }
  return out.join(', ');
}

// Cells of the key schedule. When the days fit (capacity = how many cells the screen width holds), one cell
// per day. A long plan is shown by phase instead: the AI's phases (similar work over adjacent dates), or, for a
// plan without them, days cut into runs at the widest gaps between dates. The goal day keeps its own cell.
// Each cell carries the ids of its steps (for highlighting them on the diagram).
// A cell's text within budget characters, so it never runs past the cell: the items'
// short labels in order while they fit, then how many more ("외 3건").
export function fitLabels(labels, budget = 24) {
  // a range is on the schedule by its start and its deadline ("… 시작", "… 마감"); in one cell with both, it is named once
  const all = labels.filter(Boolean), END = / (시작|마감)$/;
  const unique = [...new Set(all.map(l => { const m = END.exec(l), base = m ? l.slice(0, -m[0].length) : l; return m && all.includes(`${base} 시작`) && all.includes(`${base} 마감`) ? base : l; }))];
  const more = n => (n ? ` 외 ${n}건` : '');
  for (let shown = unique.length; shown > 0; shown--) {
    const text = unique.slice(0, shown).join(', ') + more(unique.length - shown);
    if (text.length <= budget) return text;
  }
  // Even one label is too long: it is cut at a word, without an ellipsis, keeping "시작"/"마감" at its end.
  const first = unique[0] || '', tail = END.exec(first)?.[0] || '', head = tail ? first.slice(0, -tail.length) : first;
  const room = budget - more(unique.length - 1).length - tail.length;
  const cut = head.slice(0, room), word = cut.lastIndexOf(' ');
  return (word > room / 2 ? cut.slice(0, word) : cut) + tail + more(unique.length - 1);
}
const labelsOf = items => (items.some(item => item.label) ? items.map(item => item.label || item.name) : null);
export function scheduleCells(plan, days, capacity = Infinity, budget = 24) {
  const dayCell = d => ({ key: d.date, kind: 'day', label: d.label, name: '', body: labelsOf(d.items) ? fitLabels(labelsOf(d.items), budget) : d.summary, nums: d.nums, text: d.text, steps: d.items.flatMap(x => x.ids || [x.id]), goal: d.goal, done: d.done });
  if (days.length <= capacity) return days.map(dayCell);
  const goalDays = days.filter(d => d.goal), work = days.filter(d => !d.goal);
  const slots = Math.max(2, capacity - goalDays.length);
  const shortDay = iso => md(iso);
  const span = (a, b) => (a === b ? formatDay(a) : `${shortDay(a)} – ${shortDay(b)}`);
  const stepDays = new Map();
  for (const d of work) for (const it of d.items) for (const id of it.ids || [it.id]) { if (!stepDays.has(id)) stepDays.set(id, []); stepDays.get(id).push(d); }
  // body: the phase's summary, or for a run of days their written summaries in order (names where none was written)
  const groupCell = (key, name, ds, ids, summary = '') => {
    const items = ds.flatMap(d => d.items).filter(it => (it.ids || [it.id]).some(id => ids.has(id)));
    const nums = items.map(x => x.num);
    const names = [...new Set(items.map(x => x.name))];
    const dates = ds.map(d => d.date).sort();
    const labels = labelsOf(items);
    return { key, kind: 'phase', multi: dates.length > 1, label: span(dates[0], dates.at(-1)), name, body: summary || (name ? '' : labels ? fitLabels(labels, budget) : ds.map(d => d.summary).join(', ')), nums: [...new Set(nums.filter(Boolean))].sort((a, b) => a - b), text: `${name ? '' : names.join(', ')}${nums.length ? `${name ? '' : ' '}(${numRanges(nums)})` : ''}`.trim(), names, steps: [...ids], goal: false, done: items.length > 0 && items.every(x => x.done) };
  };
  let cells = [];
  const phases = (plan.phases || []).filter(ph => ph.steps.some(id => stepDays.has(id)));
  if (phases.length >= 2) {
    const placed = new Set(phases.flatMap(ph => ph.steps));
    const groups = phases.map(ph => ({ name: ph.name, summary: ph.summary || '', ids: new Set(ph.steps.filter(id => stepDays.has(id))) }));
    // a dated step the AI left out goes to the phase whose dates are nearest
    const range = g => { const ds = [...g.ids].flatMap(id => stepDays.get(id).map(d => d.date)).sort(); return [ds[0], ds.at(-1)]; };
    for (const id of stepDays.keys()) {
      if (placed.has(id)) continue;
      const day = stepDays.get(id)[0].date;
      const dist = g => { const [a, b] = range(g); return day < a ? daysBetween(day, a) : day > b ? daysBetween(b, day) : 0; };
      groups.reduce((best, g) => (dist(g) < dist(best) ? g : best)).ids.add(id);
    }
    cells = groups.map((g, i) => {
      const ds = work.filter(d => d.items.some(it => (it.ids || [it.id]).some(id => g.ids.has(id))));
      return { ...groupCell(`phase-${i}`, g.name, ds, g.ids, g.summary), start: range(g)[0] };
    }).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  } else {
    // no phases: cut the run of days at the widest gaps
    const gaps = work.slice(1).map((d, i) => ({ i: i + 1, gap: daysBetween(work[i].date, d.date) }));
    const cuts = gaps.sort((a, b) => b.gap - a.gap || a.i - b.i).slice(0, Math.min(slots, work.length) - 1).map(g => g.i).sort((a, b) => a - b);
    let from = 0;
    for (const c of [...cuts, work.length]) {
      const ds = work.slice(from, c);
      if (ds.length) cells.push(groupCell(`run-${from}`, '', ds, new Set(ds.flatMap(d => d.items.flatMap(it => it.ids || [it.id])))));
      from = c;
    }
  }
  return [...cells, ...goalDays.map(dayCell)];
}
const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 864e5);

// Apply the AI's edit (only what changed) to a plan; the result is normalised like a whole plan.
export function applyEdit(plan, e) {
  const p = structuredClone(plan);
  if (!e) return p;
  if (e.title != null) p.title = e.title;
  if (e.today != null) p.today = e.today;
  if (e.goal) p.goal = e.goal;
  const gone = new Set(e.removeNodes || []);
  p.nodes = p.nodes.filter(n => !gone.has(n.id));
  p.links = p.links.filter(l => !gone.has(l.from) && !gone.has(l.to));
  for (const n of e.upsertNodes || []) {
    const i = p.nodes.findIndex(x => x.id === n.id);
    if (i >= 0) p.nodes[i] = { ...p.nodes[i], ...n }; else p.nodes.push(n);
  }
  const mark = (ids, v) => { for (const id of ids || []) { const n = p.nodes.find(x => x.id === id); if (n) n.done = v; } };
  mark(e.setDone, true);
  mark(e.setUndone, false);
  const dropLinks = new Set(e.removeLinks || []);
  p.links = p.links.filter(l => !dropLinks.has(l.id) && !dropLinks.has(`${l.from}>${l.to}`));
  for (const l of e.upsertLinks || []) {
    const i = p.links.findIndex(x => x.id === l.id || (x.from === l.from && x.to === l.to));
    if (i >= 0) p.links[i] = { ...p.links[i], ...l }; else p.links.push(l);
  }
  if (Array.isArray(e.commits)) p.commits = e.commits;
  if (Array.isArray(e.phases)) p.phases = e.phases;
  if (Array.isArray(e.canvases)) p.canvases = e.canvases;
  // a day whose steps changed keeps its old summary only if the AI rewrote it (else the names are shown)
  const stepsOn = q => { const m = new Map(); for (const n of q.nodes) if ((n.type === 'task' || n.type === 'event' || n.type === 'goal') && n.date?.start) m.set(n.date.start, [...(m.get(n.date.start) || []), n.id].sort().join()); return m; };
  const before = stepsOn(plan), after = stepsOn(p), rewritten = new Set((e.upsertDays || []).map(d => d.date));
  const dropDays = new Set([...(e.removeDays || []), ...[...after.keys()].filter(d => before.get(d) !== after.get(d) && !rewritten.has(d))]);
  p.days = (p.days || []).filter(d => !dropDays.has(d.date));
  for (const d of e.upsertDays || []) {
    const i = p.days.findIndex(x => x.date === d.date);
    if (i >= 0) p.days[i] = d; else p.days.push(d);
  }
  return normalizePlan(p);
}

// Every date covered by a dated task, event or goal (a range counts each day, up to a month).
function stepDates(nodes) {
  const out = new Set();
  for (const n of nodes) {
    if (!(n.type === 'task' || n.type === 'event' || n.type === 'goal') || !n.date?.start) continue;
    let d = n.date.start;
    const end = n.type === 'goal' ? d : n.date.end || d;
    for (let i = 0; d <= end && i < 31; i++, d = addDays(d, 1)) out.add(d);
  }
  return out;
}
