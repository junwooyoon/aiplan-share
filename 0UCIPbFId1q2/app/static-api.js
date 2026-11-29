// For a replay shared as plain files (experiment/share-replay.mjs): the app's requests to the server are answered
// from the files next to this page, so the app runs with no server. Loaded before app.js.
(() => {
  const real = window.fetch.bind(window);
  const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
  let board = null;
  const theBoard = async () => (board ||= await (await real('data/board.json')).json());
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input?.url || String(input);
    const method = String(init?.method || input?.method || 'GET').toUpperCase();
    const m = /^\/api(\/[^?#]*)/.exec(url);
    if (!m) return real(input, init);
    if (method !== 'GET') return json({ error: '공유된 재연에서는 기록을 바꿀 수 없습니다.' }, 403);
    const path = m[1], b = await theBoard();
    if (path === '/state') return json({ plans: [{ id: b.id, name: b.name, updatedAt: b.updatedAt, empty: false }], settings: { runtime: 'claude', hasKey: false, model: '', reasoningEffort: '', workspace: '' }, mock: false, demoReplay: false, cardBoard: !!b.cardLayout, clock: { offsetMs: 0 } });
    if (path === '/health') return json({ ok: true, fileUpload: false });
    if (path === `/plans/${b.id}`) return json(b);
    return json({ error: '공유된 재연에 없는 기록입니다.' }, 404);
  };
  // no live updates from a server
  window.EventSource = class { constructor() { this.readyState = 2; } addEventListener() {} removeEventListener() {} close() {} };
})();
