// A larger raster plan is drawn as an overview (a map of the phases) plus one
// detail sheet per phase. Shared by the app, the share page and the server.
import { gapTexts } from './gaps.js';
import { isExternal } from './plan-model.js';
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
  for (const node of plan?.nodes || []) if (node.date?.start && !isExternal(node)) {
    if (!dates.has(node.date.start)) dates.set(node.date.start, []);
    dates.get(node.date.start).push({ id: node.id, name: node.name, label: node.scheduleLabel || scheduleLabel(node.name), done: !!node.done, goal: node.kind === 'goal' });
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
