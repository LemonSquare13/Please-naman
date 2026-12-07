(function () {
  'use strict';
  const LCA = window.LCA;
  if (!LCA) throw new Error('app-core.js missing');
  const render = LCA.render = LCA.render || {};
  const S = LCA.state;
  const U = LCA.utils;
  const esc = U.escapeHtml;

  render.renderRooms = function (rooms) {
    const el = LCA.el;
    if (!el.roomsGrid) return;
    el.roomsGrid.innerHTML = '';
    const filteredRooms = rooms.filter(r => S.currentFilter === 'all' || r.gameType === S.currentFilter);

    if (filteredRooms.length === 0) {
      el.roomsGrid.innerHTML = '<div class="empty-state">No rooms found for this filter.</div>';
      return;
    }

    const isAdmin = LCA.isAdmin();
    filteredRooms.forEach(r => {
      const card = document.createElement('div');
      card.className = 'room-card';
      const isHost = S.currentUser && r.hostName === S.currentUser.username;
      
  // FIX: Compact at malinis na Delete button (Icon lang, hindi mag-stretch)
let deleteBtnHtml = '';
if (isAdmin || isHost) {
  deleteBtnHtml = `
    <button class="btn-delete-room" data-room-id="${esc(r.id)}" style="background: rgba(239, 68, 68, 0.15); color: #ef4444; border: 1px solid #ef4444; width: 42px !important; height: 42px !important; min-width: 42px !important; max-width: 42px !important; flex: 0 0 42px !important; display: flex !important; align-items: center; justify-content: center; border-radius: 8px; cursor: pointer; padding: 0 !important; margin: 0;" title="Delete Room">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="3 6 5 6 21 6"></polyline>
        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
      </svg>
    </button>`;
}
     if (r.gameType === 'flappy' || r.gameType === 'skybound') {   card.innerHTML = `
          <div class="r-header"><span>🦅 ${esc(r.name)}</span><span class="r-time">${esc(r.raceStatus || 'lobby').toUpperCase()}</span></div>
          <div class="r-body"><span>Host: ${esc(r.hostName || '—')}</span></div>
        <div class="r-actions" style="display:flex; align-items:center; justify-content:space-between; gap:8px; width:100%;">
  <button class="btn-play" data-room-id="${esc(r.id)}" data-game-type="${esc(r.gameType)}" style="flex: 1 !important; margin: 0; height: 42px;">Join / Play</button>
  ${deleteBtnHtml}
</div>`;
      } else {
        let timeStr = '00:00';
        if (r.startTime) { const diff = Math.floor((Date.now() - r.startTime) / 1000); timeStr = `${String(Math.floor(diff / 60)).padStart(2, '0')}:${String(diff % 60).padStart(2, '0')}`; }
        const icon = r.gameType === 'tictactoe' ? '#' : (r.gameType === 'connect4' ? '🔴' : '♟');
        card.innerHTML = `
          <div class="r-header"><span>${icon} ${esc(r.name)}</span><span class="r-time">${timeStr}</span></div>
          <div class="r-body"><span>${esc(r.white || 'Empty')}</span><span class="r-vs">VS</span><span>${esc(r.black || 'Empty')}</span></div>
          <div class="r-actions" style="display:flex; align-items:center; justify-content:space-between; gap:8px; width:100%;">
  <button class="btn-play" data-room-id="${esc(r.id)}" data-game-type="${esc(r.gameType)}" style="flex: 1 !important; margin: 0; height: 42px;">Join / Play</button>
  ${deleteBtnHtml}
</div>`;
      }
      
      card.querySelector('.btn-play').addEventListener('click', () => window.openJoinModal(r.id, r.gameType));
      
      const delBtn = card.querySelector('.btn-delete-room');
      if (delBtn) {
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const roomId = e.currentTarget.getAttribute('data-room-id');
          window.safeSend({ type: 'delete_room', roomId: roomId });
        });
      }
      el.roomsGrid.appendChild(card);
    });
  };

 window.openJoinModal = function (roomId, gameType) {
  const el = LCA.el;
  S.pendingRoomId = roomId; S.pendingRoomGameType = gameType;
  const isGuest = !!(S.currentUser && S.currentUser.isGuest);

  // Reset state left over from a previous room type
  el.joinBtn1.disabled = false;
  el.joinBtn1.style.opacity = '';
  el.joinSpectateBtn.textContent = '👁 Spectate Only';

 // SOLO FLAPPY → spectate only, walang race button
if (gameType === 'flappy') {
  el.joinModalDesc.textContent = isGuest
    ? 'You are a guest — you can only spectate.'
    : 'The host is playing solo Flappy Bird. You can only watch.';
  el.joinBtn1.style.display = 'none';
  el.joinBtn1.disabled = true;
  el.joinBtn2.style.display = 'none';
  el.joinSpectateBtn.textContent = '👁 Spectate (Watch)';
  el.joinColorModal.classList.remove('hidden');
  return;
}

// SKYBOUND → Join Race + Spectate
if (gameType === 'skybound') {
  el.joinModalDesc.textContent = isGuest
    ? 'You are a guest — you can only spectate.'
    : 'Join the Skybound race with the host!';
  el.joinBtn1.textContent = '🏁 Join Race';
  el.joinBtn1.removeAttribute('data-color');
  el.joinBtn1.disabled = false;
  el.joinBtn1.style.opacity = '';
  el.joinBtn1.style.display = isGuest ? 'none' : 'block';
  el.joinBtn2.style.display = 'none';
  el.joinSpectateBtn.textContent = '👁 Spectate (Watch)';
  el.joinColorModal.classList.remove('hidden');
  return;
}

  el.joinModalDesc.textContent = 'Choose your role.';
  el.joinBtn1.style.display = isGuest ? 'none' : '';
  el.joinBtn2.style.display = isGuest ? 'none' : '';
  if (gameType === 'tictactoe') {
    el.joinBtn1.textContent = 'Play as X'; el.joinBtn1.setAttribute('data-color', 'x');
    el.joinBtn2.textContent = 'Play as O'; el.joinBtn2.setAttribute('data-color', 'o');
  } else if (gameType === 'connect4') {
    el.joinBtn1.textContent = 'Play as Red (moves first)'; el.joinBtn1.setAttribute('data-color', 'w');
    el.joinBtn2.textContent = 'Play as Yellow'; el.joinBtn2.setAttribute('data-color', 'b');
  } else {
    el.joinBtn1.textContent = 'Play as White'; el.joinBtn1.setAttribute('data-color', 'w');
    el.joinBtn2.textContent = 'Play as Black'; el.joinBtn2.setAttribute('data-color', 'b');
  }
  el.joinColorModal.classList.remove('hidden');
};
  render.updateRoomUI = function (room) {
    if (!room) {
      if (window.updateModMenuUI) window.updateModMenuUI(null, S.currentUser);
      return;
    }
    
    if (window.updateModMenuUI) window.updateModMenuUI(room, S.currentUser);

  // ⬇️ AFTER — include skybound
if (room.gameType === 'flappy' || room.gameType === 'skybound') {
  if (window.FlappyBird) FlappyBird.openRoom(room);
  return;
}
    const el = LCA.el;
    render.maybeShowWinnerBanner(room);
    if (room.gameType === 'tictactoe') render.renderTTTRoom(room);
    else if (room.gameType === 'connect4') render.renderC4Room(room);
    else render.renderChessRoom(room);
  };

  render.renderChessRoom = function (room) {
    const el = LCA.el;
    if (el.roomTitle) el.roomTitle.textContent = room.name;
    if (el.whiteNameEl) el.whiteNameEl.textContent = room.white ? room.white.name : 'Waiting...';
    if (el.blackNameEl) el.blackNameEl.textContent = room.black ? room.black.name : 'Waiting...';
    if (el.specCountEl) el.specCountEl.textContent = room.spectators.length;
    if (el.specListEl) el.specListEl.innerHTML = room.spectators.map(s => `<span>${esc(s.name)}</span>`).join('');
    
    const isAdmin = LCA.isAdmin();
    const isHost = S.currentUser && room.hostName === S.currentUser.username;
    
    if (el.deleteRoomBtn) el.deleteRoomBtn.classList.toggle('hidden', !(isAdmin || isHost));
    
    const undoBtn = document.getElementById('undoBtn');
    if (undoBtn) undoBtn.classList.toggle('hidden', !(isAdmin || isHost));

    // FIX: AI Toggle for Chess
  // FIX: AI Toggle for Chess
const hostAIToggleContainer = document.getElementById('hostAIToggleContainer');
const hostAIToggle = document.getElementById('hostAIToggle');
if (hostAIToggleContainer && hostAIToggle) {
  if (isHost) {
    hostAIToggleContainer.style.display = 'flex';
    // TAMANG CHECK: room.white.name at room.black.name ang gamit
    const isAiWhite = room.white && room.white.name === 'AI Bot';
    const isAiBlack = room.black && room.black.name === 'AI Bot';
    const aiActive = isAiWhite || isAiBlack;
    hostAIToggle.classList.toggle('active', aiActive);
  } else {
    hostAIToggleContainer.style.display = 'none';
  }
}  
// FIX: Sync Selector Indicator Toggle ng Player base sa Server State
const pSelToggle = document.getElementById('playerSelectionToggle');
const pSelIcon = document.getElementById('playerSelectionIcon');
const pSelText = document.getElementById('playerSelectionText');

if (pSelToggle && pSelIcon && pSelText) {
  const myColor = U.getMyColor();
  let isOn = true;
  
  // Kung ikaw si White, titingnan niya yung showIndicatorsWhite. Kung Black, showIndicatorsBlack.
  if (myColor === 'w') isOn = (room.showIndicatorsWhite !== false);
  else if (myColor === 'b') isOn = (room.showIndicatorsBlack !== false);
  
  // I-apply ang aktwal na state galing sa server
  if (isOn) {
    pSelIcon.classList.remove('off');
    pSelText.textContent = 'ON';
  } else {
    pSelIcon.classList.add('off');
    pSelText.textContent = 'OFF';
  }
}
    if (!room.gameState) return;
    const myColor = U.getMyColor();
    
    let isFlipped = false;
    if (S.boardFlipMode === 'flipped') isFlipped = true;
    else if (S.boardFlipMode === 'normal') isFlipped = false;
    else isFlipped = (myColor === 'b');
    
    render.renderBoard(room.gameState, isFlipped, false, room.selection);
    render.renderHistory(room.gameState.moveHistory);
    
    let statusTxt = `Turn: ${room.gameState.turn === 'w' ? 'White' : 'Black'}`;
    if (room.gameState.inCheck) {
      if (room.gameState.turn === 'w' && room.gameState.inCheck.w) statusTxt += ' (CHECK!)';
      if (room.gameState.turn === 'b' && room.gameState.inCheck.b) statusTxt += ' (CHECK!)';
    }
    if (room.gameState.status === 'checkmate') statusTxt = `Checkmate! ${room.gameState.winner === 'w' ? 'White' : 'Black'} wins.`;
    if (el.gameStatusEl) el.gameStatusEl.textContent = statusTxt;
    
    clearInterval(S.timerInterval);
    S.gameStartTime = room.startTime;
    if (S.gameStartTime && room.gameState.status === 'playing') {
      render.updateTimerDisplay();
      S.timerInterval = setInterval(render.updateTimerDisplay, 1000);
    } else if (el.gameTimerEl) {
      el.gameTimerEl.textContent = '00:00';
    }
  };

  render.renderTTTRoom = function (room) {
    const el = LCA.el;
    if (el.tttRoomTitle) el.tttRoomTitle.textContent = room.name;
    if (el.tttXPlayer) el.tttXPlayer.textContent = room.white ? room.white.name : 'Waiting...';
    if (el.tttOPlayer) el.tttOPlayer.textContent = room.black ? room.black.name : 'Waiting...';
    if (el.tttSpecCount) el.tttSpecCount.textContent = room.spectators.length;
    
    const isAdmin = LCA.isAdmin();
    const isHost = S.currentUser && room.hostName === S.currentUser.username;
    
    const tttUndoBtn = document.getElementById('tttUndoBtn');
    if (tttUndoBtn) tttUndoBtn.classList.toggle('hidden', !(isAdmin || isHost));

    // FIX: AI Toggle for Tic-Tac-Toe
// FIX: AI Toggle for Tic-Tac-Toe
const hostAIToggleContainerTtt = document.getElementById('hostAIToggleContainerTtt');
const hostAIToggleTtt = document.getElementById('hostAIToggleTtt');
if (hostAIToggleContainerTtt && hostAIToggleTtt) {
  if (isHost) {
    hostAIToggleContainerTtt.style.display = 'flex';
    // TAMANG CHECK: room.white.name at room.black.name ang gamit
    const isAiWhite = room.white && room.white.name === 'AI Bot';
    const isAiBlack = room.black && room.black.name === 'AI Bot';
    const aiActive = isAiWhite || isAiBlack;
    hostAIToggleTtt.classList.toggle('active', aiActive);
  } else {
    hostAIToggleContainerTtt.style.display = 'none';
  }
}
    if (room.tttState && window.renderTicTacToe) window.renderTicTacToe(room.tttState, U.getMyColor(), room.gameStatus);
    
    let statusTxt = '';
    if (room.gameStatus === 'waiting') statusTxt = 'Waiting for opponent...';
    else if (room.gameStatus === 'finished') statusTxt = room.winner === 'Draw' ? 'Game Over: Draw' : `Game Over: ${room.winner} Wins!`;
    else if (room.tttState) statusTxt = `Turn: ${room.tttState.turn === 'X' ? 'Player X' : 'Player O'}`;
    else statusTxt = 'Waiting...';
    if (el.tttStatus) el.tttStatus.textContent = statusTxt;
  };

  render.renderC4Room = function (room) {
    const el = LCA.el;
    if (el.c4RoomTitle) el.c4RoomTitle.textContent = room.name;
    if (el.c4RedPlayer) el.c4RedPlayer.textContent = room.white ? room.white.name : 'Waiting...';
    if (el.c4YellowPlayer) el.c4YellowPlayer.textContent = room.black ? room.black.name : 'Waiting...';
    if (el.c4SpecCount) el.c4SpecCount.textContent = room.spectators.length;

    const isAdmin = LCA.isAdmin();
    const isHost = S.currentUser && room.hostName === S.currentUser.username;

    const delBtn = document.getElementById('c4DeleteRoomBtn');
    if (delBtn) delBtn.classList.toggle('hidden', !(isAdmin || isHost));
    if (el.c4RoomInviteCode && el.c4RoomInviteCodeText) {
      const showCode = !!room.inviteCode && (isHost || isAdmin);
      el.c4RoomInviteCode.classList.toggle('hidden', !showCode);
      if (showCode) el.c4RoomInviteCodeText.textContent = room.inviteCode;
    }

    const undoBtn = document.getElementById('c4UndoBtn');
    if (undoBtn) undoBtn.classList.toggle('hidden', !(isAdmin || isHost));

    const aiBox = document.getElementById('hostAIToggleContainerC4');
    const aiToggle = document.getElementById('hostAIToggleC4');
    if (aiBox && aiToggle) {
      if (isHost) {
        aiBox.style.display = 'flex';
        const aiActive = (room.white && room.white.name === 'AI Bot') || (room.black && room.black.name === 'AI Bot');
        aiToggle.classList.toggle('active', !!aiActive);
      } else {
        aiBox.style.display = 'none';
      }
    }

    if (room.c4State && window.renderConnectFour) {
      window.renderConnectFour(room.c4State, U.getMyColor(), room.gameStatus, room.id);
    }

    let statusTxt = '';
    if (room.gameStatus === 'waiting') statusTxt = 'Waiting for opponent...';
    else if (room.gameStatus === 'finished') statusTxt = room.winner === 'Draw' ? 'Game Over: Draw' : `Game Over: ${room.winner} Wins!`;
    else if (room.c4State) statusTxt = `Turn: ${room.c4State.turn === 'R' ? 'Red' : 'Yellow'}`;
    else statusTxt = 'Waiting...';
    if (el.c4Status) el.c4Status.textContent = statusTxt;
  };

  render.renderHistory = function (history) {
    const listEl = LCA.el.historyListEl;
    if (!listEl) return;
    listEl.innerHTML = '';
    if (!history) return;
    for (let i = 0; i < history.length; i += 2) {
      listEl.innerHTML += `<div class="history-item turn-num">${Math.floor(i/2)+1}.</div><div class="history-item">${history[i]}</div><div class="history-item">${history[i+1] || ''}</div>`;
    }
    listEl.scrollTop = listEl.scrollHeight;
  };

  render.addChatMessage = function (sender, text) {
    const chatMessages = LCA.el.chatMessages;
    if (!chatMessages) return;
    const div = document.createElement('div');
    div.style.padding = '6px 10px'; div.style.borderRadius = '6px'; div.style.background = 'rgba(255,255,255,0.04)';
    if (S.currentUser && sender === S.currentUser.username) div.style.background = 'rgba(212,175,55,0.1)';
    div.innerHTML = `<span style="color:var(--gold);font-weight:bold;font-size:0.75rem;display:block;">${esc(sender)}</span>${esc(text)}`;
    chatMessages.appendChild(div); chatMessages.scrollTop = chatMessages.scrollHeight;
    if (LCA.el.chatDrawer && !LCA.el.chatDrawer.classList.contains('open')) {
      S.unreadCount++; if (LCA.el.chatBadge) { LCA.el.chatBadge.textContent = S.unreadCount; LCA.el.chatBadge.classList.remove('hidden'); }
    }
  };

render.maybeShowWinnerBanner = function (room) {
  if (room.gameStatus === 'finished' && room.winner && room.winner !== S.lastWinner) {
    S.lastWinner = room.winner;
    
    const modal = document.getElementById('victoryModal');
    const box = document.getElementById('victoryModalBox');
    const titleEl = document.getElementById('victoryTitle');
    const subtitleEl = document.getElementById('victorySubtitle');
    const playAgainBtn = document.getElementById('victoryPlayAgainBtn');
    const closeBtn = document.getElementById('victoryCloseBtn');

    if (!modal || !box) return;

    // Ayusin ang pangalan ng nanalo (White/Black/X/O)
    let winnerName = room.winner;
    if (room.winner === 'w') winnerName = 'White';
    if (room.winner === 'b') winnerName = 'Black';

    if (room.winner === 'Draw') {
      titleEl.textContent = "IT'S A DRAW!";
      subtitleEl.textContent = "No one wins this time";
    } else {
      titleEl.textContent = `VICTORY! ${winnerName} Wins`;
      subtitleEl.textContent = `${winnerName} is the Winner`;
    }

    // Ipakita at i-animate pababa (Slide Down-in)
    modal.classList.remove('hidden');
    box.classList.remove('slide-up-out');
    void box.offsetWidth; // Trigger reflow para umandar ulit animation
    box.classList.add('slide-down-in');

    // Function para isara at i-animate pataas (Slide Up-out)
    const hideModal = () => {
      box.classList.remove('slide-down-in');
      box.classList.add('slide-up-out');
      setTimeout(() => {
        modal.classList.add('hidden');
      }, 300); // Kaparehas ng tagal ng CSS animation
    };

    // Kapag pinindot ang Play Again
    playAgainBtn.onclick = () => {
      hideModal();
      if (window.safeSend) window.safeSend({ type: 'reset_game' });
    };

    // Kapag pinindot ang Close (X)
    closeBtn.onclick = () => {
      hideModal();
    };
  }
};
})();