// tests/error-boundary.test.js
// Tests for the centralized game error boundary and UI fallback.

import { JSDOM } from 'jsdom';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
global.document = dom.window.document;
global.window = dom.window;

const {
  handleGameError,
  hideGameErrorMessage,
  withGameErrorBoundary,
  installGlobalErrorHandlers
} = await import('../shared/error-boundary.js');

console.log('Running error boundary tests...');

// Direct error handling logs, shows a localized banner, and creates DOM if needed.
{
  const logged = [];
  const result = handleGameError(new Error('boom'), 'chess:test', {
    onError: (err, ctx) => logged.push({ err, ctx })
  });
  assert(result === 'boom', 'handleGameError returns error message');
  assert(logged.length === 1 && logged[0].ctx === 'chess:test', 'onError receives error and context');
  const banner = document.getElementById('game-error-banner');
  assert(banner, 'error banner is created');
  assert(!banner.classList.contains('hidden'), 'error banner is visible');
  assert(banner.textContent.includes('遊戲發生錯誤，請重新開始'), 'banner shows restart message');
  assert(banner.getAttribute('role') === 'alert', 'banner is an alert');
  hideGameErrorMessage();
  assert(banner.classList.contains('hidden'), 'hideGameErrorMessage hides banner');
}

// withGameErrorBoundary catches sync/async errors and returns fallback.
{
  const logged = [];
  let called = 0;
  const syncFail = withGameErrorBoundary('gomoku', () => { called++; throw new Error('sync boom'); }, {
    onError: (err, ctx) => logged.push(ctx)
  });
  const syncResult = syncFail();
  assert(syncResult instanceof Promise, 'wrapped function returns a promise');
  await syncResult;
  assert(called === 1, 'wrapped function runs once');
  assert(logged.length === 1 && logged[0].includes('gomoku'), 'sync error context includes game type');
  assert(!document.getElementById('game-error-banner').classList.contains('hidden'), 'sync error shows banner');

  const asyncFail = withGameErrorBoundary('doudizhu', async () => {
    throw new Error('async boom');
  }, { onError: (err, ctx) => logged.push(ctx), showUI: false });
  await asyncFail();
  assert(logged.length === 2 && logged[1].includes('doudizhu'), 'async error handled');

  const ok = withGameErrorBoundary('chess', async (x) => x * 2, { onError: () => {} });
  assert((await ok(21)) === 42, 'successful wrapped call returns result');
}

// Global handlers catch uncaught errors/rejections and can be uninstalled.
{
  const target = new dom.window.EventTarget();
  const logged = [];
  const uninstall = installGlobalErrorHandlers({
    targetWindow: target,
    onError: (err, ctx) => logged.push(ctx)
  });
  const errorEvent = new dom.window.Event('error');
  errorEvent.error = new Error('uncaught');
  target.dispatchEvent(errorEvent);
  assert(logged.length === 1 && logged[0] === 'window.error', 'window error handler reports error');

  const rejectionEvent = new dom.window.Event('unhandledrejection');
  rejectionEvent.reason = new Error('rejected');
  target.dispatchEvent(rejectionEvent);
  assert(logged.length === 2 && logged[1] === 'unhandledrejection', 'unhandled rejection reported');

  uninstall();
  target.dispatchEvent(errorEvent);
  assert(logged.length === 2, 'uninstall removes global handlers');
}

console.log('All error boundary tests passed!');
