/**
 * @file game-logic/ai.js
 * OFFLINE AI engines (no internet needed) with 3 difficulty levels:
 *   'easy' | 'medium' | 'hard'
 * Used directly, and as the automatic fallback when the online (API) AI fails.
 */
const C4 = require('./connect4-core.js');

const LEVELS = ['easy', 'medium', 'hard'];
function normLevel(l) { return LEVELS.includes(l) ? l : 'medium'; }
function rnd(n) { return Math.floor(Math.random() * n); }
function pick(arr) { return arr[rnd(arr.length)]; }

// ---------------- TIC-TAC-TOE ----------------
function checkTTTWinner(board) {
  const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  for (const [a, b, c] of lines) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return { winner: board[a], line: [a, b, c] };
  }
  if (!board.includes(null)) return { winner: 'Draw', line: [] };
  return null;
}

function minimaxTTT(board, depth, isMax, ai) {
  const human = ai === 'X' ? 'O' : 'X';
  const win = checkTTTWinner(board);
  if (win) {
    if (win.winner === ai) return 10 - depth;
    if (win.winner === human) return depth - 10;
    return 0;
  }
  let best = isMax ? -Infinity : Infinity;
  for (let i = 0; i < 9; i++) {
    if (board[i] !== null) continue;
    board[i] = isMax ? ai : human;
    const s = minimaxTTT(board, depth + 1, !isMax, ai);
    board[i] = null;
    best = isMax ? Math.max(best, s) : Math.min(best, s);
  }
  return best;
}

function getTTTBestMove(board, player, level) {
  level = normLevel(level);
  const empty = [];
  for (let i = 0; i < 9; i++) if (board[i] === null) empty.push(i);
  if (!empty.length) return -1;
  const blunder = level === 'easy' ? 0.6 : level === 'medium' ? 0.2 : 0;
  if (Math.random() < blunder) return pick(empty);
  let bestScore = -Infinity, bestMoves = [];
  for (const i of empty) {
    board[i] = player;
    const s = minimaxTTT(board, 0, false, player);
    board[i] = null;
    if (s > bestScore) { bestScore = s; bestMoves = [i]; }
    else if (s === bestScore) bestMoves.push(i);
  }
  return pick(bestMoves);
}

// ---------------- CONNECT FOUR ----------------
function getC4Move(board, player, level) {
  level = normLevel(level);
  const legal = [];
  for (let c = 0; c < C4.COLS; c++) if (C4.dropRow(board, c) !== -1) legal.push(c);
  if (!legal.length) return -1;
  const blunder = level === 'easy' ? 0.35 : level === 'medium' ? 0.08 : 0;
  if (Math.random() < blunder) return pick(legal);
  const depth = level === 'easy' ? 2 : level === 'medium' ? 4 : 6;
  const col = C4.getBestMove(board, player, depth);
  return col === -1 ? pick(legal) : col;
}

// ---------------- CHESS (negamax + alpha-beta, iterative deepening, time-capped) ----------------
const PV = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const MATE = 100000;

function evalChess(game) {
  let s = 0;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const piece = game.board[y][x];
    if (!piece) continue;
    const t = piece[1];
    let v = PV[t] || 0;
    const cx = 3.5 - Math.abs(x - 3.5), cy = 3.5 - Math.abs(y - 3.5);
    if (t === 'n' || t === 'b') v += (cx + cy) * 5;
    else if (t === 'p') v += (piece[0] === 'w' ? (6 - y) : (y - 1)) * 6 + cx * 2;
    else if (t === 'q') v += (cx + cy) * 1.5;
    else if (t === 'k') v -= (cx + cy) * 3;
    s += piece[0] === 'w' ? v : -v;
  }
  return s;
}

function moveHint(game, m) {
  const victim = game.board[m.to[1]][m.to[0]];
  const mover = game.board[m.from[1]][m.from[0]];
  let sc = 0;
  if (victim) sc += 10 * (PV[victim[1]] || 0) - (PV[mover[1]] || 0) / 10 + 1000;
  if (m.promotion) sc += (PV[m.promotion] || 0) + 800;
  return sc;
}
function orderMoves(game, moves) {
  return moves.map(m => ({ m, s: moveHint(game, m) })).sort((a, b) => b.s - a.s).map(o => o.m);
}

function quiesce(game, color, alpha, beta, qd, ctx) {
  const stand = (color === 'w' ? 1 : -1) * evalChess(game);
  if (qd === 0 || ctx.stop()) return stand;
  if (stand >= beta) return stand;
  if (stand > alpha) alpha = stand;
  const opp = color === 'w' ? 'b' : 'w';
  const caps = game.generateMoves(color).filter(m => game.board[m.to[1]][m.to[0]] || m.isEp);
  for (const m of orderMoves(game, caps)) {
    const u = game.makeMoveInternal(m);
    const val = -quiesce(game, opp, -beta, -alpha, qd - 1, ctx);
    game.undoMoveInternal(u);
    if (val >= beta) return val;
    if (val > alpha) alpha = val;
  }
  return alpha;
}

function negamax(game, color, depth, alpha, beta, ply, ctx) {
  if (ctx.stop()) return 0;
  const moves = game.generateMoves(color);
  if (!moves.length) return game.isCheck(color) ? -MATE + ply : 0;
  if (depth === 0) return quiesce(game, color, alpha, beta, ctx.qdepth, ctx);
  const opp = color === 'w' ? 'b' : 'w';
  let best = -Infinity;
  for (const m of orderMoves(game, moves)) {
    const u = game.makeMoveInternal(m);
    const val = -negamax(game, opp, depth - 1, -beta, -alpha, ply + 1, ctx);
    game.undoMoveInternal(u);
    if (ctx.aborted) return 0;
    if (val > best) best = val;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

const CHESS_PROFILE = {
  easy:   { maxDepth: 1, timeMs: 400,  noise: 120, randomChance: 0.25, qdepth: 0 },
  medium: { maxDepth: 2, timeMs: 1500, noise: 12,  randomChance: 0,    qdepth: 2 },
  hard:   { maxDepth: 4, timeMs: 3000, noise: 0,   randomChance: 0,    qdepth: 3 }
};

function getChessBestMove(game, aiColor, level) {
  level = normLevel(level);
  const prof = CHESS_PROFILE[level];
  const rootMoves = game.generateMoves(aiColor);
  if (!rootMoves.length) return null;
  if (rootMoves.length === 1) return rootMoves[0];
  if (Math.random() < prof.randomChance) return pick(rootMoves);

  const opp = aiColor === 'w' ? 'b' : 'w';
  const deadline = Date.now() + prof.timeMs;
  let nodes = 0;
  const ctx = {
    aborted: false, qdepth: prof.qdepth,
    stop() {
      if (this.aborted) return true;
      if ((++nodes & 255) === 0 && Date.now() > deadline) this.aborted = true;
      return this.aborted;
    }
  };

  let ordered = orderMoves(game, rootMoves);
  let best = { move: ordered[0], score: -Infinity };
  for (let depth = 1; depth <= prof.maxDepth; depth++) {
    let iterBest = null, alpha = -Infinity;
    const scored = [];
    for (const m of ordered) {
      const u = game.makeMoveInternal(m);
      const val = -negamax(game, opp, depth - 1, -Infinity, -alpha, 1, ctx);
      game.undoMoveInternal(u);
      if (ctx.aborted) break;
      const noisy = val + (prof.noise ? Math.random() * prof.noise : 0);
      scored.push({ m, val: noisy });
      if (!iterBest || noisy > iterBest.score) iterBest = { move: m, score: noisy };
      if (noisy > alpha) alpha = noisy;
    }
    if (ctx.aborted) break;
    if (iterBest) {
      best = iterBest;
      scored.sort((a, b) => b.val - a.val);
      ordered = scored.map(o => o.m);
    }
    if (Math.abs(best.score) > MATE / 2) break;
  }
  return best.move;
}

module.exports = { LEVELS, normLevel, getTTTBestMove, getChessBestMove, getC4Move };
