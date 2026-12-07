/* ============================================
   game-logic/flappy-scores.js
   Server-wide MIXED Flappy leaderboard.
   Each entry: { mode: 'solo' | 'team', score, names: [..], at }
     - solo : best score per player          (Solo run)
     - team : best score per team roster     (Skybound co-op team score)
   Persisted to flappy-scores.json. On first boot it is seeded from
   existing users' highestScore (as "solo") so the board isn't empty.
   ============================================ */
'use strict';

const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'flappy-scores.json');
const MAX_KEEP = 100;

let entries = [];
let loaded = false;

function keyOf(e) { return e.mode + ':' + e.names.map(n => n.toLowerCase()).sort().join('|'); }

function save() {
  try { fs.writeFileSync(FILE, JSON.stringify({ entries }, null, 2), 'utf8'); } catch (_) {}
}

function trim() {
  entries.sort((a, b) => b.score - a.score || a.at - b.at);
  if (entries.length > MAX_KEEP) entries = entries.slice(0, MAX_KEEP);
}

function load(Auth) {
  if (loaded) return;
  loaded = true;
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (raw && Array.isArray(raw.entries)) { entries = raw.entries; return; }
  } catch (_) { /* first boot -> seed below */ }
  try {
    for (const u of Auth.getUsersList()) {
      const rec = Auth.getUser(u.username);
      const hs = rec && rec.stats && rec.stats.flappybird && rec.stats.flappybird.highestScore;
      if (hs > 0) entries.push({ mode: 'solo', score: hs, names: [u.username], at: 0 });
    }
    trim(); save();
  } catch (_) {}
}

/** Add a result; keeps only the best per (mode + player/team). Returns true if board changed. */
function add(Auth, mode, score, names) {
  load(Auth);
  score = Math.floor(Number(score) || 0);
  names = (names || []).filter(Boolean);
  if (score <= 0 || !names.length) return false;
  const e = { mode: mode === 'team' ? 'team' : 'solo', score, names, at: Date.now() };
  const k = keyOf(e);
  const old = entries.find(x => keyOf(x) === k);
  if (old) {
    if (score <= old.score) return false;
    old.score = score; old.at = e.at; old.names = names;
  } else {
    entries.push(e);
  }
  trim(); save();
  return true;
}

function top(Auth, n) {
  load(Auth);
  return entries.slice(0, n || 10).map(e => ({ mode: e.mode, score: e.score, names: e.names, at: e.at }));
}

function payloadFor(Auth, username) {
  const t = top(Auth, 10);
  let personal = null;
  if (username) {
    const rec = Auth.getUser(username);
    const best = (rec && rec.stats && rec.stats.flappybird && rec.stats.flappybird.highestScore) || 0;
    const low = String(username).toLowerCase();
    const rank = t.findIndex(e => e.mode === 'solo' && e.names.length === 1 && e.names[0].toLowerCase() === low) + 1;
    personal = { username, highestScore: best, rank: rank || null };
  }
  return { type: 'flappy_leaderboard', top: t, personal };
}

/** Push the fresh board to every connected player (main screen updates live). */
function broadcast(core) {
  for (const [sId, pl] of core.players.entries()) {
    try { core.sendToSocket(sId, payloadFor(core.Auth, pl.name)); } catch (_) {}
  }
}

module.exports = { add, top, payloadFor, broadcast };
