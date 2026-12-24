// tests/online-base-delegation.test.js
// Verifies OnlineGameBase wraps the local controller via live composition
// delegation instead of copying bound methods/state snapshots.

import { registerHooks } from 'node:module';
import { JSDOM } from 'jsdom';
import * as fakeDb from './helpers/fake-firebase-database.js';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, got ${actual}`);
  }
}

console.log('Running online base delegation tests...');

const databaseUrl = new URL('./helpers/fake-firebase-database.js', import.meta.url).href;
const appUrl = new URL('./helpers/fake-firebase-app.js', import.meta.url).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'firebase/database') {
      return { url: databaseUrl, shortCircuit: true };
    }
    if (specifier === 'firebase/app') {
      return { url: appUrl, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  }
});

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
global.window = dom.window;
global.document = dom.window.document;
if (typeof globalThis.requestAnimationFrame !== 'function') {
  globalThis.requestAnimationFrame = () => 0;
}

const { initOnlineContext } = await import('../online-shared/online-context.js');
const { createOnlineGameBase } = await import('../online-shared/online-game-base.js');

const config = {
  gamePrefix: 'test',
  sessionKey: 'test_session',
  paths: { rooms: 'test_rooms' },
  seatLabels: { PLAYER_1: 'p1', PLAYER_2: 'p2' },
  roleNames: (role) => role,
  roleShort: (role) => role,
  roleClass: () => 'spectator',
  initialBoardFn: () => [],
  initialTurn: 'r',
  checkGameStateFn: () => {},
  getWinCellsFn: () => [],
  bodyClassOnline: 'online-test',
  teardownOnlineGameHook: '__teardownOnlineDelegationTest',
  onOnlineGameEndedHook: '__onOnlineDelegationTestEnded',
  validateMoveFn: () => true,
  domIds: {
    sideColumn: 'test-side-column',
    spectatorList: 'test-spectator-list',
    spectatorCount: 'test-spectator-count',
    chatMount: 'test-chat-mount'
  },
  colorCodes: { p1: 'r', p2: 'b' },
  makeMoveAdapter: (from, to) => [from, to]
};

class BaseController {
  constructor() {
    this._value = 7;
    this.counter = 0;
    this.renderer = null;
    this.canvas = null;
  }

  get value() { return this._value; }
  set value(next) { this._value = next; }

  compute() { return `v1:${this._value}`; }

  bump(amount = 1) {
    this.counter += amount;
    return this.counter;
  }

  noop() {}
  renderPlayerNames() {}
  renderMoveRecord() {}
  render() {}
  updateStatus() {}
  setRestartAttention() {}
  triggerOverlay() {}
  clearOverlay() {}
  teardown() {}
}

const OnlineBase = createOnlineGameBase(config);
initOnlineContext(config);
fakeDb.__resetFakeDatabase({ '.info': { connected: true } });

const ROOM = {
  roomId: 'delegation-room',
  username: 'Red',
  p1: { id: 'u1', name: 'Red' },
  p2: { id: 'u2', name: 'Blue' }
};

const online = new OnlineBase(BaseController, ROOM, 'u1', 'p1');

// Composition: the local controller instance remains the wrapped base.
assert(online.base instanceof BaseController, 'online controller wraps BaseController instance');

// State is shared with the wrapped base instead of copied at construction.
online._value = 11;
assertEqual(online.base._value, 11, 'wrapper state writes reach the wrapped base');
online.base.counter = 4;
assertEqual(online.counter, 4, 'base state writes are visible on the wrapper');

// Base methods execute against the online controller and share state.
assertEqual(online.bump(3), 7, 'delegated method updates shared state');
assertEqual(online.base.counter, 7, 'base sees delegated method mutation');

// Overriding a base method after construction must not leave a stale copy.
BaseController.prototype.compute = function computeV2() {
  return `v2:${this._value}`;
};
assertEqual(online.compute(), 'v2:11', 'prototype method override after construction is honored');
online.base.compute = function computeV3() {
  return `v3:${this._value}`;
};
assertEqual(online.compute(), 'v3:11', 'instance method override after construction is honored');

// Getters and setters delegate live, including later descriptor overrides.
assertEqual(online.value, 11, 'base getter forwards shared state');
online.value = 15;
assertEqual(online.base._value, 15, 'base setter updates wrapped state');
assertEqual(online._value, 15, 'setter result visible on wrapper');

Object.defineProperty(BaseController.prototype, 'value', {
  configurable: true,
  get() { return this._value * 2; },
  set(next) { this._value = next + 1; }
});
assertEqual(online.value, 30, 'updated getter descriptor after construction is honored');
online.value = 20;
assertEqual(online.base._value, 21, 'updated setter descriptor after construction is honored');
assertEqual(online.base.counter, 7, 'other base fields remain intact');

// Deferred re-renders are tracked so a teardown before they run is safe.
assert(online._pendingRenderTimeout !== null, 'online init schedules a deferred render');
online.teardown();
assertEqual(online._pendingRenderTimeout, null, 'teardown clears the deferred render timer');
assertEqual(online._pendingRenderFrame, null, 'teardown clears the deferred render frame');
console.log('All online base delegation tests passed!');
