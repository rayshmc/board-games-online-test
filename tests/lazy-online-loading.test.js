// tests/lazy-online-loading.test.js
// Regression guards that local game entry points don't eagerly import online code.

import fs from 'fs';
import path from 'path';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

console.log('Running lazy online loading tests...');

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

// Local game barrels must not statically re-export online controllers/lobbies.
for (const game of ['chinese-chess', 'gomoku', 'doudizhu']) {
  const source = read(`${game}/game.js`);
  assert(!/online-game-controller/.test(source), `${game}/game.js must not re-export online controller`);
  assert(!/from\s+['"]\.\/online\.js['"]/.test(source), `${game}/game.js must not re-export online lobby`);
}

// Online lobby wrappers must not import the local game barrel (which would
// pull online controllers back in through a cycle).
{
  const source = read('gomoku/online.js');
  assert(!/from\s+['"]\.\/game\.js['"]/.test(source), 'gomoku/online.js should import from game-controller directly');
  assert(/from\s+['"]\.\/game-controller\.js['"]/.test(source), 'gomoku/online.js imports showToast locally');
}

// main.js must not statically import Firebase initialization; online modules
// bring it in on their first dynamic import.
{
  const source = read('main.js');
  assert(!/^\s*import\s+['"]\.\/shared\/firebase-init\.js['"]/m.test(source),
    'main.js must not eagerly import firebase-init.js');
  assert(/import\('\.\/chinese-chess\/online-game-controller\.js'\)/.test(source),
    'chess online controller uses dynamic import');
  assert(/import\('\.\/gomoku\/online-game-controller\.js'\)/.test(source),
    'gomoku online controller uses dynamic import');
  assert(/import\('\.\/doudizhu\/online-game-controller\.js'\)/.test(source),
    'doudizhu online controller uses dynamic import');
  assert(!/import\(`\.\/\$\{currentOnlineGame\}\/online-config\.js`\)/.test(source),
    'online config path must not assume the game id equals its folder name');
  for (const rel of ['chinese-chess/online-config.js', 'gomoku/online-config.js', 'doudizhu/online-config.js']) {
    assert(source.includes(`./${rel}`), `main.js maps cleanup to ./${rel}`);
    assert(fs.existsSync(path.join(root, rel)), `${rel} exists`);
  }
  assert(/import\('\.\/chinese-chess\/online\.js'\)/.test(source), 'chess lobby uses dynamic import');
  assert(/import\('\.\/gomoku\/online\.js'\)/.test(source), 'gomoku lobby uses dynamic import');
  assert(/import\('\.\/doudizhu\/online\.js'\)/.test(source), 'doudizhu lobby uses dynamic import');
}

// Local barrels still export their local entry points.
{
  const chess = await import('../chinese-chess/game.js');
  assert(typeof chess.initChessGame === 'function', 'chess local entry still exported');
  assert(!('initOnlineChessGame' in chess), 'chess barrel no longer eagerly exports online controller');

  const gomoku = await import('../gomoku/game.js');
  assert(typeof gomoku.initGomokuGame === 'function', 'gomoku local entry still exported');
  assert(!('initOnlineGomokuGame' in gomoku), 'gomoku barrel no longer eagerly exports online controller');

  const doudizhu = await import('../doudizhu/game.js');
  assert(typeof doudizhu.initDouDizhuGame === 'function', 'doudizhu local entry still exported');
  assert(!('initOnlineDouDizhuGame' in doudizhu), 'doudizhu barrel no longer eagerly exports online controller');
}

console.log('All lazy online loading tests passed!');
