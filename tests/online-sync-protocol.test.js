// tests/online-sync-protocol.test.js
// Tests for the unified, versioned online sync protocol.

import {
  ONLINE_SYNC_PROTOCOL_VERSION,
  createSyncProtocol,
  createStateEnvelope,
  getEnvelopeVersion,
  reconcileRemoteState,
  commitOptimistic
} from '../online-shared/online-sync-protocol.js';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, got ${actual}`);
  }
}

console.log('Running online sync protocol tests...');

// createSyncProtocol requires the complete interface.
{
  let threw = false;
  try {
    createSyncProtocol({ serialize: () => ({}) });
  } catch (err) {
    threw = true;
  }
  assert(threw, 'incomplete sync protocol is rejected');
}

// Fake transport/controller for the protocol contract.
function makeController() {
  return {
    turn: 'r',
    board: [['r']],
    moves: [],
    version: 0,
    renderCalls: 0,
    render() { this.renderCalls++; }
  };
}

const protocol = createSyncProtocol({
  serialize: (c) => ({ board: JSON.parse(JSON.stringify(c.board)), turn: c.turn, moves: [...c.moves] }),
  deserialize: (payload) => ({ board: payload.board, turn: payload.turn, moves: payload.moves || [] }),
  validateMove: (c, from, to) => from !== to,
  applyMove: (c, from, to) => {
    c.turn = to;
    c.moves.push(from);
    return { success: true };
  },
  getStateVersion: (c) => c.version,
  restore: (c, state, version) => {
    c.board = JSON.parse(JSON.stringify(state.board));
    c.turn = state.turn;
    c.moves = [...state.moves];
    c.version = version;
    c.render();
  }
});

assertEqual(protocol.version, ONLINE_SYNC_PROTOCOL_VERSION, 'protocol exposes its version');

// Envelope includes protocol and state versions alongside the game payload.
{
  const controller = makeController();
  controller.version = 3;
  const envelope = createStateEnvelope(controller, protocol);
  assertEqual(envelope.protocolVersion, ONLINE_SYNC_PROTOCOL_VERSION, 'envelope has protocol version');
  assertEqual(envelope.stateVersion, 3, 'envelope has state version');
  assertEqual(envelope.board[0][0], 'r', 'envelope preserves serialized game fields');
  assertEqual(getEnvelopeVersion(envelope, protocol), 3, 'envelope version can be read back');
}

// reconcileRemoteState handles legacy, stale, equal-version, and newer states.
{
  const local = makeController();
  local.version = 2;

  const legacy = reconcileRemoteState(local, { board: [['r']], turn: 'b', moves: [] }, protocol);
  assertEqual(legacy.action, 'apply', 'legacy payload without version is applied');
  assertEqual(legacy.version, 0, 'legacy payload reports version 0');

  const stale = reconcileRemoteState(local, {
    protocolVersion: ONLINE_SYNC_PROTOCOL_VERSION,
    stateVersion: 1,
    board: [['r']],
    turn: 'b',
    moves: []
  }, protocol);
  assertEqual(stale.action, 'ignore', 'older remote state is ignored');
  assertEqual(stale.reason, 'stale', 'stale reason reported');

  const same = reconcileRemoteState(local, {
    protocolVersion: ONLINE_SYNC_PROTOCOL_VERSION,
    stateVersion: 2,
    board: [['r']],
    turn: 'b',
    moves: []
  }, protocol);
  assertEqual(same.action, 'conflict', 'same version with different state is a conflict');
  assertEqual(same.resolution, 'remote-authoritative', 'conflict resolves to authoritative remote state');

  const newer = reconcileRemoteState(local, {
    protocolVersion: ONLINE_SYNC_PROTOCOL_VERSION,
    stateVersion: 4,
    board: [['b']],
    turn: 'b',
    moves: ['7,7']
  }, protocol);
  assertEqual(newer.action, 'apply', 'newer remote state is applied');
  assertEqual(newer.version, 4, 'newer version returned');
  assertEqual(newer.state.moves[0], '7,7', 'state is deserialized');

  const wrongProtocol = reconcileRemoteState(local, {
    protocolVersion: ONLINE_SYNC_PROTOCOL_VERSION + 1,
    stateVersion: 5,
    board: [['r']],
    turn: 'b',
    moves: []
  }, protocol);
  assertEqual(wrongProtocol.action, 'reject', 'unsupported protocol version is rejected');
}

// commitOptimistic applies locally, persists with expected version, and rolls
// back on validation failure, conflict, or transport error.
{
  const controller = makeController();
  controller.version = 1;
  let persisted = null;

  const ok = await commitOptimistic({
    controller,
    protocol,
    from: 'a',
    to: 'b',
    persist: async (envelope, previousVersion) => {
      persisted = { envelope, previousVersion };
      return { committed: true };
    }
  });
  assert(ok.committed, 'valid optimistic move commits');
  assertEqual(ok.version, 2, 'commit increments version');
  assertEqual(persisted.previousVersion, 1, 'persist receives expected previous version');
  assertEqual(persisted.envelope.stateVersion, 2, 'persist receives next version');
  assertEqual(controller.turn, 'b', 'local state reflects move');
  assertEqual(controller.version, 2, 'controller version updated');

  // Validation failure leaves state untouched.
  const before = JSON.stringify(protocol.serialize(controller));
  const invalid = await commitOptimistic({
    controller,
    protocol,
    from: 'x',
    to: 'x',
    persist: async () => { throw new Error('should not persist invalid move'); }
  });
  assert(!invalid.committed, 'invalid move is not committed');
  assertEqual(invalid.reason, 'invalid', 'invalid reason reported');
  assertEqual(JSON.stringify(protocol.serialize(controller)), before, 'invalid move does not mutate state');

  // Transport conflict rolls back.
  const conflict = await commitOptimistic({
    controller,
    protocol,
    from: 'c',
    to: 'd',
    persist: async () => ({ committed: false, conflict: true })
  });
  assert(!conflict.committed, 'conflict is not committed');
  assertEqual(conflict.reason, 'conflict', 'conflict reason reported');
  assertEqual(controller.turn, 'b', 'conflict rolls back mutated state');
  assertEqual(controller.version, 2, 'conflict rolls back version');
  assert(!controller.moves.includes('c'), 'conflict removes optimistic move');

  // Transport error rolls back.
  const failed = await commitOptimistic({
    controller,
    protocol,
    from: 'e',
    to: 'f',
    persist: async () => { throw new Error('network down'); }
  });
  assert(!failed.committed, 'transport failure is not committed');
  assertEqual(failed.reason, 'error', 'transport error reason reported');
  assertEqual(controller.turn, 'b', 'transport failure rolls back state');
  assert(!controller.moves.includes('e'), 'transport failure removes optimistic move');
}

console.log('All online sync protocol tests passed!');
