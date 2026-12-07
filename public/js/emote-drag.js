/* ============================================
   Emote fan picker (pamaypay style)
   - Press & hold the 😀 button  -> emojis fan out
   - Slide finger onto an emoji  -> it highlights/enlarges
   - Release                     -> that emoji is sent
   - Quick tap                   -> fan stays open, tap an emoji to send
   ============================================ */
(function () {
  const HOLD_MS = 180;       // hold time before the fan opens
  const MOVE_OPEN_PX = 8;    // or open as soon as the finger moves this far
  const HIT_RADIUS = 38;     // px from emoji center that counts as "on it"
  const FAN_RADIUS = 120;    // distance of emojis from the button center
  const FAN_START = 8;       // degrees (0 = right, 90 = straight up)
  const FAN_END = 82;

  window.initEmoteDrag = function (onSelect) {
    const btn = document.getElementById('emoteBtn');
    const menu = document.getElementById('emoteMenu');
    if (!btn || !menu) return;
    const items = Array.from(menu.querySelectorAll('.emote-item'));

    // ---- lay the emojis out along a fan arc ----
    items.forEach((el, i) => {
      const n = items.length;
      const t = n === 1 ? 0.5 : i / (n - 1);
      const deg = FAN_START + (FAN_END - FAN_START) * t;
      const rad = (deg * Math.PI) / 180;
      el.style.setProperty('--tx', (Math.cos(rad) * FAN_RADIUS).toFixed(1) + 'px');
      el.style.setProperty('--ty', (-Math.sin(rad) * FAN_RADIUS).toFixed(1) + 'px');
      el.style.setProperty('--rot', (90 - deg).toFixed(1) + 'deg');
      el.style.setProperty('--d', (i * 40) + 'ms');
    });

    let pressed = false;     // finger/mouse currently down on the button
    let holdTimer = null;
    let startX = 0, startY = 0;
    let fanOpenedByGesture = false;
    let sticky = false;      // opened by a quick tap
    let hovered = null;
    let pointerId = null;

    function openFan() { menu.classList.add('open'); }
    function closeFan() {
      menu.classList.remove('open');
      setHover(null);
      sticky = false;
      fanOpenedByGesture = false;
    }

    function setHover(el) {
      if (hovered === el) return;
      if (hovered) hovered.classList.remove('hover');
      hovered = el;
      if (el) {
        el.classList.add('hover');
        try { navigator.vibrate && navigator.vibrate(8); } catch (_) {}
      }
    }

    function hitTest(x, y) {
      let best = null, bestD = HIT_RADIUS;
      for (const el of items) {
        const r = el.getBoundingClientRect();
        const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
        if (d < bestD) { bestD = d; best = el; }
      }
      return best;
    }

    function pick(el) {
      if (!el) return;
      const id = el.dataset.emote;
      el.classList.add('picked');
      setTimeout(() => el.classList.remove('picked'), 300);
      onSelect(id);
    }

    btn.addEventListener('contextmenu', (e) => e.preventDefault());

    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      // tapping the button while the fan is sticky-open closes it
      if (sticky) { closeFan(); pressed = false; return; }

      pressed = true;
      pointerId = e.pointerId;
      startX = e.clientX; startY = e.clientY;
      fanOpenedByGesture = false;
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      btn.classList.add('pressing');

      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        if (!pressed) return;
        fanOpenedByGesture = true;
        openFan();
      }, HOLD_MS);
    });

    btn.addEventListener('pointermove', (e) => {
      if (!pressed || e.pointerId !== pointerId) return;
      e.preventDefault();
      if (!fanOpenedByGesture &&
          Math.hypot(e.clientX - startX, e.clientY - startY) > MOVE_OPEN_PX) {
        clearTimeout(holdTimer);
        fanOpenedByGesture = true;
        openFan();
      }
      if (fanOpenedByGesture) setHover(hitTest(e.clientX, e.clientY));
    });

    function endPress(e, cancelled) {
      if (!pressed || (e && e.pointerId !== pointerId)) return;
      pressed = false;
      clearTimeout(holdTimer);
      btn.classList.remove('pressing');
      try { btn.releasePointerCapture(pointerId); } catch (_) {}

      if (fanOpenedByGesture) {
        // hold-and-slide: release on an emoji sends it
        const target = cancelled ? null : (e ? hitTest(e.clientX, e.clientY) : hovered);
        if (target) pick(target);
        closeFan();
      } else if (!cancelled) {
        // quick tap: keep the fan open so the user can tap an emoji
        sticky = true;
        openFan();
      }
    }
    btn.addEventListener('pointerup', (e) => endPress(e, false));
    btn.addEventListener('pointercancel', (e) => endPress(e, true));

    // sticky mode: tap an emoji
    items.forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!menu.classList.contains('open')) return;
        pick(el);
        closeFan();
      });
    });

    // tap anywhere else closes a sticky fan
    document.addEventListener('pointerdown', (e) => {
      if (sticky && e.target !== btn && !menu.contains(e.target)) closeFan();
    });
  };
})();
