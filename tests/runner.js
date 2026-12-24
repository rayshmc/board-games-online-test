// Test runner for boardgamesonline
// Runs all *.test.js files in this directory

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Load setup first
import './setup.js';

async function runTests() {
  const __filename = fileURLToPath(import.meta.url);
  const testDir = path.dirname(__filename);
  const files = fs.readdirSync(testDir)
    .filter(f => f.endsWith('.test.js'))
    .sort();

  if (files.length === 0) {
    console.log('No test files found');
    process.exit(0);
  }

  let passed = 0;
  let failed = 0;

  for (const file of files) {
    try {
      await import(`file://${path.resolve(testDir, file)}`);
      console.log(`PASS: ${file}`);
      passed++;
    } catch (err) {
      console.error(`FAIL: ${file}`);
      console.error(err);
      failed++;
    }
  }

  console.log(`\n--- Results: ${passed} passed, ${failed} failed ---`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Test runner error:', err);
  process.exit(1);
});
