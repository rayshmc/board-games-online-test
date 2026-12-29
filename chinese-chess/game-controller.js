// Local Chinese Chess game controller (hotseat + human vs AI).
import { getInitialBoard, isValidMoveStrict, isInCheck, getAllLegalMoves, RED, BLACK } from './rules.js';
import { BoardRenderer } from './board.js';
import { sounds } from './audio.js';
import { moveToNotation } from './notation.js';
import { getAIMove, findBestMove } from './ai.js';
import { hashBoard, isThreefoldRepetitionHistory } from './repetition.js';
import { GameBase } from '../shared/game-base.js';
import { getRuleFlag } from '../shared/rule-flags.js';

export class GameController extends GameBase {
  constructor() {
    super();

    this.canvas = document.getElementById(this.getCanvasId());
    this.renderer = this.createRenderer(this.canvas);
    this.turnIndicator = document.getElementById(this.getTurnIndicatorId());
    this.turnIndicatorSub = document.getElementById('turn-indicator-sub');

    this.board = getInitialBoard();
    this.turn = RED;
    this.selected = null;
    this.lastMove = null;
    this.history = [];
    this.moves = [];            // list of notation strings, one per ply
    this.isGameOver = false;

    // Auto-flip board based on current turn (default: enabled for local play)
    this.autoFlipEnabled = true;

    // Local PvE (human vs AI) state. Both null => local two-player hotseat.
    this.aiColor = null;      // colour the AI plays ('r' | 'b')
    this.humanColor = null;   // colour the human plays
    this.aiDifficulty = 'medium';
    this._aiTimer = null;     // pending "AI is thinking" timeout id
    this._aiThinking = false;

    // Phase 3: AI search runs in a Web Worker when available so the board
    // stays interactive during "電腦思考中…". Falls back to the synchronous
    // main-thread search wherever workers are unavailable (GAS inline sandbox,
    // jsdom tests) or when the worker fails/times out.
    this._aiWorker = null;
    this._aiWorkerFailed = false;
    this._aiRequestId = 0;
    this._aiPending = null;   // { id, resolve, reject, timer }

    // Position history for repetition detection (threefold repetition rule)
    this.positionHistory = [];

    // 50-move rule counter (increments on non-capture/non-pawn moves, resets on captures/pawn moves)
    this.moveCount50 = 0;
    this.drawMoveLimit50 = 100; // 50 moves each side = 100 half-moves

    // Render-call guard counter: handleClick must always leave the board
    // rendered after resize() clears the canvas bitmap (prevents blank board
    // / edge-click flash). Incremented in render().
    this._renderCallCount = 0;

    this.init();
    this.recordPosition(); // Record initial position
  }

  // ============================================================
  // ABSTRACT METHOD IMPLEMENTATIONS
  // ============================================================

  getCanvasId() { return 'chess-board'; }
  getTurnIndicatorId() { return 'turn-indicator'; }
  getMoveRecordListId() { return 'move-record-list'; }
  getCopyMovesButtonId() { return 'btn-copy-moves'; }
  getRestartButtonId() { return 'btn-restart'; }
  getUndoButtonId() { return 'btn-undo'; }
  getFlipToggleButtonId() { return 'btn-flip-toggle'; }

  createRenderer(canvas) { return new BoardRenderer(canvas); }
  getInitialBoard() { return getInitialBoard(); }
  getStartingTurn() { return RED; }

  formatMove(move, index) { return move; }

  getMoveRecordRowHTML(moveNum, redMv, blackMv) {
    return `<div class="mv-row"><span class="mv-no">${moveNum}.</span>`
      + `<span class="mv-red">${redMv}</span>`
      + `<span class="mv-black">${blackMv}</span></div>`;
  }

  updateTurnDisplay() {
    // Delegate to updateStatus which handles PvE/hotseat
    this.updateStatus();
  }

  isPvE() {
    return !!(this.aiColor && this.humanColor);
  }

  getAIColor() { return this.aiColor; }
  getHumanColor() { return this.humanColor; }

  // ============================================================
  // PvE SUPPORT
  // ============================================================

  scheduleAIMoveIfNeeded() {
    if (!this.isPvE() || this.isGameOver) return;
    if (this.turn !== this.aiColor) return;
    if (this._aiTimer) return;

    this._aiThinking = true;
    this.updateStatus();

    const thinkDelay = (this.aiDifficulty === 'easy' || this.aiDifficulty === 'beginner') ? 240 : 360;
    this._aiTimer = setTimeout(() => {
      this._aiTimer = null;
      this.aiMove();
    }, thinkDelay);
  }

  // ============================================================
  // AI WORKER (Phase 3) — off-thread search with sync fallback
  // ============================================================

  _getAiWorker() {
    if (this._aiWorkerFailed) return null;
    if (this._aiWorker) return this._aiWorker;
    if (typeof Worker === 'undefined') {
      this._aiWorkerFailed = true;
      return null;
    }
    try {
      const worker = new Worker(new URL('./ai-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (event) => {
        const data = event.data || {};
        const pending = this._aiPending;
        if (!pending || data.id !== pending.id) return; // stale reply — drop
        this._clearAiPending();
        pending.resolve(data);
      };
      worker.onerror = (event) => {
        const pending = this._aiPending;
        this._aiWorkerFailed = true;
        this._destroyAiWorker();
        if (pending) {
          this._clearAiPending();
          pending.reject({ workerError: event && event.message ? event.message : 'worker error' });
        }
      };
      this._aiWorker = worker;
      return worker;
    } catch (err) {
      // Worker construction unavailable (GAS inline sandbox, old browsers).
      this._aiWorkerFailed = true;
      return null;
    }
  }

  _clearAiPending() {
    if (this._aiPending && this._aiPending.timer) {
      clearTimeout(this._aiPending.timer);
    }
    this._aiPending = null;
  }

  // Sends a search request to the worker; resolves with { move } / { error }.
  // A wedged worker (no reply within the timeout) is terminated and the
  // controller falls back to the synchronous search permanently.
  _requestWorkerMove(payload, timeoutMs) {
    const worker = this._getAiWorker();
    if (!worker) return Promise.reject({ workerUnavailable: true });
    const id = ++this._aiRequestId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const pending = this._aiPending;
        this._aiWorkerFailed = true;
        this._destroyAiWorker();
        if (pending && pending.id === id) {
          this._clearAiPending();
          reject({ timeout: true });
        }
      }, timeoutMs);
      this._aiPending = { id, resolve, reject, timer };
      worker.postMessage({ id, ...payload });
    });
  }

  _destroyAiWorker() {
    this._clearAiPending();
    if (this._aiWorker) {
      try { this._aiWorker.terminate(); } catch (_) { /* already gone */ }
      this._aiWorker = null;
    }
  }

  // Compute the AI move: worker first, synchronous fallback on any failure
  // (unavailable / error / timeout). Cancellation propagates so aiMove can
  // return silently without triggering the fallback.
  async _computeAiMove() {
    const payload = {
      board: this.board.map((row) => row.slice()),
      color: this.turn,
      difficulty: this.aiDifficulty,
      history: this.positionHistory.slice()
    };
    const worker = this._getAiWorker();
    if (worker) {
      try {
        const result = await this._requestWorkerMove(payload, 6000);
        if (result && result.error) throw new Error(result.error);
        return result ? result.move : null;
      } catch (err) {
        if (err && err.cancelled) throw err;
        console.error('AI worker search failed, falling back to main thread:', err);
      }
    }
    return findBestMove(payload.board, payload.color, payload.difficulty, payload.history);
  }

  cancelPendingAI() {
    if (this._aiTimer) {
      clearTimeout(this._aiTimer);
      this._aiTimer = null;
    }
    if (this._aiPending) {
      const pending = this._aiPending;
      this._clearAiPending();
      pending.reject({ cancelled: true });
    }
    this._aiThinking = false;
  }

  async aiMove() {
    this._aiThinking = false;
    if (!this.isPvE() || this.isGameOver) return;
    if (this.turn !== this.aiColor) return;

    let move = null;
    try {
      move = await this._computeAiMove();
    } catch (err) {
      if (err && err.cancelled) return;
      console.error('AI move calculation failed:', err);
    }

    if (!move || !move.from || !move.to) {
      // AI has no legal moves: checkmated or stalemated. Delegate to
      // checkGameState() so the isGameOver flag and 絕殺！/和局！ overlay
      // are shown even though the AI never made a move.
      this.checkGameState();
      this.updateStatus();
      if (!this.isGameOver) {
        // The search failed (returned null or threw) on a NON-terminal
        // position — the AI still has legal moves but couldn't pick one.
        // Without this, the game freezes: it's still the AI's turn,
        // handleClick() blocks human input, and nothing reschedules the AI.
        // Reschedule so the AI retries instead of leaving the match stuck.
        this.scheduleAIMoveIfNeeded();
      }
      return;
    }

    this.makeMove(move.from, move.to);
  }

  // ============================================================
  // GAME LOGIC
  // ============================================================

  handleClick(e) {
    if (this.isGameOver) return;

    const pve = this.isPvE();
    if (pve && (this._aiThinking || this.turn === this.aiColor)) return;

    this.renderer.resize();

    // After resize() clears the canvas bitmap, handleClick MUST leave the
    // board rendered. Track render calls so any early-return path that skips
    // repainting is caught (board starts blank / edge-click flash).
    const renderCallsBefore = this._renderCallCount;

    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const isFlipped = this.autoFlipEnabled && (this.turn === BLACK);
    const cell = this.renderer.getCellFromPoint(x, y, isFlipped);
    if (!cell) {
      // Click outside the board (board edge): resize() cleared the canvas
      // bitmap, so re-render to repaint the board and avoid a blank screen.
      // CODE GUARD: this.render() MUST NOT be removed — without it, clicking
      // outside the board leaves a blank/black canvas until the next render.
      this.render();
      if (this._renderCallCount <= renderCallsBefore) {
        throw new Error(
          'Chinese Chess CODE GUARD: edge-click handleClick exited without rendering the board'
        );
      }
      return;
    }

    const { row, col } = cell;
    const piece = this.board[row][col];
    const activeColor = pve ? this.humanColor : this.turn;

    if (this.selected) {
      if (this.selected.row === row && this.selected.col === col) {
        this.selected = null;
      } else if (piece && piece.startsWith(activeColor)) {
        this.selected = { row, col };
      } else if (isValidMoveStrict(this.board, this.selected.row, this.selected.col, row, col, this.turn)) {
        this.makeMove(this.selected, { row, col });
        // makeMove() renders internally; guard that a render happened.
        if (this._renderCallCount <= renderCallsBefore) {
          throw new Error(
            'Chinese Chess CODE GUARD: makeMove handleClick path exited without rendering the board'
          );
        }
        return;
      }
    } else if (piece && piece.startsWith(activeColor)) {
      this.selected = { row, col };
    }

    this.render();
    // CODE GUARD: handleClick must always leave the board rendered after
    // resize() cleared the canvas bitmap. If this trips, a path returned
    // without repainting — restore the this.render() call to prevent the
    // blank-board / edge-click flash regression.
    if (this._renderCallCount <= renderCallsBefore) {
      throw new Error(
        'Chinese Chess CODE GUARD: handleClick exited without rendering the board'
      );
    }
  }

  makeMove(from, to) {
    this.history.push({
      board: JSON.parse(JSON.stringify(this.board)),
      turn: this.turn,
      lastMove: this.lastMove,
      moveCount50: this.moveCount50
    });

    // Record this move in traditional notation BEFORE mutating the board.
    const notation = moveToNotation(this.board, from, to);
    this._lastNotation = notation;
    if (notation) this.moves.push(notation);

    const targetPiece = this.board[to.row][to.col];
    const piece = this.board[from.row][from.col];

    if (targetPiece) {
      sounds.playCapture();
    } else {
      sounds.playMove();
    }

    // 50-move rule: reset counter on capture or pawn move, otherwise increment
    const pieceType = piece ? piece[2] : null; // e.g., 'r', 'c', 'n', 'a', 'b', 'p', 'k'
    if (targetPiece || pieceType === 'p') {
      this.moveCount50 = 0;
    } else {
      this.moveCount50 = (this.moveCount50 || 0) + 1;
    }

    this.board[to.row][to.col] = piece;
    this.board[from.row][from.col] = null;

    this.lastMove = { from, to };
    this.selected = null;
    this.turn = this.turn === RED ? BLACK : RED;

    // Record position for repetition detection
    this.recordPosition();

    this.checkGameState();
    this.render();
    this.renderMoveRecord();

    // Local PvE: hand the turn over to the AI whenever it is the AI's move.
    this.scheduleAIMoveIfNeeded();
  }

  // Record current position for repetition detection
  recordPosition() {
    this.positionHistory.push(hashBoard(this.board, this.turn));
  }

  // Override undo for PvE support
  undoGameSpecific() {
    // PvE: one "undo" must take back the AI reply AND the player's own move,
    // otherwise the AI would instantly replay into the same position.
    const targetTurn = this.isPvE() ? this.humanColor : null;

    do {
      const lastState = this.history.pop();
      if (!lastState) break;
      this.board = lastState.board;
      this.turn = lastState.turn;
      this.lastMove = lastState.lastMove;
      // Restore 50-move rule counter
      if (typeof lastState.moveCount50 === 'number') {
        this.moveCount50 = lastState.moveCount50;
      }
      if (this.moves.length > 0) this.moves.pop();
      // Also pop position history (one entry per ply)
      if (this.positionHistory.length > 0) this.positionHistory.pop();
    } while (targetTurn && this.turn !== targetTurn && this.history.length > 0);

    this.selected = null;
    this.isGameOver = false;
    this.clearOverlay();
    this.updateStatus();
    this.render();
    this.renderMoveRecord();
  }

  checkGameState() {
    const checking = isInCheck(this.board, this.turn);
    const legalMoves = getAllLegalMoves(this.board, this.turn);

    // Check for threefold repetition (draw) when the variant enables it.
    if (getRuleFlag('chess', 'threefoldRepetition')) {
      const currentHash = hashBoard(this.board, this.turn);
      if (isThreefoldRepetitionHistory(this.positionHistory, currentHash)) {
        this.isGameOver = true;
        this.onTerminal({ winnerColor: null, winner: '和局', reason: 'repetition', checking: false });
        return;
      }
    }

    // 50-move rule check (draw if 100 half-moves without capture or pawn move)
    if (getRuleFlag('chess', 'fiftyMoveRule') && this.moveCount50 >= this.drawMoveLimit50) {
      this.isGameOver = true;
      this.onTerminal({ winnerColor: null, winner: '和局', reason: 'fifty-move', checking: false });
      return;
    }

    if (legalMoves.length === 0) {
      this.isGameOver = true;
      const winnerColor = this.turn === RED ? BLACK : RED;
      const winner = winnerColor === RED ? '紅方' : '黑方';
      this.onTerminal({ winnerColor, winner, reason: checking ? 'checkmate' : 'stalemate', checking });
    } else if (checking) {
      const attacker = this.turn === RED ? '黑方' : '紅方';
      const defender = this.turn === RED ? '紅方' : '黑方';

      this.updateStatus(`${attacker}叫將，${defender}須應將！`, 'check');
      this.triggerOverlay('將軍！', null, { startDelay: 1200, fadeDuration: 1000 });
      sounds.playCheck();
    } else {
      this.updateStatus();
    }
  }

  onTerminal({ winnerColor, winner, reason, checking }) {
    this.setRestartAttention(true);

    // Handle draw by 50-move rule
    if (reason === 'fifty-move') {
      const title = '和局！';
      const subtitle = '五十手規則 (無吃子/兵行 100 手)';

      if (this.isPvE()) {
        this.updateStatus('和局！', 'draw');
        this.triggerOverlay(title, subtitle, { persist: true });
        sounds.playDraw();
        return;
      }

      this.updateStatus(`和局！${subtitle}`, 'draw');
      this.triggerOverlay(title, subtitle, { persist: true });
      sounds.playDraw();
      return;
    }

    // Handle draw by repetition
    if (reason === 'repetition') {
      const title = '和局！';
      const subtitle = '三次重複局面 (三折重複)';

      if (this.isPvE()) {
        this.updateStatus('和局！', 'draw');
        this.triggerOverlay(title, subtitle, { persist: true });
        sounds.playDraw();
        return;
      }

      this.updateStatus(`和局！${subtitle}`, 'draw');
      this.triggerOverlay(title, subtitle, { persist: true });
      sounds.playDraw();
      return;
    }

    const title = reason === 'stalemate' ? '困斃！' : '絕殺！';

    if (this.isPvE()) {
      const humanWon = winnerColor === this.humanColor;
      this.updateStatus(humanWon ? '你贏了！' : 'AI 獲勝！', 'winner');
      this.triggerOverlay(
        title,
        humanWon ? '恭喜，你擊敗了 AI' : 'AI 獲勝，再接再厲',
        { persist: true }
      );
      sounds.playWin();
      return;
    }

    if (reason === 'stalemate') {
      this.updateStatus(`困斃！${winner}獲勝！`, 'winner');
      this.triggerOverlay('困斃！', `${winner}勝出`, { persist: true });
    } else {
      this.updateStatus(`絕殺！${winner}獲勝！`, 'winner');
      this.triggerOverlay('絕殺！', `${winner}勝出`, { persist: true });
    }
    sounds.playWin();
  }

  updateStatus(customMsg = null, type = null) {
    // Keep the name-bar turn marker in sync with every status change
    this.updatePlayerTurnHighlight();
    if (customMsg) {
      this.turnIndicator.textContent = customMsg;
      this.turnIndicator.className = type === 'check' ? 'turn check' : 'turn winner';
      this.turnIndicatorSub.textContent = '';
      return;
    }

    if (this.isPvE()) {
      const aiTurn = this._aiThinking || this.turn === this.aiColor;
      this.turnIndicator.className = this.turn === RED ? 'turn red' : 'turn black';
      if (aiTurn) {
        this.turnIndicator.textContent = '電腦思考中…';
        this.turnIndicatorSub.textContent = '(電腦正在計算走法，請稍候)';
      } else {
        this.turnIndicator.textContent = '輪到你了';
        this.turnIndicatorSub.textContent = '(請選擇您要移動的棋子)';
      }
      return;
    }

    if (this.turn === RED) {
      this.turnIndicator.className = 'turn red';
      this.turnIndicator.textContent = '紅方走棋';
      this.turnIndicatorSub.textContent = '(紅方請移動棋子)';
    } else {
      this.turnIndicator.className = 'turn black';
      this.turnIndicator.textContent = '黑方走棋';
      this.turnIndicatorSub.textContent = '(黑方請移動棋子)';
    }
  }

  getKingPos(color) {
    const target = `${color}_k`;
    for (let r = 0; r < 10; r++) {
      for (let c = 3; c <= 5; c++) {
        if (this.board[r][c] === target) return { row: r, col: c };
      }
    }
    return null;
  }

  // Override renderMoveRecord to use base class implementation
  // The base class uses getMoveRecordRowHTML which we implemented

  renderPlayerNames(redName, blackName, mySide) {
    const bar = document.getElementById('player-name-bar');
    const redEl = document.getElementById('name-red');
    const blackEl = document.getElementById('name-black');
    if (!bar) return;
    bar.classList.remove('hidden');
    if (redEl) {
      redEl.textContent = redName ? `紅 ${redName}` : '紅方';
      redEl.classList.toggle('me', mySide === 'red');
    }
    if (blackEl) {
      blackEl.textContent = blackName ? `黑 ${blackName}` : '黑方';
      blackEl.classList.toggle('me', mySide === 'black');
    }
    this.updatePlayerTurnHighlight();
  }

  updatePlayerTurnHighlight() {
    const redEl = document.getElementById('name-red');
    const blackEl = document.getElementById('name-black');
    if (!redEl || !blackEl) return;
    const active = this.isGameOver ? null : this.turn;
    redEl.classList.toggle('turn-active', active === RED);
    blackEl.classList.toggle('turn-active', active === BLACK);
  }

  render() {
    this._renderCallCount = (this._renderCallCount || 0) + 1;
    this.renderer.resize();
    const inCheck = isInCheck(this.board, this.turn);
    const kingPos = inCheck ? this.getKingPos(this.turn) : null;

    const isFlipped = this.autoFlipEnabled && (this.turn === BLACK);

    this.renderer.draw(
      this.board,
      this.selected,
      this.lastMove,
      kingPos,
      this.overlayText,
      this.overlayAlpha,
      this.isGameOver,
      isFlipped
    );
  }

  // Override resetGameSpecificState for Chinese Chess
  resetGameSpecificState() {
    this.positionHistory = [];
    this.moveCount50 = 0;
    this.recordPosition();
  }

  // Configure AI for PvE
  configureAI({ aiColor = BLACK, humanColor = RED, difficulty = 'medium' } = {}) {
    this.cancelPendingAI();
    this.aiColor = aiColor === RED ? RED : BLACK;
    this.humanColor = this.aiColor === RED ? BLACK : RED;
    this.aiDifficulty = difficulty || 'medium';

    this.autoFlipEnabled = false;
    this.selected = null;

    // Defensive: ensure a fresh PvE match isn't stained by a previous
    // game-over state if configureAI() is ever reused on an existing
    // controller (currently always called on a fresh GameController).
    this.isGameOver = false;
    this.clearOverlay();

    this.resetGameSpecificState();

    this.updateStatus();
    this.render();
    this.scheduleAIMoveIfNeeded();
  }

  // Configure for hotseat
  configureHotseat() {
    this.cancelPendingAI();
    this.aiColor = null;
    this.humanColor = null;
    this.autoFlipEnabled = true;
    const flipBtn = document.getElementById('btn-flip-toggle');
    if (flipBtn) {
      flipBtn.textContent = '翻轉棋盤: 開';
      flipBtn.classList.add('active');
    }

    this.resetGameSpecificState();

    this.updateStatus();
    this.render();
  }

  // Clean up audio context + AI worker on teardown
  cleanupAudio() {
    // Worker termination must happen on teardown so a discarded controller
    // (game switch / back to menu) never leaves a search thread running.
    this._destroyAiWorker();
    sounds.cleanup();
  }
}

export function initChessGame() {
  return new GameController();
}
// #endregion