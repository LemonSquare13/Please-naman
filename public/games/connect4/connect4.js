/* ============================================
   LOCAL CHESS ARENA — Connect Four Renderer
   Board: 7 columns x 6 rows, flat array (row*7+col, row 0 = top).
   Red = room.white (moves first), Yellow = room.black.
   ============================================ */

(function () {
  const COLS = 7;
  const ROWS = 6;
  let lastRenderedMoveCount = 0;
  let lastRoomKey = null;

  function setHoverColumn(boardEl, col) {
    boardEl.querySelectorAll('.c4-cell.c4-hover').forEach(c => c.classList.remove('c4-hover'));
    if (col === null) return;
    boardEl.querySelectorAll('.c4-cell[data-col="' + col + '"]').forEach(c => c.classList.add('c4-hover'));
  }

  window.renderConnectFour = function (c4State, myColor, gameStatus, roomKey) {
    const boardEl = document.getElementById('c4Board');
    if (!boardEl) return;

    if (!c4State || !Array.isArray(c4State.board) || c4State.board.length !== ROWS * COLS) {
      c4State = { board: Array(ROWS * COLS).fill(null), turn: 'R', winner: null, winningLine: null, moves: [], lastMove: null };
    }

    const isRed = (myColor === 'r');
    const isYellow = (myColor === 'y');
    const isSpectator = !isRed && !isYellow;

    const isFinished = (gameStatus === 'finished' || !!c4State.winner);
    const isPlaying = (gameStatus === 'playing');
    const isWaiting = (gameStatus === 'waiting');
    const myTurn = isPlaying && !isFinished &&
      ((c4State.turn === 'R' && isRed) || (c4State.turn === 'Y' && isYellow));

    // Animate only the disc that was just dropped (not on every re-render).
    const moveCount = Array.isArray(c4State.moves) ? c4State.moves.length : 0;
    if (roomKey !== lastRoomKey) { lastRoomKey = roomKey; lastRenderedMoveCount = moveCount; }
    const animateLast = moveCount > lastRenderedMoveCount;
    lastRenderedMoveCount = moveCount;

    boardEl.innerHTML = '';
    boardEl.classList.toggle('c4-my-turn', myTurn);
    boardEl.classList.toggle('c4-waiting', isWaiting);
    boardEl.classList.toggle('c4-finished', isFinished);

    if (!boardEl.dataset.bound) {
      boardEl.dataset.bound = '1';
      boardEl.addEventListener('mouseover', (e) => {
        const cell = e.target.closest('.c4-cell');
        if (!cell || !boardEl.classList.contains('c4-my-turn')) return;
        setHoverColumn(boardEl, Number(cell.dataset.col));
      });
      boardEl.addEventListener('mouseleave', () => setHoverColumn(boardEl, null));
    }

    const topRowFull = (col) => c4State.board[col] !== null;

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const idx = r * COLS + c;
        const v = c4State.board[idx];

        const cellEl = document.createElement('div');
        cellEl.className = 'c4-cell';
        cellEl.dataset.col = String(c);

        const disc = document.createElement('div');
        disc.className = 'c4-disc';
        if (v === 'R') disc.classList.add('c4-red');
        else if (v === 'Y') disc.classList.add('c4-yellow');
        else disc.classList.add('c4-empty');

        if (v && c4State.lastMove && c4State.lastMove.row === r && c4State.lastMove.col === c) {
          disc.classList.add('c4-last');
          if (animateLast) disc.classList.add('c4-drop');
        }
        if (Array.isArray(c4State.winningLine) && c4State.winningLine.includes(idx)) {
          disc.classList.add('c4-win');
        }
        cellEl.appendChild(disc);

        const canClick = myTurn && !topRowFull(c);
        if (canClick) {
          cellEl.classList.add('playable');
          cellEl.addEventListener('click', () => {
            if (window.safeSend) window.safeSend({ type: 'c4_move', col: c });
          });
        } else if (!isSpectator && !isFinished) {
          cellEl.classList.add('not-playable');
          if (topRowFull(c)) cellEl.title = 'Column is full';
          else cellEl.title = isWaiting ? 'Waiting for opponent...' : 'Not your turn';
        }

        boardEl.appendChild(cellEl);
      }
    }
  };
})();
