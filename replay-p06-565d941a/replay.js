// A shared replay (experiment/share-replay.mjs): the dashboard's replay page with the session saved next to it.
// → shows the next thing that happened (a message, a drawing, a tick, a date move with its card), ← goes back.
// The left side is the app itself showing that moment (app/, drawn by app/experiment/client.js); the right side says
// what the step is, shows the event cards sent by then and lists every step.
import { esc, shortDay, periodText } from './common.js';

const $ = s => document.querySelector(s);
const KIND = { green: '✓', orange: '⚡', blue: '★' };
const frame = $('#rp-frame'), list = $('#rp-steps'), bar = $('#rp-bar');
let data = null, n = 0, ready = false;
const time = at => (at ? new Date(at).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) : '');

// the app in the frame draws this step
const post = () => {
  if (!ready || !data) return;
  const s = data.steps[n];
  frame.contentWindow.postMessage({ type: 'exp-replay-step', boardId: data.board.id, messages: data.messages.slice(0, s.messages), plan: s.plan === null ? null : data.plans[s.plan], day: s.day }, '*');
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
  cards.innerHTML = data.cards.slice(0, s.cards).map(c => `<article class="ev ${esc(c.kind)}${c.id === s.card ? ' new' : ''}"><div class="ev-when">${KIND[c.kind] || ''} ${esc(c.day ? shortDay(c.day) : periodText(c.period))}</div>${c.items.map(i => `<p class="ev-text">${esc(i.text)}</p>`).join('')}</article>`).join('');
  cards.scrollTop = cards.scrollHeight;
  [...list.children].forEach((li, i) => { li.classList.toggle('on', i === n); li.classList.toggle('ahead', i > n); });
  list.children[n]?.scrollIntoView({ block: 'nearest' });
  try { history.replaceState(null, '', `#${n}`); } catch { /* a frame that keeps its address */ }
  post();
};
const go = to => { if (!data) return; const k = Math.min(data.steps.length - 1, Math.max(0, to)); if (k !== n) { n = k; draw(); } };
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

try {
  data = await (await fetch('app/data/replay.json')).json();
  list.innerHTML = data.steps.map((s, i) => `<li class="${esc(s.kind)}" data-n="${i}"><span class="n">${i}</span><span class="t">${esc(time(s.at))}</span><span class="what"><b>${esc(s.label)}</b>${esc(s.text)}</span></li>`).join('');
  n = Math.min(data.steps.length - 1, Math.max(0, Number(location.hash.slice(1)) || 0));
  frame.src = `app/index.html?replay=${encodeURIComponent(data.code)}&board=${encodeURIComponent(data.board.id)}`;
  draw();
} catch (err) { $('#rp-kind').textContent = `재연 기록을 읽지 못했습니다: ${err.message}`; }
