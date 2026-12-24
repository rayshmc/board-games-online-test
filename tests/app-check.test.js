// tests/app-check.test.js
// Tests for Firebase App Check configuration and safe initialization.

import {
  getAppCheckConfig,
  shouldEnableAppCheck,
  applyAppCheckDebugToken,
  initializeAppCheckForApp
} from '../shared/app-check.js';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, got ${actual}`);
  }
}

console.log('Running App Check tests...');

// No config -> disabled.
{
  const config = getAppCheckConfig({ globalObject: {}, documentObject: null });
  assertEqual(config.enabled, false, 'no config disables App Check');
  assertEqual(config.siteKey, '', 'no config has empty site key');
  assertEqual(shouldEnableAppCheck(config, { hostname: 'example.com' }), false,
    'missing site key never enables App Check');
}

// Global config object wins, provider normalizes.
{
  const config = getAppCheckConfig({
    globalObject: {
      __FIREBASE_APP_CHECK__: {
        siteKey: 'site-key-123',
        provider: 'v3',
        debugToken: 'debug-abc',
        allowLocalhost: true
      }
    },
    documentObject: null
  });
  assertEqual(config.enabled, true, 'Site key enables App Check');
  assertEqual(config.siteKey, 'site-key-123', 'site key is read');
  assertEqual(config.provider, 'v3', 'provider is read');
  assertEqual(config.debugToken, 'debug-abc', 'debug token is read');
  assertEqual(config.allowLocalhost, true, 'allowLocalhost is read');
}

// Meta tag config supports build-time injection.
{
  const fakeDocument = {
    querySelector(selector) {
      const map = {
        'meta[name="firebase-app-check-site-key"]': { content: 'meta-site-key' },
        'meta[name="firebase-app-check-provider"]': { content: 'v3' },
        'meta[name="firebase-app-check-debug-token"]': { content: '' }
      };
      return map[selector] || null;
    }
  };
  const config = getAppCheckConfig({ globalObject: {}, documentObject: fakeDocument });
  assertEqual(config.siteKey, 'meta-site-key', 'meta site key is read');
  assertEqual(config.provider, 'v3', 'meta provider is read');
  assertEqual(config.enabled, true, 'meta site key enables App Check');
}

// Localhost requires allowLocalhost or debug token.
{
  const base = { enabled: true, siteKey: 'key', provider: 'enterprise', debugToken: '', allowLocalhost: false };
  assertEqual(shouldEnableAppCheck(base, { hostname: 'boardgames.example' }), true,
    'https production host enabled');
  assertEqual(shouldEnableAppCheck(base, { hostname: 'localhost' }), false,
    'localhost disabled without debug token');
  assertEqual(shouldEnableAppCheck({ ...base, debugToken: 'tok' }, { hostname: 'localhost' }), true,
    'localhost enabled with debug token');
  assertEqual(shouldEnableAppCheck({ ...base, allowLocalhost: true }, { hostname: '127.0.0.1' }), true,
    'localhost enabled when explicitly allowed');
  assertEqual(shouldEnableAppCheck({ ...base, enabled: false }, { hostname: 'example.com' }), false,
    'disabled flag overrides everything');
}

// Debug token is exposed to the App Check SDK before initialization.
{
  const target = {};
  const token = applyAppCheckDebugToken(target, { debugToken: 'debug-xyz' }, { hostname: 'localhost' });
  assertEqual(token, 'debug-xyz', 'debug token returned');
  assertEqual(target.FIREBASE_APPCHECK_DEBUG_TOKEN, 'debug-xyz', 'debug token exposed on global');
  const none = applyAppCheckDebugToken(target, { debugToken: '' }, { hostname: 'example.com' });
  assertEqual(none, null, 'no token returns null');
}

// Initialization uses the configured provider.
{
  class FakeEnterprise {
    constructor(key) { this.type = 'enterprise'; this.key = key; }
  }
  class FakeV3 {
    constructor(key) { this.type = 'v3'; this.key = key; }
  }
  const calls = [];
  const fakeSdk = {
    ReCaptchaEnterpriseProvider: FakeEnterprise,
    ReCaptchaV3Provider: FakeV3,
    initializeAppCheck(app, options) {
      calls.push({ app, options });
      return { app, options };
    }
  };
  const target = {};
  const logger = { info() {}, warn() {}, error() {} };

  const disabled = await initializeAppCheckForApp({}, {
    config: { enabled: false, siteKey: '', provider: 'enterprise', debugToken: '', allowLocalhost: false },
    sdk: fakeSdk,
    globalObject: target,
    locationObject: { hostname: 'example.com' },
    logger
  });
  assertEqual(disabled, null, 'disabled config skips SDK initialization');
  assertEqual(calls.length, 0, 'SDK not called when disabled');

  const app = { name: '[DEFAULT]' };
  const result = await initializeAppCheckForApp(app, {
    config: { enabled: true, siteKey: 'key', provider: 'enterprise', debugToken: '', allowLocalhost: false },
    sdk: fakeSdk,
    globalObject: target,
    locationObject: { hostname: 'example.com' },
    logger
  });
  assert(result, 'enabled config returns App Check instance');
  assertEqual(calls.length, 1, 'SDK initializeAppCheck called once');
  assert(calls[0].options.provider instanceof FakeEnterprise, 'enterprise provider instantiated');
  assertEqual(calls[0].options.provider.key, 'key', 'provider receives site key');
  assertEqual(calls[0].options.isTokenAutoRefreshEnabled, true, 'token auto refresh enabled');

  const v3Result = await initializeAppCheckForApp(app, {
    config: { enabled: true, siteKey: 'key3', provider: 'v3', debugToken: 'dbg', allowLocalhost: true },
    sdk: fakeSdk,
    globalObject: target,
    locationObject: { hostname: 'localhost' },
    logger
  });
  assert(v3Result, 'v3 localhost with debug token initializes');
  assert(calls[1].options.provider instanceof FakeV3, 'v3 provider instantiated');
  assertEqual(target.FIREBASE_APPCHECK_DEBUG_TOKEN, 'dbg', 'debug token applied on localhost');
}

// SDK failures are logged and swallowed so the app still boots.
{
  const warnings = [];
  const result = await initializeAppCheckForApp({}, {
    config: { enabled: true, siteKey: 'key', provider: 'enterprise', debugToken: '', allowLocalhost: false },
    sdk: {
      ReCaptchaEnterpriseProvider: class {},
      ReCaptchaV3Provider: class {},
      initializeAppCheck() { throw new Error('app check failed'); }
    },
    globalObject: {},
    locationObject: { hostname: 'example.com' },
    logger: { info() {}, warn: (...args) => warnings.push(args), error() {} }
  });
  assertEqual(result, null, 'SDK failure returns null');
  assert(warnings.length > 0, 'SDK failure is logged as warning');
}

console.log('All App Check tests passed!');
