/* ============================================
   LOCAL CHESS ARENA — Tic-Tac-Toe Renderer
   Phase 1 fix:
     - canClick also requires isPlaying (BUG 10)
     - title tooltip on non-playable empty cells
   ============================================ */

(function () {
  window.renderTicTacToe = function (tttState, myColor, gameStatus) {
    const boardEl = document.getElementById('tttBoard');
    if (!boardEl) return;

    if (!tttState || !Array.isArray(tttState.board) || tttState.board.length !== 9) {
      tttState = tttState || {};
      tttState.board = Array(9).fill(null);
      tttState.turn = tttState.turn || 'X';
      tttState.winner = tttState.winner || null;
      tttState.winningLine = tttState.winningLine || null;
    }

    const isX = (myColor === 'w' || myColor === 'x');
    const isO = (myColor === 'b' || myColor === 'o');
    const isSpectator = !isX && !isO;

    const isFinished = (gameStatus === 'finished' || !!tttState.winner);
    const isPlaying  = (gameStatus === 'playing');
    const isWaiting  = (gameStatus === 'waiting');

    const myTurn =
      isPlaying && (
        (tttState.turn === 'X' && isX) ||
        (tttState.turn === 'O' && isO)
      );

    boardEl.innerHTML = '';
    boardEl.classList.toggle('ttt-my-turn', myTurn);
    boardEl.classList.toggle('ttt-waiting', isWaiting);
    boardEl.classList.toggle('ttt-finished', isFinished);

    tttState.board.forEach((cell, index) => {
      const cellEl = document.createElement('div');
      cellEl.className = 'ttt-cell';
      cellEl.dataset.index = String(index);

      if (cell === 'X') {
        cellEl.textContent = 'X';
        cellEl.classList.add('x-mark');
      } else if (cell === 'O') {
        cellEl.textContent = 'O';
        cellEl.classList.add('o-mark');
      } else {
        cellEl.textContent = '';
        cellEl.classList.add('empty');
      }

      if (Array.isArray(tttState.winningLine) && tttState.winningLine.includes(index)) {
        cellEl.classList.add('win-cell');
      }

      // FIX (BUG 10): also require isPlaying
      const canClick =
        !isSpectator &&
        !isFinished &&
        isPlaying &&
        cell === null &&
        ((tttState.turn === 'X' && isX) || (tttState.turn === 'O' && isO));

      if (canClick) {
        cellEl.classList.add('playable');
        cellEl.addEventListener('click', () => {
          if (window.safeSend) {
            window.safeSend({ type: 'ttt_move', index });
          }
        });
      } else if (cell === null && !isFinished && !isSpectator) {
        cellEl.classList.add('not-playable');
        cellEl.title = isWaiting ? 'Waiting for opponent...' : 'Not your turn';
      }

      boardEl.appendChild(cellEl);
    });
  };
})();