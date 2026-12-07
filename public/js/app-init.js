/* ============================================
   public/js/app- .js
   Phase 7:
     - applyBoardTheme() on boot
     - clear stale guest sessions from localStorage
   ============================================ */

(function () {
  'use strict';

  const LCA = window.LCA;
  if (!LCA) {
    console.error('[app-init] LCA namespace missing. Check script order in index.html.');
    return;
  }
  if (!LCA.render) {
    console.error('[app-init] app-render.js not loaded. Check script order.');
    return;
  }
  if (!LCA.events || typeof LCA.events.bindAll !== 'function') {
    console.error('[app-init] app-events.js not loaded. Check script order.');
    return;
  }

  function boot() {
    const S = LCA.state;
    const el = LCA.el;
    const U = LCA.utils;

    // ---- 1. Cache DOM ----
    LCA.cacheElements();

    // ---- 2. FIX (Feature N): apply persisted board theme ----
    if (window.applyBoardTheme) window.applyBoardTheme();

    // ---- 3. Init external modules ----
if (window.initModMenu) window.initModMenu();
if (window.initEmoteSystem) window.initEmoteSystem();

// Init Flappy Bird ghost toggle state from localStorage
const ghostTog = document.getElementById('flappyGhostToggle');
if (ghostTog) {
  const savedGhost = localStorage.getItem('flappy_ghost_enabled') !== 'false';
  ghostTog.classList.toggle('active', savedGhost);
}

    // ---- 4. Bind static events ----
    LCA.events.bindAll();

    // ---- 5. Restore saved user ----
    const savedUser = localStorage.getItem(LCA.STORAGE_KEY);
    if (savedUser) {
      try {
        S.currentUser = JSON.parse(savedUser);
        if (!S.currentUser || !S.currentUser.username) throw new Error('bad saved user');

        // FIX (Feature I): don't reconnect guests — their sessions are ephemeral
        if (S.currentUser.isGuest) {
          localStorage.removeItem(LCA.STORAGE_KEY);
          S.currentUser = null;
          U.showScreen('screen-login');
        } else {
          if (el.userNameEl) el.userNameEl.textContent = S.currentUser.username;
          if (el.userInitialEl) el.userInitialEl.textContent = S.currentUser.username.charAt(0).toUpperCase();
          U.showScreen('screen-lobby');
          if (el.logBtn) {
            el.logBtn.classList.toggle('hidden', !LCA.isAdmin());
          }
        }
      } catch (e) {
        console.warn('[app-init] Invalid saved user, clearing:', e.message);
        localStorage.removeItem(LCA.STORAGE_KEY);
        S.currentUser = null;
        U.showScreen('screen-login');
      }
    } else {
      U.showScreen('screen-login');
    }

    // ---- 6. Connect WebSocket ----
    LCA.ws.connect();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

})();