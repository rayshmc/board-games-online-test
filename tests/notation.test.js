// tests/notation.test.js
// Regression tests for Xiangqi move notation.

import { getInitialBoard } from '../chinese-chess/rules.js';
import { moveToNotation } from '../chinese-chess/notation.js';

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}: expected "${expected}", got "${actual}"`);
  }
}

console.log('Running notation tests...');

const board = getInitialBoard();

// Horizontal moves use the destination file.
assertEqual(
  moveToNotation(board, { row: 7, col: 1 }, { row: 7, col: 4 }),
  '砲八平五',
  'red cannon horizontal move'
);

// Vertical moves of straight-line pieces use step count, not destination file.
assertEqual(
  moveToNotation(board, { row: 9, col: 0 }, { row: 7, col: 0 }),
  '俥九進二',
  'red rook vertical move uses steps'
);
assertEqual(
  moveToNotation(board, { row: 0, col: 0 }, { row: 2, col: 0 }),
  '車1進2',
  'black rook vertical move uses steps'
);
assertEqual(
  moveToNotation(board, { row: 6, col: 0 }, { row: 5, col: 0 }),
  '兵九進一',
  'red pawn forward move uses steps'
);
assertEqual(
  moveToNotation(board, { row: 3, col: 0 }, { row: 4, col: 0 }),
  '卒1進1',
  'black pawn forward move uses steps'
);

// Diagonal / knight moves report the destination file.
assertEqual(
  moveToNotation(board, { row: 9, col: 1 }, { row: 7, col: 2 }),
  '傌八進二',
  'red horse move reports start file + steps'
);
assertEqual(
  moveToNotation(board, { row: 0, col: 1 }, { row: 2, col: 2 }),
  '馬2進2',
  'black horse move reports start file + steps'
);
assertEqual(
  moveToNotation(board, { row: 9, col: 3 }, { row: 8, col: 4 }),
  '仕六進一',
  'red advisor move reports start file + steps'
);
assertEqual(
  moveToNotation(board, { row: 9, col: 2 }, { row: 7, col: 4 }),
  '相七進二',
  'red elephant move reports start file + steps'
);

// Disambiguation uses 前/後 when same-type pieces share a file.
const stacked = Array.from({ length: 10 }, () => new Array(9).fill(null));
stacked[5][4] = 'r_r';
stacked[8][4] = 'r_r';
assertEqual(
  moveToNotation(stacked, { row: 5, col: 4 }, { row: 4, col: 4 }),
  '前俥進一',
  'front rook in same file'
);
assertEqual(
  moveToNotation(stacked, { row: 8, col: 4 }, { row: 8, col: 3 }),
  '後俥平六',
  'back rook horizontal move'
);

// Pawns never promote: a pawn on the last rank keeps its pawn name, and
// sideways moves use the destination file.
const pawnBoard = Array.from({ length: 10 }, () => new Array(9).fill(null));
pawnBoard[0][4] = 'r_p';
assertEqual(
  moveToNotation(pawnBoard, { row: 0, col: 4 }, { row: 0, col: 3 }),
  '兵五平六',
  'last-rank red pawn keeps pawn name and uses destination file'
);
assertEqual(
  moveToNotation(pawnBoard, { row: 0, col: 4 }, { row: 0, col: 5 }),
  '兵五平四',
  'last-rank red pawn moving horizontally uses destination file'
);

// Pawns sharing a file disambiguate with 前/後 and still use destination file.
const stackedPawns = Array.from({ length: 10 }, () => new Array(9).fill(null));
stackedPawns[2][4] = 'b_p';
stackedPawns[5][4] = 'b_p';
assertEqual(
  moveToNotation(stackedPawns, { row: 5, col: 4 }, { row: 6, col: 4 }),
  '前卒進1',
  'front pawn in same file uses step count for forward move'
);
assertEqual(
  moveToNotation(stackedPawns, { row: 5, col: 4 }, { row: 5, col: 3 }),
  '前卒平4',
  'front pawn in same file uses destination file for sideways move'
);

console.log('All notation tests passed!');
