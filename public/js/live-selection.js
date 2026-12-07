(function () {
  window.clearLiveSelectionUI = function () {
    document.querySelectorAll('.live-select-w, .live-select-b').forEach(el => {
      el.classList.remove('live-select-w', 'live-select-b');
    });
  };

  window.updateLiveSelectionUI = function (selection, myColor, room) {
    clearLiveSelectionUI();
    if (!selection) return;

    // Default to true kung wala pang data
    const showW = room ? (room.showIndicatorsWhite !== false) : true;
    const showB = room ? (room.showIndicatorsBlack !== false) : true;

    // Render White's selection (Ipakita kay Black kung ON ang toggle ni White)
    if (selection.w) {
      if (!myColor || (myColor === 'b' && showW) || myColor === 'w') {
        const sq = document.querySelector(`.square[data-x="${selection.w[0]}"][data-y="${selection.w[1]}"]`);
        if (sq) sq.classList.add('live-select-w');
      }
    }

    // Render Black's selection (Ipakita kay White kung ON ang toggle ni Black)
    if (selection.b) {
      if (!myColor || (myColor === 'w' && showB) || myColor === 'b') {
        const sq = document.querySelector(`.square[data-x="${selection.b[0]}"][data-y="${selection.b[1]}"]`);
        if (sq) sq.classList.add('live-select-b');
      }
    }
  };
})();