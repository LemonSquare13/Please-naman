/* ============================================
   public/games/flappybird/flappy-client.js
   Orchestration: Room-based Solo Play.
   ============================================ */
(function () {
  'use strict';

  const F = window.FlappyRender;
  if (!F) { console.error('[flappy] flappy-render.js missing'); return; }

  const Flappy = window.FlappyBird = {
    state: {
      room: null,
      isHost: false,
      mode: null, // 'solo' | 'spectate'
      solo: null,
      ghost: null,
      soloRunning: false,
      soloRafId: null,
      soloSeed: 0,
      spectateRafId: null,
      // Spectator-local state — pipes are generated from seed, never received.
      spectateSeed: 0,
      spectatePipes: null,
      spectateNextPipeIndex: 5,
      spectateAccumulator: 0,
      spectateLastTime: null,
      spectateRequestAt: 0,           // performance.now() when request was sent
      spectateTarget:  { birdY: 200, score: 0, alive: true },
      spectateCurrent: { birdY: 200, score: 0, alive: true }
    }
  };

  function el(id) { return document.getElementById(id); }
  function show(elId) { const e = el(elId); if (e) e.classList.remove('hidden'); }
  function hide(elId) { const e = el(elId); if (e) e.classList.add('hidden'); }
  function send(data) { if (window.safeSend) window.safeSend(data); }

  function currentUsername() {
    return (window.LCA && LCA.state && LCA.state.currentUser) ? LCA.state.currentUser.username : '';
  }

  let lastLbFetch = 0;
  function refreshMainLeaderboardThrottled() {
    const now = Date.now();
    if (now - lastLbFetch < 5000) return;
    lastLbFetch = now;
    send({ type: 'flappy_leaderboard_get' });
  }

  function openFlappyRoom(room) {
    refreshMainLeaderboardThrottled();
    // 1. Palaging i-update ang spectator list (kahit naglalaro pa)
    const specCount = el('flappySpecCount');
    const specList = el('flappySpecList');
    if (specCount) specCount.textContent = room.spectators ? room.spectators.length : 0;
    if (specList && room.spectators) {
      specList.innerHTML = room.spectators.map(s => `<span>${s.name}</span>`).join('');
    }

    // ==========================================================
    // MGA GUARDS PARA HINDI MAG-RESTART ANG LARO
    // ==========================================================

      // ★ Set state FIRST — before any guards, para laging updated ang isHost
    Flappy.state.room = room;
    Flappy.state.isHost = (room.hostName === currentUsername());

    // ★ Temporary diagnostic — pakitingnan ito sa console para malaman natin
    //    kung bakit false ang host check. Tanggalin pag na-confirm na.
    console.log('[flappy] host check:', {
      roomHostName: room.hostName,
      currentUsername: currentUsername(),
      match: Flappy.state.isHost,
      roomKeys: Object.keys(room)
    });

    // GUARD 1: Kung HOST ka at naglalaro ka ngayon, wag galawin ang UI at game loop!
    if (Flappy.state.mode === 'solo' && Flappy.state.soloRunning) {
      return;
    }

    // GUARD 2: Kung HOST ka at kakamatay mo lang (nasa Game Over screen), wag itago ito!
    const gameOverScreen = el('flappySoloGameOver');
    if (Flappy.state.mode === 'solo' && !Flappy.state.soloRunning && gameOverScreen && !gameOverScreen.classList.contains('hidden')) {
      return;
    }

    // GUARD 3: Kung SPECTATOR ka at nanonood ka ng live, wag i-reset ang canvas!
    if (Flappy.state.mode === 'spectate' && room.raceStatus === 'playing') {
      return;
    }

    // GUARD 4: Skybound game running — wag i-reset ang UI
if (room.gameType === 'skybound'
    && window.Skybound
    && Skybound.state
    && Skybound.state.game
    && Skybound.state.game.running) {
  return;
}
    // ==========================================================

      if (
  window.Skybound &&
  Skybound.state &&
  Skybound.state.active &&
  [
    'skybound_lobby',
    'skybound_countdown',
    'skybound_playing'
  ].includes(room.raceStatus)
) {
  return;
}
    if (window.LCA && LCA.utils) LCA.utils.switchView('flappy');

      // ★ Admin fallback — admin can always control the room
    const isHostOrAdmin = Flappy.state.isHost || !!(window.LCA && LCA.isAdmin && LCA.isAdmin());

    const delBtn = el('flappyDeleteRoomBtn');
    if (delBtn) delBtn.classList.toggle('hidden', !isHostOrAdmin);
    const hostCtrls = el('flappyHostControls');
    if (hostCtrls) hostCtrls.classList.toggle('hidden', !isHostOrAdmin);  if (hostCtrls) hostCtrls.classList.toggle('hidden', !Flappy.state.isHost);

    if (room.raceStatus === 'playing') {
      Flappy.state.mode = 'spectate';
      show('flappySoloCanvasWrap');
      hide('flappySoloMenu');
      hide('flappySoloGameOver');
      const label = el('flappySpectatorLabel');
      if (label) {
        label.textContent = `👁 Spectating ${room.hostName}`;
        label.classList.remove('hidden');
      }
      // Late-join: ask server for seed + elapsedMs so we can fast-forward pipes.
      if (!Flappy.state.spectatePipes) {
        Flappy.state.spectateRequestAt = performance.now();
        send({ type: 'flappy_spectate_request' });
      }
      startSpectateLoop();
    } else {
      Flappy.state.mode = null;
      stopSpectateLoop();
      hide('flappySoloCanvasWrap');
      hide('flappySoloGameOver');
      show('flappySoloMenu');
           const menuText = el('flappyMenuText');
      if (menuText) {
         menuText.textContent = isHostOrAdmin ? "You are the host. Click Start Run to play!" : "Waiting for host to start...";
      }
         const startBtn = el('flappyStartBtn');
      if (startBtn) startBtn.classList.toggle('hidden', !isHostOrAdmin);

      // ★ SAFETY NET — force host controls visible if host/admin,
      //   kahit may ibang code (Skybound module, etc.) na mag-hide later.
      if (isHostOrAdmin) {
        const forceShow = () => {
          const hc = el('flappyHostControls');
          if (hc) hc.classList.remove('hidden');
          const sb = el('flappyStartBtn');
          if (sb) sb.classList.remove('hidden');
          // Ipakita rin ang anumang Skybound button na naka-nest dito
          if (hc) {
            hc.querySelectorAll('button, [role="button"]').forEach(b => {
              b.classList.remove('hidden');
            });
          }
        };
        requestAnimationFrame(forceShow);
        setTimeout(forceShow, 120);
        setTimeout(forceShow, 500);
        setTimeout(forceShow, 1200);

        // Diagnostic — tingnan sa console kung ano talaga ang nangyayari
        const skyIds = [];
        document.querySelectorAll('[id*="sky"], [id*="Sky"], [id*="Skybound"]').forEach(n => {
          skyIds.push({ id: n.id, hidden: n.classList.contains('hidden'), tag: n.tagName });
        });
        console.log('[flappy] host UI applied:', {
          isHost: Flappy.state.isHost,
          isHostOrAdmin,
          hostCtrlsFound: !!hostCtrls,
          startBtnFound: !!startBtn,
          skyElements: skyIds
        });
      }
    }
  }

  function startSolo() {
    if (!Flappy.state.isHost) return;
    send({ type: 'flappy_solo_start' });
  }

  function initSoloGame(seed, ghost) {
    if (Flappy.state.soloRafId) {
      cancelAnimationFrame(Flappy.state.soloRafId);
      Flappy.state.soloRafId = null;
    }

    Flappy.state.soloSeed = seed;
    Flappy.state.solo = {
      birdY: (F.CFG.CANVAS_H - F.CFG.GROUND_H) / 2 - F.CFG.BIRD_SIZE / 2,
      birdV: 0, score: 0, alive: true,
      pipes: F.createPipes(seed), nextPipeIndex: 5,
      startedAt: Date.now(), flapTimes: []
    };
    Flappy.state.ghost = ghost;

    Flappy.state.mode = 'solo';
    hide('flappySoloMenu');
    show('flappySoloCanvasWrap');
    hide('flappySoloGameOver');
    hide('flappySpectatorLabel');

    const startBtn = el('flappyStartBtn');
    if (startBtn) startBtn.classList.add('hidden');

    bindSoloControls();

    Flappy.state.soloRunning = true;
    Flappy.state.soloLastTime = 0;
    Flappy.state.soloAccumulator = 0;
    Flappy.state.soloLastReportAt = Date.now();

    Flappy.state.soloRafId = requestAnimationFrame(soloLoop);
  }

  function soloLoop(t) {
    if (!Flappy.state.soloRunning) return;

    try {
      // Send at ~60Hz (physics tick rate) — matches spectator's local sim cadence,
      // halves the network-update latency vs the old 30Hz rate.
      if (Date.now() - (Flappy.state.soloLastReportAt || 0) > 16) {
        Flappy.state.soloLastReportAt = Date.now();
        send({
          type: 'flappy_solo_score',
          score: Flappy.state.solo.score,
          birdY: Flappy.state.solo.birdY,
          alive: Flappy.state.solo.alive
        });
      }

      if (!Flappy.state.soloLastTime) Flappy.state.soloLastTime = t;
      let delta = t - Flappy.state.soloLastTime;
      Flappy.state.soloLastTime = t;

      if (delta > 100) delta = 100;
      Flappy.state.soloAccumulator += delta;

      const tickMs = F.CFG.TICK_MS;
      while (Flappy.state.soloAccumulator >= tickMs) {
        F.stepPhysics(Flappy.state.solo, Flappy.state.soloSeed);
        Flappy.state.soloAccumulator -= tickMs;
      }

      const canvas = el('flappyCanvas');
      if (canvas) {
         F.render(canvas.getContext('2d'), {
           state: Flappy.state.solo,
           pipes: Flappy.state.solo.pipes
         });
         const s = el('flappySoloScore');
         if (s) s.textContent = Flappy.state.solo.score;
      }

      if (!Flappy.state.solo.alive) {
        onSoloDeath();
        return;
      }
    } catch (err) {
      console.error("Game Loop Error caught safely:", err);
    }

    Flappy.state.soloRafId = requestAnimationFrame(soloLoop);
  }

  function onSoloDeath() {
    Flappy.state.soloRunning = false;
    if (Flappy.state.soloRafId) cancelAnimationFrame(Flappy.state.soloRafId);
    const finalScore = Flappy.state.solo.score;
    send({ type: 'flappy_solo_end', score: finalScore, flapTimes: Flappy.state.solo.flapTimes });

    const goScore = el('flappyGameOverScore');
    const goBest = el('flappyGameOverBest');
    if (goScore) goScore.textContent = finalScore;
    if (goBest) {
      const best = parseInt(localStorage.getItem('flappy_best') || '0', 10);
      if (finalScore > best) {
        localStorage.setItem('flappy_best', String(finalScore));
        goBest.textContent = finalScore + ' 🎉 NEW BEST!';
      } else {
        goBest.textContent = best;
      }
    }
   show('flappySoloGameOver');
   const sb = el('flappyStartBtn');
if (sb) sb.classList.remove('hidden');
  // ★ NEW: hint to join cached Skybound lobby if one exists
  if (window.Skybound && Skybound.hasCachedLobby && Skybound.hasCachedLobby()) {
    show('flappySkyJoinHint');
  } else {
    hide('flappySkyJoinHint');
  }
}
  function bindSoloControls() {
    const wrap = el('flappyCanvas');
    if (!wrap || wrap._flappyBound) return;
    wrap._flappyBound = true;
    wrap.addEventListener('click', doFlap);
    wrap.addEventListener('touchstart', (e) => { e.preventDefault(); doFlap(); }, { passive: false });
    document.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && Flappy.state.mode === 'solo' && Flappy.state.soloRunning) {
        e.preventDefault(); doFlap();
      }
    });
  }

  function doFlap() {
    if (Flappy.state.mode !== 'solo' || !Flappy.state.soloRunning) return;
    F.flap(Flappy.state.solo);
  }

  // ==========================================================
  // SPECTATOR: local deterministic pipe generation + bird lerp
  // ==========================================================

  // Build local pipes from seed and fast-forward by elapsedMs worth of ticks.
  // Idempotent — safe to call multiple times (late-join, tab-resume resync, new game).
  function initSpectator(seed, hostName, elapsedMs) {
    stopSpectateLoop();

    Flappy.state.mode = 'spectate';
    hide('flappySoloMenu');
    show('flappySoloCanvasWrap');
    hide('flappySoloGameOver');
    const label = el('flappySpectatorLabel');
    if (label) {
      label.textContent = `👁 Spectating ${hostName}`;
      label.classList.remove('hidden');
    }

    const pipes = F.createPipes(seed);
    let nextPipeIndex = 5;
    const ticks = Math.floor((elapsedMs || 0) / F.CFG.TICK_MS);
    for (let i = 0; i < ticks; i++) {
      nextPipeIndex = F.stepPipes(pipes, seed, nextPipeIndex);
    }

    Flappy.state.spectateSeed = seed;
    Flappy.state.spectatePipes = pipes;
    Flappy.state.spectateNextPipeIndex = nextPipeIndex;
    Flappy.state.spectateAccumulator = (elapsedMs || 0) % F.CFG.TICK_MS;
    Flappy.state.spectateLastTime = null;

    const startY = (F.CFG.CANVAS_H - F.CFG.GROUND_H) / 2 - F.CFG.BIRD_SIZE / 2;
    Flappy.state.spectateCurrent = { birdY: startY, score: 0, alive: true };
    Flappy.state.spectateTarget  = { birdY: startY, score: 0, alive: true };

    startSpectateLoop();
  }

  function startSpectateLoop() {
    if (Flappy.state.spectateRafId) return;

    function renderSpectate(t) {
      if (Flappy.state.mode !== 'spectate') {
        Flappy.state.spectateRafId = null;
        return;
      }

      // --- A. Local pipe simulation (deterministic, accumulator-gated at 60 Hz) ---
      if (Flappy.state.spectatePipes) {
        if (Flappy.state.spectateLastTime === null) Flappy.state.spectateLastTime = t;
        let delta = t - Flappy.state.spectateLastTime;
        Flappy.state.spectateLastTime = t;
        if (delta > 100) delta = 100;
        Flappy.state.spectateAccumulator += delta;

        while (Flappy.state.spectateAccumulator >= F.CFG.TICK_MS) {
          Flappy.state.spectateNextPipeIndex = F.stepPipes(
            Flappy.state.spectatePipes,
            Flappy.state.spectateSeed,
            Flappy.state.spectateNextPipeIndex
          );
          Flappy.state.spectateAccumulator -= F.CFG.TICK_MS;
        }
      }

      // --- B. Bird lerp ---
      // Asymmetric factor is the KEY fix for "jump looks too low":
      //   - UP   (flap, target above current): factor 0.80 — snap toward peak fast,
      //            otherwise a 30-60Hz lerp clips the flap amplitude to ~25%.
      //   - DOWN (fall, target below current): factor 0.35 — smooth, natural fall.
      //   - Large gap (late join / tab resume / death snap): jump instantly.
      const target  = Flappy.state.spectateTarget;
      const current = Flappy.state.spectateCurrent;
      const diff = target.birdY - current.birdY;
      const justDied = current.alive && !target.alive;

      if (justDied || Math.abs(diff) > 80) {
        current.birdY = target.birdY;
      } else {
        const factor = diff < 0 ? 0.80 : 0.35;
        current.birdY += diff * factor;
      }
      current.score = target.score;
      current.alive = target.alive;

      // --- C. Render ---
      const canvas = el('flappyCanvas');
      if (canvas) {
        F.render(canvas.getContext('2d'), {
          state: current,
          pipes: Flappy.state.spectatePipes || []
        });
        const s = el('flappySoloScore');
        if (s) s.textContent = current.score;
      }

      Flappy.state.spectateRafId = requestAnimationFrame(renderSpectate);
    }

    Flappy.state.spectateRafId = requestAnimationFrame(renderSpectate);
  }

  function stopSpectateLoop() {
    if (Flappy.state.spectateRafId) {
      cancelAnimationFrame(Flappy.state.spectateRafId);
      Flappy.state.spectateRafId = null;
    }
  }

  Flappy.handleServerMessage = function (msg) {
    if (!msg || typeof msg.type !== 'string' || msg.type.indexOf('flappy_') !== 0) return false;

    if (msg.type === 'flappy_solo_started') {
      if (Flappy.state.isHost) {
        initSoloGame(msg.seed, msg.ghost);
      } else {
        // Ignore a duplicate fresh-start broadcast if we already synced this game
        // (happens if we requested late-join and the initial broadcast arrives after).
        if (Flappy.state.spectatePipes &&
            Flappy.state.spectateSeed === msg.seed &&
            (msg.elapsedMs || 0) === 0) {
          return true;
        }
        // Compensate for network round-trip: server's elapsedMs is measured at send
        // time, so add half the RTT to land in sync with the host on first frame.
        let effective = msg.elapsedMs || 0;
        if (Flappy.state.spectateRequestAt > 0) {
          const rt = performance.now() - Flappy.state.spectateRequestAt;
          effective += Math.max(0, rt) * 0.5;
          Flappy.state.spectateRequestAt = 0;
        }
        initSpectator(msg.seed, msg.host, effective);
      }
      return true;
    }

    if (msg.type === 'flappy_spectate_solo_state') {
      if (Flappy.state.mode === 'spectate') {
        // FIX: Number(msg.birdY) || 200 breaks when birdY is genuinely 0 (ceiling).
        const y = Number(msg.birdY);
        Flappy.state.spectateTarget = {
          birdY: Number.isFinite(y) ? y : 200,
          score: msg.score || 0,
          alive: msg.alive !== false
        };
      }
      return true;
    }

    if (msg.type === 'flappy_solo_ended') {
      if (!Flappy.state.isHost) {
         stopSpectateLoop();
         Flappy.state.spectatePipes = null;
         Flappy.state.spectateSeed = 0;
         Flappy.state.spectateNextPipeIndex = 5;
         Flappy.state.spectateAccumulator = 0;
         Flappy.state.spectateLastTime = null;
         Flappy.state.spectateRequestAt = 0;
         hide('flappySoloCanvasWrap');
         hide('flappySoloGameOver');
         show('flappySoloMenu');
         const menuText = el('flappyMenuText');
         if (menuText) menuText.textContent = "Waiting for host to start again...";
      }
      else {
      const sb = el('flappyStartBtn');
      if (sb) sb.classList.remove('hidden');
      }
      return true;
    }

    if (msg.type === 'flappy_leaderboard') {
      const esc = (t) => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      const top = Array.isArray(msg.top) ? msg.top : [];
      const badge = (e) => e.mode === 'team'
        ? '<span class="lb-badge team">Team Score</span>'
        : '<span class="lb-badge solo">Solo</span>';
      const who = (e) => esc((e.names || []).join(' + '));
      const medal = (i) => ['🥇', '🥈', '🥉'][i] || String(i + 1);

      // --- Main screen (top 5) ---
      const main = el('flappyMainLbList');
      if (main) {
        if (!top.length) main.innerHTML = '<div class="flappy-empty">No scores yet. Be the first!</div>';
        else main.innerHTML = top.slice(0, 5).map((e, i) =>
          `<div class="lb-row${i === 0 ? ' first' : ''}"><span class="lb-rank">${medal(i)}</span>` +
          `<span class="lb-main"><span class="lb-name">${who(e)}</span>${badge(e)}</span>` +
          `<span class="lb-score">${e.score}</span></div>`).join('');
      }

      // --- Full modal (top 10) ---
      const box = el('flappyLeaderboardBody');
      if (box) {
        let html = '';
        if (!top.length) html = '<div class="flappy-empty">No scores yet.</div>';
        else {
          html += '<table class="flappy-lb-table"><thead><tr><th>#</th><th>Player / Team</th><th>Mode</th><th>Score</th></tr></thead><tbody>';
          top.forEach((e, i) => { html += `<tr><td>${i + 1}</td><td>${who(e)}</td><td>${badge(e)}</td><td>${e.score}</td></tr>`; });
          html += '</tbody></table>';
        }
        if (msg.personal && msg.personal.highestScore > 0) {
          html += `<div class="flappy-lb-personal">Your best: <b>${msg.personal.highestScore}</b>${msg.personal.rank ? ' · Solo rank #' + msg.personal.rank : ''}</div>`;
        }
        box.innerHTML = html;
      }
      return true;
    }
    return false;
  };

  // Tab-resume re-sync: if hidden while spectating, RAF throttles and pipes lag.
  // Ask the server for fresh seed+elapsedMs and snap back into sync.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (Flappy.state.mode !== 'spectate') return;
    const room = Flappy.state.room;
    if (!room || room.raceStatus !== 'playing') return;
    Flappy.state.spectateRequestAt = performance.now();
    send({ type: 'flappy_spectate_request' });
  });

  Flappy.openRoom = openFlappyRoom;
  Flappy.startSolo = startSolo;
  Flappy.refreshLeaderboard = () => send({ type: 'flappy_leaderboard_get' });

})();