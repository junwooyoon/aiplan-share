// A shared replay (experiment/share-replay.mjs): the dashboard's replay page with the session saved next to it.
// → shows the next thing that happened (a message, a drawing, a tick, a date move with its card), ← goes back.
// The left side is the app itself showing that moment (app/, drawn by app/experiment/client.js); the right side says
// what the step is, shows the event cards sent by then and lists every step.
import { esc, shortDay, periodText } from './common.js?v=mx2itrg8';
import { stepMessage, drawDoc, resetDocPick } from './replay-extra.js?v=mx2itrg8';

const $ = s => document.querySelector(s);
const KIND = { green: '✓', orange: '⚡', blue: '★', script: '📄' };
// a facilitator's note as a card: its label (before " — ") says what it was (2026-11-30)
const NOTE_KIND = label => (/연구실 논의/.test(label) ? 'lab' : /대본|종이|브리프/.test(label) ? 'paper' : /교수 역할/.test(label) ? 'prof' : /메시지 카드/.test(label) ? 'msg' : /참가자|30초|설명/.test(label) ? 'speech' : 'fac');
const mdLite = text => {
  const lines = String(text || '').split('\n'); let out = '', list = false;
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  for (const raw of lines) {
    const m = /^\s*[-•]\s+(.*)$/.exec(raw);
    if (m) { if (!list) { out += '<ul>'; list = true; } out += `<li>${inline(m[1])}</li>`; continue; }
    if (list) { out += '</ul>'; list = false; }
    if (raw.trim()) out += `<p>${inline(raw.trim())}</p>`;
  }
  return out + (list ? '</ul>' : '');
};
// a scene from the script agent, as a game's dialogue window: the place and time, the narrator, the people speaking, the
// messages that came in; on its own step the beats come in one after another (2026-11-30, the user: "RPG 게임 스크립트처럼")
const boldOnly = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const quote = s => (/^\s*(\[[^\]]*\]\s*)?["“‘'「]/.test(s) ? s : String(s).replace(/^(\s*(\[[^\]]*\]\s*)?)(.*)$/s, '$1“$3”'));
const beat = (it, i, isNew) => {
  const d = isNew ? ` style="animation-delay:${(i * 0.45).toFixed(2)}s"` : '';
  if (it.kind === 'scene') return `<div class="beat scene"${d}>📍 ${esc(it.text)}</div>`;
  if (it.kind === 'line') return `<div class="beat line"${d}><b>${esc(it.who || '')}</b><span>${boldOnly(quote(it.text))}</span></div>`;
  if (it.kind === 'message') return `<div class="beat msg"${d}><b>${esc(it.who || '')}</b><span>${boldOnly(quote(it.text))}</span></div>`;
  return `<div class="beat narr"${d}>${boldOnly(it.text)}</div>`;
};
const noteCard = (s, isNew) => {
  const t = s.text || '', i = t.indexOf(' — ');
  const label = (i > 0 ? t.slice(0, i) : '진행자').replace(/\s*\(참가자에게 건넨 종이\)/, '');
  return `<article class="ev note ${NOTE_KIND(label)}${isNew ? ' new' : ''}"><div class="ev-when">${esc(label)} · ${esc(shortDay(s.day))}</div><div class="ev-text">${mdLite(i > 0 ? t.slice(i + 3) : t)}</div></article>`;
};
// a scene's body in the replay: as in the participant's event window (experiment/public/event.js sceneBody)
const sceneHtml = (items, isNew) => {
  let html = '', k = 0;
  const d = () => (isNew ? ` style="animation-delay:${(k++ * 0.4).toFixed(2)}s"` : '');
  for (let i = 0; i < items.length;) {
    const it = items[i];
    if (it.kind === 'message') {
      const same = x => x?.kind === 'message' && x.who === it.who && (x.channel || '메신저') === (it.channel || '메신저');
      const group = [it]; while (same(items[i + group.length])) group.push(items[i + group.length]);
      html += it.channel === '메일'
        ? group.map(g => `<div class="mail beat"${d()}><div class="mail-head"><span>✉ ${esc(g.who || '')}</span><span>${esc(g.time || '')}</span></div><div class="mail-text">${boldOnly(g.text)}</div></div>`).join('')
        : `<div class="chat beat"${d()}><div class="chat-head"><span class="ava">${esc((it.who || '?').slice(0, 1))}</span><span class="name">${esc(it.who || '')}</span><span class="app">${esc(it.channel || '메신저')}</span></div>${group.map(g => `<div class="row"><span class="bubble">${boldOnly(g.text)}</span><span class="time">${esc(g.time || '')}</span></div>`).join('')}</div>`;
      i += group.length; continue;
    }
    if (it.kind === 'scene') html += `<div class="beat scene"${d()}>📍 ${esc(it.text)}</div>`;
    else if (it.kind === 'line') html += `<div class="beat line"${d()}><b>${esc(it.who || '')}</b><span>${boldOnly(quote(it.text))}</span></div>`;
    else html += `<div class="beat narr"${d()}>${boldOnly(it.text)}</div>`;
    i++;
  }
  return html;
};
const eventCard = (c, isNew) => (c.kind === 'script'
  ? `<article class="ev script${isNew ? ' new' : ''}"><div class="ev-when">🎬 ${c.n ? `장면 ${c.n}` : '장면'} · ${esc(c.day ? shortDay(c.day) : periodText(c.period))}${c.by === 'human' ? ' · <span class="by">연구자가 씀</span>' : c.focus ? ' · <span class="by">AI · 연구실 중점</span>' : ''}</div><div class="beats">${sceneHtml(c.items, isNew)}</div></article>`
  : `<article class="ev ${esc(c.kind)}${isNew ? ' new' : ''}"><div class="ev-when">${KIND[c.kind] || ''} ${esc(c.day ? shortDay(c.day) : periodText(c.period))}</div>${c.items.map(i => `<p class="ev-text">${esc(i.text)}</p>`).join('')}</article>`);
const frame = $('#rp-frame'), list = $('#rp-steps'), bar = $('#rp-bar');
let data = null, n = 0, ready = false;
const time = at => (at ? new Date(at).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) : '');

// the app in the frame draws this step
const post = () => {
  if (!ready || !data) return;
  const s = data.steps[n];
  frame.contentWindow.postMessage(stepMessage(data, s), '*');
};
const draw = () => {
  const s = data.steps[n], total = data.steps.length - 1;
  $('#rp-count').textContent = `${n} / ${total}`;
  bar.max = String(total); bar.value = String(n);
  $('#rp-prev').disabled = n <= 0; $('#rp-next').disabled = n >= total;
  $('#rp-when').textContent = `${time(s.at)} · 가상 날짜 ${shortDay(s.day)}`;
  $('#rp-kind').textContent = s.label;
  $('#rp-text').textContent = (s.focus && s.kind !== 'tick' && data.messages.find(m => m.id === s.focus)?.text) || s.text;
  $('#rp-text').scrollTop = 0;
  const cards = $('#rp-cards');
  // every note and card up to this step, in the order they came; this step's own one rises in last
  const stack = []; let shownCards = 0;
  for (let k = 0; k <= n; k++) {
    const st = data.steps[k];
    while (shownCards < st.cards) { const c = data.cards[shownCards++]; stack.push(eventCard(c, k === n && c.id === st.card)); }
    if (st.kind === 'note') stack.push(noteCard(st, k === n));
  }
  cards.innerHTML = stack.join('');
  cards.scrollTop = cards.scrollHeight;
  drawDoc(data, s);
  [...list.children].forEach((li, i) => { li.classList.toggle('on', i === n); li.classList.toggle('ahead', i > n); });
  list.children[n]?.scrollIntoView({ block: 'nearest' });
  try { history.replaceState(null, '', `#${n}`); } catch { /* a frame that keeps its address */ }
  post();
};
const go = to => { if (!data) return; const k = Math.min(data.steps.length - 1, Math.max(0, to)); if (k !== n) { n = k; resetDocPick(); draw(); } };
const key = k => {
  if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ') go(n + 1);
  else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp') go(n - 1);
  else if (k === 'Home') go(0); else if (k === 'End') go(Infinity);
  else return false;
  return true;
};

window.addEventListener('message', e => {
  if (e.source !== frame.contentWindow) return;
  if (e.data?.type === 'exp-replay-ready') { ready = true; post(); }
  if (e.data?.type === 'exp-replay-key') key(e.data.key);
});
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.target.closest?.('select, input')) return;
  if (key(e.key)) e.preventDefault();
});
$('#rp-prev').addEventListener('click', () => go(n - 1));
$('#rp-next').addEventListener('click', () => go(n + 1));
bar.addEventListener('input', () => go(Number(bar.value)));
list.addEventListener('click', e => { const li = e.target.closest('li[data-n]'); if (li) go(Number(li.dataset.n)); });

// 설정: the prompts and the rule that made the scenes (app/data/settings.json, experiment/share-replay.mjs)
{
  const dlg = document.getElementById('rp-settings'), tabs = document.getElementById('rp-set-tabs'), body = document.getElementById('rp-set-body');
  let settings = null, pick = 'script';
  const TABS = [['script', '장면 대본 프롬프트'], ['impacts', '연쇄 영향 프롬프트'], ['rule', '고비 날짜 규칙'], ['models', '모델']];
  const show = () => {
    tabs.innerHTML = TABS.map(([k, name]) => `<button type="button" data-k="${k}" class="${k === pick ? 'on' : ''}">${name}</button>`).join('');
    const v = settings?.[pick];
    body.innerHTML = !settings ? '<p>설정을 읽지 못했습니다.</p>' : pick === 'rule' ? `<ul>${(v || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : pick === 'models' ? `<ul><li>장면 대본: ${esc(v?.script || '')}</li><li>연쇄 영향: ${esc(v?.impacts || '')}</li></ul>` : `<pre>${esc(v || '')}</pre>`;
  };
  tabs.addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (b) { pick = b.dataset.k; show(); } });
  document.getElementById('rp-settings-open')?.addEventListener('click', async () => { if (!settings) { try { settings = await (await fetch('app/data/settings.json')).json(); } catch { settings = null; } } show(); dlg.showModal(); });
  document.getElementById('rp-settings-close')?.addEventListener('click', () => dlg.close());
}
try {
  data = await (await fetch('app/data/replay.json')).json();
  list.innerHTML = data.steps.map((s, i) => `<li class="${esc(s.kind)}" data-n="${i}"><span class="n">${i}</span><span class="t">${esc(time(s.at))}</span><span class="what"><b>${esc(s.label)}</b>${esc(s.text)}</span></li>`).join('');
  n = Math.min(data.steps.length - 1, Math.max(0, Number(location.hash.slice(1)) || 0));
  frame.src = `app/index.html?v=mx2itrg8&replay=${encodeURIComponent(data.code)}&board=${encodeURIComponent(data.board.id)}`;
  draw();
} catch (err) { $('#rp-kind').textContent = `재연 기록을 읽지 못했습니다: ${err.message}`; }
