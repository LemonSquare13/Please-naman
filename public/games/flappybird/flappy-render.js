/* ============================================
   public/games/flappybird/flappy-render.js
   Client physics + canvas renderer.
   ============================================ */
(function () {
  'use strict';

  const CFG = {
    GRAVITY: 0.5,
    FLAP_VELOCITY: -8,
    PIPE_SPEED: 2.5,
    PIPE_GAP: 140,
    PIPE_WIDTH: 60,
    PIPE_SPACING: 200,
    BIRD_X: 100,
    BIRD_SIZE: 30,
    CANVAS_W: 400,
    CANVAS_H: 600,
    GROUND_H: 60,
    TICK_MS: 1000 / 60
  };

  function nextGap(seed, index) {
    let s = ((seed >>> 0) ^ Math.imul(index, 2654435761)) >>> 0;
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  }

  function createPipes(seed) {
    const range = CFG.CANVAS_H - CFG.GROUND_H - CFG.PIPE_GAP - 160;
    const pipes = [];
    for (let i = 0; i < 5; i++) {
      pipes.push({
        index: i,
        x: CFG.CANVAS_W + i * CFG.PIPE_SPACING,
        gapY: 80 + nextGap(seed, i) * range,
        scored: false
      });
    }
    return pipes;
  }

  // Advance pipe positions; recycle off-screen pipes using the seed.
  // MUST mirror game-logic/flappy-core.js:stepPipes exactly.
  function stepPipes(pipes, seed, nextPipeIndex) {
    for (const p of pipes) p.x -= CFG.PIPE_SPEED;

    const range = CFG.CANVAS_H - CFG.GROUND_H - CFG.PIPE_GAP - 160;
    for (let i = 0; i < pipes.length; i++) {
      if (pipes[i].x + CFG.PIPE_WIDTH < -50) {
        const maxX = Math.max(...pipes.map(p => p.x));
        const idx = nextPipeIndex++;
        pipes[i] = {
          index: idx,
          x: maxX + CFG.PIPE_SPACING,
          gapY: 80 + nextGap(seed, idx) * range,
          scored: false
        };
      }
    }
    return nextPipeIndex;
  }

  function stepPhysics(state, seed) {
    if (!state.alive) return;

    // DEFENSIVE CHECK: Para hindi maging NaN ang physics
    if (typeof state.birdV !== 'number') state.birdV = 0;
    if (typeof state.birdY !== 'number') state.birdY = 200;

    state.birdV += CFG.GRAVITY;
    state.birdY += state.birdV;

    if (state.birdY < 0) { state.birdY = 0; state.birdV = 0; }

    const groundY = CFG.CANVAS_H - CFG.GROUND_H - CFG.BIRD_SIZE;
    if (state.birdY > groundY) {
      state.birdY = groundY;
      state.alive = false;
      return;
    }

    for (const p of state.pipes) {
      if (!p.scored && p.x + CFG.PIPE_WIDTH < CFG.BIRD_X) {
        p.scored = true;
        state.score++;
      }
      if (p.x < CFG.BIRD_X + CFG.BIRD_SIZE && p.x + CFG.PIPE_WIDTH > CFG.BIRD_X) {
        if (state.birdY < p.gapY || state.birdY + CFG.BIRD_SIZE > p.gapY + CFG.PIPE_GAP) {
          state.alive = false;
          return;
        }
      }
    }

    state.nextPipeIndex = stepPipes(state.pipes, seed, state.nextPipeIndex);
  }

  function flap(state) {
    if (!state.alive) return;
    state.birdV = CFG.FLAP_VELOCITY;
    if (!Array.isArray(state.flapTimes)) state.flapTimes = [];
    state.flapTimes.push(Date.now() - state.startedAt);
  }

  // ---------- Rendering ----------
  function render(ctx, opts) {
    try {
      ctx.clearRect(0, 0, CFG.CANVAS_W, CFG.CANVAS_H);

      // 1-3. BACKGROUND (sky, sun, parallax hills, clouds)
      drawBackground(ctx);

      // ★ SKYBOUND branch — bypasses ghost/racers/solo-bird/score
if (opts.skybound) {
  const pipes = opts.skybound.pipes || [];
  for (const p of pipes) drawPipe(ctx, p.x, p.gapY);
   drawGroundLayer(ctx);
 drawSkyboundBirds(ctx, opts.skybound);
  return;
}


      // 4. GHOST
      if (opts.ghostState && typeof opts.ghostState.birdY === 'number') {
        ctx.globalAlpha = 0.35;
        drawBird(ctx, CFG.BIRD_X, opts.ghostState.birdY, '#bbbbff', false, opts.ghostState.birdV);
        ctx.globalAlpha = 1;
      }

      // 5. PIPES
      const pipes = opts.pipes || [];
      for (const p of pipes) {
        drawPipe(ctx, p.x, p.gapY);
      }

      // 6. RACERS
      if (opts.racers) {
        let offset = 1;
        for (const r of opts.racers) {
          if (r.name === opts.playerName || typeof r.birdY !== 'number') continue;
          ctx.globalAlpha = r.alive ? 0.65 : 0.3;
          const bx = CFG.BIRD_X - 20 - offset * 12;
          drawBird(ctx, bx, r.birdY, r.alive ? '#ffcc66' : '#999999', true, r.birdV);
          offset++;
        }
        ctx.globalAlpha = 1;
      }

      // 7. MAIN BIRD
      if (opts.state) {
        const color = opts.state.alive ? '#ffcc00' : '#888';
        drawBird(ctx, CFG.BIRD_X, opts.state.birdY, color, false, opts.state.birdV);
      }

   // 8. GROUND
drawGroundLayer(ctx);

      // 9. SCORE
      if (opts.state) drawScore(ctx, opts.state.score);
    } catch (err) {
      console.error("Render loop error caught safely:", err);
    }
  }

  // ---------- Visual helpers (cosmetic only — no physics here) ----------
  function shade(hex, amt) {
    const n = parseInt(hex.replace('#', ''), 16);
    const r = Math.max(0, Math.min(255, (n >> 16) + amt));
    const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
    const b = Math.max(0, Math.min(255, (n & 255) + amt));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  // Cached static sky gradient (created per ctx)
  let _skyCache = null;
  function drawBackground(ctx) {
    const W = CFG.CANVAS_W, H = CFG.CANVAS_H, GY = H - CFG.GROUND_H;
    const t = Date.now();

    // SKY — soft sunrise gradient
    if (!_skyCache || _skyCache.ctx !== ctx) {
      const g = ctx.createLinearGradient(0, 0, 0, GY);
      g.addColorStop(0, '#3a8fd9');
      g.addColorStop(0.55, '#7cc8f2');
      g.addColorStop(0.85, '#c9ecf7');
      g.addColorStop(1, '#fff1d0');
      _skyCache = { ctx, g };
    }
    ctx.fillStyle = _skyCache.g;
    ctx.fillRect(0, 0, W, H);

    // SUN — glowing halo + slowly rotating rays
    const sx = W - 80, sy = 90;
    const halo = ctx.createRadialGradient(sx, sy, 10, sx, sy, 110);
    halo.addColorStop(0, 'rgba(255,244,170,0.9)');
    halo.addColorStop(0.35, 'rgba(255,230,120,0.35)');
    halo.addColorStop(1, 'rgba(255,230,120,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sx - 120, sy - 120, 240, 240);

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(t / 6000);
    ctx.strokeStyle = 'rgba(255,240,150,0.55)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const r1 = 42, r2 = i % 2 ? 54 : 62;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
      ctx.lineTo(Math.cos(ang) * r2, Math.sin(ang) * r2);
      ctx.stroke();
    }
    ctx.restore();

    const sunG = ctx.createRadialGradient(sx - 8, sy - 8, 4, sx, sy, 34);
    sunG.addColorStop(0, '#fffbe0');
    sunG.addColorStop(0.6, '#ffe66b');
    sunG.addColorStop(1, '#ffc928');
    ctx.fillStyle = sunG;
    ctx.beginPath();
    ctx.arc(sx, sy, 33, 0, Math.PI * 2);
    ctx.fill();

    // FAR HILLS (slow parallax)
    drawHills(ctx, GY, t / 90, 70, 0.012, '#9ad3c1', 0.9, 1.7);
    // NEAR HILLS
    drawHills(ctx, GY, t / 45, 48, 0.02, '#6fbf8b', 1.4, 0.6);

    // CLOUDS — fluffy, 3 layers (different size + speed)
    for (let i = 0; i < 6; i++) {
      const layer = i % 3;
      const speed = 18 + layer * 14;
      const scale = 0.6 + layer * 0.3;
      const cx = ((t / speed + i * 97) % (W + 220)) - 110;
      const cy = 60 + ((i * 53) % 190);
      drawCloud(ctx, cx, cy, scale, 0.35 + layer * 0.15);
    }
  }

  function drawHills(ctx, groundY, offset, amp, freq, color, f2, phase) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    for (let x = 0; x <= CFG.CANVAS_W; x += 8) {
      const y = groundY - amp * 0.55
        - Math.sin((x + offset) * freq + phase) * amp * 0.35
        - Math.sin((x + offset) * freq * f2 * 2.3) * amp * 0.15;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(CFG.CANVAS_W, groundY);
    ctx.closePath();
    ctx.fill();
  }

  function drawCloud(ctx, x, y, s, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(255,255,255,' + (alpha + 0.2) + ')';
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.arc(26, 6, 18, 0, Math.PI * 2);
    ctx.arc(-26, 8, 17, 0, Math.PI * 2);
    ctx.arc(10, -12, 18, 0, Math.PI * 2);
    ctx.fill();
    // soft underside shade
    ctx.fillStyle = 'rgba(170,205,235,' + (alpha * 0.6) + ')';
    ctx.beginPath();
    ctx.ellipse(0, 18, 46, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawScore(ctx, score) {
    const txt = String(score);
    ctx.save();
    ctx.font = '900 56px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(20,40,30,0.85)';
    ctx.strokeText(txt, CFG.CANVAS_W / 2, 98);
    const g = ctx.createLinearGradient(0, 55, 0, 100);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#ffe9a0');
    ctx.fillStyle = g;
    ctx.fillText(txt, CFG.CANVAS_W / 2, 98);
    ctx.restore();
  }

  function drawPipe(ctx, x, gapY) {
    if (typeof x !== 'number' || isNaN(x) || typeof gapY !== 'number' || isNaN(gapY)) return;

    const w = CFG.PIPE_WIDTH;
    const gap = CFG.PIPE_GAP;
    const groundY = CFG.CANVAS_H - CFG.GROUND_H;
    const capH = 24, capEx = 4;

    // body gradient: dark edge → light highlight → mid → dark edge
    const body = ctx.createLinearGradient(x, 0, x + w, 0);
    body.addColorStop(0, '#3f7a2a');
    body.addColorStop(0.18, '#8fd160');
    body.addColorStop(0.4, '#6bb546');
    body.addColorStop(0.8, '#4f9435');
    body.addColorStop(1, '#2f6320');
    const cap = ctx.createLinearGradient(x - capEx, 0, x + w + capEx, 0);
    cap.addColorStop(0, '#336b22');
    cap.addColorStop(0.15, '#9be06a');
    cap.addColorStop(0.4, '#72bf4a');
    cap.addColorStop(0.85, '#4a8c31');
    cap.addColorStop(1, '#2b5a1d');

    // TOP pipe
    ctx.fillStyle = body;
    ctx.fillRect(x, 0, w, gapY - capH);
    ctx.fillStyle = cap;
    ctx.fillRect(x - capEx, gapY - capH, w + capEx * 2, capH);
    // TOP shadow under cap
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(x, gapY - capH - 5, w, 5);

    // BOTTOM pipe
    ctx.fillStyle = body;
    ctx.fillRect(x, gapY + gap + capH, w, groundY - gapY - gap - capH);
    ctx.fillStyle = cap;
    ctx.fillRect(x - capEx, gapY + gap, w + capEx * 2, capH);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(x, gapY + gap + capH, w, 5);

    // cap outlines + glossy highlight line
    ctx.strokeStyle = 'rgba(15,40,10,0.75)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - capEx + 1, gapY - capH + 1, w + capEx * 2 - 2, capH - 2);
    ctx.strokeRect(x - capEx + 1, gapY + gap + 1, w + capEx * 2 - 2, capH - 2);
    ctx.strokeRect(x + 1, -2, w - 2, gapY - capH + 1);
    ctx.strokeRect(x + 1, gapY + gap + capH, w - 2, groundY - gapY - gap - capH + 2);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(x - capEx + 5, gapY - capH + 3, 5, capH - 6);
    ctx.fillRect(x - capEx + 5, gapY + gap + 3, 5, capH - 6);
  }

  function drawBird(ctx, x, y, color, small, vy) {
    if (typeof y !== 'number' || isNaN(y)) return;

    const size = small ? CFG.BIRD_SIZE * 0.7 : CFG.BIRD_SIZE;
    const r = size / 2;
    const cx = x + r;
    const cy = y + r;
    const v = typeof vy === 'number' && !isNaN(vy) ? vy : 0;

    // tilt: nose up when flapping, nose down when falling
    const tilt = Math.max(-0.45, Math.min(1.0, v * 0.075));
    const flap = Math.sin(Date.now() / 70);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tilt);

    // ground shadow-ish soft glow
    ctx.shadowColor = 'rgba(0,0,0,0.3)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;

    // tail feathers
    ctx.fillStyle = shade(color.charAt(0) === '#' && color.length === 7 ? color : '#ffcc00', -40);
    ctx.beginPath();
    ctx.moveTo(-r * 0.85, -r * 0.1);
    ctx.lineTo(-r * 1.4, -r * 0.45);
    ctx.lineTo(-r * 1.25, 0);
    ctx.lineTo(-r * 1.4, r * 0.35);
    ctx.lineTo(-r * 0.85, r * 0.2);
    ctx.closePath();
    ctx.fill();

    // body with gradient
    const base = color.charAt(0) === '#' && color.length === 7 ? color : '#ffcc00';
    const bg = ctx.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.15, 0, 0, r * 1.1);
    bg.addColorStop(0, shade(base, 70));
    bg.addColorStop(0.55, base);
    bg.addColorStop(1, shade(base, -45));
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.05, r, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // belly
    ctx.fillStyle = 'rgba(255,248,220,0.85)';
    ctx.beginPath();
    ctx.ellipse(r * 0.1, r * 0.4, r * 0.65, r * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // outline
    ctx.strokeStyle = 'rgba(60,35,10,0.55)';
    ctx.lineWidth = small ? 1 : 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.05, r, 0, 0, Math.PI * 2);
    ctx.stroke();

    // wing (flaps up/down)
    ctx.save();
    ctx.translate(-r * 0.25, r * 0.1);
    ctx.rotate(flap * 0.55 - 0.15);
    ctx.fillStyle = shade(base, -25);
    ctx.beginPath();
    ctx.ellipse(-r * 0.15, 0, r * 0.62, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,35,10,0.5)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    // eye (white + pupil + shine)
    const ex = r * 0.45, ey = -r * 0.25, er = r * 0.3;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(ex + er * 0.25, ey, er * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(ex + er * 0.4, ey - er * 0.25, er * 0.18, 0, Math.PI * 2);
    ctx.fill();

    // beak (two-tone)
    ctx.fillStyle = '#ff9a2e';
    ctx.beginPath();
    ctx.moveTo(r * 0.85, -r * 0.12);
    ctx.lineTo(r * 1.5, r * 0.02);
    ctx.lineTo(r * 0.85, r * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e8641a';
    ctx.beginPath();
    ctx.moveTo(r * 0.85, r * 0.12);
    ctx.lineTo(r * 1.4, r * 0.06);
    ctx.lineTo(r * 0.85, r * 0.3);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

// ---------- Skybound (multi-bird) extensions ----------
const SKY_COLORS = {
  red:    '#e74c3c',
  blue:   '#3498db',
  green:  '#2ecc71',
  yellow: '#f1c40f',
  fallback: '#ffcc00'
};
// Visual-only horizontal offset per lane. Remote birds get separated so two
// players at similar Y don't render on top of each other. Local bird stays
// at CFG.BIRD_X so its rendering matches its actual collision X.
const LANE_X_OFFSETS = [-24, -8, 8, 24];

function drawGroundLayer(ctx) {
  const W = CFG.CANVAS_W, GY = CFG.CANVAS_H - CFG.GROUND_H, GH = CFG.GROUND_H;
  const t = Date.now() / 10;

  // dirt body
  const dirt = ctx.createLinearGradient(0, GY, 0, GY + GH);
  dirt.addColorStop(0, '#d9b36b');
  dirt.addColorStop(0.15, '#c29a52');
  dirt.addColorStop(1, '#7d5e30');
  ctx.fillStyle = dirt;
  ctx.fillRect(0, GY, W, GH);

  // scrolling diagonal stripes on the dirt
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, GY + 14, W, GH - 14);
  ctx.clip();
  ctx.strokeStyle = 'rgba(80,50,15,0.22)';
  ctx.lineWidth = 6;
  for (let x = -((t % 24)) - 24; x < W + 24; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, GY + GH + 4);
    ctx.lineTo(x + 20, GY + 12);
    ctx.stroke();
  }
  ctx.restore();

  // grass strip
  const grass = ctx.createLinearGradient(0, GY, 0, GY + 14);
  grass.addColorStop(0, '#9be06a');
  grass.addColorStop(1, '#4f9a34');
  ctx.fillStyle = grass;
  ctx.fillRect(0, GY, W, 14);

  // scrolling grass tufts
  ctx.fillStyle = '#7acb4f';
  for (let x = -((t % 16)) - 16; x < W + 16; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, GY + 14);
    ctx.lineTo(x + 4, GY + 14);
    ctx.lineTo(x + 8, GY + 18);
    ctx.lineTo(x + 12, GY + 14);
    ctx.closePath();
    ctx.fill();
  }

  // top highlight + dark edge
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(0, GY, W, 2);
  ctx.fillStyle = 'rgba(40,25,5,0.5)';
  ctx.fillRect(0, GY + 14, W, 2);
}

/**
 * Advance one Skybound bird.
 * Mirrors flappy-core.js::stepBird EXCEPT scoring uses a per-bird Set,
 * so all 4 birds can score the same pipe.
 * Returns true if the bird died this tick.
 */
function stepBirdMulti(bird, pipes, godmode) {
  if (!bird.alive) return false;
  if (typeof bird.birdV !== 'number') bird.birdV = 0;
  if (typeof bird.birdY !== 'number') bird.birdY = 200;
  if (typeof bird.score !== 'number') bird.score = 0;
  if (!bird.scoredSet) bird.scoredSet = new Set();

  bird.birdV += CFG.GRAVITY;
  bird.birdY += bird.birdV;

  if (bird.birdY < 0) { bird.birdY = 0; bird.birdV = 0; }

  const groundY = CFG.CANVAS_H - CFG.GROUND_H - CFG.BIRD_SIZE;
  if (bird.birdY > groundY) {
    bird.birdY = groundY;
    if (!godmode) { bird.alive = false; return true; }
    bird.birdV = 0;
    return false;
  }

  for (const p of pipes) {
    // Per-bird scoring (multiple birds can score the same pipe)
    if (!bird.scoredSet.has(p.index) && p.x + CFG.PIPE_WIDTH < CFG.BIRD_X) {
      bird.scoredSet.add(p.index);
      bird.score++;
    }
    if (godmode) continue;
    if (p.x < CFG.BIRD_X + CFG.BIRD_SIZE && p.x + CFG.PIPE_WIDTH > CFG.BIRD_X) {
      if (bird.birdY < p.gapY || bird.birdY + CFG.BIRD_SIZE > p.gapY + CFG.PIPE_GAP) {
        bird.alive = false;
        return true;
      }
    }
  }
  return false;
}

/**
 * Advance the Skybound world one fixed tick.
 * sky shape: { pipes: [...], nextPipeIndex: 5, players: [{birdY, birdV, alive, score, scoredSet, invincibleUntil, ...}] }
 * Pipes advance ONCE per tick (shared by all birds).
 */
function stepSkybound(sky, seed) {
  if (!sky || !Array.isArray(sky.pipes)) return;
  if (typeof sky.nextPipeIndex !== 'number') sky.nextPipeIndex = 5;

  const now = Date.now();
  for (const b of (sky.players || [])) {
    if (!b.alive) continue;
    const invincible = b.invincibleUntil && now < b.invincibleUntil;

   if (b.isMe || b.isLocalBot) {
  stepBirdMulti(b, sky.pipes, invincible);
} else {
  // ★ Apply pending flap blend BEFORE gravity so it feels responsive
  if (b.flapBlendTicks > 0) {
    b.birdV = b.birdV * 0.4 + b.flapTargetV * 0.6;
    b.flapBlendTicks--;
  }
  b.birdV += CFG.GRAVITY;
  b.birdY += b.birdV;
  if (b.birdY < 0) { b.birdY = 0; b.birdV = 0; }
  const groundY = CFG.CANVAS_H - CFG.GROUND_H - CFG.BIRD_SIZE;
  if (b.birdY > groundY) { b.birdY = groundY; b.birdV = 0; }
}
  }

  sky.nextPipeIndex = stepPipes(sky.pipes, seed, sky.nextPipeIndex);
}

function flapSkyBird(bird) {
  if (!bird || !bird.alive) return;
  // ★ Soft flap for remote birds: instead of instantly snapping birdV to -8,
  //   blend over 2 ticks. With GHOST_DELAY_TICKS=3 (50ms) the phase shift is
  //   already tiny; the blend hides the remaining sub-pixel jump.
  if (bird.isMe || bird.isLocalBot) {
    bird.birdV = CFG.FLAP_VELOCITY;
  } else {
    bird.flapTargetV = CFG.FLAP_VELOCITY;
    bird.flapBlendTicks = 2;
  }
}

function drawSkyboundBirds(ctx, sky) {
  const now = Date.now();
  const players = sky.players || [];
  for (const b of players) {
    if (typeof b.birdY !== 'number' || isNaN(b.birdY)) continue;

    // Only ELIMINATED / DISCONNECTED vanish completely.
    // DEAD_WAITING is rendered as a translucent ghost with a respawn timer.
    if (b.state === 'ELIMINATED' || b.state === 'DISCONNECTED') continue;

    const isDeadWaiting = b.state === 'DEAD_WAITING';
    const invincible    = b.invincibleUntil && now < b.invincibleUntil;
    const color         = SKY_COLORS[b.color] || SKY_COLORS.fallback;

    let alpha = 1;
    if (isDeadWaiting) {
      alpha = 0.35;                                     // ghost
    } else if (invincible) {
      alpha = 0.4 + 0.5 * (Math.sin(now / 80) * 0.5 + 0.5);
    }

    // Visual separation per lane (remote birds shift horizontally)
    const xOffset = b.isMe ? 0 : (LANE_X_OFFSETS[b.lane] || 0);
    const drawX   = CFG.BIRD_X + xOffset;

    ctx.globalAlpha = alpha;
    drawBird(ctx, drawX, b.birdY, color, false, b.birdV);
    ctx.globalAlpha = 1;

    // "YOU" ring (dimmer when dead)
    if (b.isMe) {
      ctx.save();
      ctx.globalAlpha = isDeadWaiting ? 0.45 : 1;
      ctx.strokeStyle = '#ffeb3b';
      ctx.lineWidth = 2;
      ctx.shadowBlur = 6;
      ctx.shadowColor = '#ffeb3b';
      ctx.beginPath();
      ctx.arc(
        drawX + CFG.BIRD_SIZE / 2,
        b.birdY + CFG.BIRD_SIZE / 2,
        CFG.BIRD_SIZE * 0.75,
        0, Math.PI * 2
      );
      ctx.stroke();
      ctx.restore();
    }

      // ★ NEW: name / hearts / respawn indicator
    drawPlayerIndicators(ctx, b, drawX, color, now);
  }
}

// ---------------------------------------------------------------------------
// Skybound player indicators (name, hearts, respawn timer)
// ---------------------------------------------------------------------------
function drawPlayerIndicators(ctx, b, drawX, colorHex, now) {
  const centerX    = drawX + CFG.BIRD_SIZE / 2;
  const birdTop    = b.birdY;
  const birdBottom = b.birdY + CFG.BIRD_SIZE;

  // Not enough room above → flip the stack below the bird.
  const spaceNeeded = 56;
  const drawBelow   = birdTop < spaceNeeded;

  let heartsY, nameY, timerY;
  if (drawBelow) {
    heartsY = birdBottom + 4;
    nameY   = birdBottom + 18;
    timerY  = birdBottom + 34;
  } else {
    heartsY = birdTop - 8;
    nameY   = birdTop - 24;
    timerY  = birdTop - 42;
  }

  // 1. Respawn timer (only when dead & waiting)
  if (b.state === 'DEAD_WAITING' && b.respawnEndsAt) {
    const remaining = Math.max(0, Math.ceil((b.respawnEndsAt - now) / 1000));
    drawRespawnPill(ctx, centerX, timerY, remaining);
  }

  // 2. Name tag in the player's color
  if (b.name) drawNameTag(ctx, centerX, nameY, b.name, colorHex);

  // 3. 3 hearts (filled = current health, dimmed = lost)
  drawHearts(ctx, centerX, heartsY, b.hearts || 0, 3);
}

function drawNameTag(ctx, cx, y, name, colorHex) {
  ctx.save();
  ctx.font = 'bold 11px "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const textW = ctx.measureText(name).width;
  const padX = 5;
  const w = textW + padX * 2;
  const h = 13;
  const x = cx - w / 2;
  const top = y - h / 2;

  // Dark pill for readability against pipes/sky
  ctx.fillStyle = 'rgba(0,0,0,0.72)';
  roundRectPath(ctx, x, top, w, h, 6);
  ctx.fill();

  // Border in the player's color
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, x, top, w, h, 6);
  ctx.stroke();

  // Name in the player's color
  ctx.fillStyle = colorHex;
  ctx.fillText(name, cx, y);
  ctx.restore();
}

function drawHearts(ctx, cx, y, hearts, max) {
  const size = 11;
  const spacing = size + 3;
  const totalW = spacing * (max - 1);
  const startX = cx - totalW / 2;

  ctx.save();
  ctx.font = 'bold ' + size + 'px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < max; i++) {
    const hx = startX + i * spacing;
    const filled = i < hearts;

    // Shadow for readability
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillText('\u2665', hx + 1, y + 1);

    // Heart body
    ctx.fillStyle = filled ? '#e74c3c' : 'rgba(110,110,110,0.55)';
    ctx.fillText('\u2665', hx, y);
  }
  ctx.restore();
}

function drawRespawnPill(ctx, cx, y, secs) {
  const text = 'Respawn in ' + secs + 's';
  ctx.save();
  ctx.font = 'bold 10px "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const padX = 6;
  const w = ctx.measureText(text).width + padX * 2;
  const h = 14;
  const x = cx - w / 2;
  const top = y - h / 2;

  // Dark pill
  ctx.fillStyle = 'rgba(0,0,0,0.78)';
  roundRectPath(ctx, x, top, w, h, 7);
  ctx.fill();

  // Amber border so it reads as "waiting"
  ctx.strokeStyle = 'rgba(255,204,0,0.85)';
  ctx.lineWidth = 1;
  roundRectPath(ctx, x, top, w, h, 7);
  ctx.stroke();

  // Text
  ctx.fillStyle = '#ffcc00';
  ctx.fillText(text, cx, y);
  ctx.restore();
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
window.FlappyRender = {
  CFG, createPipes, nextGap, stepPipes,
  stepPhysics, flap, render,
  stepSkybound, stepBirdMulti, flapSkyBird, drawGroundLayer,
  // Skybound indicators
  drawPlayerIndicators, drawNameTag, drawHearts, drawRespawnPill
};
})();