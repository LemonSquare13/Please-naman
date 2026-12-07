# Local Chess Arena — Testing Checklist

**Version:** 57.0.0
**Phases covered:** 1–8
**Purpose:** Final verification before deployment to production / LAN use.
**Estimated time:** 90–120 minutes for full suite, 15 minutes for smoke test.

---

## Prerequisites

- **Node.js** 18 or later
- **Two browsers** (Chrome + Firefox recommended) OR two devices on same Wi-Fi
- **Clean state:** Before starting, run `rm users.json activity-logs.json` on a copy of the project to start fresh
- **Admin credentials:** `admin` / `admin` (fresh boot) — you'll rotate these as part of the tests
- **LocalStorage:** Clear on both browsers before starting

## Setup

1. `cp -r "local chess" "local chess.test"` (test copy — don't ruin your main install)
2. `cd local chess.test`
3. `node server.js`
4. In Browser A: open `http://127.0.0.1:3000`
5. In Browser B: open the LAN URL printed on boot (e.g. `http://192.168.1.42:3000`)

## Legend

- `[ ]` = Not yet tested
- `[x]` = Pass
- `[✗]` = Fail (file an issue)
- `[~]` = Skip / N/A
- **P**: Priority — **C**=Critical, **H**=High, **M**=Medium, **L**=Low

---

## Section 1 — Environment & Boot (5 tests)

- [ ] **T-ENV-01** — Server boots cleanly
  **P:** C
  **Steps:** Run `node server.js`. Watch the console output.
  **Expected:** Prints banner with version `57.0.0`, port `3000`, at least one LAN URL. Shows ⚠️ warnings about default admin password + master key.

- [ ] **T-ENV-02** — First-boot file creation
  **P:** C
  **Steps:** Delete `users.json` + `activity-logs.json`, run `node server.js`, then log in as admin.
  **Expected:** Both files are re-created. `users.json` contains only `admin`. `activity-logs.json` contains `{ "logs": [...] }`.

- [ ] **T-ENV-03** — Expanded MIME types
  **P:** H
  **Steps:** Open browser dev tools → Network tab → reload.
  **Expected:** `manifest.json` returns `application/manifest+json`, `icon.svg` returns `image/svg+xml`. No 404s on any asset.

- [ ] **T-ENV-04** — Path traversal blocked
  **P:** C
  **Steps:** Visit `http://127.0.0.1:3000/../users.json`.
  **Expected:** HTTP `403 Forbidden`. Server does not leak `/users.json`.

- [ ] **T-ENV-05** — Cache-busting versions match
  **P:** M
  **Steps:** View source on `index.html`.
  **Expected:** All CSS `<link>` tags and `<script>` tags carry `?v=56` (or higher). No mismatched versions.

---

## Section 2 — Login & Accounts (8 tests)

- [ ] **T-AUTH-01** — Register new user
  **P:** C
  **Steps:** Login screen → "+ Add New User" → auto-suggested name appears → click Create.
  **Expected:** Toast "Account created!". User appears in the login user grid within 1 second.

- [ ] **T-AUTH-02** — Login without password
  **P:** C
  **Steps:** Click "Alice" (no password) on login screen.
  **Expected:** Lands in lobby immediately. Profile chip shows "Alice" with "A" avatar.

- [ ] **T-AUTH-03** — Login with password
  **P:** H
  **Steps:** Admin → Settings → set a password "test123". Logout. Reload. Click admin on login screen.
  **Expected:** Password input field appears. Enter "test123" → success. Enter wrong password → "Incorrect password" error toast.

- [ ] **T-AUTH-04** — Passworded reconnect (BUG 1 regression)
  **P:** C
  **Steps:** As admin with password "test123", refresh the page while logged in.
  **Expected:** Reconnects automatically without re-prompting. **Does NOT** force back to login screen.

- [ ] **T-AUTH-05** — Rename self (BUG 3 regression)
  **P:** C
  **Steps:** Log in as "Alice" (passworded). Settings → username "Bob" → Save. Refresh page.
  **Expected:** Reconnects as "Bob" without login prompt. Password still works.

- [ ] **T-AUTH-06** — Rename self mid-game (BUG 3 regression)
  **P:** C
  **Steps:** Alice + Bob in a chess room. Alice renames to "Carol" via Settings. Wait 2s.
  **Expected:** Board still shows Carol as White. Chat still works. Opponent's UI updates name in room header. No "ghost" player.

- [ ] **T-AUTH-07** — Master key override
  **P:** H
  **Steps:** On login screen, double-click "Alice" (passworded account) → master key modal. Enter `admin`.
  **Expected:** Logs in as Alice even with wrong password. Toast "Admin Override: Alice logged in."

- [ ] **T-AUTH-08** — Default password warning (BUG 16 regression)
  **P:** H
  **Steps:** Fresh boot. Log in as admin with default `admin` password.
  **Expected:** Toast appears: "⚠️ You are using the default admin password. Please change it in Settings." Next login after password change → no warning.

---

## Section 3 — Guest Mode (5 tests) — Feature I

- [ ] **T-GST-01** — Guest login
  **P:** H
  **Steps:** Login screen → "👤 Play as Guest" button.
  **Expected:** Enters lobby as "Guest 1". Profile chip shows "(Guest)". Chat toggle, emote button, create room button are ALL hidden.

- [ ] **T-GST-02** — Multiple guests
  **P:** M
  **Steps:** Login as guest from Browser A. Guest from Browser B.
  **Expected:** First guest is "Guest 1", second is "Guest 2". No name collision.

- [ ] **T-GST-03** — Guest cannot play
  **P:** H
  **Steps:** Guest opens a room's Join modal.
  **Expected:** Only "Spectate Only" + Cancel visible. Play-as-White / Play-as-Black buttons are hidden.

- [ ] **T-GST-04** — Guest cannot chat
  **P:** H
  **Steps:** Guest in a room (as spectator). Try to send a chat via browser dev tools `safeSend({type:'chat', text:'hi'})`.
  **Expected:** Error toast "Guests cannot chat. Create an account to join the conversation."

- [ ] **T-GST-05** — Guest session is ephemeral
  **P:** H
  **Steps:** Login as guest, then refresh browser.
  **Expected:** Kicked to login screen (guest not saved to localStorage).

---

## Section 4 — Lobby (5 tests)

- [ ] **T-LBY-01** — Create room via card
  **P:** C
  **Steps:** "+ Create Room" → name "Test Room" → click Chess card.
  **Expected:** Enters room. Room appears in lobby list within 1s for other users.

- [ ] **T-LBY-02** — Filter by game type
  **P:** H
  **Steps:** Create one chess room and one TTT room. Click "Chess" filter.
  **Expected:** Only chess rooms shown. Click "All Games" → both shown.

- [ ] **T-LBY-03** — Delete room as host
  **P:** H
  **Steps:** Create a room. Return to lobby. Hover over your room card → click 🗑️.
  **Expected:** Room removed from list immediately. Server logs "host deleted room".

- [ ] **T-LBY-04** — Delete room as non-host
  **P:** M
  **Steps:** Log in as second user. Try to delete first user's room (via dev tools if UI hides the button).
  **Expected:** Error toast "Only the host or admin can delete this room."

- [ ] **T-LBY-05** — Refresh users button
  **P:** M
  **Steps:** Click ↻ refresh button on login screen.
  **Expected:** Button spins ~500ms, user list re-fetches, button stops spinning.

---

## Section 5 — Rooms & Invite Codes (8 tests) — Feature H

- [ ] **T-ROM-01** — Room code visible
  **P:** H
  **Steps:** Create a room. Look at room header.
  **Expected:** "Code: ABC123" (6 chars) appears below room title, with 📋 copy button.

- [ ] **T-ROM-02** — Copy code to clipboard
  **P:** H
  **Steps:** Click 📋.
  **Expected:** Toast "Code copied!". Paste in a text field → verify code matches.

- [ ] **T-ROM-03** — Join by code
  **P:** C
  **Steps:** Browser B → "🔑 Join by Code" → enter code from Browser A.
  **Expected:** Join color modal opens. Choose Black → enter room.

- [ ] **T-ROM-04** — Join by invalid code
  **P:** M
  **Steps:** Enter "ZZZZZZ" (no such room).
  **Expected:** Toast "No room found with that code." No modal opens.

- [ ] **T-ROM-05** — Same user rejoins their own room via code
  **P:** L
  **Steps:** Type in your own room's code from the lobby you're not in.
  **Expected:** Join modal opens normally. Server handles "already in room" gracefully.

- [ ] **T-ROM-06** — Leave room
  **P:** C
  **Steps:** In a room, click "Leave".
  **Expected:** Returns to lobby. Room removed if it was empty. Opponent sees "X left the game."

- [ ] **T-ROM-07** — Host leaves mid-game
  **P:** H
  **Steps:** Alice (host) + Bob in-game. Alice leaves. Wait 2s.
  **Expected:** Bob sees "Alice left the game. Waiting for a new player or restart." Board stops. Host auto-reassigned to Bob.

- [ ] **T-ROM-08** — Reconnect to room (BUG 4)
  **P:** C
  **Steps:** Alice + Bob in-game. Alice refreshes tab.
  **Expected:** Alice reconnects automatically → back in same room → game resumes. Bob sees "Alice reconnected."

---

## Section 6 — Chess Gameplay (18 tests)

- [ ] **T-CHS-01** — Basic move
  **P:** C
  **Steps:** White plays e2-e4 (click or drag).
  **Expected:** Piece animates to e4. Move history shows "e2-e4". Turn indicator switches to "Turn: Black".

- [ ] **T-CHS-02** — Legal move highlighting
  **P:** H
  **Steps:** Click the white knight g1.
  **Expected:** Highlighted squares (f3, h3, e2-ish dot indicators). Correct legal moves only.

- [ ] **T-CHS-03** — Illegal move rejected
  **P:** H
  **Steps:** Try to move white rook sideways through pawns.
  **Expected:** Move rejected client-side (deselects). No server call made.

- [ ] **T-CHS-04** — Castling kingside
  **P:** H
  **Steps:** Clear f1 and g1, then play O-O (e1-g1).
  **Expected:** King moves e1→g1, rook h1→f1. Move history "O-O".

- [ ] **T-CHS-05** — Castling queenside
  **P:** H
  **Steps:** Clear b1, c1, d1, then play O-O-O (e1-c1).
  **Expected:** King e1→c1, rook a1→d1. Move history "O-O-O".

- [ ] **T-CHS-06** — En passant
  **P:** M
  **Steps:** White e2-e4. Black e7-e5. White plays e4-e5. Black plays d7-d5. White plays e5xd6 (en passant).
  **Expected:** White pawn captures black pawn that just moved to d5. Black pawn on d5 disappears.

- [ ] **T-CHS-07** — Pawn promotion modal (BUG Feature A regression)
  **P:** C
  **Steps:** Get a white pawn to e7, then play e7-e8.
  **Expected:** Modal appears with ♕ ♖ ♗ ♘ options. Click ♖ → pawn becomes rook. Notation "e8=R".

- [ ] **T-CHS-08** — Promotion via backdrop click defaults to Queen
  **P:** M
  **Steps:** Get a pawn to promotion, then click outside the modal.
  **Expected:** Promotes to Queen (matches old prompt() fallback behavior).

- [ ] **T-CHS-09** — Check detection
  **P:** C
  **Steps:** Move a piece to directly attack opponent's king.
  **Expected:** King square turns red, notation label shows "Qh5 !!" with green badge. Both clients see the highlight.

- [ ] **T-CHS-10** — Checkmate ends game
  **P:** C
  **Steps:** Execute scholar's mate (or any mate).
  **Expected:** Winner banner appears. Timer stops. Winner text "X is the Winner!". Move notation has "!!" badge.

- [ ] **T-CHS-11** — Stalemate
  **P:** M
  **Steps:** Set up a classic stalemate position, play the final move.
  **Expected:** Game ends "Draw". No winner banner (or shows "It's a Draw!").

- [ ] **T-CHS-12** — Draw offer accepted
  **P:** C
  **Steps:** White → "Offer Draw". Black → Accept.
  **Expected:** Both clients show "It's a Draw!". Both stats recorded as draw.

- [ ] **T-CHS-13** — Draw offer declined
  **P:** M
  **Steps:** White → "Offer Draw". Black → Decline.
  **Expected:** White sees "Draw declined" toast. Game continues.

- [ ] **T-CHS-14** — Draw offer auto-expires (BUG J regression)
  **P:** H
  **Steps:** White → "Offer Draw". Wait 35 seconds without responding.
  **Expected:** After ~30s, both see "Draw offer from White expired." Modal closes.

- [ ] **T-CHS-15** — Resign
  **P:** H
  **Steps:** In-game, click "Resign".
  **Expected:** Game ends. Opponent wins. Both see the winner banner.

- [ ] **T-CHS-16** — Undo request shows move (BUG P regression)
  **P:** H
  **Steps:** White plays e2-e4. White clicks "Undo".
  **Expected:** Black sees notification: "White wants to undo e2-e4." (includes the actual move).

- [ ] **T-CHS-17** — Piece drag-and-drop (BUG Feature C regression)
  **P:** H
  **Steps:** Click and drag a piece to a legal square.
  **Expected:** Ghost piece follows cursor. Release → move plays. No ghost stuck on screen.

- [ ] **T-CHS-18** — Board flip button (BUG Feature E regression)
  **P:** M
  **Steps:** Click ⇅ button. Refresh page.
  **Expected:** Board flips immediately. Flip state persists across reload.

---

## Section 7 — Tic-Tac-Toe (8 tests)

- [ ] **T-TTT-01** — Basic move
  **P:** C
  **Steps:** X plays top-left cell.
  **Expected:** "X" appears in blue. Turn switches to O.

- [ ] **T-TTT-02** — Turn enforcement
  **P:** H
  **Steps:** Try to play on opponent's turn.
  **Expected:** Click blocked (no `.playable` class → no listener). No server call.

- [ ] **T-TTT-03** — Cannot play occupied cell
  **P:** H
  **Steps:** Click a cell that already has X or O.
  **Expected:** No action. Cursor shows not-allowed.

- [ ] **T-TTT-04** — Win detection
  **P:** C
  **Steps:** X plays row 1 across.
  **Expected:** Winning cells flash green. Status "Game Over: X wins!". Winner banner.

- [ ] **T-TTT-05** — Draw
  **P:** H
  **Steps:** Play a draw (all cells filled, no three-in-row).
  **Expected:** Status "Game Over: Draw". Winner banner "It's a Draw!".

- [ ] **T-TTT-06** — Waiting state (BUG 10 regression)
  **P:** H
  **Steps:** Create TTT room alone. Hover over empty cells.
  **Expected:** Tooltip "Waiting for opponent...". Clicks are no-ops.

- [ ] **T-TTT-07** — Undo works
  **P:** M
  **Steps:** Host clicks "Undo" after a move.
  **Expected:** Last move cleared. Turn resets correctly.

- [ ] **T-TTT-08** — Restart works
  **P:** M
  **Steps:** Host clicks "Restart".
  **Expected:** Board clears. Turn = X. Player names remain.

---

## Section 8 — Chat & Emotes (10 tests)

- [ ] **T-CHT-01** — Send chat
  **P:** C
  **Steps:** Alice sends "Hello" in a room.
  **Expected:** Bob sees "Hello" in chat drawer + popup notification. Both see it in the message list.

- [ ] **T-CHT-02** — Chat popup position
  **P:** L
  **Steps:** Send multiple chats.
  **Expected:** Popups stack at top-center. Each auto-dismisses after ~4s.

- [ ] **T-CHT-03** — Chat injection blocked (XSS)
  **P:** C
  **Steps:** Send `<script>alert(1)</script>`.
  **Expected:** Displays as literal text. No alert popup. HTML escaped.

- [ ] **T-CHT-04** — Rate limit (BUG 17 regression)
  **P:** H
  **Steps:** Send 10 messages in < 1 second via dev tools.
  **Expected:** First 3 pass, subsequent ones dropped. Toast "⚠️ Slow down! Too many chat messages." appears once.

- [ ] **T-CHT-05** — Typing indicator (BUG G regression)
  **P:** H
  **Steps:** Alice starts typing in chat input (don't send).
  **Expected:** Bob sees "Alice is typing..." above chat input within 1s. Disappears 2.5s after Alice stops typing.

- [ ] **T-CHT-06** — Two users typing
  **P:** M
  **Steps:** Both Alice and Bob type simultaneously.
  **Expected:** Bob sees "Alice is typing..." and Alice sees "Bob is typing...". Neither sees their own.

- [ ] **T-CHT-07** — Emote send
  **P:** H
  **Steps:** Click 😀 bottom-left → click 😂 emote.
  **Expected:** Emote popup shows "sender 😂" on right side. Both clients see it. Chat log records it.

- [ ] **T-CHT-08** — Emote drag-and-drop
  **P:** M
  **Steps:** Drag an emote out of the menu.
  **Expected:** Ghost emote follows cursor. On drop, emote is sent. Menu closes.

- [ ] **T-CHT-09** — Global chat (admin only)
  **P:** H
  **Steps:** Admin in a room with chat open. Check "Send as Global Announcement" checkbox. Send "Meeting in 5 min".
  **Expected:** All users (even outside the room) see "📢 GLOBAL: Meeting in 5 min" toast.

- [ ] **T-CHT-10** — Unread badge
  **P:** M
  **Steps:** Chat drawer closed. Bob sends 3 messages.
  **Expected:** Chat toggle button shows red badge "3". Opening drawer clears it.

---

## Section 9 — Spectator Features (4 tests) — Feature O

- [ ] **T-SPC-01** — Spectator reaction bar visible
  **P:** H
  **Steps:** Join a room as spectator (not seated).
  **Expected:** Reaction bar appears at bottom-center with 4 emote buttons (😂 😝 😍 😲).

- [ ] **T-SPC-02** — Reaction button sends emote
  **P:** H
  **Steps:** Spectator clicks 😂.
  **Expected:** All room members see the emote popup + chat message.

- [ ] **T-SPC-03** — Reaction rate limit (3s)
  **P:** M
  **Steps:** Click reaction twice in < 3 seconds.
  **Expected:** First passes. Second shows "Wait a moment before reacting again."

- [ ] **T-SPC-04** — Seated players don't see reaction bar
  **P:** H
  **Steps:** Player in a game (not spectator).
  **Expected:** No reaction bar. Uses normal emote menu instead.

---

## Section 10 — Admin: Mod Menu (12 tests) — Phase 1–3

- [ ] **T-MOD-01** — Mod button visible only to admin
  **P:** C
  **Steps:** Log in as non-admin user. Look at top-right.
  **Expected:** No 🛠️ floating button. Non-admin CSS hides it via `body:not(.is-admin)`.

- [ ] **T-MOD-02** — Mod button visible in lobby (BUG 5 regression)
  **P:** H
  **Steps:** Admin in lobby (not in a room).
  **Expected:** 🛠️ button visible. Clicking opens mod menu with user list + Force Logout buttons.

- [ ] **T-MOD-03** — Mod button visible in room
  **P:** H
  **Steps:** Admin in a chess room.
  **Expected:** 🛠️ button visible. Click opens menu with all in-room controls.

- [ ] **T-MOD-04** — Draggable mod window
  **P:** M
  **Steps:** Drag the mod menu header.
  **Expected:** Window follows cursor. Stays in-bounds.

- [ ] **T-MOD-05** — Kick user (in-room)
  **P:** H
  **Steps:** Admin in a room → click "Kick" next to Bob's name.
  **Expected:** Confirmation modal. Confirm → Bob kicked to lobby. Bob sees "You were kicked by admin."

- [ ] **T-MOD-06** — Force win White
  **P:** H
  **Steps:** In a live chess game → Force Win White.
  **Expected:** Game ends immediately. White wins. Timer stops. Notation cleared.

- [ ] **T-MOD-07** — Force win Black
  **P:** H
  **Steps:** Same as above with Black.
  **Expected:** Black wins.

- [ ] **T-MOD-08** — Force win outside room (BUG 5 regression)
  **P:** M
  **Steps:** Admin in lobby, tries to call force_win from dev tools.
  **Expected:** Silently ignored (no roomId). No error to user. No state corruption.

- [ ] **T-MOD-09** — Admin undo
  **P:** H
  **Steps:** Play 5 moves, click "Admin Undo Move".
  **Expected:** Last move undone. Both clients see updated board.

- [ ] **T-MOD-10** — Selector indicators toggle
  **P:** M
  **Steps:** Click the White (Blue) indicator toggle to OFF.
  **Expected:** Server broadcasts to both clients. Blue selection highlights disappear for White's selections.

- [ ] **T-MOD-11** — Developer "Remove Admin Password" toggle
  **P:** L
  **Steps:** Toggle ON. Log out. Log back in as admin without password.
  **Expected:** Login succeeds without password (bypass active). Restart server → toggle resets to OFF.

- [ ] **T-MOD-12** — Admin restart button
  **P:** H
  **Steps:** In-game, click "Restart Game".
  **Expected:** Game resets. Both clients see fresh board. Timer resets to 00:00.

---

## Section 11 — Admin: User Management (8 tests) — BUG 22, Phase 3

- [ ] **T-USR-01** — User list loads
  **P:** H
  **Steps:** Admin → Settings → User Management toggle → expand.
  **Expected:** Full user list appears. Each row shows avatar, name, online/offline dot, activity.

- [ ] **T-USR-02** — Click user to open profile
  **P:** H
  **Steps:** Click a user row.
  **Expected:** Profile modal opens with full details: name, stats, game history, admin controls.

- [ ] **T-USR-03** — Non-admin cannot see admin controls (BUG 22 regression)
  **P:** H
  **Steps:** As non-admin Bob, click on Alice's name in the room.
  **Expected:** Profile opens WITHOUT lock toggle, rename, password reset, or delete buttons. Only stats visible.

- [ ] **T-USR-04** — Admin rename user
  **P:** H
  **Steps:** Admin → click Alice → Change Name → "Carol" → Save.
  **Expected:** User renamed everywhere. Session preserved. Activity log entry created. Room references updated.

- [ ] **T-USR-05** — Admin reset user password
  **P:** H
  **Steps:** Admin → click Alice → Change Password → "newpass123".
  **Expected:** Alice can log in with new password. Old password rejected.

- [ ] **T-USR-06** — Admin lock user (BUG 12 regression)
  **P:** M
  **Steps:** Admin → click Alice → Lock User toggle ON.
  **Expected:** UI updates only after server confirms. Next login attempt by Alice requires admin approval.

- [ ] **T-USR-07** — Admin delete user
  **P:** H
  **Steps:** Admin → click Alice → Delete Account → Confirm.
  **Expected:** User removed. If Alice was online, she's kicked to login screen with "Session ended" toast.

- [ ] **T-USR-08** — Cannot delete admin
  **P:** H
  **Steps:** Try to delete admin (via profile or dev tools).
  **Expected:** Error "Cannot delete admin."

---

## Section 12 — Admin: Activity Log (8 tests) — BUG 11, Feature M

- [ ] **T-ACT-01** — Log button visible only to admin
  **P:** H
  **Steps:** Log in as non-admin.
  **Expected:** LOG button in topbar is hidden.

- [ ] **T-ACT-02** — Open activity log
  **P:** H
  **Steps:** Admin clicks LOG button.
  **Expected:** Modal opens. Shows list of recent logs (5–20 entries from prior test actions).

- [ ] **T-ACT-03** — Pagination controls
  **P:** H
  **Steps:** Check "Page 1 of N" text. Click "Next →".
  **Expected:** Page 2 loads. "Prev" button becomes enabled. Prev on page 1 is disabled.

- [ ] **T-ACT-04** — Search filter
  **P:** M
  **Steps:** Type "admin" in search box.
  **Expected:** Filtered to entries mentioning "admin". Page resets to 1.

- [ ] **T-ACT-05** — Category filter
  **P:** M
  **Steps:** Select "admin" category.
  **Expected:** Only admin-category entries shown.

- [ ] **T-ACT-06** — Date filter
  **P:** M
  **Steps:** Select "Last hour".
  **Expected:** Only entries from last 60 minutes shown.

- [ ] **T-ACT-07** — CSV export (Feature M)
  **P:** H
  **Steps:** Click "⬇ CSV".
  **Expected:** File downloads as `activity-logs-YYYY-MM-DD.csv`. Opens cleanly in Excel (with UTF-8 BOM). Contains: Timestamp, Category, User, Description.

- [ ] **T-ACT-08** — Truncation hint (BUG 11 regression)
  **P:** L
  **Steps:** Create 600+ log entries (or set a filter that would match > 500).
  **Expected:** "Showing 500 of N. Refine filters to narrow results." footer visible (only if implemented — else skip).

---

## Section 13 — Reconnection & Resilience (5 tests)

- [ ] **T-RCN-01** — Auto-reconnect (BUG F regression)
  **P:** C
  **Steps:** Kill `node server.js`. Wait 5s. Restart.
  **Expected:** Red banner "⚠️ Reconnecting..." appears. When server comes back: green "✅ Reconnected" for 1.5s. State restored automatically.

- [ ] **T-RCN-02** — Reconnect mid-game preserves room (BUG 4 regression)
  **P:** C
  **Steps:** Playing chess. Close tab. Reopen.
  **Expected:** Back in room. Opponent sees "X reconnected." Board state intact. Timer keeps ticking.

- [ ] **T-RCN-03** — 30s forfeit on disconnect (BUG 4 regression)
  **P:** H
  **Steps:** Alice + Bob in-game. Alice closes browser. Do NOT reopen.
  **Expected:** Bob sees "Alice disconnected. Waiting 30s..." After 30s, Alice forfeits. Bob wins.

- [ ] **T-RCN-04** — Two-tab no false disconnect (BUG 18 regression)
  **P:** H
  **Steps:** Open Alice in two tabs. Close one.
  **Expected:** Other users do NOT see "Alice disconnected." Alice remains online.

- [ ] **T-RCN-05** — Rate limit cleared on disconnect (BUG 17 regression)
  **P:** L
  **Steps:** Spam chat. Disconnect. Reconnect. Send chat.
  **Expected:** Chat sends normally — no carried-over rate limit.

---

## Section 14 — Sound Effects (4 tests) — Feature B

- [ ] **T-SND-01** — Move sound
  **P:** H
  **Steps:** Play a chess move.
  **Expected:** Soft click sound (~440Hz). Different tone for capture.

- [ ] **T-SND-02** — Chat ping
  **P:** M
  **Steps:** Receive a chat message (not your own).
  **Expected:** Single high beep.

- [ ] **T-SND-03** — Win/lose fanfare
  **P:** H
  **Steps:** Win a game. Then lose a game.
  **Expected:** Victory fanfare on win. Descending tones on lose. Different for draw.

- [ ] **T-SND-04** — Sound toggle
  **P:** H
  **Steps:** Settings → Sound toggle OFF. Play a move.
  **Expected:** Silent. Reload page → still silent (persisted via localStorage).

---

## Section 15 — Board Themes (3 tests) — Feature N

- [ ] **T-THM-01** — Cycle themes
  **P:** H
  **Steps:** Click theme button in room header 3 times.
  **Expected:** Classic → Midnight → Wood → Classic. Board colors change each time.

- [ ] **T-THM-02** — Theme persists
  **P:** H
  **Steps:** Set theme to Midnight. Reload page.
  **Expected:** Still Midnight after reload (persisted in `localStorage`).

- [ ] **T-THM-03** — Theme via settings
  **P:** M
  **Steps:** Settings → Board Theme dropdown → select Wood.
  **Expected:** Board updates immediately. Also persists.

---

## Section 16 — PWA (3 tests) — Feature L

- [ ] **T-PWA-01** — Manifest loads
  **P:** H
  **Steps:** Open Chrome dev tools → Application → Manifest.
  **Expected:** Manifest parsed. Name "Local Chess Arena". Icon shows ♟. `start_url` = "/". `display` = "standalone".

- [ ] **T-PWA-02** — Installable
  **P:** H
  **Steps:** Chrome desktop → address bar shows install icon → click install.
  **Expected:** App installs. Opens in standalone window (no address bar) with ♟ icon.

- [ ] **T-PWA-03** — iOS home screen
  **P:** M
  **Steps:** Safari iOS → Share → Add to Home Screen.
  **Expected:** Icon appears on home screen with ♟ design. Launch shows standalone.

---

## Section 17 — Mobile & Responsive (5 tests)

- [ ] **T-MOB-01** — 375px viewport usable
  **P:** C
  **Steps:** DevTools → 375×667 (iPhone SE).
  **Expected:** All buttons tap-able. No horizontal scroll. Board fills width.

- [ ] **T-MOB-02** — Touch drag (Feature C)
  **P:** H
  **Steps:** On phone, drag a piece by touching it.
  **Expected:** Ghost follows finger. Release on target square → move plays.

- [ ] **T-MOB-03** — Touch tap still works
  **P:** H
  **Steps:** Tap a piece, then tap target square.
  **Expected:** Move plays (click fallback still works when no drag).

- [ ] **T-MOB-04** — Modals scroll
  **P:** M
  **Steps:** Open Settings on small screen. Scroll.
  **Expected:** Modal is scrollable. Close/Save buttons reachable.

- [ ] **T-MOB-05** — Keyboard not blocking chat
  **P:** M
  **Steps:** Open chat on phone, tap input.
  **Expected:** Keyboard appears. Chat input visible above keyboard. Can type and send.

---

## Section 18 — Security (5 tests)

- [ ] **T-SEC-01** — Path traversal blocked
  **P:** C
  **Steps:** Visit `http://127.0.0.1:3000/../users.json`.
  **Expected:** 403 Forbidden. No file leakage.

- [ ] **T-SEC-02** — XSS in chat blocked
  **P:** C
  **Steps:** Send `<img src=x onerror=alert(1)>` in chat.
  **Expected:** Displayed as literal text. No alert.

- [ ] **T-SEC-03** — XSS in username blocked
  **P:** C
  **Steps:** Register user with name `<script>alert(1)</script>`. (Should be rejected by regex.)
  **Expected:** Registration fails with "Invalid username."

- [ ] **T-SEC-04** — Admin-only actions rejected for non-admin
  **P:** C
  **Steps:** As non-admin, try `safeSend({type:'admin_action', action:'delete_user', targetUser:'bob'})` via dev tools.
  **Expected:** Error "Admin only." User not deleted.

- [ ] **T-SEC-05** — Password not leaked in user list
  **P:** C
  **Steps:** Inspect `/get_users` response from non-admin.
  **Expected:** `hasPassword` boolean only. Actual password NOT included in any response.

---

## Known Limitations

These are NOT tested as failures — documented as known:

- **HTTPS/WSS:** Server runs plain HTTP by default. LAN-only. Do not expose to internet without a reverse proxy.
- **No service worker:** PWA manifest exists but offline mode is not implemented.
- **Move quality heuristic is simple:** Only catches obvious blunders (`!!` = check; `?!` = hanging material). Doesn't evaluate positional play.
- **Guest stats:** Guest games are not recorded to `users.json`.
- **Chat rate limit:** 3 messages per 500ms. Not configurable without code change.
- **Board flip 'auto' mode:** Flips for black by default. If both players flip, both see flipped view.

---

## Pass/Fail Summary

Fill in after running all tests:

| Section | Total | Pass | Fail | Skip |
|---------|-------|------|------|------|
| 1 — Environment & Boot | 5 |   |   |   |
| 2 — Login & Accounts | 8 |   |   |   |
| 3 — Guest Mode | 5 |   |   |   |
| 4 — Lobby | 5 |   |   |   |
| 5 — Rooms & Invite Codes | 8 |   |   |   |
| 6 — Chess Gameplay | 18 |   |   |   |
| 7 — Tic-Tac-Toe | 8 |   |   |   |
| 8 — Chat & Emotes | 10 |   |   |   |
| 9 — Spectator Features | 4 |   |   |   |
| 10 — Admin: Mod Menu | 12 |   |   |   |
| 11 — Admin: User Mgmt | 8 |   |   |   |
| 12 — Admin: Activity Log | 8 |   |   |   |
| 13 — Reconnection | 5 |   |   |   |
| 14 — Sound Effects | 4 |   |   |   |
| 15 — Board Themes | 3 |   |   |   |
| 16 — PWA | 3 |   |   |   |
| 17 — Mobile & Responsive | 5 |   |   |   |
| 18 — Security | 5 |   |   |   |
| **TOTAL** | **126** |   |   |   |

---

## Sign-off

**Tested by:** ___________________________
**Date:** ___________________________
**Environment:** ___________________________
**Node version:** ___________________________
**Browsers tested:** ___________________________

**Critical failures found:** ___________________________
**Non-critical failures found:** ___________________________
**Notes:**

_______________________________________________________________
_______________________________________________________________
_______________________________________________________________

**Decision:** ☐ Ready for deployment ☐ Fix blockers first ☐ Needs another testing pass

---

## Bug Fix Verification Index

Cross-reference for verifying each original ticket bug:

| Bug | Test | Status |
|-----|------|--------|
| BUG 1 (password echo) | T-AUTH-04 | — |
| BUG 2 (logout toast) | T-AUTH-05 | — |
| BUG 3 (rename ghost) | T-AUTH-05, T-AUTH-06 | — |
| BUG 4 (disconnect orphan) | T-RCN-02, T-RCN-03 | — |
| BUG 5 (admin lobby menu) | T-MOD-02, T-MOD-08 | — |
| BUG 6 (legacy files) | Visual: no `app.js` in Network tab | — |
| BUG 7 (create_room overlap) | T-LBY-01 | — |
| BUG 8 (move try/catch) | Send malformed move via dev tools | — |
| BUG 9 (verified) | N/A | — |
| BUG 10 (TTT waiting) | T-TTT-06 | — |
| BUG 11 (log truncation) | T-ACT-08 | — |
| BUG 12 (lock toggle) | T-USR-06 | — |
| BUG 13 (pulse keyframe) | N/A | — |
| BUG 14 (force-win clock) | T-MOD-06 | — |
| BUG 15 (master_login pw) | T-AUTH-07 | — |
| BUG 16 (default pw warn) | T-AUTH-08 | — |
| BUG 17 (rate limit) | T-CHT-04 | — |
| BUG 18 (two-tab) | T-RCN-04 | — |
| BUG 19 (legalMoves filter) | Spectate a game: no valid-move highlights | — |
| BUG 20 (draw one-seat) | Draw offer with only one seat filled | — |
| BUG 21 (leave mid-game) | T-ROM-07 | — |
| BUG 22 (profile viewer) | T-USR-03 | — |

## Feature Verification Index

| Feature | Test |
|---------|------|
| A — Promotion picker | T-CHS-07 |
| B — Sound effects | T-SND-01 to 04 |
| C — Board drag-and-drop | T-CHS-17 |
| D — Move notation label | T-CHS-01 |
| E — Board flip | T-CHS-18 |
| F — Reconnect banner | T-RCN-01 |
| G — Typing indicator | T-CHT-05 |
| H — Invite codes | T-ROM-01 to 05 |
| I — Guest mode | T-GST-01 to 05 |
| J — Draw timeout | T-CHS-14 |
| K — Move quality badges | T-CHS-09, T-CHS-10 |
| L — PWA manifest | T-PWA-01 to 03 |
| M — Activity log pagination | T-ACT-03, T-ACT-07 |
| N — Board themes | T-THM-01 to 03 |
| O — Spectator reactions | T-SPC-01 to 04 |
| P — Undo shows move | T-CHS-16 |