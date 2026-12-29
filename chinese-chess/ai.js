// #region CELL 1: 常數、棋子價值與難度設定
// Local "human vs AI" opponent for Chinese Chess (象棋).
//
// The search is deliberately self-contained: it has its own move generator and
// king-safety test so it can work with an in-place make/unmake loop instead of
// cloning the board for every candidate move. That is what keeps a 3-4 ply
// search cheap enough to run on the UI thread (the caller still defers it with
// setTimeout so the "AI 思考中…" status can paint first).
//
// NOTE: The piece-move generators here (addKing/addAdvisor/addElephant/etc.)
// duplicate the movement rules in chinese-chess/rules.js (isValidMoveBasic).
// This is intentional for search performance, but any rule change must be made
// in BOTH places, or the AI may generate moves that differ from what rules.js
// considers legal. See chinese-chess/rules.js getAllLegalMoves() for the
// validation-side implementation used for human moves.

export const RED = 'r';
export const BLACK = 'b';

// Centipawn-ish material values. The king is only here for completeness: an
// actual capture cannot happen (illegal moves are filtered out).
const PIECE_VALUE = {
  k: 10000,
  r: 900,
  c: 450,
  n: 400,
  a: 200,
  b: 200,
  p: 100
};

// Piece-square tables (centipawns) for Xiangqi positional knowledge.

// Pawn: crossing the river is the biggest jump; advanced pawns are stronger.
const PST_PAWN = [
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0], // row 9 (red home) — uncrossed
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0], // row 8
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0], // row 7
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0], // row 6
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0], // row 5 (river, red side)
  [30, 30, 40, 50, 60, 50, 40, 30, 30], // row 4 — crossed
  [40, 40, 60, 80,100, 80, 60, 40, 40], // row 3
  [50, 50, 80,100,120,100, 80, 50, 50], // row 2
  [60, 60,100,130,160,130,100, 60, 60], // row 1
  [70, 70,120,160,200,160,120, 70, 70], // row 0 (black palace rank)
];

// Horse: penalized on the rim, best near center.
const PST_HORSE = [
  [-30,-30,-30,-30,-30,-30,-30,-30,-30],
  [-20,-20,-20,-20,-20,-20,-20,-20,-20],
  [-10,-10,  0,  0,  0,  0,  0,-10,-10],
  [  0,  0, 10, 10, 10, 10, 10,  0,  0],
  [  0, 10, 20, 20, 20, 20, 20, 10,  0],
  [  0, 10, 20, 20, 20, 20, 20, 10,  0],
  [  0,  0, 10, 10, 10, 10, 10,  0,  0],
  [-10,-10,  0,  0,  0,  0,  0,-10,-10],
  [-20,-20,-20,-20,-20,-20,-20,-20,-20],
  [-30,-30,-30,-30,-30,-30,-30,-30,-30],
];

// Chariot: wants open files/ranks, center files best.
const PST_CHIARIOT = [
  [ 0,  0, 10, 10, 10, 10, 10,  0,  0],
  [ 0,  0, 10, 10, 10, 10, 10,  0,  0],
  [10, 10, 20, 20, 20, 20, 20, 10, 10],
  [10, 10, 20, 20, 20, 20, 20, 10, 10],
  [20, 20, 30, 30, 30, 30, 30, 20, 20],
  [20, 20, 30, 30, 30, 30, 30, 20, 20],
  [10, 10, 20, 20, 20, 20, 20, 10, 10],
  [10, 10, 20, 20, 20, 20, 20, 10, 10],
  [ 0,  0, 10, 10, 10, 10, 10,  0,  0],
  [ 0,  0, 10, 10, 10, 10, 10,  0,  0],
];

// Cannon: likes center files and open lines.
const PST_CANNON = [
  [ 0,  0, 10, 10, 10, 10, 10,  0,  0],
  [ 0,  0, 10, 10, 10, 10, 10,  0,  0],
  [10, 10, 20, 20, 20, 20, 20, 10, 10],
  [10, 10, 30, 30, 30, 30, 30, 10, 10],
  [20, 20, 40, 40, 40, 40, 40, 20, 20],
  [20, 20, 40, 40, 40, 40, 40, 20, 20],
  [10, 10, 30, 30, 30, 30, 30, 10, 10],
  [10, 10, 20, 20, 20, 20, 20, 10, 10],
  [ 0,  0, 10, 10, 10, 10, 10,  0,  0],
  [ 0,  0, 10, 10, 10, 10, 10,  0,  0],
];

// Advisor: stays in palace near king.
const PST_ADVISOR = [
  [ 0,  0,  0, 10, 10, 10,  0,  0,  0],
  [ 0,  0, 10, 20, 20, 20, 10,  0,  0],
  [ 0,  0,  0, 10, 10, 10,  0,  0,  0],
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
  [ 0,  0,  0, 10, 10, 10,  0,  0,  0],
  [ 0,  0, 10, 20, 20, 20, 10,  0,  0],
  [ 0,  0,  0, 10, 10, 10,  0,  0,  0],
];

// Elephant: stays in palace, never crosses river.
const PST_ELEPHANT = [
  [ 0,  0,  0, 10, 10, 10,  0,  0,  0],
  [ 0,  0, 10, 20, 20, 20, 10,  0,  0],
  [ 0,  0,  0, 10, 10, 10,  0,  0,  0],
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
  [ 0,  0,  0, 10, 10, 10,  0,  0,  0],
  [ 0,  0, 10, 20, 20, 20, 10,  0,  0],
  [ 0,  0,  0, 10, 10, 10,  0,  0,  0],
];

// King: safety in palace center.
const PST_KING = [
  [ 0,  0,  0, 20, 30, 20,  0,  0,  0],
  [ 0,  0, 10, 30, 40, 30, 10,  0,  0],
  [ 0,  0,  0, 20, 30, 20,  0,  0,  0],
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
  [ 0,  0,  0, 20, 30, 20,  0,  0,  0],
  [ 0,  0, 10, 30, 40, 30, 10,  0,  0],
  [ 0,  0,  0, 20, 30, 20,  0,  0,  0],
];

const PST_TABLE = {
  p: PST_PAWN,
  n: PST_HORSE,
  r: PST_CHIARIOT,
  c: PST_CANNON,
  a: PST_ADVISOR,
  b: PST_ELEPHANT,
  k: PST_KING,
};

function pieceColorSign(color) {
  return color === RED ? 1 : -1;
}

// Eval breakdown: returns component scores instead of a single number.
export function evaluateBoardBreakdown(board, color) {
  let redScore = 0;
  let material = 0;
  let mobility = 0;
  let kingSafety = 0;
  let center = 0;
  let coordination = 0;
  let pst = 0;

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const piece = board[r][c];
      if (!piece) continue;

      const pieceColor = piece[0];
      const type = piece[2];
      const mat = PIECE_VALUE[type] || 0;
      material += pieceColor === RED ? mat : -mat;

      const mob = countMobility(board, r, c, pieceColor);
      let mobBonus = 0;
      if (type === 'r' || type === 'c') mobBonus = mob * 8;
      else if (type === 'n') mobBonus = mob * 6;
      else if (type === 'p') mobBonus = mob * 4;
      else mobBonus = mob * 2;
      mobility += pieceColor === RED ? mobBonus : -mobBonus;

      // Piece-square table (mirror black vertically so table is read from own perspective)
      // CODE GUARD (invariant test: tests/chinese-chess-eval-sanity.test.js):
      // PST_PAWN index 0 is Red's HOME rank (row 9), so a Red piece at row r
      // must read index 9-r, and a Black piece reads index r. Getting this
      // backwards silently rewards leaving pieces at home and punishes every
      // pawn advance (crossing the river scored -40..-60 instead of +30..200).
      const mr = pieceColor === RED ? 9 - r : r;
      const table = PST_TABLE[type];
      if (table) {
        pst += pieceColor === RED ? table[mr][c] : -table[mr][c];
      }

      redScore += pieceColor === RED ? (mat + mobBonus) : -(mat + mobBonus);
    }
  }

  redScore += pst; // PST is already accumulated from red's perspective

  const ksRed = evaluateKingSafety(board, RED);
  const ksBlack = evaluateKingSafety(board, BLACK);
  kingSafety = ksRed - ksBlack;
  redScore += kingSafety;

  // Attack grids built ONCE per eval: grid[color][r][c] = how many pieces of
  // `color` attack square (r,c). Replaces the previous O(90^2)-per-piece
  // countAttackers/countDefenders scans (coordination alone issued ~5,800
  // pieceAttacksSquare calls per eval — the single largest search cost).
  const grids = buildAttackGrids(board);

  const cRed = evaluateCenterControlFromGrids(board, RED, grids);
  const cBlack = evaluateCenterControlFromGrids(board, BLACK, grids);
  center = cRed - cBlack;
  redScore += center;

  const coordRed = evaluateCoordinationFromGrids(board, RED, grids);
  const coordBlack = evaluateCoordinationFromGrids(board, BLACK, grids);
  coordination = coordRed - coordBlack;
  redScore += coordination;

  const total = color === RED ? redScore : -redScore;
  return { total, material, mobility, kingSafety, center, coordination, pst };
}

// ============================================================================
// END TEMPORARY DEBUG INSTRUMENTATION
// ============================================================================

// A score larger than any positional+material total, used for forced mates.
const MATE_SCORE = 900000;

// TT mate-score bound: scores beyond this are mate distances. Stored in the
// transposition table node-relative (s ± ply) and re-adjusted on probe so
// mate DISTANCES stay correct when a hit is reused at a different ply.
const MATE_TT_BOUND = MATE_SCORE - 2000;

// Difficulty presets.
//   maxDepth      – plies searched (iterative deepening starts at 1)
//   timeMs        – wall-clock budget; if exceeded the previous depth's move is used
//   useQuiescence – whether to run capture-only quiescence search (prevents horizon effect)
//   useTT         – whether to use transposition table (caches positions for speed)
//   moveOrdering  – 'none' | 'captures' | 'full' — how to sort moves for alpha-beta
//
// Difficulty is identified by search depth: easy < medium < hard with clear
// separation. Easy (depth 3) avoids immediate blunders but does not see deep
// tactics. Medium (depth 5) sees 2-3 move tactics. Hard (depth 7) plays strong
// tactical chess. All levels use quiescence so none hang pieces for free.
const DIFFICULTY = {
  // beginner: shallow search + randomized root selection (randomTolerance cp
  // below the best score) so novices get a fair, beatable opponent. The
  // forced-mate break bypasses randomization (always plays the mate).
  beginner: { maxDepth: 2, timeMs: 300,  useQuiescence: true,  useTT: true,  moveOrdering: 'full', randomTolerance: 150 },
  easy:   { maxDepth: 4, timeMs: 800,  useQuiescence: true,  useTT: true,  moveOrdering: 'full' },
  medium: { maxDepth: 6, timeMs: 1500, useQuiescence: true,  useTT: true,  moveOrdering: 'full' },
  hard:   { maxDepth: 8, timeMs: 3000, useQuiescence: true,  useTT: true,  moveOrdering: 'full' }
};

export { DIFFICULTY };

// #region CELL 1b: OPENING BOOK
// Principled opening moves so the AI never opens with a weak move like
// 炮2進3 (cannon advances without development). Entries are keyed by a
// JSON serialization of the board + side to move. Each entry is a list of
// {fr, fc, tr, tc, weight} — higher weight = more likely to be chosen.
// Moves are verified against rules.js at module load (CODE GUARD below).
const OPENING_BOOK = new Map();

// --- Red's first move (initial position) ---
const RED_INITIAL_KEY = JSON.stringify([getInitialBoard(), RED]);
OPENING_BOOK.set(RED_INITIAL_KEY, [
  { fr: 9, fc: 1, tr: 7, tc: 2, weight: 110 },  // 馬二進三 — develop knight to active square
  { fr: 9, fc: 7, tr: 7, tc: 6, weight: 110 },  // 馬八進七 — develop knight to active square
  { fr: 7, fc: 7, tr: 7, tc: 4, weight: 100 },  // 炮二平五 — bring cannon to center file
  { fr: 7, fc: 1, tr: 7, tc: 4, weight: 100 },  // 炮八平五 — bring cannon to center file
  { fr: 6, fc: 2, tr: 5, tc: 2, weight: 90 },    // 兵三進一 — advance center pawn
  { fr: 6, fc: 6, tr: 5, tc: 6, weight: 90 },    // 兵七進一 — advance center pawn
]);

// --- Black's replies to common Red openings ---
// Key = board after Red's first move, side = BLACK
function blackReplyKey(boardAfterRed) {
  return JSON.stringify([boardAfterRed, BLACK]);
}

// After Red: 馬二進三 (knight 9,1→7,2)
const afterRedMa2Jin3 = getInitialBoard();
afterRedMa2Jin3[7][2] = afterRedMa2Jin3[9][1];
afterRedMa2Jin3[9][1] = null;
OPENING_BOOK.set(blackReplyKey(afterRedMa2Jin3), [
  { fr: 0, fc: 7, tr: 2, tc: 6, weight: 110 },  // 馬八進七 — mirror development
  { fr: 0, fc: 1, tr: 2, tc: 2, weight: 100 },  // 馬二進三 — mirror development
  { fr: 2, fc: 1, tr: 2, tc: 4, weight: 100 },  // 炮八平五 — bring cannon to center
  { fr: 3, fc: 2, tr: 4, tc: 2, weight: 90 },    // 卒三進一 — advance center pawn
]);

// After Red: 馬八進七 (knight 9,7→7,6)
const afterRedMa8Jin7 = getInitialBoard();
afterRedMa8Jin7[7][6] = afterRedMa8Jin7[9][7];
afterRedMa8Jin7[9][7] = null;
OPENING_BOOK.set(blackReplyKey(afterRedMa8Jin7), [
  { fr: 0, fc: 1, tr: 2, tc: 2, weight: 110 },  // 馬二進三 — mirror development
  { fr: 0, fc: 7, tr: 2, tc: 6, weight: 100 },  // 馬八進七 — mirror development
  { fr: 2, fc: 7, tr: 2, tc: 4, weight: 100 },  // 炮二平五 — bring cannon to center
  { fr: 3, fc: 6, tr: 4, tc: 6, weight: 90 },    // 卒七進一 — advance center pawn
]);

// After Red: 炮二平五 (cannon 7,7→7,4)
const afterRedPao2Ping5 = getInitialBoard();
afterRedPao2Ping5[7][4] = afterRedPao2Ping5[7][7];
afterRedPao2Ping5[7][7] = null;
OPENING_BOOK.set(blackReplyKey(afterRedPao2Ping5), [
  { fr: 0, fc: 7, tr: 2, tc: 6, weight: 110 },  // 馬八進七 — develop knight
  { fr: 2, fc: 1, tr: 2, tc: 4, weight: 100 },  // 炮八平五 — counter in center
  { fr: 3, fc: 2, tr: 4, tc: 2, weight: 90 },    // 卒三進一 — advance center pawn
]);

// After Red: 炮八平五 (cannon 7,1→7,4)
const afterRedPao8Ping5 = getInitialBoard();
afterRedPao8Ping5[7][4] = afterRedPao8Ping5[7][1];
afterRedPao8Ping5[7][1] = null;
OPENING_BOOK.set(blackReplyKey(afterRedPao8Ping5), [
  { fr: 0, fc: 1, tr: 2, tc: 2, weight: 110 },  // 馬二進三 — develop knight
  { fr: 2, fc: 7, tr: 2, tc: 4, weight: 100 },  // 炮二平五 — counter in center
  { fr: 3, fc: 6, tr: 4, tc: 6, weight: 90 },    // 卒七進一 — advance center pawn
]);

// After Red: 兵三進一 (pawn 6,2→5,2)
const afterRedBing3Jin1 = getInitialBoard();
afterRedBing3Jin1[5][2] = afterRedBing3Jin1[6][2];
afterRedBing3Jin1[6][2] = null;
OPENING_BOOK.set(blackReplyKey(afterRedBing3Jin1), [
  { fr: 0, fc: 7, tr: 2, tc: 6, weight: 100 },  // 馬八進七 — develop knight
  { fr: 3, fc: 6, tr: 4, tc: 6, weight: 90 },    // 卒七進一 — mirror pawn advance
  { fr: 2, fc: 7, tr: 2, tc: 4, weight: 90 },    // 炮二平五 — bring cannon to center
]);

// After Red: 兵七進一 (pawn 6,6→5,6)
const afterRedBing7Jin1 = getInitialBoard();
afterRedBing7Jin1[5][6] = afterRedBing7Jin1[6][6];
afterRedBing7Jin1[6][6] = null;
OPENING_BOOK.set(blackReplyKey(afterRedBing7Jin1), [
  { fr: 0, fc: 1, tr: 2, tc: 2, weight: 100 },  // 馬二進三 — develop knight
  { fr: 3, fc: 2, tr: 4, tc: 2, weight: 90 },    // 卒三進一 — mirror pawn advance
  { fr: 2, fc: 1, tr: 2, tc: 4, weight: 90 },    // 炮八平五 — bring cannon to center
]);

/**
 * Look up an opening-book move for the given board + side to move.
 * Returns a public move {from, to} or null if no book entry exists.
 * All book moves are verified legal against rules.js at module load.
 */
export function openingBookMove(board, color) {
  const key = JSON.stringify([board, color]);
  const entry = OPENING_BOOK.get(key);
  if (!entry || entry.length === 0) return null;

  // Deterministically pick the highest-weight move (ties broken by order).
  let best = entry[0];
  for (let i = 1; i < entry.length; i++) {
    if (entry[i].weight > best.weight) best = entry[i];
  }
  return { from: { row: best.fr, col: best.fc }, to: { row: best.tr, col: best.tc } };
}

// CODE GUARD: verify every opening-book move is legal per rules.js.
// Runs once at module load so a bad book entry throws immediately.
function assertOpeningBookMovesLegal() {
  for (const [key, entry] of OPENING_BOOK) {
    const [boardJson, color] = JSON.parse(key);
    const board = boardJson.map((row) => row.slice());
    const legal = rulesGetAllLegalMoves(board, color);
    const legalKeys = new Set(
      legal.map((m) => `${m.from.row},${m.from.col}|${m.to.row},${m.to.col}`)
    );
    for (const m of entry) {
      const moveKey = `${m.fr},${m.fc}|${m.tr},${m.tc}`;
      if (!legalKeys.has(moveKey)) {
        throw new Error(
          `Opening book has illegal move for ${color}: ${m.fr},${m.fc}→${m.tr},${m.tc}. ` +
          'Book move is not legal per rules.js.'
        );
      }
    }
  }
}
assertOpeningBookMovesLegal();
// #endregion CELL 1b: OPENING BOOK

const PALACE_ROWS = { r: [7, 9], b: [0, 2] };
const KNIGHT_STEPS = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const ELEPHANT_STEPS = [[-2, -2], [-2, 2], [2, -2], [2, 2]];
const ORTHO_STEPS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const DIAG_STEPS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

const opposite = (color) => (color === RED ? BLACK : RED);
const inside = (row, col) => row >= 0 && row < 10 && col >= 0 && col < 9;

function isInPalace(row, col, color) {
  if (col < 3 || col > 5) return false;
  const [r0, r1] = PALACE_ROWS[color];
  return row >= r0 && row <= r1;
}

// Zobrist hashing and repetition detection live in repetition.js.
import {
  hashBoard,
  isThreefoldRepetition,
  ensureCurrentPosition,
  countPositionOccurrences
} from './repetition.js';
import { getAllLegalMoves, isInCheck } from './rules.js';
// Move-generation consistency guard target (rules.js is the validation side).
import {
  getInitialBoard,
  getInitialBoard as rulesGetInitialBoard,
  getAllLegalMoves as rulesGetAllLegalMoves
} from './rules.js';

export { hashBoard };
// #endregion

// #region CELL 2: 盤面評估 (子力 + 機動性 + 王安全)
// Board evaluation from `color`'s point of view (positive = good for `color`).
//
// No hard-coded piece-square tables in the thinking path. All positional terms
// are derived from principled features: material, piece mobility, king safety,
// center control, and piece coordination (attack/defend relationships).
//
// Hard-coded numbers appear only in code guards (see Phase 8 at bottom of file).
//
// Mobility: count how many legal squares each piece can move to. More mobility
// = better. Rooks/cannons on open files score higher. Horses near center score
// higher. Advisors/elephants near the king score higher (king shield).
//
// King safety: king in palace center, advisors/elephants adjacent to king, no
// open lines into the palace. King outside palace is heavily penalized.
//
// Coordination: pieces defended by friendly pieces score higher; pieces attacked
// by enemy pieces score lower (hanging-piece detection is value-aware).
// Count how many legal destination squares a piece at (r, c) can move to.
// This is the mobility score — more legal moves = more powerful piece.
// Uses the AI's own move generators (addKing/addAdvisor/etc.) so it is fast
// and consistent with the search move generator.
function countMobility(board, r, c, color) {
  const moves = [];
  const piece = board[r][c];
  if (!piece || piece[0] !== color) return 0;
  switch (piece[2]) {
    case 'k': addKing(board, r, c, color, moves); break;
    case 'a': addAdvisor(board, r, c, color, moves); break;
    case 'b': addElephant(board, r, c, color, moves); break;
    case 'n': addHorse(board, r, c, color, moves); break;
    case 'r': addRook(board, r, c, color, moves); break;
    case 'c': addCannon(board, r, c, color, moves); break;
    case 'p': addPawn(board, r, c, color, moves); break;
    default: break;
  }
  return moves.length;
}

// Is the square (r, c) on a central file (3, 4, 5)? Center control matters
// for rooks, cannons, and horses.
function isCenterFile(c) { return c >= 3 && c <= 5; }

// Is the square (r, c) in the central 3x3 area (rows 3-6, cols 3-5)?
function isCenterSquare(r, c) { return r >= 3 && r <= 6 && c >= 3 && c <= 5; }

// King safety score for one side. Positive = safer king.
// Features (all principled, no hard-coded piece-square tables):
//   * King in palace center (dist from center square)
//   * Advisors/elephants adjacent to king (king shield)
//   * King not exposed on open file/rank (no enemy rook/cannon line to king)
//   * King outside palace = heavily unsafe
function evaluateKingSafety(board, color) {
  let score = 0;

  // Find the king
  let kR = -1, kC = -1;
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (p && p[0] === color && p[2] === 'k') { kR = r; kC = c; }
    }
  }
  if (kR < 0) return 0; // no king (should not happen)

  const inPalace = isInPalace(kR, kC, color);

  if (!inPalace) {
    // King outside palace is extremely dangerous — large penalty
    return -2000;
  }

  // King distance from palace center (row 8 for red, row 1 for black; col 4)
  const centerR = color === RED ? 8 : 1;
  const distFromCenter = Math.abs(kR - centerR) + Math.abs(kC - 4);
  score -= distFromCenter * 30; // prefer center, but not a rigid table

  // King shield: advisors and elephants adjacent to the king protect it
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = kR + dr, nc = kC + dc;
      if (nr < 0 || nr >= 10 || nc < 0 || nc >= 9) continue;
      const p = board[nr][nc];
      if (p && p[0] === color && (p[2] === 'a' || p[2] === 'b')) {
        score += 40; // defender next to king
      }
    }
  }

  // Exposure: enemy rook or cannon on the same file as the king with no
  // blocking piece between — dangerous open line.
  const enemy = color === RED ? BLACK : RED;
  for (let c = 0; c < 9; c++) {
    if (c === kC) continue;
    const pieceOnFile = board[kR][c];
    if (pieceOnFile && pieceOnFile[0] === enemy && (pieceOnFile[2] === 'r' || pieceOnFile[2] === 'c')) {
      // Check if the line between (kR,kC) and (kR,c) is clear
      let blocked = false;
      const step = c > kC ? 1 : -1;
      for (let cc = kC + step; cc !== c; cc += step) {
        if (board[kR][cc]) { blocked = true; break; }
      }
      if (!blocked) score -= 150; // open line to king
    }
  }
  for (let r = 0; r < 10; r++) {
    if (r === kR) continue;
    const pieceOnRank = board[r][kC];
    if (pieceOnRank && pieceOnRank[0] === enemy && (pieceOnRank[2] === 'r' || pieceOnRank[2] === 'c')) {
      let blocked = false;
      const step = r > kR ? 1 : -1;
      for (let rr = kR + step; rr !== r; rr += step) {
        if (board[rr][kC]) { blocked = true; break; }
      }
      if (!blocked) score -= 150; // open line to king
    }
  }

  return score;
}

// ============================================================================
// ATTACK GRIDS (Phase 2 performance) — one pass per eval instead of the old
// O(90^2)-per-piece attacker/defender scans.
//
// grid[color][r][c] = number of `color` pieces that attack square (r,c),
// using EXACTLY the same attack definition as pieceAttacksSquare:
//   chariot: empty squares along open rays + the first piece square
//   cannon: any piece square after exactly one screen (own or enemy — the
//           original countDefenders relied on this to credit cannon defenders)
//   horse: 8 knight targets with the leg block (leg relative to the horse)
//   king/advisor: palace-constrained steps; elephant: eye-checked diagonals
//   pawn: forward square + sideways once crossed
// A piece never marks its own square (pieceAttacksSquare excludes it too).
// CODE GUARD below proves grid-based eval === reference eval at load time.
function buildAttackGrids(board) {
  const red = [], black = [];
  for (let r = 0; r < 10; r++) {
    red.push(new Array(9).fill(0));
    black.push(new Array(9).fill(0));
  }
  const mark = (grid, r, c) => {
    if (r >= 0 && r < 10 && c >= 0 && c < 9) grid[r][c]++;
  };

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const color = piece[0];
      const grid = color === RED ? red : black;

      switch (piece[2]) {
        case 'k':
          for (const [dr, dc] of ORTHO_STEPS) {
            if (isInPalace(r + dr, c + dc, color)) mark(grid, r + dr, c + dc);
          }
          break;
        case 'a':
          for (const [dr, dc] of DIAG_STEPS) {
            if (isInPalace(r + dr, c + dc, color)) mark(grid, r + dr, c + dc);
          }
          break;
        case 'b':
          for (const [dr, dc] of ELEPHANT_STEPS) {
            const tr = r + dr, tc = c + dc;
            if (!inside(tr, tc)) continue;
            if (color === RED ? tr < 5 : tr > 4) continue;
            if (board[r + dr / 2][c + dc / 2]) continue;
            mark(grid, tr, tc);
          }
          break;
        case 'n':
          for (const [dr, dc] of KNIGHT_STEPS) {
            const tr = r + dr, tc = c + dc;
            if (!inside(tr, tc)) continue;
            const legR = r + (Math.abs(dr) === 2 ? Math.sign(dr) : 0);
            const legC = c + (Math.abs(dc) === 2 ? Math.sign(dc) : 0);
            if (board[legR][legC]) continue;
            mark(grid, tr, tc);
          }
          break;
        case 'r':
          for (const [dr, dc] of ORTHO_STEPS) {
            let tr = r + dr, tc = c + dc;
            while (inside(tr, tc)) {
              mark(grid, tr, tc);          // empty squares + first piece square
              if (board[tr][tc]) break;
              tr += dr; tc += dc;
            }
          }
          break;
        case 'c':
          for (const [dr, dc] of ORTHO_STEPS) {
            let tr = r + dr, tc = c + dc;
            let hasScreen = false;
            while (inside(tr, tc)) {
              const target = board[tr][tc];
              if (!hasScreen) {
                if (target) hasScreen = true;
              } else if (target) {
                mark(grid, tr, tc);        // any piece after one screen
                break;
              }
              tr += dr; tc += dc;
            }
          }
          break;
        case 'p': {
          const forward = color === RED ? -1 : 1;
          mark(grid, r + forward, c);
          const crossed = color === RED ? r <= 4 : r >= 5;
          if (crossed) {
            mark(grid, r, c - 1);
            mark(grid, r, c + 1);
          }
          break;
        }
        default: break;
      }
    }
  }
  return { red, black };
}

// Grid-based coordination — identical semantics to evaluateCoordination:
// attackers = enemy pieces attacking the square, defenders = own pieces
// attacking it (the piece itself never counts — grids exclude self-attacks).
function evaluateCoordinationFromGrids(board, color, grids) {
  let score = 0;
  const enemyGrid = color === RED ? grids.black : grids.red;
  const ownGrid = color === RED ? grids.red : grids.black;

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p[0] !== color) continue;
      if (p[2] === 'k') continue; // king handled separately

      const attackers = enemyGrid[r][c];
      const defenders = ownGrid[r][c];

      if (attackers > defenders) {
        const shortage = attackers - defenders;
        const value = PIECE_VALUE[p[2]] || 0;
        score -= shortage * value * 2;
      } else if (defenders > attackers && defenders > 0) {
        score += (defenders - attackers) * 10;
      }
    }
  }
  return score;
}

// Grid-based center control — identical semantics to evaluateCenterControl,
// including its original definition of "contested center" (it counts pieces
// of the OPPOSITE color attacking the four central squares; preserved exactly
// so this refactor changes speed, not eval values).
function evaluateCenterControlFromGrids(board, color, grids) {
  let score = 0;

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p[0] !== color) continue;

      if (isCenterFile(c)) {
        const bonus = (p[2] === 'r' || p[2] === 'c') ? 25 : (p[2] === 'n' ? 20 : 10);
        score += bonus;
      }
      if (isCenterSquare(r, c)) {
        score += 15;
      }
    }
  }

  const enemyGrid = color === RED ? grids.black : grids.red;
  const centerSquares = [[3, 3], [3, 5], [5, 3], [5, 5]];
  for (const [cr, cc] of centerSquares) {
    if (enemyGrid[cr][cc] > 0) score += 20;
  }

  return score;
}

// CODE GUARD: grid-based eval must equal the reference (pieceAttacksSquare
// scan) eval on real positions — any drift means the attack grids lost an
// attack pattern. Runs once at module load; fix the grids, never weaken this.
function assertAttackGridsMatchReference() {
  const boards = [
    getInitialBoard(),
    // KINGLESS boards (both kings absent): king safety is 0 for a missing
    // king and no flying general exists — a different code path mix that the
    // original guard cases did not cover.
    (() => {
      const b = getInitialBoard();
      for (let r = 0; r < 10; r++) for (let c = 0; c < 9; c++) b[r][c] = null;
      b[0][4] = 'b_c'; b[3][4] = 'b_a';
      b[7][4] = 'r_r';
      b[9][0] = 'r_r'; b[9][1] = 'r_n'; b[9][2] = 'r_b'; b[9][3] = 'r_a';
      b[9][5] = 'r_a'; b[9][6] = 'r_b'; b[9][7] = 'r_n'; b[9][8] = 'r_r';
      return b;
    })(),
    // midgame-ish: developed pieces + contact
    (() => {
      const b = getInitialBoard();
      b[7][2] = b[9][1]; b[9][1] = null;
      b[2][6] = b[0][7]; b[0][7] = null;
      b[6][4] = null; b[5][4] = 'r_p';
      b[3][4] = null; b[4][4] = 'b_p';
      b[9][0] = null; b[5][0] = 'r_r';
      b[0][8] = null; b[4][8] = 'b_r';
      return b;
    })(),
    // check position (rook + cannon + horse interplay)
    (() => {
      const b = getInitialBoard();
      for (let r = 0; r < 10; r++) for (let c = 0; c < 9; c++) b[r][c] = null;
      b[9][4] = 'r_k'; b[0][4] = 'b_k';
      b[9][0] = 'r_r'; b[0][8] = 'b_r';
      b[9][3] = 'r_a'; b[0][5] = 'b_a';
      b[5][4] = 'r_c'; b[4][0] = 'b_c'; b[4][8] = 'b_n';
      b[6][2] = 'r_p'; b[3][6] = 'b_p';
      return b;
    })(),
  ];
  for (const b of boards) {
    for (const color of [RED, BLACK]) {
      const ref = evaluateBoardBreakdownRef(b, color);
      const fast = evaluateBoardBreakdown(b, color);
      for (const key of ['total', 'material', 'mobility', 'kingSafety', 'center', 'coordination', 'pst']) {
        if (ref[key] !== fast[key]) {
          throw new Error(
            `Attack grids diverge from reference eval on ${color}: ` +
            `${key} ref=${ref[key]} fast=${fast[key]}`
          );
        }
      }
    }
  }
}

// Reference implementation (original per-piece attacker/defender scans) —
// kept ONLY as the CODE GUARD baseline for the attack-grid eval above.
function evaluateBoardBreakdownRef(board, color) {
  let redScore = 0;
  let material = 0, mobility = 0, kingSafety = 0, center = 0, coordination = 0, pst = 0;

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const pieceColor = piece[0];
      const type = piece[2];
      const mat = PIECE_VALUE[type] || 0;
      material += pieceColor === RED ? mat : -mat;

      const mob = countMobility(board, r, c, pieceColor);
      const mobBonus = (type === 'r' || type === 'c') ? mob * 8
                      : (type === 'n') ? mob * 6
                      : (type === 'p') ? mob * 4
                      : mob * 2;
      mobility += pieceColor === RED ? mobBonus : -mobBonus;

      const mr = pieceColor === RED ? 9 - r : r;
      const table = PST_TABLE[type];
      if (table) {
        pst += pieceColor === RED ? table[mr][c] : -table[mr][c];
      }
      redScore += pieceColor === RED ? (mat + mobBonus) : -(mat + mobBonus);
    }
  }

  redScore += pst;

  const ksRed = evaluateKingSafety(board, RED);
  const ksBlack = evaluateKingSafety(board, BLACK);
  kingSafety = ksRed - ksBlack;
  redScore += kingSafety;

  const cRed = evaluateCenterControl(board, RED);
  const cBlack = evaluateCenterControl(board, BLACK);
  center = cRed - cBlack;
  redScore += center;

  const coordRed = evaluateCoordination(board, RED);
  const coordBlack = evaluateCoordination(board, BLACK);
  coordination = coordRed - coordBlack;
  redScore += coordination;

  const total = color === RED ? redScore : -redScore;
  return { total, material, mobility, kingSafety, center, coordination, pst };
}
assertAttackGridsMatchReference();

// Center control: reward pieces (especially rooks/cannons/horses) on central
// files and center squares. Reward controlling center squares with attacks.
function evaluateCenterControl(board, color) {
  let score = 0;
  const enemy = color === RED ? BLACK : RED;

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p[0] !== color) continue;

      // Piece occupying a central file
      if (isCenterFile(c)) {
        const bonus = (p[2] === 'r' || p[2] === 'c') ? 25 : (p[2] === 'n' ? 20 : 10);
        score += bonus;
      }
      // Piece on center square
      if (isCenterSquare(r, c)) {
        score += 15;
      }

      // Attacking a center square: count enemy pieces that attack this square
      // (we reward our pieces attacking center squares)
      if (pieceAttacksSquare(board, r, c, r, c, color)) {
        // piece attacks its own square — skip (handled by pieceAttacksSquare guard)
      }
    }
  }

  // Count how many of the 4 central squares (3,3),(3,5),(5,3),(5,5) we attack
  const centerSquares = [[3,3],[3,5],[5,3],[5,5]];
  for (const [cr, cc] of centerSquares) {
    if (countAttackers(board, cr, cc, color) > 0) score += 20;
  }

  return score;
}

// Piece coordination: reward defended pieces, penalize attacked (hanging)
// pieces. Value-aware: losing a rook to a cannon is worse than losing a pawn
// to a rook.
function evaluateCoordination(board, color) {
  let score = 0;
  const enemy = color === RED ? BLACK : RED;

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p[0] !== color) continue;
      if (p[2] === 'k') continue; // king handled separately

      const attackers = countAttackers(board, r, c, color);
      const defenders = countDefenders(board, r, c, color);

      if (attackers > defenders) {
        // Hanging: penalize by piece value, scaled by how badly we're outnumbered.
        // Multiplier kept small (2) because quiescence search already handles
        // recaptures tactically — evaluation should only nudge, not dominate.
        const shortage = attackers - defenders;
        const value = PIECE_VALUE[p[2]] || 0;
        score -= shortage * value * 2;
      } else if (defenders > attackers && defenders > 0) {
        // Well-defended piece: small bonus
        score += (defenders - attackers) * 10;
      }
    }
  }

  return score;
}

// Board score from `color`'s point of view (positive = good for `color`).
// All positional terms are computed from principled features — mobility,
// king safety, center control, coordination — not hard-coded piece-square
// tables. Hard-coded numbers appear only in code guards (Phase 8).
export function evaluateBoard(board, color) {
  return evaluateBoardBreakdown(board, color).total;
}

/**
 * Count how many advisors/elephants have moved away from their starting
 * squares. Returns a centipawn penalty (positive = more defenders moved =
 * weaker position for the side whose pieces moved).
 * Applied symmetrically: Red's moved defenders reduce redScore;
 * Black's moved defenders increase redScore (bad for Black = good for Red).
 */
function countPalaceDefendersMoved(board) {
  let penalty = 0;

  // Red advisors start at (7,3),(7,5); Red elephants at (7,2),(7,6)
  const redDefenderStarts = [[7, 2], [7, 3], [7, 5], [7, 6]];
  for (const [r, c] of redDefenderStarts) {
    const piece = board[r][c];
    if (!piece || piece !== 'r_a' && piece !== 'r_b') penalty += 15; // defender moved away
  }

  // Black advisors start at (0,3),(0,5); Black elephants at (0,2),(0,6)
  const blackDefenderStarts = [[0, 2], [0, 3], [0, 5], [0, 6]];
  for (const [r, c] of blackDefenderStarts) {
    const piece = board[r][c];
    if (!piece || piece !== 'b_a' && piece !== 'b_b') penalty -= 15; // defender moved away (bad for Black)
  }

  return penalty;
}
// #endregion (countPalaceDefendersMoved removed — replaced by evaluateKingSafety)

// #region CELL 2b: 威脅偵測 (誰在吃誰、誰能防守)
// Threat detection: given a square, count how many enemy pieces attack it
// (attackers) and how many own pieces can recapture there (defenders).
// Used by evaluateBoard to penalise hanging pieces so the search naturally
// avoids giving material away — this is what makes the AI "see" pieces about
// to be eaten, instead of only measuring static material.

function countPiecesBetweenAI(board, r1, c1, r2, c2) {
  let count = 0;
  const dr = Math.sign(r2 - r1);
  const dc = Math.sign(c2 - c1);
  let currR = r1 + dr;
  let currC = c1 + dc;
  while (currR !== r2 || currC !== c2) {
    if (board[currR][currC]) count++;
    currR += dr;
    currC += dc;
  }
  return count;
}

// Can the piece at (r, c) of `color` capture whatever sits at (tr, tc)?
// (treats (tr, tc) as an occupied capture target). Used for both attacker
// and defender counting.
function pieceAttacksSquare(board, r, c, tr, tc, color) {
  const piece = board[r][c];
  if (!piece || piece[0] !== color) return false;
  if (r === tr && c === tc) return false; // a piece does not attack its own square
  const type = piece[2];
  const dr = tr - r;
  const dc = tc - c;
  const absDr = Math.abs(dr);
  const absDc = Math.abs(dc);

  switch (type) {
    case 'k':
      return absDr + absDc === 1 && isInPalace(tr, tc, color);
    case 'a':
      return absDr === 1 && absDc === 1 && isInPalace(tr, tc, color);
    case 'b':
      if (absDr === 2 && absDc === 2) {
        const eyeR = r + dr / 2;
        const eyeC = c + dc / 2;
        if (!board[eyeR][eyeC]) {
          if (color === RED && tr >= 5) return true;
          if (color === BLACK && tr <= 4) return true;
        }
      }
      return false;
    case 'n':
      if ((absDr === 1 && absDc === 2) || (absDr === 2 && absDc === 1)) {
        const legR = absDr === 2 ? r + Math.sign(dr) : r;
        const legC = absDc === 2 ? c + Math.sign(dc) : c;
        return !board[legR][legC];
      }
      return false;
    case 'r':
      return (dr === 0 || dc === 0) && countPiecesBetweenAI(board, r, c, tr, tc) === 0;
    case 'c':
      if (dr === 0 || dc === 0) {
        const count = countPiecesBetweenAI(board, r, c, tr, tc);
        const target = board[tr][tc];
        return target !== null && count === 1;
      }
      return false;
    case 'p': {
      const forward = color === RED ? -1 : 1;
      if (dr === forward && dc === 0) return true;
      const crossed = color === RED ? r <= 4 : r >= 5;
      return crossed && dr === 0 && absDc === 1;
    }
  }
  return false;
}

// Number of enemy pieces attacking the square (row, col), which is occupied
// by a piece of `victimColor`.
function countAttackers(board, row, col, victimColor) {
  const by = victimColor === RED ? BLACK : RED;
  let count = 0;
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      if (pieceAttacksSquare(board, r, c, row, col, by)) count++;
    }
  }
  return count;
}

// Number of own pieces that can recapture on (row, col), occupied by a piece
// of `ownerColor`. Equivalent to counting own pieces attacking that square.
function countDefenders(board, row, col, ownerColor) {
  let count = 0;
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      if (pieceAttacksSquare(board, r, c, row, col, ownerColor)) count++;
    }
  }
  return count;
}

// True if the piece at (row, col) of `color` is "effectively hanging":
// the opponent can capture it with a piece cheaper than the piece itself
// (bad exchange even if we recapture), OR the piece is outnumbered by
// attackers. Kings are excluded (cannot be captured).
function isPieceHanging(board, row, col, color) {
  const piece = board[row][col];
  if (!piece) return false;
  const pieceValue = PIECE_VALUE[piece[2]] || 0;
  const by = color === RED ? BLACK : RED;

  let cheapestAttackerValue = Infinity;
  let attackerCount = 0;
  let defenderCount = 0;

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p) continue;
      if (p[0] === by && pieceAttacksSquare(board, r, c, row, col, by)) {
        attackerCount++;
        const v = PIECE_VALUE[p[2]] || 0;
        if (v < cheapestAttackerValue) cheapestAttackerValue = v;
      } else if (p[0] === color && !(r === row && c === col) && pieceAttacksSquare(board, r, c, row, col, color)) {
        defenderCount++;
      }
    }
  }

  if (attackerCount === 0) return false;

  // Hanging if a cheaper attacker can capture (bad exchange even with recapture),
  // or if attackers outnumber defenders.
  return cheapestAttackerValue < pieceValue || attackerCount > defenderCount;
}

// Simulate `move` on a copy of `board`, then return true if any piece of
// `side` is left hanging (en prise) in the resulting position.
function positionHasHangingPiecesAfterMove(board, side, move) {
  const sim = board.map((row) => row.slice());
  makeMove(sim, move);
  return positionHasHangingPieces(sim, side);
}

// Return true if any piece of `side` is hanging (attacked more than defended)
// in `board`. Kings are excluded (cannot be captured).
function positionHasHangingPieces(board, side) {
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const piece = board[r][c];
      if (piece && piece[0] === side && piece[2] !== 'k' && isPieceHanging(board, r, c, side)) {
        return true;
      }
    }
  }
  return false;
}
// #endregion

// #region CELL 3: 快速走法產生與將軍偵測
function makeMove(board, m) {
  m.captured = board[m.tr][m.tc] || null;
  board[m.tr][m.tc] = board[m.fr][m.fc];
  board[m.fr][m.fc] = null;
}

function unmakeMove(board, m) {
  board[m.fr][m.fc] = board[m.tr][m.tc];
  board[m.tr][m.tc] = m.captured || null;
}

function addMove(board, moves, fr, fc, tr, tc, color) {
  if (!inside(tr, tc)) return;
  const target = board[tr][tc];
  if (target && target[0] === color) return;
  moves.push({
    fr,
    fc,
    tr,
    tc,
    captured: target || null,
    attacker: board[fr][fc]
  });
}

function addKing(board, r, c, color, moves) {
  for (const [dr, dc] of ORTHO_STEPS) {
    if (isInPalace(r + dr, c + dc, color)) addMove(board, moves, r, c, r + dr, c + dc, color);
  }
}

function addAdvisor(board, r, c, color, moves) {
  for (const [dr, dc] of DIAG_STEPS) {
    if (isInPalace(r + dr, c + dc, color)) addMove(board, moves, r, c, r + dr, c + dc, color);
  }
}

function addElephant(board, r, c, color, moves) {
  for (const [dr, dc] of ELEPHANT_STEPS) {
    const tr = r + dr;
    const tc = c + dc;
    if (!inside(tr, tc)) continue;
    // Elephants may never cross the river.
    if (color === RED ? tr < 5 : tr > 4) continue;
    // Blocked "eye": the square between must be empty.
    if (board[r + dr / 2][c + dc / 2]) continue;
    addMove(board, moves, r, c, tr, tc, color);
  }
}

function addHorse(board, r, c, color, moves) {
  for (const [dr, dc] of KNIGHT_STEPS) {
    const tr = r + dr;
    const tc = c + dc;
    if (!inside(tr, tc)) continue;
    // "Hobbling leg": the orthogonal square the horse jumps over must be empty.
    const legR = r + (Math.abs(dr) === 2 ? Math.sign(dr) : 0);
    const legC = c + (Math.abs(dc) === 2 ? Math.sign(dc) : 0);
    if (board[legR][legC]) continue;
    addMove(board, moves, r, c, tr, tc, color);
  }
}

function addRook(board, r, c, color, moves) {
  for (const [dr, dc] of ORTHO_STEPS) {
    let tr = r + dr;
    let tc = c + dc;
    while (inside(tr, tc)) {
      const target = board[tr][tc];
      if (target) {
        if (target[0] !== color) addMove(board, moves, r, c, tr, tc, color);
        break;
      }
      addMove(board, moves, r, c, tr, tc, color);
      tr += dr;
      tc += dc;
    }
  }
}

function addCannon(board, r, c, color, moves) {
  for (const [dr, dc] of ORTHO_STEPS) {
    let tr = r + dr;
    let tc = c + dc;
    let hasScreen = false;

    while (inside(tr, tc)) {
      const target = board[tr][tc];
      if (!hasScreen) {
        // Cannon moves like a rook while it has not found a screen piece.
        if (target) {
          hasScreen = true;
        } else {
          addMove(board, moves, r, c, tr, tc, color);
        }
      } else if (target) {
        // After exactly one screen piece, the next piece can be captured.
        if (target[0] !== color) addMove(board, moves, r, c, tr, tc, color);
        break;
      }
      tr += dr;
      tc += dc;
    }
  }
}

function addPawn(board, r, c, color, moves) {
  const forward = color === RED ? -1 : 1;
  addMove(board, moves, r, c, r + forward, c, color);
  // Sideways steps only once the soldier has crossed the river.
  const crossed = color === RED ? r <= 4 : r >= 5;
  if (crossed) {
    addMove(board, moves, r, c, r, c - 1, color);
    addMove(board, moves, r, c, r, c + 1, color);
  }
}

// isKingAttacked removed — use rules.js isInCheck instead to avoid duplication.
// See ISSUES.md #153 (Chinese Chess AI: isKingAttacked duplicates rules.js isInCheck logic).
//
// PERFORMANCE (Phase 2): rules.js isInCheck scans all 90 squares and runs full
// move validation per enemy piece — it is the hottest call in the search
// (legality filter for every pseudo-move at every node). isInCheckFast scans
// OUTWARD from the king (palace-localised) and detects exactly the attacks
// that can reach a king: chariot rays, cannon-with-screen, horse-with-leg,
// pawn (forward + crossed sideways), and the flying general. Advisors and
// elephants can never attack an enemy king (palace/river bound), and enemy
// kings only matter via the flying general, so they are excluded by design.
// A load-time CODE GUARD below proves fast === rules.js on crafted positions;
// any future rules change must keep them agreeing or the guard throws.

function isInCheckFast(board, color) {
  const enemy = color === RED ? 'b_' : 'r_';
  // King is always inside its palace: red rows 7-9, black rows 0-2, cols 3-5.
  const r0 = color === RED ? 7 : 0;
  const r1 = color === RED ? 9 : 2;
  let kr = -1, kc = -1;
  const kingPiece = color + '_k';
  for (let r = r0; r <= r1 && kr < 0; r++) {
    for (let c = 3; c <= 5; c++) {
      if (board[r][c] === kingPiece) { kr = r; kc = c; break; }
    }
  }
  if (kr < 0) return false; // no king — same as rules.js isInCheck

  // Chariot / cannon / flying general: shared ray walk per direction.
  // First piece: enemy chariot = check; enemy king (vertical only) = flying
  // general check. After one screen: next piece enemy cannon = check.
  // Vertical rays (dr = -1 / 1):
  for (const dr of [-1, 1]) {
    let screen = false;
    for (let r = kr + dr; r >= 0 && r < 10; r += dr) {
      const p = board[r][kc];
      if (p) {
        if (!screen) {
          if (p === enemy + 'r' || p === enemy + 'k') return true;
          screen = true;
        } else {
          if (p === enemy + 'c') return true;
          break;
        }
      }
    }
  }
  // Horizontal rays (dc = -1 / 1) — enemy king impossible on a shared rank
  // (palaces never overlap rows), so only chariot/cannon apply.
  for (const dc of [-1, 1]) {
    let screen = false;
    for (let c = kc + dc; c >= 0 && c < 9; c += dc) {
      const p = board[kr][c];
      if (p) {
        if (!screen) {
          if (p === enemy + 'r') return true;
          screen = true;
        } else {
          if (p === enemy + 'c') return true;
          break;
        }
      }
    }
  }

  // Horse: 8 knight offsets from the king; the blocking leg sits relative to
  // the HORSE, which from the king's view resolves to these squares.
  for (const [dr, dc] of KNIGHT_STEPS) {
    const hr = kr + dr, hc = kc + dc;
    if (hr < 0 || hr > 9 || hc < 0 || hc > 8) continue;
    if (board[hr][hc] !== enemy + 'n') continue;
    // Leg square: if the horse moves 2 in a direction, its leg is the square
    // adjacent to the horse along that direction (expressed via king coords).
    const legR = Math.abs(dr) === 2 ? kr + dr / 2 : kr + dr;
    const legC = Math.abs(dc) === 2 ? kc + dc / 2 : kc + dc;
    if (!board[legR][legC]) return true;
  }

  // Pawn: enemy pawn directly forward of the king, or crossed enemy pawn
  // beside it. Crossed status is guaranteed by geometry (kings sit deep in
  // enemy pawn territory: red king rows 7-9 >= 5, black king rows 0-2 <= 4).
  const pf = color === RED ? kr - 1 : kr + 1; // enemy pawn advances toward us
  if (pf >= 0 && pf < 10 && board[pf][kc] === enemy + 'p') return true;
  if (kc > 0 && board[kr][kc - 1] === enemy + 'p') return true;
  if (kc < 8 && board[kr][kc + 1] === enemy + 'p') return true;

  return false;
}

// CODE GUARD: isInCheckFast must agree with rules.js isInCheck on every
// position class that can reach a king. Runs once at module load; a mismatch
// means the fast scanner lost an attack pattern — fix it, never weaken this.
function assertFastCheckMatchesRules() {
  const mk = (pieces) => {
    const b = getInitialBoard();
    for (let r = 0; r < 10; r++) for (let c = 0; c < 9; c++) b[r][c] = null;
    for (const [p, r, c] of pieces) b[r][c] = p;
    return b;
  };
  const cases = [
    // [label, pieces, color]. Black king sits at (0,3) in the quiet cases so
    // the kings do NOT share file 4 (facing kings would make every case
    // "check" via the flying general for the wrong reason).
    ['initial-quiet', [['r_k', 9, 4], ['b_k', 0, 3]], RED],
    ['initial-quiet-black', [['r_k', 9, 4], ['b_k', 0, 3]], BLACK],
    ['rook-check', [['r_k', 9, 4], ['b_k', 0, 3], ['b_r', 5, 4]], RED],
    ['rook-blocked', [['r_k', 9, 4], ['b_k', 0, 3], ['b_r', 5, 4], ['r_a', 7, 4]], RED],
    ['flying-general', [['r_k', 9, 4], ['b_k', 0, 4]], RED], // same file, empty
    ['flying-general-blocked', [['r_k', 9, 4], ['b_k', 0, 4], ['r_c', 5, 4]], RED],
    ['cannon-check', [['r_k', 9, 4], ['b_k', 0, 3], ['b_c', 5, 4], ['r_a', 7, 4]], RED],
    ['cannon-no-check-two-screens', [['r_k', 9, 4], ['b_k', 0, 3], ['b_c', 5, 4], ['r_a', 7, 4], ['r_p', 6, 4]], RED],
    ['horse-check', [['r_k', 9, 4], ['b_k', 0, 3], ['b_n', 7, 3]], RED],
    ['horse-leg-blocked', [['r_k', 9, 4], ['b_k', 0, 3], ['b_n', 7, 3], ['r_p', 8, 3]], RED],
    ['black-in-check', [['r_k', 9, 4], ['b_k', 0, 4], ['r_r', 2, 4]], BLACK],
    ['black-pawn-check', [['r_k', 9, 4], ['b_k', 0, 3], ['b_p', 8, 4]], RED],
    ['red-pawn-check', [['r_k', 9, 4], ['b_k', 0, 4], ['r_p', 1, 4]], BLACK],
    ['crossed-pawn-side-check', [['r_k', 9, 4], ['b_k', 0, 3], ['b_p', 9, 3]], RED],
    ['quiet-adjacent-pawn', [['r_k', 9, 4], ['b_k', 0, 3], ['b_p', 7, 4]], RED],
  ];
  for (const [label, pieces, color] of cases) {
    const b = mk(pieces);
    const rulesSays = isInCheck(b, color);
    const fastSays = isInCheckFast(b, color);
    if (rulesSays !== fastSays) {
      throw new Error(
        `isInCheckFast diverges from rules.js isInCheck on "${label}" (${color}): ` +
        `rules=${rulesSays} fast=${fastSays}`
      );
    }
  }
}
assertFastCheckMatchesRules();

// Generate moves for `color`. With legalOnly=true every move is verified not to
// leave (or put) our own king in check.
function generateMoves(board, color, legalOnly = true) {
  const moves = [];

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const piece = board[r][c];
      if (!piece || piece[0] !== color) continue;

      switch (piece[2]) {
        case 'k': addKing(board, r, c, color, moves); break;
        case 'a': addAdvisor(board, r, c, color, moves); break;
        case 'b': addElephant(board, r, c, color, moves); break;
        case 'n': addHorse(board, r, c, color, moves); break;
        case 'r': addRook(board, r, c, color, moves); break;
        case 'c': addCannon(board, r, c, color, moves); break;
        case 'p': addPawn(board, r, c, color, moves); break;
        default: break;
      }
    }
  }

  if (!legalOnly) return moves;

  const legal = [];
  for (const m of moves) {
    makeMove(board, m);
    // A move that attacks the enemy king is a checking move: killing moves
    // (絕殺) almost always begin with check, so flag it for move ordering.
    m.givesCheck = isInCheckFast(board, opposite(color));
    if (!isInCheckFast(board, color)) legal.push(m);
    unmakeMove(board, m);
  }
  return legal;
}

// Public helper kept for parity with the rest of the app
// ({ from: {row,col}, to: {row,col} } objects, never touches the input board).
export function generateLegalMoves(board, color) {
  const work = board.map((row) => row.slice());
  return generateMoves(work, color, true).map(toPublicMove);
}

// PERFORMANCE (Phase 2): captures-only generator for quiescence search.
// generateMoves + filter legality-checks EVERY pseudo-move (make/unmake +
// check scan) including the quiet moves quiescence immediately discards.
// This variant legality-checks CAPTURES ONLY: quiet moves are never validated
// because they are never searched in quiescence. When in check, callers must
// fall back to the full generator (all evasions are needed, not just
// capturing evasions).
function addCapture(board, moves, fr, fc, tr, tc, color) {
  if (!inside(tr, tc)) return;
  const target = board[tr][tc];
  if (!target || target[0] === color) return;
  moves.push({ fr, fc, tr, tc, captured: target, attacker: board[fr][fc] });
}

function generateCaptureMoves(board, color) {
  const captures = [];

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const piece = board[r][c];
      if (!piece || piece[0] !== color) continue;

      switch (piece[2]) {
        case 'k':
          for (const [dr, dc] of ORTHO_STEPS) {
            if (isInPalace(r + dr, c + dc, color)) addCapture(board, captures, r, c, r + dr, c + dc, color);
          }
          break;
        case 'a':
          for (const [dr, dc] of DIAG_STEPS) {
            if (isInPalace(r + dr, c + dc, color)) addCapture(board, captures, r, c, r + dr, c + dc, color);
          }
          break;
        case 'b':
          for (const [dr, dc] of ELEPHANT_STEPS) {
            const tr = r + dr, tc = c + dc;
            if (!inside(tr, tc)) continue;
            if (color === RED ? tr < 5 : tr > 4) continue;
            if (board[r + dr / 2][c + dc / 2]) continue;
            addCapture(board, captures, r, c, tr, tc, color);
          }
          break;
        case 'n':
          for (const [dr, dc] of KNIGHT_STEPS) {
            const tr = r + dr, tc = c + dc;
            if (!inside(tr, tc)) continue;
            const legR = r + (Math.abs(dr) === 2 ? Math.sign(dr) : 0);
            const legC = c + (Math.abs(dc) === 2 ? Math.sign(dc) : 0);
            if (board[legR][legC]) continue;
            addCapture(board, captures, r, c, tr, tc, color);
          }
          break;
        case 'r':
          for (const [dr, dc] of ORTHO_STEPS) {
            let tr = r + dr, tc = c + dc;
            while (inside(tr, tc)) {
              const target = board[tr][tc];
              if (target) {
                if (target[0] !== color) addCapture(board, captures, r, c, tr, tc, color);
                break;
              }
              tr += dr; tc += dc;
            }
          }
          break;
        case 'c':
          for (const [dr, dc] of ORTHO_STEPS) {
            let tr = r + dr, tc = c + dc;
            let hasScreen = false;
            while (inside(tr, tc)) {
              const target = board[tr][tc];
              if (!hasScreen) {
                if (target) hasScreen = true;
              } else if (target) {
                if (target[0] !== color) addCapture(board, captures, r, c, tr, tc, color);
                break;
              }
              tr += dr; tc += dc;
            }
          }
          break;
        case 'p': {
          const forward = color === RED ? -1 : 1;
          addCapture(board, captures, r, c, r + forward, c, color);
          const crossed = color === RED ? r <= 4 : r >= 5;
          if (crossed) {
            addCapture(board, captures, r, c, r, c - 1, color);
            addCapture(board, captures, r, c, r, c + 1, color);
          }
          break;
        }
        default: break;
      }
    }
  }

  // Legality: only captures can be validated — they are the only moves quiescence searches.
  const legal = [];
  for (const m of captures) {
    makeMove(board, m);
    if (!isInCheckFast(board, color)) legal.push(m);
    unmakeMove(board, m);
  }
  return legal;
}
// #endregion

// #region CELL 4: Alpha-Beta 搜尋 with Transposition Table (negamax + quiescence)
function toPublicMove(m) {
  return {
    from: { row: m.fr, col: m.fc },
    to: { row: m.tr, col: m.tc }
  };
}

// MVV-LVA capture scoring: capturing a big piece with a small one is best.
// This is a pure material calculation — not a hard-coded heuristic bonus.
// Returns higher score for better captures.
function captureScore(m) {
  if (!m.captured) return 0;
  const victim = PIECE_VALUE[m.captured[2]] || 0;
  const attacker = PIECE_VALUE[m.attacker[2]] || 0;
  return victim * 10 - attacker;
}

// History heuristic table: history[color][fromRow][fromCol][toRow][toCol]
// Incremented when a move causes a beta cutoff (good move), decremented
// otherwise. Used for move ordering — no hard-coded bonuses.
const HISTORY = new Map();
function historyKey(color, fr, fc, tr, tc) {
  return `${color}|${fr}|${fc}|${tr}|${tc}`;
}
function getHistory(m) {
  return HISTORY.get(historyKey(m.attacker[0], m.fr, m.fc, m.tr, m.tc)) || 0;
}
function addHistory(m, delta) {
  const key = historyKey(m.attacker[0], m.fr, m.fc, m.tr, m.tc);
  HISTORY.set(key, (HISTORY.get(key) || 0) + delta);
}

// Killer moves: moves that caused beta cutoffs at a given ply. Stored per ply
// so the search tries them first at the same depth in other branches.
const KILLERS = new Map(); // ply -> [move1, move2]
function getKiller(ply, m) {
  const list = KILLERS.get(ply) || [];
  return list.some(k =>
    k.fr === m.fr && k.fc === m.fc && k.tr === m.tr && k.tc === m.tc
  );
}
function addKiller(ply, m) {
  let list = KILLERS.get(ply) || [];
  // Don't duplicate
  if (list.some(k =>
    k.fr === m.fr && k.fc === m.fc && k.tr === m.tr && k.tc === m.tc
  )) return;
  list.unshift(m);
  if (list.length > 2) list.pop();
  KILLERS.set(ply, list);
}

// Order moves for alpha-beta efficiency. Ordering factors (in priority order):
//   1. Transposition table best move (handled by caller — PV move first)
//   2. Captures (MVV-LVA: big victim, small attacker)
//   3. Killer moves (caused beta cutoff at this ply before)
//   4. History heuristic (caused beta cutoffs historically)
//   5. Gives check (forcing move)
// No hard-coded point bonuses — captures use material values, everything else
// is learned from the search itself.
function orderMoves(moves, ply, ttMove) {
  moves.sort((a, b) => {
    // TT move first
    if (ttMove) {
      const aIsTT = a.fr === ttMove.fr && a.fc === ttMove.fc &&
                    a.tr === ttMove.tr && a.tc === ttMove.tc;
      const bIsTT = b.fr === ttMove.fr && b.fc === ttMove.fc &&
                    b.tr === ttMove.tr && b.tc === ttMove.tc;
      if (aIsTT && !bIsTT) return -1;
      if (bIsTT && !aIsTT) return 1;
    }
    // Captures before quiet moves (MVV-LVA)
    const aCap = a.captured ? 1 : 0;
    const bCap = b.captured ? 1 : 0;
    if (aCap !== bCap) return bCap - aCap;
    if (aCap && bCap) {
      return captureScore(b) - captureScore(a);
    }
    // Killer moves
    const aKiller = getKiller(ply, a) ? 1 : 0;
    const bKiller = getKiller(ply, b) ? 1 : 0;
    if (aKiller !== bKiller) return bKiller - aKiller;
    // History heuristic
    return getHistory(b) - getHistory(a);
  });
}

function moveOrderScore(m) {
  // Kept for backward compatibility; ordering now done in orderMoves()
  // with history/killer/capture scoring. Returns capture score only.
  return captureScore(m);
}

function outOfTime(ctx) {
  if (ctx.aborted) return true;
  // Checking the clock on every node is slow; sample it.
  if ((ctx.nodes++ & 255) === 0) {
    const now = Date.now();
    if (now > ctx.deadline) {
      ctx.aborted = true;
    } else if (now - ctx.chunkStart > 50) {
      // Yield to main thread if chunk took >50ms
      ctx.shouldYield = true;
    }
  }
  return ctx.aborted;
}

// Transposition table entry
const TT_FLAG_EXACT = 0;
const TT_FLAG_ALPHA = 1;
const TT_FLAG_BETA = 2;

class TranspositionTable {
  constructor(maxSize = 50000) {
    this.table = new Map();
    this.maxSize = maxSize;
  }
  
  get(key) {
    return this.table.get(key);
  }
  
  set(key, depth, score, flag, bestMove) {
    // Simple size management - clear if too large
    if (this.table.size >= this.maxSize) {
      // Remove oldest entries (first 10%)
      const keysToDelete = Array.from(this.table.keys()).slice(0, this.maxSize * 0.1);
      for (const k of keysToDelete) this.table.delete(k);
    }
    this.table.set(key, { depth, score, flag, bestMove });
  }
  
  clear() {
    this.table.clear();
  }
}

// Captures-only quiescence extension with depth cap.
// Avoids the horizon effect by examining captures until the position is quiet.
// When in check, also generates evasions (check responses).
//
// Quiescence continues until:
//   * qDepth reaches 0 (cap at 6 ply to prevent explosion), or
//   * No more captures/evasions available, or
//   * Stand-pat score is outside [alpha, beta] (alpha-beta cutoff), or
//   * Delta pruning: standPat - delta < alpha and not in check (quiet position
//     can't improve enough to matter)
// Returns standPat for quiet positions.
// Returns -MATE_SCORE + ply if the side to move is checkmated in quiescence.
const QUIESCE_MAX_DEPTH = 6;
const QUIESCE_DELTA = 300; // centipawns — skip captures that can't improve alpha

function quiesce(board, color, alpha, beta, ctx, tt, history, qDepth = QUIESCE_MAX_DEPTH, ply = 0) {
  ctx.qNodes = (ctx.qNodes || 0) + 1;
  if (outOfTime(ctx)) return 0;

  const standPat = evaluateBoard(board, color);
  if (standPat >= beta) return standPat;
  if (standPat > alpha) alpha = standPat;

  const inCheck = isInCheckFast(board, color);

  // Depth cap: if we're out of quiesce depth, stop and return stand-pat.
  if (qDepth <= 0) {
    return standPat;
  }

  // Delta pruning: in a quiet position (not in check), if even capturing the
  // most valuable enemy piece wouldn't improve alpha, skip quiescence.
  if (!inCheck && standPat - QUIESCE_DELTA < alpha) {
    return alpha;
  }

  // Generate moves: capture-only (cheap legality path) when quiet; when in
  // check, all evasions are needed so fall back to the full generator.
  let moves;
  if (inCheck) {
    moves = generateMoves(board, color, true);
  } else {
    moves = generateCaptureMoves(board, color);
  }
  orderMoves(moves, 0, null);

  // No legal moves in quiescence: checkmate (in check) or stalemate (not in check).
  // Prefer faster mates (node-relative mate score).
  if (moves.length === 0) {
    return inCheck ? -MATE_SCORE + ply : standPat;
  }

  for (const m of moves) {
    makeMove(board, m);

    // History STACK: push child hash, pop after recursion (no array copies).
    const childHash = hashBoard(board, opposite(color));
    history.push(childHash);

    // Repetition: threefold = draw (score 0) — history already includes the
    // child position as its last element, so >= 3 occurrences = threefold.
    if (countPositionOccurrences(history, childHash) >= 3) {
      history.pop();
      unmakeMove(board, m);
      return 0;
    }

    const score = -quiesce(board, opposite(color), -beta, -alpha, ctx, tt, history, qDepth - 1, ply + 1);
    history.pop();
    unmakeMove(board, m);
    if (ctx.aborted) return 0;
    if (score >= beta) return score;
    if (score > alpha) alpha = score;
  }

  return alpha;
}

function negamax(board, color, depth, alpha, beta, ply, ctx, tt, history, cfg, checkExt = 0) {
  if (outOfTime(ctx)) return 0;

  // Hash ONCE per node — reused for repetition, TT probe, ttMove and TT store
  // (previously computed up to 3 times per node).
  const boardHash = hashBoard(board, color);

  // Repetition scoring BEFORE the TT probe: a TT hit must never override the
  // game-state truth that this position repeats (draw). `history` is the
  // shared position stack and already ends with THIS position's hash (pushed
  // by the parent), so >= 2 occurrences = twofold repetition.
  if (history && countPositionOccurrences(history, boardHash) >= 2) {
    return 0; // draw by repetition
  }

  // Transposition table lookup (mate scores are stored node-relative and
  // re-adjusted by the current ply so mate DISTANCES stay correct across
  // different parts of the tree).
  let ttMove = null;
  if (tt) {
    const ttEntry = tt.get(boardHash);
    if (ttEntry) {
      let ttScore = ttEntry.score;
      if (ttScore > MATE_TT_BOUND) ttScore -= ply;
      else if (ttScore < -MATE_TT_BOUND) ttScore += ply;
      if (ttEntry.depth >= depth) {
        if (ttEntry.flag === TT_FLAG_EXACT) return ttScore;
        if (ttEntry.flag === TT_FLAG_ALPHA && ttScore <= alpha) return ttScore;
        if (ttEntry.flag === TT_FLAG_BETA && ttScore >= beta) return ttScore;
      }
      if (ttEntry.bestMove) ttMove = ttEntry.bestMove;
    }
  }

  const inCheck = isInCheckFast(board, color);

  if (depth <= 0) {
    // Check extension: when in check at the horizon, search one more ply of
    // full legal moves (not just captures) so we don't miss forced mates just
    // beyond the search horizon. Limited to 2 extensions to prevent explosion.
    if (inCheck && checkExt < 2) {
      depth = 1;
    } else {
      if (cfg.useQuiescence) {
        return quiesce(board, color, alpha, beta, ctx, tt, history, QUIESCE_MAX_DEPTH, ply);
      } else {
        // Easy mode: static evaluation only (no quiescence = horizon effect)
        return evaluateBoard(board, color);
      }
    }
  }

  const moves = generateMoves(board, color, true);
  if (moves.length === 0) {
    // In xiangqi a side with no legal move loses, whether it is checkmate (絕殺)
    // or stalemate (困斃). Prefer faster mates.
    if (typeof process !== 'undefined' && process.env && process.env.AI_DEBUG_ROOT) {
      console.log(`[AI_DEBUG_MATE] ply=${ply} color=${color} no-legal-moves board:`);
      for (let r = 0; r < 10; r++) {
        let row = '';
        for (let c = 0; c < 9; c++) row += (board[r][c] ? board[r][c] : '..').padEnd(4);
        console.log('  ' + row);
      }
    }
    return -MATE_SCORE + ply;
  }

  orderMoves(moves, ply, ttMove);

  let best = -Infinity;
  let bestMove = null;
  let originalAlpha = alpha;

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    makeMove(board, m);

    // History STACK: push the child position hash, pop after the recursion.
    // Replaces the per-node [...history, hash] array copy (allocation churn).
    history.push(hashBoard(board, opposite(color)));

    // PVS (Principal Variation Search / NegaScout):
    // Search the first move with a full window. For subsequent moves, use a
    // null window (alpha, alpha+1) — if it fails high, re-search with full
    // window. This is much more efficient than aspiration windows.
    let score;
    const nextCheckExt = inCheck ? checkExt + 1 : 0;
    if (i === 0) {
      score = -negamax(board, opposite(color), depth - 1, -beta, -alpha, ply + 1, ctx, tt, history, cfg, nextCheckExt);
    } else {
      score = -negamax(board, opposite(color), depth - 1, -alpha - 1, -alpha, ply + 1, ctx, tt, history, cfg, nextCheckExt);
      if (score > alpha && score < beta) {
        // Null window failed high — re-search with full window
        ctx.pvsReSearches = (ctx.pvsReSearches || 0) + 1;
        score = -negamax(board, opposite(color), depth - 1, -beta, -alpha, ply + 1, ctx, tt, history, cfg, nextCheckExt);
      }
    }
    history.pop();
    unmakeMove(board, m);
    if (ctx.aborted) return 0;

    if (score > best) {
      best = score;
      bestMove = m;
    }
    if (best > alpha) alpha = best;
    if (alpha >= beta) {
      // Beta cutoff: record killer and history for move ordering
      if (!m.captured) {
        addKiller(ply, m);
        addHistory(m, depth * depth);
      }
      break;
    }
  }

  // Store in transposition table — node-relative mate scores (root-relative
  // s becomes s + ply for winning mates, s - ply for losing mates).
  if (tt) {
    let flag = TT_FLAG_EXACT;
    if (best <= originalAlpha) flag = TT_FLAG_ALPHA;
    else if (best >= beta) flag = TT_FLAG_BETA;
    let storeScore = best;
    if (storeScore > MATE_TT_BOUND) storeScore += ply;
    else if (storeScore < -MATE_TT_BOUND) storeScore -= ply;
    tt.set(boardHash, depth, storeScore, flag, bestMove);
  }

  return best;
}

// Exported entry point used by the game controller.
//   getAIMove(board, color, difficulty) -> { from, to } | null
export function getAIMove(board, color, difficulty = 'medium') {
  return findBestMove(board, color, difficulty);
}

function makeSearchStats(nodes, depthReached, elapsedMs, qNodes, pvsReSearches) {
  return {
    nodes,
    qNodes,
    depthReached,
    elapsedMs,
    pvsReSearches,
    nodesPerSec: elapsedMs > 0 ? nodes / (elapsedMs / 1000) : 0
  };
}

// CODE GUARD: the AI must never return a move that rules.js considers illegal.
// If this throws, the AI move generator (addKing/addAdvisor/addElephant/
// addHorse/addRook/addCannon/addPawn) has diverged from rules.js legality — fix
// the generator, do not weaken or remove this guard. See also:
// https://github.com/.../STRUCTURES.md §4.1 (AI and rules.js must stay consistent).
function assertValidAIMove(board, color, move) {
  if (!move) return;
  const legal = getAllLegalMoves(board, color);
  const ok = legal.some(
    (l) =>
      l.from.row === move.from.row &&
      l.from.col === move.from.col &&
      l.to.row === move.to.row &&
      l.to.col === move.to.col
  );
  if (!ok) throw new Error(`AI returned an illegal move: ${JSON.stringify(move)}`);
}

/**
 * Returns true if `move` leaves the moved piece en prise: after making the
 * move, the opponent has a legal capture of the moved piece at its destination
 * square. Kings are excluded (cannot be captured). Moves that themselves
 * capture a piece are not "hanging" — they are trades, not gifts.
 * Used as a safety net so the AI never gifts pieces for free, especially at
 * shallow search depths.
 *
 * `move` is an internal move record {fr, fc, tr, tc, captured, attacker}.
 */
function isMoveHangingPiece(board, color, move) {
  if (!move) return false;

  // Simulate the move on a copy to see what piece lands where.
  const sim = board.map((row) => row.slice());
  const piece = sim[move.fr][move.fc];
  sim[move.tr][move.tc] = piece;
  sim[move.fr][move.fc] = null;

  const movedPiece = sim[move.tr][move.tc];
  if (!movedPiece) return false;
  if (movedPiece[2] === 'k') return false; // kings cannot be captured

  const opponent = opposite(color);
  const oppMoves = getAllLegalMoves(sim, opponent);

  return oppMoves.some(m => {
    // Can the opponent capture the moved piece at its destination?
    if (m.to.row !== move.tr || m.to.col !== move.tc) return false;
    const victim = sim[m.to.row][m.to.col];
    if (!victim || victim[0] !== color) return false;
    // Only count as "hanging" if the attacker is not more valuable than the victim
    // (avoids calling a sound sacrifice "hanging").
    const attackerValue = PIECE_VALUE[victim[2]] || 0;
    const victimValue = PIECE_VALUE[movedPiece[2]] || 0;
    return attackerValue <= victimValue;
  });
}

export async function findBestMoveWithStats(board, color, difficulty = 'medium', history = [], options = {}) {
  const baseCfg = DIFFICULTY[difficulty] || DIFFICULTY.medium;
  const cfg = { ...baseCfg, ...(options || {}) };
  const startedAt = Date.now();

  // Search on a private copy so a bug can never corrupt the live board.
  const work = board.map((row) => row.slice());
  const rootMoves = generateMoves(work, color, true);

  // --- Opening book: play principled moves without searching ---
  // Check book before searching so the AI never opens with a weak move
  // like 炮2進3 (cannon advances without development).
  const bookMove = openingBookMove(work, color);
  if (bookMove) {
    return {
      move: bookMove,
      stats: makeSearchStats(1, 1, Date.now() - startedAt),
    };
  }

  // CODE GUARD: every AI-generated root move must be legal per rules.js.
  const rulesMoves = rulesGetAllLegalMoves(work, color);
  const aiRootKeys = new Set(rootMoves.map(m => `${m.fr},${m.fc}|${m.tr},${m.tc}`));
  for (const rm of rulesMoves) {
    const key = `${rm.from.row},${rm.from.col}|${rm.to.row},${rm.to.col}`;
    if (!aiRootKeys.has(key)) {
      throw new Error(
        `AI move generator missing legal move at root: ${key}. ` +
        'ai.js generators diverged from rules.js — keep them in sync.'
      );
    }
  }

  if (rootMoves.length === 0) {
    return { move: null, stats: makeSearchStats(0, 0, Date.now() - startedAt) };
  }
  if (rootMoves.length === 1) {
    return {
      move: toPublicMove(rootMoves[0]),
      stats: makeSearchStats(0, 1, Date.now() - startedAt)
    };
  }

  // Order root moves with history/killer/capture heuristic (no hard-coded bonus)
  orderMoves(rootMoves, 0, null);

  const ctx = { deadline: Date.now() + cfg.timeMs, nodes: 0, aborted: false, chunkStart: Date.now() };
  const tt = cfg.useTT ? new TranspositionTable() : null;

  // Build initial history with the current position exactly once.
  const initialHistory = ensureCurrentPosition(history, board, color);
  // History STACK shared by the whole search: seeded once with the game's
  // position history (ends with the current position), push/pop per move.
  const historyStack = initialHistory.slice();

  let bestMove = rootMoves[0];
  let bestMoveScore = -Infinity;
  let depthReached = 0;
  let completedScores = null; // root move scores of the last completed depth
  let mateFound = false;

  for (let depth = 1; depth <= cfg.maxDepth; depth++) {
    const moves = rootMoves.slice();
    // Search last iteration's best move first (PV move ordering)
    const idx = moves.findIndex(m =>
      m.fr === bestMove.fr && m.fc === bestMove.fc &&
      m.tr === bestMove.tr && m.tc === bestMove.tc
    );
    if (idx > 0) {
      moves.splice(idx, 1);
      moves.unshift(bestMove);
    }

    // Full-window search at root — PVS inside negamax handles windowing
    let alpha = -Infinity;
    let beta = Infinity;

    let bestScore = -Infinity;
    let bestThisDepth = null;
    const iterScores = [];

    for (const m of moves) {
      makeMove(work, m);

      historyStack.push(hashBoard(work, opposite(color)));

      let score = -negamax(work, opposite(color), depth - 1, -beta, -alpha, 1, ctx, tt, historyStack, cfg, 0);
      historyStack.pop();
      unmakeMove(work, m);
      if (ctx.aborted) break;

      iterScores.push({ move: m, score });

      if (score > bestScore) {
        bestScore = score;
        bestThisDepth = m;
      }
      // Randomized levels (beginner) need TRUE scores for every root move:
      // with alpha narrowing, non-best moves return fail-low UPPER BOUNDS
      // that equal alpha, which would masquerade as ties in the
      // randomTolerance filter. Keep the root window open for those levels
      // (cheap — beginner searches depth 2). Other levels narrow as normal.
      if (!cfg.randomTolerance && score > alpha) alpha = score;
    }

    // Discard a partial iteration (its scores are unreliable).
    if (ctx.aborted) break;
    completedScores = iterScores;
    if (bestThisDepth) {
      bestMove = bestThisDepth;
      bestMoveScore = bestScore;
    }
    depthReached = depth;
    // A forced win was found; deeper search cannot improve on it.
    if (bestScore >= MATE_SCORE - 1000) { mateFound = true; break; }
  }

  // Phase 4 — beginner randomization: from the last COMPLETED depth's root
  // scores, pick uniformly among moves within cfg.randomTolerance of the
  // best. Forced mates bypass randomization (always play the mating move).
  if (
    cfg.randomTolerance > 0 &&
    completedScores && completedScores.length > 1 &&
    !mateFound
  ) {
    const candidates = completedScores.filter(
      (e) => e.score >= bestMoveScore - cfg.randomTolerance
    );
    if (candidates.length > 1) {
      bestMove = candidates[Math.floor(Math.random() * candidates.length)].move;
    }
  }

  // CODE GUARD: never hand the controller an illegal move.
  assertValidAIMove(board, color, toPublicMove(bestMove));

  // DIAGNOSTIC (env-gated): AI_DEBUG_ROOT=1 prints the last completed depth's
  // root move scores. Zero cost unless explicitly enabled.
  if (typeof process !== 'undefined' && process.env && process.env.AI_DEBUG_ROOT) {
    const rows = (completedScores || []).map((e) => `${e.move.fr},${e.move.fc}->${e.move.tr},${e.move.tc}=${e.score}`);
    console.log(`[AI_DEBUG_ROOT] depth=${depthReached} chosen=${bestMove.fr},${bestMove.fc}->${bestMove.tr},${bestMove.tc} score=${bestMoveScore}`);
    console.log(`[AI_DEBUG_ROOT] root: ${rows.join(' | ')}`);
  }

  return {
    move: toPublicMove(bestMove),
    stats: makeSearchStats(ctx.nodes, depthReached, Date.now() - startedAt, ctx.qNodes, ctx.pvsReSearches)
  };
}

export async function findBestMove(board, color, difficulty = 'medium', history = []) {
  return (await findBestMoveWithStats(board, color, difficulty, history)).move;
}

// #region CODE GUARD: AI move generator vs rules.js consistency
//
// FEEDBACK #3 (Chinese Chess AI): "strange moves, detached from logic."
// Root-cause risk: ai.js duplicates rules.js's movement rules (addKing/addAdvisor/
// addElephant/addHorse/addRook/addCannon/addPawn vs isValidMoveBasic). If a future
// edit touches one side and not the other, the AI may generate illegal or bizarre
// moves that rules.js rejects. This guard runs once at module load on the initial
// board and throws a clear error if the two diverge, so the regression is caught
// immediately instead of surfacing as "strange moves" in play.
//
// Related ISSUES.md entries: #150 (duplicated move generator), #204 (isKingAttacked
// duplicates isInCheck). Do not remove this guard without replacing it with an
// equivalent consistency check.
function aiMoveKey(m) {
  return m.from.row + ',' + m.from.col + '|' + m.to.row + ',' + m.to.col;
}

export function assertAIGeneratorMatchesRules(board) {
  const keySet = (moves) => new Set(moves.map(aiMoveKey));
  let missing = 0;
  let extra = 0;
  for (const color of [RED, BLACK]) {
    const work = board.map((row) => row.slice());
    const aiMoves = generateLegalMoves(board, color);
    const rulesMoves = rulesGetAllLegalMoves(work, color);
    const aiSet = keySet(aiMoves);
    const rulesSet = keySet(rulesMoves);
    for (const m of rulesMoves) if (!aiSet.has(aiMoveKey(m))) missing++;
    for (const m of aiMoves) if (!rulesSet.has(aiMoveKey(m))) extra++;
  }
  if (missing > 0 || extra > 0) {
    throw new Error(
      'AI move generator (ai.js) diverges from rules.js: ' +
      missing + ' legal moves missing, ' + extra + ' extra moves. ' +
      'Keep ai.js generators in sync with rules.js to avoid "strange moves".'
    );
  }
}

// Run once at module load on the standard initial position.
assertAIGeneratorMatchesRules(rulesGetInitialBoard());
// #endregion
// #endregion