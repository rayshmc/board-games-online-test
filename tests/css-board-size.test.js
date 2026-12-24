// tests/css-board-size.test.js
// Regression tests for single-source-of-truth board sizing tokens.

import fs from 'fs';
import path from 'path';

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

console.log('Running CSS board size tests...');

const css = fs.readFileSync(
  path.join(process.cwd(), 'css', 'responsive-modern.css'),
  'utf8'
);

const boardSizeDeclarations = css.match(/--board-size\s*:/g) || [];
assert(
  boardSizeDeclarations.length === 1,
  `--board-size must be declared exactly once (found ${boardSizeDeclarations.length})`
);

assert(
  /--viewport-height\s*:\s*100vh\s*;/.test(css),
  'viewport height fallback (100vh) token exists'
);
assert(
  /@supports\s*\(height:\s*100dvh\)\s*\{[\s\S]*?--viewport-height\s*:\s*100dvh\s*;/.test(css),
  'dynamic viewport height overrides the viewport-height token'
);
assert(
  /--board-size\s*:\s*clamp\([^;]*var\(--viewport-height\)/.test(css),
  '--board-size derives from the single viewport-height token'
);
assert(
  !/--board-size\s*:[^;]*100d?vh/.test(css),
  '--board-size does not duplicate vh/dvh calculations'
);

// Breakpoints should adjust tokens, not redeclare --board-size.
const mediaBoardSize = css.match(/@media[^{]*\{[\s\S]*?--board-size\s*:/g) || [];
assert(
  mediaBoardSize.length === 0,
  'media breakpoints must not redeclare --board-size'
);
assert(
  (css.match(/--board-min\s*:/g) || []).length >= 4,
  'breakpoints tune the board-min token'
);
assert(
  (css.match(/--board-vmin\s*:/g) || []).length >= 4,
  'breakpoints tune the board-vmin token'
);

// Online board size (90% of board-size) is shared via one token.
assert(
  /--online-board-size\s*:\s*calc\(var\(--board-size\)\s*\*\s*0\.9\)\s*;/.test(css),
  'online board size token derives from --board-size'
);
const rawOnlineCalcs = css.match(/calc\(var\(--board-size\)\s*\*\s*0\.9\)/g) || [];
assert(
  rawOnlineCalcs.length === 1,
  `online board calc should only appear in its token (found ${rawOnlineCalcs.length})`
);

console.log('All CSS board size tests passed!');
