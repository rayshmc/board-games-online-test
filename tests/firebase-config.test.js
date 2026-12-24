// tests/firebase-config.test.js
// Tests for environment-aware Firebase database URL resolution.

import {
  PRODUCTION_DATABASE_URL,
  EMULATOR_DATABASE_URL,
  resolveFirebaseDatabaseUrl,
  resolveFirebaseConfig
} from '../shared/firebase-config.js';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}: expected "${expected}", got "${actual}"`);
  }
}

function makeDocument(meta) {
  return {
    querySelector(selector) {
      const match = /meta\[name="([^"]+)"\]/.exec(selector);
      if (!match) return null;
      const content = meta[match[1]];
      return content === undefined ? null : { content };
    }
  };
}

console.log('Running Firebase config tests...');

// Production host with no overrides uses the production default.
assertEqual(
  resolveFirebaseDatabaseUrl({
    globalObject: { location: { hostname: 'boardgames.example.com' } },
    documentObject: makeDocument({}),
    locationObject: { hostname: 'boardgames.example.com' }
  }),
  PRODUCTION_DATABASE_URL,
  'production host falls back to production URL'
);

// Localhost now defaults to production (same as other hosts); emulator is opt-in via meta/global override.
for (const host of ['localhost', '127.0.0.1', '::1']) {
  assertEqual(
    resolveFirebaseDatabaseUrl({
      globalObject: { location: { hostname: host } },
      documentObject: makeDocument({}),
      locationObject: { hostname: host }
    }),
    PRODUCTION_DATABASE_URL,
    `${host} defaults to production URL`
  );
}

// Meta tag configured by build.js (FIREBASE_DATABASE_URL) can still override to emulator or staging.
assertEqual(
  resolveFirebaseDatabaseUrl({
    globalObject: { location: { hostname: 'localhost' } },
    documentObject: makeDocument({ 'firebase-database-url': 'https://staging.example.firebaseio.com' }),
    locationObject: { hostname: 'localhost' }
  }),
  'https://staging.example.firebaseio.com',
  'meta tag overrides host selection'
);

// Global override object wins over meta tag.
assertEqual(
  resolveFirebaseDatabaseUrl({
    globalObject: {
      location: { hostname: 'localhost' },
      __FIREBASE_CONFIG__: { databaseURL: 'https://global-override.example.firebaseio.com' }
    },
    documentObject: makeDocument({ 'firebase-database-url': 'https://meta.example.firebaseio.com' }),
    locationObject: { hostname: 'localhost' }
  }),
  'https://global-override.example.firebaseio.com',
  'global override wins over meta tag'
);

// Simple global URL override is also honored.
assertEqual(
  resolveFirebaseDatabaseUrl({
    globalObject: {
      location: { hostname: 'example.com' },
      __FIREBASE_DATABASE_URL__: 'https://simple-global.example.firebaseio.com'
    },
    documentObject: makeDocument({}),
    locationObject: { hostname: 'example.com' }
  }),
  'https://simple-global.example.firebaseio.com',
  'global URL string overrides production default'
);

// Blank overrides are ignored rather than producing an empty URL.
assertEqual(
  resolveFirebaseDatabaseUrl({
    globalObject: { location: { hostname: 'example.com' } },
    documentObject: makeDocument({ 'firebase-database-url': '   ' }),
    locationObject: { hostname: 'example.com' }
  }),
  PRODUCTION_DATABASE_URL,
  'whitespace-only meta content is ignored'
);

// Config object has the Firebase initializeApp shape.
// Meta tag override requires both apiKey and databaseURL.
assertEqual(
  resolveFirebaseConfig({
    globalObject: { location: { hostname: 'example.com' } },
    documentObject: makeDocument({ 
      'firebase-database-url': 'https://config.example.firebaseio.com',
      'firebase-api-key': 'test-api-key'
    }),
    locationObject: { hostname: 'example.com' }
  }).databaseURL,
  'https://config.example.firebaseio.com',
  'resolveFirebaseConfig returns databaseURL from meta tags'
);

// Global config object wins over meta tags.
assertEqual(
  resolveFirebaseConfig({
    globalObject: {
      location: { hostname: 'example.com' },
      __FIREBASE_CONFIG__: { 
        apiKey: 'global-key',
        databaseURL: 'https://global-override.example.firebaseio.com'
      }
    },
    documentObject: makeDocument({ 
      'firebase-database-url': 'https://meta.example.firebaseio.com',
      'firebase-api-key': 'meta-key'
    }),
    locationObject: { hostname: 'example.com' }
  }).databaseURL,
  'https://global-override.example.firebaseio.com',
  'global config wins over meta tags'
);

assert(PRODUCTION_DATABASE_URL.startsWith('https://'), 'production URL uses https');
assert(EMULATOR_DATABASE_URL.startsWith('http://127.0.0.1:9000'), 'emulator URL points at local RTDB emulator');

console.log('All Firebase config tests passed!');
