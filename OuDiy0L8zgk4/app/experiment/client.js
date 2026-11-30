// Experiment add-on for the app page, loaded by app.js after it starts.
//  - On a participant's page (signed in as P00–P24): reports what the page shows about once a second
//    (board, sheet, visible part of the drawing, draft, picked items, chat scroll) and takes the
//    participant's virtual clock from the reply.
//  - On the dashboard's mirror (/?watch=P01, this Mac only): shows that participant's page read-only,
//    following what they report.
//  - On the dashboard's replay (/?replay=P01&board=…, this Mac only): draws a past session one step at a time,
//    as the replay page sends them.
// It touches the app only through the bridge app.js passes to start(); the app runs the same without it.
import { setClockOffset, clockOffset } from '../clock.js?v=mx2itrg8';

const $ = s => document.querySelector(s);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export async function start(app) {
  const params = new URLSearchParams(location.search), watch = params.get('watch');
  if (params.get('replay')) return replay(app, params.get('board'));
  if (watch) { saveLines(app); return mirror(app, watch.toUpperCase()); }
  let who = null;
  try { who = await (await fetch('/api/exp/whoami')).json(); } catch { return; }
  if (who?.participant) { report(app); attachButton(); saveLines(app); }
}

// ---- each drawing saved with the lines the app draws over it (experiment/server.mjs /api/exp/lines) ----
// Once the lines over a new drawing have settled (its cards are found a little after it is published), the picture
// and the lines are put together in a canvas and sent; the server keeps the first copy it gets.
function saveLines(app) {
  const layer = $('#link-layer');
  if (!layer) return;
  const sent = new Set();
  let timer = null;
  const load = src => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = src; });
  const run = async () => {
    const rec = app.state.current, img = rec?.plan?.image, svgEl = layer.querySelector('svg');
    if (!rec?.id || !img?.id || !img.linksByApp || img.preview || app.state.viewKey || !svgEl || !img.width || !img.height) return;
    const key = `${rec.id}/${img.id}`;
    if (sent.has(key)) return;
    sent.add(key);
    try {
      const st = await (await fetch(`/api/exp/lines/${rec.id}/${img.id}`)).json();
      if (st.saved || !st.picture) return;
      const svg = svgEl.cloneNode(true);
      svg.querySelectorAll('.pl-hit').forEach(n => n.remove());
      svg.querySelectorAll('.selected').forEach(n => n.classList.remove('selected'));
      svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); svg.setAttribute('width', img.width); svg.setAttribute('height', img.height);
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
      const [base, over] = await Promise.all([load(img.url || `/api/plans/${rec.id}/images/${img.id}.png`), load(url)]);
      URL.revokeObjectURL(url);
      const canvas = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }), ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, img.width, img.height);
      ctx.drawImage(base, 0, 0, img.width, img.height); ctx.drawImage(over, 0, 0, img.width, img.height);
      const blob = await new Promise(ok => canvas.toBlob(ok, 'image/png'));
      if (blob) await fetch(`/api/exp/lines/${rec.id}/${img.id}`, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: blob });
    } catch { sent.delete(key); }
  };
  // the lines change as the cards are found and the picture settles: wait until they have been still a few seconds
  const later = () => { clearTimeout(timer); timer = setTimeout(run, 4000); };
  new MutationObserver(later).observe(layer, { childList: true, subtree: true });
  later();   // the lines may already be there when this starts
}

// ---- the + in the chat box: the result document goes with the next message (2026-11-15, 사용자) ----
// Pointing at the document in words was unclear, so it is attached: the conversation agent reads it with that message
// only (experiment/server.mjs chatContext). The + sits inside the chat box, left of the text, and the attached document
// shows as a chip where the picked items' chips are (#chat-references), in their form (2026-11-16, P09 진행자 메모 14:54
// and 16:23: + 를 채팅창 안으로, 카드 첨부하듯 첨부 위치도 통일). The chip stays until the message is sent or taken off.
async function attachButton() {
  const composer = $('#composer'), row = composer?.querySelector('.composer-row'), refs = $('#chat-references');
  if (!composer || !row || !refs || $('#exp-attach')) return;
  const style = document.createElement('style');
  style.textContent = `
    #exp-attach { position: relative; flex: none; align-self: flex-end; }
    #exp-attach .exp-plus { width: 34px; height: 38px; border-radius: 10px; border: 1px solid #c9ced8; background: #fff; color: #4a5262; font: 600 20px/1 inherit; cursor: pointer; padding: 0; }
    #exp-attach .exp-plus:hover { background: #f1f3f7; }
    #exp-attach .exp-menu { position: absolute; left: 0; bottom: 44px; z-index: 20; background: #fff; border: 1px solid #dfe3ea; border-radius: 8px; box-shadow: 0 4px 14px rgba(31, 38, 51, .14); padding: 4px; }
    #exp-attach .exp-menu[hidden] { display: none; }
    #exp-attach .exp-item { display: block; border: none; background: none; padding: 7px 12px; font: inherit; font-size: 13px; cursor: pointer; border-radius: 6px; white-space: nowrap; }
    #exp-attach .exp-item:hover:not(:disabled) { background: #f1f3f7; }
    #exp-attach .exp-item:disabled { color: #9aa2b1; cursor: default; }`;
  document.head.append(style);
  const box = document.createElement('div');
  box.id = 'exp-attach';
  box.innerHTML = '<button type="button" class="exp-plus" aria-haspopup="menu" aria-expanded="false" title="첨부">+</button><div class="exp-menu" role="menu" hidden><button type="button" role="menuitem" class="exp-item">결과 문서 첨부</button></div>';
  row.insertBefore(box, row.firstChild);
  // the chip, in the form of the picked items' chips (public/app.js renderReferences)
  const chip = document.createElement('button');
  chip.type = 'button'; chip.className = 'reference-chip exp-doc-chip'; chip.setAttribute('aria-label', '첨부 빼기: 결과 문서');
  chip.innerHTML = '<span class="reference-kind">문서</span><span class="reference-name">결과 문서</span><span class="reference-remove" aria-hidden="true">×</span>';
  const plus = box.querySelector('.exp-plus'), menu = box.querySelector('.exp-menu'), item = box.querySelector('.exp-item');
  const call = async on => (await fetch('/api/exp/result/attach', on === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on }) })).json();
  let st = { on: false, available: false };
  // the app redraws the references row whenever the picked items change: the chip goes back first in it
  const place = () => {
    if (st.on && refs.firstChild !== chip) refs.prepend(chip);
    if (!st.on && chip.isConnected) chip.remove();
    refs.hidden = !refs.children.length;
  };
  new MutationObserver(() => { if ((st.on && refs.firstChild !== chip) || (!st.on && chip.isConnected) || refs.hidden !== !refs.children.length) place(); }).observe(refs, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  const show = next => { st = next || st; item.disabled = !st.available; item.textContent = st.available ? '결과 문서 첨부' : '결과 문서가 아직 없습니다'; place(); };
  show(await call().catch(() => null));
  plus.onclick = async () => { show(await call().catch(() => null)); menu.hidden = !menu.hidden; plus.setAttribute('aria-expanded', String(!menu.hidden)); };
  item.onclick = async () => { menu.hidden = true; plus.setAttribute('aria-expanded', 'false'); show(await call(true).catch(() => null)); $('#input')?.focus(); };
  chip.onclick = async () => show(await call(false).catch(() => null));
  document.addEventListener('click', e => { if (!box.contains(e.target)) { menu.hidden = true; plus.setAttribute('aria-expanded', 'false'); } });
  // sent: the document went with that message (the bubble shows it, experiment/server.mjs chatContext)
  const sent = () => { if (st.on) setTimeout(() => show({ ...st, on: false }), 0); };
  composer.addEventListener('submit', () => { if ($('#input')?.value.trim()) sent(); }, true);
  $('#input')?.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.value.trim()) sent(); }, true);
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
// Inside /dashboard/P01/replay. The replay page sends one step at a time ({ messages, plan, day, references, sheet, seen }): the chat as far
// as it had come, the drawing that was on the canvas with the ticks made by then, and the board's day. The app
// draws it as the participant saw it. Nothing here can change the records: the page is covered like the mirror,
// and every request that is not a read is refused.
async function replay(app, boardId) {
  const note = readOnlyPage(), origin = location.origin;
  document.documentElement.classList.add('exp-replay');
  note.textContent = '재연 · 읽기 전용';
  const present = new URLSearchParams(location.search).has('present');   // the replay for a meeting (present.js): no badge
  if (present) note.style.display = 'none';
  const read = window.fetch.bind(window);
  window.fetch = (input, init) => (String(init?.method || input?.method || 'GET').toUpperCase() === 'GET' ? read(input, init) : Promise.reject(new Error('재연 화면에서는 기록을 바꿀 수 없습니다.')));
  try { await app.openPlan(boardId); } catch { /* told below */ }
  const base = app.state.current;
  if (!boardId || base?.id !== boardId) { note.textContent = '이 보드를 열 수 없습니다'; note.classList.add('off'); return; }
  const blank = { version: base.plan?.version || 5, title: '', nodes: [], links: [], notes: [] };   // before the first drawing
  let lastBoard = null, fitLater = 0;
  const boardKey = (plan, step) => JSON.stringify([plan.nodes?.length || 0, plan.links?.length || 0, JSON.stringify(plan).length, JSON.stringify(step.cardLayout || null).length, JSON.stringify(step.positions || {}).length, step.sheet || '']);
  const show = step => {
    const s = app.state;
    // a record no live update replaces: the app keeps whichever has the higher revision
    // with what the participant had pressed (its blanks and tags show), the sheet open and the "바뀜"/"새로" tags then
    const plan = step.plan || blank, sheet = step.sheet && (plan.sheets || []).some(x => x.id === step.sheet) ? step.sheet : 'overview';
    s.current = { ...base, plan, pending: null, drawing: null, runtime: null, messages: step.messages || [], revision: Number.MAX_SAFE_INTEGER, seen: step.seen || null, ...('cardLayout' in step ? { cardLayout: step.cardLayout, positions: step.positions || {} } : {}) };
    s.viewKey = null; s.sheet = sheet; s.references = Array.isArray(step.references) ? step.references : [];
    if (step.day) { setClockOffset(Date.parse(`${step.day}T12:00:00+09:00`) - Date.now()); app.renderClockBadge(); }
    // (fitted again only when the board changed: a zoom or move the viewer made stays while the chat goes on; 2026-11-30)
    const key = boardKey(plan, step), changed = key !== lastBoard;
    app.renderMessages(); app.drawPlan({ refit: changed }); lastBoard = key;
    // (a board that changed is shown whole, the big picture, once its cards have settled; the viewer zooms in from there:
    // 2026-11-30, the user: "보드의 전체 큰 그림 보고 싶은데")
    if (changed && app.state.cardBoard) { clearTimeout(fitLater); fitLater = setTimeout(() => document.getElementById('zoom-fit')?.click(), 450); }
    // the newest message in view: from its first line when it is taller than the chat
    const box = $('#messages'), last = box?.lastElementChild;
    if (last && last.offsetHeight > box.clientHeight) box.scrollTop = last.offsetTop - box.offsetTop; else if (box) box.scrollTop = box.scrollHeight;
  };
  window.addEventListener('message', e => { if (e.source === window.parent && e.data?.type === 'exp-replay-step' && e.data.boardId === boardId) show(e.data); });
  // the arrow keys page through the steps wherever the focus is
  document.addEventListener('keydown', e => {
    const sceneKey = present && /^[1-9hH]$/.test(e.key);   // present.js: the number keys pick a scene, H its bar
    if (e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || (!sceneKey && !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', ' '].includes(e.key))) return;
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
    if (e.ctrlKey || e.metaKey) { const k = Math.min(8, Math.max(0.03, v.k * Math.exp(-e.deltaY * 0.01))), px = e.clientX - r.left, py = e.clientY - r.top; c.set({ k, x: px - (px - v.x) * k / v.k, y: py - (py - v.y) * k / v.k }); }
    else c.set({ k: v.k, x: v.x - e.deltaX, y: v.y - e.deltaY });
  }, { passive: false });
  // Safari sends a trackpad pinch as gesture events, not as ctrl + wheel (2026-11-30, the user: "트랙패드 안먹는데")
  let pinch = null;
  const zoomTo = (k, px, py) => { const c = app.canvas, v = c.view; k = Math.min(8, Math.max(0.03, k)); c.set({ k, x: px - (px - v.x) * k / v.k, y: py - (py - v.y) * k / v.k }); };
  document.addEventListener('gesturestart', e => { e.preventDefault(); if (app.canvas && inside(app.viewport, e)) pinch = app.canvas.view.k; }, { passive: false });
  document.addEventListener('gesturechange', e => {
    e.preventDefault(); const r = app.viewport?.getBoundingClientRect(); if (pinch == null || !app.canvas || !r) return;
    zoomTo(pinch * e.scale, (e.clientX ?? r.left + r.width / 2) - r.left, (e.clientY ?? r.top + r.height / 2) - r.top);
  }, { passive: false });
  document.addEventListener('gestureend', e => { e.preventDefault(); pinch = null; }, { passive: false });
  let drag = null;
  document.addEventListener('pointerdown', e => { if (inside(app.viewport, e) && app.canvas) drag = { x: e.clientX, y: e.clientY }; });
  document.addEventListener('pointermove', e => { if (!drag || !app.canvas) return; const v = app.canvas.view; app.canvas.set({ k: v.k, x: v.x + e.clientX - drag.x, y: v.y + e.clientY - drag.y }); drag = { x: e.clientX, y: e.clientY }; });
  document.addEventListener('pointerup', () => { drag = null; });
  // the board's own −, + and 맞춤 work under the cover: a press on one is passed to it (2026-11-30, the user: the replayed board
  // must zoom and move too)
  document.addEventListener('click', e => {
    for (const id of ['zoom-out', 'zoom-in', 'zoom-fit']) { const b = document.getElementById(id); if (b && !b.hidden && b.offsetParent && inside(b, e)) { b.click(); return; } }
  });
  window.parent.postMessage({ type: 'exp-replay-ready', boardId }, '*');
}
