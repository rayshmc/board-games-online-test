// tests/doudizhu-controller.test.js
// Controller-level simulations: full hotseat game, full PvE game (both AI
// seats), and the card-removal / display-owner behaviors.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { JSDOM } from 'jsdom';
import { createCanvas } from '@napi-rs/canvas';
import {
  RANK_VALUE,
  validatePlay
} from '../doudizhu/rules.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// DOM bootstrap (must happen before the game modules are imported)
// ---------------------------------------------------------------------------

const html = `<!doctype html><html><body>
  <section id="view-doudizhu">
    <span id="doudizhu-turn-indicator" class="turn">叫牌階段</span>
    <span id="doudizhu-hint-play"></span>
    <div id="doudizhu-player-name-bar" class="player-name-bar hidden"></div>
    <div id="doudizhu-spectator-banner" class="spectator-banner hidden"></div>
    <div class="board-wrap"><canvas id="doudizhu-board" width="800" height="600"></canvas></div>
    <div id="doudizhu-move-record-panel" class="move-record-panel">
      <div class="move-record-title">出牌記錄 <button id="btn-copy-doudizhu-moves" class="btn-copy-moves hidden">複製記錄</button></div>
      <div id="doudizhu-move-record-list" class="move-record-list"></div>
    </div>
    <div id="online-side-column-doudizhu" class="online-side-column hidden"></div>
    <div class="controls">
      <button id="btn-doudizhu-restart" class="btn">重開</button>
      <button id="btn-doudizhu-undo" class="btn">悔棋</button>
      <button id="btn-doudizhu-surrender" class="btn btn-danger hidden">認輸</button>
      <button id="btn-doudizhu-bid1" class="btn" style="display:none;">1分</button>
      <button id="btn-doudizhu-bid2" class="btn" style="display:none;">2分</button>
      <button id="btn-doudizhu-bid3" class="btn" style="display:none;">3分</button>
      <button id="btn-doudizhu-pass-bid" class="btn" style="display:none;">不叫</button>
      <button id="btn-doudizhu-play" class="btn" style="display:none;">出牌</button>
      <button id="btn-doudizhu-pass" class="btn" style="display:none;">不出</button>
    </div>
  </section>
</body></html>`;

const dom = new JSDOM(html, { pretendToBeVisual: true, url: 'http://localhost/' });

global.window = dom.window;
global.document = dom.window.document;
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });
global.localStorage = dom.window.localStorage;
global.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
global.HTMLElement = dom.window.HTMLElement;

// jsdom has no 2D canvas: back it with @napi-rs/canvas so the renderer works.
dom.window.HTMLCanvasElement.prototype.getContext = function getContext() {
  if (!this.__ctx) {
    const w = Math.max(this.width || 0, 320);
    const h = Math.max(this.height || 0, 240);
    this.__ctx = createCanvas(w, h).getContext('2d');
  }
  return this.__ctx;
};

// Audio is unavailable under Node: mute it.
const audioMod = await import('../doudizhu/audio.js');
audioMod.sounds.setEnabled(false);

const { DouDizhuGame } = await import('../doudizhu/game-controller.js');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function newGame() {
  return new DouDizhuGame();
}

function bidButtonVisible(game, id) {
  const el = document.getElementById(id);
  return el && el.style.display !== 'none';
}

function allBidButtonsVisible(game) {
  return ['btn-doudizhu-bid1', 'btn-doudizhu-bid2', 'btn-doudizhu-bid3', 'btn-doudizhu-pass-bid']
    .every((id) => bidButtonVisible(game, id));
}

function allBidButtonsHidden(game) {
  return ['btn-doudizhu-bid1', 'btn-doudizhu-bid2', 'btn-doudizhu-bid3', 'btn-doudizhu-pass-bid']
    .every((id) => !bidButtonVisible(game, id));
}

/**
 * Find the smallest index in hand whose single card beats the given move.
 * Returns -1 when nothing beats it.
 */
function findSingleToBeat(hand, lastPlay) {
  let bestIdx = -1;
  for (let i = 0; i < hand.length; i++) {
    const trial = validatePlay([hand[i]], lastPlay);
    if (trial.valid) {
      if (bestIdx === -1 || RANK_VALUE[hand[i].rank] < RANK_VALUE[hand[bestIdx].rank]) {
        bestIdx = i;
      }
    }
  }
  return bestIdx;
}

/**
 * Hotseat greedy loop: every seat plays its smallest valid single (or passes).
 * Runs until the game is over or the step budget runs out.
 */
async function playHotseatToEnd(game, maxSteps = 400) {
  for (let step = 0; step < maxSteps; step++) {
    if (game.isGameOver) return step;
    if (game.phase !== 'playing') throw new Error(`Unexpected phase ${game.phase} at step ${step}`);

    const actor = game.getDisplayedHandOwner();
    const hand = game.hands[actor];
    if (hand.length === 0) throw new Error(`Player ${actor} has empty hand but game not over`);

    const beatIdx = findSingleToBeat(hand, game.lastPlay);
    if (beatIdx === -1) {
      game.onPass(); // must be allowed: someone already played
    } else {
      game.handleCardSelect(beatIdx);
      assert(game.selectedIndices.has(beatIdx), `player ${actor} selection should stick`);
      game.onPlay();
    }
  }
  return -1;
}

console.log('Running Dou Dizhu controller tests...');

// ---------------------------------------------------------------------------
// Test 1: Hotseat — bidding for all 3 humans + full game to completion
// ---------------------------------------------------------------------------

{
  const game = newGame();
  game.configureHotseat();
  assert(game.phase === 'bidding', 'hotseat starts in bidding');
  assert(game.isPvE() === false, 'hotseat is not PvE');
  assert(allBidButtonsVisible(game), 'bid buttons visible on player 0 turn (hotseat)');

  // Player 0 bids the max (3) -> bidding ends immediately, player 0 is landlord.
  game.onBid3();
  assert(game.phase === 'playing', 'bidding ended after bid of 3');
  assert(game.landlordIndex === 0, 'player 0 became landlord');
  assert(game.hands[0].length === 20, `landlord holds 20 cards, got ${game.hands[0].length}`);
  assert(game.hands[1].length === 17 && game.hands[2].length === 17, 'farmers keep 17 cards');
  assert(allBidButtonsHidden(game), 'bid buttons hidden during playing');
  assert(game.renderer.isCurrentPlayerTurn() === true, 'hotseat renderer shows action buttons');

  const steps = await playHotseatToEnd(game);
  assert(steps >= 0, `hotseat game should finish within budget (took >400 steps)`);
  assert(game.isGameOver === true, 'hotseat game reached game over');
  assert(game.winner === 'landlord' || game.winner === 'farmers', 'winner recorded');
  assert(allBidButtonsHidden(game), 'bid buttons hidden after game over');
  console.log(`  hotseat full game finished in ${steps} steps, winner=${game.winner}`);
}

// ---------------------------------------------------------------------------
// Test 1b: Hint play text shows card combination in Traditional Chinese (not English)
// ---------------------------------------------------------------------------

{
  const game = newGame();
  game.configureHotseat();
  game.onBid3(); // player 0 becomes landlord, phase -> playing, player 0 leads
  assert(game.phase === 'playing', 'playing phase after bid 3');
  assert(game.currentPlayer === 0, 'landlord (player 0) leads');

  const hand = game.hands[0];
  const beatIdx = findSingleToBeat(hand, game.lastPlay);
  assert(beatIdx !== -1, 'landlord should have a valid lead play');

  game.handleCardSelect(beatIdx);
  assert(game.selectedIndices.has(beatIdx), 'selection should stick');
  game.onPlay();

  const hintEl = document.getElementById('doudizhu-hint-play');
  assert(hintEl, 'doudizhu-hint-play element exists');
  const hint = hintEl.textContent;
  assert(hint, 'hint play text should be set after a play');

  // Card combination must be Traditional Chinese, never the English type key.
  for (const en of ['bomb', 'rocket', 'single', 'pair', 'three', 'straight']) {
    assert(!hint.toLowerCase().includes(en), `hint must not contain English "${en}": ${hint}`);
  }
  // Should contain at least one CJK (Chinese) character.
  assert(/[\u4e00-\u9fff]/.test(hint), `hint should contain Chinese text: ${hint}`);
  console.log(`  hint play text: ${hint}`);
}

// ---------------------------------------------------------------------------
// Test 2: Hotseat — each player sees and plays their OWN hand
// ---------------------------------------------------------------------------

{
  const game = newGame();
  game.configureHotseat();

  // Everyone passes -> misdeal path must NOT be triggered if one player bids.
  game.onPassBid(); // player 0
  assert(game.currentPlayer === 1, 'after player 0 pass, player 1 bids');
  assert(allBidButtonsVisible(game), 'bid buttons still visible for player 1 (hotseat)');

  game.onBid2(); // player 1 bids 2
  assert(game.currentPlayer === 2, 'after player 1 bid, player 2 decides');

  game.onPassBid(); // player 2 passes -> player 0 gets one more chance
  assert(game.currentPlayer === 0, 'player 0 may overbid after the raise');
  assert(allBidButtonsVisible(game), 'bid buttons visible on player 0 second chance');

  game.onPassBid(); // player 0 passes -> bidding ends, player 1 is landlord
  assert(game.phase === 'playing', 'bidding ended after the follow-up pass');
  assert(game.landlordIndex === 1, 'player 1 became landlord');
  assert(game.hands[1].length === 20, 'landlord (player 1) holds 20 cards');

  // Player 1 (landlord) leads. Displayed hand must now belong to player 1.
  assert(game.getDisplayedHandOwner() === 1, 'displayed hand owner is current player');
  game.handleCardSelect(0);
  game.onPlay();
  assert(game.hands[1].length === 19, 'player 1 played one card');
  assert(game.currentPlayer === 2, 'turn advanced to player 2');
  assert(game.getDisplayedHandOwner() === 2, 'display switched to player 2');
  assert(game.selectedIndices.size === 0, 'selection cleared on hand switch');

  // Player 2 beats (or passes), then player 0 must be able to act as well.
  const step = async () => {
    const hand2 = game.hands[2];
    const idx = findSingleToBeat(hand2, game.lastPlay);
    if (idx === -1) game.onPass();
    else { game.handleCardSelect(idx); game.onPlay(); }
  };
  await step();
  if (!game.isGameOver) {
    assert(game.getDisplayedHandOwner() === 0, 'display switched to player 0');
    const hand0 = game.hands[0];
    const idx0 = findSingleToBeat(hand0, game.lastPlay);
    if (idx0 === -1) game.onPass();
    else { game.handleCardSelect(idx0); game.onPlay(); }
    assert(game.hands[0].length < 17 || game.lastPlay === null, 'player 0 acted from their own hand');
  }
  console.log('  hotseat per-player hands verified');
}

// ---------------------------------------------------------------------------
// Test 3: PvE — BOTH AI seats act (no stall), human plays, game completes
// ---------------------------------------------------------------------------

{
  const game = newGame();
  game.configureAI({ aiIndex: 1, humanIndex: 0, difficulty: 'easy' });
  assert(game.isPvE() === true, 'PvE mode active');
  assert(allBidButtonsVisible(game), 'bid buttons visible on human bidding turn');

  // Human immediately bids 3 -> landlord, bidding ends.
  game.onBid3();
  assert(game.phase === 'playing' && game.landlordIndex === 0, 'human is landlord');

  // Drive the game: human plays smallest single on their turn; AI seats must
  // act automatically. A stall (turn not advancing) fails the test.
  let stalled = false;
  for (let step = 0; step < 300 && !game.isGameOver; step++) {
    if (game.currentPlayer === 0) {
      const hand = game.hands[0];
      if (hand.length === 0) break;
      const idx = findSingleToBeat(hand, game.lastPlay);
      if (idx === -1) {
        game.onPass();
      } else {
        game.handleCardSelect(idx);
        game.onPlay();
        if (!game.isGameOver && game.currentPlayer !== 0) {
          assert(game._aiTimer !== null, 'AI should wait for its think delay instead of acting instantly');
        }
      }
    } else {
      // AI turn: wait for the AI think timer (easy: 500-1000ms).
      const before = { player: game.currentPlayer, plays: game.playHistory.length };
      await sleep(1400);
      const after = { player: game.currentPlayer, plays: game.playHistory.length };
      if (after.player === before.player && after.plays === before.plays && !game.isGameOver) {
        stalled = true;
        break;
      }
    }
  }
  assert(!stalled, `PvE stalled at player ${game.currentPlayer} — AI did not act`);
  assert(game.isGameOver === true, `PvE game completed (last state: phase=${game.phase}, winner=${game.winner})`);
  console.log(`  PvE full game finished, winner=${game.winner}, score=${game.score}`);
}

// ---------------------------------------------------------------------------
// Test 4: PvE — human CANNOT act outside their turn
// ---------------------------------------------------------------------------

{
  const game = newGame();
  game.configureAI({ aiIndex: 1, humanIndex: 0, difficulty: 'easy' });
  game.onBid3();

  // During AI turn (immediately after human play) card selection must be ignored.
  // Force the state: pretend it's an AI's turn by direct state manipulation.
  game.currentPlayer = 1;
  const sel = game.selectedIndices;
  game.handleCardSelect(0);
  assert(sel.size === 0, 'selection blocked on AI turn (PvE)');
  game.onPlay();
  assert(game.playHistory.length === 0, 'play blocked on AI turn (PvE)');
  game.onPass();
  assert(game.playHistory.length === 0, 'pass blocked on AI turn (PvE)');
  game.onBid3();
  assert(game.phase === 'playing', 'bid blocked outside bidding');
}

// ---------------------------------------------------------------------------
// Test 5: makePlay removes exactly the requested cards (identity + copies)
// ---------------------------------------------------------------------------

{
  const game = newGame();
  game.configureHotseat();
  game.landlordIndex = 0;
  game.hands[0] = [
    { rank: '3', suit: '♠' }, { rank: '3', suit: '♥' },
    { rank: '3', suit: '♣' }, { rank: '3', suit: '♦' },
    { rank: '5', suit: '♠' }
  ];
  game.phase = 'playing';

  // Play a COPY of three 3s (as would arrive from Firebase).
  const cards = [
    { rank: '3', suit: '♠' }, { rank: '3', suit: '♥' }, { rank: '3', suit: '♣' }
  ];
  const validation = validatePlay(cards, null);
  assert(validation.valid, 'three of a kind validates');
  game.makePlay(0, cards, validation);

  assert(game.hands[0].length === 2, `hand should have 2 cards left, got ${game.hands[0].length}`);
  assert(
    game.hands[0][0].rank === '3' && game.hands[0][0].suit === '♦' &&
    game.hands[0][1].rank === '5',
    'exactly the played cards were removed'
  );
  assert(game.lastPlay.type === 'three' && game.lastPlay.playerIndex === 0, 'play recorded');
  console.log('  makePlay copy-removal verified');
}

// ---------------------------------------------------------------------------
// Test 6: restart re-deals and resets (no board-reset corruption)
// ---------------------------------------------------------------------------

{
  const game = newGame();
  game.configureHotseat();
  game.onBid3();
  assert(game.phase === 'playing');
  game.restart(); // shared toolbar button calls this
  assert(game.phase === 'bidding', 'restart returns to bidding');
  assert(game.playHistory.length === 0, 'history cleared');
  assert(game.landlordIndex === -1, 'landlord reset');
  assert(game.hands[0].length === 17, 'hands re-dealt');
  console.log('  restart re-deal verified');
}

console.log('All Dou Dizhu controller tests passed!');
