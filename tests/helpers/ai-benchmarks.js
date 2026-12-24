// tests/helpers/ai-benchmarks.js
// Standard AI benchmark positions and regression comparison for Chinese Chess
// and Dou Dizhu. Kept in tests/helpers so both unit tests and a developer CLI
// can reuse the same positions and thresholds.

import { findBestMoveWithStats } from '../../chinese-chess/ai.js';
import { getInitialBoard } from '../../chinese-chess/rules.js';
import { getAIPlayWithStats, AI_DIFFICULTY } from '../../doudizhu/ai.js';
import { createDeck } from '../../doudizhu/rules.js';

export const REGRESSION_THRESHOLD = 0.2;

function makeMidgameBoard() {
  const board = getInitialBoard();
  // A quiet midgame with developed horses, cannons and crossed pawns.
  board[6][4] = null;
  board[4][4] = 'r_p';
  board[3][4] = null;
  board[5][4] = 'b_p';
  board[9][1] = null;
  board[7][2] = 'r_n';
  board[7][1] = null;
  board[7][4] = 'r_c';
  board[0][7] = null;
  board[2][6] = 'b_n';
  board[2][7] = null;
  board[2][4] = 'b_c';
  return board;
}

function takeCards(deck, rank, count) {
  return deck.filter(card => card.rank === rank).slice(0, count);
}

function makeDoudizhuHands() {
  const deck = createDeck();
  const opening = [
    ...takeCards(deck, '3', 2),
    ...takeCards(deck, '4', 2),
    ...takeCards(deck, '5', 2),
    ...takeCards(deck, '6', 1),
    ...takeCards(deck, '7', 1),
    ...takeCards(deck, '8', 1),
    ...takeCards(deck, '9', 2),
    ...takeCards(deck, '10', 1),
    ...takeCards(deck, 'J', 1),
    ...takeCards(deck, 'Q', 2),
    ...takeCards(deck, 'K', 1),
    ...takeCards(deck, 'A', 1),
    ...takeCards(deck, 'BJ', 1)
  ];

  const endgame = [
    ...takeCards(deck, '3', 1),
    ...takeCards(deck, '4', 1),
    ...takeCards(deck, '5', 1),
    ...takeCards(deck, '6', 1),
    ...takeCards(deck, '7', 1)
  ];

  const bomb = [
    ...takeCards(deck, '8', 4),
    ...takeCards(deck, '9', 1),
    ...takeCards(deck, 'J', 1),
    ...takeCards(deck, 'Q', 1),
    ...takeCards(deck, '2', 1),
    ...takeCards(deck, 'SJ', 1),
    ...takeCards(deck, 'BJ', 1)
  ];

  return { opening, endgame, bomb };
}

/**
 * Run timing/node benchmarks on standard deterministic positions.
 * @param {{ timeMs?: number, maxDepth?: number }} [options]
 */
export async function runAiBenchmarks(options = {}) {
  const timeMs = Number.isFinite(options.timeMs) ? options.timeMs : 30;
  const maxDepth = Number.isFinite(options.maxDepth) ? options.maxDepth : 1;
  const results = {};

  const xiangqiPositions = {
    initial: getInitialBoard(),
    midgame: makeMidgameBoard()
  };

  for (const [name, board] of Object.entries(xiangqiPositions)) {
    const { stats } = await findBestMoveWithStats(board, 'r', 'medium', [], { timeMs, maxDepth });
    results[`xiangqi:${name}`] = stats;
  }

  const hands = makeDoudizhuHands();
  for (const [name, hand] of Object.entries(hands)) {
    const { stats } = getAIPlayWithStats(hand, null, AI_DIFFICULTY.HARD);
    results[`doudizhu:${name}`] = stats;
  }

  return { results };
}

function isMetricNode(value) {
  return Boolean(value) && typeof value === 'object' &&
    ['nodes', 'depthReached', 'elapsedMs', 'nodesPerSec'].some(metric => metric in value);
}

function flattenResults(node, prefix = '', out = {}) {
  if (!node || typeof node !== 'object') return out;
  for (const [key, value] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (isMetricNode(value)) {
      out[path] = value;
    } else if (value && typeof value === 'object') {
      flattenResults(value, path, out);
    }
  }
  return out;
}

/**
 * Compare current benchmark results against a baseline.
 * Flags throughput/node drops, elapsed-time increases, and shallower search
 * whenever the change exceeds REGRESSION_THRESHOLD (20%).
 * @param {object} current
 * @param {object} baseline
 */
export function compareBenchmarks(current, baseline) {
  const currentFlat = flattenResults(current);
  const baselineFlat = flattenResults(baseline);
  const regressions = [];

  for (const [key, base] of Object.entries(baselineFlat)) {
    const cur = currentFlat[key];
    if (!cur) {
      regressions.push({ key, metric: 'missing', baseline: base, current: null });
      continue;
    }

    if (Number.isFinite(base.depthReached) && Number.isFinite(cur.depthReached)) {
      if (cur.depthReached < base.depthReached) {
        regressions.push({
          key,
          metric: 'depthReached',
          baseline: base.depthReached,
          current: cur.depthReached
        });
      }
    }

    for (const metric of ['nodes', 'nodesPerSec']) {
      const baseValue = base[metric];
      const curValue = cur[metric];
      if (Number.isFinite(baseValue) && baseValue > 0 && Number.isFinite(curValue)) {
        if (curValue < baseValue * (1 - REGRESSION_THRESHOLD)) {
          regressions.push({
            key,
            metric,
            baseline: baseValue,
            current: curValue,
            change: (curValue - baseValue) / baseValue
          });
        }
      }
    }

    if (Number.isFinite(base.elapsedMs) && base.elapsedMs > 0 && Number.isFinite(cur.elapsedMs)) {
      if (cur.elapsedMs > base.elapsedMs * (1 + REGRESSION_THRESHOLD)) {
        regressions.push({
          key,
          metric: 'elapsedMs',
          baseline: base.elapsedMs,
          current: cur.elapsedMs,
          change: (cur.elapsedMs - base.elapsedMs) / base.elapsedMs
        });
      }
    }
  }

  return { ok: regressions.length === 0, regressions };
}
