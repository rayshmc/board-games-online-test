// tests/online-connection.test.js
// Tests for the Firebase connection monitor + reconnecting banner UI.

import { JSDOM } from 'jsdom';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

const dom = new JSDOM(`<!doctype html><html><body>
  <div id="online-connection-banner" class="connection-banner hidden">重新連線中…</div>
</body></html>`, { url: 'http://localhost/' });
global.document = dom.window.document;
global.window = dom.window;

const {
  getConnectionState,
  subscribeConnectionState,
  startConnectionMonitor,
  stopConnectionMonitor
} = await import('../online-shared/online-connection.js');

console.log('Running online connection tests...');

// Fake Realtime Database .info/connected listener
let currentCallback = null;
let currentErrorCallback = null;
let unsubscribed = 0;
const fakeRef = { path: 'test-ref' };
const fakeOnValue = (ref, cb, errCb) => {
  assert(ref.path === 'test-ref', 'monitor should subscribe to its ref');
  currentCallback = cb;
  currentErrorCallback = errCb;
  return () => { unsubscribed++; };
};

let connectedCalls = 0;
let disconnectedCalls = 0;
const observed = [];
const unsubObserved = subscribeConnectionState((connected) => observed.push(connected));
assert(getConnectionState() === true, 'initial connection state is connected');
assert(observed[0] === true, 'subscriber receives initial state');

const banner = document.getElementById('online-connection-banner');

startConnectionMonitor({
  db: {},
  ref: () => fakeRef,
  onValue: fakeOnValue,
  onConnected: () => { connectedCalls++; },
  onDisconnected: () => { disconnectedCalls++; }
});

// Disconnect
currentCallback({ val: () => false });
assert(getConnectionState() === false, 'disconnect updates state');
assert(observed.includes(false), 'subscriber notified of disconnect');
assert(!banner.classList.contains('hidden'), 'reconnecting banner becomes visible');
assert(banner.textContent === '重新連線中…', 'banner text is localized');
assert(disconnectedCalls === 1, 'onDisconnected called once');

// Reconnect
currentCallback({ val: () => true });
assert(getConnectionState() === true, 'reconnect updates state');
assert(connectedCalls === 1, 'onConnected called once on reconnect');
assert(banner.classList.contains('hidden'), 'reconnecting banner hides on reconnect');

// Error callback marks disconnected and invokes onError
let errorSeen = false;
startConnectionMonitor({
  db: {},
  ref: () => fakeRef,
  onValue: fakeOnValue,
  onError: () => { errorSeen = true; }
});
assert(unsubscribed === 1, 'restarting monitor unsubscribes previous listener');
currentErrorCallback(new Error('network down'));
assert(errorSeen === true, 'onError called on listener error');
assert(getConnectionState() === false, 'listener error enters reconnecting state');
assert(!banner.classList.contains('hidden'), 'banner visible after listener error');

// Stopping monitor unsubscribes and restores connected state
stopConnectionMonitor();
assert(unsubscribed === 2, 'stop unsubscribes active monitor');
assert(getConnectionState() === true, 'stop restores connected state');
assert(banner.classList.contains('hidden'), 'stop hides banner');

unsubObserved();
currentCallback({ val: () => false });
assert(getConnectionState() === false, 'state still tracks after subscriber unsubscribed');

console.log('All online connection tests passed!');
