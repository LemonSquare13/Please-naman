/* ============================================
   public/js/notify.js
   - Popup stack: max 3 visible, scrollable, hold/touch to pause
   - Notification panel (master switch + per-player mute)
   - Clickable usernames -> profile (with Mute button)
   - "Muted" indicator in the chat section
   Mute list is saved per device in localStorage.
   ============================================ */
(function () {
  'use strict';
  const LCA = window.LCA;
  if (!LCA || !LCA.utils || !LCA.render) {
    console.error('[notify] LCA not ready. Load notify.js after app-render.js');
    return;
  }
  const S = LCA.state, U = LCA.utils, R = LCA.render;
  const esc = U.escapeHtml;
  const MUTE_KEY = 'lca_muted_users';
  const MASTER_KEY = 'lca_notif_master';
  const ICON_BELL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';
  const ICON_BELL_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.9 17.9 0 0 1 18 8"/><path d="M6.26 6.26A5.9 5.9 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><path d="M1 1l22 22"/></svg>';

  /* ---------------- POPUP STACK ---------------- */
  LCA.popupStack = function (container, opts) {
    opts = opts || {};
    const MAX_VISIBLE = opts.max || 3;
    const LIFE = opts.life || 4000;
    const CAP = opts.cap || 40;
    let held = false;
    let resumeTimer = null;
    container.classList.add('popup-stack');
    container.style.display = 'none';

    function live() { return Array.from(container.children).filter(c => !c.classList.contains('exit')); }

    function fit() {
      const kids = live();
      if (!kids.length) { container.style.display = 'none'; container.style.maxHeight = ''; return; }
      container.style.display = 'flex';
      if (held) return;
      const last = kids.slice(-MAX_VISIBLE);
      const gap = parseFloat(getComputedStyle(container).rowGap) || 10;
      let h = 8; // vertical padding
      last.forEach(k => { h += k.offsetHeight; });
      h += gap * (last.length - 1);
      container.style.maxHeight = h + 'px';
      container.scrollTop = container.scrollHeight;
    }

    function dismiss(el) {
      if (!el.parentNode || el.classList.contains('exit')) return;
      el.classList.add('exit');
      setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); fit(); }, 300);
    }

    function schedule(el, ms) {
      clearTimeout(el._t);
      el._t = setTimeout(() => dismiss(el), ms || LIFE);
    }

    function pause() {
      clearTimeout(resumeTimer);
      held = true;
      live().forEach(el => clearTimeout(el._t));
    }

    function resume(delay) {
      clearTimeout(resumeTimer);
      resumeTimer = setTimeout(() => {
        held = false;
        live().forEach(el => schedule(el, Math.max(LIFE, 3000)));
        fit();
      }, delay || 0);
    }

    // touch (hold / scroll) + mouse hover pause the countdown
    container.addEventListener('touchstart', pause, { passive: true });
    container.addEventListener('touchend', () => resume(1200), { passive: true });
    container.addEventListener('touchcancel', () => resume(1200), { passive: true });
    container.addEventListener('mouseenter', pause);
    container.addEventListener('mouseleave', () => resume(300));

    return {
      add: function (el) {
        el.style.flexShrink = '0';
        container.appendChild(el);
        const kids = live();
        while (kids.length > CAP) { const o = kids.shift(); if (o.parentNode) o.parentNode.removeChild(o); }
        if (!held) schedule(el);
        // measure after layout
        requestAnimationFrame(fit);
      }
    };
  };

  /* ---------------- MUTE STATE ---------------- */
  let muted = new Set();
  try { muted = new Set(JSON.parse(localStorage.getItem(MUTE_KEY) || '[]')); } catch (_) {}
  let master = true;
  try { master = localStorage.getItem(MASTER_KEY) !== 'off'; } catch (_) {}
  const seen = new Set();

  function me() { return S.currentUser ? S.currentUser.username : null; }
  function isRealUser(name) { return !!name && name.indexOf('📢') !== 0; }

  function persist() {
    try {
      localStorage.setItem(MUTE_KEY, JSON.stringify(Array.from(muted)));
      localStorage.setItem(MASTER_KEY, master ? 'on' : 'off');
    } catch (_) {}
  }

  function applyMuteUI() {
    // chat messages
    document.querySelectorAll('#chatMessages .chat-msg[data-user]').forEach(d => {
      d.classList.toggle('is-muted', muted.has(d.dataset.user));
    });
    // bell icons
    document.querySelectorAll('#chatNotifBtn').forEach(b => {
      b.innerHTML = master ? ICON_BELL : ICON_BELL_OFF;
      b.classList.toggle('off', !master);
    });
    const mt = document.getElementById('notifMasterToggle');
    if (mt) mt.classList.toggle('active', master);
    refreshProfileMute();
    renderPanelList();
  }

  LCA.notify = {
    isMuted: (n) => muted.has(n),
    isMasterOn: () => master,
    // true if popups/sounds from this player should be shown
    allowFrom: function (name) {
      if (name && name === me()) return true;
      return master && !muted.has(name);
    },
    setMuted: function (name, val) {
      if (!name || name === me()) return;
      if (val) muted.add(name); else muted.delete(name);
      persist(); applyMuteUI();
      U.showToast(val ? `🔇 ${name} muted` : `🔔 ${name} unmuted`);
    },
    toggleMute: function (name) { this.setMuted(name, !muted.has(name)); },
    setMaster: function (v) { master = !!v; persist(); applyMuteUI(); }
  };

  /* ---------------- CHAT POPUP (override) ---------------- */
  let chatStack = null;
  function getChatStack() {
    if (!chatStack) {
      const c = document.getElementById('chatPopupContainer');
      if (c) chatStack = LCA.popupStack(c, { max: 3, life: 4000 });
    }
    return chatStack;
  }

  U.showChatPopup = function (sender, text) {
    if (me() && sender === me()) return;
    if (!LCA.notify.allowFrom(sender)) return;
    const st = getChatStack();
    if (!st) return;
    const popup = document.createElement('div');
    popup.className = 'chat-popup';
    const senderEl = document.createElement('div');
    senderEl.className = 'popup-sender';
    senderEl.textContent = sender;
    if (isRealUser(sender)) { senderEl.classList.add('clickable'); senderEl.dataset.user = sender; }
    const textEl = document.createElement('div');
    textEl.className = 'popup-text';
    textEl.textContent = text;
    popup.appendChild(senderEl);
    popup.appendChild(textEl);
    st.add(popup);
  };

  /* ---------------- CHAT SECTION MESSAGE (override) ---------------- */
  R.addChatMessage = function (sender, text) {
    const box = LCA.el.chatMessages;
    if (!box) return;
    const div = document.createElement('div');
    div.className = 'chat-msg';
    if (me() && sender === me()) div.classList.add('mine');
    const real = isRealUser(sender);
    if (real) {
      div.dataset.user = sender;
      if (sender !== me()) seen.add(sender);
      if (muted.has(sender)) div.classList.add('is-muted');
    }
    div.innerHTML =
      `<span class="chat-sender${real ? ' clickable' : ''}"${real ? ` data-user="${esc(sender)}"` : ''}>${esc(sender)}</span>` +
      `<span class="muted-tag">🔇 muted</span>` +
      `<div class="chat-text">${esc(text)}</div>`;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
    if (LCA.el.chatDrawer && !LCA.el.chatDrawer.classList.contains('open')) {
      if (!(real && muted.has(sender))) {
        S.unreadCount++;
        if (LCA.el.chatBadge) { LCA.el.chatBadge.textContent = S.unreadCount; LCA.el.chatBadge.classList.remove('hidden'); }
      }
    }
    renderPanelList();
  };

  /* ---------------- PROFILE (username click + Mute button) ---------------- */
  document.addEventListener('click', function (e) {
    const t = e.target.closest && e.target.closest('.chat-sender.clickable, .popup-sender.clickable');
    if (!t || !t.dataset.user) return;
    R.openUserProfile(t.dataset.user);
  });

  let profileName = null;
  function refreshProfileMute() {
    const row = document.getElementById('userProfileMuteRow');
    const btn = document.getElementById('userProfileMuteBtn');
    if (!row || !btn) return;
    const modal = document.getElementById('userProfileModal');
    const open = modal && !modal.classList.contains('hidden');
    if (!profileName || profileName === me() || !open) { row.classList.add('hidden'); return; }
    row.classList.remove('hidden');
    const m = muted.has(profileName);
    btn.textContent = m ? '🔔 Unmute this player' : '🔇 Mute this player';
    btn.classList.toggle('is-muted', m);
  }

  const origPopulate = R.populateUserProfile;
  R.populateUserProfile = function (profile) {
    origPopulate.apply(this, arguments);
    profileName = profile && profile.username;
    // modal is un-hidden right after populate by the caller
    setTimeout(refreshProfileMute, 0);
  };

  const muteBtn = document.getElementById('userProfileMuteBtn');
  if (muteBtn) muteBtn.addEventListener('click', () => {
    if (profileName) LCA.notify.toggleMute(profileName);
  });
  const closeBtn = document.getElementById('userProfileCloseBtn');
  if (closeBtn) closeBtn.addEventListener('click', () => { profileName = null; refreshProfileMute(); });

  /* ---------------- NOTIFICATION PANEL ---------------- */
  const panel = document.getElementById('notifPanel');

  function panelOpen() { return panel && panel.classList.contains('open'); }

  function renderPanelList() {
    const list = document.getElementById('notifPlayerList');
    if (!list || !panelOpen()) return;
    const room = S.currentRoom;
    const roles = new Map();
    if (room) {
      if (room.white && room.white.name) roles.set(room.white.name, 'player');
      if (room.black && room.black.name) roles.set(room.black.name, 'player');
      (room.spectators || []).forEach(s => { if (s && s.name && !roles.has(s.name)) roles.set(s.name, 'spectator'); });
    }
    seen.forEach(n => { if (!roles.has(n)) roles.set(n, 'chatted'); });
    muted.forEach(n => { if (!roles.has(n)) roles.set(n, 'muted'); });
    roles.delete(me());
    roles.delete(null);
    const names = Array.from(roles.keys());
    if (!names.length) {
      list.innerHTML = '<div class="notif-empty">No other players yet.</div>';
      return;
    }
    list.innerHTML = '';
    names.forEach(n => {
      const isM = muted.has(n);
      const row = document.createElement('div');
      row.className = 'notif-player-row' + (isM ? ' is-muted' : '');
      row.innerHTML =
        `<div class="notif-player-info"><span class="notif-player-name chat-sender clickable" data-user="${esc(n)}">${esc(n)}</span>` +
        `<span class="notif-player-role">${esc(roles.get(n))}</span></div>` +
        `<button class="notif-mute-btn${isM ? ' is-muted' : ''}" data-name="${esc(n)}">${isM ? '🔇 Muted' : '🔔 On'}</button>`;
      list.appendChild(row);
    });
  }

  function togglePanel(force) {
    if (!panel) return;
    const open = force === undefined ? !panel.classList.contains('open') : force;
    panel.classList.toggle('open', open);
    if (open) renderPanelList();
  }

  ['chatNotifBtn'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.addEventListener('click', (e) => { e.stopPropagation(); togglePanel(); });
  });
  // the panel belongs to the chat section: close it when the chat is closed
  ['chatCloseBtn', 'chatToggleBtn'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.addEventListener('click', () => togglePanel(false));
  });
  const pc = document.getElementById('notifCloseBtn');
  if (pc) pc.addEventListener('click', () => togglePanel(false));
  const mt = document.getElementById('notifMasterToggle');
  if (mt) mt.addEventListener('click', () => LCA.notify.setMaster(!master));
  const pl = document.getElementById('notifPlayerList');
  if (pl) pl.addEventListener('click', (e) => {
    const b = e.target.closest('.notif-mute-btn');
    if (b) LCA.notify.toggleMute(b.dataset.name);
  });

  applyMuteUI();
})();
