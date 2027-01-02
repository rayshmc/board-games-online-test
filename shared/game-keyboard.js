const pieces = { r: '車', n: '馬', b: '象', a: '士', k: '將', c: '炮', p: '兵' };

/** @param {any} game */
export function attachGameplayKeyboard(game) {
  const canvas = game.canvas, renderer = game.renderer;
  const header = canvas?.closest?.('.game-wrapper')?.querySelector('.game-header, .gomoku-header');
  if (!header || !renderer || typeof canvas.setAttribute !== 'function') return null;
  const cards = typeof renderer.calculateHandLayout === 'function';
  const gomoku = canvas.id === 'gomoku-board';
  const name = cards ? '鬥地主手牌' : gomoku ? '五子棋棋盤' : '中國象棋棋盤';
  const original = new Map(['tabindex', 'role', 'aria-label', 'aria-describedby'].map(key => [key, canvas.getAttribute(key)]));
  canvas.tabIndex = 0; canvas.setAttribute('role', 'group'); canvas.setAttribute('aria-label', name);
  const details = document.createElement('details'); details.className = 'game-keyboard-controls';
  const summary = document.createElement('summary'); summary.textContent = '鍵盤操作與' + (cards ? '手牌' : '棋盤');
  const help = document.createElement('p'); help.id = canvas.id + '-keyboard-help';
  help.textContent = cards ? '方向鍵選擇手牌，Enter 或空白鍵切換選牌；Tab 前往叫牌、出牌或不出按鈕。' :
    '方向鍵移動游標，Enter 或空白鍵選取棋子、目的地或落子；也可使用下方棋盤按鈕。Escape 取消選取，Tab 離開棋盤。';
  canvas.setAttribute('aria-describedby', help.id);
  const list = document.createElement('div'); list.className = cards ? 'keyboard-card-list' : 'keyboard-board-grid';
  list.setAttribute('role', 'group'); list.setAttribute('aria-label', name + '操作');
  const feedback = document.createElement('p'); feedback.className = 'game-keyboard-feedback';
  feedback.id = canvas.id + '-keyboard-status'; feedback.setAttribute('role', 'status'); feedback.setAttribute('aria-atomic', 'true');
  details.append(summary, help, list); header.append(details, feedback);
  let row = gomoku ? 7 : 9, col = gomoku ? 7 : 4, index = 0, disposed = false, previous = '', buttons = [];
  const announce = text => { if (feedback.textContent !== text) feedback.textContent = text; };
  const flipped = () => !!renderer.lastOpts?.isFlipped;
  const dimensions = () => ({ rows: renderer.lastBoard?.length || (gomoku ? 15 : 10), cols: renderer.lastBoard?.[0]?.length || (gomoku ? 15 : 9) });
  const cellLabel = (r, c) => {
    const piece = renderer.lastBoard?.[r]?.[c];
    const location = gomoku ? String.fromCharCode(65 + c) + (15 - r) : '第' + (r + 1) + '行第' + (c + 1) + '列';
    const content = !piece ? '空位' : gomoku ? piece === 'b' ? '黑子' : '白子' :
      (piece.startsWith('r') ? '紅' : '黑') + (pieces[piece.slice(2)] || piece);
    return location + '，' + content;
  };
  const cardLabel = i => { const card = renderer.handCards[i]; return card ? (card.rank === 'SJ' ? '小王' : card.rank === 'BJ' ? '大王' : card.suit + card.rank) : '沒有手牌'; };
  const canAct = () => !game.isGameOver && game.role !== 'spectator' && (!cards || renderer.isCurrentPlayerTurn());
  function focusCursor(moveFocus = false) {
    const { cols } = dimensions();
    buttons.forEach((button, i) => { button.tabIndex = i === (cards ? index : row * cols + col) ? 0 : -1; });
    announce((cards ? cardLabel(index) + (renderer.selectedIndices.has(index) ? '，已選取' : '，未選取') : cellLabel(row, col)) +
      '；' + (game.turnIndicator?.textContent || '') + (game.role === 'spectator' ? '；旁觀模式' : ''));
    if (moveFocus) buttons[cards ? index : row * cols + col]?.focus();
  }
  function activate() {
    if (disposed || !canAct()) return;
    if (cards) {
      if (renderer.handCards[index]) renderer.onCardSelect?.(index);
    } else {
      const point = renderer.getCoords(row, col, flipped());
      const rect = canvas.getBoundingClientRect();
      canvas.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: rect.left + point.x, clientY: rect.top + point.y }));
    }
    update(); focusCursor();
  }
  function onKey(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing || disposed) return;
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter', ' ', 'Escape'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Enter' || event.key === ' ') { if (!event.repeat) activate(); return; }
    if (event.key === 'Escape') {
      if (cards) { game.selectedIndices.clear(); renderer.setSelection(game.selectedIndices); }
      else { game.selected = null; game.render(); }
      announce('已取消選取。'); return;
    }
    const { rows, cols } = dimensions(); const direction = flipped() ? -1 : 1;
    if (cards) {
      const last = Math.max(0, renderer.handCards.length - 1);
      index = event.key === 'Home' ? 0 : event.key === 'End' ? last : Math.max(0, Math.min(last, index + (['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1)));
    } else {
      if (event.key === 'Home') col = flipped() ? cols - 1 : 0;
      if (event.key === 'End') col = flipped() ? 0 : cols - 1;
      if (event.key === 'ArrowUp') row -= direction;
      if (event.key === 'ArrowDown') row += direction;
      if (event.key === 'ArrowLeft') col -= direction;
      if (event.key === 'ArrowRight') col += direction;
      row = Math.max(0, Math.min(rows - 1, row)); col = Math.max(0, Math.min(cols - 1, col));
    }
    focusCursor(list.contains(document.activeElement));
  }
  function update() {
    if (disposed) return;
    const { rows, cols } = dimensions();
    const length = cards ? renderer.handCards.length : rows * cols;
    const signature = JSON.stringify([cards ? renderer.handCards : renderer.lastBoard, cards ? [...renderer.selectedIndices] : game.selected, canAct(), flipped()]);
    if (signature !== previous) {
      previous = signature;
      const hadFocus = list.contains(document.activeElement);
      while (buttons.length > length) buttons.pop().remove();
      while (buttons.length < length) {
        const at = buttons.length; const button = document.createElement('button'); button.type = 'button';
        button.addEventListener('click', () => { if (cards) index = at; else { row = Math.floor(at / cols); col = at % cols; } activate(); });
        button.addEventListener('focus', () => { if (cards) index = at; else { row = Math.floor(at / cols); col = at % cols; } focusCursor(); });
        buttons.push(button); list.append(button);
      }
      if (!cards) list.style.setProperty('--keyboard-columns', String(cols));
      index = Math.min(index, Math.max(0, length - 1));
      buttons.forEach((button, i) => {
        const r = Math.floor(i / cols), c = i % cols;
        const label = cards ? cardLabel(i) : cellLabel(r, c);
        button.textContent = cards ? label : renderer.lastBoard?.[r]?.[c] ? label.split('，')[1] : '·';
        button.setAttribute('aria-label', label);
        button.setAttribute('aria-pressed', String(cards ? renderer.selectedIndices.has(i) : game.selected?.row === r && game.selected?.col === c));
        button.style.order = String(!cards && flipped() ? length - i : i);
        button.disabled = !canAct();
      });
      if (hadFocus && !list.contains(document.activeElement)) canvas.focus();
    }
    if (document.activeElement === canvas || list.contains(document.activeElement)) focusCursor();
  }
  const onFocus = () => focusCursor();
  const onToggle = () => { if (details.open) update(); };
  canvas.addEventListener('keydown', onKey); canvas.addEventListener('focus', onFocus);
  list.addEventListener('keydown', onKey); details.addEventListener('toggle', onToggle);
  renderer.onStateChange = update;
  update();
  return { update, destroy() {
    if (disposed) return; disposed = true;
    canvas.removeEventListener('keydown', onKey); canvas.removeEventListener('focus', onFocus);
    list.removeEventListener('keydown', onKey); details.removeEventListener('toggle', onToggle);
    if (renderer.onStateChange === update) renderer.onStateChange = null;
    details.remove(); feedback.remove(); buttons = [];
    for (const [key, value] of original) { if (value === null) canvas.removeAttribute(key); else canvas.setAttribute(key, value); }
  } };
}
