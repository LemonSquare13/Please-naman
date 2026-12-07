/**
 * @file activity-log.js
 * Persistent JSON-backed activity logger. Keeps up to 5000 entries.
 * Writes to `activity-logs.json` in the project root.
 */

const fs = require('fs');
const path = require('path');

const LOG_FILE = path.join(__dirname, 'activity-logs.json');
const MAX_LOGS = 5000;

/** @type {Array<Object>} Newest entries first (after log()). */
let logs = [];

/**
 * Load logs from disk. Called once on require.
 */
function loadLogs() {
  try {
    if (fs.existsSync(LOG_FILE)) {
      const data = fs.readFileSync(LOG_FILE, 'utf8');
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed.logs)) logs = parsed.logs;
    }
  } catch (e) {
    console.error('Error loading activity logs:', e.message);
    logs = [];
  }
}

/**
 * Persist logs to disk. Trims to MAX_LOGS.
 */
function saveLogs() {
  try {
    if (logs.length > MAX_LOGS) logs = logs.slice(0, MAX_LOGS);
    fs.writeFileSync(LOG_FILE, JSON.stringify({ logs }, null, 2), 'utf8');
  } catch (e) {
    console.error('Error saving activity logs:', e.message);
  }
}

/**
 * Record an activity.
 *
 * @param {string} description - Human-readable ("Admin locked User 3")
 * @param {string} userId      - The acting user
 * @param {string} action      - Machine-readable id ('lock_user', 'rename', ...)
 * @param {'account'|'game'|'settings'|'admin'|'general'} category
 * @returns {Object} The stored entry
 */
function log(description, userId, action, category) {
  const entry = {
    timestamp: Date.now(),
    description: String(description || '').slice(0, 500),
    userId: String(userId || 'system').slice(0, 64),
    action: String(action || 'unknown').slice(0, 64),
    category: String(category || 'general').slice(0, 32)
  };
  logs.unshift(entry);
  saveLogs();
  return entry;
}

/** @returns {Array<Object>} Newest-first list. */
function getLogs() {
  return logs.slice().sort((a, b) => b.timestamp - a.timestamp);
}

/**
 * @param {string} userId
 * @returns {Array<Object>}
 */
function getLogsForUser(userId) {
  return getLogs().filter(l => l.userId === userId);
}

/**
 * @param {string} category
 * @returns {Array<Object>}
 */
function getLogsByCategory(category) {
  return getLogs().filter(l => l.category === category);
}

/**
 * Danger: clears all logs. Only call from admin-authorized handlers.
 */
function clearLogs() {
  logs = [];
  saveLogs();
}

loadLogs();

module.exports = { log, getLogs, getLogsForUser, getLogsByCategory, clearLogs };