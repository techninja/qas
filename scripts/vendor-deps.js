#!/usr/bin/env node

/**
 * Copies third-party ES module sources into src/vendor/ so the browser
 * can load them directly via import map. Runs on `npm run setup`.
 * Applies local patches after copy.
 */

import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const VENDOR_DIR = resolve(ROOT, 'src/vendor');

/** @type {{ name: string, src: string }[]} */
const DEPS = [{ name: 'hybrids', src: 'node_modules/hybrids/src' }];

// Fetch Tailwind CDN bundle into vendor for local serving (no CDN in prod)
const twDest = resolve(VENDOR_DIR, 'tailwind');
const twFile = resolve(twDest, 'tailwind.js');
mkdirSync(twDest, { recursive: true });
if (!existsSync(twFile)) {
  const res = await fetch('https://cdn.tailwindcss.com/3.4.17');
  if (!res.ok) throw new Error(`Failed to fetch Tailwind: ${res.status}`);
  let twSrc = await res.text();
  twSrc = twSrc.replace(/console\.warn\("cdn\.tailwindcss[^)]+\)/, '/* cdn warning suppressed */');
  writeFileSync(twFile, twSrc);
  console.log('✓ Vendored: tailwind → src/vendor/tailwind/tailwind.js');
} else {
  console.log('✓ Tailwind already vendored, skipping fetch.');
}

mkdirSync(VENDOR_DIR, { recursive: true });

for (const dep of DEPS) {
  const src = resolve(ROOT, dep.src);
  const dest = resolve(VENDOR_DIR, dep.name);
  cpSync(src, dest, { recursive: true });
  console.log(`✓ Vendored: ${dep.name} → src/vendor/${dep.name}/`);
}

// Patch: fix router bootstrap URL rewrite (hybrids#router deep-link bug)
const routerPath = resolve(VENDOR_DIR, 'hybrids/router.js');
let routerSrc = readFileSync(routerPath, 'utf8');
const original = `    globalThis.history.replaceState([entry], "", options.url);`;
const patched = `    let nestedEntry = entry;
    while (nestedEntry.nested) nestedEntry = nestedEntry.nested;
    const entryConfig = getConfigById(nestedEntry.id);
    const bootstrapUrl = entryConfig && entryConfig.browserUrl
      ? entryConfig.url(nestedEntry.params, true)
      : options.url;

    globalThis.history.replaceState([entry], "", bootstrapUrl);`;

if (routerSrc.includes(original)) {
  routerSrc = routerSrc.replace(original, patched);
  writeFileSync(routerPath, routerSrc);
  console.log('✓ Patched: hybrids/router.js (bootstrap deep-link URL fix)');
} else if (!routerSrc.includes('bootstrapUrl')) {
  console.warn('⚠ Could not apply router patch — source changed upstream');
}
