// Lens display variant "pair" (채팅과 짝; night of 2026-11-27, STRATEGY.md section 3): the board and the chat's answer show
// the same numbers. Chosen by ?lens-look=pair or localStorage aiplan.lensLook (app.js, dev/cards.html); styles in
// public/lens/pair.css. It keeps board-lens.js's contract: paintLens(stage, viewport, plan, lens, opts) with
// lens = { intent: 'now' | 'watch' | 'flow', items: [{ id, why, step, between, anchor }], fromAnswer }, lit cards .lens-on.
//
// One visual grammar for the three questions (the user: "내가 현재 해야하는 일이 뭐야?", "내가 가장 주의해야 하는 사항이
// 뭐야?", "어떤 순서로 일해야해?"): a lit card gets the lens blue ring (neither the goal's orange nor red); now and watch
// light three at most and number nothing; the order puts the lens's one sequence on the steps as badges on their corner,
// rings its 일정 as dates without a number and outlines the work in between thinly. The words stay in the chat (the board stays clean: no reason notes on the board, the
// professor and 준협 dislike clutter): for the order the same badges are set before the phrases of the chat's answer that
// name those cards (decorateChat, a DOM decoration of the rendered messages, never the conversation prompt), and what the
// answer does not name is listed under it (now/watch: every lit card with a plain dot and its reason), so the chat says
// in words what the board shows in place.
// Hovering a badge on either side pulses its twin.
// The rest of the board steps back without turning into ghosts or greys (2026-11-27 night: the default painter's .42
// opacity read as empty boxes; round 1: greyed ink read as done): every card stays as it is; only the lines and the notes
// not on a lit card go light.
// Motion, each part saying something: the rings close and the badges pop in the order of the path, a short stagger, all
// lit within about 400ms (2026-11-27 round 1: the order's sweep line ran into empty canvas and read as a glitch, so it is
// gone); the camera glide to the lit cards and back is app.js's (frameLens, clearLens).
import { namedIn } from '../plan-lens.js?v=mx2itrg8';
import { placeBar } from '../board-lens.js?v=mx2itrg8';

const POP_MS = 90, SPAN_MS = 240;
// the stagger: the next one POP_MS later, the whole set within SPAN_MS however many there are
const gapOf = n => (n > 1 ? Math.min(POP_MS, SPAN_MS / (n - 1)) : 0);
const NOTE_KINDS = ['note', 'question', 'constraint', 'idea', 'hypothesis'];

// The lit items as shown, with their labels (2026-11-27 round 1: a number read as a rank in the answers that are not
// an order, and the order had two 1s): now/watch at most three, ringed, no number; the order reads the one sequence the
// lens gives (step 1 … n across the whole board, plan-lens.js; the variant never numbers): a step is ringed with its
// number, a 일정 (anchor) is ringed as a date on the way without a number, the work done in between (between, or any
// other unnumbered item) gets a thin outline. Shared by the board and the chat, so their numbers cannot differ.
export function shownItems(lens) {
  if (!lens?.items?.length) return [];
  if (lens.intent === 'flow') return lens.items.map(x => {
    const step = Number(x.step) > 0 ? Number(x.step) : null, anchor = !step && !!x.anchor;
    return { ...x, label: step ? String(step) : '', anchor, between: !step && !anchor };
  });
  return lens.items.slice(0, 3).map(x => ({ ...x, label: '', anchor: false, between: false }));
}
// the order the rings and badges come in: the path by its numbers, then the dates and the work in between
const motionOrder = items => [...items.filter(x => x.label).sort((a, b) => a.label - b.label), ...items.filter(x => !x.label)];
const lensKey = (lens, items) => `${lens?.intent}|${lens?.fromAnswer ? 'a' : 'c'}|${items.map(x => `${x.id}:${x.label}`).join(',')}`;

export function paintLens(stage, viewport, plan, lens, { onClose, top = null, board = null } = {}) {
  const items = shownItems(lens), on = items.length > 0, flow = on && lens.intent === 'flow';
  // (the default painter may have drawn a lit 일정's inputs from other 일정; this one adds no line to the board)
  board?.lensLines?.([]);
  stage.classList.toggle('lp-lensing', on);
  stage.classList.toggle('lp-flow', flow);
  // a new answer comes in with its motion; the same answer painted again after a render of the board keeps its timing
  const key = on ? lensKey(lens, items) : '', fresh = on && stage._lp?.key !== key, now = performance.now();
  if (!on) stage._lp = null; else if (fresh) stage._lp = { key, t0: now, at: new Map() };
  const lit = new Map(items.map(x => [x.id, x]));
  // a lit card's people and notes stay as they are (who does it, what is said of it)
  const keep = new Set(lit.keys());
  const nodes = new Map((plan?.nodes || []).map(n => [n.id, n])), kindOf = id => nodes.get(id)?.kind || nodes.get(id)?.type;
  for (const l of plan?.links || []) {
    if (lit.has(l.to) && (kindOf(l.from) === 'person' || NOTE_KINDS.includes(kindOf(l.from)))) keep.add(l.from);
    if (lit.has(l.from) && NOTE_KINDS.includes(kindOf(l.to))) keep.add(l.to);
  }
  const lines = (plan?.links || []).filter(l => keep.has(l.from) && keep.has(l.to)).map(l => l.id);
  // The look is a style sheet keyed by the cards' and lines' ids, not classes on them: a render of the board resets every
  // card's classes and rebuilds its insides, and a zoom redraws the lines (card-board.js draw, drawLinks), which left the
  // order's path faded once the camera had zoomed out to show it and made the greyed cards flicker on each render
  lensStyle(on, { lit: [...lit.keys()], ringed: items.filter(x => !x.between).map(x => x.id), thin: items.filter(x => x.between).map(x => x.id), keep: [...keep], lines, intent: lens?.intent });
  // (many badges, or a board shown small, take the small badge: pair.css)
  stage.classList.toggle('lp-many', items.filter(x => x.label).length > 8);
  const seq = motionOrder(items), gap = gapOf(seq.length);
  const els = [...stage.querySelectorAll('.cb-card[data-id]')];
  const still = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const s = Math.min(2.5, Math.max(1, parseFloat(getComputedStyle(stage).getPropertyValue('--inv')) || 1));
  const playing = (el, id) => el.getAnimations?.().some(a => a.id === id && a.playState !== 'finished');
  for (const el of els) {
    const id = el.dataset.id, item = lit.get(id);
    el.classList.toggle('lens-on', !!item);
    el.classList.remove('lens-dim');
    let no = el.querySelector('.cb-lens-no');
    // the ring is on the card's box, or on a face's disc (the box round a face and its name has none)
    const ringEl = el.classList.contains('cb-cell') ? el : (el.querySelector(':scope > .cb-shape') || el);
    if (fresh) for (const r of new Set([el, ringEl])) r.getAnimations?.().filter(a => a.id === 'lp-ring').forEach(a => a.cancel());
    if (!item) { no?.remove(); el.classList.remove('lp-hot'); continue; }
    // when it comes in (ms after the lens came): in the order of the path, a short stagger, all within SPAN_MS
    if (fresh) stage._lp.at.set(id, Math.round(Math.max(0, seq.indexOf(item)) * gap));
    const at = stage._lp.at.get(id) ?? 0, t = now - stage._lp.t0;
    // the ring closes on the card, to the colour and offset the style sheet gives it (the full ring or the thin outline);
    // a render that rebuilds a face's disc starts its ring again where it was
    if (!still && t < at + 300 && !playing(ringEl, 'lp-ring')) {
      const cs = getComputedStyle(ringEl);
      ringEl.animate([{ outlineColor: 'transparent', outlineOffset: `${9 * s}px` }, { outlineColor: cs.outlineColor, outlineOffset: cs.outlineOffset }], { id: 'lp-ring', duration: 300, delay: at - t, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'backwards' });
    }
    if (!item.label) { no?.remove(); continue; }
    // the badge on the visible shape's corner (a face's disc, not the box round the face and its name); a render rebuilds
    // the card's insides, so a badge made anew in the middle of its pop takes the pop up where it was
    const host = el.querySelector(':scope > .cb-shape') || el;
    if (!no) { no = document.createElement('span'); no.className = 'cb-lens-no lp-no'; no.setAttribute('aria-hidden', 'true'); host.append(no); }
    if (no.textContent !== item.label) no.textContent = item.label;
    if (fresh) no.getAnimations?.().forEach(a => a.cancel());
    if (!still && t < at + 40 + 220 && !playing(no, 'lp-pop')) {
      no.animate([{ transform: 'scale(.3)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { id: 'lp-pop', duration: 220, delay: at + 40 - t, easing: 'cubic-bezier(.2, .8, .3, 1.25)', fill: 'backwards' });
    }
  }
  wireBoard(stage);
  // the bar: what is shown, in plain words, and how to let it go (as the default painter's, so the app keeps it clear)
  let bar = viewport.querySelector('.cb-lens-bar');
  if (!on) { bar?.remove(); syncHot(); return; }
  if (!bar) {
    bar = document.createElement('div'); bar.className = 'cb-lens-bar'; bar.setAttribute('role', 'status');
    bar.addEventListener('pointerdown', e => e.stopPropagation());
    viewport.append(bar);
  }
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  bar.classList.toggle('watch', lens.intent === 'watch'); bar.classList.toggle('flow', flow); bar.classList.add('lp-bar');
  const title = flow ? '일의 순서' : lens.intent === 'watch' ? `챙겨 볼 곳 ${items.length}군데` : `지금 할 일 ${items.length}개`;
  // (the sentence about the work in between only when there is some; a fixed date is not "late", so watch says why to
  // look ahead, 2026-11-27 round 1)
  const side = flow && items.some(x => x.between);
  const why = flow ? (lens.fromAnswer ? '채팅 답과 같은 번호예요' : side ? '번호 순서대로, 가는 테두리 일은 그사이에 함께 해요' : '번호 순서대로 하면 돼요') : lens.fromAnswer ? '채팅 답에서 말한 곳이에요' : lens.intent === 'watch' ? '미리 챙겨 두면 좋은 곳이에요' : '지금 시작할 수 있는 일이에요';
  // (no square before the title: judges asked whether it was a checkbox or a key; 앞일이 끝나서 was wrong for a first task;
  // round 2)
  bar.innerHTML = `<div class="cb-lens-head"><b>${esc(title)}</b><span>${esc(why)}</span><button type="button">닫기</button></div>`;
  placeBar(bar, stage, viewport, top);
  bar.querySelector('button').onclick = e => { e.stopPropagation(); onClose?.(); };
  syncHot();
}

// The lens's look on the board as one style sheet (lp-lens-style): the lit cards ringed and lifted over the rest, the
// work in between in a thin outline; what steps back is only the lines but the answer's and the notes not on a lit
// card, by opacity (2026-11-27 round 1: greyed cards read as done, and the faces, the goal's flag and the kinds' colours
// keep their meaning, so no card is greyed). ids: lit (all lit cards), ringed (the ring), thin (the thin outline),
// keep (lit, their people and notes), lines (links between kept items)
const STYLE_ID = 'lp-lens-style';
const anyOf = (attr, ids) => (ids.length ? ids : ['\u0001']).map(id => `[${attr}="${String(id).replace(/["\\]/g, '\\$&').replace(/\n/g, ' ')}"]`).join(', ');
function lensStyle(on, { lit = [], ringed = [], thin = [], keep = [], lines = [], intent = null } = {}) {
  let sheet = document.getElementById(STYLE_ID);
  if (!on) { sheet?.remove(); return; }
  if (!sheet) { sheet = document.createElement('style'); sheet.id = STYLE_ID; document.head.append(sheet); }
  const S = '.cb-stage.lp-lensing';
  const css = [
    // (not under a watch answer: the board's own '?' notes are what to watch, and faded they read as dismissed; round 2)
    ...(intent === 'watch' ? [] : [`${S} .cb-card.cb-note[data-id]:not(${anyOf('data-id', keep)}) { opacity: .38; }`]),
    `${S} .cb-card:is(${anyOf('data-id', lit)}) { z-index: 4; }`,
    `${S} .cb-card.cb-cell:is(${anyOf('data-id', ringed)}), ${S} .cb-card:is(${anyOf('data-id', ringed)}) > .cb-shape { outline: calc(3px * var(--lp-s, 1)) solid var(--lp-blue, #0088FF); outline-offset: calc(3px * var(--lp-s, 1)); }`,
    `${S} .cb-card.cb-cell:is(${anyOf('data-id', ringed)}) { box-shadow: var(--cb-e2), 0 0 calc(16px * var(--lp-s, 1)) calc(5px * var(--lp-s, 1)) var(--lp-halo); }`,
    `${S} .cb-card.cb-cell:is(${anyOf('data-id', thin)}), ${S} .cb-card:is(${anyOf('data-id', thin)}) > .cb-shape { outline: calc(1.5px * var(--lp-s, 1)) solid var(--lp-thin); outline-offset: calc(3px * var(--lp-s, 1)); }`,
    `${S} .cb-links :is(path, circle):not(${anyOf('data-link', lines)}), ${S} .cb-links .cb-stub text { opacity: .32; }`,
  ].join('\n');
  if (sheet.textContent !== css) sheet.textContent = css;
}

// ---- the chat's half -------------------------------------------------------------------------------------------------
// decorateChat(box, lens, { plan, today }): called by app.js after the chat is drawn and after the lens is painted (the
// chat is drawn anew on each message, so the badges are set again each time); lens null takes them away. The answer is
// the assistant messages after the user's question (the last one carrying the lens's words).
export function decorateChat(box, lens, { plan = null, today = null } = {}) {
  if (!box) return;
  for (const el of box.querySelectorAll('.lp-badge, .lp-key')) el.remove();
  for (const el of box.querySelectorAll('.lp-ol')) el.classList.remove('lp-ol');
  wireChat(box);
  const items = shownItems(lens);
  if (!items.length || !plan) { delete box.dataset.lpSig; return; }
  const answer = answerOf(box, lens.question);
  if (!answer.length) return;
  // (badges seen for the first time pop in, in the order of their numbers; the chat drawn again keeps them still)
  const made = [], mk = item => { const b = item.label ? badgeEl(item) : dotEl(item); made.push(b); return b; };
  const done = () => {
    const sig = `${lensKey(lens, items)}|${made.length}|${answer.length}`;
    const gap = gapOf(made.length);
    if (box.dataset.lpSig !== sig) made.forEach((b, i) => { b.classList.add('lp-new'); b.style.animationDelay = `${Math.round((Number(b.textContent) ? Number(b.textContent) - 1 : i) * gap)}ms`; });
    box.dataset.lpSig = sig;
    syncHot();
  };
  const placed = new Set(), byId = new Map(items.map(x => [x.id, x]));
  // a badge before the phrase that names its card: the leaf blocks of the answer, a bold part first, then the words
  const intent = lens.intent === 'flow' ? null : lens.intent;
  for (const block of answer.flatMap(m => [...m.querySelectorAll('li, p, h1, h2, h3, h4, blockquote, td')].filter(b => !b.querySelector('li, p')))) {
    const ids = namedIn(plan, mdText(block), { intent, today, max: 6 }).filter(id => byId.get(id)?.label && !placed.has(id));
    for (const id of ids) {
      const item = byId.get(id), node = plan.nodes.find(n => n.id === id);
      const strong = [...block.querySelectorAll('strong')].find(s => namedIn(plan, `**${s.textContent}**`, { intent, today, max: 6 }).includes(id));
      const badge = mk(item);
      if (strong) strong.before(badge); else insertBeforeWords(block, node?.name || '', badge);
      placed.add(id);
      // (a numbered list whose items carry the board's numbers drops its own, so two numbers never stand side by side)
      const ol = block.closest('ol'); if (ol) ol.classList.add('lp-ol');
    }
  }
  // under the answer: for now/watch every lit card with a plain dot and its reason (no number: they are not a rank); for
  // the order the steps the answer does not name, then the fixed dates, then the work in between (when there is some)
  const rest = items.filter(x => !placed.has(x.id));
  if (!rest.length) return done();
  const name = id => plan.nodes.find(n => n.id === id)?.name || id;
  const key = document.createElement('div'); key.className = 'lp-key'; key.dataset.intent = lens.intent; key.setAttribute('role', 'note');
  const head = document.createElement('div'); head.className = 'lp-key-h';
  head.textContent = `보드에 표시한 ${lens.intent === 'flow' ? '일의 순서' : lens.intent === 'watch' ? '챙겨 볼 곳' : '지금 할 일'}`;
  key.append(head);
  if (lens.intent === 'flow') {
    // (one line per step in the one sequence, as the order is read)
    const line = (id, mark) => { const row = document.createElement('div'); row.className = 'lp-key-row step'; row.dataset.lensRef = id; const t = document.createElement('span'); t.className = 'lp-key-text'; t.textContent = name(id); row.append(mark, t); return row; };
    for (const x of rest.filter(x => x.label).sort((a, b) => a.label - b.label)) key.append(line(x.id, mk(x)));
    // (the dates and the work in between, each in one line under its own heading: a 일정 is a fixed day, not work)
    const group = (head, xs, cls) => {
      if (!xs.length) return;
      const h = document.createElement('div'); h.className = 'lp-key-band'; h.textContent = head; key.append(h);
      const row = document.createElement('div'); row.className = `lp-key-side ${cls}`;
      const t = document.createElement('span'); t.className = 'lp-key-text';
      xs.forEach((x, i) => { if (i) t.append(', '); const n = document.createElement('span'); n.className = 'lp-side'; n.dataset.lensRef = x.id; n.textContent = name(x.id); t.append(n); });
      row.append(t); key.append(row);
    };
    // (only days that have a date are '정해진 날'; a '?' day goes under its own heading: round 2, the LoP order called
    // four '날짜 ?' deadlines fixed days)
    const dated = x => !!plan.nodes.find(n => n.id === x.id)?.date?.start;
    group('정해진 날', rest.filter(x => x.anchor && dated(x)), 'date');
    group('날짜 미정', rest.filter(x => x.anchor && !dated(x)), 'date');
    group('번호 없는 일 · 그사이에 함께', rest.filter(x => x.between), 'between');
  } else {
    for (const x of rest) {
      const row = document.createElement('div'); row.className = 'lp-key-row'; row.dataset.lensRef = x.id;
      const t = document.createElement('span'); t.className = 'lp-key-text';
      const nm = document.createElement('b'); nm.textContent = name(x.id); t.append(nm);
      const why = namePrior(plan, x.id, (Array.isArray(x.why) ? x.why.join(' · ') : String(x.why || '')).trim());
      if (why) { const w = document.createElement('span'); w.className = 'lp-key-why'; w.textContent = why; t.append(w); }
      row.append(mk(x), t);
      key.append(row);
    }
  }
  const last = answer.at(-1), tail = last.querySelector(':scope > .fix, :scope > .badge');
  if (tail) last.insertBefore(key, tail); else last.append(key);
  done();
}

const badgeEl = item => { const b = document.createElement('b'); b.className = 'lp-badge'; b.dataset.lensRef = item.id; b.textContent = item.label; b.setAttribute('aria-label', `보드의 ${item.label}번`); return b; };
// the plain mark of a lit card in now/watch: the board's ring, small, with no number
const dotEl = item => { const b = document.createElement('i'); b.className = 'lp-dot'; b.dataset.lensRef = item.id; b.setAttribute('aria-hidden', 'true'); return b; };
// a reason that counts the work before a card ("앞의 두 가지가 끝나야 …") names it, when two or three items lead in
// (2026-11-27 round 1, the lab: which two?); people and notes are not work before it
export function namePrior(plan, id, why) {
  return why.replace(/앞의 \S+ 가지(가|를|는|도)?/, (m, josa) => {
    const nodes = new Map((plan?.nodes || []).map(n => [n.id, n]));
    const ins = (plan?.links || []).filter(l => l.to === id).map(l => nodes.get(l.from)).filter(n => n && n.name && !['person', ...NOTE_KINDS].includes(n.kind || n.type));
    if (ins.length < 2 || ins.length > 3) return m;
    const last = ins.at(-1).name, c = last.charCodeAt(last.length - 1), batchim = c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 > 0;
    const j = { 가: batchim ? '이' : '가', 를: batchim ? '을' : '를', 는: batchim ? '은' : '는', 도: '도' }[josa] ?? '';
    return `${ins.map(n => `'${n.name}'`).join(', ')}${j}`;
  });
}
// a block's words with its bold parts marked as the chat wrote them (namedIn weighs a bold part first)
function mdText(block) {
  let s = '';
  const walk = n => { for (const c of n.childNodes) { if (c.nodeType === 3) s += c.textContent; else if (c.nodeType === 1 && !c.classList.contains('lp-badge')) { if (c.tagName === 'STRONG') s += `**${c.textContent}**`; else walk(c); } } };
  walk(block);
  return s;
}
// the badge before the first word of the card's name found in the block (the whole name first), else at its start
function insertBeforeWords(block, name, badge) {
  const words = [String(name).trim(), ...String(name).split(/[\s·,()/]+/).map(w => w.replace(/(에서|에게|으로|까지|부터|하기|은|는|이|가|을|를|의|에|로|와|과|도)$/, '')).filter(w => [...w].length >= 2)];
  const texts = [], walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) if (!t.parentElement?.closest('.lp-badge')) texts.push(t);
  for (const w of words) for (const t of texts) {
    const i = w ? t.textContent.indexOf(w) : -1;
    if (i < 0) continue;
    const after = t.splitText(i); after.before(badge); return;
  }
  block.prepend(badge);
}
// the assistant messages that answer the question: after the last user message with its words, up to the next one
function answerOf(box, question) {
  const users = [...box.querySelectorAll('.msg.user')];
  const own = el => [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
  const q = String(question || '').trim();
  const asked = (q ? users.filter(el => own(el) === q || own(el).includes(q)) : users).at(-1);
  if (!asked) return [];
  const out = [];
  for (let el = asked.nextElementSibling; el && !el.matches('.msg.user'); el = el.nextElementSibling) {
    if (el.matches('.msg.assistant') && !el.matches('.pending, .thought, .done-note, .thinking-indicator') && el.textContent.trim()) out.push(el);
  }
  return out;
}

// ---- the twins: hovering a badge (or its card) pulses the other side ------------------------------------------------
let hotId = null;
function syncHot() {
  for (const el of document.querySelectorAll('.lp-hot')) if (el.dataset.id !== hotId && el.dataset.lensRef !== hotId) el.classList.remove('lp-hot');
  if (!hotId) return;
  const sel = CSS.escape(hotId);
  for (const el of document.querySelectorAll(`.cb-card.lens-on[data-id="${sel}"], #messages [data-lens-ref="${sel}"]`)) el.classList.add('lp-hot');
}
const setHot = id => { if (hotId === id) return; hotId = id; syncHot(); };
function wireBoard(stage) {
  if (stage.dataset.lpWired) return; stage.dataset.lpWired = '1';
  stage.addEventListener('pointerover', e => { const c = e.target.closest?.('.cb-card.lens-on'); setHot(c ? c.dataset.id : null); });
  stage.addEventListener('pointerleave', () => setHot(null));
}
function wireChat(box) {
  if (box.dataset.lpWired) return; box.dataset.lpWired = '1';
  box.addEventListener('pointerover', e => { const r = e.target.closest?.('[data-lens-ref]'); setHot(r ? r.dataset.lensRef : null); });
  box.addEventListener('pointerleave', () => setHot(null));
}
