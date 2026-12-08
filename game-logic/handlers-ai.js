/**
 * @file game-logic/handlers-ai.js
 *  - ai_config        : host/admin edits an AI seat (name, level, online on/off)
 *  - admin_set_dual_ai: admin (mod menu) puts TWO AIs in the room (AI vs AI), synced on/off
 */
const core = require('./core.js');
const { players, rooms, Auth, ActivityLog, sendToSocket, broadcastRoomState, broadcastRoomsList } = core;

function err(client, text) { sendToSocket(client.socketId, { type: 'error', text }); return true; }

function cleanName(raw) {
  return String(raw || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);
}

function handleAI(client, msg) {
  const type = msg.type;
  if (type !== 'ai_config' && type !== 'admin_set_dual_ai') return false;

  const p = players.get(client.socketId);
  if (!p) return err(client, 'Session expired.');
  const room = rooms.get(msg.roomId || p.roomId);
  if (!room || !core.BOARD_GAMES.includes(room.gameType)) return err(client, 'No AI game room.');
  const isAdmin = Auth.isAdminUser(p.name);

  // ------------------------------------------------ dual AI (mod menu)
  if (type === 'admin_set_dual_ai') {
    if (!isAdmin) return err(client, 'Admin only.');
    room.ai = room.ai || { w: null, b: null };
    const want = !!msg.state;
    if (want === !!room.dualAI) { broadcastRoomState(room.id); return true; }

    if (want) {
      const prev = { w: null, b: null };
      for (const c of ['w', 'b']) {
        if (room.ai[c]) continue;
        const key = c === 'w' ? 'whiteName' : 'blackName';
        const human = room[key];
        if (human) {                       // displace the human to spectators (remembered)
          prev[c] = human;
          if (!room.spectatorNames.includes(human)) room.spectatorNames.push(human);
          room[key] = null;
        }
      }
      room._dualPrev = prev;
      for (const c of ['w', 'b']) {
        if (!room.ai[c]) core.setAISeat(room, c, core.newAISeat(core.uniqueAIName(room, 'AI Bot ' + (c === 'w' ? '1' : '2')), 'medium'));
      }
      room.dualAI = true;
    } else {
      const prev = room._dualPrev || { w: null, b: null };
      for (const c of ['w', 'b']) core.clearAISeat(room, c);
      for (const c of ['w', 'b']) {
        const key = c === 'w' ? 'whiteName' : 'blackName';
        const n = prev[c];
        if (n && !room[key] && room.spectatorNames.includes(n)) {
          room[key] = n;
          room.spectatorNames = room.spectatorNames.filter(x => x !== n);
        }
      }
      room.dualAI = false;
      room._dualPrev = null;
    }
    core.resetBoard(room);
    ActivityLog.log(`Admin turned Dual AI ${want ? 'ON' : 'OFF'} in "${room.name}".`, p.name, 'dual_ai', 'admin');
    core.sendToRoom(room, { type: 'system', text: want ? '🤖🤖 Dual AI ON — AI vs AI.' : 'Dual AI OFF.' });
    broadcastRoomState(room.id);
    broadcastRoomsList();
    if (room.gameStatus === 'playing') core.triggerAIMove(room);
    return true;
  }

  // ------------------------------------------------ ai_config
  if (p.name !== room.hostName && !isAdmin) return err(client, 'Only the host or admin can change the AI.');
  const color = msg.seat === 'w' || msg.seat === 'b' ? msg.seat : null;
  const seat = color && core.aiSeat(room, color);
  if (!seat) return err(client, 'That seat is not an AI.');

  if (typeof msg.level === 'string') {
    if (!['easy', 'medium', 'hard'].includes(msg.level)) return err(client, 'Bad level.');
    seat.level = msg.level;
    ActivityLog.log(`${p.name} set AI "${seat.name}" to ${msg.level}.`, p.name, 'ai_level', 'game');
  }

  if (typeof msg.name === 'string') {
    const nm = cleanName(msg.name);
    const low = nm.toLowerCase();
    if (!nm) return err(client, 'AI name cannot be empty.');
    if (low === 'draw' || low === 'waiting...' || low === 'empty') return err(client, 'That name is reserved.');
    const other = core.aiSeat(room, color === 'w' ? 'b' : 'w');
    const clash = (Auth.getUserKey && Auth.getUserKey(nm)) ||
      roomNames(room).some(n => n.toLowerCase() === low && n !== seat.name) ||
      (other && other.name.toLowerCase() === low);
    if (clash) return err(client, 'That name is already used by someone.');
    if (nm !== seat.name) {
      const old = seat.name;
      seat.name = nm;
      room[color === 'w' ? 'whiteName' : 'blackName'] = nm;
      if (room.winner === old) room.winner = nm;
      ActivityLog.log(`${p.name} renamed AI "${old}" to "${nm}".`, p.name, 'ai_rename', 'game');
    }
  }

  if (typeof msg.online === 'boolean') {
    if (!msg.online) {
      seat.online = false; seat.fallback = null; seat.checking = false;
    } else {
      if (!require('./ai-config.js').hasKey()) { err(client, 'Walang API key. Ilagay sa ai-config.json.'); }
      else {
        seat.online = true; seat.fallback = null; seat.checking = true;
        core.AIOnline.ping().then(() => { seat.checking = false; })
          .catch(e => { seat.checking = false; core.onlineFailure(room, seat, e); })
          .finally(() => { if (rooms.has(room.id)) { broadcastRoomState(room.id); core.triggerAIMove(room); } });
      }
    }
  }

  broadcastRoomState(room.id);
  broadcastRoomsList();
  return true;
}

function roomNames(room) {
  return [room.whiteName, room.blackName, room.hostName, ...room.spectatorNames].filter(Boolean);
}

module.exports = { handleAI };
