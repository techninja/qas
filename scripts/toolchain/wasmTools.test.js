/**
 * Node tests for the wasm build toolchain resolution with a PATH that lacks
 * the cargo bin directory.
 * Validates: Requirements 1.2, 1.3, 1.4
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, childEnv } from './probe.js';
import { missingBins, missingMessage, resolveWasmToolchain } from './wasmTools.js';

const SYSTEM_PATH = '/usr/bin:/bin';

/**
 * Temporary CARGO_HOME whose bin dir holds executable stubs for `bins`.
 * @param {string[]} bins
 */
function fakeCargoHome(bins) {
  const home = mkdtempSync(join(tmpdir(), 'qas-wasmtools-'));
  const bin = join(home, 'bin');
  mkdirSync(bin);
  for (const name of bins) {
    const file = join(bin, name);
    writeFileSync(file, '#!/bin/sh\nexit 0\n');
    chmodSync(file, 0o755);
  }
  return { home, bin };
}

test('resolves wasm-pack, cargo, rustc to absolute paths in $CARGO_HOME/bin when PATH lacks it', () => {
  const { home, bin } = fakeCargoHome(['wasm-pack', 'cargo', 'rustc']);
  try {
    const env = { PATH: SYSTEM_PATH, CARGO_HOME: home };
    const tools = resolveWasmToolchain(env);
    assert.equal(tools.wasmPack, join(bin, 'wasm-pack'));
    assert.equal(tools.cargo, join(bin, 'cargo'));
    assert.equal(tools.rustc, join(bin, 'rustc'));
    assert.deepEqual(tools.searched, [bin, '/usr/bin', '/bin']);
    assert.deepEqual(missingBins(tools), []);
    // Children (wasm-pack -> cargo -> rustc) see the cargo bin dir first.
    assert.equal(childEnv(env).PATH, `${bin}:${SYSTEM_PATH}`);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('a missing wasm-pack stub is reported with every searched dir and the install command', () => {
  const { home, bin } = fakeCargoHome(['cargo', 'rustc']);
  try {
    const tools = resolveWasmToolchain({ PATH: SYSTEM_PATH, CARGO_HOME: home });
    assert.equal(tools.wasmPack, null);
    assert.equal(tools.cargo, join(bin, 'cargo'));
    assert.deepEqual(missingBins(tools), ['wasm-pack']);
    const msg = missingMessage(tools);
    assert.match(msg, /not found: wasm-pack$/m);
    for (const dir of [bin, '/usr/bin', '/bin']) assert.ok(msg.includes(`  ${dir}\n`), dir);
    assert.match(msg, /npm run toolchain:install/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('build-wasm.js exits 1 with the message before spawning when wasm-pack is missing', () => {
  const { home, bin } = fakeCargoHome(['cargo', 'rustc']);
  try {
    const r = spawnSync(process.execPath, ['scripts/build-wasm.js'], {
      cwd: ROOT,
      env: { PATH: SYSTEM_PATH, CARGO_HOME: home, HOME: home },
      encoding: 'utf-8',
      shell: false,
    });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /not found: wasm-pack/);
    assert.ok(r.stderr.includes(bin), r.stderr);
    assert.match(r.stderr, /npm run toolchain:install/);
    assert.doesNotMatch(r.stdout, /Building wasm-kernel/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
