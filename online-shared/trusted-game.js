/** @param {any} Base @param {any} config @param {any} room @param {string} userId @param {string} role */
export function initTrustedGame(Base, config, room, userId, role) {
  const game = new Base();
  game.trustedOnline = true;
  const send = room.trusted;
  game.roomId = room.roomId; game.userId = userId; game.role = role;
  game.autoFlipEnabled = false;
  let disposed = false;
  const seats = Object.values(config.seatLabels);
  const me = seats.indexOf(role);
  const dd = config.gamePrefix === 'doudizhu';
  const canvas = game.canvas;
  const originalTeardown = game.teardown.bind(game);
  const buttons = [];
  const bind = (id, action) => {
    const button = document.getElementById(id);
    if (!button) return;
    button.classList.remove('hidden'); button.style.display = '';
    const handler = () => { if (!disposed && me >= 0) action(); };
    button.addEventListener('click', handler); buttons.push([button, handler]);
  };
  for (const [id, handler] of [[game.getRestartButtonId(), game._onRestartClick], [game.getUndoButtonId(), game._onUndoClick]]) {
    if (handler) document.getElementById(id)?.removeEventListener('click', handler);
  }
  const act = (op, payload = {}) => { if (!disposed && me >= 0) return send(op, payload); };
  if (dd) {
    game.humanIndex = me;
    game.makeMove = (from, to) => act('move', game.phase === 'bidding' ? { bid: from } : from === 'pass' ? { pass: true } : { indices: from });
    game.makeBid = bid => act('move', { bid });
    game.onPlay = () => game.handlePlayClick();
    game.onPass = () => game.handlePassClick();
    for (const [id, bid] of [['btn-doudizhu-bid1', 1], ['btn-doudizhu-bid2', 2], ['btn-doudizhu-bid3', 3], ['btn-doudizhu-pass-bid', 'pass']]) bind(id, () => game.makeBid(bid));
    bind('btn-doudizhu-play', game.onPlay); bind('btn-doudizhu-pass', game.onPass);
    bind('btn-doudizhu-surrender', () => act('resign'));
    bind('btn-doudizhu-restart', () => game.isGameOver ? act('rematch') : undefined);
    const updateRenderer = game.updateRendererState.bind(game);
    game.updateRendererState = () => {
      updateRenderer();
      game.renderer.updateState({ handSizes: game.publicHandSizes || [0, 0, 0] });
    };
  } else {
    if (game._onCanvasClick) canvas.removeEventListener('click', game._onCanvasClick);
    if (game._onCanvasMove) canvas.removeEventListener('mousemove', game._onCanvasMove);
    game.handleMove = () => {};
    game.handleClick = event => {
      if (disposed || me < 0 || game.isGameOver || game.turn !== config.colorCodes[role]) return;
      const rect = canvas.getBoundingClientRect();
      const cell = game.renderer.getCellFromPoint(event.clientX - rect.left, event.clientY - rect.top, false);
      if (!cell) return;
      if (config.gamePrefix === 'gomoku') act('move', { to: cell });
      else {
        const piece = game.board[cell.row][cell.col];
        if (piece?.startsWith(config.colorCodes[role])) game.selected = cell;
        else if (game.selected) { act('move', { from: game.selected, to: cell }); game.selected = null; }
        game.render();
      }
    };
    game._onCanvasClick = event => game.handleClick(event);
    canvas.addEventListener('click', game._onCanvasClick);
    game.makeMove = (from, to) => act('move', { from, to });
    const ids = config.domIds;
    bind(game.getRestartButtonId(), () => act('request', { type: 'restart' }));
    bind(game.getUndoButtonId(), () => act('request', { type: 'undo' }));
    bind(ids?.surrender || (config.gamePrefix === 'gomoku' ? 'btn-surrender-gomoku' : 'btn-surrender'), () => act('resign'));
    bind(ids?.draw || (config.gamePrefix === 'gomoku' ? 'btn-draw-gomoku' : 'btn-draw'), () => act('request', { type: 'draw' }));
  }
  game.applyTrustedRoom = next => {
    if (disposed || !game.renderer || !next.state) return;
    const s = next.state;
    if (dd) {
      game.publicHandSizes = s.handSizes;
      game.renderPlayerNames(...[next.players[0]?.name, next.players[1]?.name, role, next.players[2]?.name]);
      game.restoreState(s);
    } else {
      game.board = s.board; game.turn = s.turn; game.lastMove = s.lastMove; game.moves = s.moves;
      game.isGameOver = s.isGameOver; game.selected = null; game.winCells = null; game.clearOverlay();
      game.renderPlayerNames(next.players[0]?.name, next.players[1]?.name, role.replace(/Player$/, ''));
      if (s.result) {
        const winner = !s.result.winner ? '雙方和棋' : s.result.winner === 'r' ? '紅方獲勝' : s.result.winner === 'w' ? '白方獲勝' : '黑方獲勝';
        game.updateStatus(winner, 'winner'); game.triggerOverlay(winner, null, { persist: true });
      } else game.updateStatus();
      game.renderMoveRecord(); game.render();
    }
    game.turnIndicator?.classList.remove('hidden');
    if (dd) {
      const restart = document.getElementById('btn-doudizhu-restart');
      if (restart) { restart.textContent = '再玩一局'; restart.classList.toggle('hidden', !s.isGameOver); }
    }
    const banner = document.getElementById(dd ? 'doudizhu-spectator-banner' : config.gamePrefix === 'gomoku' ? 'spectator-banner-gomoku' : 'spectator-banner');
    banner?.classList.toggle('hidden', me >= 0);
    if (banner && me < 0) banner.textContent = '旁觀模式';
    for (const [button] of buttons) button.disabled = me < 0;
  };
  game.teardown = () => {
    if (disposed) return; disposed = true;
    for (const [button, handler] of buttons) { button.removeEventListener('click', handler); button.disabled = false; }
    originalTeardown();
  };
  game.applyTrustedRoom(room);
  return game;
}
