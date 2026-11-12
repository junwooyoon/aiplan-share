// Experiment add-on for the app page, loaded by app.js after it starts.
//  - On a participant's page (signed in as P00–P12): reports what the page shows about once a second
//    (board, sheet, visible part of the drawing, draft, picked items, chat scroll) and takes the
//    participant's virtual clock from the reply.
//  - On the dashboard's mirror (/?watch=P01, this Mac only): shows that participant's page read-only,
//    following what they report.
//  - On the dashboard's replay (/?replay=P01&board=…, this Mac only): draws a past session one step at a time,
//    as the replay page sends them.
// It touches the app only through the bridge app.js passes to start(); the app runs the same without it.
import { setClockOffset, clockOffset } from '../clock.js';

const $ = s => document.querySelector(s);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export async function start(app) {
  const params = new URLSearchParams(location.search), watch = params.get('watch');
  if (params.get('replay')) return replay(app, params.get('board'));
  if (watch) return mirror(app, watch.toUpperCase());
  let who = null;
  try { who = await (await fetch('/api/exp/whoami')).json(); } catch { return; }
  if (who?.participant) report(app);
}

// ---- participant's page ----
function snapshot(app) {
  const s = app.state, c = app.canvas, vp = app.viewport, msgs = $('#messages');
  const r = vp?.getBoundingClientRect(), v = c?.view;
  const rect = r && v && r.width ? { x: Math.round(-v.x / v.k), y: Math.round(-v.y / v.k), w: Math.round(r.width / v.k), h: Math.round(r.height / v.k) } : null;
  const room = msgs ? msgs.scrollHeight - msgs.clientHeight : 0;
  return {
    planId: s.current?.id || null, sheet: s.sheet || null, viewKey: s.viewKey || null, rect,
    draft: $('#input')?.value || '', references: (s.references || []).map(({ kind, id }) => ({ kind, id })),
    chatScroll: room > 0 ? Math.round((msgs.scrollTop / room) * 1000) / 1000 : 1, focused: document.hasFocus(),
  };
}
function report(app) {
  let last = null, lastAt = 0, busy = false;
  const tick = async () => {
    if (busy) return;
    const now = snapshot(app);
    if (same(now, last) && Date.now() - lastAt < 5000) return;
    busy = true;
    try {
      const r = await fetch('/api/exp/presence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(now) });
      const { offsetMs } = await r.json();
      last = now; lastAt = Date.now();
      // the facilitator moved this participant's clock: the board takes the new day at once
      if (Number.isFinite(offsetMs) && offsetMs !== clockOffset()) { setClockOffset(offsetMs); app.renderClockBadge(); app.clockMoved(); }
    } catch { /* offline for a moment */ } finally { busy = false; }
  };
  setInterval(tick, 1000); tick();
}

// ---- dashboard mirror ----
// the page shown to the facilitator: covered so nothing on it can be pressed, with a small note in the corner
function readOnlyPage() {
  document.documentElement.classList.add('exp-watch');
  const style = document.createElement('style');
  style.textContent = `
    .exp-watch #plan-select, .exp-watch #new-plan, .exp-watch #plan-menu-btn, .exp-watch #share-btn { pointer-events: none; }
    .exp-watch body::after { content: ''; position: fixed; inset: 0; z-index: 9998; }
    .exp-replay #jump-latest { display: none !important; }
    #exp-watch-note { position: fixed; right: 8px; bottom: 8px; z-index: 9999; font: 600 12px/1.4 'Pretendard Variable', sans-serif; background: rgba(20, 24, 33, .78); color: #fff; padding: 4px 9px; border-radius: 6px; pointer-events: none; }
    #exp-watch-note.off { background: rgba(180, 40, 40, .85); }`;
  document.head.appendChild(style);
  const note = Object.assign(document.createElement('div'), { id: 'exp-watch-note' });
  document.body.appendChild(note);
  const input = $('#input'); if (input) input.readOnly = true;
  return note;
}
function mirror(app, code) {
  const note = readOnlyPage();
  let busy = false;
  const tick = async () => {
    if (busy) return; busy = true;
    try {
      const p = await (await fetch(`/api/exp/p/${code}/presence`)).json();
      note.textContent = p.online ? `${code} 화면 · 읽기 전용${p.focused ? '' : ' · 다른 창 보는 중'}` : `${code} 접속 안 함${p.at ? ` · 마지막 ${new Date(p.at).toLocaleTimeString('ko-KR')}` : ''}`;
      note.classList.toggle('off', !p.online);
      await follow(app, p);
    } catch { /* the server restarts now and then */ } finally { busy = false; }
  };
  setInterval(tick, 700); tick();
}
async function follow(app, p) {
  const s = app.state;
  // the clock of the board the participant has open (each board keeps its own virtual day)
  if (Number.isFinite(p.offsetMs) && p.offsetMs !== clockOffset()) { setClockOffset(p.offsetMs); app.renderClockBadge(); app.clockMoved(); }
  // the board the participant has open, or (before their page reports) their latest board: never another participant's
  const planId = p.planId || p.boardId;
  if (!planId) { document.getElementById('exp-watch-note').textContent += ' · 보드 없음'; return; }
  if (planId !== s.current?.id) {
    try { await app.openPlan(planId); } catch { return; }
  }
  if (!s.current || s.current.id !== planId) return;
  if ((p.viewKey || null) !== (s.viewKey || null)) {
    if (p.viewKey) await app.showVersion(p.viewKey); else { s.viewKey = null; app.drawPlan({ refit: true }); }
  }
  if (p.sheet && p.sheet !== s.sheet) { s.sheet = p.sheet; app.drawPlan({ refit: true }); }
  const refs = p.references || [];
  if (!same(refs, (s.references || []).map(({ kind, id }) => ({ kind, id })))) { s.references = refs; app.renderReferences(); }
  const input = $('#input'); if (input && input.value !== (p.draft || '')) { input.value = p.draft || ''; input.dispatchEvent(new Event('input')); }
  const msgs = $('#messages');
  if (msgs && Number.isFinite(p.chatScroll)) { const want = Math.round(p.chatScroll * (msgs.scrollHeight - msgs.clientHeight)); if (Math.abs(msgs.scrollTop - want) > 4) msgs.scrollTop = want; }
  // the part of the drawing the participant sees, fitted into this smaller window
  const c = app.canvas, vp = app.viewport, r = vp?.getBoundingClientRect();
  if (p.rect && c && r?.width && p.rect.w > 0 && p.rect.h > 0) {
    const k = Math.min(r.width / p.rect.w, r.height / p.rect.h);
    const to = { k, x: (r.width - p.rect.w * k) / 2 - p.rect.x * k, y: (r.height - p.rect.h * k) / 2 - p.rect.y * k };
    const v = c.view;
    if (Math.abs(v.k - to.k) > v.k * 0.01 || Math.abs(v.x - to.x) > 2 || Math.abs(v.y - to.y) > 2) c.set(to);
  }
}

// ---- dashboard replay ----
// Inside /dashboard/P01/replay. The replay page sends one step at a time ({ messages, plan, day }): the chat as far
// as it had come, the drawing that was on the canvas with the ticks made by then, and the board's day. The app
// draws it as the participant saw it. Nothing here can change the records: the page is covered like the mirror,
// and every request that is not a read is refused.
async function replay(app, boardId) {
  const note = readOnlyPage(), origin = location.origin;
  document.documentElement.classList.add('exp-replay');
  note.textContent = '재연 · 읽기 전용';
  const read = window.fetch.bind(window);
  window.fetch = (input, init) => (String(init?.method || input?.method || 'GET').toUpperCase() === 'GET' ? read(input, init) : Promise.reject(new Error('재연 화면에서는 기록을 바꿀 수 없습니다.')));
  try { await app.openPlan(boardId); } catch { /* told below */ }
  const base = app.state.current;
  if (!boardId || base?.id !== boardId) { note.textContent = '이 보드를 열 수 없습니다'; note.classList.add('off'); return; }
  const blank = { version: base.plan?.version || 5, title: '', nodes: [], links: [], notes: [] };   // before the first drawing
  const show = step => {
    const s = app.state;
    // a record no live update replaces: the app keeps whichever has the higher revision
    s.current = { ...base, plan: step.plan || blank, pending: null, drawing: null, runtime: null, messages: step.messages || [], revision: Number.MAX_SAFE_INTEGER, seen: null };
    s.viewKey = null; s.sheet = 'overview'; s.references = [];
    if (step.day) { setClockOffset(Date.parse(`${step.day}T12:00:00+09:00`) - Date.now()); app.renderClockBadge(); }
    app.renderMessages(); app.drawPlan({ refit: true });
    // the newest message in view: from its first line when it is taller than the chat
    const box = $('#messages'), last = box?.lastElementChild;
    if (last && last.offsetHeight > box.clientHeight) box.scrollTop = last.offsetTop - box.offsetTop; else if (box) box.scrollTop = box.scrollHeight;
  };
  window.addEventListener('message', e => { if (e.source === window.parent && e.data?.type === 'exp-replay-step' && e.data.boardId === boardId) show(e.data); });
  // the arrow keys page through the steps wherever the focus is
  document.addEventListener('keydown', e => {
    if (e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', ' '].includes(e.key)) return;
    e.preventDefault(); window.parent.postMessage({ type: 'exp-replay-key', key: e.key }, '*');
  }, true);
  // looking only: the wheel scrolls the chat and moves the drawing (pinch or Ctrl + wheel zooms), a drag moves the drawing
  const inside = (el, e) => { const r = el?.getBoundingClientRect(); return r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom ? r : null; };
  document.addEventListener('wheel', e => {
    const box = $('#messages');
    if (inside(box, e)) { box.scrollTop += e.deltaY; return; }
    const c = app.canvas, r = inside(app.viewport, e); if (!c || !r) return;
    e.preventDefault();
    const v = c.view;
    if (e.ctrlKey || e.metaKey) { const k = Math.min(8, Math.max(0.05, v.k * Math.exp(-e.deltaY * 0.01))), px = e.clientX - r.left, py = e.clientY - r.top; c.set({ k, x: px - (px - v.x) * k / v.k, y: py - (py - v.y) * k / v.k }); }
    else c.set({ k: v.k, x: v.x - e.deltaX, y: v.y - e.deltaY });
  }, { passive: false });
  let drag = null;
  document.addEventListener('pointerdown', e => { if (inside(app.viewport, e) && app.canvas) drag = { x: e.clientX, y: e.clientY }; });
  document.addEventListener('pointermove', e => { if (!drag || !app.canvas) return; const v = app.canvas.view; app.canvas.set({ k: v.k, x: v.x + e.clientX - drag.x, y: v.y + e.clientY - drag.y }); drag = { x: e.clientX, y: e.clientY }; });
  document.addEventListener('pointerup', () => { drag = null; });
  window.parent.postMessage({ type: 'exp-replay-ready', boardId }, '*');
}
