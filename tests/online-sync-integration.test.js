// tests/online-sync-integration.test.js
// Integration tests for online game sync using the real OnlineGameBase and an
// in-memory fake Firebase Realtime Database (move sync, undo/draw requests,
// reconnect convergence, concurrent move conflict rollback).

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

console.log('Running online sync integration tests...');

// Redirect Firebase imports to in-memory fakes before loading online modules.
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

// Browser globals used by the online controller/UI helpers.
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
global.window = dom.window;
global.document = dom.window.document;
if (typeof globalThis.requestAnimationFrame !== 'function') {
  globalThis.requestAnimationFrame = () => 0;
}

const { initOnlineContext } = await import('../online-shared/online-context.js');
const { createOnlineGameBase } = await import('../online-shared/online-game-base.js');
const {
  startConnectionMonitor,
  stopConnectionMonitor,
  subscribeConnectionState,
  getConnectionState
} = await import('../online-shared/online-connection.js');

const settle = () => new Promise(resolve => setTimeout(resolve, 10));

function makeEmptyBoard() {
  const board = Array.from({ length: 15 }, () => new Array(15).fill(null));
  board[0][0] = 'r_r';
  board[0][8] = 'r_c';
  board[0][14] = 'b_r';
  return board;
}

const syncConfig = {
  gamePrefix: 'test',
  sessionKey: 'test_session',
  paths: { rooms: 'test_rooms' },
  seatLabels: { PLAYER_1: 'p1', PLAYER_2: 'p2' },
  roleNames: (role) => role,
  roleShort: (role) => role,
  roleClass: () => 'spectator',
  initialBoardFn: makeEmptyBoard,
  initialTurn: 'r',
  checkGameStateFn: () => {},
  getWinCellsFn: () => [],
  bodyClassOnline: 'online-test',
  teardownOnlineGameHook: '__teardownOnlineTest',
  onOnlineGameEndedHook: '__onOnlineTestEnded',
  validateMoveFn: (board, fr, fc, tr, tc, turn) =>
    Boolean(board?.[fr]?.[fc]) &&
    String(board[fr][fc]).startsWith(turn) &&
    board?.[tr]?.[tc] == null,
  domIds: {
    sideColumn: 'test-side-column',
    spectatorList: 'test-spectator-list',
    spectatorCount: 'test-spectator-count',
    chatMount: 'test-chat-mount'
  },
  colorCodes: { p1: 'r', p2: 'b' },
  makeMoveAdapter: (from, to) => [from, to]
};

class FakeGame {
  constructor() {
    this.board = makeEmptyBoard();
    this.turn = 'r';
    this.lastMove = null;
    this.moveCount = 0;
    this.moves = [];
    this.history = [];
    this.isGameOver = false;
    this.selected = null;
  }

  makeMove(from, to) {
    if (!from || !to) return { success: false };
    const piece = this.board[from.row][from.col];
    if (!piece || !String(piece).startsWith(this.turn)) return { success: false };
    if (this.board[to.row][to.col] !== null) return { success: false };
    this.board[from.row][from.col] = null;
    this.board[to.row][to.col] = piece;
    this.lastMove = { from, to };
    this.turn = this.turn === 'r' ? 'b' : 'r';
    this.moves.push(`${from.row},${from.col}->${to.row},${to.col}`);
    return { success: true };
  }

  render() {}
  renderPlayerNames() {}
  renderMoveRecord() {}
  updateStatus() {}
  setRestartAttention() {}
  triggerOverlay() {}
  clearOverlay() { this.overlayText = null; this.overlayAlpha = 0; }
  teardown() {}
  handleMove() {}
}

const OnlineGameBase = createOnlineGameBase(syncConfig);
initOnlineContext(syncConfig);

const ROOM = {
  roomId: 'room1',
  username: 'Red',
  p1: { id: 'u1', name: 'Red' },
  p2: { id: 'u2', name: 'Blue' }
};

async function createClients() {
  stopConnectionMonitor();
  fakeDb.__resetFakeDatabase({ '.info': { connected: true } });
  const host = new OnlineGameBase(FakeGame, ROOM, 'u1', 'p1');
  await settle();
  const guest = new OnlineGameBase(FakeGame, ROOM, 'u2', 'p2');
  await settle();
  return { host, guest };
}

function teardownClients({ host, guest }) {
  try { host.teardown(); } catch (err) { /* ignore */ }
  try { guest.teardown(); } catch (err) { /* ignore */ }
}

// 1. Move sync: both clients converge after sequential moves and reject illegal moves.
{
  const clients = await createClients();
  const { host, guest } = clients;

  assertEqual(host._syncVersion, 0, 'host initial sync version');
  assertEqual(guest._syncVersion, 0, 'guest initial sync version');
  assertEqual(host.board[0][0], 'r_r', 'host has initial board');
  assertEqual(guest.board[0][0], 'r_r', 'guest received initial board');

  assertEqual(host.makeMove({ row: 0, col: 0 }, { row: 1, col: 0 }), true, 'red move accepted');
  await settle();
  assertEqual(host.board[1][0], 'r_r', 'host applies red move');
  assertEqual(host.board[0][0], null, 'host clears source cell');
  assertEqual(guest.board[1][0], 'r_r', 'guest receives red move');
  assertEqual(guest.board[0][0], null, 'guest clears source cell');
  assertEqual(guest.turn, 'b', 'guest turn switches to black');
  assertEqual(host.moveCount, 1, 'host move count 1');
  assertEqual(guest.moveCount, 1, 'guest move count 1');

  const stored = fakeDb.__getFakeValue('test_rooms/room1/gameState');
  assertEqual(stored.protocolVersion, 1, 'stored payload includes protocol version');
  assertEqual(stored.stateVersion, 1, 'stored payload includes state version');
  assertEqual(stored.history.length, 1, 'stored payload records history snapshot');
  assertEqual(stored.history[0].turn, 'r', 'history snapshot records pre-move turn');

  assertEqual(guest.makeMove({ row: 0, col: 14 }, { row: 1, col: 14 }), true, 'black move accepted');
  await settle();
  assertEqual(host.board[1][14], 'b_r', 'host receives black move');
  assertEqual(host.turn, 'r', 'host turn switches back to red');
  assertEqual(host.moveCount, 2, 'host move count 2');
  assertEqual(guest.moveCount, 2, 'guest move count 2');

  const versionBeforeInvalid = host._syncVersion;
  assertEqual(host.makeMove({ row: 0, col: 0 }, { row: 2, col: 0 }), false, 'empty-source move rejected');
  assertEqual(host.makeMove({ row: 0, col: 8 }, { row: 1, col: 0 }), false, 'occupied-target move rejected');
  await settle();
  assertEqual(host._syncVersion, versionBeforeInvalid, 'invalid moves do not change version');
  assertEqual(fakeDb.__getFakeValue('test_rooms/room1/gameState').stateVersion, 2,
    'invalid moves do not write to database');

  teardownClients(clients);
  console.log('✓ move sync');
}

// 2. Concurrent players: stale optimistic move rolls back and adopts committed state.
{
  const clients = await createClients();
  const { host, guest } = clients;

  assertEqual(host.makeMove({ row: 0, col: 0 }, { row: 1, col: 0 }), true, 'host optimistic move');
  assertEqual(guest.makeMove({ row: 0, col: 8 }, { row: 1, col: 8 }), true, 'guest optimistic move');
  await settle();
  await settle();

  assertEqual(host.board[1][0], 'r_r', 'host committed move kept');
  assertEqual(host.board[0][8], 'r_c', 'host did not accept guest conflicting move');
  assertEqual(host.board[1][8], null, 'host target cell stays empty');
  assertEqual(guest.board[1][0], 'r_r', 'guest adopts authoritative committed move');
  assertEqual(guest.board[0][8], 'r_c', 'guest rolled back its optimistic move');
  assertEqual(guest.board[1][8], null, 'guest rollback clears optimistic target');
  assertEqual(host._syncVersion, 1, 'host version 1');
  assertEqual(guest._syncVersion, 1, 'guest version 1');
  assertEqual(host.turn, 'b', 'host turn is black');
  assertEqual(guest.turn, 'b', 'guest turn is black');

  teardownClients(clients);
  console.log('✓ concurrent players conflict rollback');
}

// 3. Undo request accepted by opponent restores the pre-move state on both clients.
{
  const clients = await createClients();
  const { host, guest } = clients;

  assertEqual(host.makeMove({ row: 0, col: 0 }, { row: 1, col: 0 }), true, 'move before undo');
  await settle();
  assertEqual(await host.sendRequest('undo'), true, 'undo request sent');
  await settle();
  const req = fakeDb.__getFakeValue('test_rooms/room1/request');
  assert(req && req.type === 'undo' && req.status === 'pending', 'undo request is pending');

  guest.handleAcceptRequest(req);
  await settle();
  await settle();

  assertEqual(fakeDb.__getFakeValue('test_rooms/room1/request').status, 'accepted', 'undo accepted');
  const state = fakeDb.__getFakeValue('test_rooms/room1/gameState');
  assertEqual(state.board[0][0], 'r_r', 'database board restored to initial source');
  assertEqual(state.board[1][0], null, 'database board clears moved cell');
  assertEqual(state.moveCount, 0, 'database move count restored');
  assertEqual(state.turn, 'r', 'database turn restored to red');
  assertEqual(host.board[0][0], 'r_r', 'host sees undo');
  assertEqual(host.board[1][0], null, 'host clears moved cell after undo');
  assertEqual(guest.board[0][0], 'r_r', 'guest sees undo');
  assertEqual(guest.board[1][0], null, 'guest clears moved cell after undo');
  assertEqual(host.moveCount, 0, 'host move count reset');
  assertEqual(guest.moveCount, 0, 'guest move count reset');

  teardownClients(clients);
  console.log('✓ undo request');
}

// 4. Draw request accepted by opponent ends the game for both clients.
{
  const clients = await createClients();
  const { host, guest } = clients;

  assertEqual(host.makeMove({ row: 0, col: 0 }, { row: 1, col: 0 }), true, 'move before draw');
  await settle();
  assertEqual(await host.sendRequest('draw'), true, 'draw request sent');
  await settle();
  const req = fakeDb.__getFakeValue('test_rooms/room1/request');
  assert(req && req.type === 'draw' && req.status === 'pending', 'draw request is pending');

  guest.handleAcceptRequest(req);
  await settle();
  await settle();

  assertEqual(fakeDb.__getFakeValue('test_rooms/room1/request').status, 'accepted', 'draw accepted');
  assertEqual(fakeDb.__getFakeValue('test_rooms/room1/gameState').result, 'draw', 'database records draw');
  assertEqual(host.isGameOver, true, 'host game over on draw');
  assertEqual(guest.isGameOver, true, 'guest game over on draw');
  assertEqual(host.overlayText && host.overlayText.title, '和棋', 'host shows draw overlay');
  assertEqual(guest.overlayText && guest.overlayText.title, '和棋', 'guest shows draw overlay');
  assertEqual(host._appliedResultKey, guest._appliedResultKey, 'both clients applied same result key');

  teardownClients(clients);
  console.log('✓ draw request');
}

// 5. Reconnection: a guest that misses notifications while offline catches up
//    with the authoritative state when the connection monitor reconnects.
{
  const clients = await createClients();
  const { host, guest } = clients;

  const observed = [];
  const unsub = subscribeConnectionState((isConnected) => observed.push(isConnected));
  startConnectionMonitor({
    db: fakeDb.getDatabase(),
    ref: fakeDb.ref,
    onValue: fakeDb.onValue
  });
  await settle();
  assertEqual(getConnectionState(), true, 'connection monitor starts connected');

  fakeDb.__setFakeValue('.info/connected', false);
  await settle();
  assertEqual(getConnectionState(), false, 'disconnect detected');
  assert(observed.includes(false), 'disconnect observed by subscribers');

  // Let the host move while listener delivery is paused (simulates dropped link).
  fakeDb.__pauseFakeNotifications(true);
  assertEqual(host.makeMove({ row: 0, col: 0 }, { row: 1, col: 0 }), true, 'host moves while guest offline');
  assertEqual(host.board[1][0], 'r_r', 'host optimistic state updated');
  assertEqual(guest.board[1][0], null, 'guest did not receive state while offline');

  // Reconnect: restore the connected flag and resume listener delivery.
  fakeDb.__setFakeValue('.info/connected', true);
  fakeDb.__pauseFakeNotifications(false);
  await settle();
  await settle();

  assertEqual(getConnectionState(), true, 'connection restored');
  assert(observed.includes(true), 'reconnect observed by subscribers');
  assertEqual(guest.board[1][0], 'r_r', 'guest catches up after reconnect');
  assertEqual(guest.board[0][0], null, 'guest clears source cell after reconnect');
  assertEqual(guest.turn, 'b', 'guest turn catches up after reconnect');
  assertEqual(guest._syncVersion, host._syncVersion, 'clients converge on version after reconnect');
  assertEqual(guest.moveCount, host.moveCount, 'clients converge on move count after reconnect');

  unsub();
  stopConnectionMonitor();
  teardownClients(clients);
  console.log('✓ reconnection catch-up');
}

console.log('All online sync integration tests passed!');
