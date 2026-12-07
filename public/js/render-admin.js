(function () {
  const LCA = window.LCA;
  const render = LCA.render = LCA.render || {};
  const S = LCA.state; const U = LCA.utils;
  const esc = U.escapeHtml;

  // Single tap = quick login / switch.  Double tap = Master Key force login.
  function attachTapGestures(node, onSingle, onDouble) {
    let timer = null;
    node.style.touchAction = 'manipulation';
    node.addEventListener('click', (e) => {
      e.stopPropagation();
      if (timer) {
        clearTimeout(timer); timer = null;
        onDouble();
      } else {
        timer = setTimeout(() => { timer = null; onSingle(); }, 280);
      }
    });
  }

  function buildUserItem(u) {
    const div = document.createElement('div');
    div.className = 'user-select-item';
    div.innerHTML = `<div class="u-avatar" style="background:${u.color || '#fff'}">${esc((u.username || '?').charAt(0).toUpperCase())}</div><div class="u-name">${esc(u.username || '')}</div>${u.isLocked ? '<div class="u-lock">🔒</div>' : ''}`;
    return div;
  }

  function openMasterKeyPrompt(username) {
    S.masterKeyTargetUser = username;
    const modal = document.getElementById('masterKeyModal');
    const input = document.getElementById('masterKeyInput');
    const dd = document.getElementById('profileDropdown');
    if (dd) dd.classList.add('hidden');
    if (input) input.value = '';
    if (modal) modal.classList.remove('hidden');
    if (input) setTimeout(() => input.focus(), 50);
  }

  function openSwitchPasswordPrompt(username) {
    S.switchTargetUser = username;
    const modal = document.getElementById('switchPasswordModal');
    const input = document.getElementById('switchPasswordInput');
    const label = document.getElementById('switchPasswordTarget');
    const dd = document.getElementById('profileDropdown');
    if (dd) dd.classList.add('hidden');
    if (label) label.textContent = username;
    if (input) input.value = '';
    if (modal) modal.classList.remove('hidden');
    if (input) setTimeout(() => input.focus(), 50);
  }

  render.renderUsersList = function (users) {
    const el = LCA.el;
    if (!el.userSelectionList || !el.dropdownUserList) return;
    el.userSelectionList.innerHTML = ''; el.dropdownUserList.innerHTML = '';
    if (!Array.isArray(users)) return;

    const me = S.currentUser && !S.currentUser.isGuest ? S.currentUser.username : null;

    users.forEach(u => {
      // ---- Login screen list ----
      const div = buildUserItem(u);
      attachTapGestures(div,
        () => {
          if (u.hasPassword) {
            S.pendingLoginUsername = u.username;
            if (el.loginPasswordArea) el.loginPasswordArea.classList.remove('hidden');
            if (el.loginPasswordInput) el.loginPasswordInput.focus();
          } else {
            U.safeSend({ type: 'login', username: u.username, password: '' });
          }
        },
        () => openMasterKeyPrompt(u.username)
      );
      el.userSelectionList.appendChild(div);

      // ---- "Switch Account" dropdown (everyone except the current user) ----
      if (u.username === me) return;
      const item = buildUserItem(u);
      item.classList.add('dropdown-user');
      attachTapGestures(item,
        () => {
          if (u.hasPassword) openSwitchPasswordPrompt(u.username);
          else {
            const dd = document.getElementById('profileDropdown');
            if (dd) dd.classList.add('hidden');
            LCA.ws.switchAccount({ type: 'login', username: u.username, password: '' });
          }
        },
        () => openMasterKeyPrompt(u.username)
      );
      el.dropdownUserList.appendChild(item);
    });

    if (!el.dropdownUserList.children.length) {
      const empty = document.createElement('div');
      empty.style.cssText = 'padding:10px 12px;font-size:0.8rem;color:var(--text-muted);';
      empty.textContent = 'No other accounts.';
      el.dropdownUserList.appendChild(empty);
    }
  };

  // One tappable row: avatar + name + status. Shared by User Management and Other Users.
  function buildPickRow(u, isMe, showActivity) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'user-pick-row';
    const act = (showActivity && u.isOnline && u.activity) ? ` · ${esc(u.activity)}` : '';
    row.innerHTML =
      `<div class="user-pick-avatar" style="background:${esc(u.color || '#fff')}">${esc((u.username || '?').charAt(0).toUpperCase())}</div>` +
      `<div class="user-pick-info"><div class="user-pick-name">${esc(u.username)}</div>` +
      `<div class="user-pick-status"><span class="status-dot ${u.isOnline ? 'online' : 'offline'}"></span><span>${u.isOnline ? 'Online' : 'Offline'}${act}</span></div></div>` +
      (isMe ? '<span class="user-pick-tag">YOU</span>' : (u.isAdmin ? '<span class="user-pick-tag">ADMIN</span>' : '')) +
      '<span class="user-pick-go" aria-hidden="true">›</span>';
    row.addEventListener('click', () => render.openUserProfile(u.username));
    return row;
  }

  render.renderAdminUserList = function (users) {
    const listEl = LCA.el.adminUserList;
    if (!listEl) return;
    listEl.innerHTML = '';
    if (!Array.isArray(users)) return;
    const me = S.currentUser ? S.currentUser.username : null;
    const valid = users.filter(u => u && u.username);
    if (!valid.length) { listEl.innerHTML = '<div class="user-pick-empty">No users yet.</div>'; return; }
    // You first (tap your own row to see your own details), then everyone else
    valid.sort((a, b) => (b.username === me) - (a.username === me));
    valid.forEach(u => listEl.appendChild(buildPickRow(u, u.username === me, true)));
  };

  // NON-ADMIN: "Other Users" in Settings (name + status; tap = stats only, no User Settings)
  render.renderOtherUsers = function (users) {
    const listEl = document.getElementById('otherUsersList');
    if (!listEl) return;
    listEl.innerHTML = '';
    if (!Array.isArray(users)) return;
    const me = S.currentUser ? S.currentUser.username : null;
    const others = users.filter(u => u && u.username && u.username !== me && u.username.indexOf('Guest ') !== 0);
    if (!others.length) { listEl.innerHTML = '<div class="user-pick-empty">No other users yet.</div>'; return; }
    others.sort((a, b) => (b.isOnline === true) - (a.isOnline === true));
    others.forEach(u => listEl.appendChild(buildPickRow(u, false, true)));
  };

  render.openUserProfile = function (username) {
    if (typeof username === 'string' && username.indexOf('Guest ') === 0) { U.showToast('Guest profiles are not available.'); return; }
    U.safeSend({ type: 'get_user_profile', targetUser: username });
  };

  // ---- Lock label (text + icon + color, never color only) ----
  render.updateLockUI = function (isLocked) {
    const el = LCA.el;
    const locked = !!isLocked;
    if (el.profileLockToggle) {
      el.profileLockToggle.classList.toggle('active', locked);
      el.profileLockToggle.setAttribute('aria-checked', locked ? 'true' : 'false');
    }
    const label = document.getElementById('profileLockLabel');
    if (label) {
      label.textContent = locked ? '🔒 Locked' : '🔓 Unlocked';
      label.classList.toggle('locked', locked);
      label.classList.toggle('unlocked', !locked);
    }
    if (el.userProfileLockedBadge) el.userProfileLockedBadge.classList.toggle('hidden', !locked);
  };

  // ---- Password strength: 0 (empty) .. 4 ----
  render.passwordStrength = function (pw) {
    if (!pw) return { level: 0, text: 'Enter a password' };
    let score = 0;
    if (pw.length >= 6) score++;
    if (pw.length >= 10) score++;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
    if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
    else if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score += (pw.length >= 8 ? 1 : 0);
    const level = Math.max(1, Math.min(4, score));
    return { level, text: ['', 'Weak', 'Fair', 'Good', 'Strong'][level] };
  };

  render.updatePasswordStrength = function () {
    const input = LCA.el.userProfilePasswordInput;
    const box = document.getElementById('pwStrength');
    const lbl = document.getElementById('pwStrengthLabel');
    if (!input || !box || !lbl) return;
    const r = render.passwordStrength(input.value);
    box.dataset.level = String(r.level);
    lbl.textContent = r.text;
  };

  render.resetPasswordField = function () {
    if (window.LCAFolds) LCAFolds.resetField('userProfilePasswordInput', '');
    else if (LCA.el.userProfilePasswordInput) LCA.el.userProfilePasswordInput.value = '';
    const input = LCA.el.userProfilePasswordInput;
    if (input) input.type = 'password';
    const eye = document.getElementById('userProfilePwEye');
    if (eye) { eye.setAttribute('aria-pressed', 'false'); eye.setAttribute('aria-label', 'Show password'); }
    const o = document.getElementById('pwEyeOpen'), f = document.getElementById('pwEyeOff');
    if (o) o.classList.remove('hidden');
    if (f) f.classList.add('hidden');
    render.updatePasswordStrength();
  };

  render.setProfileDetailsOpen = function (open) {
    const el = LCA.el;
    if (el.userProfileDetails) el.userProfileDetails.classList.toggle('collapsed', !open);
    if (el.userProfileDetailsArrow) el.userProfileDetailsArrow.classList.toggle('expanded', open);
    if (el.userProfileDetailsToggle) el.userProfileDetailsToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  };

  function fmtStat(s) {
    if (!s || !s.played) return 'No games played yet';
    return `W ${s.wins || 0} · L ${s.losses || 0} · D ${s.draws || 0} (${s.played} played)`;
  }

  const GAME_NAMES = { chess: 'Chess', tictactoe: 'Tic-Tac-Toe', connect4: 'Connect Four', flappybird: 'Flappy Bird', flappy: 'Flappy Bird' };

  render.populateUserProfile = function (profile) {
    const el = LCA.el;
    const isAdmin = LCA.isAdmin();
    const set = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };

    // Only admins see the User Details (edit) section
    const adminWrap = document.getElementById('userProfileAdminWrap');
    if (adminWrap) adminWrap.style.display = isAdmin ? '' : 'none';
    // Collapsed by default every time a profile is opened
    render.setProfileDetailsOpen(false);
    render.resetPasswordField();
    if (window.LCAFolds) LCAFolds.resetField('userProfileRenameInput', profile.username);
    // Admin's own profile: no lock / delete for yourself
    const lockRow = document.getElementById('profileLockRow'), danger = document.getElementById('profileDangerZone');
    if (lockRow) lockRow.style.display = profile.isAdmin ? 'none' : '';
    if (danger) danger.style.display = profile.isAdmin ? 'none' : '';

    if (el.userProfileAvatar) { el.userProfileAvatar.textContent = (profile.username || '?').charAt(0).toUpperCase(); el.userProfileAvatar.style.background = profile.color || 'var(--gold)'; }
    if (el.userProfileName) el.userProfileName.textContent = profile.username;
    if (el.userProfileStatus) { el.userProfileStatus.textContent = profile.isOnline ? '● Online' : '○ Offline'; el.userProfileStatus.className = 'badge ' + (profile.isOnline ? 'online' : 'offline'); }
    if (el.userProfileActivity) el.userProfileActivity.textContent = profile.location || profile.activity || '';
    render.updateLockUI(profile.isLocked);

    // ---- Overview cards (admin only): Total Players / Online ----
    const overview = document.getElementById('dashOverview');
    if (overview) {
      const users = Array.isArray(S.latestUsers) ? S.latestUsers.filter(u => u && u.username) : [];
      overview.classList.toggle('hidden', !(isAdmin && users.length));
      set('dashTotalPlayers', users.length);
      set('dashOnlinePlayers', users.filter(u => u.isOnline).length);
    }

    // ---- Totals ----
    const zero = { wins: 0, losses: 0, draws: 0, played: 0 };
    const st = profile.stats || {};
    const games = ['chess', 'tictactoe', 'connect4', 'flappybird'].map(k => st[k] || zero);
    const tot = games.reduce((a, g) => ({
      wins: a.wins + (g.wins || 0), losses: a.losses + (g.losses || 0),
      draws: a.draws + (g.draws || 0), played: a.played + (g.played || 0)
    }), { wins: 0, losses: 0, draws: 0, played: 0 });
    set('dashGamesPlayed', tot.played);
    set('dashWins', tot.wins); set('dashLosses', tot.losses); set('dashDraws', tot.draws);
    const noGames = document.getElementById('dashNoGames');
    if (noGames) noGames.classList.toggle('hidden', tot.played > 0);

    // ---- Per-game stats ----
    set('userProfileChessStats', fmtStat(st.chess));
    set('userProfileTTTStats', fmtStat(st.tictactoe));
    set('userProfileC4Stats', fmtStat(st.connect4));

    // ---- Created date ----
    let created = 'Not available';
    if (profile.createdAt) {
      const d = new Date(profile.createdAt);
      if (!isNaN(d.getTime())) created = d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    }
    set('userProfileCreatedAt', created);

    // ---- Recent games ----
    const hist = el.userProfileGameHistory;
    if (hist) {
      hist.innerHTML = '';
      const list = Array.isArray(profile.gameHistory) ? profile.gameHistory : [];
      if (!list.length) {
        hist.innerHTML = '<div class="history-empty">No games played yet</div>';
      } else {
        list.slice(0, 10).forEach(h => {
          const res = h.result === 'win' ? 'win' : (h.result === 'loss' ? 'loss' : 'draw');
          const when = h.timestamp ? new Date(h.timestamp).toLocaleDateString() : '';
          const row = document.createElement('div');
          row.className = 'history-entry';
          row.innerHTML = `<span>${esc(GAME_NAMES[h.gameType] || h.gameType || 'Game')} vs ${esc(h.opponent || '—')}${when ? ' · ' + esc(when) : ''}</span><span class="h-res ${res}">${res.toUpperCase()}</span>`;
          hist.appendChild(row);
        });
      }
    }
  };

  render.renderActivityLogs = function () {
    const el = LCA.el;
    if (!el.activityLogList) return;
    el.activityLogList.innerHTML = '';
    let filtered = S.currentActivityLogs.slice();
    if (S.activityLogCategoryFilter !== 'all') filtered = filtered.filter(l => l.category === S.activityLogCategoryFilter);
    if (S.activityLogSearch) { const q = S.activityLogSearch.toLowerCase(); filtered = filtered.filter(l => (l.description || '').toLowerCase().includes(q)); }
    
    const start = S.activityLogPage * 20;
    filtered.slice(start, start + 20).forEach(l => {
      const entry = document.createElement('div'); entry.className = 'log-entry';
      entry.innerHTML = `<span class="log-time">[${esc(new Date(l.timestamp).toLocaleTimeString())}]</span><span class="log-category ${esc(l.category)}">${esc(l.category)}</span><span class="log-desc">${esc(l.description)}</span>`;
      el.activityLogList.appendChild(entry);
    });
  };

  render.exportActivityLogsCSV = function () {
    const filtered = S.currentActivityLogs;
    if (filtered.length === 0) { U.showToast('No logs to export.', true); return; }
    const rows = [['Timestamp', 'Category', 'User', 'Description']];
    filtered.forEach(l => { rows.push([new Date(l.timestamp).toISOString(), l.category || '', l.userId || '', (l.description || '').replace(/"/g, '""')]); });
    const csv = rows.map(r => r.map(v => `"${String(v)}"`).join(',')).join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `logs-${new Date().toISOString().slice(0, 10)}.csv`; document.body.appendChild(a); a.click(); document.body.removeChild(a);
  };
})();