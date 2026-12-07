/* ============================================
   public/js/app-events.js
   ============================================ */

(function () {
  'use strict';

  const LCA = window.LCA;
  if (!LCA) throw new Error('app-events.js requires app-core.js to be loaded first');

  const events = LCA.events = {};
  const S = LCA.state;
  const U = LCA.utils;
  const safeSend = U.safeSend;
  const $ = (id) => document.getElementById(id);
  const safeBind = U.safeBind;

  events.handleSquareClick = function (x, y, gameState) {
    if (!S.currentUser) return;
    if (S.currentUser.isGuest) return;
    if (gameState.status !== 'playing' || S.isProcessingMove) return;
    if (S.currentUser.username === 'Guest') return;
    if (S.promotionResolver) return;

    if (window.broadcastLiveSelection) window.broadcastLiveSelection(x, y);

    const myColor = U.getMyColor();
    if (myColor !== gameState.turn) return;

    if (S.selectedSquare) {
      const from = S.selectedSquare;
      const to = [x, y];
      const isValid = gameState.legalMoves.some(m =>
        m.from[0] === from[0] && m.from[1] === from[1] &&
        m.to[0] === to[0] && m.to[1] === to[1]
      );

      if (isValid) {
        S.isProcessingMove = true;
        const isPromotion =
          gameState.board[from[1]][from[0]] === myColor + 'p' &&
          (to[1] === 0 || to[1] === 7);

        const finalizeMove = (promo) => {
          safeSend({ type: 'move', from, to, promotion: promo });
          S.selectedSquare = null;
          LCA.render.clearHighlights();
        };

        if (isPromotion) {
          S.promotionResolver = (choice) => {
            if (!choice) {
              S.isProcessingMove = false;
              S.selectedSquare = null;
              LCA.render.clearHighlights();
              return;
            }
            finalizeMove(choice);
          };
          const modal = $('promotionModal');
          if (modal) modal.classList.remove('hidden');
        } else {
          finalizeMove(null);
        }
      } else {
        const piece = gameState.board[y][x];
        if (piece && piece[0] === myColor) {
          S.selectedSquare = [x, y];
          LCA.render.showHighlights(x, y, gameState);
        } else {
          S.selectedSquare = null;
          LCA.render.clearHighlights();
        }
      }
    } else {
      const piece = gameState.board[y][x];
      if (piece && piece[0] === myColor) {
        S.selectedSquare = [x, y];
        LCA.render.showHighlights(x, y, gameState);
      }
    }
  };

  function applySelectionToggleState(isOn) {
    const icon = LCA.el.playerSelectionIcon;
    const text = LCA.el.playerSelectionText;
    if (isOn) {
      if (icon) icon.classList.remove('off');
      if (text) text.textContent = 'ON';
    } else {
      if (icon) icon.classList.add('off');
      if (text) text.textContent = 'OFF';
    }
  }

  function sendTypingPing() {
    if (!S.currentRoom) return;
    if (!S.currentUser) return;
    if (S.currentUser.isGuest) return;
    const now = Date.now();
    if (now - S.lastTypingSentAt < 2000) return;
    S.lastTypingSentAt = now;
    safeSend({ type: 'chat_typing' });
  }

  function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        U.showToast('Code copied!');
      }).catch(() => {
        U.showToast('Could not copy.', true);
      });
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); U.showToast('Code copied!'); }
      catch (_) { U.showToast('Could not copy.', true); }
      document.body.removeChild(ta);
    }
  }

  function sendSpectatorReaction(emote) {
    if (!S.currentUser) return;
    if (S.currentUser.isGuest) {
      U.showToast('Guests cannot send emotes.', true);
      return;
    }
    const now = Date.now();
    if (now - S.lastReactionAt < 3000) {
      U.showToast('Wait a moment before reacting again.', true);
      return;
    }
    S.lastReactionAt = now;
    safeSend({ type: 'send_emote', emote });
  }

  events.bindAll = function () {
    document.querySelectorAll('.filter-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        e.target.classList.add('active');
        S.currentFilter = e.target.dataset.filter;
        LCA.render.renderRooms(S.latestRooms);
      });
    });

    safeBind('refreshUsersBtn', 'click', () => {
  if (S.refreshInFlight) return;
  S.refreshInFlight = true;
  if (LCA.el.refreshUsersBtn) LCA.el.refreshUsersBtn.classList.add('loading');

  const ok = safeSend({ type: 'get_users' });
  if (!ok) {
    // Socket wasn't ready — clear spinner immediately so the button isn't stuck
    S.refreshInFlight = false;
    if (LCA.el.refreshUsersBtn) LCA.el.refreshUsersBtn.classList.remove('loading');
    return;
  }

  // Safety net: clear spinner after 5s even if server never replies
  setTimeout(() => {
    if (S.refreshInFlight) {
      S.refreshInFlight = false;
      if (LCA.el.refreshUsersBtn) LCA.el.refreshUsersBtn.classList.remove('loading');
    }
  }, 5000);
});
   safeBind('addUserBtn', 'click', () => {
  const modal = document.getElementById('addUserModal');
  if (modal) {
    // Ilipat ang modal sa labas ng lobby para hindi matakpan
    document.body.appendChild(modal);
    // Force na ipakita
    modal.classList.remove('hidden');
    modal.style.display = 'flex';
    modal.style.zIndex = '999999';
  }
  
  if (LCA.el.newUsernameInput) LCA.el.newUsernameInput.value = '';
  
  if (!safeSend({ type: 'suggest_username' })) {
    if (LCA.el.newUsernameInput) LCA.el.newUsernameInput.value = 'User ' + Math.floor(Math.random() * 1000);
  }
});
safeBind('createUserBtn', 'click', () => {
      const uname = LCA.el.newUsernameInput ? LCA.el.newUsernameInput.value.trim() : '';
      if (uname.length < 2) {
        U.showToast('Username must be at least 2 characters.', true);
        return;
      }
      safeSend({ type: 'register_user', username: uname });
    });

  safeBind('cancelUserBtn', 'click', () => {
  const modal = document.getElementById('addUserModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
});
safeBind('cancelCreateBtn', 'click', () => {
  if (LCA.el.createRoomModal) LCA.el.createRoomModal.classList.add('hidden');
});

safeBind('acceptLoginNotifBtn', 'click', () => {
  document.getElementById('loginApprovalNotif').classList.add('hidden');
  if (S.loginApprovalTimeout) clearInterval(S.loginApprovalTimeout);
  if (S.pendingLoginRequest) {
    safeSend({ type: 'respond_login_request', accept: true, targetUsername: S.pendingLoginRequest.username, waitingSocketId: S.pendingLoginRequest.newSocketId });
  }
  S.pendingLoginRequest = null;
  localStorage.removeItem(LCA.STORAGE_KEY);
  S.currentUser = null;
  if (S.socket) S.socket.close();
  U.showScreen('screen-login');
});

safeBind('declineLoginNotifBtn', 'click', () => {
  document.getElementById('loginApprovalNotif').classList.add('hidden');
  if (S.loginApprovalTimeout) clearInterval(S.loginApprovalTimeout);
  if (S.pendingLoginRequest) {
    safeSend({ type: 'respond_login_request', accept: false, waitingSocketId: S.pendingLoginRequest.newSocketId });
  }
  S.pendingLoginRequest = null;
});
    

   safeBind('guestLoginBtn', 'click', () => {const btn = document.getElementById('guestLoginBtn');
  if (btn && btn.disabled) return;

  if (btn) {
    btn.dataset._origText = btn.textContent;
    btn.textContent = '⏳ Logging in...';
    btn.disabled = true;
  }

  const ok = safeSend({ type: 'guest_login' });
  if (!ok && btn) {
    btn.textContent = btn.dataset._origText || '👤 Play as Guest (spectate only)';
    btn.disabled = false;
    return;
  }

  // Auto-revert if still on login screen after 3s
  setTimeout(() => {
    const loginScreen = document.getElementById('screen-login');
    if (btn && loginScreen && loginScreen.classList.contains('active')) {
      btn.textContent = btn.dataset._origText || '👤 Play as Guest (spectate only)';
      btn.disabled = false;
    }
  }, 2000);
});
   safeBind('confirmLoginBtn', 'click', () => {
  const pass = LCA.el.loginPasswordInput ? LCA.el.loginPasswordInput.value : '';
  const ok = safeSend({ type: 'login', username: S.pendingLoginUsername, password: pass });
  if (ok) {
    if (LCA.el.loginPasswordInput) LCA.el.loginPasswordInput.value = '';
    if (LCA.el.loginPasswordArea) LCA.el.loginPasswordArea.classList.add('hidden');
  }
  // On failure (socket not ready), keep the area open so the user can retry
});
    document.querySelectorAll('#promotionModal .promotion-choice').forEach(btn => {
      btn.addEventListener('click', () => {
        const choice = btn.dataset.piece;
        const modal = $('promotionModal');
        if (modal) modal.classList.add('hidden');
        if (S.promotionResolver) {
          const r = S.promotionResolver;
          S.promotionResolver = null;
          r(choice);
        }
      });
    });

    safeBind('promotionModal', 'click', (e) => {
      if (e.target && e.target.id === 'promotionModal') {
        const modal = $('promotionModal');
        if (modal) modal.classList.add('hidden');
        if (S.promotionResolver) {
          const r = S.promotionResolver;
          S.promotionResolver = null;
          r('q');
        }
      }
    });

    safeBind('flipBoardBtn', 'click', () => {
      const myColor = U.getMyColor();
      let currentFlip;
      if (S.boardFlipMode === 'flipped') currentFlip = true;
      else if (S.boardFlipMode === 'normal') currentFlip = false;
      else currentFlip = (myColor === 'b');
      S.boardFlipMode = currentFlip ? 'normal' : 'flipped';
      if (S.currentRoom) LCA.render.updateRoomUI(S.currentRoom);
    });

    safeBind('themeToggleBtn', 'click', () => {
      if (window.cycleBoardTheme) window.cycleBoardTheme();
      if (LCA.el.settingsBoardTheme && window.getBoardTheme) {
        LCA.el.settingsBoardTheme.value = window.getBoardTheme();
      }
    });
    safeBind('tttThemeToggleBtn', 'click', () => {
      if (window.cycleBoardTheme) window.cycleBoardTheme();
      if (LCA.el.settingsBoardTheme && window.getBoardTheme) {
        LCA.el.settingsBoardTheme.value = window.getBoardTheme();
      }
    });

    safeBind('joinByCodeBtn', 'click', () => {
      const code = prompt('Enter room code (e.g., A1B2C3):');
      if (!code) return;
      const trimmed = code.trim().toUpperCase();
      if (trimmed.length < 4) {
        U.showToast('Code must be at least 4 characters.', true);
        return;
      }
      safeSend({ type: 'find_room_by_code', code: trimmed });
    });

    safeBind('copyInviteCodeBtn', 'click', () => {
      const t = LCA.el.roomInviteCodeText ? LCA.el.roomInviteCodeText.textContent : '';
      if (t && t !== '------') copyToClipboard(t);
    });
    safeBind('c4ThemeToggleBtn', 'click', () => {
      if (window.cycleBoardTheme) window.cycleBoardTheme();
    });
    safeBind('c4CopyInviteCodeBtn', 'click', () => {
      const t = LCA.el.c4RoomInviteCodeText ? LCA.el.c4RoomInviteCodeText.textContent : '';
      if (t && t !== '------') copyToClipboard(t);
    });
    safeBind('tttCopyInviteCodeBtn', 'click', () => {
      const t = LCA.el.tttRoomInviteCodeText ? LCA.el.tttRoomInviteCodeText.textContent : '';
      if (t && t !== '------') copyToClipboard(t);
    });

// FLAPPY ROOM EVENTS
safeBind('flappyStartBtn', 'click', () => {
  if (window.FlappyBird) FlappyBird.startSolo();
});
safeBind('flappyLeaveRoomBtn', 'click', () => {
  safeSend({ type: 'leave_room' });
});
safeBind('flappyDeleteRoomBtn', 'click', () => {
  safeSend({ type: 'delete_room' });
});
safeBind('flappyRestartBtn', 'click', () => {
  if (window.FlappyBird) FlappyBird.startSolo();
});
safeBind('flappyLeaderboardBtn', 'click', () => {
  if (window.FlappyBird) {
    FlappyBird.refreshLeaderboard();
    const m = document.getElementById('flappyLeaderboardModal');
    if (m) m.classList.remove('hidden');
  }
});

    if (LCA.el.soundToggle) {
      const initial = window.getSoundEnabled ? window.getSoundEnabled() : true;
      LCA.el.soundToggle.classList.toggle('active', initial);
      LCA.el.soundToggle.addEventListener('click', () => {
        const cur = window.getSoundEnabled ? window.getSoundEnabled() : true;
        const next = !cur;
        if (window.setSoundEnabled) window.setSoundEnabled(next);
        LCA.el.soundToggle.classList.toggle('active', next);
        if (next && window.playSoundChat) window.playSoundChat();
      });
    }

    document.querySelectorAll('.spectator-reactions .reaction-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const emote = btn.dataset.emote;
        if (emote) sendSpectatorReaction(emote);
      });
    });

    safeBind('profileChip', 'click', () => {
      if (LCA.el.profileDropdown) LCA.el.profileDropdown.classList.toggle('hidden');
    });

    document.addEventListener('click', (e) => {
      const chip = LCA.el.profileChip;
      const dd = LCA.el.profileDropdown;
      if (chip && dd && !chip.contains(e.target) && !dd.contains(e.target)) {
        dd.classList.add('hidden');
      }
    });

    safeBind('settingsBtn', 'click', () => {
      if (LCA.el.profileDropdown) LCA.el.profileDropdown.classList.add('hidden');
      if (!S.currentUser) return;
      if (S.currentUser.isGuest) {
        U.showToast('Guests cannot access settings.', true);
        return;
      }
      // Fields start READ-ONLY; tap the pencil to edit
      if (window.LCAFolds) {
        LCAFolds.resetField('settingsUsername', S.currentUser.username);
        LCAFolds.resetField('settingsPassword', '');
      }
      if (LCA.el.settingsBoardTheme && window.getBoardTheme) {
        LCA.el.settingsBoardTheme.value = window.getBoardTheme();
      }
      const isAdmin = LCA.isAdmin();
      if (S.socket) S.socket.send(JSON.stringify({ type: 'get_users' }));
      if (LCA.el.adminSection) LCA.el.adminSection.classList.toggle('hidden', !isAdmin);
      // Non-admin sees "Other Users"; admin has User Management instead
      const other = document.getElementById('foldOtherUsers');
      if (other) other.classList.toggle('hidden', isAdmin);
      if (isAdmin && LCA.el.settingsMasterKey) LCA.el.settingsMasterKey.value = '';   // never prefilled
      if (isAdmin) U.safeSend({ type: 'get_admin_bypass' });
      if (!isAdmin) LCA.render.renderOtherUsers(S.latestUsers);
      else LCA.render.renderAdminUserList(S.latestUsers);
      // NOTE: open/closed state of the ">" sections is kept as the user left it
      if (LCA.el.settingsModal) LCA.el.settingsModal.classList.remove('hidden');
    });

    safeBind('saveSettingsBtn', 'click', () => {
      if (!S.currentUser) return;
      if (LCA.el.settingsBoardTheme && window.setBoardTheme) {
        window.setBoardTheme(LCA.el.settingsBoardTheme.value);
      }
      const newName = LCA.el.settingsUsername ? LCA.el.settingsUsername.value.trim() : '';
      const updates = {};
      if (newName && newName !== S.currentUser.username) updates.newUsername = newName;
      const pw = LCA.el.settingsPassword ? LCA.el.settingsPassword.value : '';
      if (pw) updates.password = pw;
      if (LCA.el.adminSection && !LCA.el.adminSection.classList.contains('hidden') && LCA.el.settingsMasterKey) {
        const mk = LCA.el.settingsMasterKey.value;
        if (mk) updates.masterKey = mk;     // blank = keep current
      }
      if (Object.keys(updates).length === 0) {
        U.showToast('No changes to save.');
        if (LCA.el.settingsModal) LCA.el.settingsModal.classList.add('hidden');
        return;
      }
      safeSend({ type: 'update_settings', data: updates });
      if (LCA.el.settingsModal) LCA.el.settingsModal.classList.add('hidden');
    });

    safeBind('closeSettingsBtn', 'click', () => {
      if (LCA.el.settingsBoardTheme && window.setBoardTheme) {
        window.setBoardTheme(LCA.el.settingsBoardTheme.value);
      }
      if (LCA.el.settingsModal) LCA.el.settingsModal.classList.add('hidden');
    });

    safeBind('settingsBoardTheme', 'change', () => {
      if (window.setBoardTheme) window.setBoardTheme(LCA.el.settingsBoardTheme.value);
    });

    safeBind('userManagementToggle', 'click', () => {
      const sec = LCA.el.userManagementSection;
      const arrow = LCA.el.userManagementArrow;
      if (!sec || !arrow) return;
      if (sec.classList.contains('collapsed')) {
        sec.classList.remove('collapsed');
        arrow.classList.add('expanded');
      } else {
        sec.classList.add('collapsed');
        arrow.classList.remove('expanded');
      }
    });

    safeBind('logoutBtn', 'click', () => {
      localStorage.removeItem(LCA.STORAGE_KEY);
      S.currentUser = null;
      U.clearTypingIndicators();
      U.applyGuestMode(false);
      if (S.socket) S.socket.close();
      U.showScreen('screen-login');
      if (LCA.el.logBtn) LCA.el.logBtn.classList.add('hidden');
    });

    safeBind('forceLoginAcceptBtn', 'click', () => {
      if (LCA.el.forceLoginModal) LCA.el.forceLoginModal.classList.add('hidden');
      safeSend({ type: 'force_login', username: S.pendingLoginUsername });
    });
    safeBind('forceLoginCancelBtn', 'click', () => {
      if (LCA.el.forceLoginModal) LCA.el.forceLoginModal.classList.add('hidden');
    });

    safeBind('acceptLoginReqBtn', 'click', () => {
      if (LCA.el.loginApprovalModal) LCA.el.loginApprovalModal.classList.add('hidden');
      if (S.pendingLoginRequest) {
        safeSend({ type: 'respond_login_request', accept: true, targetUsername: S.pendingLoginRequest.username, waitingSocketId: S.pendingLoginRequest.newSocketId });
      }
      S.pendingLoginRequest = null;
    });
    safeBind('denyLoginReqBtn', 'click', () => {
      if (LCA.el.loginApprovalModal) LCA.el.loginApprovalModal.classList.add('hidden');
      if (S.pendingLoginRequest) {
        safeSend({ type: 'respond_login_request', accept: false, waitingSocketId: S.pendingLoginRequest.newSocketId });
      }
      S.pendingLoginRequest = null;
    });

    safeBind('submitMasterKeyBtn', 'click', () => {
      const key = LCA.el.masterKeyInput ? LCA.el.masterKeyInput.value : '';
      if (LCA.el.masterKeyModal) LCA.el.masterKeyModal.classList.add('hidden');
      const payload = { type: 'master_login', username: S.masterKeyTargetUser, masterKey: key };
      if (S.currentUser && !S.currentUser.isGuest) {
        LCA.ws.switchAccount(payload);   // logged in already: switch accounts, restore on failure
      } else {
        safeSend(payload);
      }
      if (LCA.el.masterKeyInput) LCA.el.masterKeyInput.value = '';
    });
    safeBind('masterKeyInput', 'keydown', (e) => {
      if (e.key === 'Enter') { const b = $('submitMasterKeyBtn'); if (b) b.click(); }
    });

    safeBind('switchPasswordSubmitBtn', 'click', () => {
      const input = $('switchPasswordInput');
      const pass = input ? input.value : '';
      const modal = $('switchPasswordModal');
      if (modal) modal.classList.add('hidden');
      if (input) input.value = '';
      if (!S.switchTargetUser) return;
      LCA.ws.switchAccount({ type: 'login', username: S.switchTargetUser, password: pass });
    });
    safeBind('switchPasswordCancelBtn', 'click', () => {
      const modal = $('switchPasswordModal');
      if (modal) modal.classList.add('hidden');
    });
    safeBind('switchPasswordInput', 'keydown', (e) => {
      if (e.key === 'Enter') { const b = $('switchPasswordSubmitBtn'); if (b) b.click(); }
    });
    safeBind('cancelMasterKeyBtn', 'click', () => {
      if (LCA.el.masterKeyModal) LCA.el.masterKeyModal.classList.add('hidden');
    });

    safeBind('createRoomBtn', 'click', () => {
      if (S.currentUser && S.currentUser.isGuest) {
        U.showToast('Guests cannot create rooms.', true);
        return;
      }
      if (LCA.el.newRoomNameInput) LCA.el.newRoomNameInput.value = '';
      const aiToggle = document.getElementById('createRoomAIToggle');
      if (aiToggle) aiToggle.classList.remove('active');
      if (LCA.el.createRoomModal) LCA.el.createRoomModal.classList.remove('hidden');
    });

    safeBind('createRoomAIToggle', 'click', (e) => {
      const toggle = e.target.closest('.toggle-switch');
      if (toggle) toggle.classList.toggle('active');
    });

    document.querySelectorAll('#createRoomModal .game-card').forEach(card => {
      card.addEventListener('click', () => {
        if (!S.currentUser) return;
        const gameType = card.getAttribute('data-game');
        if (!gameType) return;
        const name = LCA.el.newRoomNameInput ? LCA.el.newRoomNameInput.value.trim() : '';
        const finalName = name || `${S.currentUser.username}'s Room`;

      if (gameType === 'flappy') {
  if (S.currentUser.isGuest) {
    U.showToast('Guests cannot create races.', true);
    return;
  }
  safeSend({ type: 'create_room', name: finalName, gameType: 'flappy' });
  if (LCA.el.createRoomModal) LCA.el.createRoomModal.classList.add('hidden');
  return;
}

        const aiToggle = document.getElementById('createRoomAIToggle');
        const enableAI = aiToggle && aiToggle.classList.contains('active');
        safeSend({ type: 'create_room', name: finalName, gameType, enableAI });
        if (LCA.el.createRoomModal) LCA.el.createRoomModal.classList.add('hidden');
      });
    });

 // AI TOGGLE PARA SA CHESS
safeBind('hostAIToggleContainer', 'click', (e) => {
  if (!S.currentUser || !S.currentRoom || S.currentRoom.hostName !== S.currentUser.username) return;
  
  const toggleEl = document.getElementById('hostAIToggle');
  if (!toggleEl) return;

  // Kunin ang state at baliktarin
  const newState = !toggleEl.classList.contains('active');
  
  // Force UI update AGAD-AGAD
  toggleEl.classList.toggle('active', newState);
  
  // Ipadala sa server
  safeSend({ type: 'toggle_ai', state: newState });
});

// AI TOGGLE PARA SA CONNECT FOUR
safeBind('hostAIToggleContainerC4', 'click', () => {
  if (!S.currentUser || !S.currentRoom || S.currentRoom.hostName !== S.currentUser.username) return;
  const toggleEl = document.getElementById('hostAIToggleC4');
  if (!toggleEl) return;
  const newState = !toggleEl.classList.contains('active');
  toggleEl.classList.toggle('active', newState);
  safeSend({ type: 'toggle_ai', state: newState });
});

// AI TOGGLE PARA SA TIC-TAC-TOE
safeBind('hostAIToggleContainerTtt', 'click', (e) => {
  if (!S.currentUser || !S.currentRoom || S.currentRoom.hostName !== S.currentUser.username) return;
  
  const toggleEl = document.getElementById('hostAIToggleTtt');
  if (!toggleEl) return;

  const newState = !toggleEl.classList.contains('active');
  
  // Force UI update AGAD-AGAD
  toggleEl.classList.toggle('active', newState);
  
  // Ipadala sa server
  safeSend({ type: 'toggle_ai', state: newState });
});
safeBind('joinBtn1', 'click', () => {
  if (LCA.el.joinColorModal) LCA.el.joinColorModal.classList.add('hidden');

  // SKYBOUND: server auto-seats racer on join_room (BUG E server fix)
  if (S.pendingRoomGameType === 'skybound') {
    safeSend({ type: 'join_room', roomId: S.pendingRoomId, color: 's' });
    return;
  }

  // FLAPPY: shouldn't reach here — no race button shown
  if (S.pendingRoomGameType === 'flappy') return;

  const color = LCA.el.joinBtn1.getAttribute('data-color');
  safeSend({ type: 'join_room', roomId: S.pendingRoomId, color });
});
safeBind('joinBtn2', 'click', () => {
  if (LCA.el.joinColorModal) LCA.el.joinColorModal.classList.add('hidden');
  if (S.pendingRoomGameType === 'flappy') {
    safeSend({ type: 'join_room', roomId: S.pendingRoomId, color: 's' });
    return;
  }
  const color = LCA.el.joinBtn2.getAttribute('data-color');
  safeSend({ type: 'join_room', roomId: S.pendingRoomId, color });
});

safeBind('joinSpectateBtn', 'click', () => {
  if (LCA.el.joinColorModal) LCA.el.joinColorModal.classList.add('hidden');
  if (S.pendingRoomGameType === 'flappy') {
    safeSend({ type: 'join_room', roomId: S.pendingRoomId, color: 's' });
    return;
  }
  safeSend({ type: 'join_room', roomId: S.pendingRoomId, color: 's' });
});
    safeBind('cancelJoinBtn', 'click', () => {
      if (LCA.el.joinColorModal) LCA.el.joinColorModal.classList.add('hidden');
    });

    safeBind('leaveRoomBtn', 'click', () => {
      if (window.clearLiveSelectionBroadcast) window.clearLiveSelectionBroadcast();
      safeSend({ type: 'leave_room' });
    });
    safeBind('c4LeaveRoomBtn', 'click', () => {
      if (window.clearLiveSelectionBroadcast) window.clearLiveSelectionBroadcast();
      safeSend({ type: 'leave_room' });
    });
    safeBind('c4DeleteRoomBtn', 'click', () => safeSend({ type: 'delete_room' }));
    safeBind('c4ResetGameBtn', 'click', () => safeSend({ type: 'reset_game' }));
    safeBind('c4UndoBtn', 'click', () => safeSend({ type: 'request_undo' }));
    safeBind('tttLeaveRoomBtn', 'click', () => {
      if (window.clearLiveSelectionBroadcast) window.clearLiveSelectionBroadcast();
      safeSend({ type: 'leave_room' });
    });

    safeBind('deleteRoomBtn', 'click', () => safeSend({ type: 'delete_room' }));
    safeBind('tttDeleteRoomBtn', 'click', () => safeSend({ type: 'delete_room' }));
    safeBind('resetGameBtn', 'click', () => safeSend({ type: 'reset_game' }));
    safeBind('tttResetGameBtn', 'click', () => safeSend({ type: 'reset_game' }));
    safeBind('undoBtn', 'click', () => safeSend({ type: 'request_undo' }));
    safeBind('tttUndoBtn', 'click', () => safeSend({ type: 'request_undo' }));
    safeBind('drawBtn', 'click', () => safeSend({ type: 'offer_draw' }));
    safeBind('resignBtn', 'click', () => safeSend({ type: 'resign' }));

    safeBind('acceptRestartBtn', 'click', () => {
      if (LCA.el.restartNotification) LCA.el.restartNotification.classList.add('hidden');
      safeSend({ type: 'respond_restart', accept: true });
    });
    safeBind('declineRestartBtn', 'click', () => {
      if (LCA.el.restartNotification) LCA.el.restartNotification.classList.add('hidden');
      safeSend({ type: 'respond_restart', accept: false });
    });
    safeBind('acceptUndoBtn', 'click', () => {
      if (LCA.el.undoNotification) LCA.el.undoNotification.classList.add('hidden');
      safeSend({ type: 'respond_undo', accept: true });
    });
    safeBind('declineUndoBtn', 'click', () => {
      if (LCA.el.undoNotification) LCA.el.undoNotification.classList.add('hidden');
      safeSend({ type: 'respond_undo', accept: false });
    });
    safeBind('acceptDrawBtn', 'click', () => {
      if (LCA.el.drawModal) LCA.el.drawModal.classList.add('hidden');
      safeSend({ type: 'respond_draw', accept: true });
    });
    safeBind('declineDrawBtn', 'click', () => {
      if (LCA.el.drawModal) LCA.el.drawModal.classList.add('hidden');
      safeSend({ type: 'respond_draw', accept: false });
    });

    safeBind('chatSendBtn', 'click', () => {
      const text = LCA.el.chatInput ? LCA.el.chatInput.value.trim() : '';
      if (!text) return;
      if (LCA.el.globalChatToggle && LCA.el.globalChatToggle.checked) {
        safeSend({ type: 'admin_global_chat', text });
      } else {
        safeSend({ type: 'chat', text });
      }
      if (LCA.el.chatInput) LCA.el.chatInput.value = '';
    });

    safeBind('chatToggleBtn', 'click', () => {
      const cd = LCA.el.chatDrawer;
      if (!cd) return;
      cd.classList.toggle('open');
      if (cd.classList.contains('open')) {
        S.unreadCount = 0;
        if (LCA.el.chatBadge) LCA.el.chatBadge.classList.add('hidden');
      }
    });

    safeBind('chatCloseBtn', 'click', () => {
      if (LCA.el.chatDrawer) LCA.el.chatDrawer.classList.remove('open');
    });

    safeBind('chatInput', 'keydown', (e) => {
      if (e.key === 'Enter') {
        const btn = $('chatSendBtn');
        if (btn) btn.click();
        return;
      }
      if (e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        sendTypingPing();
      }
    });

 if (LCA.el.playerSelectionToggle && LCA.el.playerSelectionIcon) {
  const updateToggleUI = () => {
    let isOn = true;
    if (S.currentRoom && S.currentUser) {
      const myColor = U.getMyColor();
      if (myColor === 'w') isOn = S.currentRoom.showIndicatorsWhite !== false;
      else if (myColor === 'b') isOn = S.currentRoom.showIndicatorsBlack !== false;
    }
    applySelectionToggleState(isOn);
  };

  updateToggleUI();

  LCA.el.playerSelectionToggle.addEventListener('click', () => {
    if (S.currentRoom && S.currentUser) {
      const myColor = U.getMyColor();
      let nextState = false;

      if (myColor === 'w') {
        nextState = !(S.currentRoom.showIndicatorsWhite !== false);
        safeSend({ type: 'toggle_selection_indicator', state: nextState });
      } else if (myColor === 'b') {
        nextState = !(S.currentRoom.showIndicatorsBlack !== false);
        safeSend({ type: 'toggle_selection_indicator', state: nextState });
      } else {
        return; // Spectators can't toggle
      }
      
      // Optimistic UI update (para hindi mag-hintay sa server)
      applySelectionToggleState(nextState);
    }
  });
}
    safeBind('userProfileCloseBtn', 'click', () => {
      if (LCA.el.userProfileModal) LCA.el.userProfileModal.classList.add('hidden');
    });

    safeBind('userProfileDetailsToggle', 'click', () => {
      const details = LCA.el.userProfileDetails;
      if (!details) return;
      LCA.render.setProfileDetailsOpen(details.classList.contains('collapsed'));
    });

    const toggleLock = () => {
      if (!LCA.isAdmin()) return;
      if (!S.currentProfileData) return;
      const next = !S.currentProfileData.isLocked;
      safeSend({ type: 'admin_set_lock', targetUser: S.currentProfileData.username, isLocked: next });
    };
    safeBind('profileLockToggle', 'click', toggleLock);
    const lockEl = document.getElementById('profileLockToggle');
    if (lockEl) lockEl.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggleLock(); }
    });

    safeBind('userProfileRenameBtn', 'click', () => {
      if (!LCA.isAdmin()) return;
      if (!S.currentProfileData) return;
      const input = LCA.el.userProfileRenameInput;
      const newName = input ? input.value.trim() : '';
      if (!newName) { U.showToast('Enter a new username.', true); return; }
      if (newName === S.currentProfileData.username) { U.showToast('Same as current username.', true); return; }
      safeSend({ type: 'admin_action', action: 'rename_user', targetUser: S.currentProfileData.username, newName });
      if (LCA.el.userProfileModal) LCA.el.userProfileModal.classList.add('hidden');
    });

    // ---- Password: show/hide + strength ----
    const pwInput = document.getElementById('userProfilePasswordInput');
    if (pwInput) pwInput.addEventListener('input', () => LCA.render.updatePasswordStrength());
    safeBind('userProfilePwEye', 'click', () => {
      const input = LCA.el.userProfilePasswordInput;
      const eye = document.getElementById('userProfilePwEye');
      if (!input || !eye) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      eye.setAttribute('aria-pressed', show ? 'true' : 'false');
      eye.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      document.getElementById('pwEyeOpen').classList.toggle('hidden', show);
      document.getElementById('pwEyeOff').classList.toggle('hidden', !show);
    });

    safeBind('userProfilePasswordBtn', 'click', () => {
      if (!LCA.isAdmin()) return;
      if (!S.currentProfileData) return;
      const input = LCA.el.userProfilePasswordInput;
      const pw = input ? input.value : '';
      if (!pw) { U.showToast('Enter a new password.', true); return; }
      safeSend({ type: 'admin_reset_password', targetUser: S.currentProfileData.username, newPassword: pw });
      LCA.render.resetPasswordField();
    });

    // ---- Delete account: confirmation modal (type username) ----
    const delModal = document.getElementById('deleteUserModal');
    const delInput = document.getElementById('deleteUserConfirmInput');
    const delBtn = document.getElementById('deleteUserConfirmBtn');
    const closeDel = () => { if (delModal) delModal.classList.add('hidden'); if (delInput) delInput.value = ''; if (delBtn) delBtn.disabled = true; };
    const matches = () => !!(S.currentProfileData && delInput &&
      delInput.value.trim().toLowerCase() === S.currentProfileData.username.toLowerCase());

    safeBind('userProfileDeleteBtn', 'click', () => {
      if (!LCA.isAdmin()) return;
      if (!S.currentProfileData) return;
      if (S.currentProfileData.isAdmin) {
        U.showToast('Cannot delete admin.', true); return;
      }
      const t = document.getElementById('deleteUserTarget');
      if (t) t.textContent = S.currentProfileData.username;
      if (delInput) delInput.value = '';
      if (delBtn) delBtn.disabled = true;
      if (delModal) delModal.classList.remove('hidden');
      if (delInput) setTimeout(() => delInput.focus(), 60);
    });
    if (delInput) delInput.addEventListener('input', () => { if (delBtn) delBtn.disabled = !matches(); });
    if (delInput) delInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && matches() && delBtn) delBtn.click(); });
    safeBind('deleteUserCancelBtn', 'click', closeDel);
    if (delModal) delModal.addEventListener('click', (e) => { if (e.target === delModal) closeDel(); });
    safeBind('deleteUserConfirmBtn', 'click', () => {
      if (!LCA.isAdmin()) return;
      if (!S.currentProfileData || !matches()) return;
      safeSend({ type: 'admin_action', action: 'delete_user', targetUser: S.currentProfileData.username });
      closeDel();
      if (LCA.el.userProfileModal) LCA.el.userProfileModal.classList.add('hidden');
    });

    ['whiteName', 'blackName', 'tttXPlayer', 'tttOPlayer', 'c4RedPlayer', 'c4YellowPlayer'].forEach(id => {
      const nameEl = document.getElementById(id);
      if (!nameEl) return;
      nameEl.style.cursor = 'pointer';
      nameEl.title = 'Click to view profile';
      nameEl.addEventListener('click', () => {
        const name = nameEl.textContent.trim();
        if (!name || name === 'Waiting...' || name === 'Empty') return;
        if (name.indexOf('Guest ') === 0) return;
        if (!S.currentUser || name === S.currentUser.username) return;
        LCA.render.openUserProfile(name);
      });
    });

    safeBind('logBtn', 'click', () => {
      if (!LCA.isAdmin()) return;
      S.activityLogPage = 0;
      safeSend({ type: 'get_activity_logs' });
      if (LCA.el.activityLogModal) LCA.el.activityLogModal.classList.remove('hidden');
    });

    safeBind('activityLogCloseBtn', 'click', () => {
      if (LCA.el.activityLogModal) LCA.el.activityLogModal.classList.add('hidden');
    });

    safeBind('activityLogSearch', 'input', (e) => {
      S.activityLogSearch = e.target.value || '';
      S.activityLogPage = 0;
      LCA.render.renderActivityLogs();
    });

    safeBind('activityLogCategory', 'change', (e) => {
      S.activityLogCategoryFilter = e.target.value || 'all';
      S.activityLogPage = 0;
      LCA.render.renderActivityLogs();
    });

    safeBind('activityLogDate', 'change', (e) => {
      S.activityLogDateFilter = e.target.value || 'all';
      S.activityLogPage = 0;
      LCA.render.renderActivityLogs();
    });

    safeBind('activityLogPrevBtn', 'click', () => {
      if (S.activityLogPage > 0) { S.activityLogPage--; LCA.render.renderActivityLogs(); }
    });
    safeBind('activityLogNextBtn', 'click', () => {
      S.activityLogPage++;
      LCA.render.renderActivityLogs();
    });

    safeBind('activityLogExportBtn', 'click', () => {
      if (!LCA.isAdmin()) return;
      LCA.render.exportActivityLogsCSV();
    });

    const toggleBypass = () => {
      if (!LCA.isAdmin()) return;
      const next = !S.modBypassActive;
      // Don't flip the switch locally: wait for the server's confirmation (admin_bypass_state)
      safeSend({ type: 'admin_action', action: 'toggle_admin_password', state: next });
    };
    safeBind('modRemoveAdminPassword', 'click', toggleBypass);
    const byEl = document.getElementById('modRemoveAdminPassword');
    if (byEl) byEl.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggleBypass(); } });


    // ---- Admin: Data Import / Export (users list + settings) ----
    const secretsEl = document.getElementById('dataIncludeSecrets');
    const toggleSecrets = () => {
      if (!secretsEl) return;
      const on = !secretsEl.classList.contains('active');
      secretsEl.classList.toggle('active', on);
      secretsEl.setAttribute('aria-checked', on ? 'true' : 'false');
    };
    safeBind('dataIncludeSecrets', 'click', toggleSecrets);
    if (secretsEl) secretsEl.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggleSecrets(); } });

    const setDataStatus = (text, kind) => {
      const box = document.getElementById('dataImportStatus');
      if (!box) return;
      box.textContent = text || '';
      box.className = 'data-xfer-status' + (kind ? ' ' + kind : '') + (text ? '' : ' hidden');
    };
    LCA.render.setDataStatus = setDataStatus;

    safeBind('dataExportBtn', 'click', () => {
      if (!LCA.isAdmin()) return;
      const includeSecrets = !secretsEl || secretsEl.classList.contains('active');
      if (safeSend({ type: 'admin_export_data', includeSecrets })) setDataStatus('Preparing export…');
    });

    safeBind('dataImportBtn', 'click', () => {
      if (!LCA.isAdmin()) return;
      const f = document.getElementById('dataImportFile');
      if (f) { f.value = ''; f.click(); }
    });

    const fileInput = document.getElementById('dataImportFile');
    if (fileInput) fileInput.addEventListener('change', () => {
      if (!LCA.isAdmin()) return;
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      if (file.size > 20 * 1024 * 1024) { setDataStatus('File is too large (max 20 MB).', 'err'); return; }
      const reader = new FileReader();
      reader.onerror = () => setDataStatus('Could not read the file.', 'err');
      reader.onload = () => {
        let data;
        try { data = JSON.parse(String(reader.result)); }
        catch (_) { setDataStatus('That is not a valid JSON file.', 'err'); return; }
        const src = (data && typeof data.users === 'object' && data.users) ? data.users : data;
        const count = (src && typeof src === 'object' && !Array.isArray(src)) ? Object.keys(src).length : 0;
        if (!count) { setDataStatus('No users found in that file.', 'err'); return; }
        const ok = window.confirm(
          'Import ' + count + ' user(s) from "' + file.name + '"?\n\n' +
          '• Existing users will be overlaid (merged) with the file\'s data.\n' +
          '• New users will be added.\n' +
          '• Users not in the file are kept.\n\n' +
          'Tip: Export first if you want a backup.'
        );
        if (!ok) { setDataStatus('Import cancelled.'); return; }
        if (safeSend({ type: 'admin_import_data', data })) setDataStatus('Importing…');
      };
      reader.readAsText(file);
    });

    // ---- My Profile (tap your own profile to see your details) ----
    safeBind('myProfileBtn', 'click', () => {
      if (!S.currentUser || S.currentUser.isGuest) { U.showToast('Guests do not have a profile.', true); return; }
      const dd = document.getElementById('profileDropdown');
      if (dd) dd.classList.add('hidden');
      LCA.render.openUserProfile(S.currentUser.username);
    });

    // ===== FLAPPY BIRD =====
    

    

    safeBind('flappyLbCloseBtn', 'click', () => {
      const m = document.getElementById('flappyLeaderboardModal');
      if (m) m.classList.add('hidden');
    });

   safeBind('flappyStartSoloBtn', 'click', () => {
  if (window.FlappyBird) FlappyBird.startSolo();
});

safeBind('flappyGameOverExitBtn', 'click', () => {   if (window.FlappyBird) FlappyBird.close();
    });

    safeBind('flappyExitBtn', 'click', () => {
      if (window.FlappyBird) FlappyBird.close();
    });

    safeBind('flappyGhostToggle', 'click', (e) => {
      const tog = e.target.closest('.toggle-switch') || e.currentTarget;
      tog.classList.toggle('active');
      const enabled = tog.classList.contains('active');
      if (window.FlappyBird) FlappyBird.setGhostEnabled(enabled);
    });

}; // <--- IDAGDAG ITO (Isasara nito ang events.bindAll)
})(); // <--- IDAGDAG ITO (Isasara nito ang buong file)