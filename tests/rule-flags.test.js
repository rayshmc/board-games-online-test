// tests/rule-flags.test.js
// Tests for runtime rule-variant flags (Renju, 50-move rule, scoring variants).

import {
  getRuleFlag,
  setRuleFlag,
  getRuleVariant,
  setRuleVariant,
  listRuleVariants,
  resetRuleFlags
} from '../shared/rule-flags.js';
import { getInitialBoard as getGomokuBoard, makeMove as gomokuMakeMove } from '../gomoku/configurable-rules.js';
import { getInitialBoard as getChessBoard, RED } from '../chinese-chess/rules.js';
import { GameController } from '../chinese-chess/game-controller.js';
import { hashBoard } from '../chinese-chess/ai.js';
import { calculateScore } from '../doudizhu/rules.js';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, got ${actual}`);
  }
}

console.log('Running rule flags tests...');

try {
  resetRuleFlags();

  // Defaults preserve current behavior.
  assertEqual(getRuleVariant('gomoku'), 'standard', 'gomoku default variant');
  assertEqual(getRuleVariant('chess'), 'standard', 'chess default variant');
  assertEqual(getRuleVariant('doudizhu'), 'standard', 'doudizhu default variant');
  assertEqual(getRuleFlag('gomoku', 'forbiddenMoves'), true, 'Renju forbidden moves on by default');
  assertEqual(getRuleFlag('chess', 'fiftyMoveRule'), true, '50-move rule on by default');
  assert(listRuleVariants('gomoku').includes('freestyle'), 'gomoku lists freestyle variant');

  // Gomoku freestyle disables Renju forbidden-move rejection.
  {
    const board = getGomokuBoard();
    for (let c = 1; c <= 5; c++) board[7][c] = 'b';
    const forbidden = gomokuMakeMove(board, 7, 6, 'b');
    assertEqual(forbidden.success, false, 'standard Gomoku rejects overline');
    assertEqual(forbidden.forbidden, true, 'standard rejects as forbidden');

    setRuleVariant('gomoku', 'freestyle');
    assertEqual(getRuleVariant('gomoku'), 'freestyle', 'variant switches at runtime');
    assertEqual(getRuleFlag('gomoku', 'forbiddenMoves'), false, 'freestyle disables forbidden moves');
    const allowedBoard = getGomokuBoard();
    for (let c = 1; c <= 5; c++) allowedBoard[7][c] = 'b';
    const overline = gomokuMakeMove(allowedBoard, 7, 6, 'b');
    assertEqual(overline.success, true, 'freestyle allows overline');
    assertEqual(overline.win, true, 'overline still counts as a win in freestyle');

    setRuleVariant('gomoku', 'standard');
    assertEqual(getRuleFlag('gomoku', 'forbiddenMoves'), true, 'switching back restores Renju');
  }

  // Chinese Chess no-fifty-move variant skips the 100-half-move draw.
  {
    const board = getChessBoard();
    const repetitionHash = hashBoard(board, RED);
    let terminal = null;
    const makeFake = () => ({
      board,
      turn: RED,
      isGameOver: false,
      positionHistory: [repetitionHash],
      moveCount50: 100,
      drawMoveLimit50: 100,
      onTerminal(result) { terminal = result; },
      updateStatus() {},
      triggerOverlay() {}
    });

    setRuleVariant('chess', 'no-fifty-move');
    const relaxed = makeFake();
    GameController.prototype.checkGameState.call(relaxed);
    assertEqual(relaxed.isGameOver, false, 'no-fifty-move variant does not end on 100 half-moves');
    assertEqual(terminal, null, 'no terminal event in relaxed variant');

    setRuleVariant('chess', 'standard');
    const standard = makeFake();
    GameController.prototype.checkGameState.call(standard);
    assertEqual(standard.isGameOver, true, 'standard variant ends on 100 half-moves');
    assertEqual(terminal && terminal.reason, 'fifty-move', 'standard reports fifty-move draw');
  }

  // Dou Dizhu simple-scoring variant disables bomb/rocket multipliers.
  {
    const input = { bid: 3, landlordWins: true, bombs: 1, rockets: 1 };
    assertEqual(calculateScore(input), 12, 'standard scoring doubles for bomb and rocket');

    setRuleVariant('doudizhu', 'simple-scoring');
    assertEqual(calculateScore(input), 3, 'simple-scoring ignores bomb/rocket multipliers');
    setRuleVariant('doudizhu', 'standard');
    assertEqual(calculateScore(input), 12, 'switching back restores multipliers');
  }

  // Per-flag overrides and validation.
  {
    setRuleFlag('gomoku', 'forbiddenMoves', false);
    assertEqual(getRuleFlag('gomoku', 'forbiddenMoves'), false, 'individual flag override works');
    setRuleVariant('gomoku', 'standard');
    assertEqual(getRuleFlag('gomoku', 'forbiddenMoves'), true, 'preset resets overrides');

    let threw = false;
    try { setRuleVariant('gomoku', 'nonexistent'); } catch (err) { threw = true; }
    assert(threw, 'unknown variant throws');

    threw = false;
    try { setRuleFlag('unknown-game', 'x', true); } catch (err) { threw = true; }
    assert(threw, 'unknown game throws');
  }
} finally {
  resetRuleFlags();
}

console.log('All rule flags tests passed!');
