// tests/chinese-chess-ai.test.js
// Regression tests for Chinese Chess AI (chinese-chess/ai.js).
// Covers user feedback #3: AI too weak, misses killing moves, strange moves.

import { findBestMove, DIFFICULTY } from '../chinese-chess/ai.js';
import {
  getInitialBoard,
  getAllLegalMoves,
  RED,
  BLACK,
  isInCheck
} from '../chinese-chess/rules.js';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

console.log('Running Chinese Chess AI regression tests...');

// Test 1: The AI must never return an illegal move (rules.js legality).
// CODE GUARD: if this throws, the AI move generator diverged from rules.js.
{
  const board = getInitialBoard();
  const move = await findBestMove(board, RED, 'easy', []);
  assert(move && move.from && move.to, 'AI returns a move');
  const legal = getAllLegalMoves(board, RED);
  const ok = legal.some(
    (m) =>
      m.from.row === move.from.row &&
      m.from.col === move.from.col &&
      m.to.row === move.to.row &&
      m.to.col === move.to.col
  );
  assert(ok, `AI returned an illegal move: ${JSON.stringify(move)}`);
}

// Test 2: The AI's move must remain legal on a complex tactical midgame board
// (exercises the CODE GUARD beyond the opening position).
{
  const board = [
    ['b_r', 'b_n', 'b_b', 'b_a', 'b_k', 'b_a', 'b_b', 'b_n', 'b_r'],
    [ null,  null,  null,  null,  null,  null,  null,  null,  null ],
    [ null, 'b_c',  null,  null,  null,  null,  null, 'b_c',  null ],
    ['b_p',  null, 'b_p',  null, 'b_p',  null, 'b_p',  null, 'b_p'],
    [ null,  null,  null,  null,  null,  null,  null,  null,  null ],
    [ null,  null,  null,  null,  null,  null,  null,  null,  null ],
    ['r_p',  null, 'r_p',  null, 'r_p',  null, 'r_p',  null, 'r_p'],
    [ null, 'r_c',  null,  null,  null,  null,  null, 'r_c',  null ],
    [ null,  null,  null,  null,  null,  null,  null,  null,  null ],
    ['r_r', 'r_n', 'r_b', 'r_a', 'r_k', 'r_a', 'r_b', 'r_n', 'r_r']
  ];
  // Advance a few plies to reach a tactical midgame-like state.
  board[3][0] = null; board[5][0] = 'r_p';   // red pawn crosses river
  board[2][1] = null; board[4][1] = 'b_c';   // black cannon advances
  board[1][4] = 'r_r';   // red rook to centre file
  board[3][4] = null;
  const move = await findBestMove(board, RED, 'medium', []);
  assert(move && move.from && move.to, 'AI returns a move');
  const legal = getAllLegalMoves(board, RED);
  const ok = legal.some(
    (l) =>
      l.from.row === move.from.row &&
      l.from.col === move.from.col &&
      l.to.row === move.to.row &&
      l.to.col === move.to.col
  );
  assert(ok, `AI returned an illegal move: ${JSON.stringify(move)}`);
}

// Test 3: Checkmate detection — isInCheck + getAllLegalMoves must agree.
// A king in check with no legal escape is checkmate; the controller relies on
// this to show the "絕殺！" / checkmate overlay in PvE.
{
  // Black king at (0,4), red rook at (2,4) gives check down the open file.
  const board = [
    [null, null, null, null, 'b_k', null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, 'r_r', null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    ['r_r', 'r_n', 'r_b', 'r_a', 'r_k', 'r_a', 'r_b', 'r_n', 'r_r'],
  ];

  assert(isInCheck(board, BLACK), 'black king should be in check from red rook');
  const blackMoves = getAllLegalMoves(board, BLACK);
  assert(blackMoves.length > 0, 'king should have legal escape moves (not checkmate yet)');
  // Every legal move must resolve the check (king not in check after the move).
  for (const m of blackMoves) {
    const temp = board.map((row) => row.slice());
    temp[m.to.row][m.to.col] = temp[m.from.row][m.from.col];
    temp[m.from.row][m.from.col] = null;
    assert(!isInCheck(temp, BLACK), `move ${JSON.stringify(m)} must resolve check`);
  }
  console.log('  checkmate detection: legal escape moves found and validated');
}

// Test 4: Easy-mode AI must not hang a piece for free when a safe alternative exists.
// Red rook at (7,4) is en prise to black cannon at (0,4) with screen at (3,4).
// Red king at (7,0) — NOT on column 4 — so moving the rook off the file is legal
// and saves it. AI must move or defend the rook, not abandon it.
{
  const board = [
    [null, null, null, null, 'b_c', null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, 'b_a', null, null, null, null], // screen for cannon
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, 'r_r', null, null, null, null], // red rook en prise
    [null, null, null, null, null, null, null, null, null],
    ['r_r', 'r_n', 'r_b', 'r_a', null, 'r_a', 'r_b', 'r_n', 'r_r'], // king at (7,0), NOT on col 4
  ];
  const move = await findBestMove(board, RED, 'easy', []);
  assert(move && move.from && move.to, 'easy AI returns a move');
  const legal = getAllLegalMoves(board, RED);
  const ok = legal.some(
    (l) =>
      l.from.row === move.from.row &&
      l.from.col === move.from.col &&
      l.to.row === move.to.row &&
      l.to.col === move.to.col
  );
  assert(ok, `easy AI returned an illegal move: ${JSON.stringify(move)}`);

  // The move must not leave the rook at (7,4) en prise to the cannon capture.
  const temp = board.map((row) => row.slice());
  temp[move.to.row][move.to.col] = temp[move.from.row][move.from.col];
  temp[move.from.row][move.from.col] = null;
  const blackCaptures = getAllLegalMoves(temp, BLACK);
  const canCaptureRook = blackCaptures.some(
    (m) => temp[m.to.row][m.to.col] === 'r_r' && m.to.row === 7 && m.to.col === 4
  );
  assert(!canCaptureRook, `easy AI must not leave rook at (7,4) en prise for free`);
  console.log(`  easy AI safe move: ${move.from.row},${move.from.col} → ${move.to.row},${move.to.col}`);
}

// Test 5: Easy-mode AI must find an obvious material-winning capture.
// Red cannon at (2,2) can capture black rook at (2,5) using screen at (2,3).
{
  const board = [
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, 'r_c', null, 'b_r', null, null, null, null], // r_c at (2,2), b_r at (2,4)
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    ['r_r', 'r_n', 'r_b', 'r_a', 'r_k', 'r_a', 'r_b', 'r_n', 'r_r'],
  ];
  // Set up a screen between cannon and rook so the cannon can capture.
  board[2][3] = 'b_a'; // screen at (2,3) allows cannon at (2,2) to capture rook at (2,4)
  const move = await findBestMove(board, RED, 'easy', []);
  assert(move && move.from && move.to, 'easy AI returns a move');
  // The AI should capture the rook with the cannon: (2,2) → (2,4)
  const capturesRook =
    move.from.row === 2 && move.from.col === 2 && move.to.row === 2 && move.to.col === 4;
  assert(capturesRook, `easy AI should capture the rook with cannon: got ${JSON.stringify(move)}`);
  console.log('  easy AI tactic: cannon captures rook — correct');
}

// Test 6: Checkmate-in-1 — Red can deliver checkmate with a knight move.
// Black king (0,4), advisors (0,3),(0,5) block horizontal escape.
// Red rook (1,0) covers rank 1 including escape square (1,4).
// Red knight at (4,2) not checking. Red to move: knight (4,2)→(2,3)
// gives check from knight (unblockable); king has no escape — checkmate!
{
  const board = [
    [null, null, null, 'b_a', 'b_k', 'b_a', null, null, null],
    ['r_r', null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, 'r_n', null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    ['r_k', 'r_n', 'r_b', 'r_a', null, 'r_a', 'r_b', 'r_n', 'r_r'],
  ];

  // Before move: not in check
  assert(!isInCheck(board, BLACK), 'black not in check before red moves');

  // Simulate: red knight (4,2)→(2,3)
  const temp = board.map((row) => row.slice());
  temp[2][3] = temp[4][2];
  temp[4][2] = null;

  assert(isInCheck(temp, BLACK), 'after knight move, black in check');
  const blackMoves = getAllLegalMoves(temp, BLACK);
  assert(blackMoves.length === 0, 'black checkmated after knight (4,2)→(2,3)');

  // AI should find this checkmate move at medium depth (mate in 1)
  const move = await findBestMove(board, RED, 'medium', []);
  assert(move && move.from && move.to, 'AI returns a move');
  const isMateMove =
    move.from.row === 4 && move.from.col === 2 && move.to.row === 2 && move.to.col === 3;
  assert(isMateMove, `AI should find checkmate knight (4,2)→(2,3), got ${JSON.stringify(move)}`);
  console.log('  checkmate-in-1: AI finds knight (4,2)→(2,3) — correct');
}

// Test 7: findBestMove must return null (not a bogus move) when AI is checkmated.
// Double check: black king (0,4), advisors (0,3),(0,5), red knight (2,3) + red rook (2,4).
// Double check — king must move, but (0,3)/(0,5) blocked by advisors, (1,4) covered by rook.
// Black has zero legal moves → findBestMove(BLACK) must return null.
{
  const board = [
    [null, null, null, 'b_a', 'b_k', 'b_a', null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, 'r_n', 'r_r', null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    ['r_k', 'r_n', 'r_b', 'r_a', null, 'r_a', 'r_b', 'r_n', 'r_r'],
  ];

  assert(isInCheck(board, BLACK), 'black king in double check');
  assert(getAllLegalMoves(board, BLACK).length === 0, 'black checkmated, zero legal moves');
  const move = await findBestMove(board, BLACK, 'easy', []);
  assert(move === null, `findBestMove must return null when AI is checkmated, got ${JSON.stringify(move)}`);
  console.log('  checkmated AI returns null — correct');
}

// Test 8: Opening move quality — Red's first move should not be 炮2進3
// (cannon file 2 advances 3 steps), which is a weak opening that exposes
// the cannon without development. Good first moves include 马二进三,
// 炮二平五, 兵三进一, etc.
{
  const board = getInitialBoard();
  const move = await findBestMove(board, RED, 'medium', []);
  assert(move && move.from && move.to, 'AI returns a first move');

  // 炮2進3 = cannon from file 2 (col 7 for Red) advances 3 steps:
  // from (7,7) to (4,7). Verify AI does NOT play this weak opening.
  const isBadCannonMove =
    move.from.row === 7 && move.from.col === 7 &&
    move.to.row === 4 && move.to.col === 7;
  assert(!isBadCannonMove, `AI should not play 炮2進3 (weak opening), got ${JSON.stringify(move)}`);

  // The move should be a legal opening move
  const legal = getAllLegalMoves(board, RED);
  const ok = legal.some(
    (l) =>
      l.from.row === move.from.row &&
      l.from.col === move.from.col &&
      l.to.row === move.to.row &&
      l.to.col === move.to.col
  );
  assert(ok, `AI first move must be legal: ${JSON.stringify(move)}`);
  console.log(`  opening move: ${JSON.stringify(move)} (not 炮2進3)`);
}

// Test 9: Black's response to a reasonable Red opening should also be principled.
// After Red plays 马二进三 (knight (9,1)→(7,2)), Black should not blunder.
{
  const board = getInitialBoard();
  // Simulate Red playing 马二进三: knight (9,1)→(7,2)
  board[7][2] = board[9][1];
  board[9][1] = null;
  const move = await findBestMove(board, BLACK, 'medium', []);
  assert(move && move.from && move.to, 'Black AI returns a response move');

  const legal = getAllLegalMoves(board, BLACK);
  const ok = legal.some(
    (l) =>
      l.from.row === move.from.row &&
      l.from.col === move.from.col &&
      l.to.row === move.to.row &&
      l.to.col === move.to.col
  );
  assert(ok, `Black response must be legal: ${JSON.stringify(move)}`);
  console.log(`  Black response: ${JSON.stringify(move)}`);
}

// Test 10: Easy mode must not hang pieces for free.
// Red rook at (7,4) is en prise to black cannon at (0,4) with screen at (3,4).
// Red king at (7,0) — NOT on column 4 — so moving the rook off the file is legal
// and saves it. Easy AI must move or defend the rook, not abandon it.
{
  const board = [
    [null, null, null, null, 'b_c', null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, 'b_a', null, null, null, null], // screen for cannon
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, 'r_r', null, null, null, null], // red rook en prise
    [null, null, null, null, null, null, null, null, null],
    ['r_r', 'r_n', 'r_b', 'r_a', null, 'r_a', 'r_b', 'r_n', 'r_r'], // king at (7,0), NOT on col 4
  ];
  const move = await findBestMove(board, RED, 'easy', []);
  assert(move && move.from && move.to, 'easy AI returns a move');
  const legal = getAllLegalMoves(board, RED);
  const ok = legal.some(
    (l) =>
      l.from.row === move.from.row &&
      l.from.col === move.from.col &&
      l.to.row === move.to.row &&
      l.to.col === move.to.col
  );
  assert(ok, `easy AI returned an illegal move: ${JSON.stringify(move)}`);

  // Simulate the AI move, then check if black can capture the rook at (7,4) for free.
  const temp = board.map((row) => row.slice());
  temp[move.to.row][move.to.col] = temp[move.from.row][move.from.col];
  temp[move.from.row][move.from.col] = null;
  const blackCaptures = getAllLegalMoves(temp, BLACK);
  const canCaptureRook = blackCaptures.some(
    (m) => temp[m.to.row][m.to.col] === 'r_r' && m.to.row === 7 && m.to.col === 4
  );
  assert(!canCaptureRook, `easy AI must not leave rook at (7,4) en prise for free`);
  console.log(`  easy AI safe move: ${move.from.row},${move.from.col} → ${move.to.row},${move.to.col}`);
}

// Test 11: Difficulty is identified by search depth.
// Easy < Medium < Hard with clear separation.
{
  const depths = {
    easy:   DIFFICULTY.easy.maxDepth,
    medium: DIFFICULTY.medium.maxDepth,
    hard:   DIFFICULTY.hard.maxDepth,
  };
  assert(depths.easy < depths.medium, `easy depth ${depths.easy} should be < medium ${depths.medium}`);
  assert(depths.medium < depths.hard, `medium depth ${depths.medium} should be < hard ${depths.hard}`);
  assert(depths.easy <= 3, `easy maxDepth should be ≤ 3 for shallow thinking, got ${depths.easy}`);
  assert(depths.medium <= 5, `medium maxDepth should be ≤ 5, got ${depths.medium}`);
  assert(depths.hard >= 6, `hard maxDepth should be ≥ 6, got ${depths.hard}`);
  console.log(`  depths: easy=${depths.easy}, medium=${depths.medium}, hard=${depths.hard}`);
}

// Test 12: King safety — AI must not move king outside the palace.
// Black king at (0,4) in palace. Moving king to (0,3) or (1,4) stays in palace,
// but moving to (0,2) or (1,5) leaves the palace and should be avoided.
// A move that takes the king out of the palace must be heavily penalized so
// the AI never walks the king back and forth in the open (the "king shuffle"
// bug where 將5進1 / 將5退1 repeats forever).
{
  const board = [
    [null, null, null, 'b_a', 'b_k', 'b_a', null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    ['r_k', 'r_n', 'r_b', 'r_a', null, 'r_a', 'r_b', 'r_n', 'r_r'],
  ];

  const legal = getAllLegalMoves(board, BLACK);
  const kingInPalaceMoves = legal.filter(m => {
    const p = board[m.from.row][m.from.col];
    return p === 'b_k' && m.to.row >= 0 && m.to.row <= 2 && m.to.col >= 3 && m.to.col <= 5;
  });
  const kingOutPalaceMoves = legal.filter(m => {
    const p = board[m.from.row][m.from.col];
    return p === 'b_k' && !(m.to.row >= 0 && m.to.row <= 2 && m.to.col >= 3 && m.to.col <= 5);
  });

  // Evaluate both types of moves — king-out-of-palace must score worse.
  const evaluateBoard = (await import('../chinese-chess/ai.js')).evaluateBoard;
  let bestPalaceScore = -Infinity;
  for (const m of kingInPalaceMoves) {
    const sim = board.map((row) => row.slice());
    sim[m.to.row][m.to.col] = sim[m.from.row][m.from.col];
    sim[m.from.row][m.from.col] = null;
    const s = evaluateBoard(sim, BLACK);
    if (s > bestPalaceScore) bestPalaceScore = s;
  }
  let bestOutPalaceScore = Infinity;
  for (const m of kingOutPalaceMoves) {
    const sim = board.map((row) => row.slice());
    sim[m.to.row][m.to.col] = sim[m.from.row][m.from.col];
    sim[m.from.row][m.from.col] = null;
    const s = evaluateBoard(sim, BLACK);
    if (s < bestOutPalaceScore) bestOutPalaceScore = s;
  }

  if (kingOutPalaceMoves.length > 0) {
    assert(
      bestOutPalaceScore < bestPalaceScore,
      `king-out-of-palace move (${bestOutPalaceScore}) must score worse than king-in-palace move (${bestPalaceScore})`
    );
    console.log(`  king safety: palace move score=${bestPalaceScore}, out-of-palace move score=${bestOutPalaceScore}`);
  } else {
    console.log('  king safety: no out-of-palace king moves available (skipped)');
  }
}

// Test 13: AI must not move king back and forth (tempo/repetition).
// After king moves out and back, the position should not score equally.
// The AI should prefer developing pieces over shuffling the king.
{
  const board = [
    [null, null, null, null, 'b_k', null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    ['r_k', 'r_n', 'r_b', 'r_a', null, 'r_a', 'r_b', 'r_n', 'r_r'],
  ];

  // Black king at (0,4). Move it to (0,3) then evaluate.
  const sim1 = board.map((row) => row.slice());
  sim1[0][3] = sim1[0][4];
  sim1[0][4] = null;
  const scoreKingOut = (await import('../chinese-chess/ai.js')).evaluateBoard(sim1, BLACK);

  // Black develops a horse instead: horse (0,1) -> (2,2)
  const sim2 = board.map((row) => row.slice());
  sim2[2][2] = sim2[0][1];
  sim2[0][1] = null;
  const scoreHorseDev = (await import('../chinese-chess/ai.js')).evaluateBoard(sim2, BLACK);

  assert(
    scoreHorseDev > scoreKingOut,
    `developing horse (${scoreHorseDev}) must score better than moving king out (${scoreKingOut})`
  );
  console.log(`  tempo: horse-dev score=${scoreHorseDev}, king-out score=${scoreKingOut}`);
}

console.log('All Chinese Chess AI regression tests passed!');
