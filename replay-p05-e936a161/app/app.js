import { createCanvas } from './canvas.js';
import { layoutPlan } from './diagram/layout.js';
import { renderScene } from './diagram/render.js';
import { clearMeasureCache } from './diagram/text.js';
import { normalizePlan, scheduleCells, DONE_KINDS, urgencyOf, todoOrder, todoFocus, delayImpact } from './diagram/plan-model.js';
import { setClockOffset, clockOffset, appNow, appToday } from './clock.js';
import { GREETING } from './greeting.js';
import { DEMO_STEPS, isDemoPlan, nextDemoStep } from './demo-script.js';
import { photoLookup } from './diagram/lab-people.js';
import { createCodexUI, runActive } from './codex-ui.js';
import { resolveReferences, referenceKey, referenceLabel, MAX_REFERENCES } from './diagram/references.js';
import { renderMarkdown } from './markdown.js';
import { effectiveDesign } from './diagram/document.js';
import { planSheets, rasterCalendarDays, sheetPhases, diagramKey, sceneTexts } from './diagram/sheets.js';
import { renderScene as drawSketchScene, fitSceneText, NEXT_LOOK, cardNodeIds } from './diagram/scene-render.js';
import { planChanges } from './diagram/changes.js';
// the to-do list's first two items (ids), marked on the drawing
// the app's time of day in Korea ('14:49'): an item due today is late once its time is past
const appTime = () => new Date(appNow()).toLocaleTimeString('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' });
const lateKey = plan => (plan ? [...(delayImpact(plan, appToday(), appTime())?.late.keys() || [])].join(',') : '');
const nextTodos = plan => (plan ? todoOrder(plan, appToday()).slice(0, 2).map(t => t.node.id) : []);
import { itemGaps, nestedIds, partOf, cardTags } from './diagram/gaps.js';

const $ = s => document.querySelector(s);
const state = { plans: [], versionPlans: new Map(), viewKey: null, settings: {}, current: null, mock: false, sending: false, fitted: null, scene: null, positions: {}, references: [], wrap: false,   // the wrapped one-screen view was removed (2026-10-20); a long plan is split into canvases instead
  picks: new Set(), outbox: new Map() };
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
function clockMoved() { shownDay = appToday(); if (state.current) setTimeout(() => drawPlan(), 0); }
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
function renderSketchScene(img, plan, sheetId) {
  const scene = img && !img.preview ? img.scene : null;
  $('#sketch-toggle').hidden = !scene;
  $('#sketch-toggle').textContent = state.showSketch ? '앱 그림 보기' : '스케치 보기';
  const show = !!scene && !state.showSketch;
  sceneLayer.hidden = !show; rasterImage.style.visibility = show ? 'hidden' : '';
  if (!show) { state.changeTags = []; return; }
  // what changed since the user last confirmed it; not on an earlier drawing opened from the chat
  const changes = scene.clean && !state.viewKey ? planChanges(plan, state.current?.seen) : new Map();
  const changeKey = JSON.stringify([...changes].map(([id, c]) => [id, c.kind, [...c.was], c.gone]));
  const key = `${img.id}:${changeKey}:${scene.at}:${scene.clean ? JSON.stringify([(plan?.nodes || []).map(n => [n.id, n.data?.status, !!n.done, n.date?.start, n.date?.end]), nextTodos(plan), lateKey(plan)]) + appToday() : ''}`;
  if (sceneShown === key) return;
  sceneShown = key;
  sceneLayer.style.width = `${img.width}px`; sceneLayer.style.height = `${img.height}px`;
  const texts = sceneTexts(plan, sheetId, img);
  const drawn = drawSketchScene(scene, texts, img, img.url, { nodes: plan?.nodes || [], links: plan?.links || [], photos: LAB_FACES, today: appToday(), focus: plan ? todoFocus(plan, appToday(), cardNodeIds(scene, texts)) : null, delay: plan ? delayImpact(plan, appToday(), appTime()) : null, changes });
  sceneLayer.innerHTML = drawn.svg;
  // the tags' places as parts of the drawing, for the buttons over them (renderNodeHits)
  state.changeTags = (drawn.changeTags || []).map(t => ({ ...t, x: t.x / img.width, y: t.y / img.height, w: t.w / img.width, h: t.h / img.height }));
  fitSceneText(sceneLayer);
  // a drawing drawn again keeps what is picked: its delay stream stays unfolded, its blanks orange
  try { showGapMarks(); } catch { /* before the page has set up its pointer state */ }
}
$('#sketch-toggle').onclick = () => { state.showSketch = !state.showSketch; sceneShown = null; renderSketchScene(state.rasterImage, state.rasterPlan, state.sheet); renderNodeHits(state.rasterImage, state.rasterPlan, hitOptions); };
const onZoom = k => {
  $('#zoom-level').textContent = `${Math.round(k * 100)}%`;
  // region borders and labels keep their screen size at any zoom
  rasterStage.style.setProperty('--inv', String(1 / k));
  // zooming out of a detail sheet, past its fitted size, goes back to the overview
  if (canvas === rasterCanvas && state.sheet !== 'overview' && state.sheetFitK && !state.sheetMoving && k < state.sheetFitK * 0.9) showSheet('overview');
};
const vectorCanvas = createCanvas(svg, world, { onZoom });
const rasterCanvas = createCanvas(rasterViewport, rasterStage, { onZoom });
let canvas = vectorCanvas;
$('#zoom-in').onclick = () => canvas.zoomBy(1.2);
$('#zoom-out').onclick = () => canvas.zoomBy(1 / 1.2);
$('#zoom-fit').onclick = () => { clearFocus(false); state.scene && canvas.fit(state.scene.width, state.scene.height, 28, insets()); };

const KIND_NAMES = { person: '사람', event: '이벤트', task: '업무', deliverable: '결과물', goal: '최종 목표', link: '정보의 흐름', 'link-label': '흐름 메모', title: '제목', calendar: '주요 일정', milestone: '마일스톤', item: '아이템', hypothesis: '가설', idea: '아이디어', constraint: '제약', question: '질문', decision: '결정' };

// Draw the latest plan. Older saved proposals remain readable as legacy data.
function drawPlan({ refit = false } = {}) {
  const base = state.current ? normalizePlan(state.current.plan) : null;
  const pending = state.current?.pending ? normalizePlan(state.current.pending) : null;
  // An earlier drawing opened from its bookmark in the chat stands in for the current one.
  const viewed = state.viewKey && state.versionPlans.get(state.viewKey);
  const plan = viewed ? normalizePlan(viewed) : withPreviews(pending || base, state.current?.drawing?.previews);
  $('#version-banner').hidden = !viewed;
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
    if (!img) { rasterImage.hidden = true; renderSketchScene(null); renderSheetRegions([], null); renderFaces(null); renderNodeHits(null); renderGapMarks(null); renderReferences(); renderRasterFocus(null, []); state.rasterImage = null; state.scene = null; state.fitted = null; renderOverlays(null); return; }
    const changed = rasterImage.getAttribute('src') !== img.url;
    rasterImage.hidden = false; rasterImage.src = img.url; rasterImage.alt = sheet.id === 'overview' ? plan.title || '계획 다이어그램' : `${plan.title || '계획'} ${sheet.label}`;
    rasterImage.width = img.scene?.sketch?.width || img.width; rasterImage.height = img.scene?.sketch?.height || img.height;  // a sheet the app widened keeps its sketch at the sketch's size
    rasterStage.style.width = `${img.width}px`; rasterStage.style.height = `${img.height}px`;
    state.rasterPlan = plan; renderSketchScene(img, plan, sheet.id);
    renderSheetRegions(sheet.id === 'overview' ? sheets : [], img);
    state.rasterImage = img; renderFaces(img); renderNodeHits(img, plan, { tickable: !viewed }); renderGapMarks(img, plan, viewed ? [] : state.current?.gaps); renderReferences();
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
  renderSheetTabs([]); renderNodeHits(null); renderGapMarks(null);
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

// While a drawing runs, each sheet being drawn shows its in-progress image; a plan
// drawn for the first time gets its overview this way too.
function withPreviews(plan, previews) {
  if (!previews || (plan && plan.version !== 5 && plan.nodes?.length)) return plan;
  const image = id => previews[id] && { id: `preview-${id}-${previews[id].at}`, url: previews[id].url, width: previews[id].width, height: previews[id].height, preview: true };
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
// Lab members' faces: the image model cannot reliably match five attached portraits to five names,
// so the server finds each face circle once per image and the page lays the member's own face over it.
// looked up however the name is written on the board ("윤준우 (석사 졸업학기)", "준협형"): the app's own small photos
const LAB_FACES = photoLookup();
function renderFaces(img) {
  // a drawing the app draws from a layout sketch has its own portraits
  const faces = img?.scene?.clean ? [] : img?.layout?.faces || [];
  $('#face-patches').innerHTML = faces.filter(face => LAB_FACES.has(face.name)).map(face => {
    // the whole round profile (its ring and background too) becomes the photo
    const d = Math.max(face.w * img.width, face.h * img.height) * 1.04;
    const cx = (face.x + face.w / 2) * img.width, cy = (face.y + face.h / 2) * img.height;
    return `<img class="face-patch" src="${LAB_FACES.get(face.name)}" alt="" onerror="this.remove()" style="left:${cx - d / 2}px;top:${cy - d / 2}px;width:${d}px;height:${d}px">`;
  }).join('');
}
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
  const firsts = redrawn ? [] : nextTodos(plan);
  const urgent = id => { const r = firsts.indexOf(id); return r < 0 ? null : { level: `next r${r + 1}`, badge: NEXT_LOOK[r].badge, look: NEXT_LOOK[r] }; };
  // the same blue as the app's drawing
  const ramp = id => { const k = urgent(id)?.look; return k ? `${k.stroke ? `;--u-stroke:${k.stroke};--u-width:${k.width}px` : ''};--u-fill:${k.fill};--u-edge:${k.edge};--u-ink:${k.ink}` : ''; };
  const tick = (id, b) => {
    const node = byId.get(id);
    if (!tickable || !node || !DONE_KINDS.has(node.kind || node.type)) return '';
    const on = !!node.done, label = `${node.name} ${on ? '완료 취소' : '완료로 표시'}`;
    // a done item carries a stamp with the day it was done, over its tick (2026-11-11: a grey card alone did not
    // say when). The day is the board's own (its virtual day in the experiment).
    const day = on && node.doneAt ? new Date(node.doneAt).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' }).replace(/\.\s*/g, '/').replace(/\/$/, '') : '';
    const stamp = day ? `<span class="done-stamp" style="left:${b.x * 100}%;top:${b.y * 100}%" aria-hidden="true"><b>${esc(day)}</b>완료</span>` : '';
    return `<button type="button" class="done-toggle${on ? ' on' : ''}" data-id="${esc(id)}" aria-pressed="${on}" aria-label="${esc(label)}" title="${esc(label)}${day ? ` (${esc(day)} 완료)` : ''}" style="left:${b.x * 100}%;top:${b.y * 100}%">✓</button>${stamp}`;
  };
  // a group drawn as a detail sheet's region stays the region (a click opens that sheet)
  const regions = Object.values(img?.regions || {});
  const overlap = (a, b) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 0 && h > 0 ? w * h / (a.w * a.h + b.w * b.h - w * h) : 0; };
  for (const [id, b] of Object.entries(boxes)) if (regions.some(r => overlap(b, r) > 0.5)) names.delete(id);
  // larger boxes first, so a small card inside a big group is on top
  $('#node-hits').classList.toggle('clean', redrawn);
  $('#node-hits').innerHTML = Object.entries(boxes).filter(([id]) => names.has(id)).sort(([, a], [, b]) => b.w * b.h - a.w * a.h).map(([id, b]) =>
    `<button type="button" class="node-hit${byId.get(id)?.done ? ' done' : ''}${urgent(id) ? ` urgent ${urgent(id).level}` : ''}" data-id="${esc(id)}" aria-pressed="false" aria-label="${esc(names.get(id))} 참조${urgent(id) ? ` (${urgent(id).badge})` : ''}" title="${esc(names.get(id))} — 눌러서 대화에 참조" style="left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * 100}%;height:${b.h * 100}%${ramp(id)}">${urgent(id) ? `<span class="urgent-badge">${urgent(id).badge}</span>` : ''}</button>${tick(id, b)}`).join('');
  // a changed item's "바뀜"/"새로" tag on the app's drawing: pressing it confirms the change (its marks go)
  const tags = img && !img.preview && !state.showSketch && !state.viewKey ? state.changeTags || [] : [];
  $('#node-hits').insertAdjacentHTML('beforeend', tags.map(t => `<button type="button" class="change-hit" data-ids="${esc(t.nodeIds.join(' '))}" aria-label="${esc(t.label)}: 눌러서 확인" title="눌러서 확인 (취소선과 꼬리표가 사라집니다)" style="left:${t.x * 100}%;top:${t.y * 100}%;width:${t.w * 100}%;height:${t.h * 100}%"></button>`).join(''));
  // A drawing the image model drew (not the app) gets the same tags over it, on its cards' bottom border, from where
  // the cards were found (2026-11-11, 진태규's pilot: on these drawings nothing said what was new or had changed).
  // A tag says what the item said before when it changed; pressing it confirms the change.
  if (img && !img.preview && !img.scene?.clean && !state.viewKey) {
    const changes = planChanges(plan, state.current?.seen), shownIds = new Set([...names.keys()]);
    $('#node-hits').insertAdjacentHTML('beforeend', [...changes].filter(([id]) => boxes[id] && shownIds.has(id)).map(([id, c]) => {
      const b = boxes[id], label = c.kind === 'new' ? '새로' : '바뀜';
      const before = [...c.was.values(), ...c.gone].filter(Boolean);
      const what = c.kind === 'new' ? `${names.get(id)}: 새로 생김` : `${names.get(id)}: 바뀜${before.length ? ` (전: ${before.join(', ')})` : ''}`;
      return `<span class="change-anchor" style="left:${(b.x + b.w / 2) * 100}%;top:${(b.y + b.h) * 100}%"><button type="button" class="change-hit change-chip ${c.kind === 'new' ? 'new' : 'changed'}" data-ids="${esc(id)}" aria-label="${esc(what)}: 눌러서 확인" title="${esc(what)} — 눌러서 확인 (꼬리표가 사라집니다)">${label}</button></span>`;
    }).join(''));
  }
}
// The user confirms a change shown on the drawing: the server remembers the item as it is now.
async function confirmChange(ids) {
  if (!state.current || state.viewKey || !ids.length) return;
  try {
    const rec = await api(`/plans/${state.current.id}/seen`, 'POST', { nodeIds: ids });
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
  const gaps = img ? itemGaps(plan, extra) : new Map();
  const names = new Map((plan?.nodes || []).map(node => [node.id, node.name]));
  const shown = id => !!document.querySelector(`#node-hits .node-hit.selected[data-id="${CSS.escape(id)}"]`);
  // the app's drawing shows them itself (dashed, orange while pointed at): no marks over it
  const own = !!img?.scene?.clean && !state.showSketch;
  // a step drawn inside another card gets no tags: the card it is in is the unit with a 기한 and a 담당자
  const nested = nestedIds(boxes), parts = new Set((plan?.nodes || []).filter(partOf).map(node => node.id));
  const tags = img && !img.gapTexts ? cardTags(plan, extra) : new Map();
  const ids = [...new Set([...gaps.keys(), ...tags.keys()])].filter(id => boxes[id] && !nested.has(id) && !parts.has(id));
  $('#gap-marks').innerHTML = own ? '' : ids.map(id => {
    const b = boxes[id], g = gaps.get(id), what = g ? (g.fields.length ? `${g.fields.join(', ')} 미정` : '확인 필요') : '';
    // the card's tags (기한, 담당, other blanks) sit on its top border, right of center, nearly all above it, so the
    // words inside stay clear; the done tick (top left), the D-day badge (bottom right) and the change tags (bottom
    // border) keep their places (2026-11-11, 동혁). A drawing that wrote the blanks on its cards gets none.
    const chips = (tags.get(id) || []).map(t => `<span class="gap-chip${t.open ? '' : ' known'}">${esc(t.field)}: ${esc(t.value)}</span>`).join('');
    // the dashed ring shows only for the item pointed at or picked; the tags always show
    const ring = g ? `<div class="gap-mark${shown(id) ? ' show' : ''}" data-id="${esc(id)}" title="${esc(names.get(id) || '')} — ${esc(what)}" style="left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * 100}%;height:${b.h * 100}%"><span class="sr-only">${esc(names.get(id) || '')}: ${esc(what)}</span></div>` : '';
    return `${ring}${chips ? `<span class="gap-anchor" data-id="${esc(id)}" style="left:${(b.x + b.w) * 100}%;top:${b.y * 100}%"><span class="gap-chips" title="${esc(names.get(id) || '')}${what ? ` — ${esc(what)}` : ''}">${chips}</span></span>` : ''}`;
  }).join('');
}
// Positions of items and faces in each shown image, asked once per image.
const layoutAsks = new Set();
function requestLayout(sheetId, img) {
  if (state.mock || !img || img.preview || img.layout || layoutAsks.has(img.id) || state.current?.pending) return;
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
  document.querySelectorAll('.ps-day, .ps-task').forEach(b => b.classList.toggle('active', b.dataset.key === key));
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
  if (hit) { toggleReference({ kind: 'node', id: hit.dataset.id }); return; }
  const region = under.find(el => el.classList?.contains('sheet-region'));
  if (region) showSheet(region.dataset.sheet);
});
// an item's blanks (a gap's "?" and its missing fields) show while it is pointed at or selected
let hoveredItem = null;
function showGapMarks() {
  const on = new Set([...document.querySelectorAll('#node-hits .node-hit.selected')].map(b => b.dataset.id));
  if (hoveredItem) on.add(hoveredItem);
  document.querySelectorAll('#gap-marks .gap-mark').forEach(g => g.classList.toggle('show', on.has(g.dataset.id)));
  // on the app's drawing, what is still to be filled in for those items turns orange (a dashed card, its blanks)
  const hot = new Set();
  sceneLayer.querySelectorAll('[data-un]').forEach(el => { const ids = el.dataset.un.split(' ').filter(id => on.has(id)); el.classList.toggle('hot', ids.length > 0); ids.forEach(id => hot.add(id)); });
  // the delay's stream unfolds from a late card that is picked (clicked), and folds when it is let go
  const bands = [...sceneLayer.querySelectorAll('.sc-delay-band, .sc-delay-tags')];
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
  const design = plan?.version === 4 ? effectiveDesign(plan) : null;
  head.style.fontFamily = design?.fontFamily || ''; head.style.color = design?.foreground || '';
  head.style.background = design?.background || ''; $('#plan-title').style.color = design?.foreground || '';
  $('#plan-subtitle').textContent = plan?.subtitle || ''; $('#plan-subtitle').hidden = !plan?.subtitle;
  const days = scene?.calendarDays || [];
  // detail sheets are the schedule's phases; their cells open the sheet
  if (plan?.version === 5 && plan.sheets?.length) plan = { ...plan, phases: sheetPhases(plan) };
  const todos = plan ? todoOrder(plan, appToday()) : [];
  foot.hidden = !days.length && !todos.length;
  // as many day cells as fit the width (about 120px each); a longer plan is shown by phase. The to-do list
  // takes its own column on the left.
  const listWidth = todos.length ? Math.min(320, Math.max(240, (foot.clientWidth || 1000) * 0.3)) : 0;
  const width = (foot.clientWidth || $('#board').clientWidth || 1000) - listWidth;
  const capacity = Math.max(3, Math.floor((width - 24 + 6) / 126));
  // About 12.5px a character and three lines a cell; whole words wrap, so two and a half lines are counted.
  const cellWidth = (width - 24 + 6) / Math.max(1, Math.min(capacity, days.length)) - 6;
  const cells = scheduleCells(plan || { phases: [] }, days, capacity, Math.max(10, Math.floor((cellWidth - 16) / 12.5 * 2.5)));
  // a long plan without phases: ask once for phases with short summaries; until then the grouped cells say so
  if (plan && cells.some(c => c.kind === 'phase') && !plan.phases?.length) {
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
  const list = !todos.length ? '' : `<div class="ps-todo" style="flex:0 0 ${listWidth - 6}px"><div class="ps-todo-head">할 일 순서${rest > 0 ? ` <span>외 ${rest}개</span>` : ''}</div>${shown.map((t, i) =>
    `<button type="button" class="ps-task${nowIds.has(t.node.id) ? ' first' : ''}${tone(t)}${state.focusDay === `todo:${t.node.id}` ? ' active' : ''}" data-key="todo:${esc(t.node.id)}" title="${esc(t.node.name)}${t.waits ? ` — '${esc(t.waits)}' 다음에` : ''} · 눌러서 그림에서 위치 보기"><i>${i + 1}</i><span class="n">${esc(t.node.scheduleLabel || t.node.name)}</span>${t.label ? `<span class="due">${esc(t.label)}</span>` : ''}</button>`).join('')}</div>`;
  const todoCells = todos.map(t => ({ key: `todo:${t.node.id}`, kind: 'todo', steps: [t.node.id] }));
  state.cells = new Map([...cells, ...todoCells].map(c => [c.key, c]));
  if (state.focusDay && !String(state.focusDay).startsWith('msg:') && !state.cells.has(state.focusDay)) state.focusDay = null;
  $('#ps-days').innerHTML = list + cells.map(c => `<button class="ps-day${c.kind === 'phase' ? ' phase' : ''}${c.kind === 'today' ? ` today${c.urgent ? ' alarm' : ''}` : ''}${c.goal ? ' goal' : ''}${c.done ? ' done' : ''}${state.focusDay === c.key || (c.sheetId && c.sheetId === state.sheet) ? ' active' : ''}" data-key="${esc(c.key)}"${c.sheetId ? ` title="세부 그림 보기"` : c.kind === 'today' ? ` title="마감이 가깝거나 지난 일만 밝게 보기"` : ''}><span class="d">${esc(c.label)}</span><span class="t">${scheduleText(c, esc)}</span></button>`).join('');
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
  const nums = (c.nums || []).map(n => `<i class="num">${n}</i>`).join('');
  return `${c.name ? `<b>${esc(c.name)}</b>` : ''}${c.body ? `<span class="body">${esc(c.body)}</span>` : ''}${nums ? `<span class="nums">${nums}</span>` : ''}`;
}
// The steps a focus key stands for: a schedule cell's, or the items a check-in message is about ("msg:<id>").
function focusSteps(key) {
  if (String(key).startsWith('msg:')) return state.current?.messages?.find(m => `msg:${m.id}` === key)?.checkin?.nodeIds || [];
  return state.cells?.get(key)?.steps || [];
}
// Clicking a schedule cell (a day or a phase) highlights its steps (and what they connect to) and moves the view there.
function applyFocus(key, move = true) {
  if (!state.scene) return;
  if (state.scene.format === 'raster') return applyRasterFocus(key, move);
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
  document.querySelectorAll('.ps-day').forEach(b => b.classList.toggle('active', b.dataset.key === key));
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
  renderRasterFocus(null, []);
  world.querySelectorAll('.hl, .dim').forEach(g => g.classList.remove('hl', 'dim'));
  document.querySelectorAll('.ps-day.active, .ps-task.active, .msg.checkin.active').forEach(b => b.classList.remove('active'));
}
$('#ps-days').addEventListener('click', e => {
  const b = e.target.closest('.ps-day, .ps-task');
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
  renderReferences();
  if (focusInput) $('#input').focus({ preventScroll: true });
}
function clearReferences() { state.references = []; renderReferences(); }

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
  // only the current view's moved nodes go back
  state.positions = Object.fromEntries(Object.entries(state.positions).filter(([k]) => k.startsWith(WRAP_KEY) !== state.wrap));
  await savePositions(); drawPlan();
};

// ---------- chat ----------
// thoughts opened stay open while the chat is drawn again
const openThoughts = new Set();
function renderMessages() {
  renderDemoHint();
  const box = $('#messages'), keep = box.scrollTop;
  let msgs = (state.current?.messages || []).filter(message => !message.confirmAsk);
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
      return `<div class="msg user">${m.references?.length ? `<div class="message-references">${m.references.map(ref => `<span class="reference-chip"><span class="reference-kind">${ref.kind === 'link' ? '링크' : '노드'}</span>${esc(referenceLabel(ref))}</span>`).join('')}</div>` : ''}${esc(m.text)}${delivery ? `<span class="delivery-status">${delivery}</span>` : ''}</div>`;
    }
    // a drawing's record stays in the chat while it runs: each step is added as it starts, with its own time
    if (m.progress) return progressHtml(m.progress.steps, esc);
    if (m.role === 'error') return `<div class="msg error">${m.text.replace(/</g, '&lt;')}</div>`;
    // what the AI thought on the way, faint and folded to a few lines (a click opens it)
    if (m.role === 'thought') return `<div class="msg thought${openThoughts.has(m.id) ? ' open' : ''}" data-thought="${esc(m.id || '')}" role="button" tabindex="0" title="눌러서 펼치기"><span class="thought-label">생각</span>${esc(m.text)}</div>`;
    // the user ticked an item done on the diagram: one quiet line, the AI does not answer it
    if (m.doneMark) return `<div class="msg done-note${m.doneMark.done ? '' : ' undone'}" data-done="${esc(m.id || i)}" data-mark="${esc(`${m.doneMark.done ? '✓ 완료 체크' : '완료 취소'}${chatDay ? ` · ${dayLabel(chatDay)}` : ''} · ${String(m.text).replace(/^[✓↺]\s*/, '').replace(/\*\*/g, '').replace(/\s*(완료로 표시했습니다|완료 표시를 취소했습니다)\.?$/, '')}`)}">${renderMarkdown(m.text)}</div>`;
    if (m.role === 'divider') return `<div class="day-divider"><span>${esc(dayLabel(m.date))}</span></div>`;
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
  state.plans = s.plans; state.settings = s.settings; state.mock = s.mock; state.demoReplay = s.demoReplay;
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
  const queued = { role: 'user', planId: state.current.id, clientMessageId, text, references, delivery: 'pending' };
  state.outbox.set(clientMessageId, queued);
  followChat();
  clearReferences();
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
  import('./experiment/client.js').then(mod => mod.start?.({
    state, openPlan, drawPlan, renderMessages, showVersion, clockMoved, renderClockBadge, renderReferences, insets,
    get canvas() { return canvas; }, get viewport() { return canvas === rasterCanvas ? rasterViewport : svg; },
  })).catch(() => {});
})();
