// The demo frame (2026-11-27, for the day's demo, to be dropped later; the user: "빔프로젝트로 쏘는 스크린 앞에 물체가
// 하나 있어서 ... 검은 박스가 생기고 UI가 다 위로 올라가는 기능", then: "프로젝터 스크린이 너무 커서 현재 프로그램 아래측 조정할
// 수 있는 것 처럼, 좌, 우, 위도 다 조정할 수 있게"): one switch in the plan menu (⋯) puts black boxes round the screen's
// edges and stands the whole app inside them. Each box's inner edge is dragged to set how much it covers; a button in the
// bottom box turns it off. Kept in this browser (aiplan.demoLift). Self-contained: removing this file, lift.css and their
// two lines in index.html removes it all.
(() => {
  const KEY = 'aiplan.demoLift', root = document.documentElement, SIDES = ['top', 'right', 'bottom', 'left'];
  const st = { on: false, top: 0, right: 0, bottom: 0.24, left: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    // (the first version kept only the bottom, as ratio)
    if (Number.isFinite(saved.ratio) && !Number.isFinite(saved.bottom)) saved.bottom = saved.ratio;
    for (const k of ['on', ...SIDES]) if (k in saved) st[k] = saved[k];
  } catch { /* private window: off */ }
  const covers = SIDES.map(side => {
    const el = document.createElement('div');
    el.className = `demo-lift-cover ${side}`;
    el.innerHTML = `<div class="grip" title="끌어서 가릴 크기 조절"></div>${side === 'bottom' ? '<button type="button" class="off">가림 끄기</button>' : ''}`;
    return [side, el];
  });
  const item = document.createElement('button');
  item.type = 'button';
  let frame = 0;
  // the board measures itself on a window resize (app.js boardResized): tell it the app's size changed
  const resized = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => window.dispatchEvent(new Event('resize'))); };
  const apply = () => {
    root.classList.toggle('demo-lift', st.on);
    for (const side of SIDES) root.style.setProperty(`--demo-${side}`, `${Math.round(st[side] * 1000) / 10}${side === 'top' || side === 'bottom' ? 'vh' : 'vw'}`);
    item.textContent = st.on ? '화면 가장자리 가림 끄기' : '화면 가장자리 가리기 (시연용)';
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* not kept */ }
    resized();
  };
  const toggle = () => { st.on = !st.on; apply(); };
  item.addEventListener('click', toggle);
  for (const [side, el] of covers) {
    el.querySelector('.off')?.addEventListener('click', toggle);
    const grip = el.querySelector('.grip');
    grip.addEventListener('pointerdown', e => {
      e.preventDefault();
      try { grip.setPointerCapture(e.pointerId); } catch { /* a pointer the page does not know: the moves still come to the grip */ }
      const W = () => window.innerWidth, H = () => window.innerHeight;
      const at = ev => ({ top: ev.clientY / H(), bottom: (H() - ev.clientY) / H(), left: ev.clientX / W(), right: (W() - ev.clientX) / W() })[side];
      // (the app keeps at least 40% of the screen each way)
      const room = () => 0.6 - (side === 'top' ? st.bottom : side === 'bottom' ? st.top : side === 'left' ? st.right : st.left);
      const move = ev => { st[side] = Math.min(room(), Math.max(0, at(ev))); apply(); };
      const up = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up); };
      grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
    });
  }
  const mount = () => { for (const [, el] of covers) document.body.appendChild(el); document.getElementById('plan-menu')?.appendChild(item); apply(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true }); else mount();
})();
