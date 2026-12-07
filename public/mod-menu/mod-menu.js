(function () {
  'use strict';

  const adminModBtn = document.getElementById('adminModBtn');
  const adminModModal = document.getElementById('adminModModal');
  const modDragHandle = document.getElementById('modDragHandle');
  const closeModMenuBtn = document.getElementById('closeModMenuBtn');
  const minModMenuBtn = document.getElementById('minModMenuBtn');
  const modUserList = document.getElementById('modUserList');

  const adminToggleWhite = document.getElementById('adminToggleWhite');
  const adminToggleBlack = document.getElementById('adminToggleBlack');
  const adminOnlyMods = document.getElementById('adminOnlyMods');


  const modAutoWin = document.getElementById('modAutoWin');
  const modAutoDraw = document.getElementById('modAutoDraw');
  const modQuickRow = document.getElementById('modQuickRow');
  const modUndo = document.getElementById('modUndo');
  const modRestart = document.getElementById('modRestart');

  const kickConfirmModal = document.getElementById('kickConfirmModal');
  const kickText = document.getElementById('kickText');
  const acceptKickBtn = document.getElementById('acceptKickBtn');
  const cancelKickBtn = document.getElementById('cancelKickBtn');

  let currentRoomData = null;
  let currentUserData = null;
  let playerToKick = null; 
  let skyboundAllowSolo = false;

  function makeDraggable(el, handle, opts) {
    opts = opts || {};
    let pos1 = 0, pos2 = 0, pos3 = 0, pos4 = 0;
    let startX = 0, startY = 0;
    let movedDist = 0;

    if (handle) {
      handle.onmousedown = dragMouseDown;
      handle.ontouchstart = dragMouseDown;
    } else {
      el.onmousedown = dragMouseDown;
      el.ontouchstart = dragMouseDown;
    }

    function dragMouseDown(e) {
      if (e.target.closest && e.target.closest('button') && handle && handle.contains(e.target.closest('button'))) return;
      e = e || window.event;
      if (e.type === 'touchstart' && opts.preventDefaultTouch !== false) e.preventDefault();
      const cx = e.type === 'touchstart' ? e.touches[0].clientX : e.clientX;
      const cy = e.type === 'touchstart' ? e.touches[0].clientY : e.clientY;
      startX = cx; startY = cy; pos3 = cx; pos4 = cy; movedDist = 0;
      document.onmouseup = closeDragElement; document.ontouchend = closeDragElement;
      document.onmousemove = elementDrag; document.ontouchmove = elementDrag;
    }

    function elementDrag(e) {
      e = e || window.event;
      if (e.type === 'touchmove') { e.preventDefault(); }
      const cx = e.type === 'touchmove' ? e.touches[0].clientX : e.clientX;
      const cy = e.type === 'touchmove' ? e.touches[0].clientY : e.clientY;
      const dx = cx - startX, dy = cy - startY;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > movedDist) movedDist = d;
      pos1 = pos3 - cx; pos2 = pos4 - cy; pos3 = cx; pos4 = cy;
      let newTop = el.offsetTop - pos2; let newLeft = el.offsetLeft - pos1;
      if (newTop < 0) newTop = 0; if (newLeft < 0) newLeft = 0;
      if (newTop > window.innerHeight - el.offsetHeight) newTop = window.innerHeight - el.offsetHeight;
      if (newLeft > window.innerWidth - el.offsetWidth) newLeft = window.innerWidth - el.offsetWidth;
      el.style.top = newTop + 'px'; el.style.left = newLeft + 'px';
      el.style.right = 'auto'; el.style.bottom = 'auto';
    }

    function closeDragElement() {
      document.onmouseup = null; document.ontouchend = null;
      document.onmousemove = null; document.ontouchmove = null;
    }
    return function getMovedDist() { return movedDist; };
  }

function createSkyboundModsUI() {
  if (document.getElementById('skyboundAdminContainer')) return;

  const container = document.createElement('div');
  container.id = 'skyboundAdminContainer';
  container.className = '';
  container.style.cssText = 'margin-top: 4px; padding: 10px; border: 1px solid #444; border-radius: 8px; background: rgba(0,0,0,0.3);';

  container.innerHTML = `
    <div style="font-size: 0.8rem; font-weight: bold; color: #f1c40f; margin-bottom: 8px;">Skybound Admin Tools</div>
    
    <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;">
      <span style="font-size: 0.75rem;">Allow 1 Player Start</span>
      <button id="modAllowSoloStart" style="background: #333; border: 1px solid #555; color: white; padding: 4px 8px; border-radius: 4px; cursor: pointer;">OFF</button>
    </div>

    <div style="font-size: 0.75rem; margin-bottom: 5px;">Test Score (Auto-Add):</div>
    <div style="display: flex; gap: 5px; flex-wrap: wrap; margin-bottom: 10px;">
      <button class="mod-score-btn" data-score="20" style="flex:1; background:#2ecc71; border:none; color:white; padding:5px; border-radius:4px; font-weight:bold;">20</button>
      <button class="mod-score-btn" data-score="50" style="flex:1; background:#3498db; border:none; color:white; padding:5px; border-radius:4px; font-weight:bold;">50</button>
      <button class="mod-score-btn" data-score="100" style="flex:1; background:#f1c40f; border:none; color:black; padding:5px; border-radius:4px; font-weight:bold;">100</button>
      <button class="mod-score-btn" data-score="300" style="flex:1; background:#e67e22; border:none; color:white; padding:5px; border-radius:4px; font-weight:bold;">300</button>
      <button class="mod-score-btn" data-score="500" style="flex:1; background:#e74c3c; border:none; color:white; padding:5px; border-radius:4px; font-weight:bold;">500</button>
    </div>

    <button id="modRespawnAll" style="width: 100%; background: #9b59b6; border: none; color: white; padding: 8px; border-radius: 4px; font-weight: bold; cursor: pointer; margin-bottom: 5px;">🔄 Respawn All Players</button>
  `;

  const target = document.getElementById('modSkyMenu') || adminModModal.querySelector('.mod-body');
  if (target) target.appendChild(container);

  const btnSolo = document.getElementById('modAllowSoloStart');
  btnSolo.addEventListener('click', () => {
    if (!currentRoomData || !isAdmin()) return;
    skyboundAllowSolo = !skyboundAllowSolo;
    btnSolo.textContent = skyboundAllowSolo ? 'ON' : 'OFF';
    btnSolo.style.background = skyboundAllowSolo ? '#2ecc71' : '#333';
    btnSolo.style.color = skyboundAllowSolo ? 'black' : 'white';
    if (window.safeSend) {
      window.safeSend({ type: 'admin_action', action: 'sky_allow_solo', state: skyboundAllowSolo });
    }
  });

  document.querySelectorAll('.mod-score-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      if (!currentRoomData || !isAdmin()) return;
      const score = parseInt(e.target.dataset.score, 10);
      if (window.safeSend) {
        window.safeSend({ type: 'admin_action', action: 'sky_add_score', amount: score });
      }
    });
  });

  const btnRespawn = document.getElementById('modRespawnAll');
  btnRespawn.addEventListener('click', () => {
    if (!currentRoomData || !isAdmin()) return;
    if (window.safeSend) {
      window.safeSend({ type: 'admin_action', action: 'sky_respawn_all' });
    }
  });
}

createSkyboundModsUI();

const MOD_MARGIN = 8;
  const MOD_BOTTOM_RESERVE = 84; // keeps the emote / chat / bottom controls tappable

  function setMinimized(min) {
    if (!adminModModal) return;
    adminModModal.classList.toggle('minimized', !!min);
    if (minModMenuBtn) {
      minModMenuBtn.textContent = min ? '+' : '–';
      minModMenuBtn.title = min ? 'Expand' : 'Minimize';
      minModMenuBtn.setAttribute('aria-expanded', min ? 'false' : 'true');
    }
  }

  // Clamp the window into the viewport and cap its height so the body scrolls inside it.
  function fitModWindowInViewport() {
    if (!adminModModal || adminModModal.classList.contains('hidden')) return;
    const vw = window.innerWidth, vh = window.innerHeight;
    const minimized = adminModModal.classList.contains('minimized');
    let top = adminModModal.offsetTop;
    const reserve = minimized ? MOD_MARGIN : MOD_BOTTOM_RESERVE;
    top = Math.max(MOD_MARGIN, Math.min(top, vh - 120));
    const maxH = Math.max(160, vh - top - reserve);
    adminModModal.style.maxHeight = minimized ? '' : maxH + 'px';
    const w = adminModModal.offsetWidth, h = adminModModal.offsetHeight;
    let left = adminModModal.offsetLeft;
    left = Math.max(MOD_MARGIN, Math.min(left, vw - w - MOD_MARGIN));
    top = Math.max(MOD_MARGIN, Math.min(top, vh - h - MOD_MARGIN));
    adminModModal.style.left = left + 'px';
    adminModModal.style.top = top + 'px';
    adminModModal.style.right = 'auto';
    adminModModal.style.bottom = 'auto';
  }

  // Place the window just below the circle Mod button (right edge aligned).
  function snapModWindowToButton() {
    if (!adminModModal) return;
    const vw = window.innerWidth, vh = window.innerHeight;
    const r = adminModBtn ? adminModBtn.getBoundingClientRect() : { right: vw - 20, bottom: 80, left: vw - 70, top: 30 };
    adminModModal.style.maxHeight = '';
    adminModModal.style.right = 'auto';
    adminModModal.style.bottom = 'auto';
    const w = adminModModal.offsetWidth;
    let left = r.right - w;
    left = Math.max(MOD_MARGIN, Math.min(left, vw - w - MOD_MARGIN));
    let top = r.bottom + 8;
    // Not enough room below the button? Open above it instead of covering the bottom controls.
    const roomBelow = vh - top - MOD_BOTTOM_RESERVE;
    const roomAbove = r.top - 8 - MOD_MARGIN;
    if (roomBelow < 200 && roomAbove > roomBelow) {
      const h = Math.min(adminModModal.offsetHeight, roomAbove);
      top = Math.max(MOD_MARGIN, r.top - 8 - h);
    }
    adminModModal.style.left = left + 'px';
    adminModModal.style.top = top + 'px';
    fitModWindowInViewport();
  }

window.initModMenu = function () {
    let getModBtnMovedDist = function () { return 0; };
    if (adminModBtn) getModBtnMovedDist = makeDraggable(adminModBtn, null, { preventDefaultTouch: false });
    if (adminModModal && modDragHandle) makeDraggable(adminModModal, modDragHandle);

    if (adminModBtn) {
      adminModBtn.addEventListener('click', () => {
        if (getModBtnMovedDist() > 5) return;
        if (!isAdmin()) return;
        if (adminModModal.classList.contains('hidden')) {
          setMinimized(false);
          updateUserListUI();
          adminModModal.classList.remove('hidden');
          snapModWindowToButton();
        } else {
          adminModModal.classList.add('hidden');
        }
      });
    }

    if (closeModMenuBtn) closeModMenuBtn.addEventListener('click', () => adminModModal.classList.add('hidden'));
    if (minModMenuBtn) minModMenuBtn.addEventListener('click', () => {
      setMinimized(!adminModModal.classList.contains('minimized'));
      fitModWindowInViewport();
    });
    window.addEventListener('resize', () => { if (!adminModModal.classList.contains('hidden')) fitModWindowInViewport(); });
    window.addEventListener('orientationchange', () => setTimeout(() => { if (!adminModModal.classList.contains('hidden')) snapModWindowToButton(); }, 250));
    // Any section expanded/collapsed -> keep the window inside the viewport (body scrolls inside)
    window.addEventListener('fold-toggle', () => setTimeout(fitModWindowInViewport, 30));

    if (adminToggleWhite) {
      adminToggleWhite.addEventListener('click', () => {
        if (!currentRoomData || !isAdmin()) return;
        const newState = !adminToggleWhite.classList.contains('active');
        adminToggleWhite.classList.toggle('active', newState);
        if (window.safeSend) {
          window.safeSend({ type: 'admin_action', action: 'admin_toggle_indicators', roomId: currentRoomData.id, color: 'w', state: newState });
        }
      });
    }
    if (adminToggleBlack) {
      adminToggleBlack.addEventListener('click', () => {
        if (!currentRoomData || !isAdmin()) return;
        const newState = !adminToggleBlack.classList.contains('active');
        adminToggleBlack.classList.toggle('active', newState);
        if (window.safeSend) {
          window.safeSend({ type: 'admin_action', action: 'admin_toggle_indicators', roomId: currentRoomData.id, color: 'b', state: newState });
        }
      });
    }

    if (modAutoWin) {
      modAutoWin.addEventListener('click', () => {
        if (!currentRoomData || !window.safeSend || !isAdmin()) return;
        const me = currentUserData && currentUserData.username;
        const seated = (currentRoomData.white && currentRoomData.white.name === me) ||
                       (currentRoomData.black && currentRoomData.black.name === me);
        if (!seated) {
          if (window.LCA && LCA.utils) LCA.utils.showToast('Sit as a player first to use Auto-Win.', true);
          return;
        }
        window.safeSend({ type: 'admin_action', action: 'force_win', roomId: currentRoomData.id, winner: me });
        adminModModal.classList.add('hidden');
      });
    }
    if (modAutoDraw) {
      modAutoDraw.addEventListener('click', () => {
        if (!currentRoomData || !window.safeSend || !isAdmin()) return;
        window.safeSend({ type: 'admin_action', action: 'force_draw', roomId: currentRoomData.id });
        adminModModal.classList.add('hidden');
      });
    }

    if (modUndo) modUndo.addEventListener('click', () => { if (isAdmin() && window.safeSend) window.safeSend({ type: 'request_undo' }); adminModModal.classList.add('hidden'); });
    if (modRestart) modRestart.addEventListener('click', () => { if (isAdmin() && window.safeSend) window.safeSend({ type: 'reset_game' }); adminModModal.classList.add('hidden'); });

    if (acceptKickBtn) {
      acceptKickBtn.addEventListener('click', () => {
        if (!isAdmin()) return;
        if (playerToKick && window.safeSend) {
          window.safeSend({ type: 'kick_player', targetName: playerToKick });
          playerToKick = null;
          if (kickConfirmModal) kickConfirmModal.classList.add('hidden');
          if (adminModModal) adminModModal.classList.add('hidden');
        }
      });
    }
    if (cancelKickBtn) cancelKickBtn.addEventListener('click', () => { playerToKick = null; if (kickConfirmModal) kickConfirmModal.classList.add('hidden'); });
  };

  function isAdmin() { return !!(currentUserData && window.LCA && LCA.isAdmin && LCA.isAdmin()); }

  window.updateModMenuUI = function (room, user) {
    currentRoomData = room;
    currentUserData = user;
    const adminOk = isAdmin();

    if (!adminOk || !user) {
      if (adminModBtn) adminModBtn.classList.add('hidden');
      if (adminModModal) adminModModal.classList.add('hidden');
      return;
    }
    if (adminModBtn) adminModBtn.classList.remove('hidden');

    // FIX: Ipakita ang toggles kapag nasa loob ng room
    if (adminOnlyMods) adminOnlyMods.classList.toggle('hidden', !room);

    // Flappy / Skybound has no board, so hide the chess / tic-tac-toe / connect-four only tools
    const isFlappyMode = !!(room && (room.gameType === 'skybound' || room.gameType === 'flappy'));
    const show = (node, on, disp) => { if (node) node.style.display = on ? (disp || '') : 'none'; };
    show(document.getElementById('modSectionIndicators'), !isFlappyMode);
    show(document.getElementById('modSectionTester'), !isFlappyMode);
    show(document.getElementById('modSectionSky'), isFlappyMode);
    // Undo + Restart share one row; only for board games inside a room
    show(modQuickRow, !!room && !isFlappyMode, 'flex');

// DYNAMIC LAYOUT LOGIC — Skybound container visibility
const skyContainer = document.getElementById('skyboundAdminContainer');
if (skyContainer) {
  const isSkybound = room && (room.gameType === 'skybound' || room.gameType === 'flappy');
  skyContainer.classList.toggle('hidden', !isSkybound);
}
    if (room) {
      if (adminToggleWhite) adminToggleWhite.classList.toggle('active', room.showIndicatorsWhite !== false);
if (adminToggleBlack) adminToggleBlack.classList.toggle('active', room.showIndicatorsBlack !== false);

      // Sync Solo Start toggle from server
      if (typeof room.allowSoloStart !== 'undefined') {
        skyboundAllowSolo = !!room.allowSoloStart;
        const btnSolo = document.getElementById('modAllowSoloStart');
        if (btnSolo) {
          btnSolo.textContent = skyboundAllowSolo ? 'ON' : 'OFF';
          btnSolo.style.background = skyboundAllowSolo ? '#2ecc71' : '#333';
          btnSolo.style.color = skyboundAllowSolo ? 'black' : 'white';
        }
      }
    }    

    if (adminModModal && !adminModModal.classList.contains('hidden')) {
      updateUserListUI();
    }
  };

  window.refreshModUserList = function () {
    if (adminModModal && !adminModModal.classList.contains('hidden')) updateUserListUI();
  };

  let pendingBotRemove = { id: null, at: 0 };

  // Bots in the current Skybound game / lobby (bots only — no human controls here)
  function getSkyBots() {
    const S = window.Skybound && window.Skybound.state;
    if (!S) return { bots: [], playing: false };
    if (S.game && S.game.players) {
      return { bots: S.game.players.filter(p => p.isBot), playing: true };
    }
    if (S.lobby && S.lobby.players) {
      return { bots: S.lobby.players.filter(p => p.isBot), playing: false };
    }
    return { bots: [], playing: false };
  }

  function addBotRows() {
    const info = getSkyBots();
    info.bots.forEach(bot => {
      const div = document.createElement('div');
      div.className = 'user-list-item';
      div.style.flexWrap = 'wrap';
      div.style.gap = '4px';

      const left = document.createElement('div');
      left.style.cssText = 'display:flex; align-items:center;';
      const tag = document.createElement('span');
      tag.className = 'u-role spec'; tag.textContent = 'BOT';
      const nameEl = document.createElement('span');
      nameEl.style.cssText = 'font-size:0.8rem; font-weight:bold;';
      nameEl.textContent = bot.name;
      const st = document.createElement('span');
      st.style.cssText = 'font-size:0.6rem; margin-left:6px; opacity:0.7;';
      st.textContent = info.playing ? (bot.state || '') : '';
      left.appendChild(tag); left.appendChild(nameEl); left.appendChild(st);
      div.appendChild(left);

      const btns = document.createElement('div');
      btns.style.cssText = 'display:flex; gap:4px;';

      const canTakeDown = info.playing && bot.state === 'ALIVE';
      const downBtn = document.createElement('button');
      downBtn.className = 'kick-btn';
      downBtn.textContent = '💥 Take Down';
      downBtn.style.cssText = 'font-size:0.62rem; background:rgba(230,126,34,0.25); color:#e67e22; border-color:#e67e22;';
      if (!canTakeDown) { downBtn.disabled = true; downBtn.style.opacity = '0.4'; downBtn.style.cursor = 'not-allowed'; }
      downBtn.addEventListener('click', () => {
        if (!isAdmin() || !window.safeSend || !canTakeDown) return;
        window.safeSend({ type: 'admin_action', action: 'sky_bot_takedown', targetId: bot.id });
      });

      const rmBtn = document.createElement('button');
      rmBtn.className = 'kick-btn';
      rmBtn.style.fontSize = '0.62rem';
      const canRemove = bot.state !== 'DISCONNECTED';
      const armed = pendingBotRemove.id === bot.id && (Date.now() - pendingBotRemove.at) < 4000;
      rmBtn.textContent = armed ? '⚠ Tap again' : '🗑 Remove';
      if (armed) { rmBtn.style.background = '#e74c3c'; rmBtn.style.color = '#fff'; }
      if (!canRemove) { rmBtn.disabled = true; rmBtn.style.opacity = '0.4'; rmBtn.style.cursor = 'not-allowed'; }
      // Two-tap confirm (window.confirm() is blocked in many mobile browsers / PWAs,
      // which made this button look dead).
      rmBtn.addEventListener('click', () => {
        if (!isAdmin() || !canRemove) return;
        const stillArmed = pendingBotRemove.id === bot.id && (Date.now() - pendingBotRemove.at) < 4000;
        if (!stillArmed) {
          pendingBotRemove = { id: bot.id, at: Date.now() };
          updateUserListUI();
          setTimeout(() => { if (pendingBotRemove.id === bot.id) { pendingBotRemove = { id: null, at: 0 }; updateUserListUI(); } }, 4100);
          return;
        }
        pendingBotRemove = { id: null, at: 0 };
        if (!window.safeSend) return;
        window.safeSend({ type: 'admin_action', action: 'sky_bot_remove_admin', targetId: bot.id });
        setTimeout(updateUserListUI, 150);
      });

      btns.appendChild(downBtn); btns.appendChild(rmBtn);
      div.appendChild(btns);
      modUserList.appendChild(div);
    });
  }

  function updateUserListUI() {
    if (!modUserList) return;
    modUserList.innerHTML = '';
    if (!isAdmin()) return;

    if (currentRoomData) {
      if (currentRoomData.gameType === 'skybound' || currentRoomData.gameType === 'flappy') addBotRows();
      const addRow = (name, role) => {
        if (!name) return;
        const div = document.createElement('div');
        div.className = 'user-list-item';
        const info = document.createElement('div');
        info.className = 'u-info'; info.style.cssText = 'display:flex; align-items:center;';
        const roleEl = document.createElement('span');
        roleEl.className = 'u-role ' + role.toLowerCase(); roleEl.textContent = role;
        const nameEl = document.createElement('span');
        nameEl.style.cssText = 'font-size:0.8rem; font-weight:bold;'; nameEl.textContent = name;
        info.appendChild(roleEl); info.appendChild(nameEl); div.appendChild(info);
        if (name !== currentUserData.username) {
          const kickBtn = document.createElement('button');
          kickBtn.className = 'kick-btn'; kickBtn.textContent = 'Kick';
          kickBtn.addEventListener('click', () => {
            playerToKick = name;
            if (kickText) kickText.textContent = `Are you sure you want to kick ${name}?`;
            if (kickConfirmModal) kickConfirmModal.classList.remove('hidden');
          });
          div.appendChild(kickBtn);
        }
        modUserList.appendChild(div);
      };
      if (currentRoomData.white) addRow(currentRoomData.white.name, 'WHITE');
      if (currentRoomData.black) addRow(currentRoomData.black.name, 'BLACK');
      if (Array.isArray(currentRoomData.spectators)) {
        currentRoomData.spectators.forEach(s => addRow(s.name, 'SPEC'));
      }
      return;
    }

    const LCA = window.LCA;
    const users = (LCA && LCA.state && LCA.state.latestUsers) || [];
    const online = users.filter(u => u.isOnline && u.username !== currentUserData.username);

    if (online.length === 0) {
      const empty = document.createElement('div');
      empty.style.cssText = 'color:var(--text-muted);font-size:0.75rem;text-align:center;padding:8px;';
      empty.textContent = 'No other users online.';
      modUserList.appendChild(empty); return;
    }

    online.forEach(u => {
      const div = document.createElement('div');
      div.className = 'user-list-item';
      const info = document.createElement('div');
      info.style.cssText = 'display:flex;flex-direction:column;gap:2px;';
      const nameEl = document.createElement('span');
      nameEl.style.cssText = 'font-size:0.8rem;font-weight:bold;'; nameEl.textContent = u.username;
      const locEl = document.createElement('span');
      locEl.style.cssText = 'font-size:0.65rem;color:var(--text-muted);'; locEl.textContent = u.activity || 'Online';
      info.appendChild(nameEl); info.appendChild(locEl); div.appendChild(info);

      const logoutBtn = document.createElement('button');
      logoutBtn.className = 'kick-btn'; logoutBtn.textContent = 'Force Logout';
      logoutBtn.style.fontSize = '0.62rem';
      logoutBtn.addEventListener('click', () => {
        if (window.safeSend) window.safeSend({ type: 'admin_action', action: 'force_logout', targetUser: u.username });
      });
      div.appendChild(logoutBtn);
      modUserList.appendChild(div);
    });
  }
})();