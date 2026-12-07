/**
 * @file game-logic/handlers-admin.js
 * Phase 3:
 *  - BUG 22: get_user_profile allows any logged-in user to view another's profile
 *            (sensitive fields hidden for non-admin non-self)
 */

const core = require('./core.js');
const Skybound = require('./handlers-skybound.js'); // NEW: Skybound admin routing
const {
  players, rooms,
  Auth, ActivityLog,
  sendToSocket,
  getUserProfileDetails,
  recordGameResultOnce,
  broadcast, broadcastRoomsList, broadcastRoomState, broadcastUsersList
} = core;

function isAdmin(client) {
  return Auth.isAdminUser(Auth.getUsernameBySocket(client.socketId));
}

function handleAdmin(client, msg) {
  const type = msg.type;

  /* ---------- ADMIN_ACTION ---------- */
  if (type === 'admin_action') {
    if (!isAdmin(client)) {
      sendToSocket(client.socketId, { type: 'error', text: 'Admin only.' });
      return true;
    }

const action = msg.action;

// --- SKYBOUND ADMIN ROUTING (NEW) ---
if (action.startsWith('sky_')) {
  const p = players.get(client.socketId);
  if (p && p.roomId) {
    const room = rooms.get(p.roomId);
    if (room && Skybound.handleSkyboundAdminAction(client, msg, room)) {
      return true;
    }
  }
  return true;
}
    if (action === 'delete_user') {
      if (Auth.isAdminUser(msg.targetUser)) {
        sendToSocket(client.socketId, { type: 'error', text: 'Cannot delete admin.' });
        return true;
      }
      if (Auth.deleteUser(msg.targetUser, 'admin')) {
        for (const [sId, pl] of players.entries()) {
          if (pl.name === msg.targetUser) {
            sendToSocket(sId, { type: 'kicked' });
            players.delete(sId);
            Auth.clearSession(msg.targetUser);
          }
        }
        broadcastUsersList();
        broadcast(JSON.stringify({ type: 'system', text: `Admin deleted user ${msg.targetUser}` }));
      } else {
        sendToSocket(client.socketId, { type: 'error', text: 'Delete failed.' });
      }
      return true;
    }

    if (action === 'rename_user') {
      const oldName = Auth.getUserKey(msg.targetUser) || msg.targetUser;
      if (Auth.updateUser(msg.targetUser, { newUsername: msg.newName }, Auth.getUsernameBySocket(client.socketId))) {
        const newName = Auth.getUserKey(msg.newName) || msg.newName;
        Auth.moveSession(oldName, newName);
        const rec = Auth.getUser(newName);
        for (const [sId, pl] of players.entries()) {
          if (pl.name === oldName) {
            pl.name = newName;
            // Tell that client its account name changed (no view reset, keeps the room/game)
            sendToSocket(sId, {
              type: 'account_renamed', oldName, username: newName,
              password: rec ? rec.password : '', isAdmin: Auth.isAdminUser(newName)
            });
          }
        }
        core.updateRoomsForRename(oldName, newName);
        broadcastUsersList();
        sendToSocket(client.socketId, { type: 'system', text: `Renamed ${oldName} → ${newName}.` });
      } else {
        sendToSocket(client.socketId, { type: 'error', text: 'Rename failed (duplicate or invalid).' });
      }
      return true;
    }

    if (action === 'force_logout') {
      for (const [sId, pl] of players.entries()) {
        if (pl.name === msg.targetUser) {
          sendToSocket(sId, { type: 'kicked' });
          players.delete(sId);
          Auth.clearSession(msg.targetUser);
        }
      }
      broadcastUsersList();
      return true;
    }

    if (action === 'set_lock') {
      if (Auth.updateUser(msg.targetUser, { isLocked: !!msg.isLocked }, 'admin')) {
        broadcastUsersList();
      }
      return true;
    }

    if (action === 'remove_password') {
      if (Auth.clearPassword(msg.targetUser, 'admin')) {
        sendToSocket(client.socketId, { type: 'system', text: `Password removed for ${msg.targetUser}. They can now log in without one.` });
        broadcastUsersList();
      } else {
        sendToSocket(client.socketId, { type: 'error', text: 'Could not remove password (user not found or is admin).' });
      }
      return true;
    }

    if (action === 'reset_password') {
      if (Auth.resetPassword(msg.targetUser, msg.newPassword, 'admin')) {
        sendToSocket(client.socketId, { type: 'system', text: `Password reset for ${msg.targetUser}.` });
      } else {
        sendToSocket(client.socketId, { type: 'error', text: 'Password reset failed.' });
      }
      return true;
    }

    if (action === 'force_win' && msg.roomId) {
      const r = rooms.get(msg.roomId);
      if (!r) return true;
    r.gameStatus = 'finished';
r.winner = msg.winner;
r.startTime = null;
r.selection = { w: null, b: null };
core.clearDrawOffer(r);   // FIX (Feature J): clear any pending draw offer

      if (r.gameType === 'chess') {
        r.game.status = 'checkmate';
        if (msg.winner === r.whiteName) r.game.winner = 'w';
        else if (msg.winner === r.blackName) r.game.winner = 'b';
      } else if (r.gameType === 'tictactoe') {
        if (msg.winner === r.whiteName) r.ttt.winner = 'X';
        else if (msg.winner === r.blackName) r.ttt.winner = 'O';
      } else if (r.gameType === 'connect4') {
        if (msg.winner === r.whiteName) r.c4.winner = 'R';
        else if (msg.winner === r.blackName) r.c4.winner = 'Y';
      }
      recordGameResultOnce(r, msg.winner);
      ActivityLog.log(`Admin forced win in "${r.name}" → ${msg.winner}.`, 'admin', 'force_win', 'admin');
      broadcastRoomState(r.id);
      return true;
    }

    if (action === 'force_draw' && msg.roomId) {
      const r = rooms.get(msg.roomId);
      if (!r || r.gameType === 'flappy' || r.gameType === 'skybound') return true;
      r.gameStatus = 'finished';
      r.winner = 'Draw';
      r.startTime = null;
      r.selection = { w: null, b: null };
      core.clearDrawOffer(r);
      if (r.gameType === 'chess' && r.game) r.game.status = 'draw';
      recordGameResultOnce(r, 'Draw');
      ActivityLog.log(`Admin forced a draw in "${r.name}".`, 'admin', 'force_draw', 'admin');
      broadcastRoomState(r.id);
      return true;
    }

    if (action === 'admin_toggle_indicators' && msg.roomId) {
      const r = rooms.get(msg.roomId);
      if (!r) return true;
      if (msg.color === 'w') r.showIndicatorsWhite = msg.state;
      if (msg.color === 'b') r.showIndicatorsBlack = msg.state;
      broadcastRoomState(r.id);
      return true;
    }

    if (action === 'delete_room' && msg.roomId) {
      const r = rooms.get(msg.roomId);
      if (!r) return true;
      const inRoomNames = [r.whiteName, r.blackName, ...r.spectatorNames].filter(Boolean);
      for (const n of inRoomNames) {
        for (const [sId, pl] of players.entries()) {
          if (pl.name === n) {
            sendToSocket(sId, { type: 'room_deleted' });
            pl.roomId = null;
            break;
          }
        }
      }
      ActivityLog.log(`Admin deleted room "${r.name}".`, 'admin', 'delete_room_admin', 'admin');
      rooms.delete(r.id);
      broadcastRoomsList();
      return true;
    }

    if (action === 'toggle_admin_password') {
      Auth.setAdminPasswordBypass(!!msg.state);
      sendToSocket(client.socketId, { type: 'admin_bypass_state', state: Auth.getAdminPasswordBypass() });
      broadcastUsersList(); // login screens re-read hasPassword so the toggle takes effect immediately
      return true;
    }

    return true;
  }

  /* ---------- ADMIN GLOBAL CHAT ---------- */
  if (type === 'admin_global_chat') {
    if (!isAdmin(client)) {
      sendToSocket(client.socketId, { type: 'error', text: 'Admin only.' });
      return true;
    }
    broadcast(JSON.stringify({ type: 'global_chat', sender: 'ADMIN', text: msg.text }));
    return true;
  }

  /* ---------- GET ACTIVITY LOGS ---------- */
  if (type === 'get_activity_logs') {
    if (!isAdmin(client)) {
      sendToSocket(client.socketId, { type: 'error', text: 'Admin only.' });
      return true;
    }
    const logs = ActivityLog.getLogs();
    sendToSocket(client.socketId, { type: 'activity_logs', logs });
    return true;
  }

  /* ---------- GET USER PROFILE (any logged-in user) ---------- */
  // FIX (BUG 22): allow any authenticated user to view another user's public profile.
  if (type === 'get_user_profile') {
    const logged = Auth.getUsernameBySocket(client.socketId);
    if (!logged) {
      sendToSocket(client.socketId, { type: 'error', text: 'Not logged in.' });
      return true;
    }
    const profile = getUserProfileDetails(msg.targetUser, logged);
    if (!profile) {
      sendToSocket(client.socketId, { type: 'error', text: 'User not found.' });
      return true;
    }
    sendToSocket(client.socketId, { type: 'user_profile', profile });
    return true;
  }

  /* ---------- ADMIN_SET_LOCK ---------- */
  if (type === 'admin_set_lock') {
    if (!isAdmin(client)) {
      sendToSocket(client.socketId, { type: 'error', text: 'Admin only.' });
      return true;
    }
    if (Auth.updateUser(msg.targetUser, { isLocked: !!msg.isLocked }, 'admin')) {
      broadcastUsersList();
      sendToSocket(client.socketId, { type: 'system', text: `${msg.targetUser} ${msg.isLocked ? 'locked' : 'unlocked'}.` });
      sendToSocket(client.socketId, {
        type: 'user_lock_confirmed',
        targetUser: msg.targetUser,
        isLocked: !!msg.isLocked
      });
    }
    return true;
  }

  /* ---------- ADMIN_RESET_PASSWORD ---------- */
  if (type === 'admin_reset_password') {
    if (!isAdmin(client)) {
      sendToSocket(client.socketId, { type: 'error', text: 'Admin only.' });
      return true;
    }
    if (Auth.resetPassword(msg.targetUser, msg.newPassword, 'admin')) {
      sendToSocket(client.socketId, { type: 'system', text: `Password reset for ${msg.targetUser}.` });
      // If the target is logged in (e.g. admin changing own password), refresh the credentials
      // that client keeps for auto-reconnect, otherwise its next reconnect would be rejected.
      const tKey = Auth.getUserKey(msg.targetUser);
      for (const [sId, pl] of players.entries()) {
        if (pl.name === tKey) {
          sendToSocket(sId, { type: 'account_renamed', oldName: tKey, username: tKey, password: msg.newPassword, isAdmin: Auth.isAdminUser(tKey) });
        }
      }
      broadcastUsersList();
    } else {
      sendToSocket(client.socketId, { type: 'error', text: 'Password reset failed.' });
    }
    return true;
  }

  /* ---------- ADMIN DATA EXPORT ---------- */
  if (type === 'admin_export_data') {
    if (!isAdmin(client)) {
      sendToSocket(client.socketId, { type: 'error', text: 'Admin only.' });
      return true;
    }
    const data = Auth.exportData({ includeSecrets: msg.includeSecrets !== false });
    ActivityLog.log('Admin exported user data.', Auth.getUsernameBySocket(client.socketId) || 'admin', 'export_data', 'admin');
    sendToSocket(client.socketId, { type: 'admin_export_data', data });
    return true;
  }

  /* ---------- ADMIN DATA IMPORT (merge / overlay) ---------- */
  if (type === 'admin_import_data') {
    if (!isAdmin(client)) {
      sendToSocket(client.socketId, { type: 'error', text: 'Admin only.' });
      return true;
    }
    const result = Auth.importData(msg.data, {
      applySettings: msg.applySettings !== false,
      actingUser: Auth.getUsernameBySocket(client.socketId)
    });
    if (result.ok) {
      broadcastUsersList();
      sendToSocket(client.socketId, { type: 'admin_bypass_state', state: Auth.getAdminPasswordBypass() });
    }
    sendToSocket(client.socketId, { type: 'admin_import_result', result });
    return true;
  }

  /* ---------- GET ADMIN BYPASS STATE ---------- */
  if (type === 'get_admin_bypass') {
    if (!isAdmin(client)) {
      sendToSocket(client.socketId, { type: 'error', text: 'Admin only.' });
      return true;
    }
    sendToSocket(client.socketId, { type: 'admin_bypass_state', state: Auth.getAdminPasswordBypass() });
    return true;
  }

  return false;
}

module.exports = { handleAdmin };