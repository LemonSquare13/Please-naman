LOCAL CHESS ARENA — v57.0.0 (All 8 Phases Complete)
=====================================================

A local-network multiplayer gaming platform for Chess, Tic-Tac-Toe, Connect Four and Flappy Bird.
Built with pure Node.js (no npm dependencies) and vanilla JS.

Fully feature-complete as of Phase 8 (final testing).
126-test verification suite included in TESTING.md.

---------------------------------------------------------------
QUICK START
---------------------------------------------------------------

1. Install Node.js 18 or later (https://nodejs.org).
2. Open a terminal in this folder.
3. Run:  node server.js
4. Open http://127.0.0.1:3000 in your browser.
5. For another device on the same Wi-Fi, use the LAN URL printed
   at boot (looks like http://192.168.x.x:3000).

The server creates users.json and activity-logs.json on first run.

---------------------------------------------------------------
DEFAULT ADMIN CREDENTIALS
---------------------------------------------------------------

Username:  admin
Password:  admin
Master Key: admin

⚠️  CHANGE THESE BEFORE USING ON A SHARED NETWORK ⚠️

How to rotate:
  1. Log in as admin.
  2. Click your profile chip (top-right) → Settings.
  3. Set a new Password.
  4. Scroll to Admin Master Settings → set a new Master Key.
  5. Click Save Changes.
  6. Restart the server. The ⚠️ warnings should no longer print.

---------------------------------------------------------------
FEATURES (all 16 from the original ticket)
---------------------------------------------------------------

Authentication & Accounts
  • Multi-account login with optional per-account passwords
  • "Play as Guest" — ephemeral Guest N accounts (spectator-only)
  • Master-key override for account recovery (double-tap any user)
  • Password-approval flow for locked accounts
  • Auto-generated "User 1", "User 2" usernames on register
  • Per-user stats + game history (last 200 games, capped)
  • Self-service rename, password change

Lobby
  • Filter by game type (All / Chess / Tic-Tac-Toe / Connect Four / Flappy Bird)
  • Live room list with host, players, spectators, timer
  • Create room with optional custom name
  • "Join by Code" — 6-character room codes (feature H)
  • Delete room (host/admin only)

Chess
  • Full rules: castling, en passant, promotion, check, checkmate,
    stalemate, 50-move draw
  • Server-authoritative move validation
  • Live selection previews (blue = White, red = Black)
  • Custom promotion modal (feature A)
  • Board drag-and-drop (feature C) with click fallback
  • Board flip toggle (feature E) — auto/flipped/normal, persisted
  • Move notation label with fade animation (feature D)
  • Move quality badges: !! (check) and ?! (hanging piece) (feature K)
  • Move history panel with algebraic notation
  • Resign, offer draw (30s auto-timeout, feature J), accept/decline
  • Undo requests with move display (feature P)
  • Restart requests with host approval
  • Reconnect grace period — 30s before forfeit (bug 4 fix)

Tic-Tac-Toe
  • Full win-line detection, turn indicators
  • Resign, draw offer, undo, restart
  • Client-side playability hints

Connect Four
  • 7x6 board, Red moves first, drop animation, winning-line highlight
  • Host-controlled AI Bot (alpha-beta search), undo, restart, resign, draw offer
  • Spectators, invite code, separate W/L/D stats

Chat & Emotes
  • Room-scoped chat with XSS protection
  • Typing indicator "Alice is typing..." (feature G)
  • Admin-only global chat broadcast
  • 4 emotes (haha, blee, inlove, wow) with drag-to-send
  • Spectator reaction bar with 3s rate limit (feature O)
  • Chat popup notifications on right side of screen

Admin (Mod Menu)
  • Floating 🛠️ button, draggable window
  • In-room: kick users (with confirm modal)
  • Lobby: Force Logout users (bug 5 fix)
  • Force win (White/X or Black/O)
  • Admin undo, restart
  • Selector indicator toggles (blue/red)
  • Developer Options: Remove Admin Password bypass toggle

Admin (User Management)
  • Collapsible user list in Settings
  • Click user → profile window (stats, history, online status)
  • Rename, reset password, lock/unlock, delete
  • Lock toggle waits for server confirmation (bug 12 fix)

Admin (Activity Log)
  • Full audit trail of every action
  • Pagination: 20 entries per page (feature M)
  • Search + category + date filters
  • CSV export with UTF-8 BOM

Robustness
  • 30s reconnect grace before forfeit (bug 4 fix)
  • Auto-recovery of player sessions and room IDs
  • Rate limiting on chat/move/select_square (bug 17 fix)
  • Two-tab safe — no false disconnect broadcasts (bug 18 fix)
  • Per-recipient state filtering — no legalMoves leaked to spectators
  • Path-traversal protection on static file server

Quality of Life
  • Sound effects via Web Audio (feature B) — toggle in Settings
  • Board themes: Classic / Midnight / Wood (feature N)
  • Reconnect banner (feature F) — red "Reconnecting...", green "Reconnected"
  • PWA installable (feature L) with home-screen icon
  • Mobile-responsive (tested 375px)
  • Accessibility: keyboard focus states, reduced-motion support

---------------------------------------------------------------
PROJECT LAYOUT
---------------------------------------------------------------

server.js                     HTTP static server + WS bootstrap
ws-server.js                  Hand-rolled WebSocket (RFC 6455 partial)
game-logic.js                 Passthrough → game-logic/index.js
auth.js                       Users, sessions, stats, logging
chess.js                      Chess engine (rules only)
activity-log.js               JSON-backed activity logger
package.json                  Node metadata (no dependencies)
users.json                    User database (auto-created)
activity-logs.json            Activity log database (auto-created)

game-logic/
  index.js                    Central router + auto-recovery
  core.js                     State, broadcasters, rate limits, helpers
  handlers-auth.js            Login, register, settings, chat, typing, emote
  handlers-room.js            Room lifecycle, invite codes
  handlers-game.js            Moves, restart, undo, draw, resign, quality
  handlers-admin.js           Admin-only routes

public/
  index.html                  Entry point
  manifest.json               PWA manifest
  icon.svg                    PWA icon
  css/
    base.css                  Reset, variables, screens, modals
    lobby.css                 Topbar, profile, room cards
    room.css                  Board, pieces, drag ghost, flip, themes
    overlays.css              Profile, activity log, promotion modal
    chat-emote.css            Chat drawer, emote menu, typing indicator
    admin.css                 Mod menu, floating button, admin sections
    live-selection.css        Opponent selection outlines
  js/
    app-core.js               State, WebSocket, message handlers
    app-render.js             All DOM renderers
    app-events.js             Event bindings
    app-init.js               Boot sequence
    sound.js                  Web Audio effects
    selection-settings.js     Opponent selection + theme persistence
    live-selection.js         Selection UI
    selection-sync.js         Selection WS wrapper
    emote-sync.js             Emote WS wrapper
    emote-drag.js             Emote drag-and-drop
    emote-system.js           Emote menu + popup
  games/connect4/
    connect4.js               Connect Four board renderer
    connect4.css              Connect Four board styles
  games/tictactoe/
    tictactoe.js              TTT board renderer
    tictactoe.css             TTT board styles
  mod-menu/
    mod-menu.js               Draggable admin mod window

_archive/                     Legacy files (not loaded; see README.md inside)
TESTING.md                    Full test suite (126 tests, 18 sections)
CHANGELOG.md                  Phase-by-phase change history
README.txt                    This file

---------------------------------------------------------------
TESTING
---------------------------------------------------------------

Full test suite: TESTING.md
  126 test cases across 18 sections
  Cross-referenced against every bug fix and feature

Quick smoke test (5 minutes):
  1. Server boots, prints version 57.0.0
  2. Admin can log in with default credentials + sees warning
  3. Two users can create rooms and play a full chess game
  4. Chat messages reach both clients
  5. Refresh page → auto-reconnect works

If smoke tests pass, you're likely ready. Full suite catches edge cases.

---------------------------------------------------------------
KNOWN LIMITATIONS
---------------------------------------------------------------

• No HTTPS / WSS by default — LAN-only design
• No service worker — PWA manifest present but offline mode not
  implemented (requires connection)
• No rate limit on some message types (only chat/move/select)
• Move quality heuristic is simple (check + hanging material only,
  not full engine analysis)
• Guests cannot chat, emote, or play (spectator-only)
• users.json and activity-logs.json not auto-backed-up; use git
  or a manual copy strategy
• No multi-instance / cluster support (single-process only)
• Server restart clears in-memory state (rooms, sessions); clients
  reconnect but rooms disappear

---------------------------------------------------------------
PHASE HISTORY
---------------------------------------------------------------

Phase 1 (v50):  15 critical bug fixes
                (password echo, rename ghost, disconnect grace,
                force-win clock, TTT guard, mod menu lobby, etc.)

Phase 2 (v51):  Cleanup — JSDoc everywhere, package.json,
                .gitignore, .nvmrc, expanded MIME types, sanitized
                users.json, legacy files archived.

Phase 3 (v52):  7 medium bug fixes
                (rate limiting, two-tab disconnect, legalMoves
                filtering, draw recording, leave notifications,
                profile viewer, lock confirmation).

Phase 4 (v53):  Features A, C, E, F
                (promotion modal, drag-drop, board flip,
                reconnect banner).

Phase 5 (v54):  Features D, G, M
                (move notation, typing indicator, activity log
                pagination + CSV export).

Phase 6 (v55):  Features B, H, J, P
                (sound effects, invite codes, draw timeout,
                undo shows move).

Phase 7 (v56):  Features I, K, L, N, O
                (guest mode, quality badges, PWA, board themes,
                spectator reactions).

Phase 8 (v57):  Final testing & documentation
                (126-test suite, consolidated changelog,
                polished README).

---------------------------------------------------------------
LICENSE
---------------------------------------------------------------

UNLICENSED — for personal / local use. Not for public distribution
without security review (no HTTPS, no rate limit on all endpoints,
single-process architecture).

---------------------------------------------------------------
SUPPORT
---------------------------------------------------------------

If something breaks:
  1. Check TESTING.md for the relevant test case
  2. Restart the server (clears in-memory state)
  3. Hard refresh the browser (Ctrl+Shift+R)
  4. Clear localStorage on both clients
  5. Re-read CHANGELOG.md to confirm the feature you're testing
     was actually shipped in the version you're running

Report issues with:
  - Node version (node --version)
  - Browser name + version
  - Exact steps to reproduce
  - Console output from browser dev tools
  - Server console output

---------------------------------------------------------------
AI SYSTEM (v58)  —  LOCALHOST / TERMUX
---------------------------------------------------------------
Run:   node server.js      (Termux: pkg install nodejs, then node server.js)
Open:  http://127.0.0.1:3000   (other devices: the LAN URL printed at boot)
No npm install needed. Node 18+ required.

* Click an AI's name (chess / tic-tac-toe / connect four) -> AI Settings:
  - Name (host/admin can rename)
  - Expertise: Easy / Medium / Hard (OFFLINE engine, no internet needed)
  - Online AI (API): the Gemini API plays the moves AND chats in the room chat.
* If internet/API fails (or drops mid-game) the AI switches back to OFFLINE
  automatically and tells the room. Tap the toggle again to retry online.
* Mod menu (admin) -> "Dual AI": two AIs in one lobby (AI vs AI). The toggle
  is synced with the server: ON = both AIs in, OFF = both removed.
* API key: ai-config.json (server-side only, never sent to browsers) or the
  env var GEMINI_API_KEY. Do NOT share ai-config.json / commit it.
