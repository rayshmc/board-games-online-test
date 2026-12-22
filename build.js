// Build script for boardgamesonline
// Bundles index.html + all CSS + all JS (via esbuild) into a single
// self-contained dist/index.html for Google Apps Script deployment via clasp.
// Run: node build.js

import fs from 'fs';
import path from 'path';
import { build } from 'esbuild';

const ROOT = path.resolve('.');
const CSS_DIR = path.join(ROOT, 'css');
const TEMPLATE = path.join(ROOT, 'index.html');
const DIST_DIR = path.join(ROOT, 'build');
const ENTRY_JS = path.join(ROOT, 'main.js');
const GAS_DIR = path.join(ROOT, 'gas-source');

// CSS import order (must match style.css @import order and responsive-modern.css)
const CSS_FILES = [
  'base.css',
  'game.css',
  'online.css',
  'chat.css',
  'mobile.css',
  'record.css',
  'gomoku.css',
  'doudizhu.css',
  'responsive-modern.css'
];

// Read all CSS files and concatenate in order
function buildCSS() {
  let css = '';
  for (const file of CSS_FILES) {
    const filePath = path.join(CSS_DIR, file);
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf8');
      css += `/* ========================================================================
   css/${file}
   ======================================================================== */
`;
      css += content + '\n\n';
    } else {
      console.warn(`CSS file not found: ${file}`);
    }
  }
  return css;
}

// Banner for the bundled IIFE (Firebase is bundled in, not external)
const BANNER = `/* eslint-disable no-var */
var firebase = firebase || {};
`;

// Run TypeScript type checking on JS files (checkJs mode)
async function checkTypes() {
  if (process.env.SKIP_TYPE_CHECK) {
    console.log('⚠ Skipping TypeScript type check (SKIP_TYPE_CHECK set)');
    return;
  }
  console.log('🔍 Running TypeScript type check...');
  const { spawnSync } = await import('child_process');
  const result = spawnSync('pnpm', ['tsc', '--noEmit'], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: true
  });
  if (result.status !== 0) {
    throw new Error('TypeScript type checking failed');
  }
  console.log('✓ TypeScript type check passed');
}

// Bundle all JS (main.js + Firebase + transitive ES module imports) into one
// self-contained IIFE script. Firebase is bundled in (not externalized) so there
// are no dynamic import() calls — this makes the bundle compatible with Google
// Apps Script's V8 sandbox, which does not support ES modules or dynamic imports.
async function bundleJS(minify = false) {
  const result = await build({
    entryPoints: [ENTRY_JS],
    bundle: true,
    format: 'iife',
    target: ['es2020'],
    minify: minify,
    sourcemap: false,
    write: false,
    banner: { js: BANNER },
    logLevel: 'info',
  });
  return result.outputFiles[0].text;
}

async function main() {
  console.log('🔨 Building boardgamesonline...\n');

  // 0. TypeScript type check
  await checkTypes();

  // 1. Build CSS (concatenated)
  const css = buildCSS();
  console.log(`✓ CSS concatenated (${(Buffer.byteLength(css) / 1024).toFixed(1)} KB)`);

  // 2. Bundle all JS into a single IIFE script (Firebase bundled in)
  // minify: true for production builds (smaller bundle, dead code elimination)
  const bundleJs = await bundleJS(true);
  console.log(`✓ JS bundled (${(Buffer.byteLength(bundleJs) / 1024).toFixed(1)} KB)`);

  // 3. Read the index.html template
  let html = fs.readFileSync(TEMPLATE, 'utf8');

  // 4. Inject database URL into meta tag if provided
  const databaseUrl = (process.env.FIREBASE_DATABASE_URL || '').trim();
  const escapeAttr = (value) => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  
  if (databaseUrl) {
    html = html.replace(
      /(<meta\s+name=["']firebase-database-url["']\s+content=["'])[^"']*(["'])/i,
      `$1${escapeAttr(databaseUrl)}$2`
    );
    console.log('✓ Firebase database URL configured from FIREBASE_DATABASE_URL');
  } else {
    console.log('ℹ Firebase database URL using host default');
  }

  // 5. Remove the import map script tag — Firebase is bundled into the JS bundle,
  //    so bare imports are resolved by esbuild at build time. No import map needed.
  html = html.replace(
    /<!-- Import map for local dev.*?<\/script>\s*/s,
    ''
  );

  // 6. Inline CSS into a <style> tag (replaces the external stylesheet link)
  html = html.replace(
    /<link\s+[^>]*href=["']style\.css["'][^>]*>/gi,
    `<style>\n${css}\n</style>`
  );

  // 7. Inline the JS bundle into a <script> tag (replaces the external script src)
  html = html.replace(
    /<script\s+type=["']module["']\s+src=["']main\.js["'][\s\S]*?<\/script>/gi,
    `<script>\n${bundleJs}\n</script>`
  );

  // 8. Create dist directory and write single self-contained index.html
  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  fs.mkdirSync(DIST_DIR, { recursive: true });

  fs.writeFileSync(path.join(DIST_DIR, 'index.html'), html, 'utf8');
  console.log(`✓ Generated build/index.html (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB, self-contained)`);

  // 9. Copy Apps Script server files from gas/ into dist/ for clasp push.
  const gasFiles = ['Code.gs', 'appsscript.json'];
  for (const file of gasFiles) {
    const src = path.join(GAS_DIR, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(DIST_DIR, file));
      console.log(`✓ Copied ${file} to build/`);
    } else {
      console.warn(`⚠ ${file} not found in gas/, skipping`);
    }
  }

  console.log('\n✅ Build complete!');
  console.log('\nNext steps:');
  console.log('  GitHub Pages: upload build/index.html');
  console.log('  GAS:          1. clasp login   (first time only)');
  console.log('                2. clasp create  (first time only, or use existing project ID)');
  console.log('                3. clasp push -f');
  console.log('                4. clasp deploy --deploymentId <id>');
}

main().catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);
});
