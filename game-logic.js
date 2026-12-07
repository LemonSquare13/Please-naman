/* ============================================
   game-logic.js — thin passthrough
   All logic now lives in ./game-logic/
   Split across: core, handlers-auth, handlers-room,
   handlers-game, handlers-admin, index.
   This file exists only so server.js can keep using:
       require('./game-logic.js').handleMessage
   ============================================ */

const { handleMessage } = require('./game-logic/index.js');

module.exports = { handleMessage };