/* ============================================
   game-logic/handlers-flappy.js
   Solo play inside a room (broadcast to spectators)
   ============================================ */
'use strict';

const core = require('./core.js');
const Flappy = require('./flappy-core.js');
const Scores = require('./flappy-scores.js');
const { handleSkybound, handleSkyboundDisconnect } = require('./handlers-skybound.js'); // ← ADD

const { players, rooms, Auth, ActivityLog, sendToSocket, broadcastRoomsList } = core;
// Map to store active solo sessions
// socketId -> { seed, startedAt, roomId }
const soloGameSessions = new Map();

function broadcastLeaderboard() { Scores.broadcast(core); }
function buildLeaderboardPayload(u) { return Scores.payloadFor(Auth, u); }

function handleFlappy(client, msg) {
  // ★ NEW: Route disconnect to Skybound before player lookup
  if (msg && msg.type === 'disconnect') {
    try { handleSkyboundDisconnect(client.socketId); } catch (_) {}
    return false;
  }

  // ★ NEW: Let Skybound consume any sky_* messages
  if (handleSkybound(client, msg)) return true;

  const p = players.get(client.socketId);
  if (!p) return true;
  const type = msg.type;
  // SOLO START
  if (type === 'flappy_solo_start') {
    const room = rooms.get(p.roomId);
    if (!room || room.gameType !== 'flappy') return true;
    if (room.hostName !== p.name) return true; // Only host can play

    const seed = (Math.random() * 0xFFFFFFFF) >>> 0;
    soloGameSessions.set(client.socketId, {
      seed, startedAt: Date.now(), roomId: room.id
    });

    room.raceStatus = 'playing';
    const user = Auth.getUser(p.name);
    const ghost = (user && user.stats && user.stats.flappybird && user.stats.flappybird.ghost) || null;

    // FIX: Siguraduhing lahat ng nasa room (host at spectators) ay makakatanggap nito
    // elapsedMs:0 marks a fresh start; late joiners get this via flappy_spectate_request.
    const payload = { type: 'flappy_solo_started', seed, elapsedMs: 0, ghost, host: p.name };
    for (const [sId, pl] of players.entries()) {
      if (pl.roomId === room.id) {
        sendToSocket(sId, payload);
      }
    }
    ActivityLog.log(`${p.name} started a Flappy run in "${room.name}".`, p.name, 'flappy_start', 'game');
    broadcastRoomsList();
    return true;
  }

  // SOLO SCORE (Broadcast to spectators)
  // Wire format is intentionally minimal — spectators generate pipes locally from seed.
  if (type === 'flappy_solo_score') {
    const sess = soloGameSessions.get(client.socketId);
    if (!sess) return true;
    const room = rooms.get(sess.roomId);
    if (!room) return true;

    const payload = {
      type: 'flappy_spectate_solo_state',
      birdY: msg.birdY,
      score: msg.score,
      alive: msg.alive
    };

    // Ipadala sa LAHAT ng tao sa room maliban sa host (player)
    for (const [sId, pl] of players.entries()) {
      if (sId !== client.socketId && pl.roomId === room.id) {
        sendToSocket(sId, payload);
      }
    }
    return true;
  }

  // SPECTATE REQUEST — late-join or tab-resume resync.
  // Replies with a flappy_solo_started carrying the same seed plus elapsedMs so
  // the spectator can fast-forward pipes to the host's current position.
  if (type === 'flappy_spectate_request') {
    const room = rooms.get(p.roomId);
    if (!room || room.gameType !== 'flappy' || room.raceStatus !== 'playing') return true;

    let sess = null;
    for (const [, s] of soloGameSessions) {
      if (s.roomId === room.id) { sess = s; break; }
    }
    if (!sess) return true;

    const hostUser = Auth.getUser(room.hostName);
    const ghost = (hostUser && hostUser.stats && hostUser.stats.flappybird && hostUser.stats.flappybird.ghost) || null;

    sendToSocket(client.socketId, {
      type: 'flappy_solo_started',
      seed: sess.seed,
      elapsedMs: Date.now() - sess.startedAt,
      ghost,
      host: room.hostName
    });
    return true;
  }

  // SOLO END
  if (type === 'flappy_solo_end') {
    const sess = soloGameSessions.get(client.socketId);
    if (!sess) return true;
    const room = rooms.get(sess.roomId);
    const elapsed = Date.now() - sess.startedAt;
    const score = Number(msg.score) || 0;

    if (Flappy.isScorePlausible(score, elapsed)) {
      Auth.recordGameResult(p.name, 'flappybird', 'win', 'Solo', 'Solo Run');
      Auth.recordFlappyScore(p.name, score);
      if (Scores.add(Auth, 'solo', score, [p.name])) broadcastLeaderboard();

      const user = Auth.getUser(p.name);
      const pb = (user && user.stats && user.stats.flappybird && user.stats.flappybird.highestScore) || 0;
      if (score > pb && Array.isArray(msg.flapTimes) && msg.flapTimes.length === score) {
        Auth.saveFlappyGhost(p.name, { seed: sess.seed, flapTimes: msg.flapTimes, score });
      }
    }

    if (room) {
      room.raceStatus = 'lobby';
      const payload = { type: 'flappy_solo_ended', score, host: p.name };
      for (const [sId, pl] of players.entries()) {
        if (pl.roomId === room.id) {
          sendToSocket(sId, payload);
        }
      }
      broadcastRoomsList();
    }

    soloGameSessions.delete(client.socketId);
    return true;
  }

  // LEADERBOARD
  if (type === 'flappy_leaderboard_get') {
    sendToSocket(client.socketId, buildLeaderboardPayload(p.name));
    return true;
  }

  if (type === 'flappy_ghost_clear') {
    Auth.saveFlappyGhost(p.name, null);
    sendToSocket(client.socketId, { type: 'system', text: 'Ghost replay cleared.' });
    return true;
  }

  return false;
}

module.exports = {
  broadcastLeaderboard, handleFlappy };