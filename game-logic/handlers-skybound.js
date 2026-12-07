/* ============================================
   game-logic/handlers-skybound.js
   Skybound multiplayer WS handlers.
   Chained from handleFlappy — returns true if consumed.
   ============================================ */
'use strict';

const Flappy = require('./flappy-core.js');
const Sky = require('./skybound-core.js');
const Scores = require('./flappy-scores.js');
const core = require('./core.js');

const {
  players, rooms,
  Auth, ActivityLog,
  sendToSocket, broadcastRoomsList
} = core;

const { SKY_CFG, PS, RS } = Sky;

/* ---------------- Helpers ---------------- */

function roomOf(p) { return rooms.get(p.roomId); }
function skyOf(room) { return room && room.skybound; }
function isHost(room, p) { return room && room.hostName === p.name; }

function sendRoom(room, payload, exceptSocketId) {
  for (const [sId, pl] of players.entries()) {
    if (pl.roomId === room.id && sId !== exceptSocketId) {
      sendToSocket(sId, payload);
    }
  }
}

function pushLobbyState(room) {
  const state = Sky.publicRoomState(room);
  if (!state) return;
  sendRoom(room, { type: 'sky_lobby_state', state });
}

function clearTimers(sky) {
  if (!sky) return;
  if (sky.countdownTimer) clearTimeout(sky.countdownTimer);
  if (sky.endCheckTimer) clearInterval(sky.endCheckTimer);
  if (sky.respawnTimers) {
    for (const id in sky.respawnTimers) {
      try { clearTimeout(sky.respawnTimers[id]); } catch (_) {}
    }
    sky.respawnTimers = {};
  }
  sky.countdownTimer = null;
  sky.endCheckTimer = null;
}
/* ---------------- Lobby handlers ---------------- */

function onCreate(client, p, msg) {
  const room = roomOf(p);
  if (!room) return true;
  if (!isHost(room, p)) {
    sendToSocket(client.socketId, { type: 'system', text: 'Only the host can create Skybound.' });
    return true;
  }
  if (room.gameType !== 'flappy' && room.gameType !== 'skybound') {
    sendToSocket(client.socketId, { type: 'system', text: 'You must be in a Flappy room.' });
    return true;
  }
  // Allow re-create only when previous game ended
  if (room.skybound && room.skybound.state !== RS.ENDED) {
    sendToSocket(client.socketId, { type: 'system', text: 'Skybound is already running.' });
    return true;
  }

  const difficulty = Sky.validateDifficulty(msg.difficulty);
 Sky.initSkyboundRoom(room, p.name, difficulty);
room.gameType = 'skybound';
room.raceStatus = 'skybound_lobby';
room.skybound.allowSoloStart = !!room.allowSoloStart; // keep admin's choice made before the lobby existed
 addToLobby(room, client.socketId, p.name);

// Auto-seat any players already in this room as spectators
for (const [sId, pl] of players.entries()) {
  if (sId === client.socketId) continue;
  if (pl.roomId !== room.id) continue;
  addToLobby(room, sId, pl.name);
}

pushLobbyState(room);
ActivityLog.log(`${p.name} opened a Skybound lobby in "${room.name}".`, p.name, 'skybound_create', 'game'); broadcastRoomsList();
  return true;
}

function addToLobby(room, socketId, name) {
  const sky = skyOf(room);
  if (!sky) return false;
  if (sky.players[socketId]) return false;
  if (sky.playerOrder.length >= SKY_CFG.MAX_PLAYERS) return false;
  sky.players[socketId] = Sky.makeSkyPlayer(socketId, name);
  sky.playerOrder.push(socketId);
  return true;
}

function onJoin(client, p, msg) {
  const room = roomOf(p);
  const sky = skyOf(room);
  if (!sky) {
    sendToSocket(client.socketId, { type: 'system', text: 'Skybound lobby is not open yet. Wait for the host to create one.' });
    return true;
  }
  if (sky.state !== RS.LOBBY) {
    sendToSocket(client.socketId, { type: 'system', text: 'Skybound game is already running — spectate only.' });
    return true;
  }
  if (sky.players[client.socketId]) return true; // already in

  if (!addToLobby(room, client.socketId, p.name)) {
    sendToSocket(client.socketId, { type: 'system', text: `Skybound lobby is full (${SKY_CFG.MAX_PLAYERS}/${SKY_CFG.MAX_PLAYERS}).` });
    return true;
  }
  pushLobbyState(room);
  return true;
}

/* ---------------- Bots (host-driven) ----------------
   Bot birds are simulated by the HOST's client (physics is client-side in
   Skybound). The host reports bot flaps / syncs / deaths with sky_bot_*
   messages; the server validates and relays them like normal player events. */

function humanCount(sky) {
  return sky.playerOrder.filter(id => sky.players[id] && !sky.players[id].isBot).length;
}

function removeAllBots(sky) {
  for (const id of sky.playerOrder.slice()) {
    const sp = sky.players[id];
    if (sp && sp.isBot) delete sky.players[id];
  }
  sky.playerOrder = sky.playerOrder.filter(id => sky.players[id]);
}

function onBotAdd(client, p, msg) {
  const room = roomOf(p);
  const sky = skyOf(room);
  if (!sky || sky.state !== RS.LOBBY) return true;
  if (!isHost(room, p)) return true;
  if (sky.playerOrder.length >= SKY_CFG.MAX_PLAYERS) {
    sendToSocket(client.socketId, { type: 'system', text: 'Skybound lobby is full.' });
    return true;
  }
  sky.botSeq = (sky.botSeq || 0) + 1;
  const id = 'bot_' + sky.botSeq;
  const bot = Sky.makeSkyPlayer(id, 'Bot ' + sky.botSeq, true);
  bot.ready = true;
  bot.state = PS.READY;
  sky.players[id] = bot;
  sky.playerOrder.push(id);
  pushLobbyState(room);
  return true;
}

function onBotRemove(client, p, msg) {
  const room = roomOf(p);
  const sky = skyOf(room);
  if (!sky || sky.state !== RS.LOBBY) return true;
  if (!isHost(room, p)) return true;
  for (let i = sky.playerOrder.length - 1; i >= 0; i--) {
    const id = sky.playerOrder[i];
    if (sky.players[id] && sky.players[id].isBot) {
      delete sky.players[id];
      sky.playerOrder.splice(i, 1);
      break;
    }
  }
  pushLobbyState(room);
  return true;
}

// Host reports on behalf of one of its bots.
function onBotEvent(fn) {
  return function (client, p, msg) {
    const room = roomOf(p);
    const sky = skyOf(room);
    if (!sky || !isHost(room, p)) return true;
    const bot = sky.players[msg.botId];
    if (!bot || !bot.isBot) return true;
    return fn({ socketId: bot.id, exceptSocketId: client.socketId }, p, msg);
  };
}

function onReady(client, p, msg) {
  const room = roomOf(p);
  const sky = skyOf(room);
  if (!sky || sky.state !== RS.LOBBY) return true;
  const sp = sky.players[client.socketId];
  if (!sp) return true;
  sp.ready = !sp.ready;
  sp.state = sp.ready ? PS.READY : PS.JOINED;
  pushLobbyState(room);
  return true;
}

function onStart(client, p, msg) {
  const room = roomOf(p);
  const sky = skyOf(room);
  if (!sky || sky.state !== RS.LOBBY) return true;
  if (!isHost(room, p)) return true;

  const group = sky.playerOrder.map(id => sky.players[id]).filter(Boolean);
 // FIX: Bypass 2-player requirement if Admin enabled Solo Start
if (group.length < 2 && !(sky.allowSoloStart || room.allowSoloStart)) {
  sendToSocket(client.socketId, { type: 'system', text: 'Need at least 2 players to start Skybound. (Admin can toggle Solo Start in Mod Menu)' });
  return true;
}

 // Host is auto-ready
const hostSp = sky.players[client.socketId];
if (hostSp && !hostSp.ready) {
  hostSp.ready = true;
  hostSp.state = PS.READY;
  pushLobbyState(room); // tell everyone host is ready now
}

for (const sp of group) {   if (!sp.ready) {
      sendToSocket(client.socketId, { type: 'system', text: `${sp.name} is not ready.` });
      return true;
    }
  }

  Sky.assignLanes(room);
  sky.state = RS.COUNTDOWN;
  sky.seed = (Math.random() * 0xFFFFFFFF) >>> 0;
  room.raceStatus = 'skybound_countdown';
  startCountdown(room);
  return true;
}

/* ---------------- Countdown / Start ---------------- */

function startCountdown(room) {
  const sky = skyOf(room);
  if (!sky) return;
  let step = 0;
  const steps = SKY_CFG.COUNTDOWN_STEPS;
  const lastIdx = steps.length - 1;

  function tick() {
    if (sky.state !== RS.COUNTDOWN) return;         // safety: room changed state
    if (rooms.get(room.id) !== room) return;        // safety: room deleted

    sky.countdownValue = steps[step];
    sendRoom(room, {
      type: 'sky_countdown',
      value: steps[step],
      index: step
    });

    if (step === lastIdx) {
      // 'GO' just broadcast — start after POST_GO_BUFFER_MS so it's visible
      sky.countdownTimer = setTimeout(fireStart, SKY_CFG.POST_GO_BUFFER_MS);
    } else {
      step++;
      sky.countdownTimer = setTimeout(tick, SKY_CFG.COUNTDOWN_STEP_MS);
    }
  }

  function fireStart() {
    if (sky.state !== RS.COUNTDOWN) return;
    if (rooms.get(room.id) !== room) return;

    sky.state = RS.PLAYING;
    sky.countdownValue = null;
    sky.startTimestamp = Date.now();                // FIX: was Date.now()+BUFFER
    room.raceStatus = 'skybound_playing';

    for (const sId of sky.playerOrder) {
      const sp = sky.players[sId];
      if (!sp) continue;
      sp.state = PS.ALIVE;
      sp.hearts = SKY_CFG.STARTING_HEARTS;
      sp.score = 0;
      sp.respawnEndsAt = null;
      sp.invincibleUntil = null;
    }

    sendRoom(room, {
      type: 'sky_game_start',
      seed: sky.seed,
      startTimestamp: sky.startTimestamp,
      serverTime: Date.now(),          // lets each client align its tick clock to the server
      difficulty: sky.difficulty,
      respawnMs: Sky.getDifficultyConfig(sky.difficulty).respawnMs,
      invincibleMs: SKY_CFG.INVINCIBLE_MS,
      ghostDelayMs: SKY_CFG.GHOST_DELAY_MS,
      hostName: room.hostName,
      players: sky.playerOrder.map(id => Sky.publicPlayer(sky.players[id]))
    });

    startEndCheck(room);
    ActivityLog.log(`Skybound started in "${room.name}" (${sky.difficulty}).`, room.hostName, 'skybound_start', 'game');
  }

  tick();
}
function startEndCheck(room) {
  const sky = skyOf(room);
  if (!sky) return;
  sky.endCheckTimer = setInterval(() => {
    if (rooms.get(room.id) !== room) {
      clearInterval(sky.endCheckTimer);
      sky.endCheckTimer = null;
      return;
    }
    if (Sky.allEliminatedOrDisconnected(room)) {
      endGame(room);
    }
  }, 1000);
}

function endGame(room) {
  const sky = skyOf(room);
  if (!sky || sky.state === RS.ENDED) return;
  clearTimers(sky);
  sky.state = RS.ENDED;
  room.raceStatus = 'skybound_ended';

  const finals = sky.playerOrder.map(id => {
    const sp = sky.players[id];
    if (!sp) return null;
    return {
      id: sp.id, name: sp.name, lane: sp.lane, color: sp.color,
      score: sp.score, hearts: sp.hearts, state: sp.state, isBot: !!sp.isBot
    };
  }).filter(Boolean);

  const ranked = [...finals].sort((a, b) => b.score - a.score);
  const mvp = ranked[0] || null;

  for (const sp of finals) {
    if (sp.state === PS.DISCONNECTED || sp.isBot) continue;
    try { Auth.recordGameResult(sp.name, 'flappybird', 'win', 'Skybound', 'Co-op Run'); } catch (_) {}
    try { Auth.recordFlappyScore(sp.name, sp.score); } catch (_) {}
  }

  // Mixed leaderboard: record the TEAM score under the human players' names
  try {
    const humans = finals.filter(sp => !sp.isBot && sp.state !== PS.DISCONNECTED).map(sp => sp.name);
    if (Scores.add(Auth, 'team', Sky.getTeamScore(room), humans)) Scores.broadcast(core);
  } catch (_) {}

 // NEW: populate racers so the lobby card isn't empty after the game
room.racers = finals
  .filter(sp => sp.state !== PS.DISCONNECTED && !sp.isBot)
  .map(sp => ({ name: sp.name, score: sp.score || 0, alive: false, birdY: 0 }));
room.spectatorNames = room.spectatorNames.filter(
  n => !room.racers.some(rc => rc.name === n)
);

room.gameType = 'flappy';
room.raceStatus = 'lobby';
sendRoom(room, {
  type: 'sky_game_end',   teamScore: Sky.getTeamScore(room),
    players: ranked,
    mvpId: mvp ? mvp.id : null,
    durationMs: Date.now() - (sky.startTimestamp || Date.now())
  });

  broadcastRoomsList();
}

/* ---------------- Leave / Disconnect ---------------- */

function onLeave(client, p, msg) {
  const room = roomOf(p);
  const sky = skyOf(room);
  if (!sky) return true;
  if (!sky.players[client.socketId]) return true;

  if (sky.state === RS.COUNTDOWN) {
    clearTimers(sky);
    sky.state = RS.LOBBY;
    sky.countdownValue = null;
    room.raceStatus = 'skybound_lobby';
    delete sky.players[client.socketId];
    sky.playerOrder = sky.playerOrder.filter(id => id !== client.socketId);
    if (humanCount(sky) === 0) removeAllBots(sky);
    pushLobbyState(room);
    return true;
  }

  if (sky.state === RS.LOBBY) {
    delete sky.players[client.socketId];
    sky.playerOrder = sky.playerOrder.filter(id => id !== client.socketId);
    if (humanCount(sky) === 0) removeAllBots(sky);
    if (sky.playerOrder.length === 0) {
      sky.state = RS.ENDED;
      room.raceStatus = 'lobby';
      room.gameType = 'flappy';
      clearTimers(sky);
    }
    pushLobbyState(room);
    return true;
  }

  handlePlayerDisconnect(room, client.socketId);
  return true;
}

function handlePlayerDisconnect(room, socketId) {
  const sky = skyOf(room);
  if (!sky) return;
  const sp = sky.players[socketId];
  if (!sp) return;
  if (sp.state === PS.DISCONNECTED) return;

  // Host transfer (lobby only)
  if (sky.state === RS.LOBBY && sp.name === room.hostName) {
    const remaining = sky.playerOrder.filter(id => id !== socketId && sky.players[id] && !sky.players[id].isBot);
    if (remaining.length > 0) {
      const newHost = sky.players[remaining[0]];
      if (newHost) room.hostName = newHost.name;
    }
  }

  // ★ Phase 2: cancel pending respawn timer
  if (sky.respawnTimers && sky.respawnTimers[socketId]) {
    try { clearTimeout(sky.respawnTimers[socketId]); } catch (_) {}
    delete sky.respawnTimers[socketId];
  }

  sp.state = PS.DISCONNECTED;
  sp.disconnectedAt = Date.now();
  sp.ready = false;
  sp.respawnEndsAt = null;
  sp.invincibleUntil = null;

  if (sky.state === RS.LOBBY) {
    delete sky.players[socketId];
    sky.playerOrder = sky.playerOrder.filter(id => id !== socketId);
    if (humanCount(sky) === 0) removeAllBots(sky);
    if (sky.playerOrder.length === 0) {
      sky.state = RS.ENDED;
      room.gameType = 'flappy';
      room.raceStatus = 'lobby';
      clearTimers(sky);
    }
    pushLobbyState(room);
  } else {
    sendRoom(room, {
      type: 'sky_player_disconnected',
      playerId: socketId,
      player: Sky.publicPlayer(sp)
    });
    // The host's client simulates the bots — if the host drops, bots drop too.
    if (!sp.isBot && sp.name === room.hostName) {
      for (const bid of sky.playerOrder) {
        const bot = sky.players[bid];
        if (!bot || !bot.isBot || bot.state === PS.DISCONNECTED) continue;
        if (sky.respawnTimers && sky.respawnTimers[bid]) {
          try { clearTimeout(sky.respawnTimers[bid]); } catch (_) {}
          delete sky.respawnTimers[bid];
        }
        bot.state = PS.DISCONNECTED;
        bot.disconnectedAt = Date.now();
        sendRoom(room, { type: 'sky_player_disconnected', playerId: bid, player: Sky.publicPlayer(bot) });
      }
    }
    // ★ Phase 2: check if this disconnect ended the game
    if (sky.state === RS.PLAYING && Sky.allEliminatedOrDisconnected(room)) {
      endGame(room);
    }
  }
}
/* ---------------- Phase 2/3 stubs ---------------- */

/* ---------------- Gameplay handlers (Phase 2) ---------------- */

function scheduleRespawn(room, socketId, delayMs) {
  const sky = skyOf(room);
  if (!sky) return;

  sky.respawnTimers = sky.respawnTimers || {};
  if (sky.respawnTimers[socketId]) {
    try { clearTimeout(sky.respawnTimers[socketId]); } catch (_) {}
  }

  sky.respawnTimers[socketId] = setTimeout(() => {
    // Guards: room unchanged, still playing, still DEAD_WAITING
    if (rooms.get(room.id) !== room) return;
    const s = skyOf(room);
    if (!s || s.state !== RS.PLAYING) return;
    const pl = s.players[socketId];
    if (!pl || pl.state !== PS.DEAD_WAITING) return;

    delete s.respawnTimers[socketId];

    pl.state = PS.ALIVE;
    pl.respawnEndsAt = null;
    pl.invincibleUntil = Date.now() + SKY_CFG.INVINCIBLE_MS;

    sendRoom(room, {
      type: 'sky_revived',
      playerId: socketId,
      invincibleUntil: pl.invincibleUntil,
      score: pl.score
    });
  }, delayMs);
}

function clampScore(rawScore, elapsedMs, previousScore) {
  let s = (typeof rawScore === 'number' && isFinite(rawScore)) ? Math.floor(rawScore) : previousScore;
  if (s < 0) s = 0;
  // Match isScorePlausible's formula (includes +10 fudge)
  const maxPossible = Math.floor((elapsedMs / 1000) * Flappy.CFG.MAX_SCORE_PER_SEC) + 10;
  if (s > maxPossible) s = maxPossible;
  // Monotonic: never go backwards
  return Math.max(previousScore, s);
}

function onFlap(client, p, msg) {
  const room = roomOf(p);
  const sky = skyOf(room);
  if (!sky || sky.state !== RS.PLAYING) return true;
  const sp = sky.players[client.socketId];
  if (!sp || sp.state !== PS.ALIVE) return true;

  const tick = (typeof msg.tick === 'number' && isFinite(msg.tick) && msg.tick >= 0)
    ? Math.floor(msg.tick)
    : 0;

  sendRoom(room, {
    type: 'sky_flap_echo',
    playerId: client.socketId,
    tick
  }, client.exceptSocketId || client.socketId);

  return true;
}

function onDied(client, p, msg) {
  const room = roomOf(p);
  const sky = skyOf(room);
  if (!sky || sky.state !== RS.PLAYING) return true;
  const sp = sky.players[client.socketId];
  if (!sp) return true;
  if (sp.state !== PS.ALIVE) return true;        // idempotent: ignore if not alive
  sp.crashPending = false;

  const elapsedMs = Math.max(0, Date.now() - (sky.startTimestamp || Date.now()));
  sp.score = clampScore(msg.score, elapsedMs + (sp.adminBonus || 0) * 1000, sp.score);
  sp.hearts = Math.max(0, (sp.hearts || 0) - 1);
  // Owner's exact bird position at the moment of death, so every client
  // freezes the dead bird at the SAME spot (otherwise it stays wherever each
  // client's own simulation happened to have it).
  const deathY = (typeof msg.birdY === 'number' && isFinite(msg.birdY))
    ? Math.max(0, Math.min(1000, msg.birdY)) : null;

  if (sp.hearts > 0) {
    const respawnMs = Sky.getDifficultyConfig(sky.difficulty).respawnMs;
    sp.state = PS.DEAD_WAITING;
    sp.respawnEndsAt = Date.now() + respawnMs;

    sendRoom(room, {
      type: 'sky_player_died',
      playerId: client.socketId,
      hearts: sp.hearts,
      state: sp.state,
      respawnEndsAt: sp.respawnEndsAt,
      score: sp.score,
      birdY: deathY
    });

    scheduleRespawn(room, client.socketId, respawnMs);
  } else {
    sp.state = PS.ELIMINATED;
    sp.respawnEndsAt = null;
    sp.invincibleUntil = null;

    sendRoom(room, {
      type: 'sky_player_died',
      playerId: client.socketId,
      hearts: 0,
      state: sp.state,
      respawnEndsAt: null,
      score: sp.score,
      birdY: deathY
    });

    if (Sky.allEliminatedOrDisconnected(room)) {
      endGame(room);
    }
  }

  return true;
}

function onSync(client, p, msg) {
  const room = roomOf(p);
  const sky = skyOf(room);
  if (!sky || sky.state !== RS.PLAYING) return true;
  const sp = sky.players[client.socketId];
  if (!sp) return true;
  if (sp.state !== PS.ALIVE && sp.state !== PS.DEAD_WAITING) return true;

  const elapsedMs = Math.max(0, Date.now() - (sky.startTimestamp || Date.now()));
  sp.score = clampScore(msg.score, elapsedMs, sp.score);

  const before = sp.lastSyncedScore || 0;
  const scoreChanged = sp.score !== before;
  if (scoreChanged) sp.lastSyncedScore = sp.score;

  // Always forward — remote clients need Y for drift correction even when
  // score hasn't changed. Owner is authoritative for their own bird.
  // ★ NEW: include identity + health + respawn status as a periodic
  //   safety-net sync so clients can recover from a missed event message.
  sendRoom(room, {
    type: 'sky_sync',
    playerId: client.socketId,
    score: sp.score,
    birdY: (typeof msg.birdY === 'number' && isFinite(msg.birdY)) ? msg.birdY : null,
    birdV: (typeof msg.birdV === 'number' && isFinite(msg.birdV)) ? msg.birdV : null,
    // NEW status fields
    name: sp.name,
    color: sp.color,
    hearts: sp.hearts,
    state: sp.state,
    respawnEndsAt: sp.respawnEndsAt
  }, client.exceptSocketId || client.socketId);

  return true;
}
/* ---------------- ADMIN ACTIONS (NEW) ---------------- */

function handleSkyboundAdminAction(client, msg, room) {
  const sky = skyOf(room);

  // Works in ANY flappy/skybound room, even before the Skybound lobby is opened.
  if (msg.action === 'sky_allow_solo') {
    if (room.gameType !== 'flappy' && room.gameType !== 'skybound') return true;
    room.allowSoloStart = !!msg.state;
    if (sky) sky.allowSoloStart = room.allowSoloStart;
    if (sky) pushLobbyState(room);
    core.broadcastRoomState(room.id);
    return true;
  }

  if (!sky) return false;

  // ---- BOT ONLY: Take Down (= bot hits a pipe) / Remove (= bot disconnects) ----
  if (msg.action === 'sky_bot_takedown' || msg.action === 'sky_bot_remove_admin') {
    const bot = sky.players[msg.targetId];
    if (!bot || !bot.isBot) {
      sendToSocket(client.socketId, { type: 'system', text: 'Bots only.' });
      return true;
    }

    if (msg.action === 'sky_bot_takedown') {
      if (sky.state !== RS.PLAYING || bot.state !== PS.ALIVE) return true;
      if (bot.crashPending) return true;
      bot.crashPending = true;
      bot.invincibleUntil = null;
      ActivityLog.log(`Admin took down ${bot.name} in "${room.name}".`, 'admin', 'sky_bot_takedown', 'admin');

      // 1) Tell the host's client to steer the bot into the nearest pipe so the
      //    crash is real (the normal collision -> sky_bot_died -> onDied path).
      sendRoom(room, { type: 'sky_bot_crash', botId: bot.id });

      // 2) Safety net: if the bot somehow has not died within 5s (host tab
      //    asleep, etc.), kill it server-side the same way.
      sky.respawnTimers = sky.respawnTimers || {};
      const key = 'crash_' + bot.id;
      if (sky.respawnTimers[key]) { try { clearTimeout(sky.respawnTimers[key]); } catch (_) {} }
      const adminP = players.get(client.socketId);
      sky.respawnTimers[key] = setTimeout(() => {
        if (rooms.get(room.id) !== room) return;
        const s2 = skyOf(room);
        if (!s2) return;
        delete s2.respawnTimers[key];
        const b2 = s2.players[bot.id];
        if (!b2) return;
        b2.crashPending = false;
        if (s2.state === RS.PLAYING && b2.state === PS.ALIVE && adminP) {
          onDied({ socketId: bot.id, exceptSocketId: null }, adminP, { score: b2.score });
        }
      }, 5000);
      return true;
    }

    // Remove = same as a player disconnecting
    if (sky.state === RS.COUNTDOWN) {
      sendToSocket(client.socketId, { type: 'system', text: 'Wait for the countdown to finish before removing a bot.' });
      return true;
    }
    handlePlayerDisconnect(room, bot.id);
    ActivityLog.log(`Admin disconnected ${bot.name} from "${room.name}".`, 'admin', 'sky_bot_remove', 'admin');
    return true;
  }

  if (msg.action === 'sky_respawn_all') {
    if (sky.state !== RS.PLAYING) return true;
    for (const sId of sky.playerOrder) {
      const sp = sky.players[sId];
      if (!sp || sp.state === PS.ALIVE || sp.state === PS.DISCONNECTED) continue;

      if (sky.respawnTimers && sky.respawnTimers[sId]) {
        clearTimeout(sky.respawnTimers[sId]);
        delete sky.respawnTimers[sId];
      }

      sp.state = PS.ALIVE;
      sp.hearts = SKY_CFG.STARTING_HEARTS;
      sp.respawnEndsAt = null;
      sp.invincibleUntil = Date.now() + SKY_CFG.INVINCIBLE_MS;

      sendRoom(room, {
        type: 'sky_revived',
        playerId: sId,
        invincibleUntil: sp.invincibleUntil,
        score: sp.score
      });
    }
    return true;
  }

  if (msg.action === 'sky_add_score') {
    if (sky.state !== RS.PLAYING) return true;
    const sp = sky.players[client.socketId];
    if (!sp || sp.state === PS.DISCONNECTED) {
      sendToSocket(client.socketId, { type: 'system', text: 'You must be playing to test scores.' });
      return true;
    }

    const amount = parseInt(msg.amount, 10) || 0;
    if (amount > 0) {
      sp.score += amount;
      sp.adminBonus = (sp.adminBonus || 0) + amount; // so later syncs are not clamped below the bonus
      sendRoom(room, {
        type: 'sky_sync',
        playerId: client.socketId,
        score: sp.score,
        birdY: null,
        birdV: null,
        name: sp.name,
        color: sp.color,
        hearts: sp.hearts,
        state: sp.state,
        respawnEndsAt: sp.respawnEndsAt
      });
    }
    return true;
  }

  return false;
}

/* ---------------- Dispatchers ---------------- */
function handleSkybound(client, msg) {
  if (!msg || typeof msg.type !== 'string') return false;
  if (!msg.type.startsWith('sky_')) return false;

  const p = players.get(client.socketId);
  if (!p) return true; // consumed but no player

  switch (msg.type) {
    case 'sky_create': return onCreate(client, p, msg);
    case 'sky_join':   return onJoin(client, p, msg);
    case 'sky_ready':  return onReady(client, p, msg);
    case 'sky_bot_add':    return onBotAdd(client, p, msg);
    case 'sky_bot_remove': return onBotRemove(client, p, msg);
    case 'sky_bot_flap':   return onBotEvent(onFlap)(client, p, msg);
    case 'sky_bot_sync':   return onBotEvent(onSync)(client, p, msg);
    case 'sky_bot_died':   return onBotEvent(onDied)(client, p, msg);
    case 'sky_start':  return onStart(client, p, msg);
    case 'sky_leave':  return onLeave(client, p, msg);
    case 'sky_flap':   return onFlap(client, p, msg);
    case 'sky_died':   return onDied(client, p, msg);
    case 'sky_sync':   return onSync(client, p, msg);
    default: return true; // unknown sky_* consumed (no fallthrough)
  }
}

function handleSkyboundDisconnect(socketId) {
  if (!socketId) return;
  for (const room of rooms.values()) {
    const sky = skyOf(room);
    if (!sky) continue;
    if (sky.players[socketId]) {
      handlePlayerDisconnect(room, socketId);
      return;
    }
  }
}

module.exports = { handleSkybound, handleSkyboundDisconnect, handleSkyboundAdminAction };