/**
 * @file game-logic/handlers-game.js
 * Phase 7 (Feature K): evaluateMoveQuality() computes !! or ?! per move
 * Phase 8 (AI): triggers AI moves after player actions.
 */

const core = require('./core.js');
const {
  players, rooms, Auth,
  ActivityLog,
  sendToSocket,
  checkTicTacToeWinner, undoChessMove, undoTTTMove, undoC4Move,
  recordGameResultOnce,
  broadcast, broadcastRoomState
} = core;

/**
 * FIX (Feature K): simple move-quality heuristic.
 * - `!!` → move gave check or checkmate
 * - `?!` → moved piece can be captured by a cheaper piece (material loss)
 * - null → nothing special
 */
function evaluateMoveQuality(room) {
  const g = room && room.game;
  if (!g || !g.lastMove) return null;

  if (g.status === 'checkmate') return '!!';
  if (g.isCheck(g.turn)) return '!!';

  const lastMove = g.lastMove;
  const movedPiece = g.board[lastMove.to[1]][lastMove.to[0]];
  if (!movedPiece) return null;

  const pieceValues = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
  const ourValue = pieceValues[movedPiece[1]] || 0;

  let oppMoves;
  try { oppMoves = g.generateMoves(g.turn); } catch (_) { return null; }
  const capturing = oppMoves.filter(m =>
    m.to[0] === lastMove.to[0] && m.to[1] === lastMove.to[1]
  );
  if (capturing.length === 0) return null;

  for (const cap of capturing) {
    const capPiece = g.board[cap.from[1]][cap.from[0]];
    if (!capPiece) continue;
    const capValue = pieceValues[capPiece[1]] || 0;
    if (ourValue > capValue) return '?!';
  }
  return null;
}

function handleGame(client, msg) {
  const type = msg.type;

  if (type === 'move') {
    const p = players.get(client.socketId);
    if (!p || !p.roomId) return true;
    const room = rooms.get(p.roomId);
    if (!room || room.gameType !== 'chess') return true;

    if ((room.game.turn === 'w' && room.whiteName !== p.name) ||
        (room.game.turn === 'b' && room.blackName !== p.name)) return true;

    if (room.game.history.length === 0 && !room.startTime) {
      room.startTime = Date.now();
      room.gameStatus = 'playing';
      ActivityLog.log(`Chess game started in "${room.name}".`, p.name, 'game_start', 'game');
    }

    let wasCapture = false;
    try {
      if (Array.isArray(msg.to) && room.game.board[msg.to[1]]) {
        const prePiece = room.game.board[msg.to[1]][msg.to[0]];
        wasCapture = !!prePiece;
      }
    } catch (_) {}

    let moveOk = false;
    try {
      moveOk = room.game.makeMove(msg.from, msg.to, msg.promotion);
    } catch (err) {
      console.error('[handlers-game] makeMove threw:', err && err.message ? err.message : err);
      sendToSocket(client.socketId, { type: 'error', text: 'Invalid move.' });
      return true;
    }

    if (moveOk) {
      let quality = null;
      try { quality = evaluateMoveQuality(room); } catch (_) {}

      if (room.game.lastMove) {
        room.game.lastMove.wasCapture = wasCapture;
        room.game.lastMove.wasPromotion = !!msg.promotion;
        room.game.lastMove.quality = quality;
      }
      room.selection.w = null;
      room.selection.b = null;

      if (room.game.status === 'checkmate') {
        room.gameStatus = 'finished';
        room.winner = room.game.winner === 'w' ? room.whiteName : room.blackName;
        core.clearDrawOffer(room);
        recordGameResultOnce(room, room.winner);
        ActivityLog.log(`${room.winner} won the chess game in "${room.name}".`, room.winner, 'game_win', 'game');
      } else if (room.game.status === 'stalemate' || room.game.status === 'draw') {
        room.gameStatus = 'finished';
        room.winner = 'Draw';
        core.clearDrawOffer(room);
        recordGameResultOnce(room, 'Draw');
        ActivityLog.log(`Draw in "${room.name}".`, p.name, 'game_draw', 'game');
      } else {
        room.gameStatus = 'playing';
      }
      
      broadcastRoomState(room.id);
      
      // TRIGGER AI
      core.triggerAIMove(room);
    }
    return true;
  }

  if (type === 'ttt_move') {
    const p = players.get(client.socketId);
    if (!p || !p.roomId) return true;
    const room = rooms.get(p.roomId);
    if (!room || room.gameType !== 'tictactoe') return true;

    const isX = room.whiteName === p.name;
    const isO = room.blackName === p.name;
    if (!isX && !isO) return true;

    if (room.ttt.winner) return true;
    if (room.gameStatus === 'waiting') return true;
    if (room.gameStatus === 'finished') return true;

    const idx = msg.index;
    if (typeof idx !== 'number' || idx < 0 || idx > 8) return true;
    if (room.ttt.board[idx] !== null) return true;

    const currentTurn = room.ttt.turn;
    if ((currentTurn === 'X' && !isX) || (currentTurn === 'O' && !isO)) return true;

    if (!room.startTime) {
      room.startTime = Date.now();
      ActivityLog.log(`Tic-Tac-Toe game started in "${room.name}".`, p.name, 'game_start', 'game');
    }

    room.ttt.board[idx] = currentTurn;

    const winObj = checkTicTacToeWinner(room.ttt.board);
    if (winObj) {
      room.ttt.winner = winObj.winner;
      room.ttt.winningLine = winObj.line;
      room.gameStatus = 'finished';
      if (winObj.winner === 'X') room.winner = room.whiteName;
      else if (winObj.winner === 'O') room.winner = room.blackName;
      else room.winner = 'Draw';
      core.clearDrawOffer(room);
      recordGameResultOnce(room, room.winner);
      ActivityLog.log(
        `${room.winner === 'Draw' ? 'Draw' : room.winner + ' won'} in "${room.name}".`,
        p.name, 'game_end', 'game'
      );
    } else {
      room.ttt.turn = currentTurn === 'X' ? 'O' : 'X';
      room.gameStatus = 'playing';
    }
    
    broadcastRoomState(room.id);
    
    // TRIGGER AI
    core.triggerAIMove(room);
    return true;
  }

  if (type === 'c4_move') {
    const p = players.get(client.socketId);
    if (!p || !p.roomId) return true;
    const room = rooms.get(p.roomId);
    if (!room || room.gameType !== 'connect4') return true;

    const isRed    = room.whiteName === p.name;
    const isYellow = room.blackName === p.name;
    if (!isRed && !isYellow) return true;

    if (room.c4.winner) return true;
    if (room.gameStatus !== 'playing') return true;

    const turn = room.c4.turn;
    if ((turn === 'R' && !isRed) || (turn === 'Y' && !isYellow)) return true;

    const col = msg.col;
    if (typeof col !== 'number' || core.C4.dropRow(room.c4.board, col) === -1) return true;

    if (!room.startTime) {
      room.startTime = Date.now();
      ActivityLog.log(`Connect Four game started in "${room.name}".`, p.name, 'game_start', 'game');
    }

    core.C4.applyMove(room.c4, col, turn);

    if (core.finishC4IfOver(room)) {
      ActivityLog.log(
        `${room.winner === 'Draw' ? 'Draw' : room.winner + ' won'} in "${room.name}".`,
        p.name, 'game_end', 'game'
      );
    }

    broadcastRoomState(room.id);
    core.triggerAIMove(room);
    return true;
  }

  if (type === 'reset_game') {
    const p = players.get(client.socketId);
    if (!p) { sendToSocket(client.socketId, { type: 'error', text: 'Session expired.' }); return true; }

    let room = rooms.get(p.roomId);
    if (!room) {
      for (const r of rooms.values()) {
        if (r.whiteName === p.name || r.blackName === p.name || r.spectatorNames.includes(p.name) || r.hostName === p.name) {
          room = r; p.roomId = r.id; break;
        }
      }
    }
    if (!room) { sendToSocket(client.socketId, { type: 'error', text: 'Room not found.' }); return true; }

    const doReset = () => {
      if (room.gameType === 'chess') {
        room.game = new core.Chess();
        room.selection = { w: null, b: null };
      } else if (room.gameType === 'connect4') {
        room.c4 = core.C4.newState();
      } else {
        room.ttt = { board: Array(9).fill(null), turn: 'X', winner: null, winningLine: null };
      }
      room.startTime = null;
      room.restartRequestedBy = null;
      core.clearDrawOffer(room);
      room.undoRequestedBy = null;
      room.gameStatus = (room.whiteName && room.blackName) ? 'playing' : 'waiting';
      room.winner = null;
      room.resultRecorded = false;
      if (room.gameStatus === 'playing') room.startTime = Date.now();
      ActivityLog.log(`${p.name} restarted the game in "${room.name}".`, p.name, 'restart', 'game');
      
      broadcastRoomState(room.id);
      
      // TRIGGER AI
      core.triggerAIMove(room);
    };

    let hostOnline = false;
    for (const pl of players.values()) {
      if (pl.name === room.hostName) { hostOnline = true; break; }
    }

    const isAdmin = Auth.isAdminUser(p.name);
    const isHost = (p.name === room.hostName);

    if (isHost || isAdmin || !hostOnline) {
      doReset();
      broadcast(JSON.stringify({ type: 'system', text: `Game is Restarted.` }));
    } else {
      if (room.restartRequestedBy) return true;
      room.restartRequestedBy = p.name;
      for (const [sId, pl] of players.entries()) {
        if (pl.name === room.hostName) sendToSocket(sId, { type: 'restart_request', requesterName: p.name });
      }
    }
    return true;
  }

  if (type === 'respond_restart') {
    const p = players.get(client.socketId);
    if (!p || !p.roomId) return true;
    const room = rooms.get(p.roomId);
    if (!room || p.name !== room.hostName || !room.restartRequestedBy) return true;

    if (msg.accept) {
      if (room.gameType === 'chess') {
        room.game = new core.Chess();
        room.selection = { w: null, b: null };
      } else if (room.gameType === 'connect4') {
        room.c4 = core.C4.newState();
      } else {
        room.ttt = { board: Array(9).fill(null), turn: 'X', winner: null, winningLine: null };
      }
      room.startTime = (room.whiteName && room.blackName) ? Date.now() : null;
      room.gameStatus = (room.whiteName && room.blackName) ? 'playing' : 'waiting';
      room.winner = null;
      room.resultRecorded = false;
      core.clearDrawOffer(room);
      ActivityLog.log(`Restart accepted in "${room.name}".`, p.name, 'restart_accepted', 'game');
      
      broadcastRoomState(room.id);
      broadcast(JSON.stringify({ type: 'system', text: `Host accepted restart.` }));
      
      // TRIGGER AI
      core.triggerAIMove(room);
    } else {
      for (const [sId, pl] of players.entries()) {
        if (pl.name === room.restartRequestedBy) {
          sendToSocket(sId, { type: 'system', text: 'Host declined restart request.' });
        }
      }
    }
    room.restartRequestedBy = null;
    return true;
  }

  if (type === 'request_undo') {
    const p = players.get(client.socketId);
    if (!p || !p.roomId) return true;
    const room = rooms.get(p.roomId); if (!room) return true;

    if (p.name === room.hostName || Auth.isAdminUser(p.name)) {
      let ok = false;
      if (room.gameType === 'chess') ok = undoChessMove(room);
      else if (room.gameType === 'connect4') ok = undoC4Move(room);
      else ok = undoTTTMove(room);
      if (ok) {
        broadcastRoomState(room.id);
        broadcast(JSON.stringify({ type: 'system', text: `Admin/Host undid the move.` }));
      }
    } else {
      if (room.undoRequestedBy) return true;
      room.undoRequestedBy = p.name;

      let moveStr = null;
      if (room.gameType === 'chess' && room.game && Array.isArray(room.game.moveHistory) && room.game.moveHistory.length > 0) {
        moveStr = room.game.moveHistory[room.game.moveHistory.length - 1];
      }

      for (const [sId, pl] of players.entries()) {
        if (pl.name === room.hostName) {
          sendToSocket(sId, { type: 'undo_request', requesterName: p.name, moveStr });
        }
      }
    }
    return true;
  }

  if (type === 'respond_undo') {
    const p = players.get(client.socketId);
    if (!p || !p.roomId) return true;
    const room = rooms.get(p.roomId);
    if (!room || p.name !== room.hostName || !room.undoRequestedBy) return true;

    if (msg.accept) {
      if (room.gameType === 'chess') undoChessMove(room);
      else if (room.gameType === 'connect4') undoC4Move(room);
      else undoTTTMove(room);
      broadcastRoomState(room.id);
      broadcast(JSON.stringify({ type: 'system', text: `Host accepted undo.` }));
    } else {
      for (const [sId, pl] of players.entries()) {
        if (pl.name === room.undoRequestedBy) {
          sendToSocket(sId, { type: 'system', text: 'Host declined undo request.' });
        }
      }
    }
    room.undoRequestedBy = null;
    return true;
  }

  if (type === 'offer_draw') {
    const p = players.get(client.socketId);
    if (!p || !p.roomId) return true;
    const room = rooms.get(p.roomId); if (!room) return true;
    if (room.gameStatus !== 'playing') return true;

    const isSeated = p.name === room.whiteName || p.name === room.blackName;
    if (!isSeated) return true;

    if (room.drawRequestedBy) {
      const age = room.drawRequestedAt ? (Date.now() - room.drawRequestedAt) : 0;
      if (age > 30000) {
        core.clearDrawOffer(room);
      } else {
        sendToSocket(client.socketId, { type: 'error', text: 'A draw offer is already pending.' });
        return true;
      }
    }

    room.drawRequestedBy = p.name;
    room.drawRequestedAt = Date.now();

    room.drawTimeoutId = setTimeout(() => {
      if (room.drawRequestedBy && room.drawRequestedAt &&
          Date.now() - room.drawRequestedAt >= 30000) {
        const requester = room.drawRequestedBy;
        const opponent = requester === room.whiteName ? room.blackName : room.whiteName;
        core.clearDrawOffer(room);
        for (const [sId, pl] of players.entries()) {
          if (pl.name === requester || pl.name === opponent) {
            sendToSocket(sId, { type: 'draw_timeout', requesterName: requester });
          }
        }
      }
    }, 30500);

    const opponentName = p.name === room.whiteName ? room.blackName : room.whiteName;
    for (const [sId, pl] of players.entries()) {
      if (pl.name === opponentName) sendToSocket(sId, { type: 'draw_request', requesterName: p.name });
    }
    return true;
  }

  if (type === 'respond_draw') {
    const p = players.get(client.socketId);
    if (!p || !p.roomId) return true;
    const room = rooms.get(p.roomId); if (!room) return true;
    if (!room.drawRequestedBy || room.drawRequestedBy === p.name) return true;

    if (!msg.accept) {
      for (const [sId, pl] of players.entries()) {
        if (pl.name === room.drawRequestedBy) {
          sendToSocket(sId, { type: 'system', text: 'Draw declined.' });
        }
      }
      core.clearDrawOffer(room);
      return true;
    }

    room.gameStatus = 'finished';
    room.winner = 'Draw';
    if (room.gameType === 'chess') room.game.status = 'draw';
    core.clearDrawOffer(room);
    recordGameResultOnce(room, 'Draw');
    ActivityLog.log(`Draw agreed in "${room.name}".`, p.name, 'draw_agreed', 'game');
    broadcastRoomState(room.id);
    return true;
  }

  if (type === 'resign') {
    const p = players.get(client.socketId);
    if (!p || !p.roomId) return true;
    const room = rooms.get(p.roomId); if (!room) return true;
    if (room.gameStatus !== 'playing') return true;

    const isWhite = p.name === room.whiteName;
    const isBlack = p.name === room.blackName;
    if (!isWhite && !isBlack) return true;

    const winner = isWhite ? room.blackName : room.whiteName;
    room.gameStatus = 'finished';
    room.winner = winner || 'Draw';
    if (room.gameType === 'chess') {
      room.game.status = 'checkmate';
      room.game.winner = isWhite ? 'b' : 'w';
    }
    core.clearDrawOffer(room);
    recordGameResultOnce(room, winner || 'Draw');
    ActivityLog.log(`${p.name} resigned in "${room.name}".`, p.name, 'resign', 'game');
    broadcastRoomState(room.id);
    return true;
  }

  return false;
}

module.exports = { handleGame };