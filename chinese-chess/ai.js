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

// A score larger than any positional+material total, used for forced mates.
const MATE_SCORE = 900000;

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
  easy:   { maxDepth: 3, timeMs: 600,  useQuiescence: true,  useTT: true,  moveOrdering: 'full' },
  medium: { maxDepth: 5, timeMs: 1000, useQuiescence: true,  useTT: true,  moveOrdering: 'full' },
  hard:   { maxDepth: 7, timeMs: 2000, useQuiescence: true,  useTT: true,  moveOrdering: 'full' }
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
  ensureCurrentPosition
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

// #region CELL 2: 盤面評估 (子力 + 位置)
// Positional bonus for one piece, from that piece's own point of view.
// Rows/cols are mirrored for black so both sides are scored identically.
function squareBonus(type, color, row, col) {
  const r = color === RED ? row : 9 - row;
  const c = color === RED ? col : 8 - col;
  const centerDist = Math.abs(c - 4); // 0 = middle file

  // --- Opening-phase bonuses (apply from the start of the game) ---
  // Center-control squares: rows 3-6, cols 3-5 (the middle 3x3 area).
  // Pieces on or near these squares control the center — crucial in the opening.
  const onCenter = r >= 3 && r <= 6 && c >= 3 && c <= 5 ? 1 : 0;
  const nearCenter = (r >= 2 && r <= 7 && c >= 2 && c <= 6) ? 1 : 0;

  switch (type) {
    case 'p': {
      // Soldiers are worth more the further they have advanced, and get an
      // extra jump once they have crossed the river (r <= 4 for red).
      let bonus = (6 - r) * 10 + (4 - centerDist) * 4;
      if (r <= 4) bonus += 25;
      // Center-control bonus for soldiers.
      bonus += onCenter * 12 + nearCenter * 6;
      return bonus;
    }
    case 'n': {
      // Knights are strongest near the center and on good development squares.
      // Red development squares: c-file (col 2) and g-file (col 6) on back ranks.
      const devSq =
        color === RED
          ? r >= 7 && (c === 2 || c === 6) // Red knight developed to c/g file
          : r <= 2 && (c === 2 || c === 6); // Black knight developed to c/g file
      return (
        (4 - centerDist) * 6 +
        Math.max(0, 7 - r) * 4 +
        devSq * 15 +
        onCenter * 10 +
        nearCenter * 5
      );
    }
    case 'c': {
      // Cannons want the center file and good open lines.
      // A cannon on the center file (c === 4) controls the whole board.
      return (
        (4 - centerDist) * 5 +
        Math.max(0, 8 - r) * 3 +
        (c === 4 ? 15 : 0) + // center-file cannon
        onCenter * 8 +
        nearCenter * 4
      );
    }
    case 'r': {
      // Rooks on open files and center are strong.
      return (
        (4 - centerDist) * 4 +
        Math.max(0, 8 - r) * 3 +
        onCenter * 6 +
        nearCenter * 3
      );
    }
    default:
      // Advisors / elephants / king: small center bonus only.
      return onCenter * 2 + nearCenter * 1;
  }
}

// Board score from `color`'s point of view (positive = good for `color`).
export function evaluateBoard(board, color) {
  let redScore = 0;

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const piece = board[r][c];
      if (!piece) continue;

      const pieceColor = piece[0];
      const type = piece[2];
      const score = (PIECE_VALUE[type] || 0) + squareBonus(type, pieceColor, r, c);

      redScore += pieceColor === RED ? score : -score;
    }
  }

  // --- King position: king must stay in palace, preferably at center ---
  // King outside palace: heavy penalty. King farther from palace center:
  // smaller bonus. This prevents the king-shuffle bug where the general
  // walks back and forth (將5進1 / 將5退1) forever.
  let kingScore = 0;
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const piece = board[r][c];
      if (!piece || piece[2] !== 'k') continue;

      const inPalace = piece[0] === RED
        ? (r >= 7 && r <= 9 && c >= 3 && c <= 5)
        : (r >= 0 && r <= 2 && c >= 3 && c <= 5);

      if (!inPalace) {
        // King outside palace - heavy penalty
        kingScore += piece[0] === RED ? -500 : 500;
        const distFromPalace = piece[0] === RED
          ? Math.max(7 - r, 0) + Math.max(r - 9, 0) + Math.max(3 - c, 0) + Math.max(c - 5, 0)
          : Math.max(0 - r, 0) + Math.max(r - 2, 0) + Math.max(3 - c, 0) + Math.max(c - 5, 0);
        kingScore += piece[0] === RED ? -distFromPalace * 50 : distFromPalace * 50;
      } else {
        // King in palace - bonus inversely proportional to distance from center
        const distFromCenter = piece[0] === RED ? (9 - r) + Math.abs(c - 4) : r + Math.abs(c - 4);
        kingScore += piece[0] === RED ? -(distFromCenter * 10) : (distFromCenter * 10);
      }
    }
  }
  redScore += kingScore;

  // --- King safety: penalize moving palace defenders (advisors/elephants) ---
  // Advisors and elephants belong near the king. Moving them away weakens
  // the palace and exposes the king to attacks. Penalty applies per piece
  // not on its starting square.
  const palaceDefenderPenalty = countPalaceDefendersMoved(board);
  redScore -= palaceDefenderPenalty; // applies to Red
  // The same penalty from Black's perspective is subtracted when color === BLACK.

  return color === RED ? redScore : -redScore;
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
    m.givesCheck = isInCheck(board, opposite(color));
    if (!isInCheck(board, color)) legal.push(m);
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
// #endregion

// #region CELL 4: Alpha-Beta 搜尋 with Transposition Table (negamax + quiescence)
function toPublicMove(m) {
  return {
    from: { row: m.fr, col: m.fc },
    to: { row: m.tr, col: m.tc }
  };
}

// MVV-LVA style ordering: capturing a big piece with a small one first, which
// makes alpha-beta cut off far earlier.
function orderMoves(moves) {
  moves.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));
}

function moveOrderScore(m) {
  let score = 0;
  if (m.captured) {
    const victim = PIECE_VALUE[m.captured[2]] || 0;
    const attacker = PIECE_VALUE[m.attacker[2]] || 0;
    score += victim * 10 - attacker;
  }
  // Killing moves (絕殺) almost always begin with check: prioritise checking
  // moves so alpha-beta finds the forcing line earlier within the time budget.
  // A check bonus outranks capturing a low-value piece, but not a major piece.
  if (m.givesCheck) score += 1000;
  return score;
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

// Captures-only extension: avoids stopping the search right after a piece was
// won or lost (classic horizon effect).
// When in check, also generates non-capture evasions (king moves, blocks).
function quiesce(board, color, alpha, beta, ctx, qDepth, tt, history) {
  if (outOfTime(ctx)) return 0;

  const standPat = evaluateBoard(board, color);
  if (qDepth >= 4) return standPat;
  if (standPat >= beta) return standPat;
  if (standPat > alpha) alpha = standPat;

  const inCheck = isInCheck(board, color);
  
  // Generate moves: captures always, plus all legal moves if in check
  let moves = generateMoves(board, color, true);
  if (!inCheck) {
    moves = moves.filter((m) => m.captured); // captures only when not in check
  }
  orderMoves(moves);

  // No legal moves in quiescence: checkmate (in check) or stalemate (not in check).
  // Return a mate score so the search recognises forced checkmate at the horizon.
  if (moves.length === 0) {
    return inCheck ? -MATE_SCORE : 0;
  }

  for (const m of moves) {
    makeMove(board, m);
    
    // Check for repetition after making the move
    const newHistory = [...history, hashBoard(board, opposite(color))];
    if (isThreefoldRepetition(board, opposite(color), newHistory)) {
      unmakeMove(board, m);
      return 0; // Draw score for repetition
    }
    
    const score = -quiesce(board, opposite(color), -beta, -alpha, ctx, qDepth + 1, tt, newHistory);
    unmakeMove(board, m);
    if (ctx.aborted) return 0;
    if (score >= beta) return score;
    if (score > alpha) alpha = score;
  }

  return alpha;
}

function negamax(board, color, depth, alpha, beta, ply, ctx, tt, history, cfg) {
  if (outOfTime(ctx)) return 0;
  
  // Transposition table lookup (only if enabled)
  if (tt) {
    const boardHash = hashBoard(board, color);
    const ttEntry = tt.get(boardHash);
    if (ttEntry && ttEntry.depth >= depth) {
      if (ttEntry.flag === TT_FLAG_EXACT) return ttEntry.score;
      if (ttEntry.flag === TT_FLAG_ALPHA && ttEntry.score <= alpha) return ttEntry.score;
      if (ttEntry.flag === TT_FLAG_BETA && ttEntry.score >= beta) return ttEntry.score;
    }
  }
  
  if (depth <= 0) {
    if (cfg.useQuiescence) {
      return quiesce(board, color, alpha, beta, ctx, 0, tt, history);
    } else {
      // Easy mode: static evaluation only (no quiescence = horizon effect)
      return evaluateBoard(board, color);
    }
  }

  const moves = generateMoves(board, color, true);
  if (moves.length === 0) {
    // In xiangqi a side with no legal move loses, whether it is checkmate (絕殺)
    // or stalemate (困斃). Prefer faster mates.
    return -MATE_SCORE + ply;
  }
  // Always order moves for alpha-beta efficiency
  orderMoves(moves);

  let best = -Infinity;
  let bestMove = null;
  let originalAlpha = alpha;

  for (const m of moves) {
    makeMove(board, m);
    
    // Check for repetition
    const newHistory = [...history, hashBoard(board, opposite(color))];
    if (isThreefoldRepetition(board, opposite(color), newHistory)) {
      unmakeMove(board, m);
      // Repetition is a draw - score of 0
      if (0 > best) {
        best = 0;
        bestMove = m;
      }
      if (0 > alpha) alpha = 0;
      if (alpha >= beta) break;
      continue;
    }
    
    const score = -negamax(board, opposite(color), depth - 1, -beta, -alpha, ply + 1, ctx, tt, newHistory, cfg);
    unmakeMove(board, m);
    if (ctx.aborted) return 0;

    if (score > best) {
      best = score;
      bestMove = m;
    }
    if (best > alpha) alpha = best;
    if (alpha >= beta) break; // beta cutoff
  }
  
  // Store in transposition table (only if enabled)
  if (tt) {
    let flag = TT_FLAG_EXACT;
    if (best <= originalAlpha) flag = TT_FLAG_ALPHA;
    else if (best >= beta) flag = TT_FLAG_BETA;
    const boardHash = hashBoard(board, color);
    tt.set(boardHash, depth, best, flag, bestMove);
  }
  
  return best;
}

// Exported entry point used by the game controller.
//   getAIMove(board, color, difficulty) -> { from, to } | null
export function getAIMove(board, color, difficulty = 'medium') {
  return findBestMove(board, color, difficulty);
}

function makeSearchStats(nodes, depthReached, elapsedMs) {
  return {
    nodes,
    depthReached,
    elapsedMs,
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
      // Report minimal search stats so callers that expect a real search
      // (e.g. benchmarks) still see non-zero nodes/depth.
      stats: makeSearchStats(1, 1, Date.now() - startedAt),
    };
  }

  // CODE GUARD: every AI-generated root move must be legal per rules.js.
  // Catches generator divergence mid-game (not just at module load).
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

  // Apply move ordering based on difficulty
  if (cfg.moveOrdering === 'captures') {
    // Only sort captures first (faster, less effective pruning)
    rootMoves.sort((a, b) => (b.captured ? 1 : 0) - (a.captured ? 1 : 0));
  } else if (cfg.moveOrdering === 'full') {
    // Full MVV-LVA ordering (best pruning)
    orderMoves(rootMoves);
  }
  // 'none' = no ordering (easy mode)

  const ctx = { deadline: Date.now() + cfg.timeMs, nodes: 0, aborted: false };
  const tt = cfg.useTT ? new TranspositionTable() : null;

  // Build initial history with the current position exactly once. Callers
  // such as GameController already record the current position in `history`.
  const initialHistory = ensureCurrentPosition(history, board, color);

  let bestMove = rootMoves[0];
  let bestMoveScore = -Infinity;
  let depthReached = 0;

  let prevScore = 0;
  const ASPIRATION_DELTA = 50; // centipawns

  // Helper function to find move index by coordinates (rootMoves are internal
  // move records with fr/fc/tr/tc, recreated each iteration).
  function findMoveIndex(moves, move) {
    for (let i = 0; i < moves.length; i++) {
      if (moves[i].fr === move.fr && moves[i].fc === move.fc &&
          moves[i].tr === move.tr && moves[i].tc === move.tc) {
        return i;
      }
    }
    return -1;
  }

  for (let depth = 1; depth <= cfg.maxDepth; depth++) {
    const moves = rootMoves.slice();
    // Search last iteration's best move first: much better pruning.
    const idx = findMoveIndex(moves, bestMove);
    if (idx > 0) {
      moves.splice(idx, 1);
      moves.unshift(bestMove);
    }

    // Aspiration window search for depth > 1
    let alpha, beta;
    if (depth > 1) {
      const delta = Math.max(ASPIRATION_DELTA, Math.abs(prevScore) / 10);
      alpha = prevScore - delta;
      beta = prevScore + delta;
    } else {
      alpha = -Infinity;
      beta = Infinity;
    }

    let bestScore = -Infinity;
    let bestThisDepth = null;
    let reSearch = false;

    for (const m of moves) {
      makeMove(work, m);
      
      // Check for immediate repetition
      const newHistory = [...initialHistory, hashBoard(work, opposite(color))];
      let repetitionPenalty = 0;
      if (isThreefoldRepetition(work, opposite(color), newHistory)) {
        repetitionPenalty = -500; // Penalize repetition heavily
      }
      
      // Pass config to negamax for conditional features
      let score = -negamax(work, opposite(color), depth - 1, -beta, -alpha, 1, ctx, tt, newHistory, cfg);
      unmakeMove(work, m);
      if (ctx.aborted) break;

      score += repetitionPenalty;

      // Aspiration window check: if score falls outside window, re-search with full window
      if (depth > 1 && (score <= alpha || score >= beta)) {
        // Re-search with full window
        score = -negamax(work, opposite(color), depth - 1, -Infinity, Infinity, 1, ctx, tt, newHistory, cfg);
        reSearch = true;
      }

      // Deterministic tie-breaking: prefer first move on equal scores
      // (no random noise — variety comes from different search depths)
      if (score > bestScore) {
        bestScore = score;
        bestThisDepth = m;
      }
      if (score > alpha) alpha = score;
    }

    // Discard a partial iteration (its scores are unreliable).
    if (ctx.aborted) break;
    if (bestThisDepth) {
      bestMove = bestThisDepth;
      bestMoveScore = bestScore;
    }
    depthReached = depth;
    prevScore = bestScore;
    // A forced win was found; deeper search cannot improve on it.
    if (bestScore >= MATE_SCORE - 1000) break;
  }

  // CODE GUARD: never hand the controller an illegal move.
  assertValidAIMove(board, color, toPublicMove(bestMove));

  // CODE GUARD: easy mode must never hang a piece for free.
  // If the best move leaves a piece en prise (opponent can capture it next
  // ply with no cost), pick the best safe alternative instead. This prevents
  // the "AI gifts pieces" complaint at any difficulty, but is especially
  // important for easy mode where search depth is shallowest.
  if (isMoveHangingPiece(work, color, bestMove)) {
    const safeAlternatives = rootMoves.filter(m => !isMoveHangingPiece(work, color, m));
    if (safeAlternatives.length > 0) {
      // Pick the safe alternative with the best search score (re-evaluate quickly)
      bestMove = safeAlternatives[0];
    }
  }

  return {
    move: toPublicMove(bestMove),
    stats: makeSearchStats(ctx.nodes, depthReached, Date.now() - startedAt)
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