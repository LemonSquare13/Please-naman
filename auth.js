/**
 * @file auth.js
 * User database, active sessions, per-user stats, and admin bypass state.
 * All persistence is JSON-backed via {@link USERS_FILE}.
 *
 * Phase 3 (BUG 16): added `mustChangePassword` flag on default admin to
 * surface a client toast until the admin rotates the password.
 */
const fs = require('fs');
const path = require('path');
const ActivityLog = require('./activity-log.js');

const USERS_FILE = path.join(__dirname, 'users.json');

/** @type {Object<string, UserRecord>} */
let users = {};

/** @type {Object<string, string>} */
let activeSessions = {};

/**
 * @typedef {Object} Stats
 * @property {number} wins
 * @property {number} losses
 * @property {number} draws
 * @property {number} played
 */

/**
 * @typedef {Object} GameHistoryEntry
 * @property {'chess'|'tictactoe'|'connect4'} gameType
 * @property {'win'|'loss'|'draw'} result
 * @property {string} opponent
 * @property {string} roomName
 * @property {number} timestamp
 */

/**
 * @typedef {Object} UserRecord
 * @property {string} password
 * @property {string} color
 * @property {boolean} isLocked
 * @property {string} masterKey
 * @property {number} createdAt
 * @property {boolean} [mustChangePassword]
 * @property {{chess: Stats, tictactoe: Stats}} stats
 * @property {GameHistoryEntry[]} gameHistory
 */

// ---------- USERNAME HELPERS ----------

/**
 * Case-insensitive lookup for a user key.
 * @param {string} username
 * @returns {string|null}
 */
function findUserKey(username) {
  if (typeof username !== 'string') return null;
  const lower = username.toLowerCase();
  for (const key of Object.keys(users)) {
    if (key.toLowerCase() === lower) return key;
  }
  return null;
}

/**
 * @param {string} username
 * @returns {boolean}
 */
function isUsernameTaken(username) {
  return findUserKey(username) !== null;
}

/**
 * Generates the next available auto-username ("User 1", "User 2", ...).
 * @returns {string}
 */
function getNextAvailableUsername() {
  let n = 1;
  while (n < 10000) {
    const candidate = 'User ' + n;
    if (!isUsernameTaken(candidate)) return candidate;
    n++;
  }
  return 'User ' + Date.now();
}

// ---------- MIGRATION ----------

/**
 * Migrates a single user record in place to the current schema.
 * @param {string} key
 * @returns {boolean}
 */
function migrateUser(key) {
  const u = users[key];
  if (!u || typeof u !== 'object') return false;
  let changed = false;

  if (!u.color) { u.color = '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0'); changed = true; }
  if (u.isLocked === undefined) { u.isLocked = false; changed = true; }
  if (u.masterKey === undefined) { u.masterKey = 'admin'; changed = true; }
  if (u.password === undefined) { u.password = ''; changed = true; }
  if (!u.createdAt) { u.createdAt = Date.now(); changed = true; }

  if (!u.stats || typeof u.stats !== 'object') {
    u.stats = {
      chess:      { wins: 0, losses: 0, draws: 0, played: 0 },
      tictactoe:  { wins: 0, losses: 0, draws: 0, played: 0 },
      connect4:   { wins: 0, losses: 0, draws: 0, played: 0 },
      flappybird: { wins: 0, losses: 0, draws: 0, played: 0, highestScore: 0, totalScore: 0, ghost: null }
    };
    changed = true;
  } else {
    if (!u.stats.chess)      { u.stats.chess      = { wins: 0, losses: 0, draws: 0, played: 0 }; changed = true; }
    if (!u.stats.tictactoe)  { u.stats.tictactoe  = { wins: 0, losses: 0, draws: 0, played: 0 }; changed = true; }
    if (!u.stats.connect4)   { u.stats.connect4   = { wins: 0, losses: 0, draws: 0, played: 0 }; changed = true; }
    if (!u.stats.flappybird) {
      u.stats.flappybird = { wins: 0, losses: 0, draws: 0, played: 0, highestScore: 0, totalScore: 0, ghost: null };
      changed = true;
    } else {
      if (u.stats.flappybird.highestScore === undefined) { u.stats.flappybird.highestScore = 0; changed = true; }
      if (u.stats.flappybird.totalScore === undefined)   { u.stats.flappybird.totalScore = 0;   changed = true; }
      if (u.stats.flappybird.ghost === undefined)        { u.stats.flappybird.ghost = null;      changed = true; }
    }
  }

  if (!Array.isArray(u.gameHistory)) { u.gameHistory = []; changed = true; }

  return changed;
}

// ---------- PERSISTENCE ----------

function loadUsers() {
  try {
    if (fs.existsSync(USERS_FILE)) {
      const data = fs.readFileSync(USERS_FILE, 'utf8');
      users = JSON.parse(data);
      if (typeof users !== 'object' || users === null || Array.isArray(users)) {
        users = {};
      }
    }
  } catch (e) {
    console.error('Error loading users:', e.message);
    users = {};
  }

  let needsSave = false;

  // Admin is identified by an `isAdmin` flag (NOT by its name) so it can be renamed safely.
  let adminKey = Object.keys(users).find(k => users[k] && typeof users[k] === 'object' && users[k].isAdmin);
  if (!adminKey && users['admin']) { users['admin'].isAdmin = true; adminKey = 'admin'; needsSave = true; }
  if (!adminKey) {
    adminKey = 'admin';
    users['admin'] = {
      isAdmin: true,
      password: 'admin',
      color: '#d4af37',
      isLocked: false,
      masterKey: 'admin',
      createdAt: Date.now(),
      mustChangePassword: true,   // FIX (BUG 16)
      stats: {
        chess:     { wins: 0, losses: 0, draws: 0, played: 0 },
        tictactoe: { wins: 0, losses: 0, draws: 0, played: 0 },
        connect4:  { wins: 0, losses: 0, draws: 0, played: 0 },
  flappybird: { wins: 0, losses: 0, draws: 0, played: 0, highestScore: 0, totalScore: 0, ghost: null }
      },
      gameHistory: []
    };
    needsSave = true;
  }

  for (const key in users) {
    if (migrateUser(key)) needsSave = true;
  }

  // FIX (BUG 16): if admin is still on default password, set flag
  if (users[adminKey] && users[adminKey].password === 'admin'
      && users[adminKey].mustChangePassword === undefined) {
    users[adminKey].mustChangePassword = true;
    needsSave = true;
  }

  if (needsSave) saveUsers();
}

function saveUsers() {
  try {
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
  } catch (e) {
    console.log('FAILED TO SAVE users.json:', e.message);
  }
}

// ---------- ADMIN IDENTITY ----------
let adminPasswordBypass = false;

function isAdminUser(username) {
  const key = findUserKey(username);
  return !!(key && users[key] && users[key].isAdmin);
}

function getAdminKey() {
  return Object.keys(users).find(k => users[k] && users[k].isAdmin) || null;
}

// ---------- READ ----------

/**
 * Public user list (safe subset for non-admin clients).
 * @returns {Array<{username:string, color:string, isLocked:boolean, hasPassword:boolean}>}
 */
function getUsersList() {
  return Object.keys(users)
    .filter(k => users[k] && typeof users[k] === 'object')
    .map(username => ({
      username,
      color: users[username].color || '#ffffff',
      isLocked: !!users[username].isLocked,
      isAdmin: !!users[username].isAdmin,
      // When "Remove Admin Password" is ON the admin logs in without a password
      hasPassword: !!users[username].password && !(users[username].isAdmin && adminPasswordBypass)
    }));
}

/**
 * @param {string} username
 * @returns {UserRecord|null}
 */
function getUser(username) {
  const key = findUserKey(username);
  return key ? users[key] : null;
}

/**
 * @param {string} username
 * @returns {string|null}
 */
function getUserKey(username) {
  return findUserKey(username);
}

// ---------- CREATE ----------

/**
 *  create a new user with a validated username.
 * @param {string} username
 * @returns {boolean}
 */
function registerUser(username) {
  if (typeof username !== 'string') return false;
  const trimmed = username.trim();
if (!/^[A-Za-z0-9_\- ]{2,18}$/.test(trimmed)) return false;
if (isUsernameTaken(trimmed)) return false;

  const colors = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4'];
  const randomColor = colors[Math.floor(Math.random() * colors.length)];

  users[trimmed] = {
  password: '',
  color: randomColor,
  isLocked: false,
  masterKey: 'admin',
  createdAt: Date.now(),
  stats: {
    chess:      { wins: 0, losses: 0, draws: 0, played: 0 },
    tictactoe:  { wins: 0, losses: 0, draws: 0, played: 0 },
    connect4:   { wins: 0, losses: 0, draws: 0, played: 0 },
    flappybird: { wins: 0, losses: 0, draws: 0, played: 0, highestScore: 0, totalScore: 0, ghost: null }
  },
  gameHistory: []
};
  saveUsers();

  ActivityLog.log(`${trimmed} created an account.`, trimmed, 'register', 'account');
  return true;
}

// ---------- UPDATE ----------

/**
 * Update a user record.
 * @param {string} username
 * @param {Object} newData
 * @param {string} [newData.newUsername]
 * @param {string} [newData.password]
 * @param {boolean} [newData.isLocked]
 * @param {string} [newData.masterKey]
 * @param {string} [actingUser]
 * @returns {boolean}
 */
function updateUser(username, newData, actingUser) {
  const key = findUserKey(username);
  if (!key) return false;

  const actor = actingUser || key;
  let newKey = key;

  // --- Rename ---
  if (newData.newUsername !== undefined && newData.newUsername !== null) {
    const desired = String(newData.newUsername).trim();
    if (desired && desired !== key) {
if (!/^[A-Za-z0-9_\- ]{2,18}$/.test(desired)) return false;
const lower = desired.toLowerCase();
      for (const otherKey of Object.keys(users)) {
        if (otherKey === key) continue;
        if (otherKey.toLowerCase() === lower) return false;
      }

      users[desired] = users[key];
      delete users[key];
      newKey = desired;

      if (actor.toLowerCase() === key.toLowerCase()) {
        ActivityLog.log(`${key} changed username to ${desired}.`, key, 'rename_self', 'account');
      } else {
        ActivityLog.log(`Admin changed ${key}'s username to ${desired}.`, actor, 'rename_by_admin', 'account');
      }
    }
  }

  // --- Password ---
  if (newData.password !== undefined && newData.password !== '') {
    users[newKey].password = String(newData.password);
    // FIX (BUG 16): clear the "please change password" flag on rotation
    users[newKey].mustChangePassword = false;
    if (actor.toLowerCase() === newKey.toLowerCase()) {
      ActivityLog.log(`${newKey} changed password.`, newKey, 'password_change_self', 'account');
    } else {
      ActivityLog.log(`Admin reset ${newKey}'s password.`, actor, 'password_reset_admin', 'account');
    }
  }

  // --- Lock toggle ---
  if (newData.isLocked !== undefined) {
    const wasLocked = !!users[newKey].isLocked;
    users[newKey].isLocked = !!newData.isLocked;
    if (wasLocked !== users[newKey].isLocked) {
      if (users[newKey].isLocked) {
        ActivityLog.log(`Admin locked ${newKey}.`, actor, 'lock_user', 'admin');
      } else {
        ActivityLog.log(`Admin unlocked ${newKey}.`, actor, 'unlock_user', 'admin');
      }
    }
  }

  if (newData.masterKey !== undefined) {
    users[newKey].masterKey = String(newData.masterKey);
  }

  saveUsers();
  return true;
}

/**
 * Dedicated admin password reset.
 * @param {string} targetUsername
 * @param {string} newPassword
 * @param {string} [actingUser]
 * @returns {boolean}
 */
function resetPassword(targetUsername, newPassword, actingUser) {
  const key = findUserKey(targetUsername);
  if (!key) return false;
  if (typeof newPassword !== 'string' || newPassword.length < 1) return false;
  users[key].password = newPassword;
  users[key].mustChangePassword = false;   // FIX (BUG 16)
  saveUsers();
  ActivityLog.log(`Admin reset ${key}'s password.`, actingUser || 'admin', 'password_reset_admin', 'account');
  return true;
}

/**
 * Remove a user's password entirely (they can log in with a blank password
 * and set a new one in Settings). Admin account is excluded for safety.
 */
function clearPassword(targetUsername, actingUser) {
  const key = findUserKey(targetUsername);
  if (!key || users[key].isAdmin) return false;
  users[key].password = '';
  users[key].mustChangePassword = false;
  saveUsers();
  ActivityLog.log(`Admin removed ${key}'s password.`, actingUser || 'admin', 'password_removed_admin', 'account');
  return true;
}

// ---------- DELETE ----------

/**
 * @param {string} username
 * @param {string} [actingUser]
 * @returns {boolean}
 */
function deleteUser(username, actingUser) {
  const key = findUserKey(username);
  if (!key || users[key].isAdmin) return false;
  delete users[key];
  saveUsers();
  ActivityLog.log(`Admin deleted account ${key}.`, actingUser || 'admin', 'delete_user', 'admin');
  return true;
}

// ---------- STATS ----------

/**
 * @param {string} username
 * @param {'chess'|'tictactoe'|'connect4'} gameType
 * @param {'win'|'loss'|'draw'} result
 * @param {string} opponent
 * @param {string} roomName
 * @returns {boolean}
 */
function recordGameResult(username, gameType, result, opponent, roomName) {
  const key = findUserKey(username);
  if (!key) return false;
  const u = users[key];

if (!u.stats) {
  u.stats = {
    chess:      { wins: 0, losses: 0, draws: 0, played: 0 },
    tictactoe:  { wins: 0, losses: 0, draws: 0, played: 0 },
    connect4:   { wins: 0, losses: 0, draws: 0, played: 0 },
    flappybird: { wins: 0, losses: 0, draws: 0, played: 0, highestScore: 0, totalScore: 0, ghost: null }
  };
}
if (!u.stats.flappybird) {
  u.stats.flappybird = { wins: 0, losses: 0, draws: 0, played: 0, highestScore: 0, totalScore: 0, ghost: null };
}
const g = (gameType === 'tictactoe') ? 'tictactoe'
        : (gameType === 'connect4') ? 'connect4'
        : (gameType === 'flappybird') ? 'flappybird'
        : 'chess';
if (!u.stats[g]) u.stats[g] = { wins: 0, losses: 0, draws: 0, played: 0 };
  u.stats[g].played++;
  if (result === 'win') u.stats[g].wins++;
  else if (result === 'loss') u.stats[g].losses++;
  else if (result === 'draw') u.stats[g].draws++;

  if (!Array.isArray(u.gameHistory)) u.gameHistory = [];
  u.gameHistory.unshift({
    gameType: g,
    result: result,
    opponent: opponent || 'Unknown',
    roomName: roomName || '',
    timestamp: Date.now()
  });
  if (u.gameHistory.length > 200) u.gameHistory = u.gameHistory.slice(0, 200);

  saveUsers();
  return true;
}

// ---------- SESSIONS ----------

function setSession(username, socketId) {
  const key = findUserKey(username) || username;
  activeSessions[key] = socketId;
}

function getSession(username) {
  const key = findUserKey(username) || username;
  return activeSessions[key];
}

function clearSession(username) {
  const key = findUserKey(username) || username;
  delete activeSessions[key];
}

/**
 * Re-key a session entry after a rename. (BUG 3 fix.)
 * @param {string} oldName
 * @param {string} newName
 * @returns {boolean}
 */
function moveSession(oldName, newName) {
  const oldLower = String(oldName).toLowerCase();
  for (const key of Object.keys(activeSessions)) {
    if (key.toLowerCase() === oldLower) {
      if (key !== newName) {
        activeSessions[newName] = activeSessions[key];
        delete activeSessions[key];
      }
      return true;
    }
  }
  return false;
}

/**
 * @param {string} socketId
 * @returns {string|null}
 */
function getUsernameBySocket(socketId) {
  for (const [username, id] of Object.entries(activeSessions)) {
    if (id === socketId) return username;
  }
  return null;
}

// ---------- ADMIN PASSWORD BYPASS (dev toggle) ----------


function getAdminPasswordBypass() { return adminPasswordBypass; }

function setAdminPasswordBypass(v) {
  adminPasswordBypass = !!v;
  ActivityLog.log(
    `Admin ${adminPasswordBypass ? 'enabled' : 'disabled'} Remove Admin Password.`,
    'admin', 'toggle_admin_pw_bypass', 'admin'
  );
}



// ---------- DATA EXPORT / IMPORT (admin) ----------

const USERNAME_RE = /^[A-Za-z0-9_\- ]{2,18}$/;
const MAX_IMPORT_USERS = 2000;
const EXPORT_FORMAT = 'local-chess-arena-data';

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Build a full backup: user list (accounts, colors, locks, stats, history)
 * plus server-side settings.
 * @param {{includeSecrets?: boolean}} [opts]  includeSecrets=false strips passwords/master keys
 */
function exportData(opts) {
  const includeSecrets = !opts || opts.includeSecrets !== false;
  const out = {};
  for (const key of Object.keys(users)) {
    if (!isPlainObject(users[key])) continue;
    const copy = JSON.parse(JSON.stringify(users[key]));
    if (!includeSecrets) { delete copy.password; delete copy.masterKey; }
    out[key] = copy;
  }
  return {
    format: EXPORT_FORMAT,
    version: 1,
    exportedAt: Date.now(),
    includesSecrets: includeSecrets,
    settings: { adminPasswordBypass: adminPasswordBypass },
    users: out
  };
}

/** Number helper: finite, non-negative integer or fallback. */
function num(v, fallback) {
  return (typeof v === 'number' && isFinite(v) && v >= 0) ? Math.floor(v) : fallback;
}

function cleanStatBlock(src, base) {
  const out = Object.assign({}, base);
  if (!isPlainObject(src)) return out;
  for (const k of ['wins', 'losses', 'draws', 'played', 'highestScore', 'totalScore']) {
    if (k in base) out[k] = num(src[k], base[k]);
  }
  if ('ghost' in base) {
    out.ghost = (src.ghost === null || isPlainObject(src.ghost)) ? src.ghost : base.ghost;
  }
  return out;
}

/**
 * Merge a backup into the live user list.
 *  - Existing user (case-insensitive match)  -> imported values are laid ON TOP
 *    (color, lock, password, master key, stats overwrite; game history is unioned).
 *  - New user                                -> added.
 *  - Users that are NOT in the file          -> untouched (nothing is ever deleted).
 *  - The admin account keeps its admin flag, password and master key; only its
 *    cosmetic/stat fields can be overlaid. Imported files can never create an admin.
 * @param {Object} payload  parsed backup (new format or a raw users.json)
 * @param {{applySettings?: boolean, actingUser?: string}} [opts]
 * @returns {{ok:boolean, error?:string, added:number, updated:number, skipped:number, skippedNames:string[]}}
 */
function importData(payload, opts) {
  opts = opts || {};
  const res = { ok: false, added: 0, updated: 0, skipped: 0, skippedNames: [] };
  if (!isPlainObject(payload)) { res.error = 'Invalid file.'; return res; }

  // Accept both { users: {...} } backups and a raw users.json ({ name: {...} })
  let incoming = isPlainObject(payload.users) ? payload.users
               : (payload.format === EXPORT_FORMAT ? null : payload);
  if (!incoming) { res.error = 'No users found in file.'; return res; }

  const names = Object.keys(incoming);
  if (!names.length) { res.error = 'No users found in file.'; return res; }
  if (names.length > MAX_IMPORT_USERS) { res.error = 'Too many users in file (max ' + MAX_IMPORT_USERS + ').'; return res; }

  const blankStats = () => ({
    chess:      { wins: 0, losses: 0, draws: 0, played: 0 },
    tictactoe:  { wins: 0, losses: 0, draws: 0, played: 0 },
    connect4:   { wins: 0, losses: 0, draws: 0, played: 0 },
    flappybird: { wins: 0, losses: 0, draws: 0, played: 0, highestScore: 0, totalScore: 0, ghost: null }
  });

  for (const rawName of names) {
    const src = incoming[rawName];
    const name = String(rawName).trim();
    if (!isPlainObject(src) || !USERNAME_RE.test(name)) {
      res.skipped++; if (res.skippedNames.length < 10) res.skippedNames.push(String(rawName).slice(0, 24));
      continue;
    }

    const existingKey = findUserKey(name);
    const isNew = !existingKey;
    const key = existingKey || name;
    if (isNew) {
      users[key] = {
        password: '', color: '#ffffff', isLocked: false, masterKey: 'admin',
        createdAt: Date.now(), stats: blankStats(), gameHistory: []
      };
    }
    const dst = users[key];
    const dstIsAdmin = !!dst.isAdmin;

    // --- simple fields (overlay) ---
    if (typeof src.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(src.color)) dst.color = src.color;
    if (typeof src.createdAt === 'number' && isFinite(src.createdAt) && src.createdAt > 0) dst.createdAt = src.createdAt;
    if (!dstIsAdmin) {
      if (typeof src.isLocked === 'boolean') dst.isLocked = src.isLocked;
      if (typeof src.password === 'string') { dst.password = src.password; dst.mustChangePassword = false; }
      if (typeof src.masterKey === 'string') dst.masterKey = src.masterKey;
    }
    // NOTE: src.isAdmin is deliberately ignored.

    // --- stats (overlay per game) ---
    if (isPlainObject(src.stats)) {
      if (!isPlainObject(dst.stats)) dst.stats = blankStats();
      const base = blankStats();
      for (const g of Object.keys(base)) {
        if (isPlainObject(src.stats[g])) dst.stats[g] = cleanStatBlock(src.stats[g], base[g]);
      }
    }

    // --- game history (union, newest first, capped at 200) ---
    if (Array.isArray(src.gameHistory)) {
      if (!Array.isArray(dst.gameHistory)) dst.gameHistory = [];
      const seen = new Set(dst.gameHistory.map(h => [h.gameType, h.timestamp, h.opponent, h.result].join('|')));
      for (const h of src.gameHistory) {
        if (!isPlainObject(h) || typeof h.timestamp !== 'number') continue;
        const entry = {
          gameType: String(h.gameType || 'chess').slice(0, 20),
          result: ['win', 'loss', 'draw'].includes(h.result) ? h.result : 'draw',
          opponent: String(h.opponent || 'Unknown').slice(0, 40),
          roomName: String(h.roomName || '').slice(0, 60),
          timestamp: h.timestamp
        };
        const sig = [entry.gameType, entry.timestamp, entry.opponent, entry.result].join('|');
        if (seen.has(sig)) continue;
        seen.add(sig);
        dst.gameHistory.push(entry);
      }
      dst.gameHistory.sort((a, b) => b.timestamp - a.timestamp);
      if (dst.gameHistory.length > 200) dst.gameHistory = dst.gameHistory.slice(0, 200);
    }

    migrateUser(key);
    if (isNew) res.added++; else res.updated++;
  }

  if (res.added + res.updated === 0) { res.error = 'No valid users to import.'; return res; }

  if (opts.applySettings !== false && isPlainObject(payload.settings)
      && typeof payload.settings.adminPasswordBypass === 'boolean') {
    adminPasswordBypass = payload.settings.adminPasswordBypass;
  }

  saveUsers();
  ActivityLog.log(
    `Admin imported data: ${res.added} added, ${res.updated} updated, ${res.skipped} skipped.`,
    opts.actingUser || 'admin', 'import_data', 'admin'
  );
  res.ok = true;
  return res;
}

// ---------- FLAPPY BIRD ----------

/**
 * Record a Flappy Bird score. Updates highestScore + totalScore.
 * @param {string} username
 * @param {number} score
 * @returns {boolean}
 */
function recordFlappyScore(username, score) {
  const key = findUserKey(username);
  if (!key) return false;
  const u = users[key];
  if (!u.stats.flappybird) {
    u.stats.flappybird = { wins: 0, losses: 0, draws: 0, played: 0, highestScore: 0, totalScore: 0, ghost: null };
  }
  if (score > (u.stats.flappybird.highestScore || 0)) u.stats.flappybird.highestScore = score;
  u.stats.flappybird.totalScore = (u.stats.flappybird.totalScore || 0) + score;
  saveUsers();
  return true;
}

/**
 * Save (or clear) a ghost replay for the user's best run.
 * @param {string} username
 * @param {{seed:number, flapTimes:number[], score:number}|null} ghost
 * @returns {boolean}
 */
function saveFlappyGhost(username, ghost) {
  const key = findUserKey(username);
  if (!key) return false;
  const u = users[key];
  if (!u.stats.flappybird) return false;
  u.stats.flappybird.ghost = ghost;
  saveUsers();
  return true;
}

// ---------- INIT ----------

loadUsers();

module.exports = {
  getUsersList, getUser, getUserKey, isUsernameTaken, getNextAvailableUsername,
  registerUser, updateUser, deleteUser, resetPassword, clearPassword,
  recordGameResult,
  recordFlappyScore, saveFlappyGhost,
  setSession, getSession, clearSession, getUsernameBySocket,
  moveSession,
  getAdminPasswordBypass, setAdminPasswordBypass,
  isAdminUser, getAdminKey,
  exportData, importData
};