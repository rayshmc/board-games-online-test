// tests/doudizhu-ai.test.js
// Tests for Dou Dizhu AI search scoping and valid move selection.

import {
  findValidPlays,
  getAIPlay,
  getAIBid,
  AI_DIFFICULTY
} from '../doudizhu/ai.js';
import { createDeck, dealCards, validatePlay } from '../doudizhu/rules.js';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

console.log('Running Dou Dizhu AI tests...');

// Build a rich hand with many playable combinations.
const deck = createDeck();
const richHand = [
  ...deck.filter(c => c.rank === '3').slice(0, 3),
  ...deck.filter(c => c.rank === '4').slice(0, 3),
  ...deck.filter(c => c.rank === '5').slice(0, 3),
  ...deck.filter(c => c.rank === '6').slice(0, 3),
  ...deck.filter(c => c.rank === '7').slice(0, 3),
  ...deck.filter(c => c.rank === '8').slice(0, 3),
  ...deck.filter(c => c.rank === '9').slice(0, 2)
];

const easyPlays = findValidPlays(richHand, null, AI_DIFFICULTY.EASY);
assert(easyPlays.length > 0, 'easy should find at least one valid play');
assert(easyPlays.length <= 10, `easy search should be capped at 10 plays, got ${easyPlays.length}`);

const hardPlays = findValidPlays(richHand, null, AI_DIFFICULTY.HARD);
assert(hardPlays.length > easyPlays.length, 'easy should explore fewer candidates than higher difficulties');

// Every returned candidate must still be a legal play.
for (const play of easyPlays) {
  const validation = validatePlay(play.cards, null);
  assert(validation.valid, `candidate ${play.type.type} must be legal`);
  assert(play.indices.every(i => i >= 0 && i < richHand.length), 'indices stay within hand');
}

// Easy AI returns playable card indices from a dealt hand.
const { players } = dealCards();
const hand = players[0];
const idx = getAIPlay(hand, null, AI_DIFFICULTY.EASY);
assert(Array.isArray(idx) && idx.length > 0, 'easy AI plays when leading');
const cards = idx.map(i => hand[i]);
assert(validatePlay(cards, null).valid, 'easy AI lead is a valid play');

// AI must pass when it has no card that can beat a rocket.
const rocket = { type: 'rocket', rank: null, count: 2 };
const weakHand = hand.filter(c => c.rank !== 'SJ' && c.rank !== 'BJ');
const pass = getAIPlay(weakHand, rocket, AI_DIFFICULTY.HARD);
assert(pass === null, 'AI passes when it cannot beat a rocket');

// Bidding returns a value allowed by getValidBids.
const bid = getAIBid(hand, [], AI_DIFFICULTY.MEDIUM);
assert(bid === 'pass' || [1, 2, 3].includes(bid), `bid ${bid} should be valid`);

// --- Bug: findValidPlays returns ALL valid three_with_one kickers (not just first) ---
{
  const deck = createDeck();
  const hand = [
    ...deck.filter(c => c.rank === '5').slice(0, 3), // 555
    ...deck.filter(c => c.rank === '3').slice(0, 1), // 3
    ...deck.filter(c => c.rank === '4').slice(0, 1), // 4
    ...deck.filter(c => c.rank === '6').slice(0, 1), // 6
  ];
  const plays = findValidPlays(hand, null, AI_DIFFICULTY.HARD);
  const threeWithOne = plays.filter(p => p.type.type === 'three_with_one');
  assert(threeWithOne.length >= 3, `should find 3+ three_with_one kickers, got ${threeWithOne.length}`);
  for (const play of threeWithOne) {
    assert(validatePlay(play.cards, null).valid, `three_with_one candidate must be legal`);
  }
}

// --- Bug: findValidPlays returns ALL valid three_with_pair pair kickers (not just first) ---
{
  const deck = createDeck();
  const hand = [
    ...deck.filter(c => c.rank === '5').slice(0, 3), // 555
    ...deck.filter(c => c.rank === '3').slice(0, 2), // 33
    ...deck.filter(c => c.rank === '4').slice(0, 2), // 44
    ...deck.filter(c => c.rank === '6').slice(0, 2), // 66
  ];
  const plays = findValidPlays(hand, null, AI_DIFFICULTY.HARD);
  const threeWithPair = plays.filter(p => p.type.type === 'three_with_pair');
  assert(threeWithPair.length >= 3, `should find 3+ three_with_pair, got ${threeWithPair.length}`);
  for (const play of threeWithPair) {
    assert(validatePlay(play.cards, null).valid, `three_with_pair candidate must be legal`);
  }
}

// --- Difficulty affects play quality: every difficulty returns a legal lead ---
{
  const { players } = dealCards();
  for (const diff of [AI_DIFFICULTY.EASY, AI_DIFFICULTY.MEDIUM, AI_DIFFICULTY.HARD]) {
    const idx = getAIPlay(players[0], null, diff);
    assert(Array.isArray(idx) && idx.length > 0, `${diff} AI plays when leading`);
    const cards = idx.map(i => players[0][i]);
    assert(validatePlay(cards, null).valid, `${diff} AI lead must be legal`);
  }
}

// --- Difficulty affects play quality: every difficulty beats a single Ace with smallest valid card ---
// Easy is intentionally suboptimal (may pass), so run many iterations and assert both behaviors appear.
{
  const deck = createDeck();
  const hand = [
    ...deck.filter(c => c.rank === '3').slice(0, 2),
    ...deck.filter(c => c.rank === '4').slice(0, 2),
    ...deck.filter(c => c.rank === 'A').slice(0, 1),
    ...deck.filter(c => c.rank === '2').slice(0, 1), // 2 beats A
  ];
  const target = { type: 'single', rank: 'A', count: 1 };

  // Medium and Hard deterministically beat with 2.
  for (const diff of [AI_DIFFICULTY.MEDIUM, AI_DIFFICULTY.HARD]) {
    const idx = getAIPlay(hand, target, diff);
    assert(idx !== null, `${diff} AI should beat a single A`);
    const cards = idx.map(i => hand[i]);
    assert(validatePlay(cards, target).valid, `${diff} AI beat-A play must be legal`);
    assert(cards.length === 1 && cards[0].rank === '2', `${diff} AI should play 2 to beat A`);
  }

  // Easy: over many trials it both beats (shows it can) and passes suboptimally (shows it's weak).
  let easyBeats = 0;
  let easyPasses = 0;
  const trials = 60;
  for (let i = 0; i < trials; i++) {
    const idx = getAIPlay(hand, target, AI_DIFFICULTY.EASY);
    if (idx === null) easyPasses++;
    else {
      const cards = idx.map(i => hand[i]);
      assert(validatePlay(cards, target).valid, 'Easy beat-A play must be legal');
      if (cards.length === 1 && cards[0].rank === '2') easyBeats++;
    }
  }
  assert(easyBeats > 0, `Easy AI should sometimes beat a single A, got ${easyBeats} beats / ${easyPasses} passes`);
  assert(easyPasses > 0, `Easy AI should sometimes pass suboptimally, got ${easyBeats} beats / ${easyPasses} passes`);
}

// --- Hard AI plays strategically: conserves bombs on small targets ---
{
  const deck = createDeck();
  // Hand: three 3s + three Qs + bomb of 4s (10 cards). Only a bomb/rocket beats single K.
  const hand = [
    ...deck.filter(c => c.rank === '3').slice(0, 3),
    ...deck.filter(c => c.rank === 'Q').slice(0, 3),
    ...deck.filter(c => c.rank === '4').slice(0, 4),
  ];
  const target = { type: 'single', rank: 'K', count: 1 }; // K=13 < A=14, not "significant"
  const ctx = { playedCards: [], handSize: 10 };

  const hardIdx = getAIPlay(hand, target, AI_DIFFICULTY.HARD, ctx);
  assert(hardIdx === null, 'Hard AI should pass to save its bomb on a non-significant target');

  const medIdx = getAIPlay(hand, target, AI_DIFFICULTY.MEDIUM, ctx);
  assert(medIdx !== null, 'Medium AI should play its bomb to beat single K');
  const medCards = medIdx.map(i => hand[i]);
  assert(validatePlay(medCards, target).valid, 'Medium AI beat play must be legal');
}

console.log('All Dou Dizhu AI tests passed!');
