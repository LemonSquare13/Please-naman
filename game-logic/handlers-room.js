/**
 * @file game-logic/handlers-room.js
 */

const core = require('./core.js');
let Sky = null;
try { Sky = require('./skybound-core.js'); } catch (_) { Sky = null; }

const {
  players, rooms,
  Auth, ActivityLog, Chess,
  sendToSocket,
  getRoomsList, getRoomDetails,
  broadcastRoomsList, broadcastRoomState,
  leaveRoom
} = core;
function handleRoom(client, msg) {
  const type = msg.type;

  if (type === 'create_room') {
    const p = players.get(client.socketId); if (!p) return true;

    if (p.isGuest) {
      sendToSocket(client.socketId, { type: 'error', text: 'Guests cannot create rooms. Create an account to host.' });
      return true;
    }

    if (p.roomId && rooms.has(p.roomId)) {
      const oldRoom = rooms.get(p.roomId);
      leaveRoom(p);
      if (oldRoom && !oldRoom.whiteName && !oldRoom.blackName && oldRoom.spectatorNames.length === 0) {
        rooms.delete(oldRoom.id);
      }
      broadcastRoomsList();
    }

    const roomId = 'room_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const gameType = msg.gameType || 'chess';
    const enableAI = !!msg.enableAI;
     // IDAGDAG ITO:
      if (gameType === 'flappy') {
        const newRoom = {
          id: roomId, name: msg.name || `${p.name}'s Flappy Room`, gameType: 'flappy',
          hostName: p.name, inviteCode: core.generateRoomCode(),
          racers: [], spectatorNames: [p.name], raceStatus: 'lobby',
          raceStartAt: null, raceEndAt: null, rankings: null
        };
        rooms.set(roomId, newRoom);
        p.roomId = roomId;
        ActivityLog.log(`${p.name} created a Flappy room "${newRoom.name}".`, p.name, 'create_room', 'game');
        broadcastRoomsList();
        sendToSocket(client.socketId, { type: 'joined_room', room: getRoomDetails(roomId, p.name) });
        return true;
      }

      // ... existing chess/ttt logic ...

    const newRoom = {
      id: roomId, name: msg.name || `${p.name}'s Room`, gameType,
      hostName: p.name,
      inviteCode: core.generateRoomCode(),
      whiteName: p.name, 
      blackName: enableAI ? 'AI Bot' : null,
      ai: { w: null, b: enableAI ? core.newAISeat('AI Bot', 'medium') : null },
      dualAI: false,
      spectatorNames: [],
      startTime: null,
      restartRequestedBy: null, drawRequestedBy: null, drawRequestedAt: null, drawTimeoutId: null,
      undoRequestedBy: null,
      selection: { w: null, b: null },
      gameStatus: (enableAI) ? 'playing' : 'waiting', 
      winner: null,
      showIndicatorsWhite: true, showIndicatorsBlack: true,
      resultRecorded: false
    };

    if (enableAI) newRoom.startTime = Date.now();

    if (gameType === 'chess') newRoom.game = new Chess();
    else if (gameType === 'connect4') newRoom.c4 = core.C4.newState();
    else newRoom.ttt = { board: Array(9).fill(null), turn: 'X', winner: null, winningLine: null };

    rooms.set(roomId, newRoom);
    p.roomId = roomId;

    ActivityLog.log(`${p.name} created a room "${newRoom.name}" (AI: ${enableAI}).`, p.name, 'create_room', 'game');
    broadcastRoomsList();
    sendToSocket(client.socketId, { type: 'joined_room', room: getRoomDetails(roomId, p.name) });
    
    if (enableAI) core.triggerAIMove(newRoom);

    return true;
  }

 if (type === 'toggle_ai') {
  const p = players.get(client.socketId);
  if (!p || !p.roomId) return true;
  const room = rooms.get(p.roomId);
  if (!room) return true;

  if (room.gameType === 'flappy' || room.gameType === 'skybound') {
    sendToSocket(client.socketId, { type: 'error', text: 'AI toggle is not available in this game.' });
    return true;
  }

  if (p.name !== room.hostName) {     sendToSocket(client.socketId, { type: 'error', text: 'Only the host can toggle AI.' });
      return true;
    }

    const enable = !!msg.state;
    let changed = false;
    room.ai = room.ai || { w: null, b: null };

    if (enable) {
      if (!room.blackName) { core.setAISeat(room, 'b', core.newAISeat(core.uniqueAIName(room, 'AI Bot'), 'medium')); changed = true; }
      else if (!room.whiteName) { core.setAISeat(room, 'w', core.newAISeat(core.uniqueAIName(room, 'AI Bot'), 'medium')); changed = true; }
    } else {
      if (room.ai.w) { core.clearAISeat(room, 'w'); changed = true; }
      if (room.ai.b) { core.clearAISeat(room, 'b'); changed = true; }
      room.dualAI = false;
    }

    if (changed) {
      if (room.whiteName && room.blackName) {
        room.gameStatus = 'playing';
        if (!room.startTime) room.startTime = Date.now();
      } else {
        room.gameStatus = 'waiting';
        room.startTime = null;
      }
      ActivityLog.log(`${p.name} toggled AI to ${enable ? 'ON' : 'OFF'}.`, p.name, 'toggle_ai', 'game');
      broadcastRoomState(room.id);
      broadcastRoomsList();
      if (room.gameStatus === 'playing') core.triggerAIMove(room);
    }
    return true;
  }

  if (type === 'join_room') {
    const room = rooms.get(msg.roomId);
    if (!room) {
      sendToSocket(client.socketId, { type: 'error', text: 'Room no longer exists.' });
      return true;
    }
    const p = players.get(client.socketId); if (!p) return true;

// FLAPPY / SKYBOUND OVERRIDE
if (room.gameType === 'flappy' || room.gameType === 'skybound') {
  if (!room.spectatorNames.includes(p.name)) {
    room.spectatorNames.push(p.name);
  }
  p.roomId = room.id;

  // NEW: If this is an active skybound lobby, auto-seat the player
  if (room.gameType === 'skybound' && room.skybound && Sky) {
    const sky = room.skybound;
    const canAutoJoin = sky.state === Sky.RS.LOBBY &&
                        !sky.players[client.socketId] &&
                        sky.playerOrder.length < Sky.SKY_CFG.MAX_PLAYERS;
    if (canAutoJoin) {
      sky.players[client.socketId] = Sky.makeSkyPlayer(client.socketId, p.name);
      sky.playerOrder.push(client.socketId);
    }
    const lobbyState = Sky.publicRoomState(room);
    if (lobbyState) {
      for (const [sId, pl] of players.entries()) {
        if (pl.roomId === room.id) {
          sendToSocket(sId, { type: 'sky_lobby_state', state: lobbyState });
        }
      }
    }
  }

  sendToSocket(client.socketId, { type: 'joined_room', room: getRoomDetails(room.id, p.name) });
  broadcastRoomsList();
  broadcastRoomState(room.id);
  return true;
}

    const wantsSeat = (msg.color === 'w' || msg.color === 'x' || msg.color === 'b' || msg.color === 'o');
    if (wantsSeat && p.isGuest) {
      sendToSocket(client.socketId, { type: 'error', text: 'Guests can only spectate. Create an account to play.' });
      return true;
    }

    if (p.roomId && p.roomId !== room.id) leaveRoom(p);

    if (msg.color === 'w' || msg.color === 'x') {
      if (room.whiteName && room.whiteName !== p.name && !(room.ai && room.ai.w)) {
        sendToSocket(client.socketId, { type: 'error', text: 'Seat is taken' }); return true;
      }
      if (room.ai && room.ai.w) { room.ai.w = null; room.dualAI = false; }
      room.whiteName = p.name;
      room.spectatorNames = room.spectatorNames.filter(n => n !== p.name);
    } else if (msg.color === 'b' || msg.color === 'o') {
      if (room.blackName && room.blackName !== p.name && !(room.ai && room.ai.b)) {
        sendToSocket(client.socketId, { type: 'error', text: 'Seat is taken' }); return true;
      }
      if (room.ai && room.ai.b) { room.ai.b = null; room.dualAI = false; }
      room.blackName = p.name;
      room.spectatorNames = room.spectatorNames.filter(n => n !== p.name);
    } else {
      if (!room.spectatorNames.includes(p.name)) room.spectatorNames.push(p.name);
    }

    if (!room.hostName) core.recomputeHost(room);
    p.roomId = room.id;

    if (room.whiteName && room.blackName && room.gameStatus === 'waiting') {
      room.gameStatus = 'playing';
      if (!room.startTime) room.startTime = Date.now();
      ActivityLog.log(`Game started in "${room.name}".`, p.name, 'game_start', 'game');
    }

    broadcastRoomsList();
    sendToSocket(client.socketId, { type: 'joined_room', room: getRoomDetails(room.id, p.name) });
    broadcastRoomState(room.id);
    if (room.gameStatus === 'playing') core.triggerAIMove(room);
    return true;
  }

  if (type === 'leave_room') {
    const p = players.get(client.socketId);
    if (p && p.roomId) {
      leaveRoom(p);
    }
    // Always acknowledge so a client stuck in a deleted/stale room can get out.
    sendToSocket(client.socketId, { type: 'left_room' });
    return true;
  }

if (type === 'delete_room' || type === 'delete_room_by_id') {
  const p = players.get(client.socketId);
  if (!p) { sendToSocket(client.socketId, { type: 'error', text: 'Session expired.' }); return true; }

  // Hanapin ang room base sa msg.roomId (galing sa lobby) o p.roomId (galing sa loob)
  let room = null;
  if (msg.roomId) room = rooms.get(msg.roomId);
  if (!room && p.roomId) room = rooms.get(p.roomId);
  
  // Fallback kung talagang wala
  if (!room) {
    for (const r of rooms.values()) {
      if (r.hostName === p.name || r.whiteName === p.name || r.blackName === p.name || r.spectatorNames.includes(p.name)) {
        room = r; break;
      }
    }
  }

  if (!room) { 
    sendToSocket(client.socketId, { type: 'error', text: 'Room not found.' }); 
    return true; 
  }

  const canDelete = room.hostName === p.name || Auth.isAdminUser(p.name);
  if (!canDelete) {
    sendToSocket(client.socketId, { type: 'error', text: 'Only the host or admin can delete this room.' });
    return true;
  }

 const inRoom = [
  room.whiteName,
  room.blackName,
  ...room.spectatorNames,
  ...((room.racers || []).map(rc => rc.name)),
  ...(room.gameType === 'skybound' && room.skybound && room.skybound.playerOrder
    ? room.skybound.playerOrder.map(id => {
        const sp = room.skybound.players[id];
        return sp ? sp.name : null;
      })
    : [])
].filter(Boolean); for (const uName of inRoom) {
    for (const [sId, pl] of players.entries()) {
      if (pl.name === uName) {
        sendToSocket(sId, { type: 'room_deleted' });
        pl.roomId = null;
        break;
      }
    }
  }

  ActivityLog.log(`${p.name} deleted room "${room.name}".`, p.name, 'delete_room', 'game');
  rooms.delete(room.id);
  broadcastRoomsList();
  return true;
}
  if (type === 'find_room_by_code') {
    const p = players.get(client.socketId);
    if (!p) return true;
    const code = String(msg.code || '').trim().toUpperCase();
    if (!code || code.length < 4) {
      sendToSocket(client.socketId, { type: 'error', text: 'Invalid room code.' });
      return true;
    }
    let found = null;
    for (const r of rooms.values()) {
      if (r.inviteCode && r.inviteCode.toUpperCase() === code) { found = r; break; }
    }
    if (!found) {
      sendToSocket(client.socketId, { type: 'error', text: 'No room found with that code.' });
      return true;
    }
    sendToSocket(client.socketId, { type: 'room_found', roomId: found.id });
    return true;
  }

if (type === 'toggle_selection_indicator') {
  const p = players.get(client.socketId);
  if (!p || !p.roomId) return true;
  const room = rooms.get(p.roomId);
  if (!room) return true;

  if (p.name === room.whiteName) room.showIndicatorsWhite = !!msg.state;
  else if (p.name === room.blackName) room.showIndicatorsBlack = !!msg.state;
  
  broadcastRoomState(room.id);
  return true;
}

  if (type === 'select_square') {
    const p = players.get(client.socketId);
    if (!p || !p.roomId) return true;
    const room = rooms.get(p.roomId);
    if (!room || room.gameType !== 'chess') return true;

    if (p.name === room.whiteName) room.selection.w = msg.square;
    else if (p.name === room.blackName) room.selection.b = msg.square;

    const inRoomNames = [room.whiteName, room.blackName, ...room.spectatorNames].filter(Boolean);
    for (const pId of players.keys()) {
      const pl = players.get(pId);
      if (!inRoomNames.includes(pl.name)) continue;
      sendToSocket(pId, { type: 'room_state', room: getRoomDetails(room.id, pl.name) });
    }
    return true;
  }

  if (type === 'kick_player') {
    const p = players.get(client.socketId);
    if (!p || !p.roomId) return true;
    const room = rooms.get(p.roomId);
    if (!room) return true;

    const isHost  = p.name === room.hostName;
    const isAdmin = Auth.isAdminUser(p.name);
    if (!isHost && !isAdmin) {
      sendToSocket(client.socketId, { type: 'error', text: 'Only the host or admin can kick.' });
      return true;
    }
    if (msg.targetName === p.name) {
      sendToSocket(client.socketId, { type: 'error', text: 'You cannot kick yourself.' });
      return true;
    }

    if (msg.targetName === room.whiteName) room.whiteName = null;
    else if (msg.targetName === room.blackName) room.blackName = null;
    else room.spectatorNames = room.spectatorNames.filter(n => n !== msg.targetName);

    for (const [sId, pl] of players.entries()) {
      if (pl.name === msg.targetName) {
        sendToSocket(sId, { type: 'kicked_from_room', text: `You were kicked by ${p.name}.` });
        pl.roomId = null;
      }
    }

    if (room.hostName === msg.targetName) core.recomputeHost(room);

    ActivityLog.log(`${p.name} kicked ${msg.targetName} from "${room.name}".`, p.name, 'kick_player', 'game');
    broadcastRoomState(room.id);
    broadcastRoomsList();
    return true;
  }

  if (type === 'admin_join_room') {
    const loggedUsername = Auth.getUsernameBySocket(client.socketId);
    if (!Auth.isAdminUser(loggedUsername)) {
      sendToSocket(client.socketId, { type: 'error', text: 'Admin only.' }); return true;
    }
    const room = rooms.get(msg.roomId);
    if (!room) { sendToSocket(client.socketId, { type: 'error', text: 'Room no longer exists.' }); return true; }

    const p = players.get(client.socketId); if (!p) return true;
    if (p.roomId && p.roomId !== room.id) leaveRoom(p);

    if (!room.spectatorNames.includes(p.name) && room.whiteName !== p.name && room.blackName !== p.name) {
      room.spectatorNames.push(p.name);
    }
    p.roomId = room.id;

    sendToSocket(client.socketId, { type: 'joined_room', room: getRoomDetails(room.id, p.name) });
    broadcastRoomState(room.id);
    return true;
  }

  return false;
}

module.exports = { handleRoom };