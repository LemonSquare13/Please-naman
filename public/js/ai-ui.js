/* AI seat UI: clickable AI names + settings modal (name, level, online/offline) */
(function () {
  'use strict';
  const LCA = window.LCA;
  if (!LCA) return;
  const S = LCA.state;

  const SEAT_OF = { whiteName: 'w', blackName: 'b', tttXPlayer: 'w', tttOPlayer: 'b', c4RedPlayer: 'w', c4YellowPlayer: 'b' };
  let openSeat = null;
  let modal = null;

  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function canEdit(room) {
    if (!S.currentUser || !room) return false;
    return room.hostName === S.currentUser.username || (LCA.isAdmin && LCA.isAdmin());
  }
  function send(o) {
    if (window.safeSend) window.safeSend(Object.assign({ roomId: S.currentRoom && S.currentRoom.id }, o));
  }

  function build() {
    modal = document.createElement('div');
    modal.id = 'aiSettingsModal';
    modal.className = 'modal-overlay hidden';
    modal.innerHTML = `
      <div class="modal-content">
        <h3>🤖 AI Settings</h3>
        <label class="ai-lbl">AI Name</label>
        <div class="ai-row"><input type="text" id="aiNameInput" maxlength="20" autocomplete="off" />
          <button id="aiNameSave" class="primary-btn" style="padding:9px 14px;">Save</button></div>
        <label class="ai-lbl">Expertise</label>
        <div class="ai-levels" id="aiLevels">
          <button data-lv="easy">Easy</button><button data-lv="medium">Medium</button><button data-lv="hard">Hard</button>
        </div>
        <label class="ai-lbl">Online AI (API)</label>
        <div class="toggle-row" style="display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:0.85rem;">🌐 Gamitin ang API (nakaka-chat din)</span>
          <div id="aiOnlineToggle" class="toggle-switch"><div class="toggle-knob"></div></div>
        </div>
        <div id="aiStatus" class="off"></div>
        <div class="modal-actions" style="margin-top:16px;"><button id="aiCloseBtn" class="secondary-btn">Close</button></div>
      </div>`;
    document.body.appendChild(modal);

    modal.addEventListener('click', e => { if (e.target === modal) close(); });
    modal.querySelector('#aiCloseBtn').addEventListener('click', close);
    modal.querySelector('#aiNameSave').addEventListener('click', saveName);
    modal.querySelector('#aiNameInput').addEventListener('keydown', e => { if (e.key === 'Enter') saveName(); });
    modal.querySelectorAll('#aiLevels button').forEach(b => b.addEventListener('click', () => {
      if (!canEdit(S.currentRoom) || !openSeat) return;
      send({ type: 'ai_config', seat: openSeat, level: b.dataset.lv });
    }));
    modal.querySelector('#aiOnlineToggle').addEventListener('click', () => {
      const room = S.currentRoom; if (!room || !openSeat || !canEdit(room)) return;
      const seat = room.ai && room.ai[openSeat]; if (!seat) return;
      const want = !(seat.online && !seat.fallback);   // fallback state counts as OFF -> click retries ONLINE
      send({ type: 'ai_config', seat: openSeat, online: want });
    });
  }

  function saveName() {
    const v = modal.querySelector('#aiNameInput').value.trim();
    if (!v || !openSeat || !canEdit(S.currentRoom)) return;
    send({ type: 'ai_config', seat: openSeat, name: v });
  }

  function refresh(room) {
    if (!modal || modal.classList.contains('hidden')) return;
    const seat = room && room.ai && openSeat && room.ai[openSeat];
    if (!seat) { close(); return; }
    const edit = canEdit(room);
    const inp = modal.querySelector('#aiNameInput');
    if (document.activeElement !== inp) inp.value = seat.name;
    inp.disabled = !edit;
    modal.querySelector('#aiNameSave').disabled = !edit;
    modal.querySelectorAll('#aiLevels button').forEach(b => { b.classList.toggle('active', b.dataset.lv === seat.level); b.disabled = !edit; });
    const tg = modal.querySelector('#aiOnlineToggle');
    tg.classList.toggle('active', !!seat.effectiveOnline);
    tg.style.opacity = edit ? '1' : '0.5';
    const st = modal.querySelector('#aiStatus');
    if (seat.checking) { st.className = 'warn'; st.textContent = '⏳ Kinokonekta sa API...'; }
    else if (seat.effectiveOnline) { st.className = 'ok'; st.textContent = '🟢 ONLINE — API ang gumagalaw at nakaka-chat ako.'; }
    else if (seat.online && seat.fallback) { st.className = 'warn'; st.textContent = '⚠️ Nag-OFFLINE: ' + seat.fallback + '. I-tap ang toggle para subukan ulit.'; }
    else if (!room.aiKeyConfigured) { st.className = 'off'; st.textContent = '⚫ OFFLINE engine. (Walang API key sa ai-config.json)'; }
    else { st.className = 'off'; st.textContent = '⚫ OFFLINE engine (hindi kailangan ng internet).'; }
    if (!edit) st.textContent += ' (Host/admin lang ang pwedeng mag-edit.)';
  }

  function open(seatColor) {
    if (!modal) build();
    openSeat = seatColor;
    modal.classList.remove('hidden');
    refresh(S.currentRoom);
  }
  function close() { if (modal) modal.classList.add('hidden'); openSeat = null; }

  // Mark AI names as clickable after every room_state render
  function sync(room) {
    Object.keys(SEAT_OF).forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      const seat = room && room.ai && room.ai[SEAT_OF[id]];
      el.classList.toggle('ai-seat', !!seat);
      if (seat) el.title = 'Click to edit AI';
    });
    refresh(room);
  }

  // capture-phase: runs before the generic "view profile" handler
  document.addEventListener('click', e => {
    const el = e.target.closest && e.target.closest('.ai-seat');
    if (!el || !SEAT_OF[el.id]) return;
    e.stopImmediatePropagation(); e.preventDefault();
    open(SEAT_OF[el.id]);
  }, true);

  window.AIUI = { sync, open, close };
})();
