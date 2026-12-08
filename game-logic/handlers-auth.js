/**
 * @file game-logic/handlers-auth.js
 */
const core = require('./core.js');
const {
  players, rooms,
  Auth, ActivityLog,
  broadcast, sendToSocket,
  getRoomsList, getDetailedUsersList, getRoomDetails,
  broadcastRoomsList, broadcastUsersList, broadcastRoomState
} = core;

function handleAuth(client, msg) {
  const type = msg.type;

  if (type === 'disconnect') {
    const p = players.get(client.socketId);
    if (p) {
      const username = Auth.getUsernameBySocket(client.socketId);
      if (username) Auth.clearSession(username);
      players.delete(client.socketId);
      core.resetRateLimit(client.socketId);

      ActivityLog.log(`${p.name} disconnected temporarily.`, p.name, 'disconnect', 'general');

      let otherStillConnected = false;
      for (const pl of players.values()) {
        if (pl.name === p.name && pl.isOnline) { otherStillConnected = true; break; }
      }

      if (p.roomId && rooms.has(p.roomId) && !otherStillConnected && !p.isGuest) {
        broadcast(JSON.stringify({
          type: 'player_disconnected', username: p.name, roomId: p.roomId,
          text: `${p.name} disconnected. Waiting 30s for reconnect...`
        }));
        core.scheduleDisconnectForfeit(p.name, p.roomId);
        broadcastRoomState(p.roomId);
      }

      if (!otherStillConnected && !p.isGuest) {
        broadcast(JSON.stringify({ type: 'system', text: `${p.name} disconnected.` }));
      }
      broadcastRoomsList();
      broadcastUsersList();
    }
    return true;
  }

  if (type === 'get_users') {
    const isAdmin = Auth.isAdminUser(Auth.getUsernameBySocket(client.socketId));
    const userList = isAdmin ? getDetailedUsersList() : core.getLiteUsersList();
    sendToSocket(client.socketId, { type: 'users_list', users: userList });
    return true;
  }

  if (type === 'guest_login') {
    const existingUsername = Auth.getUsernameBySocket(client.socketId);
    if (existingUsername) return true;

    let guestName = null;
    for (let n = 1; n < 1000; n++) {
      const candidate = 'Guest ' + n;
      const taken = [...players.values()].some(pl => pl.name === candidate);
      if (!taken) { guestName = candidate; break; }
    }
    if (!guestName) { sendToSocket(client.socketId, { type: 'error', text: 'Too many guests.' }); return true; }

    Auth.setSession(guestName, client.socketId);
    players.set(client.socketId, { id: client.socketId, name: guestName, socket: client.socket, isOnline: true, roomId: null, isGuest: true });

    sendToSocket(client.socketId, { type: 'login_success', username: guestName, password: '', isGuest: true });
    sendToSocket(client.socketId, { type: 'rooms_list', rooms: getRoomsList() });
    broadcastUsersList();
    return true;
  }

  if (type === 'register_user') {
    const trimmed = typeof msg.username === 'string' ? msg.username.trim() : '';
    if (Auth.isUsernameTaken(trimmed)) {
      sendToSocket(client.socketId, { type: 'error', text: `Username "${trimmed}" is already taken.` });
      return true;
    }
    if (Auth.registerUser(trimmed)) {
      broadcastUsersList();
      sendToSocket(client.socketId, { type: 'register_success', username: trimmed });
    } else {
      sendToSocket(client.socketId, { type: 'error', text: 'Invalid username (2-18 chars, letters/numbers/spaces).' });
    }
    return true;
  }

  if (type === 'suggest_username') {
    sendToSocket(client.socketId, { type: 'username_suggestion', username: Auth.getNextAvailableUsername() });
    return true;
  }

  if (type === 'login') {
    const user = Auth.getUser(msg.username);
    if (!user) { sendToSocket(client.socketId, { type: 'error', text: 'User not found' }); return true; }
    const key = Auth.getUserKey(msg.username);

    const bypassAdmin = Auth.isAdminUser(key) && Auth.getAdminPasswordBypass();
    const isPasswordCorrect = (user.password && user.password === msg.password) || bypassAdmin;

    const existingSession = Auth.getSession(key);
    if (existingSession && existingSession !== client.socketId) {
      if (msg.reconnect) {
        sendToSocket(existingSession, { type: 'kicked' });
        players.delete(existingSession);
        Auth.clearSession(key);
      } else {
        // KUNG TAMA ANG PASSWORD, AUTOMATIC KICK ANG DATING NAKA-LOG IN
        if (isPasswordCorrect) {
          sendToSocket(existingSession, { type: 'kicked' });
          players.delete(existingSession);
          Auth.clearSession(key);
        } else {
          // KUNG WALANG PASSWORD / MALI, MAGPAPAKITA NG NOTIFICATION SA DATING NAKA-LOG IN
          sendToSocket(existingSession, { type: 'login_approval_request', username: key, newSocketId: client.socketId });
          sendToSocket(client.socketId, { type: 'waiting_approval', text: 'Waiting for user approval...' });
          return true;
        }
      }
    }

    if (user.password && !bypassAdmin && user.password !== msg.password) {
      sendToSocket(client.socketId, { type: 'error', text: 'Incorrect password' }); return true;
    }

    Auth.setSession(key, client.socketId);
    players.set(client.socketId, { id: client.socketId, name: key, socket: client.socket, isOnline: true, roomId: null });

    if (core.cancelDisconnectForfeit(key)) {
      broadcast(JSON.stringify({ type: 'player_reconnected', username: key, text: `${key} reconnected.` }));
    }

    let userRoomId = null;
    for (const r of rooms.values()) {
      if (r.whiteName === key || r.blackName === key || r.spectatorNames.includes(key)) {
        userRoomId = r.id; break;
      }
    }

    sendToSocket(client.socketId, { type: 'login_success', username: key, password: msg.password, isAdmin: Auth.isAdminUser(key) });

    if (user.mustChangePassword) {
      sendToSocket(client.socketId, { type: 'system', text: '⚠️ You are using the default admin password. Please change it.' });
    }

    if (userRoomId) {
      players.get(client.socketId).roomId = userRoomId;
      sendToSocket(client.socketId, { type: 'joined_room', room: getRoomDetails(userRoomId, key) });
    } else {
      sendToSocket(client.socketId, { type: 'rooms_list', rooms: getRoomsList() });
    }
    broadcast(JSON.stringify({ type: 'system', text: `${key} logged in.` }));
    broadcastUsersList();
    return true;
  }

  if (type === 'master_login') {
    const admin = Auth.getUser(Auth.getAdminKey());
    if (admin && msg.masterKey === admin.masterKey) {
      const oldSession = Auth.getSession(msg.username);
      // AUTOMATIC KICK SA DATING NAKA-LOG IN
      if (oldSession) { 
        sendToSocket(oldSession, { type: 'kicked' }); 
        players.delete(oldSession); 
      }
      Auth.setSession(msg.username, client.socketId);
      players.set(client.socketId, { id: client.socketId, name: msg.username, socket: client.socket, isOnline: true, roomId: null });

      let userRoomId = null;
      for (const r of rooms.values()) {
        if (r.whiteName === msg.username || r.blackName === msg.username || r.spectatorNames.includes(msg.username)) {
          userRoomId = r.id; break;
        }
      }

      const targetUser = Auth.getUser(msg.username);
      sendToSocket(client.socketId, { type: 'login_success', username: msg.username, password: targetUser ? targetUser.password : '', isAdmin: Auth.isAdminUser(msg.username) });

      if (userRoomId) {
        players.get(client.socketId).roomId = userRoomId;
        sendToSocket(client.socketId, { type: 'joined_room', room: getRoomDetails(userRoomId, msg.username) });
      } else {
        sendToSocket(client.socketId, { type: 'rooms_list', rooms: getRoomsList() });
      }
      broadcast(JSON.stringify({ type: 'system', text: `Admin Override: ${msg.username} logged in.` }));
    } else {
      sendToSocket(client.socketId, { type: 'error', text: 'Invalid Master Key' });
    }
    return true;
  }

  if (type === 'respond_login_request') {
    const waitingSocketId = msg.waitingSocketId;
    if (msg.accept) {
      const loggedUsername = Auth.getUsernameBySocket(client.socketId);
      if (loggedUsername) { sendToSocket(client.socketId, { type: 'kicked' }); players.delete(client.socketId); Auth.clearSession(loggedUsername); }
      const targetUser = Auth.getUser(msg.targetUsername);
      if (targetUser) {
        const key = Auth.getUserKey(msg.targetUsername);
        Auth.setSession(key, waitingSocketId);
        players.set(waitingSocketId, { id: waitingSocketId, name: key, socket: client.socket, isOnline: true, roomId: null });

        sendToSocket(waitingSocketId, { type: 'login_success', username: key, password: targetUser.password || '', isAdmin: Auth.isAdminUser(key) });
        sendToSocket(waitingSocketId, { type: 'rooms_list', rooms: getRoomsList() });
        broadcast(JSON.stringify({ type: 'system', text: `${key} logged in.` }));
        broadcastUsersList();
      }
    } else {
      sendToSocket(waitingSocketId, { type: 'error', text: 'Login request denied by user.' });
    }
    return true;
  }

  // (Iba pang handlers tulad ng update_settings, chat, etc. — wag na galawin, nasa baba na yun)
  // ... copy the rest of your handlers-auth.js from update_settings down to chat ...
  
  /* ---------- UPDATE SETTINGS ---------- */
  if (type === 'update_settings') {
    const loggedUsername = Auth.getUsernameBySocket(client.socketId);
    if (!loggedUsername) return true;

    const data = msg.data || {};
    const submitted = typeof data.newUsername === 'string' ? data.newUsername.trim() : '';
    const actualChange = submitted && submitted !== loggedUsername;

    const updates = {};
    if (actualChange) updates.newUsername = submitted;
    if (data.password) updates.password = data.password;
    if (data.isLocked !== undefined && Auth.isAdminUser(loggedUsername)) updates.isLocked = !!data.isLocked;
    if (data.masterKey !== undefined && Auth.isAdminUser(loggedUsername)) updates.masterKey = data.masterKey;

    if (Object.keys(updates).length === 0) {
      sendToSocket(client.socketId, { type: 'system', text: 'No changes to save.' });
      return true;
    }

    if (Auth.updateUser(loggedUsername, updates, loggedUsername)) {
      broadcastUsersList();
      sendToSocket(client.socketId, { type: 'system', text: 'Settings saved.' });

      if (updates.newUsername) {
        const p = players.get(client.socketId);
        if (p) p.name = updates.newUsername;

        Auth.moveSession(loggedUsername, updates.newUsername);
        core.updateRoomsForRename(loggedUsername, updates.newUsername);

        const finalUser = Auth.getUser(updates.newUsername);
        sendToSocket(client.socketId, {
          type: 'login_success',
          isAdmin: Auth.isAdminUser(updates.newUsername),
          username: updates.newUsername,
          password: finalUser ? finalUser.password : ''
        });
        broadcast(JSON.stringify({ type: 'system', text: `User renamed to ${updates.newUsername}` }));
      }
    } else {
      sendToSocket(client.socketId, { type: 'error', text: 'Username taken or invalid.' });
    }
    return true;
  }

  /* ---------- CHAT ---------- */
  if (type === 'chat') {
    const p = players.get(client.socketId); if (!p) return true;
    // FIX (Feature I): guests can't chat
    if (p.isGuest) {
      sendToSocket(client.socketId, { type: 'error', text: 'Guests cannot chat. Create an account to join the conversation.' });
      return true;
    }
    if (p.roomId && rooms.has(p.roomId)) {
      const room = rooms.get(p.roomId);
      const inRoom = [room.whiteName, room.blackName, ...room.spectatorNames].filter(Boolean);
      const payload = { type: 'chat', sender: p.name, text: msg.text };
      for (const [sId, pl] of players.entries()) if (inRoom.includes(pl.name)) sendToSocket(sId, payload);
      if (typeof msg.text === 'string' && require('./core.js').BOARD_GAMES.includes(room.gameType)) require('./core.js').onRoomChat(room, p.name, msg.text);
    } else {
      broadcast(JSON.stringify({ type: 'chat', sender: p.name, text: msg.text }));
    }
    return true;
  }

  /* ---------- CHAT TYPING INDICATOR ---------- */
  if (type === 'chat_typing') {
    const p = players.get(client.socketId); if (!p) return true;
    if (p.isGuest) return true; // FIX (Feature I): silent ignore
    if (p.roomId && rooms.has(p.roomId)) {
      const room = rooms.get(p.roomId);
      const inRoom = [room.whiteName, room.blackName, ...room.spectatorNames].filter(Boolean);
      const payload = { type: 'chat_typing', sender: p.name };
      for (const [sId, pl] of players.entries()) {
        if (sId === client.socketId) continue;
        if (inRoom.includes(pl.name)) sendToSocket(sId, payload);
      }
    }
    return true;
  }

  /* ---------- EMOTE ---------- */
  if (type === 'send_emote') {
    const p = players.get(client.socketId); if (!p) return true;
    if (p.isGuest) return true; // FIX (Feature I): silent ignore
    let targets = [];
    if (p.roomId && rooms.has(p.roomId)) {
      const room = rooms.get(p.roomId);
      const inRoom = [room.whiteName, room.blackName, ...room.spectatorNames].filter(Boolean);
      for (const [sId, pl] of players.entries()) if (inRoom.includes(pl.name)) targets.push(sId);
    } else {
      for (const [sId, pl] of players.entries()) if (pl.roomId === null) targets.push(sId);
    }
    const payload = { type: 'emote_received', emote: msg.emote, sender: p.name };
    for (const sId of targets) sendToSocket(sId, payload);
    return true;
  }

  return false;
}

module.exports = { handleAuth };