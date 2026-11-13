// Shared by the dashboard and the event window.
// the card kinds as the facilitator's pages name them
export const KIND_LABEL = { green: '✓ 초록', orange: '⚡ 주황', blue: '★ 파랑' };
export const kindLabel = kind => KIND_LABEL[kind] || KIND_LABEL.orange;
export const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const W = '일월화수목금토';
// '2027-01-01' -> '27/01/01(금)'
export function shortDay(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '';
  const [y, m, d] = iso.split('-').map(Number), w = W[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${String(y).slice(2)}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}(${w})`;
}
export const periodText = p => (!p ? '' : p.from === p.to ? shortDay(p.to) : `${shortDay(p.from)} ~ ${shortDay(p.to)}`);
export const addDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d) + n * 86400e3).toISOString().slice(0, 10); };
export const daysBetween = (a, b) => { const u = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((u(b) - u(a)) / 86400e3); };
// a Server-Sent Events feed that reconnects by itself; onState(connected)
export function liveFeed(url, onData, onState = () => {}) {
  let es = null, retry = null;
  const open = () => {
    es = new EventSource(url);
    es.onopen = () => onState(true);
    es.onmessage = e => { try { onData(JSON.parse(e.data)); } catch { /* skip */ } };
    es.onerror = () => { onState(false); es.close(); clearTimeout(retry); retry = setTimeout(open, 2000); };
  };
  open();
  return () => { clearTimeout(retry); es?.close(); };
}
