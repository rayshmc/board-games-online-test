// tests/game-base-teardown.test.js
// GameBase.init() paints immediately (no blank board) and schedules one
// guarded deferred frame that a racing teardown can cancel.

import { JSDOM } from 'jsdom';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, got ${actual}`);
  }
}

console.log('Running game base teardown tests...');

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
global.window = dom.window;
global.document = dom.window.document;

// Controllable frame queue so the test decides when the deferred init frame runs.
let nextFrameId = 1;
const pendingFrames = new Map();
globalThis.requestAnimationFrame = (callback) => {
  const id = nextFrameId++;
  pendingFrames.set(id, callback);
  return id;
};
globalThis.cancelAnimationFrame = (id) => {
  pendingFrames.delete(id);
};

const { GameBase } = await import('../shared/game-base.js');

class StubGame extends GameBase {
  constructor() {
    super();
    this.resizeCount = 0;
    this.renderCount = 0;
    this.renderer = {
      resize: () => { this.resizeCount++; },
      destroy: () => {}
    };
    this.canvas = null;
  }

  getCanvasId() { return 'stub-canvas'; }
  getTurnIndicatorId() { return 'stub-turn-indicator'; }
  getMoveRecordListId() { return 'stub-move-record'; }
  getCopyMovesButtonId() { return 'stub-copy'; }
  getRestartButtonId() { return 'stub-restart'; }
  getUndoButtonId() { return 'stub-undo'; }
  createRenderer() { return this.renderer; }
  getInitialBoard() { return []; }
  getStartingTurn() { return 'r'; }
  updateTurnDisplay() {}
  render() { this.renderCount++; }
  renderPlayerNames() {}
  renderMoveRecord() {}
  updateStatus() {}
  setRestartAttention() {}
}

// Normal path: init paints immediately and schedules one deferred frame that
// is a no-op once painted (teardown can still cancel it).
{
  pendingFrames.clear();
  const game = new StubGame();
  game.init();
  assertEqual(game.resizeCount, 1, 'init resizes the renderer immediately');
  assertEqual(game.renderCount, 1, 'init renders the board immediately');
  assertEqual(pendingFrames.size, 1, 'init schedules exactly one deferred frame');
  for (const callback of [...pendingFrames.values()]) callback();
  assertEqual(game.resizeCount, 1, 'deferred frame is a no-op after immediate paint');
  assertEqual(game.renderCount, 1, 'deferred frame does not re-render after immediate paint');
  game.teardown();
}

// Teardown before the frame runs must cancel it.
{
  pendingFrames.clear();
  const game = new StubGame();
  game.init();
  game.teardown();
  assertEqual(pendingFrames.size, 0, 'teardown cancels the pending init frame');
  game.teardown(); // teardown must stay idempotent
}

// Defensive: a frame that already queued (or escaped cancellation) must be
// harmless after teardown instead of throwing on the cleared renderer.
// init() now paints immediately, so counts start at 1; the deferred frame is
// a no-op once painted.
{
  pendingFrames.clear();
  const game = new StubGame();
  game.init();
  const staleCallback = [...pendingFrames.values()][0];
  game.teardown();
  let threw = null;
  try {
    staleCallback();
  } catch (err) {
    threw = err;
  }
  assertEqual(threw, null, 'stale init frame after teardown does not throw');
  assertEqual(game.resizeCount, 1, 'stale init frame does not resize again (already painted)');
  assertEqual(game.renderCount, 1, 'stale init frame does not render again (already painted)');
}

console.log('All game base teardown tests passed!');
