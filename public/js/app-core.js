/* ============================================
   public/js/app-core.js
   Phase 7:
     - login_success: propagate isGuest flag, apply guest mode
     - new handlers: guest_login click via app-events
     - room_found already handled; no changes
   ============================================ */

(function () {
  'use strict';

  const LCA = window.LCA = window.LCA || {};

  LCA.STORAGE_KEY = 'lca_user';

  // Admin is identified by the server-sent `isAdmin` flag, NOT by the literal name "admin",
  // so the admin account can be renamed without losing its powers.
  LCA.isAdmin = function () {
    const u = LCA.state && LCA.state.currentUser;
    if (!u || u.isGuest) return false;
    return u.isAdmin !== undefined ? !!u.isAdmin : u.username === 'admin';
  };
  LCA.pieceUnicode = {
    'wp': '♙', 'wn': '♘', 'wb': '♗', 'wr': '♖', 'wq': '♕', 'wk': '♔',
    'bp': '♟', 'bn': '♞', 'bb': '♝', 'br': '♜', 'bq': '♛', 'bk': '♚'
  };

  LCA.state = {
    socket: null,
    currentUser: null,
    reconnectTimer: null,
    currentRoom: null,
    selectedSquare: null,
    isProcessingMove: false,
    timerInterval: null,
    gameStartTime: null,
    pendingRoomId: null,
  pendingRoomGameType: null,
pendingJoinRace: false,  lastTappedUser: null,
    lastTapTime: 0,
    pendingLoginUsername: null,
    masterKeyTargetUser: null,
    switchTargetUser: null,
    pendingSwitch: null,
    switchFallback: null,
    switchTimer: null,
    unreadCount: 0,
    currentFilter: 'all',
    latestRooms: [],
    latestUsers: [],
    lastWinner: null,
    winnerBannerTimeout: null,
    lastRenderedMove: null,
    pendingLoginRequest: null,
    refreshInFlight: false,
    currentActivityLogs: [],
    activityLogSearch: '',
    activityLogCategoryFilter: 'all',
    activityLogDateFilter: 'all',
    activityLogPage: 0,
    currentProfileData: null,
    modBypassActive: false,
    promotionResolver: null,
    // Always start in 'auto' (black player => black at bottom). Manual flip is per-session only.
    boardFlipMode: 'auto',
    typingUsers: new Set(),
    typingTimeouts: new Map(),
    lastTypingSentAt: 0,
    lastReactionAt: 0   // FIX (Feature O)
  };

  LCA.el = {};
  LCA.cacheElements = function () {
    const el = LCA.el;
    const $ = (id) => document.getElementById(id);

    el.reconnectBanner = $('reconnectBanner');
    el.reconnectBannerText = $('reconnectBannerText');
    el.promotionModal = $('promotionModal');
    el.flipBoardBtn = $('flipBoardBtn');

    el.chatTypingIndicator = $('chatTypingIndicator');
    el.chatTypingText = $('chatTypingText');
    el.soundToggle = $('soundToggle');
    el.settingsBoardTheme = $('settingsBoardTheme');

    el.roomInviteCode = $('roomInviteCode');
    el.roomInviteCodeText = $('roomInviteCodeText');
    el.copyInviteCodeBtn = $('copyInviteCodeBtn');
    el.tttRoomInviteCode = $('tttRoomInviteCode');
    el.tttRoomInviteCodeText = $('tttRoomInviteCodeText');
    el.tttCopyInviteCodeBtn = $('tttCopyInviteCodeBtn');

    // FIX (Features N, O): theme + reaction bars
    el.themeToggleBtn = $('themeToggleBtn');
    el.themeToggleIcon = $('themeToggleIcon');
    el.tttThemeToggleBtn = $('tttThemeToggleBtn');
    el.tttThemeToggleIcon = $('tttThemeToggleIcon');
    el.spectatorReactionsChess = $('spectatorReactionsChess');
    el.spectatorReactionsTtt = $('spectatorReactionsTtt');

    el.userSelectionList = $('userSelectionList');
    el.loginPasswordArea = $('loginPasswordArea');
    el.loginPasswordInput = $('loginPasswordInput');
    el.refreshUsersBtn = $('refreshUsersBtn');
    el.addUserModal = $('addUserModal');
    el.newUsernameInput = $('newUsernameInput');

    el.profileChip = $('profileChip');
    el.profileDropdown = $('profileDropdown');
    el.userNameEl = $('userName');
    el.userInitialEl = $('userInitial');
    el.dropdownUserList = $('dropdownUserList');
    el.connStatus = $('connStatus');
    el.connText = $('connText');
    el.logBtn = $('logBtn');

    el.roomsGrid = $('roomsGrid');
    el.viewLobbyList = $('view-lobby-list');
    el.viewRoom = $('view-room');
    el.viewTTT = $('view-ttt');

    el.roomTitle = $('roomTitle');
    el.whiteNameEl = $('whiteName');
    el.blackNameEl = $('blackName');
    el.specListEl = $('specList');
    el.specCountEl = $('specCount');
    el.boardEl = $('chessBoard');
    el.gameStatusEl = $('gameStatus');
    el.gameTimerEl = $('gameTimer');
    el.historyListEl = $('historyList');
    el.gameActions = $('gameActions');
    el.deleteRoomBtn = $('deleteRoomBtn');

    el.tttRoomTitle = $('tttRoomTitle');
    el.tttOPlayer = $('tttOPlayer');
    el.tttXPlayer = $('tttXPlayer');
    el.tttSpecCount = $('tttSpecCount');
    el.tttSpecList = $('tttSpecList');
    el.tttStatus = $('tttStatus');

    el.c4RoomTitle = $('c4RoomTitle');
    el.c4RedPlayer = $('c4RedPlayer');
    el.c4YellowPlayer = $('c4YellowPlayer');
    el.c4SpecCount = $('c4SpecCount');
    el.c4SpecList = $('c4SpecList');
    el.c4Status = $('c4Status');
    el.c4RoomInviteCode = $('c4RoomInviteCode');
    el.c4RoomInviteCodeText = $('c4RoomInviteCodeText');
    el.c4CopyInviteCodeBtn = $('c4CopyInviteCodeBtn');
    el.c4ThemeToggleBtn = $('c4ThemeToggleBtn');
    el.userProfileC4Stats = $('userProfileC4Stats');

    el.chatDrawer = $('chatDrawer');
    el.chatMessages = $('chatMessages');
    el.chatInput = $('chatInput');
    el.chatBadge = $('chatBadge');
    el.chatPopupContainer = $('chatPopupContainer');
    el.toastContainer = $('toastContainer');
    el.globalChatToggle = $('globalChatToggle');

    el.createRoomModal = $('createRoomModal');
    el.newRoomNameInput = $('newRoomNameInput');
    el.joinColorModal = $('joinColorModal');
    el.joinBtn1 = $('joinBtn1');
    el.joinBtn2 = $('joinBtn2');
    el.joinModalDesc = $('joinModalDesc');
el.joinSpectateBtn = $('joinSpectateBtn');


    el.forceLoginModal = $('forceLoginModal');
    el.loginApprovalModal = $('loginApprovalModal');
    el.loginApprovalText = $('loginApprovalText');
    el.masterKeyModal = $('masterKeyModal');
    el.masterKeyInput = $('masterKeyInput');

    el.settingsModal = $('settingsModal');
    el.settingsUsername = $('settingsUsername');
    el.settingsPassword = $('settingsPassword');
    el.adminSection = $('adminSection');
    el.settingsMasterKey = $('settingsMasterKey');
    el.userManagementToggle = $('userManagementToggle');
    el.userManagementSection = $('userManagementSection');
    el.userManagementArrow = $('userManagementArrow');
    el.adminUserList = $('adminUserList');

    el.restartNotification = $('restartNotification');
    el.restartReqText = $('restartReqText');
    el.undoNotification = $('undoNotification');
    el.undoReqText = $('undoReqText');
    el.drawModal = $('drawModal');
    el.drawReqText = $('drawReqText');

    el.playerSelectionToggle = $('playerSelectionToggle');
    el.playerSelectionIcon = $('playerSelectionIcon');
    el.playerSelectionText = $('playerSelectionText');

    el.winnerBanner = $('winnerBanner');
    el.winnerText = $('winnerText');
    el.winnerIcon = $('winnerIcon');

    el.userProfileModal = $('userProfileModal');
    el.userProfileAvatar = $('userProfileAvatar');
    el.userProfileName = $('userProfileName');
    el.userProfileStatus = $('userProfileStatus');
    el.userProfileLockedBadge = $('userProfileLockedBadge');
    el.userProfileActivity = $('userProfileActivity');
    el.profileLockToggle = $('profileLockToggle');
    el.userProfileRenameInput = $('userProfileRenameInput');
    el.userProfilePasswordInput = $('userProfilePasswordInput');
    el.userProfileDetailsToggle = $('userProfileDetailsToggle');
    el.userProfileDetailsArrow = $('userProfileDetailsArrow');
    el.userProfileDetails = $('userProfileDetails');
    el.userProfileCreatedAt = $('userProfileCreatedAt');
    el.userProfileChessStats = $('userProfileChessStats');
    el.userProfileTTTStats = $('userProfileTTTStats');
    el.userProfileGameHistory = $('userProfileGameHistory');

    el.activityLogModal = $('activityLogModal');
    el.activityLogSearch = $('activityLogSearch');
    el.activityLogCategory = $('activityLogCategory');
    el.activityLogDate = $('activityLogDate');
    el.activityLogExportBtn = $('activityLogExportBtn');
    el.activityLogList = $('activityLogList');
    el.activityLogPrevBtn = $('activityLogPrevBtn');
    el.activityLogNextBtn = $('activityLogNextBtn');
    el.activityLogPageInfo = $('activityLogPageInfo');

      el.toggleDevOptionsBtn = $('toggleDevOptionsBtn');
  el.devOptionsMenu = $('devOptionsMenu');
  el.devOptionsArrow = $('devOptionsArrow');
  el.modRemoveAdminPassword = $('modRemoveAdminPassword');

  // Flappy Bird
  el.flappyCanvas = $('flappyCanvas');
  el.flappySoloMenu = $('flappySoloMenu');
  el.flappySoloCanvasWrap = $('flappySoloCanvasWrap');
  el.flappySoloGameOver = $('flappySoloGameOver');
  el.flappyRaceProgress = $('flappyRaceProgress');
  el.flappyOverlay = $('flappyOverlay');
  el.flappyOvertakeBanner = $('flappyOvertakeBanner');
  el.flappyLeaderboardModal = $('flappyLeaderboardModal');
  el.flappyGhostToggle = $('flappyGhostToggle');
};

  LCA.utils = {};

  LCA.utils.$ = function (id) { return document.getElementById(id); };

  LCA.utils.safeBind = function (id, event, callback) {
    const element = document.getElementById(id);
    if (element) element.addEventListener(event, callback);
  };

  LCA.utils.escapeHtml = function (str) {
    return String(str).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  };

  LCA.utils.showScreen = function (id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    const el = document.getElementById(id);
    if (el) el.classList.add('active');
    if (id === 'screen-login') document.body.classList.add('on-login');
    else document.body.classList.remove('on-login');
  };

  LCA.utils.switchView = function (viewName, animateOut) {
    const currentView = document.querySelector('.view.active');
    const targetView = document.getElementById('view-' + viewName);
    if (!targetView) return;
    if (animateOut && currentView) {
      currentView.classList.add('leaving');
      setTimeout(() => {
        currentView.classList.remove('active', 'leaving');
        targetView.classList.add('active', 'entering');
        setTimeout(() => targetView.classList.remove('entering'), 350);
      }, 350);
    } else {
      document.querySelectorAll('.view').forEach(v => v.classList.remove('active', 'leaving', 'entering'));
      targetView.classList.add('active');
    }
  };

  LCA.utils.showToast = function (msg, isError) {
    const tc = LCA.el.toastContainer;
    if (!tc) return;
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    if (isError) {
      t.style.borderColor = 'var(--red)';
      t.style.color = 'var(--red)';
    }
    tc.appendChild(t);
    setTimeout(() => t.remove(), 3500);
  };

  LCA.utils.showChatPopup = function (sender, text) {
    const cpc = LCA.el.chatPopupContainer;
    if (!cpc) return;
    if (LCA.state.currentUser && sender === LCA.state.currentUser.username) return;

    const popup = document.createElement('div');
    popup.className = 'chat-popup';

    const senderEl = document.createElement('div');
    senderEl.className = 'popup-sender';
    senderEl.textContent = sender;

    const textEl = document.createElement('div');
    textEl.className = 'popup-text';
    textEl.textContent = text;

    popup.appendChild(senderEl);
    popup.appendChild(textEl);
    cpc.appendChild(popup);

    setTimeout(() => {
      popup.classList.add('exit');
      setTimeout(() => {
        if (popup.parentNode) popup.parentNode.removeChild(popup);
      }, 300);
    }, 4000);
  };

  LCA.utils.safeSend = function (data) {
    const socket = LCA.state.socket;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(data));
      return true;
    } else if (socket && socket.readyState === WebSocket.CONNECTING) {
      LCA.utils.showToast('Connecting... please wait.', true);
      return false;
    } else {
      LCA.utils.showToast('Server disconnected. Reconnecting...', true);
      LCA.ws.connect();
      return false;
    }
  };

  LCA.utils.updateTypingUI = function () {
    const el = LCA.el;
    if (!el.chatTypingIndicator || !el.chatTypingText) return;
    const users = Array.from(LCA.state.typingUsers);
    if (users.length === 0) {
      el.chatTypingIndicator.classList.add('hidden');
      return;
    }
    let text;
    if (users.length === 1) text = `${users[0]} is typing...`;
    else if (users.length === 2) text = `${users[0]} and ${users[1]} are typing...`;
    else text = `${users.length} people are typing...`;
    el.chatTypingText.textContent = text;
    el.chatTypingIndicator.classList.remove('hidden');
  };

  LCA.utils.clearTypingIndicators = function () {
    const S = LCA.state;
    S.typingUsers.clear();
    for (const t of S.typingTimeouts.values()) clearTimeout(t);
    S.typingTimeouts.clear();
    LCA.utils.updateTypingUI();
  };

  // FIX (Feature I): apply guest-mode UI state
  LCA.utils.applyGuestMode = function (isGuest) {
    document.body.classList.toggle('is-guest', !!isGuest);
  };

  window.safeSend = LCA.utils.safeSend;

  LCA.utils.getMyColor = function () {
    const { currentRoom, currentUser } = LCA.state;
    if (!currentRoom || !currentUser) return null;
    if (currentRoom.white && currentRoom.white.name === currentUser.username) {
      return currentRoom.gameType === 'tictactoe' ? 'x' : (currentRoom.gameType === 'connect4' ? 'r' : 'w');
    }
    if (currentRoom.black && currentRoom.black.name === currentUser.username) {
      return currentRoom.gameType === 'tictactoe' ? 'o' : (currentRoom.gameType === 'connect4' ? 'y' : 'b');
    }
    return null;
  };

  LCA.ws = {};

  let hadDisconnect = false;

  LCA.ws.connect = function () {
    const state = LCA.state;
    const el = LCA.el;

    if (state.socket) {
      state.socket.onopen = null;
      state.socket.onmessage = null;
      state.socket.onclose = null;
      if (state.socket.readyState < 2) state.socket.close();
    }
    if (state.reconnectTimer) clearTimeout(state.reconnectTimer);

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host || '127.0.0.1:3000';
    const socket = new WebSocket(protocol + '//' + host);
    state.socket = socket;

    if (window.initSelectionSync) window.initSelectionSync(socket);
    if (window.initEmoteSync) window.initEmoteSync(socket);

    socket.onopen = () => {
      if (el.connStatus) el.connStatus.className = 'connection-status connected';
      if (el.connText) el.connText.textContent = 'Live';

      if (el.reconnectBanner) {
        if (hadDisconnect) {
          el.reconnectBanner.classList.remove('hidden');
          el.reconnectBanner.classList.add('success');
          if (el.reconnectBannerText) el.reconnectBannerText.textContent = '✅ Reconnected';
          setTimeout(() => {
            if (el.reconnectBanner) {
              el.reconnectBanner.classList.add('hidden');
              el.reconnectBanner.classList.remove('success');
            }
          }, 1500);
          hadDisconnect = false;
        } else {
          el.reconnectBanner.classList.add('hidden');
          el.reconnectBanner.classList.remove('success');
        }
      }

      if (state.pendingSwitch) {
        // Account switch in progress: log in as the chosen account on this fresh socket
        const payload = state.pendingSwitch;
        state.pendingSwitch = null;
        socket.send(JSON.stringify(payload));
      } else if (state.currentUser && !state.currentUser.isGuest) {
        socket.send(JSON.stringify({
          type: 'login',
          username: state.currentUser.username,
          password: state.currentUser.password || '',
          reconnect: true
        }));
      } else {
        socket.send(JSON.stringify({ type: 'get_users' }));
      }
    };

    socket.onmessage = (event) => {
      try {
        LCA.ws.handleMessage(JSON.parse(event.data));
      } catch (e) {
        console.error('Msg Error', e);
      }
    };

    socket.onclose = () => {
      hadDisconnect = true;
      if (el.connStatus) el.connStatus.className = 'connection-status';
      if (el.connText) el.connText.textContent = 'Reconnecting...';
      if (el.reconnectBanner) {
        el.reconnectBanner.classList.remove('hidden', 'success');
        if (el.reconnectBannerText) el.reconnectBannerText.textContent = '⚠️ Reconnecting...';
      }
      state.reconnectTimer = setTimeout(LCA.ws.connect, 3000);
    };
  };

  // Switch to another account without logging out first.
  // payload = { type:'login', username, password } or { type:'master_login', username, masterKey }
  // If the switch fails (wrong password / key), the previous account is restored.
  LCA.ws.switchAccount = function (payload) {
    const state = LCA.state;
    if (state.currentUser && !state.currentUser.isGuest) {
      state.switchFallback = { username: state.currentUser.username, password: state.currentUser.password || '' };
    } else {
      state.switchFallback = null;
    }
    state.pendingSwitch = payload;
    if (state.switchTimer) clearTimeout(state.switchTimer);
    state.switchTimer = setTimeout(() => { LCA.ws.restoreAfterFailedSwitch(); }, 35000);
    LCA.ws.connect();
  };

  LCA.ws.restoreAfterFailedSwitch = function () {
    const state = LCA.state;
    if (state.switchTimer) { clearTimeout(state.switchTimer); state.switchTimer = null; }
    const fb = state.switchFallback;
    state.switchFallback = null;
    state.pendingSwitch = null;
    if (!fb) return;
    state.currentUser = { username: fb.username, password: fb.password, isGuest: false };
    localStorage.setItem(LCA.STORAGE_KEY, JSON.stringify(state.currentUser));
    LCA.ws.connect();   // onopen logs the previous account back in
  };

  LCA.ws.handleMessage = function (msg) {
  const state = LCA.state;
  const el = LCA.el;
  const utils = LCA.utils;
  const render = LCA.render;

 // ★ NEW: Delegate sky_* messages to Skybound module
if (msg.type && msg.type.indexOf('sky_') === 0) {
  if (window.Skybound && Skybound.handleMessage && Skybound.handleMessage(msg)) return;
}

// Delegate all flappy_* messages to the flappy module
if (msg.type && msg.type.indexOf('flappy_') === 0) {
  if (window.FlappyBird && FlappyBird.handleServerMessage && FlappyBird.handleServerMessage(msg)) return;
}
    if (msg.type === 'users_list') {
      state.latestUsers = msg.users;
      if (state.refreshInFlight) {
        state.refreshInFlight = false;
        if (el.refreshUsersBtn) el.refreshUsersBtn.classList.remove('loading');
      }
      render.renderUsersList(msg.users);
      if (LCA.isAdmin()) render.renderAdminUserList(msg.users);
      else render.renderOtherUsers(msg.users);
      if (window.updateModMenuUI) window.updateModMenuUI(state.currentRoom, state.currentUser);
    }
    else if (msg.type === 'register_success') {
      utils.showToast('Account created!');
      if (el.addUserModal) el.addUserModal.classList.add('hidden');
    }
    else if (msg.type === 'username_suggestion') {
      if (el.newUsernameInput) el.newUsernameInput.value = msg.username || '';
    }
    else if (msg.type === 'login_success') {
      state.switchFallback = null; state.pendingSwitch = null;
      if (state.switchTimer) { clearTimeout(state.switchTimer); state.switchTimer = null; }
      state.currentUser = {
        username: msg.username,
        password: msg.password,
        isAdmin: !!msg.isAdmin,
        isGuest: !!msg.isGuest   // FIX (Feature I)
      };
      if (!state.currentUser.isGuest) {
        localStorage.setItem(LCA.STORAGE_KEY, JSON.stringify(state.currentUser));
      } else {
        localStorage.removeItem(LCA.STORAGE_KEY);
      }
      utils.showScreen('screen-lobby');
      utils.applyGuestMode(!!msg.isGuest);
      state.boardFlipMode = 'auto';   // reset flip on login
      try { localStorage.removeItem('lca_board_flip'); } catch (_) {}
      if (el.userNameEl) el.userNameEl.textContent = msg.username;
      if (el.userInitialEl) el.userInitialEl.textContent = msg.username.charAt(0).toUpperCase();
      state.currentRoom = null;
      state.lastWinner = null;
      state.lastRenderedMove = null;
      utils.clearTypingIndicators();
      utils.switchView('lobby-list');
      if (state.socket) state.socket.send(JSON.stringify({ type: 'get_users' }));
      if (el.logBtn) el.logBtn.classList.toggle('hidden', !msg.isAdmin);
      if (msg.isAdmin) utils.safeSend({ type: 'get_admin_bypass' });
    }
    else if (msg.type === 'force_login_prompt') {
      state.pendingLoginUsername = msg.username;
      if (el.forceLoginModal) el.forceLoginModal.classList.remove('hidden');
    }
  else if (msg.type === 'login_approval_request') {
  state.pendingLoginRequest = msg;
  const msgEl = document.getElementById('loginApprovalMsg');
  if (msgEl) msgEl.textContent = `Someone wants to log in as ${msg.username}. Log out to allow?`;
  document.getElementById('loginApprovalNotif').classList.remove('hidden');
  
  let timeLeft = 30;
  const timerEl = document.getElementById('loginApprovalTimer');
  if (timerEl) timerEl.textContent = timeLeft;
  
  if (state.loginApprovalTimeout) clearInterval(state.loginApprovalTimeout);
  state.loginApprovalTimeout = setInterval(() => {
    timeLeft--;
    if (timerEl) timerEl.textContent = timeLeft;
    if (timeLeft <= 0) {
      clearInterval(state.loginApprovalTimeout);
      document.getElementById('loginApprovalNotif').classList.add('hidden');
      state.pendingLoginRequest = null;
    }
  }, 1000);
}
else if (msg.type === 'waiting_approval') {
  utils.showToast(msg.text);
}  
    else if (msg.type === 'kicked') {
      utils.showToast('Session ended: Someone else logged in.', true);
      localStorage.removeItem(LCA.STORAGE_KEY);
      state.currentUser = null;
      state.currentRoom = null;
      clearInterval(state.timerInterval);
      utils.clearTypingIndicators();
      utils.applyGuestMode(false);
      if (el.chatMessages) el.chatMessages.innerHTML = '';
      state.unreadCount = 0;
      if (el.chatBadge) el.chatBadge.classList.add('hidden');
      utils.showScreen('screen-login');
      if (el.logBtn) el.logBtn.classList.add('hidden');
      if (el.userProfileModal) el.userProfileModal.classList.add('hidden');
      if (el.activityLogModal) el.activityLogModal.classList.add('hidden');
      if (state.socket) state.socket.send(JSON.stringify({ type: 'get_users' }));
    }
 else if (msg.type === 'kicked_from_room') {
  utils.showToast(msg.text, true);
  state.currentRoom = null;
  state.lastWinner = null;
  utils.clearTypingIndicators();
  if (window.Skybound && Skybound.reset) Skybound.reset();   // ★ NEW
  if (window.updateModMenuUI) window.updateModMenuUI(null, state.currentUser);
      utils.switchView('lobby-list', true);
      clearInterval(state.timerInterval);
    }
   else if (msg.type === 'room_deleted') {
  utils.showToast('Room was deleted by the host.', true);
  state.currentRoom = null;
  state.lastWinner = null;
  utils.clearTypingIndicators();
  if (window.Skybound && Skybound.reset) Skybound.reset();
  if (window.updateModMenuUI) window.updateModMenuUI(null, state.currentUser);
  if (window.FlappyBird && FlappyBird.state) {
    FlappyBird.state.mode = null;
    FlappyBird.state.isHost = false;
    FlappyBird.state.room = null;
    FlappyBird.state.soloRunning = false;
  }
      if (el.winnerBanner) el.winnerBanner.classList.add('hidden');
      utils.switchView('lobby-list', true);
      clearInterval(state.timerInterval);
    }
    else if (msg.type === 'error') {
      utils.showToast(msg.text, true);
      if (window.playSoundError) window.playSoundError();
      if (state.switchFallback) { LCA.ws.restoreAfterFailedSwitch(); return; }
      if (msg.text === 'User not found' && state.currentUser) {
        localStorage.removeItem(LCA.STORAGE_KEY);
        state.currentUser = null;
        state.currentRoom = null;
        utils.clearTypingIndicators();
        utils.applyGuestMode(false);
        if (el.chatMessages) el.chatMessages.innerHTML = '';
        state.unreadCount = 0;
        if (el.chatBadge) el.chatBadge.classList.add('hidden');
        utils.showScreen('screen-login');
        if (window.updateModMenuUI) window.updateModMenuUI(null, null);
      }
    }
    else if (msg.type === 'system') {
      utils.showToast(msg.text);
    }
    else if (msg.type === 'rooms_list') {
      state.latestRooms = msg.rooms;
      render.renderRooms(state.latestRooms);

      if (state.currentRoom) {
        const stillExists = msg.rooms.find(r => r.id === state.currentRoom.id);
        if (!stillExists) {
          state.currentRoom = null;
          state.lastWinner = null;
          state.lastRenderedMove = null;
          utils.clearTypingIndicators();
          if (window.updateModMenuUI) window.updateModMenuUI(null, state.currentUser);
          utils.switchView('lobby-list', true);
          utils.showToast('The room was closed or no longer exists.', true);
        }
      }
    }
    else if (msg.type === 'room_found') {
      if (window.openJoinModal && msg.roomId) {
        const r = state.latestRooms.find(x => x.id === msg.roomId);
        window.openJoinModal(msg.roomId, r ? r.gameType : 'chess');
      }
    }
 else if (msg.type === 'joined_room') {
  state.isProcessingMove = false;
  state.boardFlipMode = 'auto';   // reset flip: orient by player's color on every join/rejoin
  state.currentRoom = msg.room;
  state.lastWinner = null;
  state.lastRenderedMove = null;
  utils.clearTypingIndicators();
  
  if (state.currentRoom.gameType === 'flappy' || state.currentRoom.gameType === 'skybound') {
    utils.switchView('flappy');
  } else if (state.currentRoom.gameType === 'tictactoe') {
    utils.switchView('ttt');
  } else if (state.currentRoom.gameType === 'connect4') {
    utils.switchView('c4');
  } else {
    utils.switchView('room');
  }

  // ★ NEW: Kung pumasok via "Join Race", i-auto-send ang sky_join
  if (state.pendingJoinRace && msg.room.gameType === 'skybound') {
    state.pendingJoinRace = false;
    if (state.socket && state.socket.readyState === WebSocket.OPEN) {
      state.socket.send(JSON.stringify({ type: 'sky_join' }));
    }
  }

  render.updateRoomUI(msg.room);
}
 else if (msg.type === 'room_state') {
  state.isProcessingMove = false;
  state.currentRoom = msg.room;
  
if (msg.room && (msg.room.gameType === 'flappy' || msg.room.gameType === 'skybound')) {
  if (msg.room.gameType === 'skybound') {
    if (window.Skybound && !Skybound.state.active && !Skybound.state.lobby) {
      if (state.socket && state.socket.readyState === WebSocket.OPEN) {
        state.socket.send(JSON.stringify({ type: 'sky_join' }));
      }
    }
  }
  // ★ FIX: Always call openRoom for BOTH flappy and skybound so host controls update.
  if (window.FlappyBird && typeof FlappyBird.openRoom === 'function') {
    FlappyBird.openRoom(msg.room);
  }
  return;
}  
  render.updateRoomUI(msg.room);
}
     else if (msg.type === 'left_room') {
state.currentRoom = null;
state.pendingJoinRace = false;
state.lastWinner = null;
state.lastRenderedMove = null;
utils.clearTypingIndicators();if (window.Skybound && Skybound.reset) Skybound.reset();   // ★ NEW
if (window.FlappyBird) {
  FlappyBird.state.mode = null;
  FlappyBird.state.isHost = false;
  FlappyBird.state.room = null;
  FlappyBird.state.soloRunning = false;
}
if (window.updateModMenuUI) window.updateModMenuUI(null, state.currentUser);if (el.winnerBanner) el.winnerBanner.classList.add('hidden');
  utils.switchView('lobby-list', true);
  clearInterval(state.timerInterval);
}
    else if (msg.type === 'chat') {
      render.addChatMessage(msg.sender, msg.text);
      utils.showChatPopup(msg.sender, msg.text);
      if (!state.currentUser || msg.sender !== state.currentUser.username) {
        if (window.playSoundChat && (!LCA.notify || LCA.notify.allowFrom(msg.sender))) window.playSoundChat();
      }
    }
    else if (msg.type === 'chat_typing') {
      if (!msg.sender || (state.currentUser && msg.sender === state.currentUser.username)) return;
      if (state.typingTimeouts.has(msg.sender)) {
        clearTimeout(state.typingTimeouts.get(msg.sender));
      }
      state.typingUsers.add(msg.sender);
      utils.updateTypingUI();
      const timeoutId = setTimeout(() => {
        state.typingUsers.delete(msg.sender);
        state.typingTimeouts.delete(msg.sender);
        utils.updateTypingUI();
      }, 2500);
      state.typingTimeouts.set(msg.sender, timeoutId);
    }
    else if (msg.type === 'global_chat') {
      utils.showToast(`📢 GLOBAL: ${msg.text}`, false);
      render.addChatMessage('📢 ADMIN (GLOBAL)', msg.text);
      if (window.playSoundChat) window.playSoundChat();
    }
    else if (msg.type === 'emote_received') {
      if (window.receiveEmoteFromServer) {
        window.receiveEmoteFromServer(msg.emote, msg.sender, msg.isWhite);
      }
      const emoteMap = { 'haha': '😂', 'blee': '😝', 'inlove': '😍', 'wow': '😲' };
      render.addChatMessage(msg.sender, emoteMap[msg.emote] || 'Emote');
    }
    else if (msg.type === 'restart_request') {
      if (el.restartReqText) el.restartReqText.textContent = `${msg.requesterName} wants to restart.`;
      if (el.restartNotification) el.restartNotification.classList.remove('hidden');
      if (window.playSoundNotify) window.playSoundNotify();
    }
    else if (msg.type === 'undo_request') {
      if (el.undoReqText) {
        el.undoReqText.textContent = msg.moveStr
          ? `${msg.requesterName} wants to undo ${msg.moveStr}.`
          : `${msg.requesterName} wants to undo.`;
      }
      if (el.undoNotification) el.undoNotification.classList.remove('hidden');
      if (window.playSoundNotify) window.playSoundNotify();
    }
    else if (msg.type === 'draw_request') {
      if (el.drawReqText) el.drawReqText.textContent = `${msg.requesterName} offers a draw.`;
      if (el.drawModal) el.drawModal.classList.remove('hidden');
      if (window.playSoundNotify) window.playSoundNotify();
    }
    else if (msg.type === 'draw_timeout') {
      utils.showToast(`Draw offer from ${msg.requesterName} expired.`);
      if (el.drawModal) el.drawModal.classList.add('hidden');
    }
    else if (msg.type === 'activity_logs') {
      state.currentActivityLogs = Array.isArray(msg.logs) ? msg.logs : [];
      state.activityLogPage = 0;
      render.renderActivityLogs();
    }
    else if (msg.type === 'user_profile') {
      state.currentProfileData = msg.profile;
      render.populateUserProfile(msg.profile);
      if (el.userProfileModal) el.userProfileModal.classList.remove('hidden');
    }
    else if (msg.type === 'account_renamed') {
      // Our own account was renamed / got a new password by the admin: keep the session valid.
      if (state.currentUser && !state.currentUser.isGuest) {
        state.currentUser.username = msg.username;
        state.currentUser.password = msg.password;
        state.currentUser.isAdmin = !!msg.isAdmin;
        try { localStorage.setItem(LCA.STORAGE_KEY, JSON.stringify(state.currentUser)); } catch (_) {}
        if (el.userNameEl) el.userNameEl.textContent = msg.username;
        if (el.userInitialEl) el.userInitialEl.textContent = msg.username.charAt(0).toUpperCase();
        document.body.classList.toggle('is-admin', !!msg.isAdmin);
        if (msg.oldName !== msg.username) utils.showToast('Your username is now ' + msg.username + '.');
        if (window.updateModMenuUI) window.updateModMenuUI(state.currentRoom, state.currentUser);
        utils.safeSend({ type: 'get_users' });
      }
    }
    else if (msg.type === 'admin_bypass_state') {
      state.modBypassActive = !!msg.state;
      if (el.modRemoveAdminPassword) {
        el.modRemoveAdminPassword.classList.toggle('active', state.modBypassActive);
        el.modRemoveAdminPassword.setAttribute('aria-checked', state.modBypassActive ? 'true' : 'false');
      }
      const lbl = document.getElementById('adminBypassLabel');
      if (lbl) {
        lbl.textContent = state.modBypassActive ? 'ON' : 'OFF';
        lbl.classList.toggle('locked', state.modBypassActive);
        lbl.classList.toggle('unlocked', !state.modBypassActive);
      }
    }
    else if (msg.type === 'admin_export_data') {
      try {
        const json = JSON.stringify(msg.data, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'chess-arena-data-' + new Date().toISOString().slice(0, 10) + '.json';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        const n = msg.data && msg.data.users ? Object.keys(msg.data.users).length : 0;
        if (render.setDataStatus) render.setDataStatus('Exported ' + n + ' user(s).', 'ok');
        utils.showToast('Data exported.');
      } catch (e) {
        if (render.setDataStatus) render.setDataStatus('Export failed.', 'err');
      }
    }
    else if (msg.type === 'admin_import_result') {
      const r = msg.result || {};
      if (r.ok) {
        let t = 'Import done: ' + r.added + ' added, ' + r.updated + ' updated' + (r.skipped ? ', ' + r.skipped + ' skipped (' + (r.skippedNames || []).join(', ') + ')' : '') + '.';
        if (render.setDataStatus) render.setDataStatus(t, 'ok');
        utils.showToast('Import complete.');
        utils.safeSend({ type: 'get_users' });
      } else {
        if (render.setDataStatus) render.setDataStatus('Import failed: ' + (r.error || 'unknown error'), 'err');
        utils.showToast('Import failed.', true);
      }
    }
    else if (msg.type === 'player_disconnected') {
      utils.showToast(`${msg.username} disconnected. Waiting 30s for reconnect...`, true);
    }
    else if (msg.type === 'player_reconnected') {
      utils.showToast(`${msg.username} reconnected.`);
    }
        else if (msg.type === 'user_lock_confirmed') {
      if (state.currentProfileData && state.currentProfileData.username === msg.targetUser) {
        state.currentProfileData.isLocked = msg.isLocked;
        render.updateLockUI(msg.isLocked);
      }
    }
  };

})();