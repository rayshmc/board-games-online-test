// tests/repetition.test.js
// Tests for Xiangqi position identity and threefold repetition handling.

import { getInitialBoard, RED, BLACK } from '../chinese-chess/rules.js';
import {
  hashBoard,
  isThreefoldRepetition,
  isThreefoldRepetitionHistory,
  ensureCurrentPosition
} from '../chinese-chess/repetition.js';
import { GameController } from '../chinese-chess/game-controller.js';
import { ONLINE_CONFIG } from '../chinese-chess/online-config.js';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, got ${actual}`);
  }
}

console.log('Running repetition tests...');

// Position identity: same placement + same side to move => same hash.
// Side to move is part of identity because it determines available moves and check status.
{
  const boardA = getInitialBoard();
  const boardB = getInitialBoard();

  assertEqual(hashBoard(boardA, RED), hashBoard(boardB, RED), 'identical positions hash equally');
  assert(
    hashBoard(boardA, RED) !== hashBoard(boardA, BLACK),
    'same placement with different side to move has a different hash'
  );

  boardB[9][0] = null;
  assert(
    hashBoard(boardA, RED) !== hashBoard(boardB, RED),
    'different piece placement has a different hash'
  );
}

// Threefold repetition requires three occurrences of the exact same position.
{
  const board = getInitialBoard();
  const current = hashBoard(board, RED);
  const otherBoard = getInitialBoard();
  otherBoard[9][0] = null;
  const other = hashBoard(otherBoard, RED);

  assertEqual(isThreefoldRepetitionHistory([current, current], current), false, 'two occurrences is not threefold');
  assertEqual(isThreefoldRepetitionHistory([current, other, current, other, current], current), true, 'three occurrences is threefold');
  assertEqual(isThreefoldRepetition(board, RED, [current, other, current, other, current]), true, 'board helper uses placement + turn');
  assertEqual(isThreefoldRepetition(board, BLACK, [current, other, current, other, current]), false, 'opposite side to move does not match');
}

// Callers that already recorded the current position must not double-count it.
{
  const board = getInitialBoard();
  const current = hashBoard(board, RED);
  const fromEmpty = ensureCurrentPosition([], board, RED);
  const fromController = ensureCurrentPosition([current], board, RED);

  assertEqual(fromEmpty.length, 1, 'empty history records current position once');
  assertEqual(fromController.length, 1, 'history ending at current position is not duplicated');
  assertEqual(fromController[0], current, 'current position is preserved');

  const earlier = [current];
  const afterMove = ensureCurrentPosition(earlier, board, BLACK);
  assertEqual(afterMove.length, 2, 'new position is appended after a move');
  assertEqual(earlier.length, 1, 'caller history is not mutated');
}

// Local controller: two occurrences do not end the game; three do.
{
  const board = getInitialBoard();
  const current = hashBoard(board, RED);
  const otherBoard = getInitialBoard();
  otherBoard[9][0] = null;
  const other = hashBoard(otherBoard, RED);

  let terminal = null;
  const fakeController = {
    board,
    turn: RED,
    isGameOver: false,
    positionHistory: [current, other, current],
    moveCount50: 0,
    drawMoveLimit50: 100,
    updateStatus() {},
    triggerOverlay() {},
    onTerminal(result) { terminal = result; }
  };
  GameController.prototype.checkGameState.call(fakeController);
  assertEqual(fakeController.isGameOver, false, 'two occurrences do not draw locally');
  assertEqual(terminal, null, 'no terminal result at two occurrences');

  fakeController.positionHistory = [current, other, current, other, current];
  GameController.prototype.checkGameState.call(fakeController);
  assertEqual(fakeController.isGameOver, true, 'three occurrences draw locally');
  assert(terminal && terminal.reason === 'repetition', 'terminal reason is repetition');
}

// Online config uses the same position hashes as the local controller.
{
  const board = getInitialBoard();
  const current = hashBoard(board, RED);
  const otherBoard = getInitialBoard();
  otherBoard[9][0] = null;
  const other = hashBoard(otherBoard, RED);

  let terminal = null;
  const controller = {
    board,
    turn: RED,
    isGameOver: false,
    positionHistory: [current, other, current],
    updateStatus() {},
    triggerOverlay() {},
    onTerminal(result) { terminal = result; }
  };
  ONLINE_CONFIG.checkGameStateFn(controller);
  assertEqual(controller.isGameOver, false, 'online check does not draw at two occurrences');
  assertEqual(controller.positionHistory.length, 3, 'online check does not duplicate current position');

  controller.positionHistory = [current, other, current, other];
  ONLINE_CONFIG.checkGameStateFn(controller);
  assertEqual(controller.isGameOver, true, 'online check detects third occurrence');
  assert(terminal && terminal.reason === 'repetition', 'online terminal reason is repetition');
  assertEqual(controller.positionHistory.length, 5, 'online check appends the new current position');
}

console.log('All repetition tests passed!');
