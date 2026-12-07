(function () {
  const LCA = window.LCA;
  const render = LCA.render = LCA.render || {};
  const S = LCA.state; const U = LCA.utils;

render.renderBoard = function (gameState, isFlipped, isNewMove, selection) {
  const boardEl = LCA.el.boardEl;
  if (!boardEl) return;
  if (render._activeDragCleanup) return;
  document.querySelectorAll('.drag-ghost').forEach(el => el.remove());
  
  boardEl.innerHTML = '';
  const lastMove = gameState.lastMove;
  const myColor = U.getMyColor();

  // FIX: Tandaan kung ilan na ang moves para hindi mag-ulit-ulit ang animation
  const currentMoveCount = gameState.moveHistory ? gameState.moveHistory.length : 0;
  const isNewMoveDetected = currentMoveCount > (S.lastAnimatedMoveCount || 0);
  S.lastAnimatedMoveCount = currentMoveCount;

  for (let vy = 0; vy < 8; vy++) {
    for (let vx = 0; vx < 8; vx++) {
      const x = isFlipped ? 7 - vx : vx;
      const y = isFlipped ? 7 - vy : vy;
      const square = document.createElement('div');
      square.className = `square ${(x + y) % 2 === 0 ? 'light' : 'dark'}`;
      square.dataset.x = x; square.dataset.y = y;

      if (lastMove) {
        if (lastMove.from[0] === x && lastMove.from[1] === y) square.classList.add('last-move-from');
        if (lastMove.to[0] === x && lastMove.to[1] === y) square.classList.add('last-move-to');
      }
      const piece = gameState.board[y][x];
      if (piece) {
        if (piece === 'wk' && gameState.inCheck && gameState.inCheck.w) square.classList.add('in-check');
        if (piece === 'bk' && gameState.inCheck && gameState.inCheck.b) square.classList.add('in-check');
        
        const pieceEl = document.createElement('span');
        pieceEl.className = `piece ${piece[0] === 'w' ? 'white-piece' : 'black-piece'}`;
        
        // FIX: I-animate lang kung TALAGANG bagong galaw (isNewMoveDetected)
        if (lastMove && lastMove.from && lastMove.to && lastMove.to[0] === x && lastMove.to[1] === y && isNewMoveDetected) {
          let dx = lastMove.from[0] - lastMove.to[0];
          let dy = lastMove.from[1] - lastMove.to[1];
          
          if (isFlipped) {
            dx = -dx;
            dy = -dy;
          }
          
          pieceEl.style.setProperty('--start-x', (dx * 100) + '%');
          pieceEl.style.setProperty('--start-y', (dy * 100) + '%');
          pieceEl.classList.add('piece-move-anim');
        }
        
        pieceEl.textContent = LCA.pieceUnicode[piece];
        square.appendChild(pieceEl);
      }
      square.addEventListener('click', () => { if (!S._isTouchDragging && LCA.events) LCA.events.handleSquareClick(x, y, gameState); });
      if (piece && piece[0] === myColor) {
        square.style.touchAction = 'none';
        square.addEventListener('mousedown', (e) => render.startPieceDrag(e, square, x, y, gameState));
        square.addEventListener('touchstart', (e) => render.startPieceDrag(e, square, x, y, gameState), { passive: false });
      }
      boardEl.appendChild(square);
    }
  }
   if (S.selectedSquare) render.showHighlights(S.selectedSquare[0], S.selectedSquare[1], gameState);
  
  // FIX: Ibalik ang Selection Indicator (Live Selection)
if (window.updateLiveSelectionUI) {
  window.updateLiveSelectionUI(selection, myColor, S.currentRoom);
}
};
render.showHighlights = function (x, y, gameState) {
    render.clearHighlights();
    const selEl = document.querySelector(`.square[data-x="${x}"][data-y="${y}"]`);
    if (selEl) selEl.classList.add('selected');
    gameState.legalMoves.forEach(m => {
      if (m.from[0] === x && m.from[1] === y) {
        const el = document.querySelector(`.square[data-x="${m.to[0]}"][data-y="${m.to[1]}"]`);
        if (el) { el.classList.add('valid-move'); if (gameState.board[m.to[1]][m.to[0]]) el.classList.add('capture'); }
      }
    });
  };

  render.clearHighlights = function () {
    document.querySelectorAll('.square').forEach(el => el.classList.remove('selected', 'valid-move', 'capture'));
  };

  render.updateTimerDisplay = function () {
    const el = LCA.el;
    if (!S.gameStartTime || !el.gameTimerEl) return;
    const diff = Math.floor((Date.now() - S.gameStartTime) / 1000);
    const m = String(Math.floor(diff / 60)).padStart(2, '0');
    const s = String(diff % 60).padStart(2, '0');
    el.gameTimerEl.textContent = `${m}:${s}`;
  };

  render.startPieceDrag = function (e, square, x, y, gameState) {
    const myColor = U.getMyColor();
    if (!myColor || myColor !== gameState.turn || gameState.status !== 'playing' || S.isProcessingMove || S.promotionResolver) return;
    const piece = gameState.board[y][x];
    if (!piece || piece[0] !== myColor) return;
    
    let startCX = e.type === 'touchstart' ? (e.touches[0] ? e.touches[0].clientX : 0) : e.clientX;
    let startCY = e.type === 'touchstart' ? (e.touches[0] ? e.touches[0].clientY : 0) : e.clientY;
    let ghost = null, isEnded = false, isDragging = false;

    function onMove(ev) {
      if (isEnded) return;
      let cx = ev.type === 'touchmove' ? (ev.touches[0] ? ev.touches[0].clientX : 0) : ev.clientX;
      let cy = ev.type === 'touchmove' ? (ev.touches[0] ? ev.touches[0].clientY : 0) : ev.clientY;
      if (!isDragging) {
        if (Math.abs(cx - startCX) > 5 || Math.abs(cy - startCY) > 5) {
          if (ev.cancelable) ev.preventDefault();
          isDragging = true;
          S.selectedSquare = [x, y];
          render.showHighlights(x, y, gameState);
          ghost = document.createElement('div');
          ghost.className = 'drag-ghost ' + (piece[0] === 'w' ? 'white-piece' : 'black-piece');
          ghost.textContent = LCA.pieceUnicode[piece];
          document.body.appendChild(ghost);
        }
      }
      if (isDragging && ghost) {
        if (ev.cancelable) ev.preventDefault();
        ghost.style.left = cx + 'px'; ghost.style.top = cy + 'px';
      }
    }

    function onEnd(ev) {
      if (isEnded) return; isEnded = true;
      document.removeEventListener('mousemove', onMove); document.removeEventListener('touchmove', onMove);
      document.removeEventListener('mouseup', onEnd); document.removeEventListener('touchend', onEnd);
      if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost);
      if (!isDragging) { if (LCA.events) LCA.events.handleSquareClick(x, y, gameState); return; }
      
      let cx = ev.type === 'touchend' ? (ev.changedTouches[0] ? ev.changedTouches[0].clientX : 0) : ev.clientX;
      let cy = ev.type === 'touchend' ? (ev.changedTouches[0] ? ev.changedTouches[0].clientY : 0) : ev.clientY;
      const targetSquare = document.elementFromPoint(cx, cy)?.closest('.square');
      if (targetSquare && targetSquare.dataset.x !== undefined) {
        if (LCA.events) LCA.events.handleSquareClick(parseInt(targetSquare.dataset.x), parseInt(targetSquare.dataset.y), gameState);
      } else { S.selectedSquare = null; render.clearHighlights(); }
    }

    document.addEventListener('mousemove', onMove); document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('mouseup', onEnd); document.addEventListener('touchend', onEnd);
  };
})();