// tests/gomoku-controller.test.js
// Controller-level test: rejected moves must still re-render so the canvas
// is never left blank (black screen). Regression test for the Gomoku black
// screen bug when Black plays a forbidden 6th stone in a row (overline).

import { GomokuGame } from '../gomoku/game-controller.js';
import { getInitialBoard, BLACK } from '../gomoku/configurable-rules.js';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, got ${actual}`);
  }
}

// Minimal 2D canvas rendering context mock sufficient for BoardRenderer.draw/resize.
function mockCtx() {
  return {
    setTransform: () => {},
    scale: () => {},
    clearRect: () => {},
    fillRect: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    stroke: () => {},
    arc: () => {},
    fill: () => {},
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 0,
    save: () => {},
    restore: () => {},
    textAlign: '',
    textBaseline: '',
    fillText: () => {},
    measureText: () => ({ width: 0 })
  };
}

// Minimal canvas mock sufficient for getBoundingClientRect + getContext.
function mockCanvas() {
  const ctx = mockCtx();
  const listeners = {};
  return {
    getContext: () => ctx,
    getBoundingClientRect: () => ({ width: 400, height: 400, left: 0, top: 0 }),
    parentElement: null,
    width: 400,
    height: 400,
    clientWidth: 400,
    clientHeight: 400,
    style: {},
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeEventListener: (type, fn) => { delete listeners[type]; },
    dispatchEvent: () => true
  };
}

// requestAnimationFrame is used by GameBase.init; mock it for Node.
if (typeof global.requestAnimationFrame === 'undefined') {
  global.requestAnimationFrame = (fn) => setTimeout(fn, 0);
  global.cancelAnimationFrame = (id) => clearTimeout(id);
}

console.log('Running Gomoku controller tests (black screen regression)...');

// Patch document.getElementById so GomokuGame can construct its canvas/renderer.
// Must be a regular function (not arrow) so jsdom's brand check sees `this` as the Document.
const origGetElementById = global.document.getElementById;
let renderCallCount = 0;
global.document.getElementById = function(id) {
  if (id === 'gomoku-board') return mockCanvas();
  if (id === 'gomoku-turn-indicator') return { textContent: '', className: '', classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false } };
  return origGetElementById.call(this, id);
};

// requestAnimationFrame is used by GameBase.init; mock it for Node (global + window).
if (typeof global.requestAnimationFrame === 'undefined') {
  global.requestAnimationFrame = (fn) => setTimeout(fn, 0);
  global.cancelAnimationFrame = (id) => clearTimeout(id);
}
if (typeof global.window.requestAnimationFrame === 'undefined') {
  global.window.requestAnimationFrame = global.requestAnimationFrame;
  global.window.cancelAnimationFrame = global.cancelAnimationFrame;
}

const game = new GomokuGame();

// Spy on render to detect whether the canvas is re-drawn after a rejected move.
const origRender = game.render.bind(game);
game.render = (...args) => {
  renderCallCount++;
  return origRender(...args);
};

// Build a board with 5 black stones horizontally at row 7, cols 1..5.
// Playing at col 6 makes 6-in-a-row -> forbidden overline for Black.
const board = getInitialBoard();
for (let c = 1; c <= 5; c++) board[7][c] = BLACK;

// Replace the game's board with the forbidden-setup board.
game.board = board;
game.turn = BLACK;

renderCallCount = 0;
const result = game.makeMove(7, 6);

assertEqual(result.success, false, 'forbidden overline move is rejected');
assertEqual(result.forbidden, true, 'rejected move reports forbidden flag');
assertEqual(game.board[7][6], null, 'forbidden move does not mutate the board');
// THE BLACK SCREEN BUG: resize() cleared the canvas, so render MUST still be
// called on a rejected move, otherwise the canvas stays blank.
assert(renderCallCount >= 1, 'render is called even on a rejected move (canvas not left blank)');

// Edge-click / board-edge regression: clicking outside the board clears the
// canvas via resize() but must still re-render so the board is not left blank.
renderCallCount = 0;
// Click at (10000, 10000) — outside the board → getCellFromPoint returns null.
game.handleClick({ clientX: 10000, clientY: 10000 });
assert(renderCallCount >= 1, 'edge click re-renders board (canvas not left blank)');

global.document.getElementById = origGetElementById;

console.log('All Gomoku controller tests passed!');
