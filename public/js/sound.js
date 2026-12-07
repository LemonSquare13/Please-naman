/* ============================================
   public/js/sound.js — Feature B
   Web Audio oscillator-based sound effects.
   No external files. Respects localStorage 'lca_sound_enabled'.
   ============================================ */

(function () {
  'use strict';

  const STORAGE_KEY = 'lca_sound_enabled';
  let audioCtx = null;

  function getCtx() {
    if (!audioCtx) {
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        audioCtx = new Ctx();
      } catch (_) { return null; }
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  window.getSoundEnabled = function () {
    try {
      const v = localStorage.getItem(STORAGE_KEY);
      return v === null ? true : v === 'true';
    } catch (_) { return true; }
  };

  window.setSoundEnabled = function (val) {
    try {
      localStorage.setItem(STORAGE_KEY, val ? 'true' : 'false');
    } catch (_) {}
  };

  function playTone(freq, duration, type, volume, delay) {
    if (!window.getSoundEnabled()) return;
    const ctx = getCtx();
    if (!ctx) return;
    const start = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(volume || 0.1, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration);
  }

  window.playSoundMove = function () {
    playTone(440, 0.07, 'sine', 0.08);
    playTone(330, 0.06, 'sine', 0.06, 0.03);
  };

  window.playSoundCapture = function () {
    playTone(260, 0.1, 'sawtooth', 0.07);
    playTone(180, 0.08, 'sawtooth', 0.05, 0.04);
  };

  window.playSoundChat = function () {
    playTone(880, 0.05, 'sine', 0.05);
  };

  window.playSoundCheck = function () {
    playTone(660, 0.1, 'square', 0.07);
    playTone(880, 0.12, 'square', 0.07, 0.1);
  };

  window.playSoundWin = function () {
    playTone(523, 0.15, 'sine', 0.1);
    playTone(659, 0.15, 'sine', 0.1, 0.15);
    playTone(784, 0.3, 'sine', 0.1, 0.3);
  };

  window.playSoundLose = function () {
    playTone(330, 0.18, 'triangle', 0.08);
    playTone(247, 0.3, 'triangle', 0.08, 0.18);
  };

  window.playSoundError = function () {
    playTone(200, 0.14, 'sawtooth', 0.08);
  };

  window.playSoundPromotion = function () {
    playTone(587, 0.08, 'triangle', 0.08);
    playTone(880, 0.08, 'triangle', 0.08, 0.08);
    playTone(1175, 0.14, 'triangle', 0.08, 0.16);
  };

  window.playSoundNotify = function () {
    playTone(1047, 0.06, 'sine', 0.06);
    playTone(1319, 0.08, 'sine', 0.06, 0.06);
  };
})();