/**
 * @file game-logic/index.js
 * Central router. Runs rate-limit gate + auto-recovery on every message.
 *
 * Phase 3 (BUG 17): calls core.checkRateLimit before dispatching.
 */

const { handleAuth  } = require('./handlers-auth.js');
const { handleRoom  } = require('./handlers-room.js');
const { handleGame  } = require('./handlers-game.js');
const { handleAdmin } = require('./handlers-admin.js');
const { handleAI } = require('./handlers-ai.js');
const { handleFlappy } = require('./handlers-flappy.js');
const core = require('./core.js');

/**
 * Route a single client message through all handler modules.
 * @param {{socketId: string, socket: import('net').Socket}} client
 * @param {Object} msg
 */
function handleMessage(client, msg) {
  if (!client || !msg || typeof msg.type !== 'string') return;

  // FIX (BUG 17): rate limit before doing anything
  if (!core.checkRateLimit(client, msg)) return;

  // Auto-recovery — recreate player record if it was lost
  let p = core.players.get(client.socketId);
  if (!p) {
    const username = core.Auth.getUsernameBySocket(client.socketId);
    if (username) {
      p = { id: client.socketId, name: username, socket: client.socket, isOnline: true, roomId: null };
      core.players.set(client.socketId, p);
    }
  }

  // Auto-recovery — reattach to a room the user is still a member of
  if (p && !p.roomId) {
    for (const r of core.rooms.values()) {
      if (r.whiteName === p.name || r.blackName === p.name || r.spectatorNames.includes(p.name)) {
        p.roomId = r.id;
        break;
      }
    }
  }

  try {
    if (handleAuth(client, msg))  return;
    if (handleRoom(client, msg))  return;
    if (handleAI(client, msg))    return;
    if (handleGame(client, msg))  return;
if (handleFlappy(client, msg)) return;
    if (handleAdmin(client, msg)) return;
  } catch (err) {
    console.error(`[game-logic] Handler error for type="${msg.type}":`, err && err.message ? err.message : err);
    try {
      const { sendToSocket } = require('../ws-server.js');
      sendToSocket(client.socketId, { type: 'error', text: 'Internal server error. Please try again.' });
    } catch (_) { /* ignore */ }
    return;
  }

  if (msg.type !== 'ping' && msg.type !== 'pong') {
    console.warn('[game-logic] Unhandled message type:', msg.type);
  }
}

module.exports = { handleMessage };