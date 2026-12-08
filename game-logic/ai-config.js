/**
 * @file game-logic/ai-config.js
 * Server-side AI settings (API key, model). The key NEVER leaves the server:
 * it is not sent to the browser, not logged, and /ai-config.json is outside /public.
 *
 * Priority: env GEMINI_API_KEY  >  ai-config.json  >  empty (offline only).
 */
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'ai-config.json');
const DEFAULTS = {
  apiKey: '',
  model: 'gemini-3.5-flash-lite',
  timeoutMs: 12000,
  chatCooldownMs: 4000
};

let cfg = { ...DEFAULTS };

function load() {
  try {
    if (fs.existsSync(FILE)) {
      cfg = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
    } else {
      fs.writeFileSync(FILE, JSON.stringify(DEFAULTS, null, 2));
    }
  } catch (e) {
    console.warn('[ai-config] could not read ai-config.json:', e.message);
  }
}
load();

function get() {
  return { ...cfg, apiKey: (process.env.GEMINI_API_KEY || cfg.apiKey || '').trim() };
}
function hasKey() { return !!get().apiKey; }

module.exports = { get, hasKey, reload: load };
