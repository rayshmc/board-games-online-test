// tests/ai-benchmark.test.js
// Tests for AI search instrumentation and benchmark regression comparison.

import { findBestMoveWithStats } from '../chinese-chess/ai.js';
import { getInitialBoard } from '../chinese-chess/rules.js';
import { getAIPlayWithStats, AI_DIFFICULTY } from '../doudizhu/ai.js';
import { createDeck } from '../doudizhu/rules.js';
import {
  runAiBenchmarks,
  compareBenchmarks,
  REGRESSION_THRESHOLD
} from './helpers/ai-benchmarks.js';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, got ${actual}`);
  }
}

function assertStats(stats, label) {
  assert(stats && typeof stats === 'object', `${label}: stats object exists`);
  assert(Number.isFinite(stats.nodes) && stats.nodes >= 0, `${label}: nodes is non-negative`);
  assert(Number.isFinite(stats.depthReached) && stats.depthReached >= 0, `${label}: depthReached is non-negative`);
  assert(Number.isFinite(stats.elapsedMs) && stats.elapsedMs >= 0, `${label}: elapsedMs is non-negative`);
  assert(Number.isFinite(stats.nodesPerSec) && stats.nodesPerSec >= 0, `${label}: nodesPerSec is non-negative`);
}

console.log('Running AI benchmark tests...');

// Xiangqi search reports timing, node count and completed depth.
{
  const { move, stats } = await findBestMoveWithStats(
    getInitialBoard(),
    'r',
    'easy',
    [],
    { timeMs: 40, maxDepth: 2 }
  );
  assert(move && move.from && move.to, 'Xiangqi search returns a move');
  assertStats(stats, 'Xiangqi');
  assert(stats.nodes > 0, 'Xiangqi search counts visited nodes');
  assert(stats.depthReached >= 1, 'Xiangqi search completes at least depth 1');
  assert(stats.depthReached <= 2, 'Xiangqi search respects maxDepth override');
}

// Dou Dizhu heuristic reports candidate count and timing.
{
  const deck = createDeck();
  const hand = [
    ...deck.filter(c => c.rank === '3').slice(0, 2),
    ...deck.filter(c => c.rank === '5').slice(0, 2),
    ...deck.filter(c => c.rank === '9').slice(0, 1)
  ];
  const { move, stats } = getAIPlayWithStats(hand, null, AI_DIFFICULTY.HARD);
  assert(Array.isArray(move) && move.length > 0, 'Dou Dizhu AI returns a play');
  assertStats(stats, 'Dou Dizhu');
  assert(stats.nodes > 0, 'Dou Dizhu reports candidate plays evaluated');
  assertEqual(stats.depthReached, 1, 'Dou Dizhu heuristic depth is 1');
}

// Benchmark runner executes standard positions across both games.
{
  const report = await runAiBenchmarks({ timeMs: 30, maxDepth: 1 });
  assert(report && report.results, 'benchmark report has results');
  const keys = Object.keys(report.results);
  assert(keys.some(k => k.startsWith('xiangqi:')), 'report includes Xiangqi positions');
  assert(keys.some(k => k.startsWith('doudizhu:')), 'report includes Dou Dizhu positions');
  for (const key of keys) {
    assertStats(report.results[key], `benchmark ${key}`);
    assert(Number.isFinite(report.results[key].nodesPerSec), `benchmark ${key} has nodesPerSec`);
  }
}

// Regression comparison alerts when a metric worsens by more than 20%.
{
  const baseline = {
    xiangqi: {
      initial: { nodes: 1000, depthReached: 3, elapsedMs: 100, nodesPerSec: 10000 }
    }
  };

  const stable = compareBenchmarks(
    { xiangqi: { initial: { nodes: 900, depthReached: 3, elapsedMs: 105, nodesPerSec: 9000 } } },
    baseline
  );
  assertEqual(stable.ok, true, '10% throughput drop is within tolerance');
  assertEqual(stable.regressions.length, 0, 'no regressions within tolerance');

  const degraded = compareBenchmarks(
    { xiangqi: { initial: { nodes: 700, depthReached: 3, elapsedMs: 100, nodesPerSec: 7000 } } },
    baseline
  );
  assertEqual(degraded.ok, false, '30% throughput drop is a regression');
  assert(degraded.regressions.some(r => r.metric === 'nodesPerSec'), 'nodesPerSec regression reported');

  const slower = compareBenchmarks(
    { xiangqi: { initial: { nodes: 1000, depthReached: 3, elapsedMs: 150, nodesPerSec: 10000 } } },
    baseline
  );
  assertEqual(slower.ok, false, '50% elapsed time increase is a regression');
  assert(slower.regressions.some(r => r.metric === 'elapsedMs'), 'elapsedMs regression reported');

  const shallower = compareBenchmarks(
    { xiangqi: { initial: { nodes: 1000, depthReached: 2, elapsedMs: 100, nodesPerSec: 10000 } } },
    baseline
  );
  assertEqual(shallower.ok, false, 'shallower depth is a regression');
  assert(shallower.regressions.some(r => r.metric === 'depthReached'), 'depth regression reported');

  assertEqual(REGRESSION_THRESHOLD, 0.2, 'regression threshold is 20%');
}

console.log('All AI benchmark tests passed!');
