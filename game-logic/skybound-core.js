/* ============================================
   game-logic/skybound-core.js
   Skybound — 4-player co-op Flappy mode.
   Pure logic and state helpers (no WS).
   ============================================ */
'use strict';

const SKY_CFG = Object.freeze({
  MAX_PLAYERS: 4,
  STARTING_HEARTS: 3,
  INVINCIBLE_MS: 1500,
  GHOST_DELAY_MS: 150,       // client-side ghost buffer
  COUNTDOWN_STEPS: ['3', '2', '1', 'GO'],
  COUNTDOWN_STEP_MS: 1000,
  POST_GO_BUFFER_MS: 500,
  LANE_Y_OFFSETS: [-90, -30, 30, 90],
  COLORS: ['red', 'blue', 'green', 'yellow'],
  DIFFICULTY: Object.freeze({
    easy:   { respawnMs: 10000 },
    medium: { respawnMs: 15000 },
    hard:   { respawnMs: 20000 }
  })
});

// Per-player state machine
const PS = Object.freeze({
  JOINED: 'JOINED',
  READY: 'READY',
  ALIVE: 'ALIVE',
  DEAD_WAITING: 'DEAD_WAITING',
  ELIMINATED: 'ELIMINATED',
  DISCONNECTED: 'DISCONNECTED'
});

// Room state machine
const RS = Object.freeze({
  LOBBY: 'LOBBY',
  COUNTDOWN: 'COUNTDOWN',
  PLAYING: 'PLAYING',
  ENDED: 'ENDED'
});

function makeSkyPlayer(socketId, name, isBot) {
  return {
    id: socketId,
    name,
    isBot: !!isBot,
    lane: -1,
    color: null,
    yOffset: 0,
    hearts: SKY_CFG.STARTING_HEARTS,
    score: 0,
    state: PS.JOINED,
    ready: false,
    respawnEndsAt: null,
    invincibleUntil: null,
    disconnectedAt: null
  };
}

function initSkyboundRoom(room, hostName, difficulty) {
  room.skybound = {
    state: RS.LOBBY,
    difficulty: SKY_CFG.DIFFICULTY[difficulty] ? difficulty : 'medium',
    seed: null,
    startTimestamp: null,
    countdownValue: null,
    playerOrder: [],     // socketId[] in join order
    players: {},         // socketId → skyPlayer
  countdownTimer: null,
  endCheckTimer: null,
  respawnTimers: {},      // ★ Phase 2: socketId → timeout handle
  botSeq: 0               // counter for bot ids / names
};}

function assignLanes(room) {
  const sky = room.skybound;
  if (!sky) return;
  sky.playerOrder.forEach((sId, idx) => {
    const sp = sky.players[sId];
    if (!sp) return;
    sp.lane = idx;
    sp.color = SKY_CFG.COLORS[idx];
    sp.yOffset = SKY_CFG.LANE_Y_OFFSETS[idx];
  });
}

function getTeamScore(room) {
  const sky = room.skybound;
  if (!sky) return 0;
  let total = 0;
  for (const sId of sky.playerOrder) {
    const sp = sky.players[sId];
    if (sp) total += sp.score;
  }
  return total;
}

function publicPlayer(sp) {
  return {
    id: sp.id,
    name: sp.name,
    lane: sp.lane,
    color: sp.color,
    hearts: sp.hearts,
    score: sp.score,
    state: sp.state,
    ready: sp.ready,
    respawnEndsAt: sp.respawnEndsAt,
    invincibleUntil: sp.invincibleUntil,
    disconnectedAt: sp.disconnectedAt,
    isBot: !!sp.isBot
  };
}

function publicRoomState(room) {
  const sky = room.skybound;
  if (!sky) return null;
  return {
    roomId: room.id,
    roomName: room.name,
    hostName: room.hostName,
    allowSoloStart: !!(sky.allowSoloStart || room.allowSoloStart),
    state: sky.state,
    difficulty: sky.difficulty,
    seed: sky.seed,
    startTimestamp: sky.startTimestamp,
    countdownValue: sky.countdownValue,
    teamScore: getTeamScore(room),
    players: sky.playerOrder.map(sId => publicPlayer(sky.players[sId])).filter(Boolean)
  };
}

function allEliminatedOrDisconnected(room) {
  const sky = room.skybound;
  if (!sky) return true;
  // Bots don't keep a game alive on their own: only human players count.
  for (const sId of sky.playerOrder) {
    const sp = sky.players[sId];
    if (!sp || sp.isBot) continue;
    if (sp.state !== PS.ELIMINATED && sp.state !== PS.DISCONNECTED) return false;
  }
  return true;
}

function validateDifficulty(d) {
  return typeof d === 'string' && SKY_CFG.DIFFICULTY[d] ? d : 'medium';
}

function getDifficultyConfig(d) {
  return SKY_CFG.DIFFICULTY[validateDifficulty(d)];
}

module.exports = {
  SKY_CFG, PS, RS,
  makeSkyPlayer, initSkyboundRoom, assignLanes,
  getTeamScore, publicPlayer, publicRoomState,
  allEliminatedOrDisconnected,
  validateDifficulty, getDifficultyConfig
};