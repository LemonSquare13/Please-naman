## v58 - AI: clickable AI names, easy/medium/hard offline engines, online Gemini AI + chat, auto offline fallback, Dual AI mod toggle
# Changelog

All notable changes to LOCAL CHESS ARENA.

Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased] — Marble Rush removed, Connect Four added

### Changed (Notifications)
- Redesigned the chat toggle, 🔔 and close buttons with SVG icons (round gold chat button, bell / bell-off, red close). The Notifications window now opens near the top of the screen instead of covering the chat input.
- The 🔔 notification bell now lives only in the chat section (chat header). The floating bell outside the chat was removed, and the notification panel closes together with the chat.

### Added (Mod Menu — Skybound bot controls)
- Bots now appear in the Mod Menu user list with two buttons: **💥 Take Down** (the host client steers the bot into the nearest pipe wall so it visibly crashes: -1 heart, then respawns, or is out at 0 hearts; server force-kills after 5s as a safety net) and **🗑 Remove** (the bot disconnects from the game like a player who left). Bots only — the server rejects these for human players (`admin_action: sky_bot_takedown`, `sky_bot_remove_admin`). The client now also marks any disconnected bird as gone in-game.

### Fixed (Skybound birds / pipes out of sync between players)
- Each client counted its own ticks from when it received "start" and dropped time on slow frames (split-screen, floating window, background tab), so birds and pipes sat at different positions on different screens. Ticks are now driven by the server clock (`serverTime` + `startTimestamp` in `sky_game_start`), so every client runs the same tick at the same moment and catches up after a slow frame. Sync sends are also interval-based now instead of `tick % 4`.

### Fixed (Skybound dead-bird position)
- A bird that died showed at a different height on each player's screen. The owner now sends its exact death position (`birdY` in `sky_died` / `sky_bot_died`), the server relays it in `sky_player_died`, and remote clients snap the dead bird to it.

### Added (Skybound results screen)
- When a Skybound run ends, a results screen shows Team Score, Team MVP, each player's individual score (ranked) and a "Return to Lobby" button.

### Added (Skybound bots)
- Host can add or remove bots in the Skybound lobby with a "−" / "+" control (up to 4 seats total). Bots are auto-ready, simulated by the host client, and never get stats recorded.

### Changed (Emotes)
- Emote picker is now a hold-and-slide fan (pamaypay): press & hold the emoji button, slide onto an emoji, release to send. Quick tap keeps the fan open for tap-to-send.

### Removed
- **Marble Rush** (3D game): `public/games/marblerush/`, its lobby card, `#mrRoot` markup, CSS/JS includes, the `marblerush` branch in `app-events.js`, and the `tools/` setup/check scripts.

### Fixed (Flappy / Skybound admin tools)
- **Allow 1 Player Start** now works: the flag is stored on the room (works before the lobby is opened, survives re-creating the lobby), is sent to clients, and the lobby Start button is enabled for a solo host when ON. The Mod Menu toggle now syncs with the real server state.
- **Test Score** bonuses are no longer clamped away by later client syncs.
- **Remove Password** added to the Mod Menu user lists (`admin_action: remove_password`, `Auth.clearPassword`). The admin account is protected.

### Added
- **Connect Four** as a full room game (same flow as Chess / Tic-Tac-Toe): create or join a room, Red / Yellow seats, spectators, host-controlled AI Bot, restart, undo, resign, draw offers, admin force-win.
- `game-logic/connect4-core.js` (rules, win detection, negamax AI with alpha-beta, depth 6) and `c4_move` handler.
- `public/games/connect4/` (renderer + styles), `#view-c4` room view, "Connect Four" lobby filter, profile stats row.
- Per-user `connect4` stats (auto-added to existing users on load).

---

## [57.0.0] — Phase 8 (Final Testing & Documentation)

### Added
- **`TESTING.md`**: comprehensive test suite with 126 test cases across 18 sections, cross-referenced against every bug and feature from Phases 1–7.
- **Bug Fix Verification Index**: quick-reference table mapping each original ticket bug to the test that verifies it.
- **Feature Verification Index**: same for all 16 features.
- **Pass/Fail summary template** and **Sign-off block** for deployment gating.

### Changed
- **`CHANGELOG.md`** consolidated across all 8 phases.
- **`README.txt`** finalized with complete feature list, admin rotation instructions, and known limitations.

### Notes
- No game code changes in Phase 8.
- All prior phases remain verified.

---

## [56.0.0] — Phase 7 (Features I + K + L + N + O)

### Added
- **Feature I — Guest Mode**: ephemeral `Guest N` accounts. Spectator-only. Cannot chat, emote, create rooms, or take seats. Sessions cleared on reload/disconnect.
- **Feature K — Move Quality Badges**: `!!` (check/checkmate) and `?!` (hanging material) badges appended to move notation label with color-coded backgrounds.
- **Feature L — PWA**: `manifest.json` + `icon.svg` make the app installable on desktop and mobile home screens.
- **Feature N — Board Themes**: `classic`, `midnight`, `wood`. Persisted in localStorage. Cycle button in room header + dropdown in Settings.
- **Feature O — Spectator Reactions**: 4-emote bar for spectators only. 3-second per-user throttle. Hidden for seated players and guests.

### Changed
- `handlers-auth.js`: added `guest_login` handler; blocked `chat` / `chat_typing` / `send_emote` for guests.
- `handlers-game.js`: added `evaluateMoveQuality()` heuristic.
- `handlers-room.js`: blocked `create_room` / seat-taking for guests.
- `app-core.js`: propagated `isGuest` flag through login flow; added `applyGuestMode()` helper.
- `app-render.js`: quality badge rendering in `renderBoard`; spectator reaction bar visibility in `renderChessRoom` / `renderTTTRoom`; guest profile lookup guard.
- `app-events.js`: guest login button; theme toggle handlers; spectator reaction handler with throttle.
- `app-init.js`: apply theme on boot; skip reconnect for guests.
- `selection-settings.js`: theme get/set/cycle helpers.
- `base.css` + `room.css`: guest UI hiding, quality badge colors, theme overrides, reaction bar styles.

### Fixed
- Verified all Phase 1–6 features continue working with guest mode active.

---

## [55.0.0] — Phase 6 (Features B + H + J + P)

### Added
- **Feature B — Sound Effects**: Web Audio API oscillator-based sounds for move, capture, check, chat, win, lose, error, promotion, notify. No external files. Settings toggle persisted in localStorage.
- **Feature H — Invite Codes**: 6-character room codes (skips I/O/0/1). Shown in room header with copy-to-clipboard button. "🔑 Join by Code" button in lobby. `find_room_by_code` message type with rate limiting.
- **Feature J — Draw Offer Timeout**: unresponded draw offers auto-expire after 30 seconds. New `draw_timeout` server→client message.
- **Feature P — Undo Shows Move**: `undo_request` notification now includes the actual move string ("Alice wants to undo e2-e4").

### Changed
- `core.js`: added `generateRoomCode()`, `clearDrawOffer()`, `drawRequestedAt` + `drawTimeoutId` fields, `find_room_by_code` rate rule.
- `handlers-room.js`: `create_room` assigns `inviteCode`; new `find_room_by_code` handler.
- `handlers-game.js`: `offer_draw` schedules 30s timeout; `respond_draw` / `reset_game` / `resign` / checkmate / stalemate all call `clearDrawOffer()`; `request_undo` includes `moveStr`; `move` tracks `wasCapture` + `wasPromotion` on `lastMove`.
- `handlers-admin.js`: `force_win` calls `clearDrawOffer()`.
- `index.html`: sound toggle in settings, invite code badge in both room views, join-by-code button.
- `app-core.js`: new message handlers for `room_found`, `draw_timeout`; chat/error sound hooks.
- `app-render.js`: sound feedback in `renderChessRoom`, winner sound in `maybeShowWinnerBanner`, invite code display in `updateRoomUI`.
- `app-events.js`: sound toggle wiring, invite code copy button, join-by-code button.

### Added Files
- `public/js/sound.js` (new)

---

## [54.0.0] — Phase 5 (Features D + G + M)

### Added
- **Feature D — Move Notation Label**: algebraic notation ("e2-e4", "Nxf3", "O-O") fades in over the destination square for 2 seconds on every move.
- **Feature G — Typing Indicator**: "Alice is typing..." bar above chat input. Client sends `chat_typing` throttled to once per 2 seconds. Server broadcasts to room members only. Auto-clears 2.5s after last keystroke.
- **Feature M — Activity Log Pagination + CSV Export**: 20 entries per page. Date range filter (1h, 24h, 7d, all time). CSV export with UTF-8 BOM for Excel compatibility.

### Changed
- `core.js`: added `chat_typing` rate rule.
- `handlers-auth.js`: new `chat_typing` handler (room-only broadcast).
- `room.css`: move notation label styles.
- `chat-emote.css`: typing indicator styles.
- `overlays.css`: pagination styles.
- `index.html`: pagination controls, typing indicator, date filter, CSV export button.
- `app-core.js`: typing users + timeouts tracking, `activityLogPage` + `activityLogDateFilter` state.
- `app-render.js`: notation label in `renderBoard`, pagination + date filter in `renderActivityLogs`, `exportActivityLogsCSV()`.
- `app-events.js`: typing ping on keydown, pagination button handlers, date filter, CSV export.

---

## [53.0.0] — Phase 4 (Features A + C + E + F)

### Added
- **Feature A — Promotion Picker Modal**: replaces `prompt()` with a styled 4-button modal (♕ ♖ ♗ ♘). Backdrop click defaults to Queen.
- **Feature C — Board Drag-and-Drop**: mouse + touch drag support with floating ghost piece. Click-to-move remains as fallback. Drag detection threshold of 4px.
- **Feature E — Board Flip Toggle**: ⇅ button at bottom-right of board. Cycles auto/flipped/normal. Persisted in localStorage via `lca_board_flip`.
- **Feature F — Reconnect Banner**: fixed top bar. Red "⚠️ Reconnecting..." while disconnected, green "✅ Reconnected" for 1.5s on reconnect.

### Changed
- `index.html`: promotion modal, flip button, reconnect banner, `?v=53` cache-busting.
- `room.css`: drag ghost, flip button styles.
- `overlays.css`: promotion modal, reconnect banner styles.
- `app-core.js`: `boardFlipMode` state, `promotionResolver`, `reconnectBanner` cache, `hadDisconnect` tracking.
- `app-render.js`: `shouldBoardFlip()` helper, `startPieceDrag()`, quality-aware `renderBoard`.
- `app-events.js`: promotion modal wiring, flip handler, board click respects `promotionResolver`.

---

## [52.0.0] — Phase 3 (Medium bugs 16–22)

### Fixed
- **BUG 16**: Default admin password triggers a system toast on login until changed. `mustChangePassword` flag added to `users.json` schema; cleared on password rotation.
- **BUG 17**: Per-socket rate limiter: `chat` (3/500ms), `send_emote` (2/1s), `move` / `ttt_move` (3/100ms), `select_square` (5/100ms). Warning toast sent at most once per window. Cleared on disconnect.
- **BUG 18**: Disconnect broadcast suppressed when another socket for the same user is still connected. `activeSessions` still cleared for the disconnecting socket only.
- **BUG 19**: `getRoomDetails(roomId, viewerName)` filters `legalMoves` — only sent to the current-turn player. Spectators and off-turn players see empty array.
- **BUG 20**: Draw stats require both seats filled before recording.
- **BUG 21**: `leaveRoom` broadcasts a room-scoped system toast when a player leaves mid-game.
- **BUG 22**: `get_user_profile` allows any logged-in user to view another's public profile. Sensitive fields (`hasPassword`, full `gameHistory`) hidden for non-admin non-self viewers. `populateUserProfile` hides admin-only UI controls when not admin.

### Changed
- `core.js`: rate-limit infrastructure; `broadcastRoomState` now broadcasts per-recipient (viewer-filtered legalMoves).
- `handlers-auth.js`, `handlers-room.js`: pass viewer name to `getRoomDetails` on all `joined_room` / `select_square` sends.
- `auth.js`: `mustChangePassword` handling.
- `app-render.js`: hide admin controls in profile for non-admin; new `renderBoard` uses filtered `legalMoves`.
- `app-events.js`: clickable player names in room → opens profile; lock toggle waits for `user_lock_confirmed`.

---

## [51.0.0] — Phase 2 (Cleanup & Finalization)

### Added
- `package.json` (v51.0.0, no dependencies, Node ≥18)
- `.gitignore` (excludes runtime files, `_archive/`, node_modules)
- `.nvmrc` (Node 18)
- `CHANGELOG.md`
- `_archive/README.md` with legacy file mapping
- JSDoc for all exported functions across `auth.js`, `chess.js`, `activity-log.js`, `ws-server.js`, `game-logic/*`

### Changed
- `server.js`: expanded MIME types (`.json`, `.svg`, `.woff2`, `.ico`, `.png`, `.jpg`, `.webmanifest`, `.map`). Startup warnings if `admin`/`admin` or `admin` master key still active.
- `index.html`: cache-busting bumped from `?v=50` to `?v=51` on every asset.
- `users.json`: sanitized to ship with only the default `admin` account.

### Removed
- Legacy files moved to `_archive/`:
  - `public/js/app.js` (pre-split monolith)
  - `public/style.css`
  - `public/style(Copy).css`
  - `public/emote-system.css`
  - `public/emote-animations.css`
  - `public/mod-menu.css`

---

## [50.0.0] — Phase 1 (Critical bugs 1–15)

### Fixed
- **BUG 1 & 15**: Reconnect after rename / master_login / force_login no longer wipes stored password. Server echoes real current password in `login_success`.
- **BUG 2**: Logout no longer triggers "Server disconnected" toast by calling `safeSend` after `socket.close()`.
- **BUG 3**: Rename re-keys `activeSessions` (`Auth.moveSession`) and updates all room references (`core.updateRoomsForRename`). Renamed users not orphaned in room.
- **BUG 4**: Disconnect starts 30-second reconnect grace. If not reconnected in time, game forfeits to opponent with result recording. New message types `player_disconnected` / `player_reconnected`.
- **BUG 5**: Admin mod button appears in lobby (not only in-room). Lobby mode shows global online list with Force Logout buttons. Room-only controls hidden when not in a room.
- **BUG 7**: `create_room` leaves current room first — no double membership.
- **BUG 8**: Malformed chess `move` wrapped in try/catch, responds with error toast instead of crashing.
- **BUG 10**: TTT empty cells in `waiting` state are not clickable client-side.
- **BUG 11**: Activity log shows "Showing 500 of N" truncation footer.
- **BUG 12**: `profileLockToggle` waits for server `user_lock_confirmed` before updating UI.
- **BUG 14**: Force-win clears `room.startTime` + `room.selection`. Client timer only ticks when `gameStatus === 'playing'`.

### Verified (no change)
- **BUG 9**: WebSocket reconnect correctly handles both logged-in and logged-out states.
- **BUG 13**: `@keyframes pulse` defined only once in `room.css`.

---

## [49.0.0 and earlier] — Base build

Pre-Phase-1 state. Chess + Tic-Tac-Toe working. Admin mod menu with in-room controls. Activity log basic. No reconnect grace period, no rate limiting, no profile viewer, no sound/themes/PWA/guest mode/etc.

---

## Version Reference

| Version | Phase | Highlights |
|---------|-------|-----------|
| **57.0.0** | 8 | Final testing (126 test cases) + docs |
| 56.0.0 | 7 | Guest mode, quality badges, PWA, themes, spectator reactions |
| 55.0.0 | 6 | Sound, invite codes, draw timeout, undo shows move |
| 54.0.0 | 5 | Move notation, typing indicator, activity log pagination |
| 53.0.0 | 4 | Promotion modal, drag-drop, board flip, reconnect banner |
| 52.0.0 | 3 | Rate limit, guest room filter, profile viewer, 7 medium bugs |
| 51.0.0 | 2 | JSDoc, package.json, cleanup, MIME types |
| 50.0.0 | 1 | 15 critical bug fixes |
| 49.0.0 | base | Original playable game |
## fix17
- Board flip no longer persisted; resets to player's color on login/refresh/join.
- Chat & emote popups: max 3 visible, scrollable, touch/hover-hold pauses auto-dismiss.
- Notification bell (game + chat header): master switch + per-player mute list.
- Clickable usernames (popups + chat) open profile with Mute/Unmute button.
- "muted" indicator on muted players' messages in chat section.

## Fix 21
- Notification panel opens next to the bell/chat window and is draggable.
- Profile dropdown opens right under the user chip and is draggable.
- Admin "Send as Global Announcement" toggle now visible on PC and phone, in lobby and in rooms.

## UI polish pass
- NEW public/css/polish.css + public/js/polish.js (loaded last in index.html; decoration only, no game-logic changes).
- Animated ambient background (drifting gold/emerald glow, floating chess pieces, chequered floor).
- Login: glass card with rotating gold border, shimmering title, glowing logo.
- Buttons: light sweep + tap ripple. Cards: cursor spotlight + lift. Modals/toasts: spring-in + blur.
- Board: gold frame + glass sheen, lifted selected piece, popping move dots, landing ring on moves, flashing check.
- Tic-Tac-Toe glow marks, glossy Connect Four discs, confetti on victory.
- Respects prefers-reduced-motion. To undo: remove the polish.css link and polish.js script from index.html.

## Flappy Bird visual polish
- flappy-render.js: new sky gradient, glowing sun with rotating rays, parallax hills, 3-layer fluffy clouds, gradient pipes with glossy caps, detailed bird (tilt by velocity, flapping wing, eye shine, two-tone beak), scrolling grass/dirt ground, outlined score. Applies to Solo, Race and Skybound.
- flappybird.css: appended "visual polish pass" block (glass HUD, golden canvas frame + vignette, pop-in GO!, gradient titles, animated Game Over). Respects prefers-reduced-motion.
- Physics, hitboxes and server logic untouched. To undo: restore flappy-render.js and delete the polish block at the end of flappybird.css.

## Admin Data Import / Export
- Settings → Admin Master Settings → 💾 Data Import / Export.
- Export: downloads a .json backup (users, colors, locks, stats, game history, server settings). Toggle controls whether passwords/master keys are included.
- Import: merges into the live list. Existing users are overlaid with the file's data (history is unioned), new users are added, users not in the file are kept. Admin password/master key and admin flag are never overwritten. Accepts backups and raw users.json.
