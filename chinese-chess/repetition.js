// #region Xiangqi position hashing & threefold repetition
// Official Xiangqi position identity (WXF): same pieces of the same colour on
// the same squares, and the same side to move. Xiangqi has no castling or
// en passant, so piece placement + side to move already determines every
// legal move and whether the side to move is in check; checking status is
// therefore implied by the hash rather than a separate component.

export const RED = 'r';
export const BLACK = 'b';

const PIECE_TYPES = ['k', 'r', 'c', 'n', 'a', 'b', 'p'];
const COLORS = [RED, BLACK];
const ROWS = 10;
const COLS = 9;

let ZOBRIST_TABLE = null;
let ZOBRIST_SIDE_TO_MOVE = null;

function initZobristTable() {
  if (ZOBRIST_TABLE !== null) return;

  ZOBRIST_TABLE = {};
  for (const color of COLORS) {
    ZOBRIST_TABLE[color] = {};
    for (const piece of PIECE_TYPES) {
      ZOBRIST_TABLE[color][piece] = [];
      for (let r = 0; r < ROWS; r++) {
        ZOBRIST_TABLE[color][piece][r] = [];
        for (let c = 0; c < COLS; c++) {
          const array = new BigUint64Array(1);
          crypto.getRandomValues(array);
          ZOBRIST_TABLE[color][piece][r][c] = array[0];
        }
      }
    }
  }

  const array = new BigUint64Array(1);
  crypto.getRandomValues(array);
  ZOBRIST_SIDE_TO_MOVE = array[0];
}

export function hashBoard(board, color) {
  if (ZOBRIST_TABLE === null) {
    initZobristTable();
  }

  let hash = 0n;

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const piece = board[r][c];
      if (piece) {
        const pieceColor = piece[0];
        const pieceType = piece[2];

        if (ZOBRIST_TABLE[pieceColor] && ZOBRIST_TABLE[pieceColor][pieceType]) {
          hash ^= ZOBRIST_TABLE[pieceColor][pieceType][r][c];
        }
      }
    }
  }

  if (color === RED) {
    hash ^= ZOBRIST_SIDE_TO_MOVE;
  }

  return hash;
}

export function countPositionOccurrences(history, positionHash) {
  if (!Array.isArray(history)) return 0;
  let count = 0;
  for (const h of history) {
    if (h === positionHash) count++;
  }
  return count;
}

export function isThreefoldRepetitionHistory(history, positionHash) {
  return countPositionOccurrences(history, positionHash) >= 3;
}

export function isThreefoldRepetition(board, turn, history) {
  return isThreefoldRepetitionHistory(history, hashBoard(board, turn));
}

// Return a copy of `history` whose last entry is the current position. This
// avoids double-counting the root position when a caller already records the
// current position in its history (as GameController does).
export function ensureCurrentPosition(history, board, turn) {
  const list = Array.isArray(history) ? history.slice() : [];
  const currentHash = hashBoard(board, turn);
  if (list.length === 0 || list[list.length - 1] !== currentHash) {
    list.push(currentHash);
  }
  return list;
}
// #endregion
