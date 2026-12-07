/**
 * @file game-logic/connect4-core.js
 * Connect Four rules + AI. Pure functions, no I/O.
 *
 * Board: flat array of 42 cells, index = row * 7 + col, row 0 is the TOP row.
 * Cell values: null | 'R' | 'Y'.  Red = room.whiteName (moves first), Yellow = room.blackName.
 */

const ROWS = 6;
const COLS = 7;

function newState() {
  return { board: Array(ROWS * COLS).fill(null), turn: 'R', winner: null, winningLine: null, moves: [], lastMove: null };
}

/** Lowest empty row in a column, or -1 if the column is full / invalid. */
function dropRow(board, col) {
  if (!Number.isInteger(col) || col < 0 || col >= COLS) return -1;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r * COLS + col] === null) return r;
  }
  return -1;
}

/** @returns {{winner:'R'|'Y', line:number[]}|{winner:'Draw', line:[]}|null} */
function checkWinner(board) {
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const v = board[r * COLS + c];
      if (!v) continue;
      for (const [dr, dc] of dirs) {
        const line = [r * COLS + c];
        for (let k = 1; k < 4; k++) {
          const rr = r + dr * k, cc = c + dc * k;
          if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS || board[rr * COLS + cc] !== v) break;
          line.push(rr * COLS + cc);
        }
        if (line.length === 4) return { winner: v, line };
      }
    }
  }
  if (!board.includes(null)) return { winner: 'Draw', line: [] };
  return null;
}

/** Drop a disc for `player` in `col`. Mutates state. Returns the row, or -1 if illegal. */
function applyMove(state, col, player) {
  const row = dropRow(state.board, col);
  if (row === -1) return -1;
  state.board[row * COLS + col] = player;
  state.moves.push({ col, row, player });
  state.lastMove = { col, row, player };
  const res = checkWinner(state.board);
  if (res) {
    state.winner = res.winner;
    state.winningLine = res.line;
  } else {
    state.turn = player === 'R' ? 'Y' : 'R';
  }
  return row;
}

/** Remove the last disc. Returns false if there is nothing to undo. */
function undoLast(state) {
  const last = state.moves.pop();
  if (!last) return false;
  state.board[last.row * COLS + last.col] = null;
  state.turn = last.player;
  state.winner = null;
  state.winningLine = null;
  const prev = state.moves[state.moves.length - 1];
  state.lastMove = prev ? { ...prev } : null;
  return true;
}

// ---------------- AI (negamax + alpha-beta) ----------------

const COL_ORDER = [3, 2, 4, 1, 5, 0, 6]; // centre first = better pruning

function scoreWindow(cells, me) {
  const opp = me === 'R' ? 'Y' : 'R';
  let m = 0, o = 0;
  for (const v of cells) { if (v === me) m++; else if (v === opp) o++; }
  if (m && o) return 0;
  if (m === 3) return 5;
  if (m === 2) return 2;
  if (o === 3) return -4;
  return 0;
}

function evaluate(board, me) {
  let score = 0;
  for (let r = 0; r < ROWS; r++) if (board[r * COLS + 3] === me) score += 3;
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      for (const [dr, dc] of dirs) {
        const er = r + dr * 3, ec = c + dc * 3;
        if (er < 0 || er >= ROWS || ec < 0 || ec >= COLS) continue;
        const cells = [];
        for (let k = 0; k < 4; k++) cells.push(board[(r + dr * k) * COLS + (c + dc * k)]);
        score += scoreWindow(cells, me);
      }
    }
  }
  return score;
}

function negamax(board, depth, alpha, beta, player, me) {
  const res = checkWinner(board);
  if (res) {
    if (res.winner === 'Draw') return 0;
    return (res.winner === player ? 1 : -1) * (100000 + depth);
  }
  if (depth === 0) return (player === me ? 1 : -1) * evaluate(board, me);

  let best = -Infinity;
  const next = player === 'R' ? 'Y' : 'R';
  for (const col of COL_ORDER) {
    const row = dropRow(board, col);
    if (row === -1) continue;
    board[row * COLS + col] = player;
    const val = -negamax(board, depth - 1, -beta, -alpha, next, me);
    board[row * COLS + col] = null;
    if (val > best) best = val;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

/** @returns {number} best column, or -1 if the board is full. */
function getBestMove(board, player, depth = 6) {
  const work = board.slice();
  let bestCol = -1, bestVal = -Infinity;
  const next = player === 'R' ? 'Y' : 'R';
  for (const col of COL_ORDER) {
    const row = dropRow(work, col);
    if (row === -1) continue;
    work[row * COLS + col] = player;
    const val = -negamax(work, depth - 1, -Infinity, Infinity, next, player);
    work[row * COLS + col] = null;
    if (val > bestVal) { bestVal = val; bestCol = col; }
  }
  return bestCol;
}

module.exports = { ROWS, COLS, newState, dropRow, checkWinner, applyMove, undoLast, getBestMove };
