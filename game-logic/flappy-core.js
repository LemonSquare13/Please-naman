/* ============================================
   game-logic/flappy-core.js
   Deterministic Flappy Bird physics (shared server-side).
   Must mirror public/games/flappybird/flappy-render.js physics.
   ============================================ */
'use strict';

const CFG = Object.freeze({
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
  TICK_MS: 1000 / 60,
  TIME_LIMIT_MS: 120000,   // 2 min max race
  COUNTDOWN_MS: 3000,
  MAX_SCORE_PER_SEC: 8     // validation: pipes can't spawn faster than this
});

/**
 * Deterministic gap position for pipe index.
 * MUST match the client implementation exactly.
 */
function nextGap(seed, index) {
  let s = ((seed >>> 0) ^ Math.imul(index, 2654435761)) >>> 0;
  s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
  s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
  return s / 4294967296;
}

function createBirdState() {
  return {
    birdY: (CFG.CANVAS_H - CFG.GROUND_H) / 2 - CFG.BIRD_SIZE / 2,
    birdV: 0,
    score: 0,
    alive: true
  };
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

/** Step a bird's state one physics tick. Returns true if the bird died this tick. */
function stepBird(bird, pipes) {
  if (!bird.alive) return false;
  bird.birdV += CFG.GRAVITY;
  bird.birdY += bird.birdV;

  if (bird.birdY < 0) { bird.birdY = 0; bird.birdV = 0; }

  const groundY = CFG.CANVAS_H - CFG.GROUND_H - CFG.BIRD_SIZE;
  if (bird.birdY > groundY) {
    bird.birdY = groundY;
    bird.alive = false;
    return true;
  }

  for (const p of pipes) {
    if (!p.scored && p.x + CFG.PIPE_WIDTH < CFG.BIRD_X) {
      p.scored = true;
      bird.score++;
    }
    if (p.x < CFG.BIRD_X + CFG.BIRD_SIZE && p.x + CFG.PIPE_WIDTH > CFG.BIRD_X) {
      if (bird.birdY < p.gapY || bird.birdY + CFG.BIRD_SIZE > p.gapY + CFG.PIPE_GAP) {
        bird.alive = false;
        return true;
      }
    }
  }
  return false;
}

/** Advance pipe positions; recycle off-screen pipes using the seed. */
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

function flapBird(bird) {
  if (!bird.alive) return;
  bird.birdV = CFG.FLAP_VELOCITY;
}

/** Validate a client-reported solo score against elapsed time. */
function isScorePlausible(score, elapsedMs) {
  if (typeof score !== 'number' || score < 0) return false;
  if (elapsedMs < 0) return false;
  const maxPossible = Math.floor((elapsedMs / 1000) * CFG.MAX_SCORE_PER_SEC) + 10;
  return score <= maxPossible;
}

module.exports = {
  CFG, nextGap,
  createBirdState, createPipes,
  stepBird, stepPipes, flapBird,
  isScorePlausible
};