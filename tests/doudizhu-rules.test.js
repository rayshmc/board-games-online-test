// tests/doudizhu-rules.test.js
// Smoke tests for Dou Dizhu rules module

import { 
  RANK_ORDER,
  createDeck,
  dealCards,
  compareCards,
  getCardType,
  isValidMove,
  calculateScore,
  checkBiddingEnd,
  PASS
} from '../doudizhu/rules.js';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, got ${actual}`);
  }
}

function assertDeepEqual(actual, expected, message) {
  const actualStr = JSON.stringify(actual);
  const expectedStr = JSON.stringify(expected);
  if (actualStr !== expectedStr) {
    throw new Error(`${message}: expected ${expectedStr}, got ${actualStr}`);
  }
}

console.log('Running Dou Dizhu rules tests...');

// Test 1: RANK_ORDER constant
assert(Array.isArray(RANK_ORDER), 'RANK_ORDER should be an array');
assertEqual(RANK_ORDER.length, 15, 'RANK_ORDER should have 15 ranks');
assertEqual(RANK_ORDER[0], '3', 'Smallest rank should be 3');
assertEqual(RANK_ORDER[12], '2', 'Rank 2 should be at index 12');
assertEqual(RANK_ORDER[13], 'SJ', 'Small Joker should be at index 13');
assertEqual(RANK_ORDER[14], 'BJ', 'Big Joker should be at index 14 (largest)');

// Test 2: createDeck creates 54 cards
const deck = createDeck();
assert(Array.isArray(deck), 'createDeck should return an array');
assertEqual(deck.length, 54, 'Deck should have 54 cards');

// Check all ranks present (4 each for 3-A, 2, plus 1 each for SJ, BJ)
const rankCounts = {};
for (const card of deck) {
  rankCounts[card.rank] = (rankCounts[card.rank] || 0) + 1;
}
for (const rank of RANK_ORDER.slice(0, 13)) {
  assertEqual(rankCounts[rank], 4, `Rank ${rank} should have 4 cards`);
}
assertEqual(rankCounts['SJ'], 1, 'Small Joker should have 1 card');
assertEqual(rankCounts['BJ'], 1, 'Big Joker should have 1 card');

// Test 3: dealCards deals 17 cards each to 3 players + 3 bottom cards
const { players, bottom } = dealCards();
assert(Array.isArray(players), 'players should be an array');
assertEqual(players.length, 3, 'Should have 3 players');
assertEqual(bottom.length, 3, 'Should have 3 bottom cards');
for (let i = 0; i < 3; i++) {
  assertEqual(players[i].length, 17, `Player ${i} should have 17 cards`);
}

// All 54 cards accounted for
const allDealt = [...players[0], ...players[1], ...players[2], ...bottom];
assertEqual(allDealt.length, 54, 'All 54 cards should be dealt');

// Test 4: compareCards - single card comparison
assertEqual(compareCards({ rank: '3' }, { rank: '4' }), -1, '3 < 4');
assertEqual(compareCards({ rank: 'A' }, { rank: 'K' }), 1, 'A > K');
assertEqual(compareCards({ rank: '2' }, { rank: 'A' }), 1, '2 > A');
assertEqual(compareCards({ rank: 'SJ' }, { rank: '2' }), 1, 'SJ > 2');
assertEqual(compareCards({ rank: 'BJ' }, { rank: 'SJ' }), 1, 'BJ > SJ');
assertEqual(compareCards({ rank: 'BJ' }, { rank: 'BJ' }), 0, 'BJ = BJ');

// Test 5: getCardType - single card
assertDeepEqual(getCardType([{ rank: '5' }]), { type: 'single', rank: '5', count: 1 }, 'Single card');

// Test 6: getCardType - pair
assertDeepEqual(getCardType([{ rank: '5' }, { rank: '5' }]), { type: 'pair', rank: '5', count: 2 }, 'Pair');

// Test 7: getCardType - three of a kind
assertDeepEqual(getCardType([{ rank: '5' }, { rank: '5' }, { rank: '5' }]), { type: 'three', rank: '5', count: 3 }, 'Three of a kind');

// Test 8: getCardType - three with one
const threeWithOne = [{ rank: '5' }, { rank: '5' }, { rank: '5' }, { rank: '8' }];
assertDeepEqual(getCardType(threeWithOne), { type: 'three_with_one', rank: '5', count: 4 }, 'Three with one');

// Test 9: getCardType - three with pair
const threeWithPair = [{ rank: '5' }, { rank: '5' }, { rank: '5' }, { rank: '8' }, { rank: '8' }];
assertDeepEqual(getCardType(threeWithPair), { type: 'three_with_pair', rank: '5', count: 5 }, 'Three with pair');

// Test 10: getCardType - straight (5+)
const straight = [
  { rank: '3' }, { rank: '4' }, { rank: '5' }, { rank: '6' }, { rank: '7' }
];
assertDeepEqual(getCardType(straight), { type: 'straight', rank: '3', count: 5 }, 'Straight');

// Test 11: getCardType - consecutive pairs (3+)
const doubleStraight = [
  { rank: '3' }, { rank: '3' }, { rank: '4' }, { rank: '4' }, { rank: '5' }, { rank: '5' }
];
assertDeepEqual(getCardType(doubleStraight), { type: 'double_straight', rank: '3', count: 6 }, 'Double straight');

// Test 12: getCardType - triple straight (2+)
const tripleStraight = [
  { rank: '3' }, { rank: '3' }, { rank: '3' },
  { rank: '4' }, { rank: '4' }, { rank: '4' }
];
assertDeepEqual(getCardType(tripleStraight), { type: 'triple_straight', rank: '3', count: 6 }, 'Triple straight');

// Test 13: getCardType - three with ones straight
const tripleWithOnes = [
  { rank: '3' }, { rank: '3' }, { rank: '3' }, { rank: '5' },
  { rank: '4' }, { rank: '4' }, { rank: '4' }, { rank: '6' }
];
assertDeepEqual(getCardType(tripleWithOnes), { type: 'triple_straight_with_ones', rank: '3', count: 8 }, 'Triple straight with ones');

// Test 14: getCardType - three with pairs straight
const tripleWithPairs = [
  { rank: '3' }, { rank: '3' }, { rank: '3' }, { rank: '5' }, { rank: '5' },
  { rank: '4' }, { rank: '4' }, { rank: '4' }, { rank: '6' }, { rank: '6' }
];
assertDeepEqual(getCardType(tripleWithPairs), { type: 'triple_straight_with_pairs', rank: '3', count: 10 }, 'Triple straight with pairs');

// Test 15: getCardType - bomb
const bomb = [
  { rank: '5' }, { rank: '5' }, { rank: '5' }, { rank: '5' }
];
assertDeepEqual(getCardType(bomb), { type: 'bomb', rank: '5', count: 4 }, 'Bomb');

// Test 16: getCardType - rocket
const rocket = [{ rank: 'SJ' }, { rank: 'BJ' }];
assertDeepEqual(getCardType(rocket), { type: 'rocket', count: 2 }, 'Rocket');

// Test 17: getCardType - four with two singles
const fourWithTwoSingles = [
  { rank: '5' }, { rank: '5' }, { rank: '5' }, { rank: '5' },
  { rank: '8' }, { rank: '9' }
];
assertDeepEqual(getCardType(fourWithTwoSingles), { type: 'four_with_two_singles', rank: '5', count: 6 }, 'Four with two singles');

// Test 18: getCardType - four with two pairs
const fourWithTwoPairs = [
  { rank: '5' }, { rank: '5' }, { rank: '5' }, { rank: '5' },
  { rank: '8' }, { rank: '8' }, { rank: '9' }, { rank: '9' }
];
assertDeepEqual(getCardType(fourWithTwoPairs), { type: 'four_with_two_pairs', rank: '5', count: 8 }, 'Four with two pairs');

// Test 19: isValidMove - single beats single
assert(isValidMove({ type: 'single', rank: '5' }, { type: 'single', rank: '3' }), '5 beats 3');
assert(!isValidMove({ type: 'single', rank: '3' }, { type: 'single', rank: '5' }), '3 does not beat 5');

// Test 20: isValidMove - rocket beats everything
assert(isValidMove({ type: 'rocket' }, { type: 'bomb', rank: '2' }), 'Rocket beats bomb');
assert(isValidMove({ type: 'rocket' }, { type: 'single', rank: 'BJ' }), 'Rocket beats BJ');

// Test 21: isValidMove - bomb beats non-bomb non-rocket
assert(isValidMove({ type: 'bomb', rank: '3' }, { type: 'single', rank: 'BJ' }), 'Bomb beats single');
assert(isValidMove({ type: 'bomb', rank: '3' }, { type: 'straight', rank: '3', count: 5 }), 'Bomb beats straight');
assert(!isValidMove({ type: 'bomb', rank: '3' }, { type: 'bomb', rank: '4' }), 'Small bomb does not beat larger bomb');
assert(!isValidMove({ type: 'bomb', rank: '3' }, { type: 'rocket' }), 'Bomb does not beat rocket');

// Test 22: isValidMove - same type same count comparison
assert(isValidMove({ type: 'pair', rank: '5' }, { type: 'pair', rank: '3' }), 'Pair 5 beats pair 3');
assert(!isValidMove({ type: 'pair', rank: '3' }, { type: 'pair', rank: '5' }), 'Pair 3 does not beat pair 5');

// Test 23: calculateScore - basic
assertEqual(calculateScore({ bid: 3, landlordWins: true, bombs: 0, rockets: 0 }), 3, 'Landlord wins 3 points, no multipliers');
assertEqual(calculateScore({ bid: 3, landlordWins: false, bombs: 0, rockets: 0 }), -3, 'Landlord loses 3 points, no multipliers');

// Test 24: calculateScore - with bombs and rockets
assertEqual(calculateScore({ bid: 3, landlordWins: true, bombs: 2, rockets: 1 }), 24, '2 bombs + 1 rocket = 3 * 2^3 = 24');
assertEqual(calculateScore({ bid: 1, landlordWins: true, bombs: 1, rockets: 0 }), 2, '1 bomb = 1 * 2 = 2');
assertEqual(calculateScore({ bid: 2, landlordWins: false, bombs: 0, rockets: 1 }), -4, '1 rocket = 2 * 2 = 4 (landlord loses)');

// Test 25: checkBiddingEnd - a first bid of 3 ends bidding immediately
{
  const first = checkBiddingEnd([{ playerIndex: 0, bid: 3 }]);
  assert(first.ended === true, 'first bid of 3 ends bidding');
  assertEqual(first.winnerIndex, 0, 'first 3-bidder becomes landlord');
  assertEqual(first.bid, 3, 'winning bid is 3');

  const later = checkBiddingEnd([{ playerIndex: 1, bid: 2 }, { playerIndex: 2, bid: 3 }]);
  assert(later.ended === true && later.winnerIndex === 2, 'a later 3 ends bidding immediately');

  const twoPasses = checkBiddingEnd([{ playerIndex: 0, bid: 1 }, { playerIndex: 1, bid: PASS }]);
  assert(twoPasses.ended === false, 'one pass after a bid does not end bidding');

  const afterRaise = checkBiddingEnd([
    { playerIndex: 0, bid: PASS }, { playerIndex: 1, bid: 2 }, { playerIndex: 2, bid: PASS }
  ]);
  assert(afterRaise.ended === false, 'after a raise, the first passer gets another chance');

  const fold = checkBiddingEnd([
    { playerIndex: 0, bid: PASS }, { playerIndex: 1, bid: 2 },
    { playerIndex: 2, bid: PASS }, { playerIndex: 0, bid: PASS }
  ]);
  assert(fold.ended === true && fold.winnerIndex === 1 && fold.bid === 2, 'second pass after raise ends bidding');

  const misdeal = checkBiddingEnd([
    { playerIndex: 0, bid: PASS }, { playerIndex: 1, bid: PASS }, { playerIndex: 2, bid: PASS }
  ]);
  assert(misdeal.ended === true && misdeal.winnerIndex === null, 'three opening passes = misdeal');
}

console.log('All Dou Dizhu rules tests passed!');