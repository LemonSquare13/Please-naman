/* public/js/drag-panels.js
   - Floating panels (notification panel, profile dropdown) open right next to
     the thing that was pressed, and can be dragged by their header.
   - Admin "Global" chat toggle is shown for admin anywhere (lobby or room). */
(function () {
  const MARGIN = 8;

  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

  function place(el, left, top) {
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    el.style.left = clamp(left, MARGIN, Math.max(MARGIN, window.innerWidth - w - MARGIN)) + 'px';
    el.style.top = clamp(top, MARGIN, Math.max(MARGIN, window.innerHeight - h - MARGIN)) + 'px';
  }

  // put `el` beside/below `anchor`; `preferSide` tries the left side of `sideOf` first
  function anchorTo(el, anchor, opts) {
    opts = opts || {};
    if (!el || !anchor) return;
    el.style.position = 'fixed';
    const a = anchor.getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight;
    let left, top;
    const sideRect = opts.sideOf ? opts.sideOf.getBoundingClientRect() : null;
    if (sideRect && sideRect.left - w - 10 >= MARGIN && window.innerWidth > 700) {
      left = sideRect.left - w - 10;          // beside the chat window
      top = a.top;
    } else {
      left = a.right - w;                      // right edges aligned
      top = a.bottom + 8;                      // just under the pressed button
      if (top + h > window.innerHeight - MARGIN) top = a.top - h - 8; // flip above
    }
    place(el, left, top);
  }

  function makeDraggable(el, handle) {
    if (!el || !handle || el._dragReady) return;
    el._dragReady = true;
    handle.style.cursor = 'grab';
    handle.style.touchAction = 'none';
    handle.style.userSelect = 'none';
    let sx, sy, ox, oy, pid = null;
    handle.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, input, select, a, .toggle-switch')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const r = el.getBoundingClientRect();
      pid = e.pointerId; sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top;
      el.style.transition = 'none';
      handle.style.cursor = 'grabbing';
      try { handle.setPointerCapture(pid); } catch (_) {}
      e.preventDefault();
    });
    handle.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pid) return;
      place(el, ox + e.clientX - sx, oy + e.clientY - sy);
    });
    const end = (e) => {
      if (e.pointerId !== pid) return;
      pid = null;
      el.style.transition = '';
      handle.style.cursor = 'grab';
      try { handle.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  window.LCADrag = { anchorTo, makeDraggable };

  /* ---------- Notification panel: opens next to the bell ---------- */
  const notifPanel = document.getElementById('notifPanel');
  const bell = document.getElementById('chatNotifBtn');
  const drawer = document.getElementById('chatDrawer');
  if (notifPanel) {
    makeDraggable(notifPanel, notifPanel.querySelector('.notif-panel-header'));
    if (bell) bell.addEventListener('click', () => {
      // runs after notify.js toggled it; reposition whenever it is open
      requestAnimationFrame(() => {
        if (notifPanel.classList.contains('open')) anchorTo(notifPanel, bell, { sideOf: drawer });
      });
    });
  }

  /* ---------- Profile dropdown: opens right under the user chip ---------- */
  const chip = document.getElementById('profileChip');
  const dd = document.getElementById('profileDropdown');
  if (dd) {
    makeDraggable(dd, dd.querySelector('.dropdown-header'));
    if (chip) chip.addEventListener('click', () => {
      requestAnimationFrame(() => {
        if (!dd.classList.contains('hidden')) anchorTo(dd, chip);
      });
    });
    window.addEventListener('resize', () => {
      if (!dd.classList.contains('hidden') && chip) anchorTo(dd, chip);
    });
  }

  /* ---------- Admin Global chat toggle: visible everywhere for admin ---------- */
  const gt = document.getElementById('globalChatToggle');
  const gl = document.getElementById('globalChatLabel');
  function syncGlobal() {
    const S = window.LCA && LCA.state;
    const isAdmin = !!(S && LCA.isAdmin());
    if (gl) gl.style.display = isAdmin ? 'inline-flex' : 'none';
    if (gt && !isAdmin) gt.checked = false;
  }
  syncGlobal();
  setInterval(syncGlobal, 1000);
  if (bell) bell.addEventListener('click', syncGlobal);
  const ct = document.getElementById('chatToggleBtn');
  if (ct) ct.addEventListener('click', syncGlobal);
})();
