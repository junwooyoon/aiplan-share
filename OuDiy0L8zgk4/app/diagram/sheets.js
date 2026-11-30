// A larger raster plan is drawn as an overview (a map of the phases) plus one
// detail sheet per phase. Shared by the app, the share page and the server.
import { gapTexts } from './gaps.js?v=mx2itrg8';
import { isExternal } from './plan-model.js?v=mx2itrg8';
export const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥'];
const md = iso => { const [, m, d] = String(iso).split('-'); return m && d ? `${Number(m)}/${Number(d)}` : String(iso); };
// The app numbers sheets itself; a number the agent put in front of a title is dropped.
export const sheetTitle = title => String(title || '').replace(/^\s*(?:[①-⑳]|\(\d{1,2}\)|\d{1,2}[.)])\s*/, '').trim() || String(title || '');
export const periodLabel = p => (p ? (p.start === p.end ? md(p.start) : `${md(p.start)}~${md(p.end)}`) : '');
// Dates written into a drawing always carry the weekday: 11/6(목), 11/4(화)~11/7(금).
const WEEKDAYS = '일월화수목금토';
export const weekdayOf = (year, month, day) => WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
export const dayLabel = iso => { const [y, m, d] = String(iso).split('-').map(Number); return y && m && d ? `${m}/${d}(${weekdayOf(y, m, d)})` : String(iso); };
// Weeks (Monday first) around a day, for agents to look weekdays up instead of working them out:
// ['2026년 11/2(월) 11/3(화) … 11/8(일)', …]. Each week is labelled with the year it starts in.
export function calendarWeeks(todayIso, { weeksBefore = 1, weeksAfter = 12 } = {}) {
  const [y, m, d] = String(todayIso || '').split('-').map(Number);
  if (!y || !m || !d) return [];
  const today = Date.UTC(y, m - 1, d), DAY = 86400000;
  const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY;
  const weeks = [];
  for (let w = -weeksBefore; w <= weeksAfter; w++) {
    const days = Array.from({ length: 7 }, (_, i) => new Date(monday + (w * 7 + i) * DAY));
    weeks.push(`${days[0].getUTCFullYear()}년 ${days.map(t => `${t.getUTCMonth() + 1}/${t.getUTCDate()}(${WEEKDAYS[t.getUTCDay()]})`).join(' ')}`);
  }
  return weeks;
}
export const imagePeriodLabel = p => (p ? (p.start === p.end ? dayLabel(p.start) : `${dayLabel(p.start)}~${dayLabel(p.end)}`) : '');

// Viewable sheets of a plan, overview first. Sheets without an image are left out.
export function planSheets(plan) {
  if (!plan?.image) return [];
  return [{ id: 'overview', label: '큰 그림', image: plan.image, nodeIds: null },
    ...(plan.sheets || []).map((sheet, i) => ({ id: sheet.id, number: CIRCLED[i], label: `${CIRCLED[i]} ${sheetTitle(sheet.title)}`, period: periodLabel(sheet.period), image: sheet.image, nodeIds: sheet.nodeIds })).filter(sheet => sheet.image)];
}

// Which drawing a plan shows: its overview and detail sheet images. The chat
// message that brought a drawing keeps this key to be found again.
export const diagramKey = plan => (plan?.image ? [plan.image, ...(plan.sheets || []).map(sheet => sheet.image)].map(image => image?.id || '').join(',') : null);

// A name without a written schedule summary (plans drawn before there was one): its
// parenthetical asides and later steps are dropped.
export const scheduleLabel = name => String(name || '').replace(/\s*\([^)]*\)/g, '').split(/\s*(?:→|->)\s*/)[0].trim() || String(name || '');
// The key schedule the application draws below a raster image, from the plan's dates.
export function rasterCalendarDays(plan) {
  const dates = new Map();
  // an outside schedule (a trip, another job) is not one of the plan's dates (2026-11-11)
  // A range is on its first day and on its deadline, and a date with only a deadline ("~12/2") on that deadline
  // (2026-11-13, P06: only the start was shown, so a deadline moved to 11/20 left the schedule as it was, and
  // '발표 자료 수정 ~12/2' or '초안 ~11/24' were not on it at all).
  const put = (day, item) => { if (!dates.has(day)) dates.set(day, []); dates.get(day).push(item); };
  for (const node of plan?.nodes || []) {
    const start = node.date?.start, end = node.date?.end;
    if (!(start || end) || isExternal(node)) continue;
    const item = (word = '') => ({ id: node.id, name: `${node.name}${word}`, label: `${node.scheduleLabel || scheduleLabel(node.name)}${word}`, done: !!node.done, goal: node.kind === 'goal' && word !== ' 시작' });
    if (start && end && end > start) { put(start, item(' 시작')); put(end, item(' 마감')); }
    else if (start) put(start, item());
    else put(end, item(' 마감'));
  }
  return [...dates].sort((a, b) => a[0].localeCompare(b[0])).map(([date, items]) => ({ date, label: md(date), items, nums: [], summary: items.map(item => item.name).join(', '), text: items.map(item => item.name).join(', '), goal: items.some(item => item.goal), done: items.every(item => item.done) }));
}

// Detail sheets act as the schedule's phases, so a phase cell opens its sheet.
export const sheetPhases = plan => (plan?.sheets || []).map((sheet, i) => ({ name: `${CIRCLED[i]} ${sheetTitle(sheet.title)}`, summary: periodLabel(sheet.period), steps: sheet.nodeIds, sheetId: sheet.id }));

// The texts the application itself puts on a sheet's drawing (the numbered regions on the overview, the
// header of a detail sheet), as the drawing was asked for them. With the sheet's own texts (and the copies
// an edit kept), these are what the app writes when it draws the sheet from its scene.
// A drawing made since the blanks were part of the drawing (image.gapTexts) also writes its items' blanks.
export function sheetRequiredTexts(plan, sheetId, image = null) {
  const blanks = image?.gapTexts ? gapTexts(plan, (image.textManifest || []).filter(t => t.nodeId).map(t => t.nodeId)) : [];
  return [...ownRequiredTexts(plan, sheetId), ...blanks];
}
function ownRequiredTexts(plan, sheetId) {
  const details = (plan?.sheets || []).map((sheet, i) => ({ ...sheet, index: i + 1 }));
  if (sheetId === 'overview') return details.flatMap(d => [{ id: `region-${d.id}`, text: `${CIRCLED[d.index - 1]} ${d.title}` }, ...(d.period ? [{ id: `region-${d.id}-period`, text: imagePeriodLabel(d.period) }] : [])]);
  const sheet = details.find(d => d.id === sheetId);
  return sheet ? [{ id: 'sheet-header', text: `${CIRCLED[sheet.index - 1]} ${sheet.title}` }, ...(sheet.period ? [{ id: 'sheet-period', text: imagePeriodLabel(sheet.period) }] : [])] : [];
}
export const sceneTexts = (plan, sheetId, image) => [...sheetRequiredTexts(plan, sheetId, image), ...(image?.textManifest || []), ...(image?.scene?.extraTexts || [])];

// The schedule below the drawing as equal stretches of time (2026-11-15, 동혁: cells only where dates were, one a
// day and the next eleven, did not show when the work bunched up or how long was left; and why cells were grouped
// as they were could not be said): from the week of today to the last date, cut into weeks (Monday first), or two
// weeks, or four, so that the cells fit; each lists what is due in it (an item over days by its last day). A week
// with nothing due stays, empty. Unfinished work past its date is a "지난 일" cell in front.
// -> { unit: '1주' | '2주' | '4주', cells: [{ key, kind: 'period', label, items: [{ id, label, done, goal }], steps, goal, done, late }] }
export function periodCells(plan, todayIso, capacity = 6) {
  const DAY = 86400000, utc = iso => { const [y, m, d] = String(iso || '').split('-').map(Number); return y && m && d ? Date.UTC(y, m - 1, d) : NaN; };
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const items = (plan?.nodes || []).filter(n => n.date?.start && !isExternal(n) && (n.kind || n.type) !== 'person')
    .map(n => ({ id: n.id, label: n.scheduleLabel || scheduleLabel(n.name), due: utc(n.date.end || n.date.start), date: md(n.date.end || n.date.start), done: !!n.done || n.data?.status === 'done', goal: (n.kind || n.type) === 'goal' }))
    .filter(it => Number.isFinite(it.due)).sort((a, b) => a.due - b.due || Number(b.goal) - Number(a.goal));
  const today = utc(todayIso);
  if (!items.length || !Number.isFinite(today)) return { unit: '1주', cells: [] };
  const monday = t => t - ((new Date(t).getUTCDay() + 6) % 7) * DAY;
  const start = monday(today), last = items.at(-1).due;
  // 지난 일: past its date and not done yet, wherever it falls (2026-11-15, 동혁); it is not listed in its week too
  const before = items.filter(it => it.due < today && !it.done), late = new Set(before);
  const room = Math.max(2, capacity - (before.length ? 1 : 0));
  const weeks = Math.max(1, Math.floor((last - start) / (7 * DAY)) + 1);
  const span = [1, 2, 4, 8, 13, 26].find(k => Math.ceil(weeks / k) <= room) || 52;
  const cell = (key, label, list, extra = {}) => ({ key, kind: 'period', label, items: list, steps: list.map(it => it.id), goal: list.some(it => it.goal), done: list.length > 0 && list.every(it => it.done), ...extra });
  const cells = before.length ? [cell('period-before', '지난 일', before, { late: true })] : [];
  for (let k = 0; k < Math.ceil(weeks / span); k++) {
    const from = start + k * span * 7 * DAY, to = from + (span * 7 - 1) * DAY;
    cells.push(cell(`period-${iso(from)}`, `${md(iso(from))} – ${md(iso(to))}`, items.filter(it => !late.has(it) && it.due >= from && it.due <= to), { from: iso(from), to: iso(to), now: today >= from && today <= to }));
  }
  return { unit: `${span}주`, cells };
}
