// In-memory fake of the firebase/database modular API used by integration
// tests. Supports nested reads/writes, subscriptions, transactions, and
// pausing/resuming listener delivery to simulate a network disconnect.

let root = {};
let nextPushId = 1;
let paused = false;
let scheduled = false;
let needsFlush = false;
let flushing = false;
const subscribers = new Set();

function clone(value) {
  if (value === undefined) return undefined;
  try {
    return structuredClone(value);
  } catch (err) {
    return JSON.parse(JSON.stringify(value));
  }
}

function normalizePath(path) {
  return String(path || '').replace(/^\/+|\/+$/g, '');
}

function joinPath(base, key) {
  const a = normalizePath(base);
  const b = normalizePath(key);
  if (!a) return b;
  if (!b) return a;
  return `${a}/${b}`;
}

function splitPath(path) {
  const p = normalizePath(path);
  return p ? p.split('/') : [];
}

function getNode(path) {
  let node = root;
  for (const segment of splitPath(path)) {
    if (node === null || node === undefined || typeof node !== 'object') return null;
    if (!Object.prototype.hasOwnProperty.call(node, segment)) return null;
    node = node[segment];
  }
  return node === undefined ? null : node;
}

function setNode(path, value) {
  const segments = splitPath(path);
  const stored = value === undefined ? null : clone(value);
  if (segments.length === 0) {
    root = stored && typeof stored === 'object' ? stored : {};
    return;
  }
  let parent = root;
  for (let i = 0; i < segments.length - 1; i++) {
    const segment = segments[i];
    if (parent[segment] === null || typeof parent[segment] !== 'object' || Array.isArray(parent[segment])) {
      parent[segment] = {};
    }
    parent = parent[segment];
  }
  const leaf = segments[segments.length - 1];
  if (stored === null) {
    delete parent[leaf];
  } else {
    parent[leaf] = stored;
  }
}

function makeSnapshot(value) {
  const exists = value !== null && value !== undefined;
  const cloned = exists ? clone(value) : null;
  const snap = {
    exists: () => exists,
    val: () => (exists ? clone(cloned) : null),
    forEach: (callback) => {
      if (cloned && typeof cloned === 'object') {
        for (const key of Object.keys(cloned)) {
          const child = makeSnapshot(cloned[key]);
          child.key = key;
          if (callback(child) === true) return true;
        }
      }
      return false;
    }
  };
  return snap;
}

function scheduleNotify() {
  needsFlush = true;
  if (paused || scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    if (paused) return;
    flushNotifications();
  });
}

function flushNotifications() {
  if (flushing) {
    needsFlush = true;
    return;
  }
  flushing = true;
  let guard = 0;
  while (needsFlush && !paused && guard++ < 50) {
    needsFlush = false;
    for (const sub of [...subscribers]) {
      if (!subscribers.has(sub)) continue;
      try {
        sub.callback(makeSnapshot(getNode(sub.path)));
      } catch (err) {
        console.error('Fake onValue callback failed:', err);
      }
    }
  }
  flushing = false;
}

export function __resetFakeDatabase(initial = {}) {
  root = clone(initial) || {};
  subscribers.clear();
  nextPushId = 1;
  paused = false;
  scheduled = false;
  needsFlush = false;
  flushing = false;
}

export function __getFakeValue(path) {
  return clone(getNode(path));
}

export function __setFakeValue(path, value) {
  setNode(path, value);
  scheduleNotify();
}

export function __pauseFakeNotifications(nextPaused) {
  paused = !!nextPaused;
  if (!paused) scheduleNotify();
}

export function getDatabase() {
  return { __fakeDb: true };
}

export function ref(db, path = '') {
  return { __fakeRef: true, path: normalizePath(path) };
}

export function query(target, ...constraints) {
  return { ...target, constraints };
}

export function limitToLast(limit) { return { kind: 'limitToLast', limit }; }
export function limitToFirst(limit) { return { kind: 'limitToFirst', limit }; }
export function orderByChild(key) { return { kind: 'orderByChild', key }; }
export function orderByKey() { return { kind: 'orderByKey' }; }
export function orderByValue() { return { kind: 'orderByValue' }; }
export function startAt(value) { return { kind: 'startAt', value }; }
export function endAt(value) { return { kind: 'endAt', value }; }

export function get(target) {
  return Promise.resolve(makeSnapshot(getNode(target.path)));
}

export function set(target, value) {
  setNode(target.path, value);
  scheduleNotify();
  return Promise.resolve();
}

export function update(target, updates) {
  if (updates && typeof updates === 'object') {
    const existing = getNode(target.path);
    if (existing && typeof existing === 'object' && !Array.isArray(existing)) {
      for (const key of Object.keys(updates)) {
        setNode(joinPath(target.path, key), updates[key]);
      }
    } else {
      for (const key of Object.keys(updates)) {
        setNode(joinPath(target.path, key), updates[key]);
      }
    }
  }
  scheduleNotify();
  return Promise.resolve();
}

export function remove(target) {
  setNode(target.path, null);
  scheduleNotify();
  return Promise.resolve();
}

function transactionResult(target, next) {
  if (next === undefined) {
    return { committed: false, snapshot: makeSnapshot(getNode(target.path)) };
  }
  setNode(target.path, next);
  scheduleNotify();
  return { committed: true, snapshot: makeSnapshot(getNode(target.path)) };
}

export function runTransaction(target, updater) {
  let next;
  try {
    next = updater(clone(getNode(target.path)));
  } catch (err) {
    return Promise.reject(err);
  }
  if (next && typeof next.then === 'function') {
    return Promise.resolve(next).then(resolved => transactionResult(target, resolved));
  }
  return Promise.resolve(transactionResult(target, next));
}

export function onValue(target, callback, onError) {
  const sub = {
    path: normalizePath(target && target.path),
    callback,
    onError
  };
  subscribers.add(sub);
  scheduleNotify();
  return () => {
    subscribers.delete(sub);
  };
}

export function push(target, value) {
  const key = `-fakekey${nextPushId++}`;
  const childPath = joinPath(target && target.path, key);
  if (value !== undefined) {
    setNode(childPath, value);
    scheduleNotify();
  }
  return { __fakeRef: true, path: childPath, key };
}

export function onDisconnect() {
  return {
    remove: () => Promise.resolve(),
    set: () => Promise.resolve(),
    cancel: () => Promise.resolve()
  };
}

export function serverTimestamp() {
  return Date.now();
}

export function increment(delta) {
  return { __increment: delta };
}

export function goOnline() {}
export function goOffline() {}
