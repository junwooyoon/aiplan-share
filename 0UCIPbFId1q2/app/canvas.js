// Infinite canvas: pan by dragging, zoom with pinch / ctrl+wheel / mouse wheel / buttons.
export function createCanvas(svg, world, { onZoom } = {}) {
  const view = { x: 0, y: 0, k: 1 };
  const apply = () => {
    if (world.namespaceURI === 'http://www.w3.org/2000/svg') world.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`);
    else world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`;
    onZoom?.(view.k);
  };
  const clampK = k => Math.min(4, Math.max(0.08, k));
  const zoomAt = (px, py, factor) => {
    const k = clampK(view.k * factor);
    view.x = px - (px - view.x) * (k / view.k);
    view.y = py - (py - view.y) * (k / view.k);
    view.k = k;
    apply();
  };
  const local = e => { const r = svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  svg.addEventListener('wheel', e => {
    e.preventDefault();
    const [px, py] = local(e);
    const mouseWheel = e.deltaMode === 1 || (Math.abs(e.deltaY) >= 40 && e.deltaX === 0 && Number.isInteger(e.deltaY));
    if (e.ctrlKey || e.metaKey || mouseWheel) zoomAt(px, py, Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0018)));
    else { view.x -= e.deltaX; view.y -= e.deltaY; apply(); }
  }, { passive: false });

  // Safari sends a trackpad pinch as gesture events (scale since the gesture began), not as ctrl + wheel (2026-11-30)
  let pinch = null;
  svg.addEventListener('gesturestart', e => { e.preventDefault(); pinch = view.k; }, { passive: false });
  svg.addEventListener('gesturechange', e => {
    e.preventDefault(); if (pinch == null) return;
    const r = svg.getBoundingClientRect(), px = (e.clientX ?? r.left + r.width / 2) - r.left, py = (e.clientY ?? r.top + r.height / 2) - r.top;
    zoomAt(px, py, clampK(pinch * e.scale) / view.k);
  }, { passive: false });
  svg.addEventListener('gestureend', e => { e.preventDefault(); pinch = null; }, { passive: false });

  let drag = null;
  svg.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
    svg.setPointerCapture(e.pointerId);
    svg.classList.add('panning');
  });
  svg.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    view.x = drag.vx + e.clientX - drag.x;
    view.y = drag.vy + e.clientY - drag.y;
    apply();
  });
  const end = e => { if (drag && drag.id === e.pointerId) { drag = null; svg.classList.remove('panning'); } };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);

  return {
    view,
    zoomBy(f) { const r = svg.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, f); },
    // fit the drawing into the visible area; insets keep it clear of screen overlays (title, schedule)
    fit(w, h, pad = 28, insets = {}) {
      const to = this.fitView(w, h, pad, insets);
      if (to) { Object.assign(view, to); apply(); }
    },
    // the view fit() would set, without moving there
    fitView(w, h, pad = 28, insets = {}) {
      const r = svg.getBoundingClientRect();
      if (!w || !h || !r.width) return null;
      const top = insets.top || 0, bottom = insets.bottom || 0;
      const aw = r.width - pad * 2, ah = r.height - top - bottom - pad * 2;
      const k = clampK(Math.min(aw / w, ah / h));
      return { k, x: (r.width - w * k) / 2, y: top + pad + Math.max(0, (ah - h * k) / 2) };
    },
    // move the view so the box (world coordinates) is centred in the visible area, animating briefly
    focus(bx, insets = {}, maxK = 1.1, done) {
      this.animateTo(this.focusView(bx, insets, maxK), done);
    },
    // move the view so the box is centred, keeping the zoom as it is (the key schedule: pan, never zoom)
    panTo(bx, insets = {}, done) {
      const r = svg.getBoundingClientRect(), top = insets.top || 0, bottom = insets.bottom || 0, k = view.k;
      this.animateTo({ k, x: r.width / 2 - (bx.x + bx.w / 2) * k, y: top + (r.height - top - bottom) / 2 - (bx.y + bx.h / 2) * k }, done);
    },
    focusView(bx, insets = {}, maxK = 1.1) {
      const r = svg.getBoundingClientRect();
      const top = insets.top || 0, bottom = insets.bottom || 0, pad = 60;
      const aw = r.width - pad * 2, ah = r.height - top - bottom - pad * 2;
      const k = clampK(Math.min(maxK, aw / Math.max(bx.w, 1), ah / Math.max(bx.h, 1)));
      return { k, x: r.width / 2 - (bx.x + bx.w / 2) * k, y: top + pad + ah / 2 - (bx.y + bx.h / 2) * k };
    },
    set(to) { Object.assign(view, to); apply(); },
    // glide to a saved view
    animateTo(to, done) {
      const from = { ...view }, t0 = performance.now(), dur = 350;
      const step = now => {
        const t = Math.min(1, (now - t0) / dur), e = 1 - (1 - t) ** 3;
        view.k = from.k + (to.k - from.k) * e; view.x = from.x + (to.x - from.x) * e; view.y = from.y + (to.y - from.y) * e;
        apply();
        if (t < 1) requestAnimationFrame(step); else done?.();
      };
      requestAnimationFrame(step);
    },
    reset() { view.x = 0; view.y = 0; view.k = 1; apply(); },
  };
}
