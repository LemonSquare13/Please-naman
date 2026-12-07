/* ============================================
   public/games/flappybird/flappy-skybound.js
   Skybound — 4-player co-op Flappy (Phase 1: Lobby only).
   Hooks: Skybound.handleMessage(msg) ← called from app-core.js
   ============================================ */
(function () {
  'use strict';

  const COLORS = {
    red:    '#e74c3c',
    blue:   '#3498db',
    green:  '#2ecc71',
    yellow: '#f1c40f'
  };

  const Skybound = window.Skybound = {
    state: {
      active: false,
      roomId: null,
      isHost: false,
      difficulty: 'medium',
      lobby: null,
      gameStart: null,
      game: null,
      countdownValue: null,
      pendingLeave: false,
      _bound: false,
      _gameInput: false,
      spectateTargetId: null
    }
  };

  function el(id) { return document.getElementById(id); }
  function show(id) { const e = el(id); if (e) e.classList.remove('hidden'); }
  function hide(id) { const e = el(id); if (e) e.classList.add('hidden'); }
  function send(data) { if (window.safeSend) window.safeSend(data); }
  function toast(msg, isErr) {
    if (window.LCA && LCA.utils && LCA.utils.showToast) LCA.utils.showToast(msg, !!isErr);
    else console.log('[sky]', msg);
  }
  function currentUsername() {
    return (window.LCA && LCA.state && LCA.state.currentUser)
      ? LCA.state.currentUser.username : '';
  }
  function getMe() {
    const lb = Skybound.state.lobby;
    if (!lb || !lb.players) return null;
    const me = currentUsername();
    return lb.players.find(p => p.name === me) || null;
  }
  function isSoloRunning() {
    const F = window.FlappyBird;
    return !!(F && F.state && F.state.soloRunning);
  }

  function restoreSoloMenu() {
  show('flappySoloMenu');

  const F = window.FlappyBird;
  const room = F && F.state && F.state.room;

  const isHost = !!(
    room &&
    room.hostName === currentUsername()
  );

  // Restore the entire host controls container
  const hostCtrls = el('flappyHostControls');

  if (hostCtrls) {
    hostCtrls.classList.toggle('hidden', !isHost);
  }

  // Restore Start Run button
  const btn = el('flappyStartBtn');

  if (btn) {
    btn.classList.toggle('hidden', !isHost);
  }

  const t = el('flappyMenuText');

  if (t) {
    t.textContent = isHost
      ? 'You are the host. Click Start Run to play!'
      : 'Waiting for host to start...';
  }
}

  // ============ GAME LOOP (Phase 2) ============

  const LANE_Y_OFFSETS = [-90, -30, 30, 90];
  const GHOST_DELAY_TICKS = 0;
const SYNC_INTERVAL_TICKS = 4;       // ~15 syncs/sec (dati 2 sec)
const HUGE_DRIFT_THRESHOLD = 120;    // snap lang kung sobrang layo
const SYNC_BLEND = 0.3;              // gaano kabilis hihilahin papunta sa totoong Y
  function laneOffset(lane) { return LANE_Y_OFFSETS[lane] || 0; }
  function spawnBirdY(lane) {
    const C = window.FlappyRender.CFG;
    return (C.CANVAS_H - C.GROUND_H) / 2 - C.BIRD_SIZE / 2 + laneOffset(lane);
  }

  // ============ BOT AI (runs on the host's client only) ============
  // Returns true when the bot should flap this tick.
  function botShouldFlap(bot, pipes) {
    const C = window.FlappyRender.CFG;
    // next pipe the bird has not fully passed yet
    let next = null;
    for (const p of pipes) {
      if (p.x + C.PIPE_WIDTH < C.BIRD_X - 2) continue;
      if (!next || p.x < next.x) next = p;
    }
    const bottomLimit = next
      ? next.gapY + C.PIPE_GAP
      : (C.CANVAS_H - C.GROUND_H) / 2 + C.PIPE_GAP / 2;

    // Per-pipe "personality": how late the bot dares to flap (px above lower edge).
    if (next && bot._botPipe !== next.index) {
      bot._botPipe = next.index;
      bot._botMargin = 16 + Math.random() * 22;
      // occasional slip so bots are beatable / can lose hearts
      if (next.index >= 2 && Math.random() < 0.02) bot._botMargin = -30;
    }
    const margin = bot._botMargin == null ? 24 : bot._botMargin;

    // Flap once the bird's feet reach (lower edge - margin) and it is not already rising.
    return bot.birdY + C.BIRD_SIZE > bottomLimit - margin && bot.birdV > -2;
  }
  Skybound.botShouldFlap = botShouldFlap;

  // Admin "Take Down": steer the bot into the nearest pipe wall so it really crashes.
  function crashSteer(b, pipes) {
    const C = window.FlappyRender.CFG;
    let next = null;
    for (const p of pipes) {
      if (p.x + C.PIPE_WIDTH < C.BIRD_X - 2) continue;
      if (!next || p.x < next.x) next = p;
    }
    if (!next) { b.birdV += 0.8; return; }               // no pipe yet: nose-dive
    if (!b._crashDir) {
      const topDist = b.birdY - next.gapY;
      const botDist = (next.gapY + C.PIPE_GAP) - (b.birdY + C.BIRD_SIZE);
      b._crashDir = topDist < botDist ? 'up' : 'down';
    }
    if (b._crashDir === 'up') {
      if (b.birdV > -4) {
        window.FlappyRender.flapSkyBird(b);
        send({ type: 'sky_bot_flap', botId: b.id, tick: Skybound.state.game ? Skybound.state.game.tick : 0 });
      }
    } else {
      b.birdV += 0.8;                                    // dive into the lower pipe
    }
  }

  function botTick(game) {
    for (const b of game.players) {
      if (!b.isLocalBot || !b.alive || b.state !== 'ALIVE') continue;
      if (b._crashing) { crashSteer(b, game.pipes); continue; }
      if (botShouldFlap(b, game.pipes)) {
        window.FlappyRender.flapSkyBird(b);
        send({ type: 'sky_bot_flap', botId: b.id, tick: game.tick });
      }
    }
  }

  function findMe(game) {
    if (!game) return null;
    return game.players.find(p => p.isMe) || null;
  }

  function buildGameFromPayload(payload) {
  const meName = currentUsername();
  const players = payload.players.map(p => ({
    id: p.id,
    name: p.name,
    lane: p.lane,
    color: p.color,
    birdY: spawnBirdY(p.lane),
    birdV: 0,
    alive: p.state === 'ALIVE',
    prevAlive: p.state === 'ALIVE',
    diedSent: false,
    score: p.score || 0,
    scoredSet: new Set(),
    hearts: (typeof p.hearts === 'number' ? p.hearts : 3),
    state: p.state || 'ALIVE',
    respawnEndsAt: p.respawnEndsAt || null,
    invincibleUntil: p.invincibleUntil || 0,
    isMe: p.name === meName,
    isBot: !!p.isBot,
    // The host's client simulates + reports the bots (see botTick)
    isLocalBot: !!p.isBot && payload.hostName === meName
  }));

  return {
    seed: payload.seed,
    startTimestamp: payload.startTimestamp,
    difficulty: payload.difficulty,
    respawnMs: payload.respawnMs,
    invincibleMs: payload.invincibleMs,
    ghostDelayMs: payload.ghostDelayMs || 150,
    // server-clock offset: (server now) = Date.now() + clockOffset
    clockOffset: (typeof payload.serverTime === 'number') ? (payload.serverTime - Date.now()) : 0,
    lastSyncTick: 0,
    tick: 0,
    running: false,
    rafId: null,
    lastFrameTime: 0,
    accumulator: 0,
    pipes: window.FlappyRender.createPipes(payload.seed),
    nextPipeIndex: 5,
    players,
    pendingFlaps: {},
    syncBuffer: {}, // ★ NEW
    lastScoreSum: -1,
    lastStripSignature: ''
  };
}

  function startGameLoop(payload) {
    stopGameLoop();
    const game = buildGameFromPayload(payload);
    Skybound.state.game = game;

    hide('skyLobby');
    hide('skyCountdown');
    hide('skyStartNotice');
    hide('flappySoloMenu');
    hide('flappySoloCanvasWrap');
    hide('flappySoloGameOver');
    show('skyGame');

    renderPlayerStrip();
    updateTeamScore(0);

    game.running = true;
    game.lastFrameTime = performance.now();
    game.rafId = requestAnimationFrame(gameLoop);
  }

  function stopGameLoop() {
    const game = Skybound.state.game;
    Skybound.state.spectateTargetId = null;
    if (!game) return;
    game.running = false;
    if (game.rafId) cancelAnimationFrame(game.rafId);
    game.rafId = null;
  }

  function gameLoop(frameTime) {
    const game = Skybound.state.game;
    if (!game || !game.running) return;

    try {
      const TICK_MS = window.FlappyRender.CFG.TICK_MS;
      const dt = frameTime - game.lastFrameTime;
      game.lastFrameTime = frameTime;
      game.accumulator += Math.min(dt, 200);

      // ★ CLOCK-DRIVEN TICKS: every client runs the same tick number at the same
      //   real moment (tick = time since the server's startTimestamp). Before, each
      //   client counted its own ticks from whenever it received "start" and DROPPED
      //   time on slow / throttled frames (split-screen, floating window, background
      //   tab), so pipes and birds drifted apart between players.
      const doTick = () => {
        applyDueRemoteFlaps(game);
        botTick(game);
        window.FlappyRender.stepSkybound(game, game.seed);
        detectDeaths(game);
        game.tick++;
      };
      if (typeof game.startTimestamp === 'number' && isFinite(game.startTimestamp)) {
        const srvNow = Date.now() + (game.clockOffset || 0);
        const target = Math.floor((srvNow - game.startTimestamp) / TICK_MS);
        let steps = 0;
        while (game.tick < target && steps < 3000) { doTick(); steps++; }
      } else {
        while (game.accumulator >= TICK_MS) { doTick(); game.accumulator -= TICK_MS; }
      }

applyDueSyncCorrections(game);    // ★ NEW
      validateSpectateTarget(game);

      const canvas = el('skyCanvas');
      if (canvas) {
        const ctx = canvas.getContext('2d');
        window.FlappyRender.render(ctx, { skybound: game });
        drawSpectateHighlight(ctx, game);
      }

      const sum = game.players.reduce((s, p) => s + (p.score || 0), 0);
      if (sum !== game.lastScoreSum) {
        game.lastScoreSum = sum;
        updateTeamScore(sum);
      }

      const sig = game.players
        .map(p => `${p.id}:${p.hearts}:${p.state}:${p.alive ? 1 : 0}`)
        .join('|');
      if (sig !== game.lastStripSignature) {
        game.lastStripSignature = sig;
        renderPlayerStrip();
      }

      if (game.tick > 0 && game.tick % 10 === 0) tickCountdowns();

    if (game.tick > 0 && game.tick - (game.lastSyncTick || 0) >= SYNC_INTERVAL_TICKS) {
  game.lastSyncTick = game.tick;
  const me = findMe(game);
  if (me && me.alive) {
    // ★ Send birdY/birdV so remote clients can correct drift
    send({ type: 'sky_sync', score: me.score, birdY: me.birdY, birdV: me.birdV });
  }
  for (const b of game.players) {
    if (b.isLocalBot && b.alive && b.state === 'ALIVE') {
      send({ type: 'sky_bot_sync', botId: b.id, score: b.score, birdY: b.birdY, birdV: b.birdV });
    }
  }
}
    } catch (err) {
      console.error('[sky] gameLoop error:', err);
    }

    game.rafId = requestAnimationFrame(gameLoop);
  }

  function applyDueRemoteFlaps(game) {
  const now = Date.now();
  for (const pid in game.pendingFlaps) {
    const queue = game.pendingFlaps[pid];
    if (!queue || !queue.length) { delete game.pendingFlaps[pid]; continue; }

    const p = game.players.find(x => x.id === pid);
    if (!p) { delete game.pendingFlaps[pid]; continue; }

    while (queue.length && now >= queue[0].dueAt) {
      queue.shift();
      if (p.alive) window.FlappyRender.flapSkyBird(p);
    }
    if (!queue.length) delete game.pendingFlaps[pid];
  }
}
// ★ Gentle drift correction — no snapping, no teleport.
//   Applied every tick (not just per-sync) so the pull is smooth.
//   Target Y is buffered with the same 150ms delay as flap echoes,
//   so we're always comparing apples to apples.
function applyDueSyncCorrections(game) {
  const now = Date.now();
  for (const pid in game.syncBuffer) {
    const buf = game.syncBuffer[pid];
    if (!buf || !buf.length) { delete game.syncBuffer[pid]; continue; }
    const p = game.players.find(x => x.id === pid);
    if (!p || !p.alive) { delete game.syncBuffer[pid]; continue; }

    // Kunin ang pinakabagong sample na due na
    let sample = null;
    while (buf.length && now >= buf[0].dueAt) sample = buf.shift();
    if (!sample) continue;

    const error = sample.birdY - p.birdY;

    if (Math.abs(error) > HUGE_DRIFT_THRESHOLD) {
      p.birdY = sample.birdY;
    } else {
      p.birdY += error * SYNC_BLEND;   // smooth na hila, walang teleport
    }
    if (typeof sample.birdV === 'number') p.birdV = sample.birdV;
  }
}
  
  function detectDeaths(game) {
    for (const p of game.players) {
      if (p.prevAlive && !p.alive && p.state === 'ALIVE') {
        if (p.isMe && !p.diedSent) {
          p.diedSent = true;
          send({ type: 'sky_died', score: p.score, tick: game.tick, birdY: p.birdY });
        } else if (p.isLocalBot && !p.diedSent) {
          p.diedSent = true;
          send({ type: 'sky_bot_died', botId: p.id, score: p.score, tick: game.tick, birdY: p.birdY });
        }
      }
      p.prevAlive = p.alive;
    }
  }

  function updateTeamScore(n) {
    const e = el('skyTeamScore');
    if (e) e.textContent = String(n);
  }

  function tickCountdowns() {
    const game = Skybound.state.game;
    if (!game) return;
    const strip = el('skyPlayerStrip');
    if (!strip) return;
    const now = Date.now();
    for (const p of game.players) {
      if (p.state !== 'DEAD_WAITING' || !p.respawnEndsAt) continue;
      const span = strip.querySelector(`[data-countdown-id="${p.id}"]`);
      if (!span) continue;
      const remaining = Math.max(0, p.respawnEndsAt - now);
      const secs = Math.ceil(remaining / 1000);
      const text = `⏳ ${secs}s`;
      if (span.textContent !== text) span.textContent = text;
    }
  }

  const NO_SIGNAL_SVG = '<svg class="sky-nosignal" viewBox="0 0 24 24" width="16" height="16" fill="none" '
    + 'stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-label="disconnected">'
    + '<path d="M2 8.8a15 15 0 0 1 20 0"/><path d="M5 12.5a10 10 0 0 1 14 0"/>'
    + '<path d="M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1" fill="currentColor" stroke="none"/>'
    + '<path d="M3 3 L21 21" stroke-width="2.4"/></svg>';

  function renderPlayerStrip() {
    const game = Skybound.state.game;
    if (!game) return;
    const strip = el('skyPlayerStrip');
    if (!strip) return;

    const me = findMe(game);
    const canSpectate = !!me && me.state !== 'ALIVE';
    const targetId = Skybound.state.spectateTargetId;

    strip.innerHTML = game.players.map(p => {
      const color = COLORS[p.color] || '#999';
      const hearts = p.hearts > 0 ? '♥'.repeat(p.hearts) : '✕';
      const isAlive = p.alive && p.state === 'ALIVE';
      const cls = ['sky-player-chip'];
      if (p.isMe) cls.push('me');
      if (!isAlive) cls.push('dead');
      if (p.state === 'ELIMINATED') cls.push('eliminated');
      if (p.state === 'DISCONNECTED') cls.push('disconnected');
      if (canSpectate && !p.isMe) cls.push('selectable');
      if (p.id === targetId) cls.push('spectating');

      let extra = '';
      if (p.state === 'DEAD_WAITING' && p.respawnEndsAt) {
        const remaining = Math.max(0, p.respawnEndsAt - Date.now());
        const secs = Math.ceil(remaining / 1000);
        extra = `<span class="sky-chip-countdown" data-countdown-id="${p.id}">⏳ ${secs}s</span>`;
      } else if (p.state === 'ELIMINATED') {
        extra = `<span class="sky-chip-tag">ELIMINATED</span>`;
      } else if (p.state === 'DISCONNECTED') {
        extra = `<span class="sky-chip-tag">DISCONNECTED</span>`;
      }

      const eye = (p.id === targetId) ? '👁 ' : '';

      // After 5s a disconnected bird collapses to: dot + name + "no signal" wifi icon
      if (p.state === 'DISCONNECTED' && (!p.dcAt || Date.now() - p.dcAt >= 5000)) {
        cls.push('dc-collapsed');
        return `<div class="${cls.join(' ')}" data-player-id="${p.id}">`
          + `<span class="dot" style="background:${color}"></span>`
          + `<span class="sky-chip-name">${p.name}</span>`
          + NO_SIGNAL_SVG
          + `</div>`;
      }

      return `<div class="${cls.join(' ')}" data-player-id="${p.id}">`
        + `<span class="dot" style="background:${color}"></span>`
        + `<span class="sky-chip-name">${eye}${p.name}</span>`
        + `<span class="hearts">${hearts}</span>`
        + extra
        + `</div>`;
    }).join('');
  }

  function validateSpectateTarget(game) {
    const me = findMe(game);
    if (!me || me.state === 'ALIVE') {
      if (Skybound.state.spectateTargetId !== null) {
        Skybound.state.spectateTargetId = null;
        renderPlayerStrip();
      }
      return;
    }
    const tid = Skybound.state.spectateTargetId;
    if (!tid) return;
    const target = game.players.find(p => p.id === tid);
    if (!target || target.state === 'ELIMINATED' || target.state === 'DISCONNECTED') {
      const aliveOther = game.players.find(p => !p.isMe && p.state === 'ALIVE');
      Skybound.state.spectateTargetId = aliveOther ? aliveOther.id : null;
      renderPlayerStrip();
    }
  }

  function drawSpectateHighlight(ctx, game) {
    const tid = Skybound.state.spectateTargetId;
    if (!tid) return;
    const target = game.players.find(p => p.id === tid);
    if (!target) return;
    const C = window.FlappyRender.CFG;
    const cx = C.BIRD_X + C.BIRD_SIZE / 2;
    const cy = target.birdY + C.BIRD_SIZE / 2;
    const t = Date.now() / 400;
    const r = C.BIRD_SIZE * 0.9 + Math.sin(t) * 3;
    ctx.save();
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 2;
    ctx.shadowColor = '#d4af37';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // ============ INPUT ============

 function onLocalFlap() {
  const game = Skybound.state.game;
  if (!game || !game.running) return;
  const me = findMe(game);
  if (!me || !me.alive || me.state !== 'ALIVE') return;
  // ★ FIX: REMOVED invincibility block. The bird still falls under gravity
  //   during the 1.5s respawn invincibility window. Blocking flaps there
  //   drops the bird to the ground, then insta-death when invincibility ends.
  //   Invincibility is a collision-only safety net — input must stay responsive.

  window.FlappyRender.flapSkyBird(me);
  send({ type: 'sky_flap', tick: game.tick });
}
  function installGameInput() {
  if (Skybound.state._gameInput) return;
  Skybound.state._gameInput = true;

  // --- Keyboard (unchanged) ---
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space') return;
    const game = Skybound.state.game;
    if (!game || !game.running) return;
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    e.preventDefault();
    onLocalFlap();
  });

  // ★ FIX: Bind pointer/touch directly on the canvas — matches solo mode's
  //   pattern. `click` alone has ~300ms mobile delay and misses rapid taps.
  //   A small time-guard prevents pointerdown → click double-fire.
  const canvas = el('skyCanvas');
  if (canvas) {
    let lastFlapAt = 0;
    const fire = (e) => {
      if (e && e.cancelable) e.preventDefault();
      const now = Date.now();
      if (now - lastFlapAt < 40) return;
      lastFlapAt = now;
      onLocalFlap();
    };
    canvas.addEventListener('pointerdown', fire, { passive: false });
    // Fallback for browsers without PointerEvent
    canvas.addEventListener('touchstart', fire, { passive: false });
    // Click fallback (only fires if pointerdown didn't, e.g. keyboard-synth clicks)
    canvas.addEventListener('click', (e) => {
      if (Date.now() - lastFlapAt < 400) return;
      fire(e);
    });
  }

  // --- Spectate-chip selector (unchanged) ---
  document.addEventListener('click', (e) => {
    const chip = e.target && e.target.closest && e.target.closest('.sky-player-chip');
    if (!chip) return;
    const game = Skybound.state.game;
    if (!game || !game.running) return;
    const me = findMe(game);
    if (!me) return;
    if (me.state === 'ALIVE') return;
    const targetId = chip.dataset.playerId;
    if (!targetId || targetId === me.id) {
      Skybound.state.spectateTargetId = null;
    } else {
      Skybound.state.spectateTargetId =
        (Skybound.state.spectateTargetId === targetId) ? null : targetId;
    }
    renderPlayerStrip();
  });
}
  // ============ UI OPEN / CLOSE ============

  function openLobby() {
    Skybound.state.active = true;
    show('skyLobby');
    hide('flappySoloMenu');
    hide('flappySoloCanvasWrap');
    hide('flappySoloGameOver');
  }

  function closeLobby() {
    Skybound.state.active = false;
    Skybound.state.lobby = null;
    Skybound.state.gameStart = null;
    Skybound.state.countdownValue = null;
    Skybound.state.pendingLeave = false;
    hide('skyLobby');
    hide('skyCountdown');
    hide('skyStartNotice');
    hide('skyJoinHintStandalone');
restoreSoloMenu();
}

  // ============ RENDER ============

  function renderLobby() {
    const lb = Skybound.state.lobby;
    if (!lb) return;

    const titleEl = el('skyLobbyTitle');
    if (titleEl) {
      titleEl.textContent = `🦅 SKYBOUND — ${lb.players.length}/4 players`;
    }
    const diffEl = el('skyLobbyDifficulty');
    if (diffEl) {
      const labels = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
      const secs = { easy: 10, medium: 15, hard: 20 };
      diffEl.textContent = `Respawn: ${labels[lb.difficulty] || lb.difficulty} (${secs[lb.difficulty] || '?'}s)`;
    }

    const slotsEl = el('skyLobbySlots');
    if (slotsEl) {
      const me = currentUsername();
      const parts = [];
      // Lanes are only assigned when the race starts (lane = -1 in the lobby),
      // so in the lobby seat players in join order instead.
      const hasLanes = lb.players.some(x => typeof x.lane === 'number' && x.lane >= 0);
      for (let i = 0; i < 4; i++) {
        const p = hasLanes ? lb.players.find(x => x.lane === i) : lb.players[i];
        if (!p) {
          parts.push(`<div class="sky-slot empty"><span class="sky-slot-empty-text">— empty —</span></div>`);
          continue;
        }
        const color = COLORS[p.color] || '#999';
        const hearts = '♥'.repeat(p.hearts || 0) + '♡'.repeat(Math.max(0, 3 - (p.hearts || 0)));
        const isMe = p.name === me;
        const isDisconnected = p.state === 'DISCONNECTED';
        const readyLabel = p.ready ? '✓ READY' : '…waiting';
        const readyClass = p.ready ? 'ready' : 'waiting';
        parts.push(`
          <div class="sky-slot${isMe ? ' me' : ''}${isDisconnected ? ' disconnected' : ''}" data-player-id="${p.id}">
            <div class="sky-slot-color" style="background:${color}"></div>
            <div class="sky-slot-info">
              <div class="sky-slot-name">${p.isBot ? '🤖 ' : ''}${p.name}${isDisconnected ? ' <span class="sky-slot-x">✕</span>' : ''}</div>
              <div class="sky-slot-hearts">${hearts}</div>
            </div>
            <div class="sky-slot-status ${readyClass}">${readyLabel}</div>
          </div>
        `);
      }
      slotsEl.innerHTML = parts.join('');
    }

    const me = getMe();
    const isHost = lb.hostName === currentUsername();

    const readyBtn = el('skyReadyBtn');
    if (readyBtn) {
      readyBtn.classList.toggle('hidden', !me);
      if (me) readyBtn.textContent = me.ready ? '✗ Unready' : '✓ Ready';
    }

    const joinBtn = el('skyJoinBtn');
    if (joinBtn) {
      const canJoin = !me && lb.players.length < 4;
      joinBtn.classList.toggle('hidden', !canJoin);
    }

    const startBtn = el('skyStartBtn');
    if (startBtn) {
      startBtn.classList.toggle('hidden', !isHost);
      const readyCount = lb.players.filter(p => p.ready).length;
      const enoughPlayers = lb.players.length >= 2 || (lb.allowSoloStart && lb.players.length >= 1);
      // Host is auto-readied by the server on start, so solo/admin start only needs the others ready.
      const othersReady = lb.players.every(p => p.ready || p.name === lb.hostName);
      const allReady = enoughPlayers && (lb.players.length >= 2 ? lb.players.every(p => p.ready) : othersReady);
      startBtn.disabled = !allReady;
      startBtn.textContent = allReady
        ? '▶ Start Game'
        : `▶ Start (${readyCount}/${lb.players.length} ready)`;
    }

    const leaveBtn = el('skyLeaveBtn');
    if (leaveBtn) leaveBtn.classList.toggle('hidden', !me && !isHost);

    // Bot controls (host only, lobby only)
    const botRow = el('skyBotRow');
    if (botRow) {
      botRow.classList.toggle('hidden', !(isHost && lb.state === 'LOBBY'));
      const botCount = lb.players.filter(x => x.isBot).length;
      const cnt = el('skyBotCount');
      if (cnt) cnt.textContent = String(botCount);
      const minus = el('skyBotMinus');
      const plus = el('skyBotPlus');
      if (minus) minus.disabled = botCount === 0;
      if (plus) plus.disabled = lb.players.length >= 4;
    }
  }

  function showCountdown(value) {
    const wrap = el('skyCountdown');
    const text = el('skyCountdownText');
    if (!wrap || !text) return;
    text.textContent = value;
    text.classList.toggle('go', value === 'GO');
    wrap.classList.remove('hidden');
    text.classList.remove('pop');
    void text.offsetWidth;
    text.classList.add('pop');
  }
  function hideCountdown() { hide('skyCountdown'); }

  // ============ RESULTS SCREEN ============

  function showResults(msg) {
    const wrap = el('skyResults');
    if (!wrap) { toast(`Skybound ended — Team score: ${msg.teamScore}`, false); return; }
    const players = Array.isArray(msg.players) ? msg.players : [];

    el('skyResultsTeam').textContent = String(msg.teamScore || 0);
    const secs = Math.max(0, Math.round((msg.durationMs || 0) / 1000));
    el('skyResultsTime').textContent =
      `⏱ ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

    // MVP (only if somebody actually scored)
    const mvp = players.find(p => p.id === msg.mvpId);
    const mvpBox = el('skyResultsMvp');
    if (mvp && (mvp.score || 0) > 0) {
      el('skyResultsMvpName').textContent = (mvp.isBot ? '🤖 ' : '') + mvp.name;
      el('skyResultsMvpScore').textContent = String(mvp.score || 0);
      mvpBox.classList.remove('hidden');
    } else {
      mvpBox.classList.add('hidden');
    }

    // Individual scores (already ranked, highest first)
    const me = currentUsername();
    const list = el('skyResultsList');
    list.textContent = '';
    players.forEach((p, i) => {
      const row = document.createElement('div');
      row.className = 'sky-results-row' + (p.name === me ? ' me' : '') + (p.id === msg.mvpId && (p.score || 0) > 0 ? ' mvp' : '');

      const rank = document.createElement('span');
      rank.className = 'sky-results-rank';
      rank.textContent = '#' + (i + 1);

      const dot = document.createElement('span');
      dot.className = 'sky-results-dot';
      dot.style.background = COLORS[p.color] || '#999';

      const name = document.createElement('span');
      name.className = 'sky-results-name';
      name.textContent = (p.isBot ? '🤖 ' : '') + p.name + (p.name === me ? ' (you)' : '');

      const status = document.createElement('span');
      status.className = 'sky-results-status';
      status.textContent = p.state === 'DISCONNECTED' ? 'left'
        : (p.hearts > 0 ? '♥'.repeat(p.hearts) : 'out');

      const score = document.createElement('span');
      score.className = 'sky-results-score';
      score.textContent = String(p.score || 0);

      row.append(rank, dot, name, status, score);
      list.appendChild(row);
    });

    show('skyResults');
  }

  function hideResults() { hide('skyResults'); }

  // ============ EVENT BINDING ============

  function bindOnce() {
    if (Skybound.state._bound) return;
    Skybound.state._bound = true;

    document.querySelectorAll('.sky-diff-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.sky-diff-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        Skybound.state.difficulty = btn.dataset.diff || 'medium';
      });
    });

    const createConfirm = el('skyCreateConfirm');
    if (createConfirm) createConfirm.addEventListener('click', () => {
      send({ type: 'sky_create', difficulty: Skybound.state.difficulty });
      hide('skyCreateModal');
    });
    const createCancel = el('skyCreateCancel');
    if (createCancel) createCancel.addEventListener('click', () => hide('skyCreateModal'));

    const playBtn = el('skyPlayBtn');
    if (playBtn) playBtn.addEventListener('click', () => {
      if (isSoloRunning()) { toast('Cannot start Skybound during a solo run.', true); return; }
      if (Skybound.state.active) { toast('Skybound lobby is already open.'); return; }
      show('skyCreateModal');
    });

    const joinBtn = el('skyJoinBtn');
    if (joinBtn) joinBtn.addEventListener('click', () => send({ type: 'sky_join' }));

    const readyBtn = el('skyReadyBtn');
    if (readyBtn) readyBtn.addEventListener('click', () => send({ type: 'sky_ready' }));

    const startBtn = el('skyStartBtn');
    if (startBtn) startBtn.addEventListener('click', () => send({ type: 'sky_start' }));

    const resultsReturn = el('skyResultsReturn');
    if (resultsReturn) resultsReturn.addEventListener('click', hideResults);

    const botPlus = el('skyBotPlus');
    if (botPlus) botPlus.addEventListener('click', () => send({ type: 'sky_bot_add' }));
    const botMinus = el('skyBotMinus');
    if (botMinus) botMinus.addEventListener('click', () => send({ type: 'sky_bot_remove' }));

    const leaveBtn = el('skyLeaveBtn');
    if (leaveBtn) leaveBtn.addEventListener('click', () => {
      Skybound.state.pendingLeave = true;
      send({ type: 'sky_leave' });
    });

    const hintBtn = el('flappySkyJoinHint');
    if (hintBtn) hintBtn.addEventListener('click', () => Skybound.showPending());

    const closeStartNotice = el('skyStartNoticeClose');
    if (closeStartNotice) closeStartNotice.addEventListener('click', () => hide('skyStartNotice'));

    installGameInput();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindOnce);
  } else {
    bindOnce();
  }

  // ============ MESSAGE HANDLER ============

  function handleMessage(msg) {
    if (!msg || typeof msg.type !== 'string' || msg.type.indexOf('sky_') !== 0) return false;
    bindOnce();

    switch (msg.type) {
      case 'sky_lobby_state': {
        const lb = msg.state;
        if (Skybound.state.pendingLeave) {
          const meInLobby = lb.players.find(p => p.name === currentUsername());
          if (!meInLobby) {
            Skybound.state.pendingLeave = false;
            closeLobby();
            return true;
          }
        }
        Skybound.state.lobby = lb;
        Skybound.state.roomId = lb.roomId;
        Skybound.state.isHost = lb.hostName === currentUsername();
        if (isSoloRunning()) return true;
        if (!Skybound.state.active) openLobby();
        renderLobby();
        return true;
      }

      case 'sky_countdown': {
        if (!Skybound.state.active) openLobby();
        Skybound.state.countdownValue = msg.value;
        showCountdown(msg.value);
        return true;
      }

      case 'sky_game_start': {
        Skybound.state.gameStart = msg;
        Skybound.state.active = true;
        hideCountdown();
        installGameInput();
        startGameLoop(msg);
        return true;
      }

   case 'sky_player_died': {
  const game = Skybound.state.game;
  if (!game) return true;
  const p = game.players.find(x => x.id === msg.playerId);
  if (!p) return true;
  p.hearts = (typeof msg.hearts === 'number') ? msg.hearts : p.hearts;
  p.state = msg.state || (p.hearts === 0 ? 'ELIMINATED' : 'DEAD_WAITING');
  p.respawnEndsAt = msg.respawnEndsAt || null;
  p.alive = false;
  p._crashing = false; p._crashDir = null;
  // Snap remote copies of the bird to where it REALLY died (owner's position)
  if (!p.isMe && !p.isLocalBot && typeof msg.birdY === 'number' && isFinite(msg.birdY)) {
    p.birdY = msg.birdY;
    p.birdV = 0;
    p.syncTargetY = null;
  }
// --- TEST SCORE ANIMATION FIX ---
if (typeof msg.score === 'number' && msg.score > p.score) {
  const targetScore = msg.score;
  const startScore = p.score;
  const diff = targetScore - startScore;

  if (diff > 5) {
    let currentVisualScore = startScore;
    const step = Math.ceil(diff / 20);

    if (p._scoreAnim) clearInterval(p._scoreAnim);

    p._scoreAnim = setInterval(() => {
      currentVisualScore += step;
      if (currentVisualScore >= targetScore) {
        currentVisualScore = targetScore;
        clearInterval(p._scoreAnim);
        p._scoreAnim = null;
      }
      p.score = currentVisualScore;

      const sum = game.players.reduce((s, pl) => s + (pl.score || 0), 0);
      updateTeamScore(sum);
    }, 50);
  } else {
    p.score = targetScore;
  }
} else if (typeof msg.score === 'number') {
  p.score = msg.score;
}
// ---------------------------------
  // ★ Clear stale corrections + echo queue — bird is about to vanish anyway
  delete game.syncBuffer[msg.playerId];
  delete game.pendingFlaps[msg.playerId];
  return true;
}

   case 'sky_revived': {
  const game = Skybound.state.game;
  if (!game) return true;
  const p = game.players.find(x => x.id === msg.playerId);
  if (!p) return true;
  p.state = 'ALIVE';
  p._crashing = false; p._crashDir = null;
  p.alive = true;
  p.prevAlive = true;
  p.diedSent = false;
  p.birdY = spawnBirdY(p.lane);
  p.birdV = 0;
  p.scoredSet = new Set();
  p.invincibleUntil = msg.invincibleUntil || null;
  p.respawnEndsAt = null;
  // ★ Clear any stale corrections so the respawned bird doesn't get
  //   pulled toward its old death position
  p.syncTargetY = null;
  delete game.syncBuffer[msg.playerId];
  delete game.pendingFlaps[msg.playerId];
  return true;
}

  case 'sky_flap_echo': {
  const game = Skybound.state.game;
  if (!game || !msg.playerId) return true;
  const p = game.players.find(x => x.id === msg.playerId);
  if (!p || p.isMe || p.isLocalBot) return true;
  if (!game.pendingFlaps[msg.playerId]) game.pendingFlaps[msg.playerId] = [];
  const q = game.pendingFlaps[msg.playerId];
  q.push({ dueAt: Date.now() + GHOST_DELAY_TICKS * window.FlappyRender.CFG.TICK_MS });
  if (q.length > 60) q.shift();
  return true;
}
case 'sky_sync': {
  const game = Skybound.state.game;
  if (!game || !msg.playerId) return true;
  const p = game.players.find(x => x.id === msg.playerId);
  if (!p) return true;
  if (typeof msg.score === 'number') p.score = msg.score;

  // ★ NEW: refresh identity + health + respawn status from sync (safety net)
  if (msg.name) p.name = msg.name;
  if (msg.color) p.color = msg.color;
  if (typeof msg.hearts === 'number') p.hearts = msg.hearts;
  if (msg.respawnEndsAt !== undefined) p.respawnEndsAt = msg.respawnEndsAt;

  // Only allow state to "worsen" via sync (missed death msg).
  // Never revive via sync — that comes from sky_revived.
  if (msg.state) {
    const rank = { ALIVE: 0, DEAD_WAITING: 1, ELIMINATED: 2 };
    const cur = rank[p.state] != null ? rank[p.state] : 0;
    const inc = rank[msg.state] != null ? rank[msg.state] : 0;
    if (inc > cur) {
      p.state = msg.state;
      if (msg.state === 'DEAD_WAITING' || msg.state === 'ELIMINATED') {
        p.alive = false;
      }
    }
  }

  if (!p.isMe && !p.isLocalBot && typeof msg.birdY === 'number' && isFinite(msg.birdY)) {
    if (!game.syncBuffer[msg.playerId]) game.syncBuffer[msg.playerId] = [];
    game.syncBuffer[msg.playerId].push({
      dueAt: Date.now(),
      birdY: msg.birdY,
      birdV: (typeof msg.birdV === 'number' && isFinite(msg.birdV)) ? msg.birdV : null
    });
    if (game.syncBuffer[msg.playerId].length > 10) {
      game.syncBuffer[msg.playerId].shift();
    }
  }
  return true;
}

      case 'sky_bot_crash': {
        const cg = Skybound.state.game;
        if (!cg) return true;
        const cb = cg.players.find(x => x.id === msg.botId);
        if (cb && cb.isLocalBot && cb.alive) {   // only the host simulates the bot
          cb._crashing = true;
          cb._crashDir = null;
          cb.invincibleUntil = 0;
        }
        return true;
      }

      case 'sky_player_disconnected': {
        // In-game: the bird leaves the field like a disconnected player
        const dg = Skybound.state.game;
        if (dg) {
          const dp = dg.players.find(x => x.id === msg.playerId);
          if (dp) {
            dp.state = 'DISCONNECTED';
            dp.dcAt = Date.now();
            setTimeout(() => { if (Skybound.state.game === dg) renderPlayerStrip(); }, 5100);
            dp.alive = false;
            dp.respawnEndsAt = null;
            if (dp._scoreAnim) { clearInterval(dp._scoreAnim); dp._scoreAnim = null; }
            if (dg.syncBuffer) delete dg.syncBuffer[msg.playerId];
            if (dg.pendingFlaps) delete dg.pendingFlaps[msg.playerId];
          }
        }
        if (Skybound.state.lobby) {
          const idx = Skybound.state.lobby.players.findIndex(p => p.id === msg.playerId);
          if (idx >= 0 && msg.player) {
            Skybound.state.lobby.players[idx] = { ...Skybound.state.lobby.players[idx], ...msg.player };
            renderLobby();
          }
        }
        return true;
      }

      case 'sky_game_end': {
        stopGameLoop();
        Skybound.state.game = null;
        hideCountdown();
        hide('skyLobby');
        hide('skyStartNotice');
        hide('skyGame');
        Skybound.state.active = false;
        Skybound.state.lobby = null;
        Skybound.state.gameStart = null;
restoreSoloMenu();
showResults(msg);
        return true;
      }
    }

    return true;
  }

  // ============ PUBLIC HELPERS ============

  Skybound.hasCachedLobby = function () {
    return !!Skybound.state.lobby && !Skybound.state.active;
  };

  Skybound.showPending = function () {
    if (Skybound.hasCachedLobby()) {
      openLobby();
      renderLobby();
    }
  };

  Skybound.reset = function () {
    Skybound.state.active = false;
    Skybound.state.lobby = null;
    Skybound.state.gameStart = null;
    Skybound.state.countdownValue = null;
    Skybound.state.roomId = null;
    Skybound.state.isHost = false;
    Skybound.state.pendingLeave = false;
    Skybound.state.spectateTargetId = null;
    hide('skyLobby');
    hide('skyCountdown');
    hide('skyStartNotice');
    hide('skyResults');
    stopGameLoop();
    Skybound.state.game = null;
    hide('skyGame');
    restoreSoloMenu();
  };

  // Refresh the Mod Menu bot list on events that change a bot's status
  // (not on sky_sync / flap — those fire constantly and would eat button taps).
  const MOD_REFRESH_TYPES = ['sky_lobby_state', 'sky_game_start', 'sky_player_died',
    'sky_revived', 'sky_player_disconnected', 'sky_game_end'];
  Skybound.handleMessage = function (msg) {
    const handled = handleMessage(msg);
    if (msg && MOD_REFRESH_TYPES.indexOf(msg.type) >= 0 && window.refreshModUserList) {
      try { window.refreshModUserList(); } catch (_) {}
    }
    return handled;
  };
})();