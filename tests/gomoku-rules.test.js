// tests/gomoku-rules.test.js
// Unit tests for Gomoku rules: win detection, Renju forbidden moves, board state.

import {
  BOARD_SIZE,
  BLACK,
  WHITE,
  getInitialBoard,
  checkWin,
  countConsecutive,
  isForbiddenMove,
  isBoardFull,
  makeMove,
  undoMove,
  isInside
} from '../gomoku/configurable-rules.js';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, got ${actual}`);
  }
}

console.log('Running Gomoku rules tests...');

// Board setup
const board = getInitialBoard();
assertEqual(board.length, BOARD_SIZE, 'board has BOARD_SIZE rows');
assertEqual(board[0].length, BOARD_SIZE, 'board has BOARD_SIZE columns');
assert(board.every(row => row.every(cell => cell === null)), 'initial board is empty');
assert(isInside(0, 0) && isInside(14, 14), 'corners are inside');
assert(!isInside(-1, 0) && !isInside(0, 15), 'out-of-bounds values rejected');

// Horizontal, vertical, and diagonal wins
{
  for (let c = 2; c <= 6; c++) board[7][c] = BLACK;
  assertEqual(countConsecutive(board, 7, 4, 0, 1, BLACK), 5, 'counts five horizontal stones');
  assert(checkWin(board, 7, 4, BLACK), 'horizontal five wins');
  assert(!checkWin(board, 7, 4, WHITE), 'opponent does not win on same line');
}
{
  const b = getInitialBoard();
  for (let r = 3; r <= 7; r++) b[r][6] = WHITE;
  assert(checkWin(b, 5, 6, WHITE), 'vertical five wins');
}
{
  const b = getInitialBoard();
  for (let i = 0; i < 5; i++) b[4 + i][4 + i] = BLACK;
  assert(checkWin(b, 6, 6, BLACK), 'diagonal five wins');
}
{
  const b = getInitialBoard();
  // Four stones only: not a win.
  for (let i = 0; i < 4; i++) b[4][4 + i] = BLACK;
  assert(!checkWin(b, 4, 6, BLACK), 'four in a row is not a win');
}

// Forbidden moves (Renju): overline and double-three are forbidden for Black only.
{
  const b = getInitialBoard();
  for (let c = 1; c <= 5; c++) b[7][c] = BLACK;
  assert(isForbiddenMove(b, 7, 6, BLACK), 'overline (six) is forbidden for black');
  const result = makeMove(b, 7, 6, BLACK);
  assertEqual(result.success, false, 'makeMove rejects forbidden overline');
  assertEqual(result.forbidden, true, 'makeMove reports forbidden flag');
  assertEqual(b[7][6], null, 'forbidden move does not mutate board');
  assertEqual(isForbiddenMove(b, 7, 6, WHITE), false, 'white has no forbidden moves');
}

// Normal legal moves, win detection, and undo.
{
  const b = getInitialBoard();
  const result = makeMove(b, 7, 7, BLACK);
  assert(result.success, 'legal move succeeds');
  assertEqual(result.win, false, 'single move is not a win');
  assertEqual(b[7][7], BLACK, 'stone placed on board');
  const occupied = makeMove(b, 7, 7, WHITE);
  assertEqual(occupied.success, false, 'occupied cell rejected');
  undoMove(b, 7, 7);
  assertEqual(b[7][7], null, 'undo clears cell');

  for (let c = 3; c <= 7; c++) makeMove(b, 5, c, BLACK);
  assertEqual(b[5][7], BLACK, 'stones placed for win');
}

// Board-full draw detection.
{
  const full = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(BLACK));
  assert(isBoardFull(full), 'full board is detected');
  full[14][14] = null;
  assert(!isBoardFull(full), 'one empty cell means not full');
}

console.log('All Gomoku rules tests passed!');
