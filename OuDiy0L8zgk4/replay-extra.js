// What the replay pages (the dashboard's /dashboard/P01/replay and a shared one, experiment/share/replay.js) add to a
// step since 2026-11-15 (사용자: everything the participant did should be in the replay): the items they had pressed
// on the drawing (their blanks and tags show), the sheet open, the "바뀜"/"새로" tags on the drawing, and the result
// document as they had it (experiment/replay.mjs puts these on each step).
import { renderDoc, el, budgetSummary } from './result-doc.js?v=mx2h00am';

// what the app in the frame is sent to draw this step (experiment/public/client.js)
export const stepMessage = (data, s) => ({
  type: 'exp-replay-step', boardId: data.board.id, messages: data.messages.slice(0, s.messages), plan: s.plan === null ? null : data.plans[s.plan], day: s.day,
  references: s.refs || [], sheet: s.sheet || 'overview', seen: s.seen === null || s.seen === undefined ? null : data.seens?.[s.seen] ?? null,
  ...(s.layout === null || s.layout === undefined || !data.layouts?.[s.layout] ? {} : { cardLayout: data.layouts[s.layout].cardLayout, positions: data.layouts[s.layout].positions }),
});

const BY = { skeleton: '처음 목차', ai: 'AI가 다시 만듦', user: '직접 고침', restore: '되돌림' };
const clock = at => (at ? new Date(at).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }) : '');
let picked = null;   // a page the facilitator opened in the panel: { doc, page }; otherwise the page the participant had open

// the result document beside the steps: hidden until the participant picked a kind; opens by itself on its own steps
export function drawDoc(data, s) {
  const box = document.getElementById('rp-doc');
  if (!box) return;
  const d = s.doc === null || s.doc === undefined ? null : data.docs?.[s.doc];
  box.hidden = !d;
  if (!d) return;
  if (s.kind === 'doc' || s.kind === 'doclook') box.open = true;
  const page = picked?.doc === s.doc ? picked.page : Math.min(s.docPage || 0, d.pages.length - 1);
  document.getElementById('rp-doc-head').textContent = `V${d.n} · ${d.label} · ${d.by === 'restore' ? `V${d.from}로 되돌림` : BY[d.by] || d.by} ${clock(d.at)}${s.docOld ? ' · 참여자가 예전 판을 보는 중' : ''}`;
  const tabs = document.getElementById('rp-doc-tabs');
  tabs.replaceChildren(...(d.pages.length > 1 ? d.pages.map((p, i) => {
    const b = el('button', p.name); b.type = 'button'; b.className = `${i === page ? 'on' : ''}${i === (s.docPage || 0) ? ' theirs' : ''}`;
    b.title = i === (s.docPage || 0) ? '참여자가 보던 페이지' : '';
    b.onclick = () => { picked = { doc: s.doc, page: i }; drawDoc(data, s); };
    return b;
  }) : []));
  const sheet = document.getElementById('rp-doc-page');
  sheet.replaceChildren(renderDoc(d.pages[page]?.markdown || '', { today: s.day }));   // the people's 집행액 as of that day
  budgetSummary(sheet);   // a budget: its summary on top, as the participant saw it
}
// a new step: the panel follows the participant again
export const resetDocPick = () => { picked = null; };
