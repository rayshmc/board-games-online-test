// tests/game-registry.test.js
// Tests for the centralized game controller registry.

import { GameRegistry } from '../shared/game-registry.js';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function makeController(name, extra = {}) {
  return {
    name,
    teardownCalls: 0,
    teardown() { this.teardownCalls++; },
    ...extra
  };
}

console.log('Running game registry tests...');

// Registering a new controller for the same game type tears down the old one.
{
  const registry = new GameRegistry();
  const first = makeController('chess-1');
  const second = makeController('chess-2');
  registry.register(first, { gameType: 'chess' });
  registry.register(second, { gameType: 'chess' });
  assert(first.teardownCalls === 1, 'old controller for same game is torn down');
  assert(second.teardownCalls === 0, 'new controller stays alive');
  assert(registry.get('chess') === second, 'registry returns replacement controller');

  const removed = registry.unregister(second);
  assert(removed === true, 'unregister returns true for registered controller');
  assert(second.teardownCalls === 1, 'unregister tears down controller');
  assert(registry.get('chess') === null, 'unregistered game type is empty');
}

// switchTo tears down every other game, leaving target alive.
{
  const errors = [];
  const registry = new GameRegistry({ onError: (err, ctx) => errors.push({ err, ctx }) });
  const chess = makeController('chess');
  const gomoku = makeController('gomoku');
  const doudizhu = makeController('doudizhu');
  registry.register(chess, { gameType: 'chess' });
  registry.register(gomoku, { gameType: 'gomoku' });
  registry.register(doudizhu, { gameType: 'doudizhu' });

  const current = registry.switchTo('gomoku');
  assert(current === gomoku, 'switchTo returns target controller');
  assert(chess.teardownCalls === 1, 'switchTo tears down chess');
  assert(doudizhu.teardownCalls === 1, 'switchTo tears down doudizhu');
  assert(gomoku.teardownCalls === 0, 'switchTo keeps target game alive');
  assert(registry.has('gomoku') && !registry.has('chess') && !registry.has('doudizhu'), 'only target remains');

  registry.teardown('gomoku');
  assert(gomoku.teardownCalls === 1, 'teardown disposes target');
  assert(registry.gameTypes().length === 0, 'registry empty after last teardown');
}

// A throwing controller does not prevent the rest from being cleaned up.
{
  const errors = [];
  const registry = new GameRegistry({ onError: (err, ctx) => errors.push({ err, ctx }) });
  const broken = { teardown() { throw new Error('boom'); } };
  const healthy = makeController('healthy');
  let hookCleared = false;
  registry.register(broken, {
    gameType: 'chess',
    onTeardown: () => { hookCleared = true; }
  });
  registry.register(healthy, { gameType: 'gomoku' });

  registry.teardownAll();
  assert(healthy.teardownCalls === 1, 'teardownAll still tears down healthy controller');
  assert(errors.length === 1 && errors[0].ctx.includes('chess'), 'teardown error reported with context');
  assert(hookCleared === true, 'onTeardown hook runs even when controller throws');
  assert(registry.gameTypes().length === 0, 'teardownAll clears registry after errors');
}

// Online detection and unregister by game type.
{
  const registry = new GameRegistry();
  const local = makeController('local');
  const online = makeController('online', { roomId: 'room-1' });
  registry.register(local, { gameType: 'chess' });
  assert(registry.isOnline('chess') === false, 'local controller is not online');
  registry.register(online, { gameType: 'chess' });
  assert(registry.isOnline('chess') === true, 'controller with roomId is online');
  registry.unregister('chess');
  assert(online.teardownCalls === 1, 'unregister by game type tears down');
  assert(registry.get('chess') === null, 'unregister by game type removes entry');
}

console.log('All game registry tests passed!');
