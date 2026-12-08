/**
 * @file game-logic/core.js
 * Phase 8: Added AI trigger logic.
 */

const Chess       = require('../chess.js');
const Auth        = require('../auth.js');
const ActivityLog = require('../activity-log.js');
const { broadcast, sendToSocket } = require('../ws-server.js');
const AI          = require('./ai.js'); // <-- IDINAGDAG
const C4          = require('./connect4-core.js');

const players = new Map();
const rooms   = new Map();
const disconnectTimers = new Map();
const rateLimits = new Map();

// ============================================
// RATE LIMITING
// ============================================

const RATE_RULES = {
  'chat':              { window: 500,  max: 3 },
  'send_emote':        { window: 1000, max: 2 },
  'move':              { window: 100,  max: 3 },
  'ttt_move':          { window: 100,  max: 3 },
  'c4_move':           { window: 100,  max: 3 },
  'select_square':     { window: 100,  max: 5 },
  'admin_global_chat': { window: 1000, max: 3 },
  'chat_typing':       { window: 1000, max: 3 },
  'find_room_by_code': { window: 500,  max: 3 },
  'admin_export_data': { window: 2000, max: 2 },
  'admin_import_data': { window: 5000, max: 2 }
};

function checkRateLimit(client, msg) {
  const rule = RATE_RULES[msg.type];
  if (!rule) return true;

  const now = Date.now();
  let entry = rateLimits.get(client.socketId);
  if (!entry) {
    entry = { counts: {}, warned: {} };
    rateLimits.set(client.socketId, entry);
  }

  if (!entry.counts[msg.type]) entry.counts[msg.type] = [];
  entry.counts[msg.type] = entry.counts[msg.type].filter(t => now - t < rule.window);

  if (entry.counts[msg.type].length >= rule.max) {
    if (!entry.warned[msg.type] || now - entry.warned[msg.type] > rule.window * 4) {
      entry.warned[msg.type] = now;
      sendToSocket(client.socketId, { type: 'system', text: `⚠️ Slow down! Too many ${msg.type} messages.` });
    }
    return false;
  }

  entry.counts[msg.type].push(now);
  return true;
}

function resetRateLimit(socketId) {
  rateLimits.delete(socketId);
}

// ============================================
// INVITE CODES
// ============================================

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    let taken = false;
    for (const r of rooms.values()) {
      if (r.inviteCode === code) { taken = true; break; }
    }
    if (!taken) return code;
  }
  return 'R' + Date.now().toString(36).slice(-5).toUpperCase();
}

// ============================================
// DRAW OFFER TIMEOUT
// ============================================

function clearDrawOffer(room) {
  if (!room) return;
  if (room.drawTimeoutId) {
    clearTimeout(room.drawTimeoutId);
    room.drawTimeoutId = null;
  }
  room.drawRequestedBy = null;
  room.drawRequestedAt = null;
}

// ============================================
// TTT / UNDO HELPERS
// ============================================

function checkTicTacToeWinner(board) {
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

function undoChessMove(room) {
  if (!room.game || room.game.history.length === 0) return false;
  const moves = [...room.game.history];
  moves.pop();
  room.game = new Chess();
  for (const m of moves) {
    room.game.makeMove(m.from, m.to, m.promotion);
  }
  room.resultRecorded = false;
  return true;
}

function undoC4Move(room) {
  if (!room.c4 || !C4.undoLast(room.c4)) return false;
  room.gameStatus = (room.whiteName && room.blackName) ? 'playing' : 'waiting';
  room.winner = null;
  room.resultRecorded = false;
  return true;
}

/** Shared "game finished" bookkeeping for Connect Four (player move or AI move). */
function finishC4IfOver(room) {
  const st = room.c4;
  if (!st.winner) return false;
  room.gameStatus = 'finished';
  room.winner = st.winner === 'R' ? room.whiteName : (st.winner === 'Y' ? room.blackName : 'Draw');
  clearDrawOffer(room);
  recordGameResultOnce(room, room.winner);
  return true;
}

function undoTTTMove(room) {
  const board = room.ttt.board;
  let lastMoveIndex = -1;
  for (let i = 8; i >= 0; i--) {
    if (board[i] !== null) { lastMoveIndex = i; break; }
  }
  if (lastMoveIndex === -1) return false;

  board[lastMoveIndex] = null;
  room.ttt.turn = room.ttt.turn === 'X' ? 'O' : 'X';
  room.ttt.winner = null;
  room.ttt.winningLine = null;
  room.gameStatus = 'playing';
  room.winner = null;
  room.resultRecorded = false;
  return true;
}

function recordGameResultOnce(room, winnerName) {
  if (room.resultRecorded) return;
  if (!room.whiteName && !room.blackName) return;
  room.resultRecorded = true;

  const gameType = room.gameType;
  const roomName = room.name;
  const seatW = room.whiteName;
  const seatB = room.blackName;
  const isBotW = !!(room.ai && room.ai.w);
  const isBotB = !!(room.ai && room.ai.b);

  if (winnerName === 'Draw') {
    if (!seatW || !seatB) return;
    if (!isBotW) Auth.recordGameResult(seatW, gameType, 'draw', seatB || '—', roomName);
    if (!isBotB) Auth.recordGameResult(seatB, gameType, 'draw', seatW || '—', roomName);
  } else if (winnerName === seatW) {
    if (!isBotW) Auth.recordGameResult(seatW, gameType, 'win',  seatB || '—', roomName);
    if (!isBotB && seatB) Auth.recordGameResult(seatB, gameType, 'loss', seatW, roomName);
  } else if (winnerName === seatB) {
    if (!isBotB) Auth.recordGameResult(seatB, gameType, 'win',  seatW || '—', roomName);
    if (!isBotW && seatW) Auth.recordGameResult(seatW, gameType, 'loss', seatB, roomName);
  }
}

function recomputeHost(room) {
  if (room.whiteName) { room.hostName = room.whiteName; return; }
  if (room.blackName) { room.hostName = room.blackName; return; }
  if (room.spectatorNames.length > 0) { room.hostName = room.spectatorNames[0]; return; }
  room.hostName = null;
}

function updateRoomsForRename(oldName, newName) {
  for (const r of rooms.values()) {
    let changed = false;
    if (r.whiteName === oldName) { r.whiteName = newName; changed = true; }
    if (r.blackName === oldName) { r.blackName = newName; changed = true; }
    const idx = r.spectatorNames.indexOf(oldName);
    if (idx !== -1) { r.spectatorNames[idx] = newName; changed = true; }
    if (r.hostName === oldName) { r.hostName = newName; changed = true; }
    if (changed) broadcastRoomState(r.id);
  }
  broadcastRoomsList();
}

// ============================================
// AI RUNTIME  (per-seat config: room.ai = { w, b })
//   seat = { name, level:'easy|medium|hard', online:bool, fallback:null|string, checking:bool }
//   online=true + fallback=null  -> API AI.   fallback set -> automatically OFFLINE engine.
// ============================================
const AIOnline = require('./ai-online.js');
const AIConf   = require('./ai-config.js');
const dns      = require('dns');

const BOARD_GAMES = ['chess', 'tictactoe', 'connect4'];
const seatKey = c => (c === 'w' ? 'whiteName' : 'blackName');

function newAISeat(name, level) {
  return { name, level: AI.normLevel(level), online: false, fallback: null, checking: false };
}
function aiSeat(room, color) { return (room.ai && room.ai[color]) || null; }
function hasAnyAI(room) { return !!(room.ai && (room.ai.w || room.ai.b)); }
function seatOnline(seat) { return !!(seat && seat.online && !seat.fallback); }

function setAISeat(room, color, seat) {
  room.ai = room.ai || { w: null, b: null };
  room.ai[color] = seat;
  room[seatKey(color)] = seat.name;
}
function clearAISeat(room, color) {
  if (room.ai && room.ai[color]) {
    room.ai[color] = null;
    room[seatKey(color)] = null;
  }
  if (!hasAnyAI(room)) room.dualAI = false;
}
function uniqueAIName(room, base) {
  const taken = new Set([room.whiteName, room.blackName, ...room.spectatorNames].filter(Boolean).map(n => n.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let i = 2; i < 50; i++) if (!taken.has((base + ' ' + i).toLowerCase())) return base + ' ' + i;
  return base + ' ' + Date.now() % 1000;
}
function publicSeat(seat) {
  if (!seat) return null;
  return {
    name: seat.name, level: seat.level, online: !!seat.online,
    effectiveOnline: seatOnline(seat), fallback: seat.fallback || null, checking: !!seat.checking
  };
}

function turnColor(room) {
  if (room.gameType === 'chess') return room.game.turn;
  if (room.gameType === 'tictactoe') return room.ttt.turn === 'X' ? 'w' : 'b';
  return room.c4.turn === 'R' ? 'w' : 'b';
}
function moveCount(room) {
  if (room.gameType === 'chess') return room.game.history.length;
  if (room.gameType === 'tictactoe') return room.ttt.board.filter(Boolean).length;
  return room.c4.moves.length;
}
function snapshot(room) { return room.gameType + ':' + moveCount(room) + ':' + turnColor(room); }

function roomHasHumans(room) {
  const names = new Set([room.whiteName, room.blackName, ...room.spectatorNames].filter(Boolean));
  for (const p of players.values()) if (p.isOnline !== false && names.has(p.name) && !isAIName(room, p.name)) return true;
  return false;
}
function isAIName(room, name) {
  return !!((room.ai && room.ai.w && room.whiteName === name && room.ai.w.name === name) ||
            (room.ai && room.ai.b && room.blackName === name && room.ai.b.name === name));
}

function roomMembers(room) {
  return [room.whiteName, room.blackName, ...room.spectatorNames].filter(Boolean);
}
function sendToRoom(room, payload) {
  const names = roomMembers(room);
  for (const [sId, pl] of players.entries()) if (names.includes(pl.name)) sendToSocket(sId, payload);
}
function logChat(room, line) {
  room._chatLog = room._chatLog || [];
  room._chatLog.push(line);
  if (room._chatLog.length > 20) room._chatLog.shift();
}
function aiSay(room, seat, text) {
  text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!text) return;
  logChat(room, `${seat.name}: ${text}`);
  sendToRoom(room, { type: 'chat', sender: seat.name, text });
}

const FALLBACK_TEXT = {
  nokey: 'walang API key', network: 'walang connection sa internet / API',
  quota: 'naabot ang API limit', auth: 'tinanggihan ng API ang key/model', api: 'nag-error ang API'
};
function applyFallback(room, seat, kind, detail) {
  if (!seat || seat.fallback) return;
  seat.fallback = (FALLBACK_TEXT[kind] || FALLBACK_TEXT.api) + (detail ? ' [' + detail + ']' : '');
  sendToRoom(room, { type: 'system', text: `🤖 ${seat.name}: ${seat.fallback} — balik sa OFFLINE mode.` });
  ActivityLog.log(`AI "${seat.name}" auto-switched to OFFLINE in "${room.name}" (${kind}).`, 'system', 'ai_fallback', 'game');
  broadcastRoomState(room.id);
}
function onlineFailure(room, seat, e) {
  const kind = (e && e.kind) || 'network';
  console.warn(`[AI] ${seat.name} online failed (${kind}): ${e && e.message}`);
  if (kind === 'invalid' || kind === 'empty') return;   // just this move -> offline engine
  applyFallback(room, seat, kind, e && e.message);
}

// ---- offline move per game ----
function offlineMove(room, color, seat) {
  if (room.gameType === 'chess') return AI.getChessBestMove(room.game, color, seat.level);
  if (room.gameType === 'tictactoe') {
    const i = AI.getTTTBestMove(room.ttt.board, room.ttt.turn, seat.level);
    return i === -1 ? null : i;
  }
  const c = AI.getC4Move(room.c4.board, room.c4.turn, seat.level);
  return c === -1 ? null : c;
}

function applyAIMove(room, move) {
  if (room.gameType === 'chess') {
    const wasCapture = !!room.game.board[move.to[1]][move.to[0]];
    room.game.makeMove(move.from, move.to, move.promotion);
    room.game.lastMove = { from: move.from, to: move.to, wasCapture };
    room.selection = { w: null, b: null };
    if (room.game.status === 'checkmate') {
      room.gameStatus = 'finished';
      room.winner = room.game.winner === 'w' ? room.whiteName : room.blackName;
      recordGameResultOnce(room, room.winner);
    } else if (room.game.status === 'stalemate' || room.game.status === 'draw') {
      room.gameStatus = 'finished'; room.winner = 'Draw'; recordGameResultOnce(room, 'Draw');
    }
  } else if (room.gameType === 'tictactoe') {
    const t = room.ttt.turn;
    room.ttt.board[move] = t;
    const w = checkTicTacToeWinner(room.ttt.board);
    if (w) {
      room.ttt.winner = w.winner; room.ttt.winningLine = w.line;
      room.gameStatus = 'finished';
      room.winner = w.winner === 'X' ? room.whiteName : (w.winner === 'O' ? room.blackName : 'Draw');
      recordGameResultOnce(room, room.winner);
    } else room.ttt.turn = t === 'X' ? 'O' : 'X';
  } else {
    C4.applyMove(room.c4, move, room.c4.turn);
    finishC4IfOver(room);
  }
  broadcastRoomState(room.id);
  if (room.gameStatus === 'finished') broadcastRoomsList();
}

async function runAIMove(room) {
  if (!rooms.has(room.id) || room.gameStatus !== 'playing') return 'none';
  const color = turnColor(room);
  const seat = aiSeat(room, color);
  if (!seat) return 'none';
  const snap = snapshot(room);

  let move = null, chat = '';
  if (seatOnline(seat)) {
    try { const r = await AIOnline.chooseMove(room, color, seat); move = r.move; chat = r.chat; }
    catch (e) { onlineFailure(room, seat, e); }
  }
  if (!rooms.has(room.id) || room.gameStatus !== 'playing') return 'none';
  if (snapshot(room) !== snap || aiSeat(room, color) !== seat) return 'stale';

  if (move === null || move === undefined) move = offlineMove(room, color, seat);
  if (move === null || move === undefined) return 'none';
  applyAIMove(room, move);
  if (chat && seatOnline(seat)) aiSay(room, seat, chat);
  return 'moved';
}

function triggerAIMove(room) {
  if (!room || !BOARD_GAMES.includes(room.gameType) || room.gameStatus !== 'playing') return;
  if (room._aiThinking || !hasAnyAI(room)) return;
  if (!aiSeat(room, turnColor(room))) return;
  if (!roomHasHumans(room)) return;           // nobody watching -> don't burn CPU / API calls
  room._aiThinking = true;
  const delay = (room.ai.w && room.ai.b) ? 1200 : 900;
  setTimeout(async () => {
    let result = 'none';
    try { result = await runAIMove(room); }
    catch (e) { console.error('[AI] move failed:', e && e.message); }
    room._aiThinking = false;
    if ((result === 'moved' || result === 'stale') && rooms.has(room.id)) triggerAIMove(room);
  }, delay);
}

/** Human chat in a room -> online AI may answer. */
function onRoomChat(room, sender, text) {
  logChat(room, `${sender}: ${String(text).slice(0, 200)}`);
  if (!room.ai) return;
  const seats = ['w', 'b'].map(c => aiSeat(room, c)).filter(seatOnline);
  if (!seats.length) return;
  const cooldown = AIConf.get().chatCooldownMs || 4000;
  if (Date.now() - (room._aiChatAt || 0) < cooldown) return;

  const humansSeated = [room.whiteName, room.blackName].filter(n => n && !isAIName(room, n)).length;
  const mentioned = seats.find(s => String(text).toLowerCase().includes(s.name.toLowerCase()));
  if (!mentioned && humansSeated > 1) return;   // humans talking to each other
  const seat = mentioned || seats[Math.floor(Math.random() * seats.length)];

  room._aiChatAt = Date.now();
  AIOnline.chatReply(room, seat, sender, text, room._chatLog).then(reply => {
    if (reply && rooms.has(room.id) && seatOnline(seat) && hasAnyAI(room)) aiSay(room, seat, reply);
  }).catch(e => onlineFailure(room, seat, e));
}

/** Connectivity watchdog: if the internet drops, online AIs go offline right away. */
function startAIWatchdog() {
  const t = setInterval(() => {
    let anyOnline = false;
    for (const r of rooms.values()) if (BOARD_GAMES.includes(r.gameType) && ['w', 'b'].some(c => seatOnline(aiSeat(r, c)))) anyOnline = true;
    if (!anyOnline) return;
    dns.promises.lookup('generativelanguage.googleapis.com').catch(() => {
      for (const r of rooms.values()) for (const c of ['w', 'b']) {
        const s = aiSeat(r, c);
        if (seatOnline(s)) applyFallback(r, s, 'network');
      }
    });
  }, 15000);
  if (t.unref) t.unref();
}
startAIWatchdog();

/** Reset the board of a room (keeps seats). */
function resetBoard(room) {
  if (room.gameType === 'chess') { room.game = new Chess(); room.selection = { w: null, b: null }; }
  else if (room.gameType === 'connect4') room.c4 = C4.newState();
  else room.ttt = { board: Array(9).fill(null), turn: 'X', winner: null, winningLine: null };
  clearDrawOffer(room);
  room.undoRequestedBy = null; room.restartRequestedBy = null;
  room.winner = null; room.resultRecorded = false;
  const full = !!(room.whiteName && room.blackName);
  room.gameStatus = full ? 'playing' : 'waiting';
  room.startTime = full ? Date.now() : null;
}

// ============================================
// DISCONNECT / LISTS / BROADCASTS
// ============================================
function scheduleDisconnectForfeit(username, roomId) {
  if (disconnectTimers.has(username)) return;
  const timerId = setTimeout(() => {
    disconnectTimers.delete(username);
    const room = rooms.get(roomId);
    if (!room) return;

    for (const p of players.values()) {
      if (p.name === username && p.isOnline) return;
    }
    if (room.gameStatus !== 'playing') return;

    const isWhite = room.whiteName === username;
    const isBlack = room.blackName === username;
    if (!isWhite && !isBlack) return;

    const winner = isWhite ? room.blackName : room.whiteName;
    if (!winner) return;

    room.gameStatus = 'finished';
    room.winner = winner;
    if (room.gameType === 'chess') {
      room.game.status = 'checkmate';
      room.game.winner = isWhite ? 'b' : 'w';
    }
    clearDrawOffer(room);
    recordGameResultOnce(room, winner);
    ActivityLog.log(`${username} forfeited (30s disconnect timeout) in "${room.name}".`, username, 'disconnect_forfeit', 'game');
    broadcastRoomState(room.id);
    broadcast(JSON.stringify({ type: 'system', text: `${username} forfeited due to disconnect.` }));
  }, 30000);
  disconnectTimers.set(username, { timeoutId: timerId, roomId, disconnectAt: Date.now() });
}

function cancelDisconnectForfeit(username) {
  const entry = disconnectTimers.get(username);
  if (!entry) return false;
  clearTimeout(entry.timeoutId);
  disconnectTimers.delete(username);
  return true;
}
function getRoomsList() {
  const list = [];
  for (const r of rooms.values()) {
   if (r.gameType === 'skybound') {
  const sky = r.skybound;
  list.push({
    id: r.id, name: r.name, gameType: 'skybound',
    hostName: r.hostName || '—',
    white: null, black: null,
    racerCount: sky ? (sky.playerOrder || []).length : 0,
    spectators: r.spectatorNames.length,
    status: r.raceStatus || 'skybound_lobby',
    raceStatus: r.raceStatus || 'skybound_lobby'
  });
} else if (r.gameType === 'flappy') {
  list.push({
    id: r.id, name: r.name, gameType: 'flappy',     hostName: r.hostName || '—',
        white: r.racers[0] ? { id: r.racers[0].name, name: r.racers[0].name } : null,
        black: r.racers[1] ? { id: r.racers[1].name, name: r.racers[1].name } : null,
        racerCount: r.racers.length,
        spectators: r.spectatorNames.filter(n => !r.racers.find(rc => rc.name === n)).length,
        status: r.raceStatus,
        startTime: r.raceStartAt,
        raceStatus: r.raceStatus
      });
    } else {
      list.push({
        id: r.id, name: r.name, gameType: r.gameType,
        hostName: r.hostName || '—',
        white: r.whiteName || null, black: r.blackName || null,
        spectators: r.spectatorNames.length,
        status: r.gameStatus, startTime: r.startTime
      });
    }
  }
  return list;
}

function gameLabel(gameType) {
  if (gameType === 'tictactoe') return 'Tic-Tac-Toe';
  if (gameType === 'connect4')  return 'Connect Four';
  if (gameType === 'flappy')    return 'Flappy Bird';
  if (gameType === 'skybound')  return 'Skybound';
  return 'Chess';
}

// Safe list for non-admins: username, status (online + what they're doing), no room names.
function getLiteUsersList() {
  const list = Auth.getUsersList();
  list.forEach(u => {
    u.isOnline = false; u.activity = 'Offline';
    for (const p of players.values()) {
      if (p.name === u.username && p.isOnline) {
        u.isOnline = true;
        u.activity = (p.roomId && rooms.has(p.roomId)) ? gameLabel(rooms.get(p.roomId).gameType) : 'Lobby';
        break;
      }
    }
  });
  return list;
}

function getDetailedUsersList() {
  const list = Auth.getUsersList();
  list.forEach(u => {
    u.isOnline = false;
    u.location = 'Offline';
    u.activity = 'Offline';
    u.roomId = null;
    for (const p of players.values()) {
      if (p.name === u.username && p.isOnline) {
        u.isOnline = true;
        if (p.roomId && rooms.has(p.roomId)) {
          const r = rooms.get(p.roomId);
          const isWhite = r.whiteName === u.username;
          const isBlack = r.blackName === u.username;
          const isSpec  = r.spectatorNames.includes(u.username);
          const roleNames = r.gameType === 'tictactoe' ? ['X', 'O']
                          : r.gameType === 'connect4'  ? ['Red', 'Yellow']
                          : ['White', 'Black'];
          const role = isWhite ? roleNames[0]
                     : isBlack ? roleNames[1]
                     : isSpec  ? 'Spectator' : '?';
          u.activity = gameLabel(r.gameType);
          u.location = `${u.activity} • ${role} — ${r.name}`;
          u.roomId = r.id;
        } else {
          u.activity = 'Lobby';
          u.location = 'In Lobby';
        }
        break;
      }
    }
  });
  return list;
}

function getUserProfileDetails(targetName, viewerName) {
  const key = Auth.getUserKey(targetName);
  if (!key) return null;
  const u = Auth.getUser(key);
  if (!u) return null;

  const isAdmin = Auth.isAdminUser(viewerName);
  const isSelf = viewerName === key;
  const canSeeSensitive = isAdmin || isSelf;

  let isOnline = false, location = 'Offline', activity = 'Offline', roomId = null;
  for (const p of players.values()) {
    if (p.name === key && p.isOnline) {
      isOnline = true;
      if (p.roomId && rooms.has(p.roomId)) {
        const r = rooms.get(p.roomId);
        activity = gameLabel(r.gameType);
        location = `${activity} — ${r.name}`;
        roomId = r.id;
      } else {
        activity = 'Lobby'; location = 'In Lobby';
      }
      break;
    }
  }

  return {
    username: key,
    color: u.color || '#ffffff',
    isLocked: !!u.isLocked,
    isAdmin: !!u.isAdmin,
    isSelf,
    hasPassword: canSeeSensitive ? !!u.password : false,
    createdAt: u.createdAt || null,
    stats: u.stats || {
      chess:     { wins: 0, losses: 0, draws: 0, played: 0 },
      tictactoe: { wins: 0, losses: 0, draws: 0, played: 0 },
      connect4:  { wins: 0, losses: 0, draws: 0, played: 0 }
    },
    gameHistory: Array.isArray(u.gameHistory)
      ? u.gameHistory.slice(0, canSeeSensitive ? 50 : 10)
      : [],
    isOnline, activity, location, roomId
  };
}

function getRoomDetails(roomId, viewerName) {
  const r = rooms.get(roomId);
  if (!r) return null;
  const details = {
    id: r.id, name: r.name, gameType: r.gameType, hostName: r.hostName,
    inviteCode: r.inviteCode || null,
    white: r.whiteName ? { id: r.whiteName, name: r.whiteName } : null,
    black: r.blackName ? { id: r.blackName, name: r.blackName } : null,
    spectators: r.spectatorNames.map(n => ({ id: n, name: n })),
    startTime: r.startTime, restartRequestedBy: r.restartRequestedBy || null,
    drawRequestedBy: r.drawRequestedBy || null,
    drawRequestedAt: r.drawRequestedAt || null,
    undoRequestedBy: r.undoRequestedBy || null,
    selection: r.selection || { w: null, b: null }, gameStatus: r.gameStatus, winner: r.winner,
    showIndicatorsWhite: r.showIndicatorsWhite !== false,
    showIndicatorsBlack: r.showIndicatorsBlack !== false,
    ai: { w: publicSeat(r.ai && r.ai.w), b: publicSeat(r.ai && r.ai.b) },
    dualAI: !!r.dualAI,
    aiKeyConfigured: AIConf.hasKey()
  };
  if (r.gameType === 'chess') {
    const isViewersTurn =
      viewerName === undefined ||
      (viewerName !== null && (
        (r.game.turn === 'w' && r.whiteName === viewerName) ||
        (r.game.turn === 'b' && r.blackName === viewerName)
      ));

    details.gameState = {
      board: r.game.board,
      turn: r.game.turn,
      status: r.game.status,
      winner: r.game.winner,
      legalMoves: isViewersTurn ? r.game.generateMoves(r.game.turn) : [],
      moveHistory: r.game.moveHistory,
      lastMove: r.game.lastMove,
      inCheck: { w: r.game.isCheck('w'), b: r.game.isCheck('b') }
    };
  } else if (r.gameType === 'tictactoe') {
    details.tttState = r.ttt;
  } else if (r.gameType === 'connect4') {
    details.c4State = r.c4;
 } else if (r.gameType === 'flappy') {
  details.allowSoloStart = !!r.allowSoloStart;
  details.racers = (r.racers || []).map(rc => ({
    name: rc.name, score: rc.score, alive: rc.alive, birdY: rc.birdY
  }));
  details.raceStatus = r.raceStatus;
  details.rankings = r.rankings || null;
  details.raceStartAt = r.raceStartAt;
  details.raceEndAt = r.raceEndAt;
} else if (r.gameType === 'skybound') {
  details.allowSoloStart = !!(r.allowSoloStart || (r.skybound && r.skybound.allowSoloStart));
  details.racers = (r.racers || []).map(rc => ({
    name: rc.name, score: rc.score, alive: rc.alive, birdY: rc.birdY
  }));
  details.raceStatus = r.raceStatus;
  details.raceStartAt = r.raceStartAt;
  details.raceEndAt = r.raceEndAt;
  if (r.skybound) {
    const sky = r.skybound;
    details.skybound = {
      state: sky.state,
      difficulty: sky.difficulty,
      roomId: r.id,
      hostName: r.hostName,
      players: (sky.playerOrder || []).map(id => {
        const sp = sky.players[id];
        if (!sp) return null;
        return {
          id: sp.id, name: sp.name, lane: sp.lane, color: sp.color,
          ready: sp.ready, state: sp.state,
          hearts: sp.hearts, score: sp.score
        };
      }).filter(Boolean)
    };
  }
}
return details;
}

function broadcastRoomsList() {
  broadcast(JSON.stringify({ type: 'rooms_list', rooms: getRoomsList() }));
}

function broadcastRoomState(roomId) {
  const r = rooms.get(roomId); if (!r) return;
  const inRoomNames = [
    r.whiteName,
    r.blackName,
    ...r.spectatorNames,
    ...((r.racers || []).map(rc => rc.name)),
    ...(r.gameType === 'skybound' && r.skybound && r.skybound.playerOrder
      ? r.skybound.playerOrder.map(id => {
          const sp = r.skybound.players[id];
          return sp ? sp.name : null;
        })
      : [])
  ].filter(Boolean);

  for (const pId of players.keys()) {
    const p = players.get(pId);
    if (!inRoomNames.includes(p.name)) continue;
    const state = { type: 'room_state', room: getRoomDetails(roomId, p.name) };
    sendToSocket(pId, state);
  }
}

function broadcastUsersList() {
  // Everyone gets the lite list (with online status); admin sockets then get the detailed one.
  broadcast(JSON.stringify({ type: 'users_list', users: getLiteUsersList() }));
  let detailed = null;
  for (const [sId, p] of players.entries()) {
    if (p && Auth.isAdminUser(p.name)) {
      if (!detailed) detailed = getDetailedUsersList();
      sendToSocket(sId, { type: 'users_list', users: detailed });
    }
  }
}

function leaveRoom(player) {
  const room = rooms.get(player.roomId);
  if (!room) { player.roomId = null; return; }

 if (room.gameType === 'flappy' || room.gameType === 'skybound') {
  room.racers = (room.racers || []).filter(rc => rc.name !== player.name);
  room.spectatorNames = room.spectatorNames.filter(n => n !== player.name);

  if (room.gameType === 'skybound' && room.skybound) {
    const sky = room.skybound;
    for (const id in sky.players) {
      if (sky.players[id].name === player.name) {
        delete sky.players[id];
        sky.playerOrder = (sky.playerOrder || []).filter(x => x !== id);
        break;
      }
    }
  }

  player.roomId = null;

  if (room.hostName === player.name) {
    const skyNext = room.gameType === 'skybound' && room.skybound && room.skybound.playerOrder[0];
    const skyName = skyNext && room.skybound.players[skyNext] ? room.skybound.players[skyNext].name : null;
    room.hostName = (room.racers[0] && room.racers[0].name) || skyName || room.spectatorNames[0] || null;
  }

  const stillHasPlayers =
    room.spectatorNames.length > 0 ||
    (room.racers && room.racers.length > 0) ||
    (room.gameType === 'skybound' && room.skybound && (room.skybound.playerOrder || []).length > 0);

  if (!stillHasPlayers) rooms.delete(room.id);

  broadcastRoomsList();
  if (rooms.has(room.id)) broadcastRoomState(room.id);
  return;
}

const wasPlaying = room.gameStatus === 'playing';
  if (room.whiteName === player.name) room.whiteName = null;
  else if (room.blackName === player.name) room.blackName = null;
  else room.spectatorNames = room.spectatorNames.filter(n => n !== player.name);

  player.roomId = null;

  if (wasPlaying) {
    room.gameStatus = 'waiting';
    room.winner = null;
    if (room.gameType === 'chess') {
      room.game.status = 'playing';
      room.game.winner = null;
    } else if (room.gameType === 'tictactoe') {
      room.ttt.winner = null;
    } else if (room.gameType === 'connect4') {
      room.c4.winner = null;
      room.c4.winningLine = null;
    }
    clearDrawOffer(room);

    const remaining = [room.whiteName, room.blackName, ...room.spectatorNames].filter(Boolean);
    for (const pId of players.keys()) {
      const pl = players.get(pId);
      if (remaining.includes(pl.name)) {
        sendToSocket(pId, {
          type: 'system',
          text: `${player.name} left the game. Waiting for a new player or restart.`
        });
      }
    }
  }

  ActivityLog.log(`${player.name} left "${room.name}".`, player.name, 'leave_room', 'game');

  broadcastRoomsList();
  broadcastRoomState(room.id);
}

module.exports = {
  players, rooms,
  Auth, ActivityLog, Chess, AI, // <-- AI EXPORTED
  broadcast, sendToSocket,
  checkTicTacToeWinner, undoChessMove, undoTTTMove, undoC4Move, finishC4IfOver, C4, gameLabel,
  recordGameResultOnce, recomputeHost,
  updateRoomsForRename,
  scheduleDisconnectForfeit, cancelDisconnectForfeit,
  checkRateLimit, resetRateLimit,
  generateRoomCode, clearDrawOffer,
  triggerAIMove, onRoomChat, resetBoard,
  newAISeat, aiSeat, hasAnyAI, setAISeat, clearAISeat, uniqueAIName, publicSeat, seatOnline,
  applyFallback, onlineFailure, sendToRoom, AIOnline, BOARD_GAMES,
  getRoomsList, getDetailedUsersList, getLiteUsersList, getUserProfileDetails, getRoomDetails,
  broadcastRoomsList, broadcastRoomState, broadcastUsersList,
  leaveRoom
};