import { createCanvas } from './canvas.js?v=mx2itrg8';
import { layoutPlan } from './diagram/layout.js?v=mx2itrg8';
import { renderScene } from './diagram/render.js?v=mx2itrg8';
import { clearMeasureCache } from './diagram/text.js?v=mx2itrg8';
import { normalizePlan, scheduleCells, DONE_KINDS, urgencyOf, todoOrder, todoFocus, delayImpact } from './diagram/plan-model.js?v=mx2itrg8';
import { setClockOffset, clockOffset, appNow, appToday } from './clock.js?v=mx2itrg8';
import { GREETING } from './greeting.js?v=mx2itrg8';
import { DEMO_STEPS, isDemoPlan, nextDemoStep } from './demo-script.js?v=mx2itrg8';
import { createCodexUI, runActive } from './codex-ui.js?v=mx2itrg8';
import { resolveReferences, referenceKey, referenceLabel, MAX_REFERENCES } from './diagram/references.js?v=mx2itrg8';
import { renderMarkdown } from './markdown.js?v=mx2itrg8';
import { effectiveDesign } from './diagram/document.js?v=mx2itrg8';
import { planSheets, rasterCalendarDays, sheetPhases, diagramKey, sceneTexts, periodCells } from './diagram/sheets.js?v=mx2itrg8';
import { renderScene as drawSketchScene, fitSceneText, NEXT_LOOK, cardNodeIds, DELAY_FLOW, delayTone } from './diagram/scene-render.js?v=mx2itrg8';
import { animateSceneEdit } from './diagram/scene-motion.js?v=mx2itrg8';
import { createCardBoard, CARD_KINDS, cardKind } from './diagram/card-board.js?v=mx2itrg8';
import { planChanges } from './diagram/changes.js?v=mx2itrg8';
import { nowSet, watchSet, namedIn, lensContract } from './diagram/plan-lens.js?v=mx2itrg8';
import { lensIntent, maybeQuestion } from './diagram/lens-intent.js?v=mx2itrg8';
import { flowSet, flowItems } from './diagram/plan-flow.js?v=mx2itrg8';
import * as baseLens from './diagram/board-lens.js?v=mx2itrg8';
// the to-do list's first two items (ids), marked on the drawing
// the app's time of day in Korea ('14:49'): an item due today is late once its time is past
const appTime = () => new Date(appNow()).toLocaleTimeString('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' });
const lateKey = plan => (plan ? [...(delayImpact(plan, appToday(), appTime())?.late.keys() || [])].join(',') : '');
// "1 지금", "2 다음" go on decided work only: not on an event, a deadline or the goal, nor on an item still to be
// confirmed (2026-11-14, a thesis scenario: with no work decided yet, the open lab day itself was "1 지금")
const nextTodos = plan => (plan ? todoOrder(plan, appToday()).filter(t => (t.node.kind || t.node.type) === 'task' && t.node.data?.status !== 'open').slice(0, 2).map(t => t.node.id) : []);
import { nestedIds, partOf, cardTags } from './diagram/gaps.js?v=mx2itrg8';
import { linkLayerSvg, tagsGoUnder, tagBlock } from './diagram/plan-links.js?v=mx2itrg8';
import { pictureInk } from './diagram/picture-ink.js?v=mx2itrg8';

const $ = s => document.querySelector(s);
const state = { plans: [], versionPlans: new Map(), viewKey: null, settings: {}, current: null, mock: false, sending: false, fitted: null, scene: null, positions: {}, references: [], wrap: false,   // the wrapped one-screen view was removed (2026-10-20); a long plan is split into canvases instead
  picks: new Set(), outbox: new Map(),
  // the card board's picked cards and lines (any number; the chat refers to the first 12)
  boardPicks: [] };
const codexUI = createCodexUI({ onView: applyRuntimeView, onError: (text, id) => { if (state.current?.id === id) { state.current.messages.push({ role: 'error', text }); renderMessages(); } } });
let referenceSaving = false;

// Dragged positions are kept separately for the long view and the "한눈에 보기" view (prefix @w:).
const WRAP_KEY = '@w:';
const posKey = id => (state.wrap ? WRAP_KEY + id : id);
function modePositions() {
  const out = {};
  for (const [k, v] of Object.entries(state.positions)) if (k.startsWith(WRAP_KEY) === state.wrap) out[state.wrap ? k.slice(WRAP_KEY.length) : k] = v;
  return out;
}

// While the app's clock is moved, the chat head says which moment the app takes for now.
function renderClockBadge() {
  const badge = document.getElementById('clock-badge'); if (!badge) return;
  badge.hidden = !clockOffset();
  if (!clockOffset()) return;
  const t = new Date(appNow() + 9 * 3600e3), day = '일월화수목금토'[t.getUTCDay()];
  badge.textContent = `⏱ ${t.getUTCMonth() + 1}/${t.getUTCDate()}(${day}) ${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
  badge.title = '앱 시각: 관리자 페이지에서 앱이 기준으로 삼는 현재 시각을 바꿔 두었습니다.';
}
// the board follows the app's day (D-day badges): drawn again when the clock moves or the day turns
let shownDay = appToday();
function clockMoved() { shownDay = appToday(); renderPlanDay(!$('#plan-day').hidden); if (state.current) setTimeout(() => drawPlan(), 0); }
// an item's time passing today makes it late: the drawing is drawn again when the late items change
let shownLate = '';
setInterval(() => { renderClockBadge(); if (appToday() !== shownDay) clockMoved(); else if (state.current && lateKey(state.current.plan) !== shownLate) { shownLate = lateKey(state.current.plan); drawPlan(); } }, 30e3);
async function api(path, method = 'GET', data) {
  const r = await fetch('/api' + path, { method, headers: data ? { 'Content-Type': 'application/json' } : {}, body: data ? JSON.stringify(data) : undefined });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(json.error || `요청 실패 (${r.status})`); e.data = json; throw e; }
  // every plan and the app state carry the app's clock (moved on the dashboard while developing)
  if (json?.clock && Number.isFinite(json.clock.offsetMs) && json.clock.offsetMs !== clockOffset()) { setClockOffset(json.clock.offsetMs); renderClockBadge(); clockMoved(); }
  return json;
}

function renderReferenceToggle() {
  const enabled = state.current?.referenceImageEnabled === true, button = $('#reference-toggle');
  button.setAttribute('aria-checked', String(enabled));
  button.disabled = !state.current || referenceSaving;
  $('#reference-toggle-state').textContent = enabled ? '켬' : '끔';
}
$('#reference-toggle').onclick = async () => {
  if (!state.current || referenceSaving) return;
  const id = state.current.id, enabled = !state.current.referenceImageEnabled;
  referenceSaving = true; renderReferenceToggle();
  try {
    const rec = await api(`/plans/${id}/reference-image`, 'PUT', { enabled });
    if (state.current?.id === id) applyRuntimeView(rec);
  } catch (error) {
    if (state.current?.id === id) { state.current.messages.push({ role: 'error', text: `참고 이미지 설정을 저장하지 못했습니다. ${error.message}` }); renderMessages(); }
  } finally { referenceSaving = false; renderReferenceToggle(); }
};

// ---------- canvas ----------
const svg = $('#canvas'), world = $('#world');
const rasterViewport = $('#raster-viewport'), rasterStage = $('#raster-stage'), rasterImage = $('#diagram-image');
// A drawing read as a sketch has a scene: the app draws it itself with the exact texts, over the drawing.
const sceneLayer = $('#scene-layer');
let sceneShown = null;
// the drawing last shown, to tell an edit of it from another drawing (animateSceneEdit)
let sceneBefore = null;
// While the app turns a new sketch into the diagram the board shows no note over it (2026-11-25, the user: no
// "그리는 중이에요" on the board; the chat already says a drawing runs). A note left from before is hidden.
function sketchWait() {
  const note = $('#sketch-wait');
  if (note) note.hidden = true;
}
function renderSketchScene(img, plan, sheetId) {
  const scene = img && !img.preview ? img.scene : null;
  $('#sketch-toggle').hidden = !scene;
  $('#sketch-toggle').textContent = state.showSketch ? '다이어그램 보기' : '원본 이미지 보기';
  const show = !!scene && !state.showSketch;
  // The image model's picture is only the app's sketch: it is not shown while the app reads it (2026-11-24, the user:
  // show the diagram once it is drawn, the generated image only on the 원본 이미지 button). Meanwhile a note waits.
  const waiting = !show && !state.showSketch && img?.look === 'sketch';
  sceneLayer.hidden = !show; rasterImage.style.visibility = show || waiting ? 'hidden' : '';
  sketchWait(waiting);
  if (!show) { state.changeTags = []; return; }
  // what changed since the user last confirmed it; not on an earlier drawing opened from the chat
  const changes = scene.clean && !state.viewKey ? planChanges(plan, state.current?.seen) : new Map();
  const changeKey = JSON.stringify([...changes].map(([id, c]) => [id, c.kind, [...c.was], c.gone]));
  // the people's portraits made apart from the board (lib/avatars.mjs), by name, as the drawing looks them up
  const avatars = state.current?.avatars || {};
  // each with the square of the portrait its circle shows (an older portrait: the middle 84% from near the top)
  const faces = new Map((plan?.nodes || []).filter(n => (n.kind || n.type) === 'person' && avatars[n.id]?.url).map(n => { const a = avatars[n.id], w = a.width || 1024, h = a.height || 1024; return [n.name, { href: a.url, size: [w, h], crop: a.crop || [Math.round(w * 0.08), Math.round(h * 0.02), Math.round(Math.min(w, h) * 0.84)] }]; }));
  const key = `${img.id}:${[...faces.values()].map(f => f.href).join(',')}:${changeKey}:${scene.at}:${(img.modelLines || []).length}:${scene.clean ? JSON.stringify([(plan?.nodes || []).map(n => [n.id, n.data?.status, !!n.done, n.date?.start, n.date?.end]), nextTodos(plan), lateKey(plan)]) + appToday() : ''}`;
  if (sceneShown === key) return;
  sceneShown = key;
  sceneLayer.style.width = `${img.width}px`; sceneLayer.style.height = `${img.height}px`;
  const texts = sceneTexts(plan, sheetId, img);
  const drawn = drawSketchScene(scene, texts, img, img.url, { nodes: plan?.nodes || [], links: plan?.links || [], photos: faces.size ? faces : LAB_FACES, today: appToday(), focus: null, now: plan ? nextTodos(plan)[0] || null : null, delay: plan ? delayImpact(plan, appToday(), appTime()) : null, changes, modelLines: img.modelLines || null, modelLinks: img.modelLinks || [], modelGaps: img.modelGaps || [] });
  sceneLayer.innerHTML = drawn.svg;
  // an edit of the drawing the user was reading: what moved slides from where it was, what is new fades in
  const before = sceneBefore;
  sceneBefore = { imageId: img.id, sheetId, scene };
  if (before && before.sheetId === sheetId && before.imageId !== img.id && [img.parentImageId, img.edited?.from].includes(before.imageId)) animateSceneEdit(sceneLayer, before.scene, scene);
  // the tags' places as parts of the drawing, for the buttons over them (renderNodeHits)
  state.changeTags = (drawn.changeTags || []).map(t => ({ ...t, x: t.x / img.width, y: t.y / img.height, w: t.w / img.width, h: t.h / img.height }));
  fitSceneText(sceneLayer);
  // the design workshop's editor (2026-11-24): right click to try a look, ⌥ drag to move; kept in this browser only
  // (the design workshop's right-click style editor is gone: 2026-11-25, the user kept only the icon toggle)
  // a drawing drawn again keeps what is picked: its delay stream stays unfolded, its blanks orange
  try { showGapMarks(); } catch { /* before the page has set up its pointer state */ }
}
$('#sketch-toggle').onclick = () => { state.showSketch = !state.showSketch; sceneShown = null; renderSketchScene(state.rasterImage, state.rasterPlan, state.sheet); renderNodeHits(state.rasterImage, state.rasterPlan, hitOptions); };
// How large the marks on the cards are drawn, in the picture's own pixels: by the picture's width as it was drawn
// (a picture whose cards were spread apart is wider by image.spread, its cards and their words are not), so a tag's
// letters are about the size of the words on the cards at any zoom. (By the cards' height they came out too large:
// a card with its icon over its words is tall, its words are not.)
function markScale(img) {
  const drawn = (img?.width || 1536) / (img?.spread || 1);
  return Math.round(Math.min(2.2, Math.max(1.2, (1.5 * drawn) / 1536)) * 100) / 100;
}
const onZoom = k => {
  try { if (state.cardBoard) cardBoard.zoomed(); } catch { /* before the board is made */ }
  $('#zoom-level').textContent = `${Math.round(k * 100)}%`;
  // region borders, rings and the tick button keep their screen size at any zoom (the marks on the cards do not:
  // they are part of the picture, --pic)
  rasterStage.style.setProperty('--inv', String(1 / k));
  // zooming out of a detail sheet, past its fitted size, goes back to the overview
  if (canvas === rasterCanvas && state.sheet !== 'overview' && state.sheetFitK && !state.sheetMoving && k < state.sheetFitK * 0.9) showSheet('overview');
};
const vectorCanvas = createCanvas(svg, world, { onZoom });
const rasterCanvas = createCanvas(rasterViewport, rasterStage, { onZoom });
// the card board (AIPLAN_CARD_BOARD=1, 2026-11-25): the plan as cards, dragged by hand; their places are kept
const cardViewport = $('#card-viewport'), cardStage = $('#card-stage');
const cardCanvas = createCanvas(cardViewport, cardStage, { onZoom });
const cardBoard = createCardBoard(cardStage, {
  scale: () => cardCanvas.view.k,
  onMove: moved => { if (state.viewKey) return; Object.assign(state.positions, moved); savePositions(); },
  // a click picks one card (or line); Shift adds or takes it away (2026-11-25, the user). Picking a new card confirms it.
  onPick: (id, { shift } = {}) => { if (lensSwallowed()) return; pickOnBoard({ kind: 'node', id }, shift); if (!state.viewKey && planChanges(state.rasterPlan, state.current?.seen).has(id)) confirmChange([id]); },
  onPickLink: (id, { shift } = {}) => { if (!lensSwallowed()) pickOnBoard({ kind: 'link', id }, shift); },
  onMarquee: ids => setBoardPicks([...state.boardPicks, ...ids.map(id => ({ kind: 'node', id }))]),
  // a question memo the board stuck on a card (what the plan leaves out): pressed, it waits in the chat box to be
  // answered there (2026-11-26, docs/계획_문법.md)
  // a board question is what the user may wonder about or miss (2026-11-26, the user: not what the planning AI is curious
  // about); pressed, it goes in the chat box with an arrow, for the user to answer or ask on
  // the press that lets the lens go does only that here too (2026-11-27 night check: it filled the chat box with the note)
  onAsk: text => { if (state.viewKey || lensSwallowed()) return; const input = $('#input'); input.value = `${text.replace(/\s+$/, '')} → `; input.focus(); input.setSelectionRange(input.value.length, input.value.length); input.dispatchEvent(new Event('input', { bubbles: true })); },
  // the user's own words for a card; the server tells the agents, who keep them
  onRename: async (nodeId, name) => {
    if (!state.current || state.viewKey) return;
    try { const rec = await api(`/plans/${state.current.id}/node`, 'PUT', { nodeId, name }); if (state.current?.id === rec.id) { state.current = rec; drawPlan(); renderMessages(); } }
    catch (e) { alert(e.message || '이름을 바꾸지 못했습니다.'); drawPlan(); }
  },
  // a card's date put in by the user on the board (2026-11-30); the server keeps it and tells the agents in the chat
  onDate: async (nodeId, date) => {
    if (!state.current || state.viewKey) return;
    try { const rec = await api(`/plans/${state.current.id}/node`, 'PUT', { nodeId, date }); if (state.current?.id === rec.id) { state.current = rec; drawPlan(); renderMessages(); } }
    catch (e) { alert(e.message || '날짜를 바꾸지 못했습니다.'); drawPlan(); }
  },
  onTick: id => toggleDone(id),
  onConfirm: id => confirmChange([id]),
  // a line's end dropped on another card: the link starts or ends there (the server tells it in the chat)
  onRelink: async (linkId, end, nodeId, side = null) => {
    if (!state.current || state.viewKey) return;
    try { const rec = await api(`/plans/${state.current.id}/link`, 'PUT', { linkId, end, nodeId, side }); if (state.current?.id === rec.id) { state.current = rec; drawPlan(); renderMessages(); } }
    catch (e) { alert(e.message || '연결을 바꾸지 못했습니다.'); }
  },
  // a new arrow dragged from one card to another (the server tells it in the chat)
  onConnect: async (from, to, sides = {}) => {
    if (!state.current || state.viewKey) return;
    try { const rec = await api(`/plans/${state.current.id}/link-add`, 'POST', { from, to, ...sides }); if (state.current?.id === rec.id) { state.current = rec; drawPlan(); renderMessages(); } }
    catch (e) { alert(e.message || '화살표를 잇지 못했습니다.'); }
  },
  // a face picked from the ten made beforehand (null: automatic)
  onPortrait: async (nodeId, portrait) => {
    if (!state.current) return;
    try { const rec = await api(`/plans/${state.current.id}/portrait`, 'PUT', { nodeId, portrait }); if (state.current?.id === rec.id) { state.current = rec; drawPlan(); } }
    catch (e) { alert(e.message || '얼굴을 바꾸지 못했습니다.'); }
  },
});
// Delete (or Backspace) removes the picked cards and lines from the plan (2026-11-25, the user); never while typing
document.addEventListener('keydown', async e => {
  if (!state.cardBoard || !state.current || state.viewKey || cardBoard.editing || (e.key !== 'Delete' && e.key !== 'Backspace')) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
  // (picked cards while the AI changes the board: said, not silently dropped; 2026-11-30 review)
  if (cardBoard.locked) { if (state.boardPicks.length) boardToast('AI가 보드를 바꾸는 중에는 지울 수 없어요'); return; }
  const nodeIds = state.boardPicks.filter(r => r.kind === 'node').map(r => r.id), linkIds = state.boardPicks.filter(r => r.kind === 'link').map(r => r.id);
  if (!nodeIds.length && !linkIds.length) return;
  e.preventDefault();
  try {
    const rec = await api(`/plans/${state.current.id}/remove`, 'POST', { nodeIds, linkIds });
    if (state.current?.id === rec.id) { state.current = rec; clearReferences(); drawPlan(); renderMessages(); }
  } catch (err) { alert(err.message || '지우지 못했습니다.'); }
});
// ⌘Z goes back one change on the card board, ⌘⇧Z forward again (Ctrl on Windows; 2026-11-25, the user: "이전 10단계
// 까지만"); never while typing (there the keys undo the text) or while the AI is changing the board
let stepping = false;
document.addEventListener('keydown', async e => {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== 'z') return;
  if (!state.cardBoard || !state.current || state.viewKey || cardBoard.editing) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
  e.preventDefault();
  if (cardBoard.locked) { boardToast('AI가 보드를 바꾸는 중에는 되돌릴 수 없어요'); return; }
  if (stepping) return;
  stepping = true;
  const way = e.shiftKey ? 'redo' : 'undo';
  try {
    const rec = await api(`/plans/${state.current.id}/${way}`, 'POST');
    if (state.current?.id !== rec.id) return;
    const step = rec.step; delete rec.step;
    if (!step?.moved) { boardToast(way === 'undo' ? '더 되돌릴 단계가 없어요' : '다시 할 단계가 없어요'); return; }
    state.current = rec; state.positions = validPositions(rec);
    drawPlan(); renderMessages();
    boardToast(`${way === 'undo' ? '되돌렸어요' : '다시 했어요'} · ${step.label}`);
  } catch (err) { boardToast(err.message || '되돌리지 못했어요'); }
  finally { stepping = false; }
});
// a short notice at the top of the board (what ⌘Z did)
function boardToast(text) {
  let el = $('#board-toast');
  if (!el) { el = document.createElement('div'); el.id = 'board-toast'; el.setAttribute('role', 'status'); cardViewport.append(el); }
  el.textContent = text; el.classList.add('on');
  clearTimeout(boardToast.timer); boardToast.timer = setTimeout(() => el.classList.remove('on'), 1600);
}
// the board's size on screen (the layout agent lays the board out for its shape); a board without a layout asks for one
const cardScreen = () => ({ w: Math.round(cardViewport.clientWidth), h: Math.round(cardViewport.clientHeight - insets().top - insets().bottom) });
const layoutAsked = new Set();
function askCardLayout(force = false, reset = false) {
  if (!state.current || (state.mock && !reset)) return;
  const id = state.current.id;
  if (!force && layoutAsked.has(id)) return;
  layoutAsked.add(id);
  api(`/plans/${id}/card-layout`, 'POST', { screen: cardScreen(), force, reset }).catch(() => {});
}
cardViewport.addEventListener('pointerdown', e => { if (!e.target.closest?.('.cb-card') && state.focusDay) clearFocus(false); });
// a click on the empty board (not a drag that pans it) lets go of the picked cards and lines (2026-11-25, the user)
let boardPress = null;
cardViewport.addEventListener('pointerdown', e => { boardPress = e.button === 0 && !e.target.closest?.('.cb-card, .cb-hit, .cb-knob') ? { x: e.clientX, y: e.clientY } : null; }, true);
cardViewport.addEventListener('pointerup', e => {
  const p = boardPress; boardPress = null;
  if (!p || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 4) return;
  if (state.boardPicks.length || state.references.some(r => r.kind === 'node' || r.kind === 'link')) setBoardPicks([]);
});
// One press on the board lets the lens go (2026-11-27, the user: "보드 한번 누르면 없어지도록"): on the empty board or on a
// card, not on its tick, its arrow handles or a button, and not a drag (a pan or a card moved keeps it)
// The press that lets the lens go does only that (2026-11-27 night, 교수님: clearing the defense order also picked 연구실
// 리허설): the card or line under it is not picked; the card board's own pointerup still runs, so no drag is left hanging
let lensPress = null, lensLetGo = -1e9;
const lensSwallowed = () => performance.now() - lensLetGo < 400;
cardViewport.addEventListener('pointerdown', e => { lensPress = state.lens && e.button === 0 && !e.target.closest?.('.cb-lens-bar, [data-tick], [data-connect], .cb-connect, .cb-knob, button, a, input, textarea, select, [contenteditable="true"]') ? { x: e.clientX, y: e.clientY } : null; }, true);
cardViewport.addEventListener('pointerup', e => { const p = lensPress; lensPress = null; if (p && state.lens && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 4) { lensLetGo = performance.now(); clearLens(); } }, true);
let canvas = vectorCanvas;
$('#zoom-in').onclick = () => canvas.zoomBy(1.2);
$('#zoom-out').onclick = () => canvas.zoomBy(1 / 1.2);
$('#zoom-fit').onclick = () => { clearFocus(false); state.scene && canvas.fit(state.scene.width, state.scene.height, 28, insets()); };
// 자동 배치 on the card board is always there: it lays the board out anew

const KIND_NAMES = { person: '사람', event: '이벤트', task: '업무', deliverable: '결과물', goal: '최종 목표', link: '정보의 흐름', 'link-label': '흐름 메모', title: '제목', calendar: '주요 일정', milestone: '마일스톤', item: '아이템', hypothesis: '가설', idea: '아이디어', constraint: '제약', question: '질문', decision: '결정' };

// Draw the latest plan. Older saved proposals remain readable as legacy data.
function drawPlan({ refit = false } = {}) {
  const base = state.current ? normalizePlan(state.current.plan) : null;
  const pending = state.current?.pending ? normalizePlan(state.current.pending) : null;
  // An earlier drawing opened from its bookmark in the chat stands in for the current one.
  const viewed = state.viewKey && state.versionPlans.get(state.viewKey);
  const plan = viewed ? normalizePlan(viewed) : withPreviews(pending || base, state.current?.drawing?.previews);
  $('#version-banner').hidden = !viewed;
  if (state.cardBoard) return drawCards(plan, viewed, refit);
  cardViewport.hidden = true;
  const raster = plan?.version === 5;
  svg.toggleAttribute('hidden', raster); rasterViewport.hidden = !raster; canvas = raster ? rasterCanvas : vectorCanvas;
  if (raster) {
    world.innerHTML = ''; $('#reset-layout').hidden = true;
    // A split plan: the overview (a map of the phases) and one detail sheet per phase.
    const sheets = planSheets(plan);
    if (!sheets.some(sheet => sheet.id === state.sheet)) state.sheet = 'overview';
    const sheet = sheets.find(s => s.id === state.sheet);
    renderSheetTabs(sheets);
    const img = sheet?.image;
    if (!img) { rasterImage.hidden = true; renderSketchScene(null); renderSheetRegions([], null); renderFaces(null); renderNodeHits(null); renderGapMarks(null); renderDelayBands(null); renderPlanLinks(null); renderReferences(); renderRasterFocus(null, []); state.rasterImage = null; state.scene = null; state.fitted = null; renderOverlays(null); return; }
    const changed = rasterImage.getAttribute('src') !== img.url;
    rasterImage.hidden = false; rasterImage.src = img.url; rasterImage.alt = sheet.id === 'overview' ? plan.title || '계획 다이어그램' : `${plan.title || '계획'} ${sheet.label}`;
    rasterImage.width = img.scene?.sketch?.width || img.width; rasterImage.height = img.scene?.sketch?.height || img.height;  // a sheet the app widened keeps its sketch at the sketch's size
    rasterStage.style.width = `${img.width}px`; rasterStage.style.height = `${img.height}px`;
    rasterStage.style.setProperty('--pic', String(markScale(img)));
    state.rasterPlan = plan; renderSketchScene(img, plan, sheet.id);
    renderSheetRegions(sheet.id === 'overview' ? sheets : [], img);
    state.rasterImage = img; renderFaces(img); renderNodeHits(img, plan, { tickable: !viewed }); renderGapMarks(img, plan, viewed ? [] : state.current?.gaps); renderDelayBands(img, plan); renderPlanLinks(img, plan); renderReferences();
    if (!viewed) requestLayout(sheet.id, img);
    if (sheet.id === 'overview' && !viewed && !img.preview && sheets.length > 1 && !img.regions) requestRegions(img);
    const scene = { format: 'raster', width: img.width, height: img.height, nodes: [], edges: [], calendarDays: rasterCalendarDays(plan) };
    state.scene = scene; renderOverlays(plan, scene);
    const fitted = canvas.fitView(scene.width, scene.height, 28, insets());
    if (fitted) state.sheetFitK = fitted.k;
    // A preview growing sharper, or turning into the finished image, keeps the reader's view.
    const resized = !state.fittedSize || state.fittedSize.w !== img.width || state.fittedSize.h !== img.height;
    if (refit || (changed && (resized || !(img.preview || state.wasPreview))) || state.fitted !== state.current?.id) canvas.fit(scene.width, scene.height, 28, insets());
    state.wasPreview = !!img.preview;
    state.fitted = state.current?.id; state.fittedSize = { w: scene.width, h: scene.height };
    // a focus that switched sheets moves the view once the other sheet is drawn
    if (state.focusDay) { const move = state.focusMoveNext; state.focusMoveNext = false; applyFocus(state.focusDay, move); } else renderRasterFocus(null, []);
    return;
  }
  renderSheetTabs([]); renderNodeHits(null); renderGapMarks(null); renderDelayBands(null); renderPlanLinks(null);
  const isEmpty = !plan || !plan.nodes.length;
  if (isEmpty) { world.innerHTML = ''; state.scene = null; canvas.reset(); state.fitted = null; renderOverlays(null); $('#reset-layout').hidden = true; clearReferences(); return; }
  const positions = modePositions();
  let scene = layoutPlan(plan, { positions, chrome: false });
  renderOverlays(plan, scene);
  // the area between the title and the key schedule: canvases take its proportions (and, in "한눈에 보기",
  // the long row is cut into rows that fit it)
  const r = svg.getBoundingClientRect(), ins = insets();
  if (r.width && r.height) {
    const area = { w: r.width - 56, h: Math.max(200, r.height - ins.top - ins.bottom - 56) };
    scene = layoutPlan(plan, { positions, chrome: false, screen: area, wrap: state.wrap ? area : null });
  }
  state.scene = scene;
  world.innerHTML = renderScene(scene, { interactive: true });
  // a canvas without a title (a split the system made): ask once for the missing titles
  if (state.mock && scene.bands.length > 1 && scene.bands.some(b => !b.title)) requestCanvases();
  $('#reset-layout').hidden = !Object.keys(positions).length;
  renderReferences();
  // refit when the drawing grows or shrinks noticeably (a new canvas, a proposal adding parts), so it stays in
  // view; never while a node is being dragged
  const last = state.fittedSize, resized = last && !nodeDrag && (Math.abs(scene.width - last.w) > last.w * 0.05 || Math.abs(scene.height - last.h) > last.h * 0.05);
  if (refit || resized || state.fitted !== state.current?.id) { canvas.fit(scene.width, scene.height, 28, insets()); state.fitted = state.current?.id; state.viewBeforeFocus = null; }
  if (!nodeDrag) state.fittedSize = { w: scene.width, h: scene.height };
  if (state.focusDay) applyFocus(state.focusDay, false);
}

// The card board: every item a card, laid out by rules, moved by hand (public/diagram/card-board.js).
function drawCards(plan, viewed, refit) {
  svg.toggleAttribute('hidden', true); rasterViewport.hidden = true; cardViewport.hidden = false; canvas = cardCanvas;
  world.innerHTML = ''; $('#sketch-toggle').hidden = true;
  renderSheetTabs([]); renderNodeHits(null); renderGapMarks(null); renderDelayBands(null); renderPlanLinks(null); renderSketchScene(null);
  state.rasterImage = null; state.rasterPlan = plan;
  if (!plan || !plan.nodes.length) { cardBoard.render({ nodes: [], links: [] }); state.scene = null; state.fitted = null; renderOverlays(plan); renderCardChanges(null); $('#reset-layout').hidden = true; renderReferences(); return; }
  const gaps = new Map();
  for (const g of viewed ? [] : state.current?.gaps || []) { if (!gaps.has(g.nodeId)) gaps.set(g.nodeId, []); gaps.get(g.nodeId).push(g.field); }
  const changes = viewed ? new Map() : planChanges(plan, state.current?.seen);
  const positions = viewed ? {} : state.positions;
  cardBoard.render(plan, { id: state.current?.id, positions, layout: viewed ? null : state.current?.cardLayout || null, avatars: state.current?.avatars || {}, changes, tickable: !viewed, gaps, today: appToday(), icons: cardIcons(), animate: state.fitted === state.current?.id });
  showLens(); if (state.lens) reframeLens();
  if (!viewed) askCardLayout();
  // picks of cards and lines no longer on the board go
  const has = new Set([...plan.nodes.map(n => `node:${n.id}`), ...plan.links.map(l => `link:${l.id}`)]);
  if (state.boardPicks.some(r => !has.has(`${r.kind}:${r.id}`))) state.boardPicks = state.boardPicks.filter(r => has.has(`${r.kind}:${r.id}`));
  if (state.references.some(r => !has.has(`${r.kind}:${r.id}`))) state.references = state.references.filter(r => has.has(`${r.kind}:${r.id}`));
  syncLock();
  const { w, h } = cardBoard.bounds;
  const scene = { format: 'cards', width: w, height: h, nodes: [], edges: [], calendarDays: rasterCalendarDays(plan) };
  state.scene = scene; renderOverlays(plan, scene); renderCardChanges(plan, changes);
  // 자동 배치: the layout agent lays the board out anew (and the cards moved by hand go back)
  $('#reset-layout').hidden = !!viewed;
  // fitted once when a board opens (or on request); later the view stays where the user put it. A board much wider
  // than the screen is not shrunk past reading: it opens at its start, at a readable size, and is panned to the right.
  if (refit || state.fitted !== state.current?.id) { fitCards(w, h); state.fitted = state.current?.id; state.viewBeforeFocus = null; }
  // 자동 배치's new layout has come: once the cards have moved, the view glides to show the whole board
  const after = state.refitAfterLayout;
  if (after && after.id === state.current?.id && !viewed && (state.current?.cardLayout?.at || null) !== after.at) {
    state.refitAfterLayout = null;
    if (Date.now() - after.asked < 5 * 60e3) setTimeout(() => { if (state.current?.id !== after.id) return; const b = cardBoard.bounds, to = cardFitView(b.w, b.h); if (to) cardCanvas.animateTo(to); }, cardBoard.settling + 80);
  }
  renderReferences();
  if (state.focusDay) applyFocus(state.focusDay, false);
}
// The whole board when it reads at 0.6 or more (floor); else it opens at its start at a readable size, 0.7 (or what its
// height allows, never under the floor), the rest a pan away (2026-11-27, the judges: a chain left on one row opened at
// 0.48 and its 18px titles showed at 8.6px, the user's "text too small" again; one glance is only a wish, the user said)
function cardFitView(w, h) {
  const fit = cardCanvas.fitView(w, h, 28, insets()), floor = 0.6;
  if (!fit || fit.k >= floor) return fit;
  const ins = insets(), k = Math.max(floor, Math.min(0.7, (cardViewport.clientHeight - ins.top - ins.bottom - 56) / h));
  return { k, x: 28, y: ins.top + 28 };
}
function fitCards(w, h) { const to = cardFitView(w, h); if (to) cardCanvas.set(to); }
// the icon toggle: off by default, kept per viewer in this browser. Hidden since 2026-11-26: every kind is now its own
// object (a card, a calendar tile, a page, a banner, a face), so there is no icon left to turn on
const cardIcons = () => localStorageGet('aiplan.cardIcons') === 'on';
function renderIconToggle() {
  const b = $('#icon-toggle'); b.hidden = true;
  b.setAttribute('aria-pressed', String(cardIcons())); b.textContent = cardIcons() ? '아이콘 끄기' : '아이콘 켜기';
  if (state.cardBoard) $('#reset-layout').title = '보드를 다시 배치합니다 (손으로 옮긴 카드도 자동 위치로)';
}
$('#icon-toggle').onclick = () => { localStorageSet('aiplan.cardIcons', cardIcons() ? 'off' : 'on'); renderIconToggle(); drawPlan(); };
// The paper-figure look of the card board (2026-11-26, the user: the figure look for the paper, switched by a toggle):
// white, no shadows, ink lines (html[data-board-mode="print"]); the screen look is the default
const printMode = () => localStorageGet('aiplan.boardMode') === 'print';
function renderPrintToggle() {
  const b = $('#print-toggle'), on = !!state.cardBoard && printMode();
  b.hidden = !state.cardBoard; b.setAttribute('aria-pressed', String(on)); b.textContent = on ? '화면 보기' : '논문 그림';
  if (on) document.documentElement.dataset.boardMode = 'print'; else delete document.documentElement.dataset.boardMode;
}
$('#print-toggle').onclick = () => { localStorageSet('aiplan.boardMode', printMode() ? 'screen' : 'print'); renderPrintToggle(); renderProjectorToggle(); drawPlan(); };
// The projector view (2026-11-27 evening, the user: "프로젝터 상에서 ... 기한? 날짜 칩이 안보여 ... 논문 그림, 화면 보기 말고도
// 프로젝터 라고 하나 토글을 아예 만들어야 할듯", "프로젝터용 색상은 더 진하게"): a grey canvas, darker words, lines, tags and
// reds for a beam projector that washes light greys out (styles.css html[data-projector]); the screen view keeps the
// designed colours; the paper figure is never changed by it. Kept in this browser.
const projectorMode = () => localStorageGet('aiplan.projector') === 'on';
function renderProjectorToggle() {
  const b = $('#projector-toggle'), on = !!state.cardBoard && projectorMode();
  b.hidden = !state.cardBoard; b.setAttribute('aria-pressed', String(on));
  if (on) document.documentElement.dataset.projector = 'on'; else delete document.documentElement.dataset.projector;
}
$('#projector-toggle').onclick = () => { localStorageSet('aiplan.projector', projectorMode() ? 'off' : 'on'); renderProjectorToggle(); drawPlan(); };
// The board lens (2026-11-26, the user and 승준: "지금 해야 하는 일은?", "주의해야 하는 일은?" asked in the chat light the
// answer on the board until the user clicks; 2026-11-27, the user: in any words, and a third, "업무 전체 흐름을 강조해서
// 보여줘 혹은 어떤 순서로 일해야해?"): the plan's own order and flags light at once (plan-lens.js, plan-flow.js); when the
// chat's answer comes, the cards it speaks of are lit instead (the small model on the server, else the names in it), so
// the chat and the board say the same. Cleared by one press on the board, its 닫기, or Esc; the view goes back to where it
// was unless the user moved it meanwhile.
// A lens display variant (2026-11-27 night): ?lens-look=<id> or localStorage aiplan.lensLook loads
// public/diagram/lens/<id>.js, which exports paintLens(stage, viewport, plan, lens, opts) like board-lens.js (and may
// export barClearance), and public/lens/<id>.css; lens = { intent: 'now' | 'watch' | 'flow', items: [{ id, why, step? }],
// flow?, fromAnswer }; lit cards carry .lens-on. No look set: DEFAULT_LENS_LOOK (pair since the night's round 2, first for
// three of the four personas); 'base', or a look that fails to load: the default painter.
let lensPainter = baseLens;
const DEFAULT_LENS_LOOK = 'pair';
const lensLook = (() => { const v = new URLSearchParams(location.search).get('lens-look') ?? localStorageGet('aiplan.lensLook') ?? DEFAULT_LENS_LOOK; return v && v !== 'base' && /^[a-z0-9-]{1,40}$/.test(v) ? v : null; })();
if (lensLook) {
  document.documentElement.dataset.lensLook = lensLook;
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = `lens/${lensLook}.css`; document.head.append(css);
  import(`./diagram/lens/${lensLook}.js`).then(m => { if (typeof m.paintLens === 'function') { lensPainter = { ...baseLens, ...m }; showLens(); } }).catch(e => console.warn(`lens look ${lensLook}:`, e.message));
}
// A look that pairs the chat with the board (lens/pair.js decorateChat, 2026-11-27 night) sets the board's numbers
// before the phrases of the chat's answer; the chat is drawn anew on each message, so after every drawing of either
let lensShown = null;
const decorateLensChat = () => lensPainter.decorateChat?.($('#messages'), lensShown, { plan: state.current?.plan, today: appToday() });
let lensToken = 0, lensAsk = 0;
// what the user wrote: the code's answer at once; words it cannot place but that read as a question go to the small
// model on the server (an old server's 404 or the mock: no lens)
function overhear(text) {
  if (!state.cardBoard || !state.current) return;
  const intent = lensIntent(text), sentAt = Date.now(), planId = state.current.id;
  if (intent) { lensAsk++; startLens(intent, { question: text, sentAt }); return; }
  if (!maybeQuestion(text)) return;
  const asked = ++lensAsk;
  api(`/plans/${planId}/lens`, 'POST', { text }).then(out => {
    if (asked !== lensAsk || state.current?.id !== planId || !['now', 'watch', 'flow'].includes(out?.intent)) return;
    startLens(out.intent, { question: text, sentAt });
    if (state.lens?.waiting) refineLens();
  }).catch(() => {});
}
// what to watch lights three places at most, the heaviest, in the order watchSet gave (2026-11-27 night, the audit: the
// budget board lit 5 of 11, its "same words lit together" rule passing the three)
const atMost3 = items => { const top = new Set([...items].sort((a, b) => (b.weight || 0) - (a.weight || 0)).slice(0, 3).map(x => x.id)); return items.filter(x => top.has(x.id)); };
// the code's answer on a plan -> { items, flow }
function lensItems(intent, plan) {
  const today = appToday(), flow = intent === 'flow' ? flowSet(plan, { today }) : null;
  return { flow, items: lensContract(intent, flow ? flowItems(flow) : intent === 'now' ? nowSet(plan, { today }) : atMost3(watchSet(plan, { today })).map(x => ({ id: x.id, why: x.why }))) };
}
// what the code's answer depends on: the plan's revision, its items and their ticks, its links
const lensKey = rec => `${rec?.revision}|${(rec?.plan?.nodes || []).map(n => `${n.id}${n.done ? '+' : ''}`).join(',')}|${(rec?.plan?.links || []).map(l => `${l.from}>${l.to}`).join(',')}`;
function startLens(intent, { question = '', sentAt = Date.now() } = {}) {
  const plan = state.current?.plan; if (!plan?.nodes?.length) return;
  holdLensView();
  // (the order is the board's own arrows: the chat's answer does not change it, so the flow waits for no answer)
  state.lens = { intent, ...lensItems(intent, plan), key: lensKey(state.current), question, planId: state.current.id, since: new Date(appNow()).toISOString(), sentAt, waiting: intent !== 'flow', fromAnswer: false, token: ++lensToken };
  showLens(); frameLens();
}
function showLens() {
  if (!state.cardBoard) return;
  let lens = state.lens && state.lens.planId === state.current?.id && !state.viewKey ? state.lens : null;
  // the plan changed under the code's answer (the AI redrew the board while the flow showed, a tick): it is worked out
  // again on the plan as it is now (the LoP board's flow kept the cards of the board before the redraw)
  if (lens && !lens.fromAnswer && lens.key !== lensKey(state.current)) state.lens = lens = { ...lens, ...lensItems(lens.intent, state.current.plan), key: lensKey(state.current) };
  // (cards the AI took off the board while they were lit light nothing: the rest of the board is not dimmed for them)
  if (lens) { const has = new Set((state.current?.plan?.nodes || []).map(n => n.id)); lens = { ...lens, items: lens.items.filter(x => has.has(x.id)) }; }
  // (what the board shows, for the checks: tools/lens-check.mjs)
  if (lens?.items?.length) cardViewport.dataset.lens = lens.intent; else delete cardViewport.dataset.lens;
  // (the bar under the plan's title bar, not over it; the board draws a lit 일정's inputs from other 일정 while it lasts)
  lensPainter.paintLens(cardStage, cardViewport, state.current?.plan, lens, { onClose: clearLens, top: insets().top + 12, board: cardBoard });
  lensShown = lens; decorateLensChat();
}
// The view when the lens came, to go back to when it goes (2026-11-27: the board was pushed down by what lay under the
// bar, and three lenses in a row left it 65px lower for good); a lens after another keeps the first one's, unless the
// user moved the view in between
const sameView = (a, b) => !!a && !!b && Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1 && Math.abs(a.k - b.k) <= 1e-3;
function holdLensView() {
  const v = { ...cardCanvas.view }, held = state.lensView;
  if (!held || !sameView(v, held.set || held.before)) state.lensView = { before: v, set: null, until: 0 };
}
// The camera moves only when it must: a lit card (or its reason) off screen, or something under the bar wherever the bar
// could go; it glides to show the lit cards (zooming out when they do not fit) and comes back on dismiss
function frameLens() {
  if (!state.lens || !state.cardBoard || !state.lensView) return;
  const to = lensFrame(); if (!to) return;
  state.lensView.set = to; state.lensView.until = performance.now() + 400;
  cardCanvas.animateTo(to);
}
function lensFrame() {
  const vp = cardViewport.getBoundingClientRect(), ins = insets(), m = 24, v = cardCanvas.view;
  const area = { left: vp.left + m, right: vp.right - m, top: vp.top + ins.top + 12, bottom: vp.bottom - ins.bottom - m };
  const bar = cardViewport.querySelector('.cb-lens-bar')?.getBoundingClientRect();
  if (bar?.height) area.top = Math.max(area.top, bar.bottom + 12);
  const rs = [...cardStage.querySelectorAll('.cb-card.lens-on > .cb-shape, .cb-card.lens-on.cb-cell, .cb-lens-why, .cb-lens-no')].map(el => el.getBoundingClientRect()).filter(r => r.width);
  const clear = (lensPainter.barClearance || baseLens.barClearance)(cardStage, cardViewport);
  if (!rs.length) return clear > 0 ? { ...v, y: v.y + clear } : null;
  const u = { left: Math.min(...rs.map(r => r.left)), top: Math.min(...rs.map(r => r.top)), right: Math.max(...rs.map(r => r.right)), bottom: Math.max(...rs.map(r => r.bottom)) };
  const inside = u.left >= area.left && u.right <= area.right && u.top >= area.top && u.bottom <= area.bottom;
  if (state.lens.intent === 'flow' && !(inside && clear <= 0 && v.k >= FLOW_FLOOR)) return flowFrame(u, area, vp, v);
  if (inside && clear <= 0) return null;
  const aw = area.right - area.left, ah = area.bottom - area.top, uw = u.right - u.left, uh = u.bottom - u.top;
  // (the lit cards fit at this zoom: a pan; else zoom out until they do, around their middle)
  const f = Math.min(1, aw / uw, ah / uh), k = Math.max(0.2, v.k * f * (f < 1 ? 0.96 : 1));
  const sx = x => (x - vp.left - v.x) / v.k, sy = y => (y - vp.top - v.y) / v.k;
  if (k === v.k) {
    const dx = u.left < area.left ? area.left - u.left : u.right > area.right ? area.right - u.right : 0;
    const dy = Math.max(clear, u.top < area.top ? area.top - u.top : u.bottom > area.bottom ? area.bottom - u.bottom : 0);
    return { k, x: v.x + dx, y: v.y + dy };
  }
  const cx = (sx(u.left) + sx(u.right)) / 2, cy = (sy(u.top) + sy(u.bottom)) / 2;
  return { k, x: area.left - vp.left + aw / 2 - cx * k, y: area.top - vp.top + ah / 2 - cy * k };
}
// The order's camera (2026-11-27 night, 윤준우, 준협, the lab: the order zoomed out to 0.5 and cut off 나 at the start of
// the advisor meeting board): never under 0.6 (FLOW_FLOOR); the whole path when it fits, else the board's start and the
// first numbered card in view, the rest a pan away. u: the lit cards' box on screen, area: where they may stand
const FLOW_FLOOR = 0.6;
// (the whole path, and the goal it leads to when that fits too, is shown down to 0.5 rather than cut at 0.6; below that,
// as before, the start and the first card at 0.6. 2026-11-27 night check: at 1440x900 the order cut off the meeting's #3,
// the defense's #5 and LoP's #5 and goal, each of which fit whole between 0.5 and 0.6)
const FLOW_MIN = 0.5;
function flowFrame(u, area, vp, v) {
  const aw = area.right - area.left, ah = area.bottom - area.top;
  const sx = x => (x - vp.left - v.x) / v.k, sy = y => (y - vp.top - v.y) / v.k;
  const box = el => { const r = el.getBoundingClientRect(); return { l: sx(r.left), r: sx(r.right), t: sy(r.top), b: sy(r.bottom) }; };
  const U = { l: sx(u.left), r: sx(u.right), t: sy(u.top), b: sy(u.bottom) };
  const firstId = state.lens.items.find(x => x.step === 1)?.id;
  const firstEl = firstId && [...cardStage.querySelectorAll('.cb-card')].find(el => el.dataset.id === firstId);
  const F = firstEl ? box(firstEl.querySelector(':scope > .cb-shape') || firstEl) : U;
  // the board's start: its leftmost card, face or name (나 on the advisor meeting board), kept in view with the path
  const all = [...cardStage.querySelectorAll('.cb-card > .cb-shape, .cb-card.cb-cell, .cb-card > .cb-pname')].filter(el => el.getBoundingClientRect().width).map(box);
  const st = all.length ? all.reduce((m, b) => (b.l < m.l ? b : m)) : U;
  let W = { l: Math.min(st.l, U.l), r: Math.max(st.r, U.r), t: Math.min(st.t, U.t), b: Math.max(st.b, U.b) };
  // (whole at 0.5 means it fits at 0.5 itself; the 4% breathing room is only taken above that)
  const fitOf = B => Math.min(aw / Math.max(1, B.r - B.l), ah / Math.max(1, B.b - B.t));
  const goalEl = cardStage.querySelector('.cb-card.kind-goal');
  const G = goalEl?.getBoundingClientRect().width ? box(goalEl.querySelector(':scope > .cb-shape') || goalEl) : null;
  const WG = G ? { l: Math.min(W.l, G.l), r: Math.max(W.r, G.r), t: Math.min(W.t, G.t), b: Math.max(W.b, G.b) } : W;
  const most = v.k < FLOW_FLOOR ? FLOW_FLOOR : v.k;
  let k = FLOW_FLOOR;
  if (fitOf(WG) >= FLOW_MIN) { W = WG; k = Math.min(most, Math.max(FLOW_MIN, fitOf(WG) * 0.96)); }
  else if (fitOf(W) >= FLOW_MIN) k = Math.min(most, Math.max(FLOW_MIN, fitOf(W) * 0.96));
  // where the view stands now at the new zoom (zoomed round the area's middle), then the least move that brings the
  // start and the path in, or, when they do not fit, the start at the left edge with the first card in
  const cx = (area.left + area.right) / 2 - vp.left, cy = (area.top + area.bottom) / 2 - vp.top;
  let x = cx - (cx - v.x) * (k / v.k), y = cy - (cy - v.y) * (k / v.k);
  const L = area.left - vp.left, R = area.right - vp.left, T = area.top - vp.top, B = area.bottom - vp.top;
  if ((W.r - W.l) * k <= aw) { if (W.l * k + x < L) x = L - W.l * k; else if (W.r * k + x > R) x = R - W.r * k; }
  else { x = L - W.l * k; if (F.r * k + x > R) x = R - F.r * k; }
  if ((W.b - W.t) * k <= ah) { if (W.t * k + y < T) y = T - W.t * k; else if (W.b * k + y > B) y = B - W.b * k; }
  else { y = T - W.t * k; if (F.b * k + y > B) y = B - F.b * k; }
  return { k, x, y };
}
// The board changed under the lens (the AI redrew it while the flow showed: two lit cards left the screen on the LoP
// board): once the cards have glided, the camera follows the lit cards if some left the screen, unless the user moved the
// view meanwhile
function reframeLens() {
  clearTimeout(reframeLens.timer);
  reframeLens.timer = setTimeout(() => { const held = state.lensView; if (state.lens && held && sameView(cardCanvas.view, held.set || held.before)) frameLens(); }, (cardBoard.settling || 0) + 80);
}
function clearLens({ restore = true } = {}) {
  state.lens = null; lensAsk++; showLens();
  const held = state.lensView; state.lensView = null;
  if (!restore || !held?.set) return;
  // (back only when the view is still where the lens put it: a pan or a zoom since is the user's)
  const back = () => { if (sameView(cardCanvas.view, held.set)) cardCanvas.animateTo(held.before); };
  const wait = held.until - performance.now();
  if (wait > 0) setTimeout(back, wait + 20); else back();
}
// once the answer to the lens question has come (and the AI is done), the cards it speaks of take over: the small model
// reads the answer against the board's cards (lib/lens-overhear.mjs); without it (mock, old server, failure) the card
// names written in the answer; an answer that names nothing on the board leaves the code's picks
function refineLens() {
  const lens = state.lens;
  if (!lens?.waiting || lens.planId !== state.current?.id || runActive(state.current?.runtime)) return;
  const reply = (state.current.messages || []).filter(m => m.role === 'assistant' && !m.system && m.text && Date.parse(m.at || 0) >= lens.sentAt - 1000).at(-1);
  if (!reply) return;
  state.lens = { ...lens, waiting: false };
  const plan = state.current.plan, planId = state.current.id, has = id => plan.nodes.some(n => n.id === id);
  const apply = items => {
    if (state.lens?.token !== lens.token || !items.length) return;
    state.lens = { ...state.lens, items: lensContract(state.lens.intent, items), fromAnswer: true };
    showLens(); frameLens();
  };
  const byNames = () => { const why = new Map(lens.items.map(x => [x.id, x.why])); apply(namedIn(plan, reply.text).slice(0, 3).map(id => ({ id, why: why.get(id) || '' }))); };
  api(`/plans/${planId}/lens`, 'POST', { text: lens.question || '', reply: reply.text, intent: lens.intent })
    .then(out => { const items = (out?.ids || []).filter(x => has(x?.id)).slice(0, 3).map(x => ({ id: x.id, why: String(x.why || '') })); if (items.length) apply(items); else byNames(); })
    .catch(byNames);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && state.lens) clearLens(); });
// the count of new and changed cards, with one button to confirm them all
// '확인 필요' items (open, not memos, not done) are counted too: 모두 확인 settles them (2026-11-25, the user)
const openIds = plan => (plan?.nodes || []).filter(n => n.data?.status === 'open' && !n.done && !['memo', 'person'].includes(cardKind(n))).map(n => n.id);
function renderCardChanges(plan, changes = new Map()) {
  const bar = $('#change-bar'), kinds = plan && !state.viewKey ? [...changes.values()].map(c => c.kind) : [];
  const open = plan && !state.viewKey ? openIds(plan).length : 0;
  const fresh = kinds.filter(k => k === 'new').length, changed = kinds.length - fresh;
  bar.hidden = !kinds.length && !open;
  bar.innerHTML = kinds.length || open ? `${fresh ? `<span class="cb-count new"><i></i>새로 ${fresh}</span>` : ''}${changed ? `<span class="cb-count changed"><i></i>바뀜 ${changed}</span>` : ''}${open ? `<span class="cb-count open">확인 필요 ${open}</span>` : ''}<button type="button" id="change-all" title="새로 생기거나 바뀐 항목의 표시와 '확인 필요'를 모두 지웁니다">모두 확인</button>` : '';
}

// While a drawing runs, each sheet being drawn shows its in-progress image; a plan
// drawn for the first time gets its overview this way too.
function withPreviews(plan, previews) {
  if (!previews || (plan && plan.version !== 5 && plan.nodes?.length)) return plan;
  const image = id => previews[id] && { id: `preview-${id}-${previews[id].at}`, url: previews[id].url, width: previews[id].width, height: previews[id].height, preview: true, ...(previews[id].sketch ? { look: 'sketch' } : {}) };
  const base = plan || { version: 5, nodes: [] };
  if (!base.image && !previews.overview) return plan;
  return { ...base, version: 5, image: image('overview') || base.image, sheets: (base.sheets || []).map(sheet => ({ ...sheet, image: image(sheet.id) || sheet.image })) };
}
function renderSheetTabs(sheets) {
  const tabs = $('#sheet-tabs'), esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  tabs.hidden = sheets.length < 2;
  tabs.innerHTML = sheets.length < 2 ? '' : sheets.map(s => `<button type="button" role="tab" class="sheet-tab${s.id === state.sheet ? ' active' : ''}" aria-selected="${s.id === state.sheet}" data-sheet="${esc(s.id)}">${esc(s.label)}${s.period ? `<span class="period">${esc(s.period)}</span>` : ''}</button>`).join('');
}
// Opening a detail sheet from the overview zooms into its region first; going back
// starts the overview zoomed on that region and glides out to the whole map.
function showSheet(id) {
  if (state.sheet === id || state.sheetMoving) return;
  const from = state.sheet, overview = currentPlanImage();
  const region = id => overview?.regions?.[id] && overview.width ? regionBox(overview, overview.regions[id]) : null;
  if (from === 'overview' && region(id)) {
    state.sheetMoving = true;
    canvas.focus(region(id), insets(), 4, () => { state.sheetMoving = false; state.sheet = id; drawPlan({ refit: true }); });
    return;
  }
  state.sheet = id; drawPlan({ refit: true });
  if (id === 'overview' && region(from)) {
    const whole = canvas.fitView(overview.width, overview.height, 28, insets());
    state.sheetMoving = true;
    canvas.set(canvas.focusView(region(from), insets(), 4));
    canvas.animateTo(whole, () => { state.sheetMoving = false; });
  }
}
const currentPlanImage = () => (state.viewKey && state.versionPlans.get(state.viewKey)?.image) || (state.current?.pending || state.current?.plan)?.image || null;
const regionBox = (img, r) => ({ x: r.x * img.width, y: r.y * img.height, w: r.w * img.width, h: r.h * img.height });
function renderSheetRegions(sheets, img) {
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const regions = img?.regions || {};
  $('#sheet-regions').innerHTML = sheets.filter(s => s.id !== 'overview' && regions[s.id]).map(s => {
    const r = regions[s.id];
    return `<button type="button" class="sheet-region" data-sheet="${esc(s.id)}" style="left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%" aria-label="${esc(s.label)} 세부 그림 열기" title="${esc(s.label)}${s.period ? ` (${esc(s.period)})` : ''} 세부 그림 보기"><span class="open">${esc(s.number)} 세부 그림 보기</span></button>`;
  }).join('');
}
// Lab members' faces used to be laid over the face circles the image model drew (the model could not match five
// attached portraits to five names). Off since 2026-11-14 (사용자): the drawing is shown as the image model made it.
function renderFaces() { $('#face-patches').innerHTML = ''; }
// no lab photos on drawings the app redraws either
const LAB_FACES = new Map();
// The items of a drawing as click targets: a click adds the item to the chat as a reference, like a node of
// the vector diagram. The boxes come from the same layout as the faces and the key-schedule highlight.
// Items to carry out also get a tick in their top-left corner (the top-right one is a gap's "?") (shown on hover or selection, always once done):
// pressing it marks the item done without adding a reference. Not on an earlier drawing opened from the chat.
// the last options, so the sketch toggle can draw the items again over the other picture
let hitOptions = {};
function renderNodeHits(img, plan, options = {}) {
  hitOptions = options;
  const { tickable = true } = options;
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const boxes = img && !img.preview ? img.layout?.nodes || {} : {};
  const names = new Map((plan?.nodes || []).map(node => [node.id, node.name]));
  const byId = new Map((plan?.nodes || []).map(node => [node.id, node]));
  // near or past its date: the app's own drawing shows it on the card; a drawing it does not redraw gets it here
  const redrawn = !!img?.scene?.clean && !state.showSketch;
  // (2026-11-08, 동혁: badges on every card near its date made it all look urgent; the order to work in is the
  // key schedule's to-do list, and the drawing only shows where a picked item sits)
  // Only the to-do list's first two are marked, on a drawing the app does not redraw too (the app's drawing marks them)
  // (2026-11-15, 동혁: no "1 지금", "2 다음" marks on the drawing: picking a to-do in the key schedule shows where it is)
  const firsts = [];
  const urgent = id => { const r = firsts.indexOf(id); return r < 0 ? null : { level: `next r${r + 1}`, badge: NEXT_LOOK[r].badge, look: NEXT_LOOK[r] }; };
  // the same blue as the app's drawing
  const ramp = id => { const k = urgent(id)?.look; return k ? `${k.stroke ? `;--u-stroke:${k.stroke};--u-width:${k.width}px` : ''};--u-fill:${k.fill};--u-edge:${k.edge};--u-ink:${k.ink}` : ''; };
  // finished work drawn as one card (a done bundle): one mark for the card, not one per line stacked down its edge
  // (2026-11-20, P18 고칠점 7·13); a line's own tick still shows when it is pointed at, so one item can be undone
  const folded = new Map((img?.bundles || []).filter(ids => ids.length > 1 && ids.every(id => byId.get(id)?.done && boxes[id])).flatMap(ids => ids.map(id => [id, ids])));
  const dayOf = node => node?.done && node.doneAt ? new Date(node.doneAt).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' }).replace(/\.\s*/g, '/').replace(/\/$/, '') : '';
  const tick = (id, b) => {
    const node = byId.get(id);
    if (!tickable || !node || !DONE_KINDS.has(node.kind || node.type)) return '';
    const on = !!node.done, label = `${node.name} ${on ? '완료 취소' : '완료로 표시'}`;
    // a done item carries a stamp with the day it was done, over its tick (2026-11-11: a grey card alone did not
    // say when). The day is the board's own (its virtual day in the experiment).
    if (folded.has(id)) return `<button type="button" class="done-toggle on folded" data-id="${esc(id)}" aria-pressed="true" aria-label="${esc(label)}" title="${esc(label)}" style="left:${b.x * 100}%;top:${b.y * 100}%">✓</button>`;
    const day = dayOf(node);
    const stamp = day ? `<span class="done-stamp" style="left:${b.x * 100}%;top:${b.y * 100}%" aria-hidden="true"><b>${esc(day)}</b>완료</span>` : '';
    // a stamped item shows the stamp alone, not the tick under it; pointing at it says another press undoes it
    // (2026-11-15, 사용자: 도장이 찍히면 체크 표시를 없애고, 다시 누르면 완료 해제된다는 것을 피드포워드로)
    return `<button type="button" class="done-toggle${on ? ' on' : ''}${day ? ' stamped' : ''}" data-id="${esc(id)}" aria-pressed="${on}" aria-label="${esc(label)}" title="${esc(label)}${day ? ` (${esc(day)} 완료 · 다시 누르면 완료 해제)` : ''}" style="left:${b.x * 100}%;top:${b.y * 100}%">✓</button>${stamp}`;
  };
  // a group drawn as a detail sheet's region stays the region (a click opens that sheet)
  const regions = Object.values(img?.regions || {});
  const overlap = (a, b) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 0 && h > 0 ? w * h / (a.w * a.h + b.w * b.h - w * h) : 0; };
  for (const [id, b] of Object.entries(boxes)) if (regions.some(r => overlap(b, r) > 0.5)) names.delete(id);
  // larger boxes first, so a small card inside a big group is on top
  $('#node-hits').classList.toggle('clean', redrawn);
  $('#node-hits').innerHTML = Object.entries(boxes).filter(([id]) => names.has(id)).sort(([, a], [, b]) => b.w * b.h - a.w * a.h).map(([id, b]) =>
    `<button type="button" class="node-hit${byId.get(id)?.done ? ' done' : ''}${urgent(id) ? ` urgent ${urgent(id).level}` : ''}" data-id="${esc(id)}" aria-pressed="false" aria-label="${esc(names.get(id))} 참조${urgent(id) ? ` (${urgent(id).badge})` : ''}" title="${esc(names.get(id))} — 눌러서 대화에 참조" style="left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * 100}%;height:${b.h * 100}%${ramp(id)}">${urgent(id) ? `<span class="urgent-badge">${urgent(id).badge}</span>` : ''}</button>${tick(id, b)}`).join('');
  // the one mark of each folded card, at the card's top-left: the latest day's stamp, or a plain tick without days
  if (tickable) $('#node-hits').insertAdjacentHTML('beforeend', [...new Set(folded.values())].filter(ids => names.has(ids[0])).map(ids => {
    const bs = ids.map(id => boxes[id]), x = Math.min(...bs.map(b => b.x)), y = Math.min(...bs.map(b => b.y));
    const days = ids.map(id => byId.get(id)).filter(n => n.doneAt).sort((a, b) => String(a.doneAt).localeCompare(String(b.doneAt)));
    const day = days.length ? dayOf(days.at(-1)) : '';
    return day ? `<span class="done-stamp" style="left:${x * 100}%;top:${y * 100}%" aria-hidden="true"><b>${esc(day)}</b>완료</span>` : `<span class="done-mark" style="left:${x * 100}%;top:${y * 100}%" aria-hidden="true">✓</span>`;
  }).join(''));
  // a changed item's dot on the app's drawing: pressing it confirms the change (its marks go)
  const tags = img && !img.preview && !state.showSketch && !state.viewKey ? state.changeTags || [] : [];
  $('#node-hits').insertAdjacentHTML('beforeend', tags.map(t => `<button type="button" class="change-hit" data-ids="${esc(t.nodeIds.join(' '))}" aria-label="${esc(t.label)}: 눌러서 확인" title="${esc(t.label)} — 눌러서 확인 (취소선과 표시가 사라집니다)" style="left:${t.x * 100}%;top:${t.y * 100}%;width:${t.w * 100}%;height:${t.h * 100}%"></button>`).join(''));
  // A drawing the image model drew (not the app) gets the same dots over it, on its cards' bottom border, from where
  // the cards were found (2026-11-11, 진태규's pilot: on these drawings nothing said what was new or had changed).
  // The dot sits in the card's top right corner (filled: new, a ring: changed). It opens into its word (새로/바뀜) under the pointer, and says what the item said before when it changed;
  // pressing it confirms the change.
  if (img && !img.preview && !img.scene?.clean && !state.viewKey) {
    const changes = planChanges(plan, state.current?.seen), shownIds = new Set([...names.keys()]);
    $('#node-hits').insertAdjacentHTML('beforeend', [...changes].filter(([id]) => boxes[id] && shownIds.has(id)).map(([id, c]) => {
      const b = boxes[id], label = c.kind === 'new' ? '새로' : '바뀜';
      const before = [...c.was.values(), ...c.gone].filter(Boolean);
      const what = c.kind === 'new' ? `${names.get(id)}: 새로 생김` : `${names.get(id)}: 바뀜${before.length ? ` (전: ${before.join(', ')})` : ''}`;
      // what a changed item said before, struck through in gray inside the card, on a strip of the card's own color
      // along its bottom: the picture's words cannot be struck through, they are part of the picture (trial, 2026-11-15)
      // One line, cut short when it is long, the dates first (they are short, so what is cut is the long name); the
      // whole of it opens over the card while the card is pointed at or picked (showGapMarks).
      const dated = t => /\d{1,2}\/\d{1,2}/.test(t) ? 0 : 1;
      before.sort((p, q) => dated(p) - dated(q));
      const was = c.kind !== 'new' && before.length ? `<span class="change-was" data-id="${esc(id)}" style="left:${b.x * 100}%;top:${(b.y + b.h) * 100}%;width:${b.w * 100}%"><span style="background:${cardColor(b)}">${esc(before.join(' · '))}</span></span>` : '';
      return `${was}<span class="change-anchor" style="left:${(b.x + b.w) * 100}%;top:${b.y * 100}%"><button type="button" class="change-hit change-chip ${c.kind === 'new' ? 'new' : 'changed'}" data-ids="${esc(id)}" aria-label="${esc(what)}: 눌러서 확인" title="${esc(what)} — 눌러서 확인 (표시가 사라집니다)"><span>${label}</span></button></span>`;
    }).join(''));
  }
  renderChangeBar(img, plan);
}
// The color of a card of the picture near its bottom border, read from the picture itself (the lightest of a few
// places, so a letter or the border is not taken for it); white while the picture cannot be read.
let colorCanvas = null, colorWait = null;
function cardColor(b) {
  try {
    const im = rasterImage;
    // not loaded yet: white for now, and the marks are drawn again once it is
    if (!im?.complete || !im.naturalWidth) {
      if (im && colorWait !== im) { colorWait = im; im.addEventListener('load', () => { colorWait = null; renderNodeHits(state.rasterImage, state.rasterPlan, hitOptions); }, { once: true }); }
      return 'rgba(255,255,255,.92)';
    }
    if (colorCanvas?.src !== im.currentSrc) {
      const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
      const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(im, 0, 0);
      colorCanvas = { src: im.currentSrc, ctx, w: cv.width, h: cv.height };
    }
    const { ctx, w, h } = colorCanvas;
    const at = [0.2, 0.35, 0.5, 0.65, 0.8].map(fx => ctx.getImageData(Math.round((b.x + b.w * fx) * w), Math.round((b.y + b.h * 0.9) * h), 1, 1).data);
    const [r, g, bl] = at.sort((p, q) => (q[0] + q[1] + q[2]) - (p[0] + p[1] + p[2]))[0];
    return `rgb(${r},${g},${bl})`;
  } catch { return 'rgba(255,255,255,.92)'; }
}
// How many items are new and how many changed, over the drawing, with one button that confirms them all: pressing
// the marks one by one was a chore (2026-11-15, 동혁). It also says what the two dots mean (filled: new, a ring: changed). Shown only while the
// drawing shows the marks (not on an earlier drawing, a preview, or the sketch under the app's drawing).
function renderChangeBar(img, plan) {
  const bar = $('#change-bar');
  const shown = plan && img && !img.preview && !state.viewKey && !(img.scene?.clean && state.showSketch);
  const kinds = shown ? [...planChanges(plan, state.current?.seen).values()].map(c => c.kind) : [];
  const fresh = kinds.filter(k => k === 'new').length, changed = kinds.length - fresh;
  bar.hidden = !kinds.length;
  bar.innerHTML = kinds.length ? `${fresh ? `<span class="cb-count new"><i></i>새로 ${fresh}</span>` : ''}${changed ? `<span class="cb-count changed"><i></i>바뀜 ${changed}</span>` : ''}<button type="button" id="change-all" title="새로 생기거나 바뀐 항목의 표시를 모두 지웁니다">모두 확인</button>` : '';
}
$('#change-bar').addEventListener('click', e => {
  if (!e.target.closest('#change-all') || !state.rasterPlan) return;
  if (state.cardBoard) return cardBoard.locked ? undefined : confirmAll();
  confirmChange([...planChanges(state.rasterPlan, state.current?.seen).keys()]);
});
// The card board's 모두 확인: the new and changed marks go, and the '확인 필요' items are settled (told in the chat)
async function confirmAll() {
  if (!state.current || state.viewKey) return;
  const plan = state.rasterPlan, open = openIds(plan), seen = [...planChanges(plan, state.current.seen).keys()];
  try {
    if (open.length) { const rec = await api(`/plans/${state.current.id}/settle`, 'POST', { nodeIds: open }); if (state.current?.id === rec.id) state.current = rec; }
    const after = [...planChanges(normalizePlan(state.current.plan), state.current.seen).keys()];
    if (after.length || seen.length) return confirmChange(after.length ? after : seen);
    drawPlan(); renderMessages();
  } catch (e) { alert(e.message || '확인을 저장하지 못했습니다.'); }
}
// The user confirms a change shown on the drawing: the server remembers the item as it is now.
async function confirmChange(ids) {
  if (!state.current || state.viewKey || !ids.length) return;
  try {
    // the server takes 50 items at a time
    const id = state.current.id;
    let rec = null;
    for (let i = 0; i < ids.length; i += 50) rec = await api(`/plans/${id}/seen`, 'POST', { nodeIds: ids.slice(i, i + 50) });
    if (state.current?.id === rec.id) { state.current = rec; drawPlan(); }
  } catch (e) { alert(e.message || '확인을 저장하지 못했습니다.'); }
}
// Ticks an item done (or back). The server keeps it out of the plan's versions and leaves a line in the chat.
async function toggleDone(id) {
  const plan = state.current?.plan, node = plan?.nodes?.find(n => n.id === id);
  if (!node || state.viewKey) return;
  try {
    const rec = await api(`/plans/${state.current.id}/done`, 'POST', { nodeId: id, done: !node.done });
    if (state.current?.id === rec.id) { state.current = rec; drawPlan(); renderMessages(); }
  } catch (e) { alert(e.message || '완료 표시를 저장하지 못했습니다.'); }
}
// Blanks for missing information, drawn by the app next to their item (found by requestLayout), so a
// known gap shows however the image model drew the item. An item still to be confirmed gets a "?".
function renderGapMarks(img, plan, extra = []) {
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const boxes = img && !img.preview ? img.layout?.nodes || {} : {};
  // No dashed ring of an item still to be confirmed (2026-11-15). The work's tags (기한, 담당, other blanks) are back
  // (2026-11-16, 사용자: 할 일의 꼬리표는 다 남겨 둔다; 없앨 것은 메모 카드의 꼬리표뿐, gaps.js cardTags). The late tag stays.
  const gaps = new Map();
  const names = new Map((plan?.nodes || []).map(node => [node.id, node.name]));
  const shown = id => !!document.querySelector(`#node-hits .node-hit.selected[data-id="${CSS.escape(id)}"]`);
  // the app's drawing shows them itself (dashed, orange while pointed at): no marks over it
  const own = !!img?.scene?.clean && !state.showSketch;
  // a step drawn inside another card gets no tags: the card it is in is the unit with a 기한 and a 담당자
  const nested = nestedIds(boxes), parts = new Set((plan?.nodes || []).filter(partOf).map(node => node.id));
  const tags = img && !img.gapTexts ? cardTags(plan, extra, img) : new Map();
  // a late piece of work says so with the same tags, always, as the app's drawing does on its card (2026-11-13:
  // a drawing the image model drew did not say it); picking the card unfolds what it holds up (renderDelayBands)
  const late = own ? new Map() : drawnDelay(img, plan)?.late || new Map();
  const people = new Set((plan?.nodes || []).filter(n => (n.kind || n.type) === 'person').map(n => n.id));
  const faceBoxes = [...Object.entries(boxes).filter(([id]) => people.has(id)).map(([, f]) => f), ...(img?.layout?.faces || [])];
  const ids = [...new Set([...gaps.keys(), ...tags.keys(), ...late.keys()])].filter(id => boxes[id] && !nested.has(id) && !parts.has(id));
  $('#gap-marks').innerHTML = own ? '' : ids.map(id => {
    const b = boxes[id], g = gaps.get(id), what = g ? (g.fields.length ? `${g.fields.join(', ')} 미정` : '확인 필요') : '';
    // the card's tags (기한, 담당, other blanks) sit on its top border, right of center, nearly all above it, so the
    // words inside stay clear; the done tick (top left), the D-day badge (bottom right) and the change tags (bottom
    // border) keep their places (2026-11-11, 동혁). A drawing that wrote the blanks on its cards gets none.
    // The late tag comes last, nearest the corner, where the app's drawing puts it.
    const chips = (tags.get(id) || []).map(t => `<span class="gap-chip${t.open ? '' : ' known'}">${esc(t.field)}: ${esc(t.value)}</span>`).join('')
      + (late.has(id) ? `<span class="gap-chip late">${late.get(id) > 0 ? `${late.get(id)}일 늦음` : '시간 지남'}</span>` : '');
    // the dashed ring shows only for the item pointed at or picked; the tags always show
    const ring = g ? `<div class="gap-mark${shown(id) ? ' show' : ''}" data-id="${esc(id)}" title="${esc(names.get(id) || '')} — ${esc(what)}" style="left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * 100}%;height:${b.h * 100}%"><span class="sr-only">${esc(names.get(id) || '')}: ${esc(what)}</span></div>` : '';
    // a face (with its name) right above the card's top right, where the tags sit, would be covered: the tags hang
    // under the card's bottom border instead (2026-11-15: the tags covered 이서연's and 박민준's names)
    // Any face standing over the card, however far up, sends the tags under it: the person's arrow comes down into the
    // card's top, and the tags there pushed it round the board and covered it (2026-11-16: "나"의 화살표가 가려짐)
    // or when more of its lines come from above than from below (plan-links.js tagsGoUnder, the same rule the lines keep)
    const under = chips && tagsGoUnder(id, b, faceBoxes, plan?.links, other => boxes[other] || null);
    // wider than the card: centred on it, not hanging off its left end over the face beside it (plan-links.js tagBlock)
    const center = chips && tagBlock([...(tags.get(id) || []).map(t => `${t.field}: ${t.value}`), ...(late.has(id) ? ['00일 늦음'] : [])], b.w * (img?.width || 1), markScale(img)).center;
    return `${ring}${chips ? `<span class="gap-anchor${under ? ' under' : ''}${center ? ' center' : ''}" data-id="${esc(id)}" style="left:${(center ? b.x + b.w / 2 : b.x + b.w) * 100}%;top:${(under ? b.y + b.h : b.y) * 100}%"><span class="gap-chips" title="${esc(names.get(id) || '')}${what ? ` — ${esc(what)}` : ''}">${chips}</span></span>` : ''}`;
  }).join('');
}
// The delay on a drawing the image model drew; the app's own drawing draws it itself. Not on a picture still
// being drawn, nor on an earlier drawing opened from the chat (what was done then is not what is done now).
function drawnDelay(img, plan) {
  if (!img || img.preview || !plan || state.viewKey || (img.scene?.clean && !state.showSketch)) return null;
  return delayImpact(plan, appToday(), appTime());
}
// What a late item holds up, over a drawing the image model drew (2026-11-13, 동혁: the app's own drawing showed
// it, a drawn picture did not). As there: from the late card along the arrows to the next fixed deadline, one soft
// shape wrapped round the cards it reaches, pale where it starts and deeper toward the deadline, the last work it
// reaches ringed and tagged "영향", and nothing until the late card is picked (showGapMarks unfolds it). The
// picture's own arrows are not known, so the shape runs straight from card to card. It cannot lie behind the
// cards here, so the cards are cut out of it (it shows round them and between them) and it is multiplied into
// the picture, so the picture's lines stay dark under it.
function renderDelayBands(img, plan) {
  const layer = $('#delay-layer');
  const delay = drawnDelay(img, plan), found = img?.layout?.nodes || {};
  if (!delay?.edges?.size) { layer.innerHTML = ''; return; }
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const W = img.width, H = img.height, s = Math.max(W, H) / 1536;
  const box = id => (found[id] ? regionBox(img, found[id]) : null), mid = b => [b.x + b.w / 2, b.y + b.h / 2];
  const all = [...delay.edges].map(e => e.split('>')).filter(([a, b]) => box(a) && box(b));
  const pad = 14 * s, round = pad + 10 * s, out = [];
  // the cards it passes are cut out too, so it runs behind them (not over a card it does not reach); a group's box
  // (with cards inside it) is not a card
  const inside = (a, b) => a !== b && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
  const leaves = Object.keys(found).filter(id => !Object.values(found).some(other => inside(other, found[id])));
  [...delay.late.keys()].forEach((start, n) => {
    // only the delay that runs from this late work: the edges reachable from it on this drawing
    const from = new Set([start]);
    for (let grew = true; grew;) { grew = false; for (const [a, b] of all) if (from.has(a) && !from.has(b)) { from.add(b); grew = true; } }
    const edges = all.filter(([a]) => from.has(a));
    if (!edges.length) return;
    const ids = [...new Set(edges.flat())], outOf = new Set(edges.map(([a]) => a)), into = new Set(edges.map(([, b]) => b));
    const step = new Map(ids.filter(id => !into.has(id)).map(id => [id, 0]));
    for (let grew = true; grew;) { grew = false; for (const [a, b] of edges) if (step.has(a) && (!step.has(b) || step.get(b) < step.get(a) + 1) && step.get(a) + 1 <= ids.length) { step.set(b, step.get(a) + 1); grew = true; } }
    const last = Math.max(1, ...step.values()), tone = id => delayTone((step.get(id) ?? 0) / last), k = `dl${n}`;
    const rect = (b, grow, attrs) => `<rect x="${b.x - grow}" y="${b.y - grow}" width="${b.w + 2 * grow}" height="${b.h + 2 * grow}" ${attrs}/>`;
    const defs = [
      `<filter id="${k}-goo" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><feGaussianBlur in="SourceGraphic" stdDeviation="${11 * s}"/><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -10"/></filter>`,
      `<mask id="${k}-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="white"/>${[...new Set([...ids, ...leaves])].map(id => rect(box(id), 0, `rx="${10 * s}" fill="black"`)).join('')}</mask>`,
    ];
    const cards = ids.map(id => rect(box(id), pad, `rx="${round}" fill="${tone(id)}"`));
    const lines = edges.map(([a, b], i) => {
      const [x1, y1] = mid(box(a)), [x2, y2] = mid(box(b));
      defs.push(`<linearGradient id="${k}-l${i}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2 === x1 && y2 === y1 ? x2 + 1 : x2}" y2="${y2}"><stop offset="0" stop-color="${tone(a)}"/><stop offset="1" stop-color="${tone(b)}"/></linearGradient>`);
      return `<path d="M${x1},${y1} L${x2},${y2}" fill="none" stroke="url(#${k}-l${i})" stroke-width="${30 * s}" stroke-linecap="round"/>`;
    });
    // the last work it reaches (no line out of it in this stream): ringed, and tagged on its top border
    const ends = ids.filter(id => !outOf.has(id));
    const rings = ends.map(id => rect(box(id), 5 * s, `rx="${round - pad + 5 * s}" fill="none" stroke="${DELAY_FLOW.end}" stroke-width="${3 * s}"`));
    const [ox, oy] = mid(box(start));
    out.push(`<svg class="delay-band" data-start="${esc(start)}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true" style="transform-origin:${(ox / W) * 100}% ${(oy / H) * 100}%"><defs>${defs.join('')}</defs><g mask="url(#${k}-cut)"><g filter="url(#${k}-goo)">${cards.join('')}${lines.join('')}</g></g>${rings.join('')}</svg>`);
    for (const id of ends) out.push(`<span class="delay-anchor" data-start="${esc(start)}" style="left:${(found[id].x + found[id].w / 2) * 100}%;top:${found[id].y * 100}%"><span class="delay-chip">영향</span></span>`);
  });
  layer.innerHTML = out.join('');
}
// The plan's links over a drawing the image model drew without lines (image.linksByApp; 2026-11-13, 동혁: the
// model drew a link to the wrong card). From card to card where the cards were found, as soft curves like the
// reference drawing's: navy, solid, all with a head, a person's to the nearest few of the work they do. They run behind the cards (every card and face is cut out of them), so a line
// never covers a card's words. Until the cards are found (a few seconds after the drawing) there are none.
let linkLayerKey = null;
function renderPlanLinks(img, plan) {
  const drawn = img?.linksByApp && !img.preview && !(img.scene?.clean && !state.showSketch);
  const marks = drawn && img.layout && !img.layout.ink ? pictureMarks(img, plan) : null;
  // the cards that carry a 바뀜/새로 tag, for the arrowheads to keep off it
  const changedIds = drawn && !img.scene?.clean && !state.viewKey ? [...planChanges(plan, state.current?.seen).keys()] : [];
  // The lines are laid out again only when what they depend on changes (a face picked included): marking an item done
  // redrew the board and laid every line out again, a second or more of waiting after each tick (2026-11-15, 동혁; the
  // same day 사용자: 완료 버튼을 누르면 선을 다시 그어 렉 걸리듯 느림, fixed here too and merged into this one).
  const linkKey = drawn ? JSON.stringify([img.id, img.showOwner || null, img.layout, !!marks, changedIds, plan.links, (plan.nodes || []).map(n => [n.id, n.kind || n.type, n.name, n.date || null, n.data?.status || null, n.data?.partOf || null])]) : '';
  if (linkKey !== linkLayerKey) { linkLayerKey = linkKey; $('#link-layer').innerHTML = drawn ? linkLayerSvg({ ...(marks ? { ...img, layout: { ...img.layout, ink: marks } } : img), changedIds }, plan) : ''; }
  { const keys = new Set(state.references.map(referenceKey)); document.querySelectorAll('#link-layer [data-link]').forEach(el => el.classList.toggle('selected', keys.has(referenceKey({ kind: 'link', id: el.dataset.link })))); }
  animatePictureEdit(img);
}
// What a picture holds besides its cards (its title, headings), for the lines to keep off, when the server has not
// kept it with the picture: an earlier version opened from the chat, a picture drawn before it was kept (2026-11-14,
// 동혁: the sixth drawing, opened again, still had its line through the title). Found once from the shown picture.
const pictureMarksFound = new Map();
function pictureMarks(img, plan) {
  if (pictureMarksFound.has(img.id)) return pictureMarksFound.get(img.id);
  pictureMarksFound.set(img.id, null);
  const picture = new Image();
  picture.onload = () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = img.width; canvas.height = img.height;
      const pen = canvas.getContext('2d', { willReadFrequently: true });
      pen.drawImage(picture, 0, 0, img.width, img.height);
      const { data } = pen.getImageData(0, 0, img.width, img.height);
      pictureMarksFound.set(img.id, pictureInk({ width: img.width, height: img.height, channels: 4, pixels: data }, img.layout));
      if (state.rasterImage?.id === img.id) renderPlanLinks(state.rasterImage, state.rasterPlan || plan);
    } catch { /* drawn without the marks */ }
  };
  picture.src = img.url;
  return null;
}
// A picture the image model drew, changed card by card (lib/picture-edit.mjs): the places drawn again (a new card,
// changed words, a card taken off) show the picture the user was reading and fade into the new one, so the user
// sees what came, as the app's own drawings slide and fade (animateSceneEdit). The rest is the same picture.
let pictureBefore = null;
function animatePictureEdit(img) {
  const layer = $('#patch-layer'), before = pictureBefore;
  if (!img || img.preview || img.scene) { pictureBefore = null; layer.innerHTML = ''; return; }
  if (before?.id === img.id) return;
  pictureBefore = { id: img.id, url: img.url, width: img.width, height: img.height };
  layer.innerHTML = '';
  const edit = img.edited;
  if (!before || !edit?.picture || edit.from !== before.id || !edit.patches?.length || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  for (const p of edit.patches) {
    const x = p.x * img.width, y = p.y * img.height, w = p.w * img.width, h = p.h * img.height;
    const el = document.createElement('div');
    Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, backgroundImage: `url("${before.url}")`, backgroundSize: `${before.width}px ${before.height}px`, backgroundPosition: `${-x}px ${-y}px`, opacity: '1' });
    layer.appendChild(el);
    requestAnimationFrame(() => requestAnimationFrame(() => { el.style.opacity = '0'; }));
    el.addEventListener('transitionend', () => el.remove(), { once: true });
  }
}
// Positions of items and faces in each shown image, asked once per image.
const layoutAsks = new Set();
function requestLayout(sheetId, img) {
  // a picture found before its marks were found (image.layout.ink: its title, headings) is asked once more for them
  if (state.mock || !img || img.preview || (img.layout && (img.layout.ink || !img.linksByApp)) || layoutAsks.has(img.id) || state.current?.pending) return;
  layoutAsks.add(img.id);
  const id = state.current.id;
  api(`/plans/${id}/layout`, 'POST', { sheet: sheetId }).then(rec => { if (state.current?.id === rec.id && !state.current.pending) { state.current = rec; drawPlan(); } }).catch(() => {});
}
// Highlight boxes over a drawing: everything outside them fades.
function renderRasterFocus(img, boxes, { outline = true } = {}) {
  const layer = $('#raster-focus');
  const off = !img || !boxes.length;
  layer.toggleAttribute('hidden', off);  // an <svg> has no hidden property
  if (off) { layer.innerHTML = ''; return; }
  // the clear window leaves room for an item's D-day ring and the badge half outside it
  const pad = 20, r = 18, rects = attrs => boxes.map(b => `<rect x="${b.x - pad}" y="${b.y - pad}" width="${b.w + 2 * pad}" height="${b.h + 2 * pad}" rx="${r}" ${attrs}/>`).join('');
  layer.setAttribute('viewBox', `0 0 ${img.width} ${img.height}`);
  layer.innerHTML = `<defs><mask id="raster-focus-mask"><rect width="${img.width}" height="${img.height}" fill="white"/>${rects('fill="black"')}</mask></defs><rect width="${img.width}" height="${img.height}" fill="rgba(255,255,255,.62)" mask="url(#raster-focus-mask)"/>${!outline ? '' : rects('fill="none" stroke="#2f6fe0" stroke-width="5"')}`;
}
// A key-schedule day on a drawing highlights its steps where the image shows them (found by requestLayout),
// and the board pans to them at the zoom it is at (2026-11-06, 동혁: no zooming in and out).
function applyRasterFocus(key, move) {
  const img = state.rasterImage;
  document.querySelectorAll('.ps-day, .ps-task, .ps-item, .ps-day-h').forEach(b => b.classList.toggle('active', b.dataset.key === key));
  document.querySelectorAll('.msg.checkin').forEach(b => b.classList.toggle('active', `msg:${b.dataset.msg}` === key));
  if (!img || img.preview) return;
  if (!img.layout) { requestLayout(state.sheet, img); return; }  // drawn again (and focused) when the positions arrive
  // where the app drew an item's D-day ring and badge (a little larger than the located box), the window
  // takes them in too, so a badge is not cut half bright, half faded
  const drawn = id => { const g = sceneLayer.querySelector(`.sc-urgent[data-node="${CSS.escape(String(id).split('~')[0])}"]`); try { return g?.getBBox(); } catch { return null; } };
  const widen = (b, r) => { if (!r) return b; const x0 = Math.min(b.x, r.x - 4), y0 = Math.min(b.y, r.y - 4), x1 = Math.max(b.x + b.w, r.x + r.width + 4), y1 = Math.max(b.y + b.h, r.y + r.height + 4); return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };
  const boxes = focusSteps(key).map(id => [id, img.layout.nodes?.[id] || img.layout.nodes?.[String(id).split('~')[0]]]).filter(([, b]) => b).map(([id, b]) => widen(regionBox(img, b), !sceneLayer.hidden ? drawn(id) : null));
  // steps drawn only on the overview: show them there
  if (!boxes.length && state.sheet !== 'overview') { state.sheet = 'overview'; state.focusMoveNext = move; drawPlan({ refit: true }); return; }
  if (!boxes.length && state.sheet === 'overview') {
    const ids = focusSteps(key), other = planSheets(normalizePlan(state.current.pending || state.current.plan)).find(sheet => sheet.id !== 'overview' && ids.some(id => sheet.image?.layout?.nodes?.[id]));
    if (other) { state.sheet = other.id; state.focusMoveNext = move; drawPlan({ refit: true }); return; }
  }
  // the items near their dates already wear their rings: no blue outline over them
  renderRasterFocus(img, boxes, { outline: key !== '__today' });
  renderPlanLinks(String(key).startsWith('person:') ? { ...img, showOwner: String(key).slice(7) } : img, state.rasterPlan);
  if (move && boxes.length) {
    if (!state.viewBeforeFocus) state.viewBeforeFocus = { ...canvas.view };
    const x0 = Math.min(...boxes.map(b => b.x)), y0 = Math.min(...boxes.map(b => b.y)), x1 = Math.max(...boxes.map(b => b.x + b.w)), y1 = Math.max(...boxes.map(b => b.y + b.h));
    canvas.panTo({ x: x0 - 20, y: y0 - 20, w: x1 - x0 + 40, h: y1 - y0 + 40 }, insets());
  }
}
// Overviews published before regions existed ask the server once to find them.
const regionAsks = new Set();
function requestRegions(img) {
  if (state.mock || regionAsks.has(img.id)) return;
  regionAsks.add(img.id);
  const id = state.current.id;
  api(`/plans/${id}/regions`, 'POST', {}).then(rec => { if (state.current?.id === rec.id && !state.current.pending) { state.current = rec; drawPlan(); } }).catch(() => {});
}
// A click (not a drag) on a region opens its sheet; the board pans when dragged from anywhere.
let regionPress = null;
rasterViewport.addEventListener('pointerdown', e => { regionPress = { x: e.clientX, y: e.clientY }; });
rasterViewport.addEventListener('pointerup', e => {
  const press = regionPress; regionPress = null;
  if (!press || Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5) return;
  const under = document.elementsFromPoint(e.clientX, e.clientY);
  // the tick in an item's corner marks it done; it does not also add the item as a reference
  // (only a tick that shows: on a touch screen it shows once its item is selected)
  const toggle = under.find(el => el.classList?.contains('done-toggle') && Number(getComputedStyle(el).opacity) > 0.5);
  if (toggle) { toggleDone(toggle.dataset.id); return; }
  // a change's tag confirms it; it does not also add the item as a reference
  const seen = under.find(el => el.classList?.contains('change-hit'));
  if (seen) { confirmChange(seen.dataset.ids.split(' ')); return; }
  // the smallest item under the pointer is the one meant
  const hit = under.filter(el => el.classList?.contains('node-hit')).sort((a, b) => a.offsetWidth * a.offsetHeight - b.offsetWidth * b.offsetHeight)[0];
  if (hit) {
    toggleReference({ kind: 'node', id: hit.dataset.id });
    // a face: its person's work lights up, with the lines to it; clicked again, the board goes back
    const person = (state.rasterPlan?.nodes || []).find(n => n.id === hit.dataset.id && (n.kind || n.type) === 'person');
    if (person) { const key = `person:${person.id}`; if (state.focusDay === key) clearFocus(false); else { state.focusDay = key; applyFocus(key, false); } }
    return;
  }
  // a line the app drew: its link, as a reference (2026-11-15, 동혁: links picked like cards)
  const line = under.find(el => el.classList?.contains('pl-hit'));
  if (line) { toggleReference({ kind: 'link', id: line.dataset.link }); return; }
  const region = under.find(el => el.classList?.contains('sheet-region'));
  if (region) showSheet(region.dataset.sheet);
});
// an item's blanks (a gap's "?" and its missing fields) show while it is pointed at or selected
let hoveredItem = null;
function showGapMarks() {
  const on = new Set([...document.querySelectorAll('#node-hits .node-hit.selected')].map(b => b.dataset.id));
  if (hoveredItem) on.add(hoveredItem);
  document.querySelectorAll('#gap-marks .gap-mark').forEach(g => g.classList.toggle('show', on.has(g.dataset.id)));
  // what a changed item said before opens in full over its card
  document.querySelectorAll('#node-hits .change-was').forEach(w => w.classList.toggle('open', on.has(w.dataset.id)));
  // on the app's drawing, what is still to be filled in for those items turns orange (a dashed card, its blanks)
  const hot = new Set();
  sceneLayer.querySelectorAll('[data-un]').forEach(el => { const ids = el.dataset.un.split(' ').filter(id => on.has(id)); el.classList.toggle('hot', ids.length > 0); ids.forEach(id => hot.add(id)); });
  // the delay's stream unfolds from a late card that is picked (clicked), and folds when it is let go
  // (on the app's drawing, and over a drawing the image model drew)
  const bands = [...sceneLayer.querySelectorAll('.sc-delay-band, .sc-delay-tags'), ...document.querySelectorAll('#delay-layer [data-start]')];
  if (bands.length) {
    const picked = new Set([...document.querySelectorAll('#node-hits .node-hit.selected')].map(b => b.dataset.id));
    const pick = bands.map(b => b.dataset.start).find(id => picked.has(id)) || null;
    bands.forEach(b => b.classList.toggle('pick', b.dataset.start === pick));
  }
  // there the orange is the pointer's mark: no blue ring on top of it
  document.querySelectorAll('#node-hits .node-hit').forEach(b => b.classList.toggle('un-hot', hot.has(b.dataset.id)));
}
$('#node-hits').addEventListener('pointerover', e => { const b = e.target.closest('.node-hit'); hoveredItem = b && e.pointerType === 'mouse' ? b.dataset.id : null; showGapMarks(); });
$('#node-hits').addEventListener('pointerout', e => { if (!e.relatedTarget?.closest?.('.node-hit')) { hoveredItem = null; showGapMarks(); } });
// keyboard activation (Enter/Space) arrives as a click with no pointer
$('#node-hits').addEventListener('click', e => {
  if (e.detail !== 0) return;
  const t = e.target.closest('.done-toggle'); if (t) { toggleDone(t.dataset.id); return; }
  const c = e.target.closest('.change-hit'); if (c) { confirmChange(c.dataset.ids.split(' ')); return; }
  const b = e.target.closest('.node-hit'); if (b) toggleReference({ kind: 'node', id: b.dataset.id });
});
rasterViewport.addEventListener('keydown', e => { if (e.key === 'Escape') clearReferences(); });
$('#sheet-regions').addEventListener('click', e => { const b = e.target.closest('.sheet-region'); if (b && e.detail === 0) showSheet(b.dataset.sheet); });
$('#sheet-tabs').addEventListener('click', e => { const b = e.target.closest('.sheet-tab'); if (b) showSheet(b.dataset.sheet); });

// When the key schedule at the board's foot appears or changes its height, the board is fitted again so the whole
// canvas shows above it (2026-11-15, 동혁: the schedule came in under the drawing and hid its foot). Not while a day
// or item is in focus, which places the view itself.
{
  let lastFoot = null;
  new ResizeObserver(() => {
    const foot = $('#plan-schedule'), h = foot.hidden ? 0 : foot.offsetHeight;
    if (lastFoot !== null && Math.abs(h - lastFoot) > 8 && state.scene && !state.focusDay && !nodeDrag) { if (state.scene.format !== 'cards') canvas.fit(state.scene.width, state.scene.height, 28, insets()); }
    lastFoot = h;
  }).observe($('#plan-schedule'));
}
// ---------- the board's day beside the title (2026-11-27, the user: "계획 제목 옆에 현재 날짜 나와야 할 듯 ... 날짜는
// 11/27(금) 이렇게만"), and in development, on this Mac, arrows that move it a day ("지금은 개발단계이니 그 날짜를 옮길 수도
// 있어야해. 화살표로 옮기는 것을 생각하고 있어"): the board's own clock for a participant's board, else the app's clock (server
// PUT /plans/:id/day). Never through the tunnel, nor for a participant other than P00. ----------
const dayWord = iso => { const d = new Date(`${iso}T00:00:00Z`); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${'일월화수목금토'[d.getUTCDay()]})`; };
const onThisMac = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(location.hostname);
let dayStepsOk = onThisMac;
if (onThisMac) fetch('/api/exp/whoami').then(r => (r.ok ? r.json() : null)).then(w => { if (w?.participant && w.user !== 'P00') { dayStepsOk = false; renderPlanDay(!$('#plan-day').hidden); } }).catch(() => {});
function renderPlanDay(show) {
  const box = $('#plan-day'); if (!box) return;
  box.hidden = !show;
  if (!show) return;
  box.querySelector('.day-text').textContent = dayWord(appToday());
  for (const b of box.querySelectorAll('.day-step')) b.hidden = !dayStepsOk || !!state.viewKey;
}
$('#plan-day')?.addEventListener('click', async e => {
  const b = e.target.closest('.day-step'); if (!b || !state.current || b.disabled) return;
  const d = new Date(`${appToday()}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + Number(b.dataset.step));
  const steps = [...$('#plan-day').querySelectorAll('.day-step')]; steps.forEach(x => { x.disabled = true; });
  try {
    const rec = await api(`/plans/${state.current.id}/day`, 'PUT', { date: d.toISOString().slice(0, 10) });
    if (state.current?.id === rec.id) { state.current = rec; drawPlan(); renderMessages(); }
  } catch (err) { alert(err.message || '날짜를 옮기지 못했습니다.'); }
  finally { steps.forEach(x => { x.disabled = false; }); renderPlanDay(!!state.current); }
});

// ---------- screen overlays: plan title (top) and key schedule (bottom) ----------
function insets() {
  const head = $('#plan-head'), foot = $('#plan-schedule');
  return { top: head.hidden ? 0 : head.offsetHeight, bottom: foot.hidden ? 0 : foot.offsetHeight };
}
function renderOverlays(plan, scene) {
  const head = $('#plan-head'), foot = $('#plan-schedule');
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  head.hidden = !state.current;
  $('#plan-title').hidden = !plan; $('#share-btn').hidden = !plan;
  renderReferenceToggle(); renderNotifyButton();
  if (plan) $('#plan-title').textContent = plan.title || state.current?.name || '';
  renderPlanDay(!!plan);
  const design = plan?.version === 4 ? effectiveDesign(plan) : null;
  head.style.fontFamily = design?.fontFamily || ''; head.style.color = design?.foreground || '';
  head.style.background = design?.background || ''; $('#plan-title').style.color = design?.foreground || '';
  $('#plan-subtitle').textContent = plan?.subtitle || ''; $('#plan-subtitle').hidden = !plan?.subtitle;
  // On the card board the board itself shows what comes first and when; the 계획 순서 list and the 전체 일정 strip
  // under it are gone (2026-11-25, decided with 동혁 and 태규)
  if (state.cardBoard) {
    foot.hidden = true; $('#ps-days').innerHTML = ''; state.cells = new Map();
    if (state.focusDay && !String(state.focusDay).startsWith('msg:')) state.focusDay = null;
    $('#zoom').style.bottom = '12px';
    return;
  }
  const days = scene?.calendarDays || [];
  // detail sheets are the schedule's phases; their cells open the sheet
  if (plan?.version === 5 && plan.sheets?.length) plan = { ...plan, phases: sheetPhases(plan) };
  const todos = plan ? todoOrder(plan, appToday()) : [];
  foot.hidden = !days.length && !todos.length && !(plan?.nodes || []).some(n => n.date?.start);
  // as many day cells as fit the width (about 120px each); a longer plan is shown by phase. The to-do list
  // takes its own column on the left.
  const listWidth = todos.length ? Math.min(320, Math.max(240, (foot.clientWidth || 1000) * 0.3)) : 0;
  const width = (foot.clientWidth || $('#board').clientWidth || 1000) - listWidth;
  const capacity = Math.max(3, Math.floor((width - 24 + 6) / 126));
  // About 12.5px a character and three lines a cell; whole words wrap, so two and a half lines are counted.
  const cellWidth = (width - 24 + 6) / Math.max(1, Math.min(capacity, days.length)) - 6;
  // the schedule as equal stretches of time from this week on (sheets.js periodCells; 2026-11-15, 동혁); a plan drawn
  // as detail sheets keeps a cell per sheet, which opens it
  const sheeted = plan?.version === 5 && plan.sheets?.length;
  const period = plan && !sheeted ? periodCells(plan, appToday(), capacity) : null;
  const cells = period ? period.cells : scheduleCells(plan || { phases: [] }, days, capacity, Math.max(10, Math.floor((cellWidth - 16) / 12.5 * 2.5)));
  // a long plan without phases: ask once for phases with short summaries; until then the grouped cells say so
  if (plan && !period && cells.some(c => c.kind === 'phase') && !plan.phases?.length) {
    const ask = requestPhases();
    // a single day keeps its own summary meanwhile; only cells spanning days wait for the phase summary
    if (ask === 'asking') for (const c of cells) if (c.kind === 'phase' && c.multi) c.body = '단계 요약을 만드는 중…';
  }
  const phaseSheets = new Map(sheetPhases(plan?.version === 5 ? plan : null).map(phase => [phase.name, phase.sheetId]));
  for (const c of cells) if (c.kind === 'phase' && phaseSheets.has(c.name)) c.sheetId = phaseSheets.get(c.name);
  // "오늘" first: the items near or past their date (D-3 on, by the app's today). Pressing it keeps them clear and
  // fades the rest, like a day cell (2026-11-06, 동혁)
  // the to-do list: the unfinished work in the order to do it; picking a row shows where it is in the drawing
  // the rows of the work that can be done now are blue, like their cards (not only the first)
  const nowIds = plan ? todoFocus(plan, appToday())?.nows || new Set() : new Set();
  const shown = todos.slice(0, 4), rest = todos.length - shown.length;
  const tone = t => (t.days === null ? '' : t.days < 0 ? ' late' : t.days === 0 ? ' dday' : t.days <= 3 ? ' soon' : '');
  const list = !todos.length ? '' : `<div class="ps-todo" style="flex:0 0 ${listWidth - 6}px"><div class="ps-col-head">${state.cardBoard ? '계획 순서' : '먼저 할 일'}</div>${shown.map((t, i) =>
    `<button type="button" style="--kc:${CARD_KINDS[cardKind(t.node)].color}" class="ps-task${nowIds.has(t.node.id) ? ' first' : ''}${tone(t)}${state.focusDay === `todo:${t.node.id}` ? ' active' : ''}" data-key="todo:${esc(t.node.id)}" title="${esc(t.node.name)}${t.why ? ` — ${esc(t.why)}` : ''}${t.waits ? ` — '${esc(t.waits)}' 다음에` : ''} · 눌러서 그림에서 위치 보기"><i>${i + 1}</i><span class="n">${esc(t.node.scheduleLabel || t.node.name)}${t.why ? `<small class="why">${esc(t.why)}</small>` : ''}</span>${t.label ? `<span class="due">${esc(t.label)}</span>` : ''}</button>`).join('')}</div>`;
  const more = rest > 0 ? `<div class="ps-more">외 ${rest}개</div>` : '';
  const todoCells = todos.map(t => ({ key: `todo:${t.node.id}`, kind: 'todo', steps: [t.node.id] }));
  const itemCells = cells.flatMap(c => (c.items || []).map(it => ({ key: `item:${it.id}`, kind: 'item', steps: [it.id] })));
  state.cells = new Map([...cells, ...todoCells, ...itemCells].map(c => [c.key, c]));
  if (state.focusDay && !String(state.focusDay).startsWith('msg:') && !state.cells.has(state.focusDay)) state.focusDay = null;
  // a stretch of time: its heading picks the whole stretch, each item itself (a cell holds buttons, so it is no button)
  const periodHtml = c => `<div class="ps-day period${c.now ? ' now' : ''}${c.late ? ' late' : ''}"><button type="button" class="ps-day-h${state.focusDay === c.key ? ' active' : ''}" data-key="${esc(c.key)}" title="이 기간의 일 모두 보기"><span class="d">${esc(c.label)}</span></button><span class="t">${scheduleText(c, esc)}</span></div>`;
  const cellHtml = cells.map(c => c.kind === 'period' ? periodHtml(c) : `<button class="ps-day${c.kind === 'phase' ? ' phase' : ''}${c.now ? ' now' : ''}${c.late ? ' late' : ''}${c.kind === 'today' ? ` today${c.urgent ? ' alarm' : ''}` : ''}${c.goal ? ' goal' : ''}${c.done ? ' done' : ''}${state.focusDay === c.key || (c.sheetId && c.sheetId === state.sheet) ? ' active' : ''}" data-key="${esc(c.key)}"${c.sheetId ? ` title="세부 그림 보기"` : c.kind === 'today' ? ` title="마감이 가깝거나 지난 일만 밝게 보기"` : ''}><span class="d">${esc(c.label)}</span><span class="t">${scheduleText(c, esc)}</span></button>`).join('');
  // two parts, each under its own heading (2026-11-15, 동혁: one heading over both read oddly)
  const calHead = period ? `전체 일정 <span>${period.unit === '1주' ? '한 주' : period.unit}씩</span>` : '전체 일정';
  $('#ps-days').innerHTML = (list ? list.replace(/<\/div>$/, `${more}</div>`) : '') + (cells.length ? `<div class="ps-cal"><div class="ps-col-head">${calHead}</div><div class="ps-cells">${cellHtml}</div></div>` : '');
  const b = insets().bottom;
  $('#zoom').style.bottom = `${b + 12}px`;
}
const canvasAsks = new Map();
function requestCanvases() {
  const target = state.current?.pending ? 'pending' : 'plan';
  const key = `${state.current?.id}:${target}:${JSON.stringify((state.current?.[target] || {}).commits || [])}`;
  if (canvasAsks.has(key)) return;
  canvasAsks.set(key, 'asking');
  api(`/plans/${state.current.id}/canvases`, 'POST', { target })
    .then(rec => { canvasAsks.set(key, 'done'); if (state.current?.id === rec.id) { state.current = rec; drawPlan(); } })
    .catch(() => canvasAsks.set(key, 'failed'));
}
const phaseAsks = new Map();
function requestPhases() {
  if (!state.mock || (state.current?.pending || state.current?.plan)?.version === 4) return 'done';
  const target = state.current?.pending ? 'pending' : 'plan', key = `${state.current?.id}:${target}`;
  if (phaseAsks.has(key)) return phaseAsks.get(key);
  phaseAsks.set(key, 'asking');
  api(`/plans/${state.current.id}/phases`, 'POST', { target })
    .then(rec => { phaseAsks.set(key, 'done'); if (state.current?.id === rec.id) { state.current = rec; drawPlan(); } })
    .catch(() => { phaseAsks.set(key, 'failed'); if (state.current) drawPlan(); });
  return 'asking';
}
// A cell: the phase name, the AI's summary sentence, and below it the diagram's number circles (all of them).
function scheduleText(c, esc) {
  // a stretch of time: what is due in it, a line each (the goal in its color, done work faint), three at most
  if (c.kind === 'period') {
    if (!c.items.length) return '<span class="none">없음</span>';
    // each item is picked on its own, and shows where it is in the drawing (2026-11-15, 동혁), with its date
    // all of them, the cell scrolls (2026-11-15, 동혁: no "외 N개")
    const shown = c.items, more = 0;
    return `<span class="items">${shown.map(it => `<button type="button" class="ps-item${it.done ? ' done' : ''}${state.focusDay === `item:${it.id}` ? ' active' : ''}" data-key="item:${esc(it.id)}" title="${esc(it.label)} — 눌러서 그림에서 위치 보기"><span class="nm">${esc(it.label)}</span> <span class="dt">(${esc(it.date)})</span></button>`).join('')}${more > 0 ? `<span class="it more">외 ${more}개</span>` : ''}</span>`;
  }
  const nums = (c.nums || []).map(n => `<i class="num">${n}</i>`).join('');
  return `${c.name ? `<b>${esc(c.name)}</b>` : ''}${c.body ? `<span class="body">${esc(c.body)}</span>` : ''}${nums ? `<span class="nums">${nums}</span>` : ''}`;
}
// The steps a focus key stands for: a schedule cell's, or the items a check-in message is about ("msg:<id>").
// a person picked on the board: the person and every piece of work they own (2026-11-15, 동혁: the owners' lines are
// not drawn on the board; picking a face shows all of their work, with the lines to it)
const OWNER_LABEL = /담당|맡/;
function ownedSteps(personId) {
  const plan = state.rasterPlan || normalizePlan(state.current?.pending || state.current?.plan);
  const person = id => (plan?.nodes || []).some(n => n.id === id && (n.kind || n.type) === 'person');
  return [personId, ...(plan?.links || []).filter(l => (!l.label || OWNER_LABEL.test(l.label)) && (l.from === personId || l.to === personId)).map(l => (l.from === personId ? l.to : l.from)).filter(id => !person(id))];
}
function focusSteps(key) {
  if (String(key).startsWith('person:')) return ownedSteps(String(key).slice(7));
  if (String(key).startsWith('msg:')) return state.current?.messages?.find(m => `msg:${m.id}` === key)?.checkin?.nodeIds || [];
  return state.cells?.get(key)?.steps || [];
}
// Clicking a schedule cell (a day or a phase) highlights its steps (and what they connect to) and moves the view there.
function applyFocus(key, move = true) {
  if (!state.scene) return;
  if (state.scene.format === 'raster') return applyRasterFocus(key, move);
  if (state.scene.format === 'cards') {
    const b = cardBoard.focus(new Set(focusSteps(key)));
    if (!b) return clearFocus();
    document.querySelectorAll('.ps-day, .ps-item, .ps-day-h, .ps-task').forEach(x => x.classList.toggle('active', x.dataset.key === key));
    if (move) { if (!state.viewBeforeFocus) state.viewBeforeFocus = { ...canvas.view }; canvas.panTo(b, insets()); }
    return;
  }
  const ids = new Set(focusSteps(key));
  // a node repeated on a lower canvas (id~k) belongs to the same step
  const steps = new Set(state.scene.nodes.filter(n => ids.has(n.id) || ids.has(String(n.id).split('~')[0])).map(n => n.id));
  if (!steps.size) return clearFocus();
  const near = new Set(steps);
  for (const e of state.scene.edges) { if (steps.has(e.from)) near.add(e.to); if (steps.has(e.to)) near.add(e.from); }
  svg.classList.add('focusing');
  world.querySelectorAll('.el[data-node]').forEach(g => { g.classList.toggle('hl', steps.has(g.dataset.id)); g.classList.toggle('dim', !near.has(g.dataset.id)); });
  const byId = new Map(state.scene.edges.map(e => [e.id, e]));
  world.querySelectorAll('.el[data-kind="link"], .el[data-kind="link-label"]').forEach(g => { const e = byId.get(g.dataset.id); g.classList.toggle('dim', !(e && (steps.has(e.from) || steps.has(e.to)))); });
  document.querySelectorAll('.ps-day, .ps-item, .ps-day-h').forEach(b => b.classList.toggle('active', b.dataset.key === key));
  if (move) {
    if (!state.viewBeforeFocus) state.viewBeforeFocus = { ...canvas.view };
    const ns = state.scene.nodes.filter(n => steps.has(n.id));
    const x0 = Math.min(...ns.map(n => n.cx - n.w / 2)), x1 = Math.max(...ns.map(n => n.cx + n.w / 2));
    const y0 = Math.min(...ns.map(n => n.cy - n.hh)), y1 = Math.max(...ns.map(n => n.cy + n.hh + (n.below || 0)));
    canvas.panTo({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, insets());
  }
}
// Leaving a day's focus goes back to the view from before it (not when the board is being panned or refitted).
function clearFocus(restore = true) {
  if (restore && state.viewBeforeFocus) canvas.animateTo(state.viewBeforeFocus);
  state.viewBeforeFocus = null;
  state.focusDay = null;
  svg.classList.remove('focusing');
  cardBoard.focus(null);
  renderRasterFocus(null, []);
  if (state.rasterImage && state.rasterPlan) renderPlanLinks(state.rasterImage, state.rasterPlan);
  world.querySelectorAll('.hl, .dim').forEach(g => g.classList.remove('hl', 'dim'));
  document.querySelectorAll('.ps-day.active, .ps-task.active, .ps-item.active, .ps-day-h.active, .msg.checkin.active').forEach(b => b.classList.remove('active'));
}
$('#ps-days').addEventListener('click', e => {
  const b = e.target.closest('.ps-item, .ps-day-h, button.ps-day, .ps-task');
  if (!b) return;
  // a raster plan: a phase cell opens its detail sheet, clicking it again goes back to the overview
  const sheetId = state.cells?.get(b.dataset.key)?.sheetId;
  if (sheetId) return showSheet(state.sheet === sheetId ? 'overview' : sheetId);
  if (state.focusDay === b.dataset.key) return clearFocus();
  state.focusDay = b.dataset.key;
  applyFocus(state.focusDay);
});
svg.addEventListener('pointerdown', e => { if (!e.target.closest?.('.el[data-node]') && state.focusDay) clearFocus(false); });
// the layout depends on the board's shape: redraw (and refit) when it changes
let resizeTimer = null;
const boardResized = () => {
  renderOverlays(state.scene ? normalizePlan(state.current.plan) : null, state.scene);
  if (!state.scene) return;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => drawPlan({ refit: true }), 150);
};
window.addEventListener('resize', boardResized);

// ---------- diagram references and node dragging ----------
const diagramTarget = target => target.closest?.('.el[data-node], .el[data-kind="link"], .el[data-kind="link-label"]');
let nodeDrag = null, rafPending = false;
svg.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  const g = diagramTarget(e.target);
  if (!g || !state.scene) return;
  e.stopImmediatePropagation();
  const kind = g.hasAttribute('data-node') ? 'node' : 'link';
  const item = (kind === 'node' ? state.scene.nodes : state.scene.edges).find(x => x.id === g.dataset.id);
  if (!item) return;
  nodeDrag = { id: item.id, refId: item.ref || item.id, kind, pid: e.pointerId, x: e.clientX, y: e.clientY, cx: item.baseX ?? item.cx, cy: item.baseY ?? item.cy, moved: false };
  svg.setPointerCapture(e.pointerId);
}, true);
svg.addEventListener('pointermove', e => {
  if (!nodeDrag || nodeDrag.pid !== e.pointerId) return;
  e.stopImmediatePropagation();
  const dx = e.clientX - nodeDrag.x, dy = e.clientY - nodeDrag.y;
  if (!nodeDrag.moved && Math.hypot(dx, dy) < 4) return;
  if (!nodeDrag.moved) { nodeDrag.moved = true; if (nodeDrag.kind === 'node') svg.classList.add('dragging'); }
  if (nodeDrag.kind !== 'node') return;
  const k = canvas.view.k;
  state.positions = { ...state.positions, [posKey(nodeDrag.id)]: { x: nodeDrag.cx + dx / k, y: nodeDrag.cy + dy / k } };
  if (!rafPending) { rafPending = true; requestAnimationFrame(() => { rafPending = false; drawPlan(); }); }
}, true);
const endNodeDrag = async e => {
  if (!nodeDrag || nodeDrag.pid !== e.pointerId) return;
  e.stopImmediatePropagation();
  const d = nodeDrag; nodeDrag = null;
  svg.classList.remove('dragging');
  if (svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId);
  if (d.moved) { if (d.kind === 'node') savePositions(); return; }
  if (e.type !== 'pointercancel') toggleReference({ kind: d.kind, id: d.refId });
};
svg.addEventListener('pointerup', endNodeDrag, true);
svg.addEventListener('pointercancel', endNodeDrag, true);
svg.addEventListener('keydown', e => {
  const g = diagramTarget(e.target);
  if (e.key === 'Escape') { clearReferences(); return; }
  if (!g || !['Enter', ' '].includes(e.key)) return;
  e.preventDefault();
  const kind = g.hasAttribute('data-node') ? 'node' : 'link';
  const item = (kind === 'node' ? state.scene.nodes : state.scene.edges).find(x => x.id === g.dataset.id);
  if (item) toggleReference({ kind, id: item.ref || item.id });
});

function renderReferences() {
  state.references = resolveReferences(state.current?.pending || state.current?.plan, state.references);
  const box = $('#chat-references'); box.replaceChildren(); box.hidden = !state.references.length;
  for (const ref of state.references) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'reference-chip';
    button.setAttribute('aria-label', `참조 해제: ${referenceLabel(ref)}`);
    const kind = document.createElement('span'); kind.className = 'reference-kind'; kind.textContent = ref.kind === 'link' ? '링크' : KIND_NAMES[ref.type] || '노드';
    const name = document.createElement('span'); name.className = 'reference-name'; name.textContent = referenceLabel(ref);
    const remove = document.createElement('span'); remove.className = 'reference-remove'; remove.textContent = '×'; remove.setAttribute('aria-hidden', 'true');
    button.append(kind, name, remove);
    button.onclick = () => toggleReference(ref, false); box.append(button);
  }
  const keys = new Set(state.references.map(referenceKey));
  document.querySelectorAll('#node-hits .node-hit').forEach(b => { const on = keys.has(referenceKey({ kind: 'node', id: b.dataset.id })); b.classList.toggle('selected', on); b.setAttribute('aria-pressed', String(on)); });
  document.querySelectorAll('#link-layer [data-link]').forEach(el => el.classList.toggle('selected', keys.has(referenceKey({ kind: 'link', id: el.dataset.link }))));
  if (state.cardBoard) { cardBoard.select(new Set(state.boardPicks.filter(r => r.kind === 'node').map(r => r.id))); cardBoard.selectLinks(new Set(state.boardPicks.filter(r => r.kind === 'link').map(r => r.id))); }
  showGapMarks();
  world.querySelectorAll('.el[data-node], .el[data-kind="link"], .el[data-kind="link-label"]').forEach(g => {
    const kind = g.hasAttribute('data-node') ? 'node' : 'link';
    const item = (kind === 'node' ? state.scene?.nodes : state.scene?.edges)?.find(x => x.id === g.dataset.id);
    const selected = keys.has(referenceKey({ kind, id: item?.ref || g.dataset.id }));
    g.classList.toggle('selected', selected);
    if (g.getAttribute('role') === 'button') g.setAttribute('aria-pressed', String(selected));
  });
}
function toggleReference(ref, focusInput = true) {
  const index = state.references.findIndex(item => referenceKey(item) === referenceKey(ref));
  if (index >= 0) state.references.splice(index, 1);
  else if (state.references.length < MAX_REFERENCES) state.references.push(ref);
  if (state.cardBoard) state.boardPicks = index >= 0 ? state.boardPicks.filter(r => referenceKey(r) !== referenceKey(ref)) : [...state.boardPicks, ref];
  renderReferences();
  if (focusInput) $('#input').focus({ preventScroll: true });
}
function clearReferences() { state.references = []; state.boardPicks = []; renderReferences(); }
// the board's picks: any number; the chat refers to the first ones (MAX_REFERENCES)
function setBoardPicks(list) {
  const seen = new Set();
  state.boardPicks = list.filter(r => { const k = `${r.kind}:${r.id}`; if (seen.has(k)) return false; seen.add(k); return true; });
  state.references = state.boardPicks.slice(0, MAX_REFERENCES);
  renderReferences();
}
function pickOnBoard(ref, shift) {
  const has = state.boardPicks.some(r => r.kind === ref.kind && r.id === ref.id);
  setBoardPicks(shift ? (has ? state.boardPicks.filter(r => !(r.kind === ref.kind && r.id === ref.id)) : [...state.boardPicks, ref]) : [ref]);
}
// while the AI is changing the board it can only be looked at (2026-11-25, the user): a blue frame, no editing
function syncLock() {
  if (!state.cardBoard) return;
  const busy = !!state.current?.drawing && !state.viewKey;
  // the frame's tab says what the AI is doing: changing the board, or making it when there is none yet
  cardBoard.setLocked(busy, state.current?.plan?.nodes?.length ? 'AI가 다이어그램을 수정하는 중입니다' : 'AI가 다이어그램을 만드는 중입니다');
  placeLockTag();
  $('#reset-layout').disabled = busy;
}

// The frame's tab hangs from the middle of the top edge, or from its right end when the board's title would run into it
// (a narrow board, a long title)
function placeLockTag() {
  const tag = cardViewport.querySelector('.cb-lock-tag'), title = $('#plan-title');
  if (!tag || !title || cardViewport.hidden) return;
  const v = cardViewport.getBoundingClientRect(), t = title.getBoundingClientRect();
  tag.classList.toggle('right', t.width > 0 && t.right + 20 > v.left + (v.width - tag.offsetWidth) / 2);
}
new ResizeObserver(() => { if (cardBoard.locked) placeLockTag(); }).observe(cardViewport);

// Dragged positions were saved for one shape of the plan (its continuation points). After the plan is
// continued from another node, the layout is new and those positions no longer apply.
function validPositions(rec) {
  if (rec?.plan?.version === 4) return Object.fromEntries(rec.plan.nodes.filter(n => n.position?.pinned).map(n => [n.id, { x: n.position.x, y: n.position.y }]));
  const same = JSON.stringify(rec?.plan?.commits || []) === JSON.stringify(rec?.positionsFor || []);
  return same ? rec.positions || {} : {};
}
async function savePositions() {
  if (!state.current) return;
  const id = state.current.id;
  try {
    const out = await api(`/plans/${id}/positions`, 'PUT', { positions: state.positions, commits: state.current.plan.commits || [] });
    if (state.current?.id !== id) return;
    state.current.positions = out.positions; state.current.positionsFor = out.positionsFor;
    if (out.plan.version === 4 && out.revision >= (state.current.revision || 0)) { state.current.plan = out.plan; state.current.revision = out.revision; }
  }
  catch (e) { state.current.messages.push({ role: 'error', text: `위치를 저장하지 못했습니다. ${e.message}` }); renderMessages(); }
}
$('#reset-layout').onclick = async () => {
  // the card board lays the board out anew (the layout agent), without the user's places: one request, one step ⌘Z
  // takes back; when the new layout comes in, the view glides to show the whole board
  if (state.cardBoard && state.current) {
    state.positions = {}; drawPlan();
    state.refitAfterLayout = { id: state.current.id, at: state.current.cardLayout?.at || null, asked: Date.now() };
    askCardLayout(true, true);
    return;
  }
  // only the current view's moved nodes go back
  state.positions = Object.fromEntries(Object.entries(state.positions).filter(([k]) => k.startsWith(WRAP_KEY) !== state.wrap));
  await savePositions(); drawPlan();
};

// ---------- chat ----------
// thoughts opened stay open while the chat is drawn again
const openThoughts = new Set();
function renderMessages() {
  renderDemoHint();
  if (state.lens?.waiting) refineLens();
  const box = $('#messages'), keep = box.scrollTop;
  // what the user did on the card board (lines moved, added or removed, cards removed or renamed, '확인 필요' settled, an
  // undo) stays in the conversation for the agents, but is not shown in the chat: a row of such lines was too busy
  // (2026-11-25, the user: "채팅창에 표시하지 말자 너무 정신 사납다")
  const boardEdit = m => m.system && (m.linkEdit || m.removed || m.renamed || m.dated || m.settled || m.undone || m.accepted);
  let msgs = (state.current?.messages || []).filter(message => !message.confirmAsk && !boardEdit(message));
  msgs = [...msgs, ...[...state.outbox.values()].filter(message => message.planId === state.current?.id && !msgs.some(stored => stored.clientMessageId === message.clientMessageId))];
  // a plan made before the greeting existed still opens with it (shown only, not stored)
  if (!msgs.length && state.current && !normalizePlan(state.current.plan).nodes.length) msgs = [{ role: 'assistant', text: GREETING, greeting: true }];
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const run = state.current?.runtime;
  if (runActive(run)) msgs = [...msgs, ...run.messages.filter(m => m.text && !msgs.some(x => x.runtimeMessageId === m.id)).map(m => ({ role: 'assistant', agent: 'conversation', text: m.text }))];
  const lastIdx = msgs.length - 1;
  // Every drawing the plan has shown is keyed by its images and paired with the message
  // that brought it. The canvas shows the latest one, or an earlier one picked in the chat.
  const versionOf = new Map((state.current?.diagramVersions || []).filter(version => version.messageId).map(version => [version.messageId, version.key]));
  const keyOf = m => m.diagramKey || (m.id && versionOf.get(m.id)) || null;
  const latestKey = diagramKey(state.current?.pending || state.current?.plan);
  // A newer drawing, or another plan, ends a look back at an earlier drawing.
  if (latestKey !== state.latestKey) { state.latestKey = latestKey; if (state.viewKey) { state.viewKey = null; drawPlan({ refit: true }); } }
  const shownKey = state.viewKey || latestKey;
  let canvasIdx = shownKey ? msgs.findLastIndex(m => keyOf(m) === shownKey) : -1;
  if (!state.viewKey && shownKey && canvasIdx < 0) canvasIdx = msgs.findLastIndex(m => m.planChanged && !keyOf(m));
  let chatDay = null;   // the date line a message stands under: the day a tick was made on
  box.innerHTML = msgs.map((m, i) => {
    if (m.role === 'divider') chatDay = m.date;
    if (m.role === 'user') {
      // A message on its way shows nothing: a passing label resized the bubble.
      const delivery = m.delivery === 'failed' ? '전달 실패' : m.delivery === 'cancelled' ? '전달 취소' : '';
      // what went with the message: the items it pointed at, and a document attached to it (the experiment's +)
      const chips = [...(m.attachments || []).map(a => `<span class="reference-chip"><span class="reference-kind">문서</span>${esc(a.name || '')}</span>`), ...(m.references || []).map(ref => `<span class="reference-chip"><span class="reference-kind">${ref.kind === 'link' ? '링크' : '노드'}</span>${esc(referenceLabel(ref))}</span>`)];
      return `<div class="msg user">${chips.length ? `<div class="message-references">${chips.join('')}</div>` : ''}${esc(m.text)}${delivery ? `<span class="delivery-status">${delivery}</span>` : ''}</div>`;
    }
    // a drawing's record stays in the chat while it runs: each step is added as it starts, with its own time
    if (m.progress) return progressHtml(m.progress.steps, esc);
    if (m.role === 'error') return `<div class="msg error">${m.text.replace(/</g, '&lt;')}</div>`;
    // what the AI thought on the way, faint and folded to a few lines (a click opens it)
    if (m.role === 'thought') return `<div class="msg thought${openThoughts.has(m.id) ? ' open' : ''}" data-thought="${esc(m.id || '')}" role="button" tabindex="0" title="눌러서 펼치기"><span class="thought-label">생각</span>${esc(m.text)}</div>`;
    // the user ticked an item done on the diagram: one quiet line, the AI does not answer it
    if (m.doneMark) return `<div class="msg done-note${m.doneMark.done ? '' : ' undone'}" data-done="${esc(m.id || i)}" data-mark="${esc(`${m.doneMark.done ? (m.doneMark.auto ? '✓ 이미 끝난 일' : '✓ 완료 체크') : '완료 취소'}${chatDay ? ` · ${dayLabel(chatDay)}` : ''} · ${String(m.text).replace(/^[✓↺]\s*/, '').replace(/\*\*/g, '').replace(/\s*(이미 끝난 일이라 )?(완료로 표시했습니다|완료 표시를 취소했습니다)\.?$/, '')}`)}">${renderMarkdown(m.text)}</div>`;
    if (m.role === 'divider') return `<div class="day-divider"><span>${esc(dayLabel(m.date))}</span></div>`;
    // the work the plan agent filled in on its own, named once in one quiet line (2026-11-27)
    if (m.filled) return `<div class="msg filled-note">${esc(m.text || '')}</div>`;
    // the first change that reaches the diagram created it; later ones changed it
    const badge = m.planChanged ? (msgs.findIndex(x => x.planChanged) === i ? '다이어그램 생성' : '다이어그램 수정') : '';
    // what the rule checks fixed on their own, in small print under the reply
    const fixes = (m.fixes || []).map(f => `<div class="fix">자동 정리: ${esc(f)}</div>`).join('');
    const shown = i === canvasIdx, key = m.planChanged ? keyOf(m) : null;
    // A change whose drawing is known opens it on the canvas.
    const change = badge ? (key ? `<button type="button" class="badge version" data-key="${esc(key)}" title="이 그림을 캔버스에 보기">${badge}</button>` : `<span class="badge">${badge}</span>`) : '';
    const badges = `${change}${shown ? `<span class="badge current">${state.viewKey ? '지금 보는 이전 그림' : '지금 캔버스의 그림'}</span>` : ''}`;
    // a check-in the AI started: clicking it shows its items on the board
    const checkin = m.checkin?.nodeIds?.length && m.id ? ` checkin${state.focusDay === `msg:${m.id}` ? ' active' : ''}" data-msg="${esc(m.id)}" role="button" tabindex="0" title="눌러서 그림에서 관련 항목 보기` : '';
    const checkinBadge = checkin ? '<span class="badge checkin-badge">일정 점검 · 그림에서 보기</span>' : '';
    let html = `<div class="msg assistant${shown ? ' canvas-source' : ''}${checkin}"${shown ? ' id="canvas-source"' : ''}${key ? ` data-version="${esc(key)}"` : ''}>${renderMarkdown(m.text)}${fixes}${badges}${checkinBadge}</div>`;
    if (m.choices?.options?.length) html += choicesHtml(m.choices, i === lastIdx && !state.sending, msgs[i + 1]?.role === 'user' ? msgs[i + 1].text : null, esc);
    return html;
  }).join('') + ((runActive(run) || state.sending) ? `<div class="msg assistant pending thinking-indicator" hidden>Claude가 생각하는 중… <span class="progress-time"></span></div>` : '');
  decorateLensChat();
  // Anything new on screen (streamed text, a progress step) restarts the idle clock.
  const activity = JSON.stringify(msgs.map(m => [m.text?.length || 0, m.progress?.steps.map(step => step.status)]));
  if (activity !== lastActivity.signature) Object.assign(lastActivity, { signature: activity, at: Date.now() });
  tickProgress();
  // Follow new replies only while the reader is at the bottom; otherwise keep their
  // place and show the down-arrow button.
  if (chatScroll.follow) box.scrollTop = box.scrollHeight;
  else { box.scrollTop = keep; if (activity !== chatScroll.signature) showJump(); }
  chatScroll.signature = activity;
  renderDrawingBar();
  codexUI.render(state.current);
  placeCanvasMarks();
}
// Bookmarks at the edge of the chat, one per drawing, at the height of the message that
// brought it; the one on the canvas stands out. A bookmark takes the reader to its message
// and puts its drawing on the canvas. Each tick the user made has a smaller green bookmark of
// its own (grey when the tick was taken back), so when an item was ticked shows beside the drawings.
function placeCanvasMarks() {
  const box = $('#messages'), marks = $('#canvas-marks');
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const targets = [...box.querySelectorAll('.msg[data-version], #canvas-source, .msg.done-note[data-done]')].filter((el, i, all) => all.indexOf(el) === i);
  if (!box.scrollHeight || !targets.length) { marks.innerHTML = ''; return; }
  // Placed where the scrollbar thumb would sit for that message, between the track's end arrows.
  const track = 14, span = Math.max(box.clientHeight - track * 2, 0), top = box.getBoundingClientRect().top;
  marks.style.top = `${box.offsetTop}px`;
  marks.innerHTML = targets.map(el => {
    const at = Math.min(Math.max((el.getBoundingClientRect().top - top + box.scrollTop) / box.scrollHeight, 0), 1), current = el.id === 'canvas-source';
    if (el.dataset.done) return `<button type="button" class="canvas-mark tick${el.classList.contains('undone') ? ' undone' : ''}" data-done="${esc(el.dataset.done)}" style="top:${track + at * span - 7}px" aria-label="${esc(el.dataset.mark)}"><span class="label">${esc(el.dataset.mark)}</span></button>`;
    const label = current ? (state.viewKey ? '지금 보는 이전 그림' : '지금 캔버스의 그림') : '이 그림 보기';
    return `<button type="button" class="canvas-mark${current ? ' current' : ''}" data-key="${el.dataset.version || ''}" style="top:${track + at * span - 7}px" aria-label="${label}"><span class="label">${label}</span></button>`;
  }).join('');
}
function goToMessage(el) {
  if (!el) return;
  // A message taller than the chat opens at its beginning.
  el.scrollIntoView({ behavior: 'smooth', block: el.offsetHeight > $('#messages').clientHeight ? 'start' : 'center' });
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
}
// Puts a drawing the plan has shown on the canvas; the latest one ends the look back.
async function showVersion(key) {
  if (!key || !state.current) return;
  if (key === diagramKey(state.current.pending || state.current.plan)) state.viewKey = null;
  else {
    if (!state.versionPlans.has(key)) state.versionPlans.set(key, (await api(`/plans/${state.current.id}/diagram-version?key=${encodeURIComponent(key)}`)).plan);
    state.viewKey = key;
  }
  state.sheet = 'overview'; drawPlan({ refit: true });
  // The chat is drawn again for the new marks; then it goes to the message of the drawing on the canvas.
  chatScroll.follow = false; renderMessages(); goToMessage($('#canvas-source'));
}
$('#canvas-marks').addEventListener('click', e => {
  const mark = e.target.closest('.canvas-mark'); if (!mark) return;
  const key = mark.dataset.key, messages = [...$('#messages').querySelectorAll('.msg[data-version]')];
  if (mark.dataset.done) return goToMessage($(`#messages .done-note[data-done="${CSS.escape(mark.dataset.done)}"]`));
  if (key) showVersion(key);
  else goToMessage(mark.classList.contains('current') ? $('#canvas-source') : messages.reverse().find(el => el.dataset.version === key));
});
$('#messages').addEventListener('click', e => { const thought = e.target.closest('.msg.thought'); if (!thought) return; const id = thought.dataset.thought; if (openThoughts.has(id)) openThoughts.delete(id); else openThoughts.add(id); thought.classList.toggle('open', openThoughts.has(id)); });
$('#messages').addEventListener('click', e => { const badge = e.target.closest('.badge.version'); if (badge) showVersion(badge.dataset.key); });
// a check-in message highlights its items (again: back to the whole board)
function toggleCheckinFocus(el) {
  const key = `msg:${el.dataset.msg}`;
  if (state.focusDay === key) return clearFocus();
  if (state.viewKey) { state.viewKey = null; drawPlan({ refit: true }); }
  state.focusDay = key; applyFocus(key);
}
$('#messages').addEventListener('click', e => { const el = e.target.closest('.msg.checkin'); if (el && !e.target.closest('a, button') && !getSelection().toString()) toggleCheckinFocus(el); });
$('#messages').addEventListener('keydown', e => { const el = e.target.closest?.('.msg.checkin'); if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleCheckinFocus(el); } });
$('#version-latest').onclick = () => { state.viewKey = null; state.sheet = 'overview'; drawPlan({ refit: true }); chatScroll.follow = false; renderMessages(); goToMessage($('#canvas-source')); };
new ResizeObserver(() => { placeCanvasMarks(); renderDrawingBar(); }).observe($("#messages"));
// The drawing runs beside the chat and its record stays where it began. While that record's running step is out
// of sight (the user kept talking), the step is pinned above the input with a stop button; once the record is in
// view, or the drawing ends, the bar goes.
function runningStep() { return [...document.querySelectorAll('#messages .progress-step.running')].at(-1) || null; }
function renderDrawingBar() {
  syncLock();
  const bar = $('#drawing-bar'), drawing = state.current?.drawing;
  const step = drawing ? runningStep() : null;
  let away = !!drawing;
  if (step) {
    const box = $('#messages').getBoundingClientRect(), r = step.getBoundingClientRect();
    away = r.bottom <= box.top + 4 || r.top >= box.bottom - 4;
  }
  bar.hidden = !away;
  if (!away) return;
  const stopping = drawing.status === 'stopping';
  bar.querySelector('.drawing-label').textContent = stopping ? '그리기를 멈추는 중…' : drawing.step?.label || '다이어그램을 그리는 중';
  // the time of the step now running, not of the whole drawing (each step starts again from 0)
  bar.querySelector('.drawing-time').dataset.started = drawing.step?.startedAt || drawing.startedAt;
  $('#drawing-stop').disabled = stopping;
  tickProgress();
}
$('#drawing-bar .drawing-label').onclick = () => {
  const step = runningStep(); if (!step) return;
  chatScroll.follow = false;
  step.closest('.progress-log')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
};
$('#drawing-stop').onclick = async () => {
  const id = state.current?.id; if (!id) return;
  $('#drawing-stop').disabled = true;
  try { applyRuntimeView(await api(`/plans/${id}/runtime/stop-drawing`, 'POST', {})); }
  catch (e) { if (state.current?.id === id) { state.current.messages.push({ role: 'error', text: `그리기를 멈추지 못했습니다. ${e.message}` }); renderMessages(); } }
};
const chatScroll = { follow: true, signature: '' };
function showJump() {
  const box = $('#messages'), chat = $('#chat'), jump = $('#jump-latest');
  jump.style.bottom = `${chat.clientHeight - box.offsetTop - box.clientHeight + 12}px`;
  jump.hidden = false;
}
function followChat() {
  chatScroll.follow = true; $('#jump-latest').hidden = true;
  const box = $('#messages'); box.scrollTop = box.scrollHeight;
}
$('#messages').addEventListener('scroll', () => {
  const box = $('#messages');
  chatScroll.follow = box.scrollHeight - box.scrollTop - box.clientHeight < 32;
  if (chatScroll.follow) $('#jump-latest').hidden = true;
  renderDrawingBar();
});
$('#jump-latest').onclick = () => {
  const box = $('#messages');
  chatScroll.follow = true; $('#jump-latest').hidden = true;
  box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
};

// ---------- progress ----------
// Steps the application records while the agents work, and a "thinking" line
// when nothing has appeared for a moment, so a long run never looks frozen.
const lastActivity = { signature: '', at: Date.now() };
const STEP_MARK = { running: '', done: '✓', warn: '!', failed: '✕', stopped: '■' };
const duration = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s}초` : `${Math.floor(s / 60)}분 ${s % 60}초`; };
function progressHtml(steps, esc) {
  return `<div class="progress-log">${steps.map(step => {
    const ms = step.endedAt ? Date.parse(step.endedAt) - Date.parse(step.startedAt) : 0;
    const time = step.status === 'running' ? `<span class="progress-time" data-started="${esc(step.startedAt)}"></span>` : ms >= 3000 ? `<span class="progress-time">${duration(ms)}</span>` : '';
    return `<div class="progress-step ${esc(step.status)}"><span class="progress-mark">${STEP_MARK[step.status] ?? ''}</span><span class="progress-label">${esc(step.label)}</span>${time}</div>`;
  }).join('')}</div>`;
}
function tickProgress() {
  for (const el of document.querySelectorAll('#messages .progress-time[data-started], #drawing-bar .drawing-time[data-started]')) el.textContent = duration(Date.now() - Date.parse(el.dataset.started));
  const indicator = document.querySelector('#messages .thinking-indicator');
  if (!indicator) return;
  const run = state.current?.runtime, idle = Date.now() - lastActivity.at;
  indicator.hidden = idle < 1500 || run?.status === 'waiting' || !!document.querySelector('#messages .progress-step.running');
  indicator.querySelector('.progress-time').textContent = duration(idle);
}
setInterval(tickProgress, 1000);

const dayLabel = iso => { const d = new Date(iso + 'T00:00:00Z'); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${'일월화수목금토'[d.getUTCDay()]})`; };

// Shift + → moves the conversation to the next day (a dashed date line in the chat; the AI takes it as
// today). Shift + ← takes the last line back while nothing has been said after it.
document.addEventListener('keydown', async e => {
  if (!e.shiftKey || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') || e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target;
  if (t.closest?.('dialog, select') || (t.matches?.('input, textarea') && t.value)) return;   // keep text selection
  if (!state.current || state.sending) return;
  e.preventDefault();
  try { state.current = await api(`/plans/${state.current.id}/day`, 'POST', { delta: e.key === 'ArrowRight' ? 1 : -1 }); renderMessages(); }
  catch (err) { state.current.messages.push({ role: 'error', text: err.message }); renderMessages(); }
});

// Numbered answers under the assistant's question: click one (or press its number), or type your own.
// Questions that allow several answers get check marks and a send button.
function choicesHtml(c, active, answered, esc) {
  const picked = t => answered && answered.split(', ').includes(t);
  const rows = c.options.map((o, k) => `<button type="button" class="ch${picked(o) ? ' picked' : ''}${active && state.picks.has(k) ? ' on' : ''}" data-k="${k}"${active ? '' : ' disabled'}><span class="ch-k">${c.multi ? (active && state.picks.has(k) ? '✓' : '') || k + 1 : k + 1}</span><span class="ch-t">${esc(o)}</span></button>`).join('');
  const other = active ? `<form class="ch-other"><span class="ch-k">✎</span><input type="text" placeholder="직접 입력" aria-label="직접 입력"><button type="submit">보내기</button></form>` : '';
  const multi = active && c.multi ? `<button type="button" class="ch-send"${state.picks.size ? '' : ' disabled'}>고른 것 보내기${state.picks.size ? ` (${state.picks.size})` : ''}</button>` : '';
  return `<div class="choices${active ? ' active' : ''}${c.multi ? ' multi' : ''}">${c.multi && active ? '<div class="ch-hint">여러 개 고를 수 있어요</div>' : ''}${rows}${other}${multi}</div>`;
}
function activeChoices() {
  const msgs = state.current?.messages || [];
  const m = msgs.at(-1);
  return !state.sending && m?.role === 'assistant' && m.choices?.options?.length ? m.choices : null;
}
function pickChoice(k) {
  const c = activeChoices();
  if (!c || !c.options[k]) return;
  if (c.actions?.[k] === 'split' || c.actions?.[k] === 'keep') return answerSplit(c.actions[k] === 'split');
  if (!c.multi) { state.picks.clear(); send(c.options[k]); return; }
  state.picks.has(k) ? state.picks.delete(k) : state.picks.add(k);
  renderMessages();
}
$('#messages').addEventListener('click', e => {
  const b = e.target.closest('.choices.active .ch');
  if (b) return pickChoice(Number(b.dataset.k));
  if (e.target.closest('.choices.active .ch-send')) {
    const c = activeChoices(); if (!c) return;
    const text = [...state.picks].sort((a, b) => a - b).map(k => c.options[k]).join(', ');
    state.picks.clear(); if (text) send(text);
  }
});
$('#messages').addEventListener('submit', e => {
  if (!e.target.closest('.ch-other')) return;
  e.preventDefault();
  const v = e.target.querySelector('input').value.trim();
  const c = activeChoices();
  const picked = c?.multi ? [...state.picks].sort((a, b) => a - b).map(k => c.options[k]) : [];
  const text = [...picked, v].filter(Boolean).join(', ');
  state.picks.clear(); if (text) send(text);
});
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, textarea, select, dialog')) return;
  const c = activeChoices();
  const k = Number(e.key) - 1;
  if (c && Number.isInteger(k) && k >= 0 && k < c.options.length) { e.preventDefault(); pickChoice(k); }
});

function renderPlanSelect() {
  const sel = $('#plan-select');
  sel.innerHTML = state.plans.map(p => `<option value="${p.id}">${p.name.replace(/</g, '&lt;')}</option>`).join('');
  if (state.current) sel.value = state.current.id;
}

// ---------- browser notifications (this tab open, but not being looked at) ----------
// When a reply is finished (or a check-in arrives) and the reader is elsewhere, Chrome shows a notification;
// clicking it brings this tab back, and a check-in shows its items on the board. On per browser.
const notifySeen = new Set();
const notifyOn = () => typeof Notification !== 'undefined' && Notification.permission === 'granted' && localStorageGet('aiplan.notify') === 'on';
function renderNotifyButton() {
  const b = $('#notify-btn');
  if (typeof Notification === 'undefined') { b.hidden = true; return; }
  const on = notifyOn(), blocked = Notification.permission === 'denied';
  b.setAttribute('aria-pressed', String(on));
  b.textContent = on ? '알림 켬' : blocked ? '알림 차단됨' : '알림 켜기';
  b.title = blocked ? '크롬에서 이 사이트의 알림이 차단되어 있습니다. 주소창 왼쪽의 사이트 설정에서 알림을 허용해 주세요.' : on ? '눌러서 알림 끄기' : 'AI의 답이나 일정 점검이 오면, 이 탭을 보고 있지 않을 때 크롬 알림으로 알려 줍니다';
}
$('#notify-btn').onclick = async () => {
  if (notifyOn()) { localStorageSet('aiplan.notify', 'off'); return renderNotifyButton(); }
  if (Notification.permission === 'default') await Notification.requestPermission().catch(() => {});
  if (Notification.permission === 'granted') localStorageSet('aiplan.notify', 'on');
  renderNotifyButton();
};
// what was already there when the plan was opened is not announced
function markSeen(rec) { for (const m of rec?.messages || []) if (m.id) notifySeen.add(m.id); }
function notifyNew(rec, wasActive) {
  const fresh = (rec.messages || []).filter(m => m.id && !notifySeen.has(m.id));
  const done = !runActive(rec.runtime);
  // a reply is announced once its run has ended (not while the text is still coming)
  if (!done) return;
  markSeen(rec);
  const replies = fresh.filter(m => m.role === 'assistant' && m.text && !m.system && !m.progress && !m.streaming);
  if (!wasActive && !replies.some(m => m.checkin) || !replies.length || !notifyOn() || (!document.hidden && document.hasFocus())) return;
  const checkin = replies.find(m => m.checkin), last = checkin || replies.at(-1);
  const plain = String(last.text).replace(/[#*_`>|]/g, '').replace(/\s+/g, ' ').trim();
  const n = new Notification(`${rec.name || '계획'} · ${checkin ? '일정 점검' : 'AI 답변'}`, { body: plain.length > 140 ? `${plain.slice(0, 140)}…` : plain, tag: `aiplan:${rec.id}:${last.id}` });
  n.onclick = () => {
    window.focus(); n.close();
    if (checkin) { const el = $(`.msg.checkin[data-msg="${CSS.escape(checkin.id)}"]`); if (el) { el.scrollIntoView({ block: 'center' }); if (state.focusDay !== `msg:${checkin.id}`) toggleCheckinFocus(el); } }
  };
}
function renderBanner() { $('#key-banner').hidden = state.mock || !state.current?.runtime?.error; }
function applyRuntimeView(rec) {
  if (state.current?.id !== rec.id) return;
  if (rec.runtimeEpoch === state.current.runtimeEpoch && (rec.eventSequence || 0) < (state.current.eventSequence || 0)) return;
  if ((rec.revision || 0) < (state.current.revision || 0)) return;
  const old = state.current.runtime;
  if (old?.id === rec.runtime?.id && old?.sequence > rec.runtime?.sequence) return;
  const changed = JSON.stringify([state.current.plan, state.current.pending]) !== JSON.stringify([rec.plan, rec.pending]);
  const previewed = JSON.stringify(state.current.drawing?.previews || null) !== JSON.stringify(rec.drawing?.previews || null);
  const wasActive = !!runActive(old);
  state.current = rec; updateComposer();
  renderReferenceToggle();
  if (changed && !nodeDrag) state.positions = validPositions(rec);
  renderMessages(); renderBanner();
  if (changed || previewed) drawPlan({ refit: !state.scene });
  notifyNew(rec, wasActive);
}

// A slow answer for a board opened earlier never replaces the board opened after it (switching quickly on a slow
// connection used to leave the earlier board's drawing on screen).
let openSequence = 0;
async function openPlan(id) {
  const sequence = ++openSequence;
  const rec = await api(`/plans/${id}`);
  if (sequence !== openSequence) return;
  state.current = rec;
  markSeen(state.current);
  updateComposer();
  state.positions = validPositions(state.current);
  state.picks.clear(); demoSkip = 0;
  clearReferences();
  localStorageSet('aiplan.current', id);
  chatScroll.follow = true; $('#jump-latest').hidden = true;
  renderPlanSelect(); renderMessages(); drawPlan({ refit: true }); codexUI.connect(id, state.mock);
}

async function answerSplit(accept) {
  if (!state.current || state.sending) return;
  try {
    state.current = await api(`/plans/${state.current.id}/split`, 'POST', { accept });
    renderMessages(); drawPlan({ refit: true });
  } catch (e) { state.current.messages.push({ role: 'error', text: e.message }); renderMessages(); }
}

// Share link: the server puts a read-only page (this chat and its diagrams) on the web; the link is copied.
$('#share-btn').onclick = async () => {
  if (!state.current) return;
  const btn = $('#share-btn'), note = $('#share-note');
  btn.disabled = true; btn.textContent = '올리는 중…';
  try {
    const { url } = await api(`/plans/${state.current.id}/publish`, 'POST', {});
    let copied = false;
    try { await navigator.clipboard.writeText(url); copied = true; } catch { /* the address is shown to copy by hand */ }
    note.textContent = `${copied ? '링크를 복사했어요' : '링크'}: ${url} (반영까지 1분쯤)`;
    note.hidden = false;
  } catch (e) { note.textContent = e.message; note.hidden = false; }
  finally { btn.disabled = false; btn.textContent = '공유 링크'; }
};

async function refreshState() {
  const s = await api('/state');
  state.plans = s.plans; state.settings = s.settings; state.mock = s.mock; state.demoReplay = s.demoReplay; state.cardBoard = !!s.cardBoard;
  document.body.classList.toggle('card-board', state.cardBoard); renderIconToggle(); renderPrintToggle(); renderProjectorToggle();
  renderBanner();
}

// ---------- local files (development copy, from this Mac) ----------
// Each picked file is uploaded to the plan's work folder at once; its path goes with the next message, so the
// agent (with Claude Code's tools) reads it from there.
const attached = [];
function renderFiles() {
  const box = $('#chat-files'); box.hidden = !attached.length;
  box.innerHTML = attached.map((f, i) => `<button type="button" class="file-chip${f.path ? '' : f.error ? ' failed' : ' uploading'}" data-i="${i}" title="${f.error ? f.error.replace(/"/g, '&quot;') : '눌러서 빼기'}"><span aria-hidden="true">📄</span><span class="file-name">${f.name.replace(/</g, '&lt;')}</span><span aria-hidden="true">×</span></button>`).join('');
}
$('#chat-files').addEventListener('click', e => { const b = e.target.closest('.file-chip'); if (b) { attached.splice(Number(b.dataset.i), 1); renderFiles(); } });
async function attachFiles(files) {
  const planId = state.current?.id; if (!planId || !files.length) return;
  for (const file of files) {
    const entry = { name: file.name }; attached.push(entry); renderFiles();
    try {
      const r = await fetch(`/api/plans/${planId}/files?name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(out.error || '첨부하지 못했습니다.');
      entry.path = out.path;
    } catch (error) { entry.error = error.message; }
    renderFiles();
  }
}
// files dragged from Finder onto the chat (only where the server takes uploads: the development copy, on this Mac)
let fileUpload = false, dragDepth = 0;
const dragsFiles = e => fileUpload && [...(e.dataTransfer?.types || [])].includes('Files');
const chatEl = $('#chat');
chatEl.addEventListener('dragenter', e => { if (!dragsFiles(e)) return; e.preventDefault(); dragDepth++; chatEl.classList.add('file-drop'); });
chatEl.addEventListener('dragover', e => { if (!dragsFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
chatEl.addEventListener('dragleave', e => { if (!dragsFiles(e)) return; if (--dragDepth <= 0) { dragDepth = 0; chatEl.classList.remove('file-drop'); } });
chatEl.addEventListener('drop', e => {
  if (!dragsFiles(e)) return; e.preventDefault(); dragDepth = 0; chatEl.classList.remove('file-drop');
  attachFiles([...e.dataTransfer.files]);
});
// a file dropped beside the chat must not make the browser leave the app to open it
window.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
window.addEventListener('drop', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
fetch('/api/health').then(r => r.json()).then(h => { fileUpload = !!h.fileUpload; }).catch(() => {});
const filesNote = files => files.length ? `\n\n첨부 파일 (이 맥에 저장됨, 읽어서 참고하세요):\n${files.map(f => `- ${f.name}: ${f.path}`).join('\n')}` : '';

async function send(text, { interrupt = false } = {}) {
  if (!state.current) return;
  // attached files that finished uploading go with this message
  const ready = attached.filter(f => f.path);
  if (ready.length) { text += filesNote(ready); attached.splice(0, attached.length, ...attached.filter(f => !f.path && !f.error)); renderFiles(); }
  const references = resolveReferences(state.current.pending || state.current.plan, state.references);
  // randomUUID exists only on https or this Mac; over plain http on the Wi-Fi the other form stands in
  const clientMessageId = crypto.randomUUID?.() || `m-${Date.now().toString(36)}-${[...crypto.getRandomValues(new Uint32Array(3))].map(n => n.toString(36)).join('')}`;
  // asked what to do now, what to watch out for or the order of the work, in any words: the board shows it (2026-11-26,
  // 2026-11-27)
  if (state.cardBoard) overhear(text);
  const queued = { role: 'user', planId: state.current.id, clientMessageId, text, references, delivery: 'pending' };
  state.outbox.set(clientMessageId, queued);
  followChat();
  // on the card board what is picked stays picked after the message goes (2026-11-25, the user: the picks went as soon
  // as they wrote in the chat); an item the AI removes drops out of the picks when the board changes (drawCards)
  if (state.cardBoard) renderReferences(); else clearReferences();
  state.picks.clear(); demoSkip = 0;
  updateComposer();
  const planId = state.current.id;
  renderMessages();
  try {
    const out = await api(`/plans/${planId}/chat`, 'POST', { message: text, stream: !state.mock, clientMessageId, interrupt, references: references.map(({ kind, id }) => ({ kind, id })) });
    // Keep optimistic messages until either HTTP or SSE contains their saved ID.
    queued.delivery = 'accepted';
    if (state.mock) state.outbox.delete(clientMessageId);
    if (state.current?.id !== planId) { state.outbox.delete(clientMessageId); return; }
    if (out.runtime || !state.mock) { applyRuntimeView(out); return; }
    const first = !state.scene;
    state.current = out;
    renderMessages();
    if (out.changed || out.proposed || !out.pending) drawPlan({ refit: first });
  } catch (e) {
    queued.delivery = 'failed';
    if (state.current?.id !== planId) return;
    state.references = [...state.references, ...references]; renderReferences();
    if (e.data?.messages) state.current = e.data;
    else state.current.messages.push({ role: 'error', text: e.message });
  } finally {
    if (state.current?.messages.some(message => message.clientMessageId === clientMessageId)) state.outbox.delete(clientMessageId);
    updateComposer();
    renderMessages();
    await refreshState(); renderPlanSelect();
  }
}

function updateComposer() {
  state.sending = !!runActive(state.current?.runtime) || [...state.outbox.values()].some(message => message.planId === state.current?.id && message.delivery === 'pending') || !!state.current?.messages.some(message => ['queued', 'pending'].includes(message.delivery));
  updateSendButton();
}
// While Claude answers: an empty box makes the button stop the answer; typed text
// makes it send, which stops the answer and starts a new one with that text.
function answering() { return !state.mock && runActive(state.current?.runtime); }
function updateSendButton() {
  const button = $('#send'), stop = answering() && !$('#input').value.trim(), stopping = stop && state.current?.runtime?.status === 'stopping';
  button.textContent = stopping ? '중단하는 중…' : stop ? '응답 중단' : '보내기';
  button.classList.toggle('stop', stop);
  button.disabled = !state.current || stopping;
}
async function stopAnswer() {
  const id = state.current?.id; if (!id) return;
  try { applyRuntimeView(await api(`/plans/${id}/runtime/interrupt`, 'POST', {})); }
  catch (e) { if (state.current?.id === id) { state.current.messages.push({ role: 'error', text: `응답을 중단하지 못했습니다. ${e.message}` }); renderMessages(); } }
  finally { updateSendButton(); }
}

// The chat box grows with what is typed (like a chat app) up to its max height (CSS, 240px or less), then
// scrolls. Empty, it fits its placeholder but no more than three lines.
function fitInput() {
  const inp = $('#input');
  const empty = !inp.value;
  if (empty) inp.value = inp.placeholder;
  inp.style.height = 'auto';
  const cs = getComputedStyle(inp);
  const max = empty ? parseFloat(cs.lineHeight) * 3 + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + 2 : parseFloat(cs.maxHeight) || Infinity;
  const h = inp.scrollHeight + 2;
  inp.style.height = `${Math.min(h, max)}px`;
  inp.style.overflowY = h > max ? 'auto' : 'hidden';
  if (empty) inp.value = '';
}
$('#input').addEventListener('input', () => { fitInput(); updateSendButton(); });
window.addEventListener('resize', fitInput);
$('#composer').onsubmit = e => {
  e.preventDefault();
  const t = $('#input').value.trim(), interrupt = answering();
  // Enter on an empty box never stops an answer; only the button does.
  if (!t && !attached.some(f => f.path)) { if (interrupt && e.submitter === $('#send')) stopAnswer(); return; }
  $('#input').value = ''; fitInput(); send(t || '첨부한 파일을 봐 줘.', { interrupt }); updateSendButton(); $('#input').focus({ preventScroll: true });
};
$('#input').addEventListener('keydown', e => {
  if (e.key === 'Tab' && !e.shiftKey && demoActive()) { e.preventDefault(); demoTab(); return; }
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#composer').requestSubmit(); }
});

// ---------- presenting (demo only, plan named "10/20 석사미팅") ----------
// The next line of the demo script waits in the empty chat box as grey placeholder text; Tab completes it
// (fills it in), Enter sends it. Tab on a completed line skips to the following one.
const DEFAULT_PLACEHOLDER = $('#input').placeholder;
let demoSkip = 0;
const demoActive = () => !!state.demoReplay && !!state.current && isDemoPlan(state.current.name);
function demoIndex() {
  const sent = (state.current?.messages || []).filter(m => m.role === 'user' && !m.confirm).map(m => m.text);
  return Math.min(DEMO_STEPS.length, nextDemoStep(sent) + demoSkip);
}
function demoTab() {
  const inp = $('#input');
  const k = demoIndex();
  if (k >= DEMO_STEPS.length) return;
  if (inp.value.trim() === DEMO_STEPS[k].text.trim()) { demoSkip++; inp.value = ''; renderDemoHint(); return; }
  inp.value = DEMO_STEPS[k].text;
  fitInput();
  inp.setSelectionRange(inp.value.length, inp.value.length);
  inp.scrollTop = inp.scrollHeight;
}
function renderDemoHint() {
  const inp = $('#input');
  if (!demoActive()) { inp.placeholder = DEFAULT_PLACEHOLDER; inp.classList.remove('demo-ghost'); fitInput(); return; }
  const k = demoIndex();
  inp.placeholder = k >= DEMO_STEPS.length ? '' : DEMO_STEPS[k].text;
  inp.classList.toggle('demo-ghost', k < DEMO_STEPS.length);
  fitInput();
}
$('#plan-select').onchange = e => openPlan(e.target.value);
$('#new-plan').onclick = async () => { const p = await api('/plans', 'POST', {}); await refreshState(); await openPlan(p.id); $('#input').focus(); };
$('#plan-menu-btn').onclick = e => { e.stopPropagation(); $('#plan-menu').hidden = !$('#plan-menu').hidden; };
document.addEventListener('click', () => ($('#plan-menu').hidden = true));
$('#plan-menu').onclick = async e => {
  const act = e.target.dataset.act;
  if (!act || !state.current) return;
  if (act === 'rename') {
    const name = prompt('계획 이름', state.current.name);
    if (name && name.trim()) { await api(`/plans/${state.current.id}`, 'PATCH', { name }); await refreshState(); await openPlan(state.current.id); }
  } else if (act === 'delete') {
    if (!confirm(`"${state.current.name}" 계획과 대화를 삭제할까요?`)) return;
    await api(`/plans/${state.current.id}`, 'DELETE');
    await refreshState();
    if (!state.plans.length) await api('/plans', 'POST', {}), await refreshState();
    await openPlan(state.plans[0].id);
  }
};

// ---------- settings ----------
function openSettings() {
  $('#s-model').value = state.settings.model || 'claude-opus-5-5';
  $('#s-workspace').value = state.settings.workspace || '';
  $('#s-effort').value = state.settings.reasoningEffort || 'medium';
  $('#s-err').textContent = '';
  $('#settings').showModal();
}
// the settings button was removed from the chat (2026-11-04); the dialog still opens from the Claude banner
$('#banner-settings').onclick = openSettings;
$('#s-cancel').onclick = () => $('#settings').close();
$('#s-test').onclick = async () => {
  const status = $('#s-connection-state'); status.textContent = 'Claude 연결 확인 중…'; $('#s-test').disabled = true;
  try { const out = await api('/settings/test', 'POST', {}); status.textContent = (out.ok ? 'Claude 로그인 정보를 찾았습니다. 첫 메시지에서 로그인 만료 오류가 나면 다시 로그인해 주세요.' : out.needsLogin ? 'Claude 로그인이 필요합니다. 터미널에서 claude를 실행해 로그인하거나 ANTHROPIC_API_KEY를 설정해 주세요.' : out.error || '연결을 확인하지 못했습니다.') + (!out.imageGeneration ? '' : out.imageGeneration.ok ? ' 이미지 생성(Codex)도 연결되었습니다.' : ' 이미지 생성(Codex)은 연결되지 않았습니다. codex login을 확인해 주세요.'); }
  catch (e) { status.textContent = e.message; }
  finally { $('#s-test').disabled = false; }
};
$('#settings-form').onsubmit = async e => {
  e.preventDefault();
  $('#s-err').textContent = '';
  try {
    state.settings = await api('/settings', 'PUT', { model: $('#s-model').value, workspace: $('#s-workspace').value, reasoningEffort: $('#s-effort').value });
    if (state.current) drawPlan();
    renderBanner();
    $('#settings').close();
  } catch (err) { $('#s-err').textContent = err.message; $('#s-save').disabled = false; }
};

// ---------- divider ----------
const divider = $('#divider');
const setChatW = w => { const v = Math.max(300, Math.min(window.innerWidth * 0.7, w)); document.documentElement.style.setProperty('--chat-w', `${v}px`); localStorageSet('aiplan.chatWidth', String(Math.round(v))); };
divider.addEventListener('pointerdown', e => {
  divider.setPointerCapture(e.pointerId);
  const move = ev => setChatW(ev.clientX);
  const up = () => { divider.removeEventListener('pointermove', move); divider.removeEventListener('pointerup', up); boardResized(); };
  divider.addEventListener('pointermove', move); divider.addEventListener('pointerup', up);
});
divider.addEventListener('keydown', e => { const w = $('#chat').getBoundingClientRect().width; if (e.key === 'ArrowLeft') setChatW(w - 24); if (e.key === 'ArrowRight') setChatW(w + 24); });

function localStorageGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localStorageSet(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } }

export async function loadFonts() {
  try { await Promise.all([400, 500, 600, 700, 800, 900].map(w => document.fonts.load(`${w} 20px "Pretendard Variable"`, '가나다 ABC 123'))); } catch { /* fall back to system font */ }
  await document.fonts?.ready;
}

// ---------- boot ----------
(async () => {
  // a width dragged before the quarter-screen default (aiplan.chatW) is not restored
  const w = Number(localStorageGet('aiplan.chatWidth'));
  if (w) setChatW(w);
  // the full-size portraits and cartoon faces are only for older (v4) drawings: fetched when one is drawn, not
  // ahead of time; today's drawings use the small photos in /assets/people-lowres
  await loadFonts();
  clearMeasureCache();
  await refreshState();
  if (!state.plans.length) { await api('/plans', 'POST', {}); await refreshState(); }
  const last = localStorageGet('aiplan.current');
  await openPlan(state.plans.some(p => p.id === last) ? last : state.plans[0].id);
  // Experiment add-on (experiment/public/client.js): reports what this page shows, or mirrors a participant's page
  // on the dashboard. It reaches the app only through this bridge; without the add-on the import fails quietly.
  import('./experiment/client.js?v=mx2itrg8').then(mod => mod.start?.({
    state, openPlan, drawPlan, renderMessages, showVersion, clockMoved, renderClockBadge, renderReferences, insets,
    get canvas() { return canvas; }, get viewport() { return canvas === rasterCanvas ? rasterViewport : canvas === cardCanvas ? cardViewport : svg; },
  })).catch(() => {});
})();
