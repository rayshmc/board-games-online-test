// tests/online-paths.test.js
// Tests for unified Firebase paths and per-game room filtering.

import fs from 'fs';
import path from 'path';
import { ONLINE_CONFIG as chessConfig } from '../chinese-chess/online-config.js';
import { ONLINE_CONFIG as gomokuConfig } from '../gomoku/online-config.js';
import { ONLINE_CONFIG as doudizhuConfig } from '../doudizhu/online-config.js';
import { roomBelongsToGame, UNIFIED_PATHS } from '../online-shared/online-paths.js';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, got ${actual}`);
  }
}

console.log('Running online paths tests...');

// All games share one identity/presence/room namespace.
const configs = { chess: chessConfig, gomoku: gomokuConfig, doudizhu: doudizhuConfig };
for (const [name, config] of Object.entries(configs)) {
  assertEqual(config.paths.onlineUsers, UNIFIED_PATHS.onlineUsers, `${name} uses unified onlineUsers path`);
  assertEqual(config.paths.takenNames, UNIFIED_PATHS.takenNames, `${name} uses unified takenNames path`);
  assertEqual(config.paths.rooms, UNIFIED_PATHS.rooms, `${name} uses unified rooms path`);
}

assertEqual(UNIFIED_PATHS.onlineUsers, 'online_users', 'unified online users path');
assertEqual(UNIFIED_PATHS.takenNames, 'taken_names', 'unified taken names path');
assertEqual(UNIFIED_PATHS.rooms, 'rooms', 'unified rooms path');

// Rooms are filtered by gamePrefix so each lobby only shows its own game.
assertEqual(roomBelongsToGame({ game: 'chess' }, 'chess'), true, 'chess room matches chess lobby');
assertEqual(roomBelongsToGame({ game: 'gomoku' }, 'chess'), false, 'gomoku room hidden from chess lobby');
assertEqual(roomBelongsToGame({ game: 'doudizhu' }, 'gomoku'), false, 'doudizhu room hidden from gomoku lobby');
assertEqual(roomBelongsToGame({ game: 'doudizhu' }, 'doudizhu'), true, 'doudizhu room matches doudizhu lobby');
// Legacy chess rooms under `rooms` had no discriminator; keep them visible to chess only.
assertEqual(roomBelongsToGame({ roomName: '對局桌 #001' }, 'chess'), true, 'legacy room defaults to chess');
assertEqual(roomBelongsToGame({ roomName: '對局桌 #001' }, 'gomoku'), false, 'legacy room not shown to gomoku');
assertEqual(roomBelongsToGame(null, 'chess'), false, 'missing room never matches');

// Database rules expose unified nodes and no fragmented per-game identity paths.
const rulesPath = path.join(process.cwd(), 'config', 'database.rules.json');
const rules = JSON.parse(fs.readFileSync(rulesPath, 'utf8')).rules;
assert(rules.rooms && rules.rooms.$roomId, 'unified rooms rules exist');
assert(rules.online_users && rules.online_users.$uid, 'unified online_users rules exist');
assert(rules.taken_names && rules.taken_names.$encodedName, 'unified taken_names rules exist');
for (const legacy of [
  'gomoku-rooms',
  'doudizhu-rooms',
  'chess_online_users',
  'gomoku_online_users',
  'doudizhu_online_users',
  'chess_taken_names',
  'gomoku_taken_names',
  'doudizhu_taken_names'
]) {
  assertEqual(rules[legacy], undefined, `legacy path ${legacy} removed from rules`);
}
const roomRules = rules.rooms.$roomId;
assert(roomRules.game && String(roomRules.game['.validate'] || '').includes('chess'), 'rooms require a valid game discriminator');
assert(String(roomRules.game['.validate'] || '').includes('gomoku'), 'game validator accepts gomoku');
assert(String(roomRules.game['.validate'] || '').includes('doudizhu'), 'game validator accepts doudizhu');

console.log('All online paths tests passed!');
