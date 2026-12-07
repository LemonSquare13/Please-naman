/* ============================================
   public/js/selection-settings.js
   Phase 7 (Feature N): board theme helpers.
   ============================================ */

(function () {
  const SELECTION_KEY = 'lca_show_opponent_selection';
  const THEME_KEY = 'lca_board_theme';

  window.getShowOpponentSelection = function () {
    const val = localStorage.getItem(SELECTION_KEY);
    return val === null ? true : val === 'true';
  };

  window.setShowOpponentSelection = function (val) {
    localStorage.setItem(SELECTION_KEY, val ? 'true' : 'false');
  };

  // FIX (Feature N): board theme
  window.getBoardTheme = function () {
    try {
      const v = localStorage.getItem(THEME_KEY);
      if (v === 'classic' || v === 'midnight' || v === 'wood') return v;
      return 'classic';
    } catch (_) { return 'classic'; }
  };

  window.setBoardTheme = function (theme) {
    const valid = ['classic', 'midnight', 'wood'];
    if (valid.indexOf(theme) === -1) theme = 'classic';
    try { localStorage.setItem(THEME_KEY, theme); } catch (_) {}
    window.applyBoardTheme();
  };

  window.applyBoardTheme = function () {
    const theme = window.getBoardTheme();
    document.body.classList.toggle('board-theme-midnight', theme === 'midnight');
    document.body.classList.toggle('board-theme-wood', theme === 'wood');
    // Update toggle icon if it exists
    const glyph = theme === 'midnight' ? '🌙' : theme === 'wood' ? '🪵' : '🌞';
    ['themeToggleIcon', 'tttThemeToggleIcon', 'c4ThemeToggleIcon'].forEach(function (id) {
      const icon = document.getElementById(id);
      if (icon) icon.textContent = glyph;
    });
  };

  window.cycleBoardTheme = function () {
    const order = ['classic', 'midnight', 'wood'];
    const cur = window.getBoardTheme();
    const next = order[(order.indexOf(cur) + 1) % order.length];
    window.setBoardTheme(next);
    return next;
  };
})();