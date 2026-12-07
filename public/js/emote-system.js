(function () {
  const emoteMap = {
    'haha': '😂',
    'blee': '😝',
    'inlove': '😍',
    'wow': '😲'
  };

  window.initEmoteSystem = function () {
    const btn = document.getElementById('emoteBtn');
    const menu = document.getElementById('emoteMenu');
    const popupContainer = document.getElementById('emotePopupContainer');
    let emoteStack = null;

    if (!btn || !menu || !popupContainer) return;

    // Fan picker: hold the button, slide to an emoji, release to send.
    // (open/close handling lives in emote-drag.js)
    window.initEmoteDrag((emoteId) => {
      window.sendEmoteToServer(emoteId);
      // No local preview here — the server echoes it back (avoids doubles).
    });

    // Listen to socket (tinatawag ito ng app.js)
    window.receiveEmoteFromServer = function (emoteId, senderName) {
      if (window.LCA && LCA.notify && !LCA.notify.allowFrom(senderName)) return;
      showEmoteOnScreen(emoteId, senderName);
    };

    function showEmoteOnScreen(emoteId, senderName) {
      const char = emoteMap[emoteId];
      if (!char) return;

      const el = document.createElement('div');
      el.className = 'emote-popup';
      const sEl = document.createElement('div');
      sEl.className = 'popup-sender';
      sEl.textContent = senderName;
      if (senderName) { sEl.classList.add('clickable'); sEl.dataset.user = senderName; }
      const iEl = document.createElement('div');
      iEl.className = 'popup-icon';
      iEl.textContent = char;
      el.appendChild(sEl);
      el.appendChild(iEl);

      // max 3 visible, scrollable, hold to keep (see notify.js)
      if (!emoteStack && window.LCA && LCA.popupStack) {
        emoteStack = LCA.popupStack(popupContainer, { max: 3, life: 3000 });
      }
      if (emoteStack) { emoteStack.add(el); return; }
      popupContainer.appendChild(el);
      setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 3000);
    }
  };
})();
