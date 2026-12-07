/* ============================================
   LOCAL CHESS ARENA — polish.js
   Pure decoration. Does not touch LCA state, the
   websocket, or any game logic. Safe to delete
   together with css/polish.css.
   ============================================ */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isMobile = window.innerWidth <= 600;

  function rand(min, max) { return min + Math.random() * (max - min); }

  /* ---------- 1. Ambient background: orbs + floating chess pieces ---------- */
  function buildAmbient() {
    if (document.getElementById('ambient')) return;
    var wrap = document.createElement('div');
    wrap.id = 'ambient';
    wrap.setAttribute('aria-hidden', 'true');

    ['o1', 'o2', 'o3'].forEach(function (c) {
      var o = document.createElement('div');
      o.className = 'amb-orb ' + c;
      wrap.appendChild(o);
    });

    if (!reduceMotion) {
      var glyphs = ['♔', '♕', '♖', '♗', '♘', '♙', '♚', '♛', '♜', '♝', '♞', '♟'];
      var count = isMobile ? 9 : 16;
      for (var i = 0; i < count; i++) {
        var p = document.createElement('span');
        p.className = 'amb-piece';
        p.textContent = glyphs[i % glyphs.length];
        p.style.left = rand(2, 96).toFixed(1) + '%';
        p.style.fontSize = rand(28, 78).toFixed(0) + 'px';
        p.style.animationDuration = rand(32, 70).toFixed(1) + 's';
        p.style.animationDelay = (-rand(0, 70)).toFixed(1) + 's';
        p.style.setProperty('--amb-o', rand(0.05, 0.12).toFixed(3));
        p.style.setProperty('--amb-dx', rand(-90, 90).toFixed(0) + 'px');
        p.style.setProperty('--amb-rot', rand(-60, 60).toFixed(0) + 'deg');
        wrap.appendChild(p);
      }
    }
    document.body.insertBefore(wrap, document.body.firstChild);
  }

  /* ---------- 2. Ripple on buttons (event delegation) ---------- */
  var RIPPLE_SEL = '.primary-btn, .secondary-btn, .btn-play, .filter-btn, ' +
    '.modern-icon-btn, .dropdown-item, .victory-btn-play, .notif-actions button';

  function attachRipple() {
    if (reduceMotion) return;
    document.addEventListener('pointerdown', function (e) {
      var btn = e.target.closest && e.target.closest(RIPPLE_SEL);
      if (!btn || btn.disabled) return;
      var r = btn.getBoundingClientRect();
      var size = Math.max(r.width, r.height) * 2;
      var dot = document.createElement('span');
      dot.className = 'ripple';
      dot.style.width = dot.style.height = size + 'px';
      dot.style.left = (e.clientX - r.left - size / 2) + 'px';
      dot.style.top = (e.clientY - r.top - size / 2) + 'px';
      btn.appendChild(dot);
      setTimeout(function () { if (dot.parentNode) dot.parentNode.removeChild(dot); }, 700);
    }, { passive: true });
  }

  /* ---------- 3. Cursor spotlight on cards ---------- */
  function attachSpotlight() {
    if (!window.matchMedia || !window.matchMedia('(hover: hover)').matches) return;
    var raf = 0, lastEvt = null;
    document.addEventListener('pointermove', function (e) {
      lastEvt = e;
      if (raf) return;
      raf = requestAnimationFrame(function () {
        raf = 0;
        var card = lastEvt.target.closest && lastEvt.target.closest('.room-card, .game-card');
        if (!card) return;
        var r = card.getBoundingClientRect();
        card.style.setProperty('--mx', (lastEvt.clientX - r.left) + 'px');
        card.style.setProperty('--my', (lastEvt.clientY - r.top) + 'px');
      });
    }, { passive: true });
  }

  /* ---------- 4. Confetti when the victory banner opens ---------- */
  function launchConfetti() {
    if (reduceMotion) return;
    var old = document.getElementById('confettiCanvas');
    if (old) old.remove();

    var cv = document.createElement('canvas');
    cv.id = 'confettiCanvas';
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = window.innerWidth, H = window.innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    document.body.appendChild(cv);
    var ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);

    var colors = ['#f5d76e', '#d4af37', '#fff6c8', '#6ee7b7', '#3b82f6', '#ef4444', '#ffffff'];
    var parts = [];
    var total = isMobile ? 90 : 160;
    for (var i = 0; i < total; i++) {
      var fromLeft = i % 2 === 0;
      parts.push({
        x: fromLeft ? -10 : W + 10,
        y: H * rand(0.55, 0.9),
        vx: (fromLeft ? 1 : -1) * rand(5, 15),
        vy: -rand(9, 20),
        g: rand(0.28, 0.4),
        w: rand(6, 11), h: rand(4, 8),
        rot: rand(0, Math.PI * 2),
        vr: rand(-0.3, 0.3),
        color: colors[(Math.random() * colors.length) | 0],
        life: 0
      });
    }

    var start = performance.now();
    (function frame(now) {
      var t = now - start;
      ctx.clearRect(0, 0, W, H);
      var alive = 0;
      for (var k = 0; k < parts.length; k++) {
        var p = parts[k];
        p.vy += p.g; p.vx *= 0.992;
        p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        if (p.y < H + 30) {
          alive++;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.globalAlpha = Math.max(0, 1 - t / 4200);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.restore();
        }
      }
      if (alive > 0 && t < 4200) requestAnimationFrame(frame);
      else cv.remove();
    })(start);
  }

  function watchVictory() {
    var modal = document.getElementById('victoryModal');
    if (!modal || !window.MutationObserver) return;
    var wasHidden = modal.classList.contains('hidden');
    new MutationObserver(function () {
      var hiddenNow = modal.classList.contains('hidden');
      if (wasHidden && !hiddenNow) {
        var t = document.getElementById('victoryTitle');
        if (t && /VICTORY/i.test(t.textContent)) launchConfetti();
      }
      wasHidden = hiddenNow;
    }).observe(modal, { attributes: true, attributeFilter: ['class'] });
  }

  /* ---------- init ---------- */
  function init() {
    buildAmbient();
    attachRipple();
    attachSpotlight();
    watchVictory();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
