/**
 * @file game-logic/ai.js
 * Server-side AI logic for Tic-Tac-Toe and Chess.
 */

// ==========================================
// TIC-TAC-TOE AI (Unbeatable Minimax)
// ==========================================
function checkTTTWinner(board) {
  const lines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6]
  ];
  for (let i = 0; i < lines.length; i++) {
    const [a, b, c] = lines[i];
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line: lines[i] };
    }
  }
  if (!board.includes(null)) return { winner: 'Draw', line: [] };
  return null;
}

function getTTTBestMove(board, player) {
  let bestScore = -Infinity;
  let bestMove = -1;

  for (let i = 0; i < 9; i++) {
    if (board[i] === null) {
      board[i] = player;
      let score = minimaxTTT(board, 0, false, player);
      board[i] = null; // I-undo pagkatapos i-test
      if (score > bestScore) {
        bestScore = score;
        bestMove = i;
      }
    }
  }
  return bestMove;
}

function minimaxTTT(board, depth, isMaximizing, aiPlayer) {
  const humanPlayer = aiPlayer === 'X' ? 'O' : 'X';
  const win = checkTTTWinner(board);
  
  if (win) {
    if (win.winner === aiPlayer) return 10 - depth;
    if (win.winner === humanPlayer) return depth - 10;
    if (win.winner === 'Draw') return 0;
  }

  if (isMaximizing) {
    let bestScore = -Infinity;
    for (let i = 0; i < 9; i++) {
      if (board[i] === null) {
        board[i] = aiPlayer;
        let score = minimaxTTT(board, depth + 1, false, aiPlayer);
        board[i] = null;
        bestScore = Math.max(score, bestScore);
      }
    }
    return bestScore;
  } else {
    let bestScore = Infinity;
    for (let i = 0; i < 9; i++) {
      if (board[i] === null) {
        board[i] = humanPlayer;
        let score = minimaxTTT(board, depth + 1, true, aiPlayer);
        board[i] = null;
        bestScore = Math.min(score, bestScore);
      }
    }
    return bestScore;
  }
}

// ==========================================
// CHESS AI (MinMax Depth 2)
// ==========================================
const pieceValues = { p: 10, n: 30, b: 30, r: 50, q: 90, k: 9000 };

function evaluateBoard(game) {
  let score = 0;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const piece = game.board[y][x];
      if (piece) {
        const val = pieceValues[piece[1]] || 0;
        if (piece[0] === 'w') score += val;
        else score -= val;
      }
    }
  }
  return score;
}

function getChessBestMove(game, aiColor) {
  const moves = game.generateMoves(aiColor);
  if (moves.length === 0) return null;

  let bestMove = null;
  let bestScore = aiColor === 'w' ? -Infinity : Infinity;

  // Shuffle para hindi predictable
  moves.sort(() => Math.random() - 0.5);

  for (const move of moves) {
    const undo = game.makeMoveInternal(move);
    const score = evaluateBoard(game);
    game.undoMoveInternal(undo);

    if (aiColor === 'w') {
      if (score > bestScore) { bestScore = score; bestMove = move; }
    } else {
      if (score < bestScore) { bestScore = score; bestMove = move; }
    }
  }
  return bestMove;
}

module.exports = { getTTTBestMove, getChessBestMove };