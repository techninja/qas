/**
 * UI-path parity: runs `knallgas.js` (the real browser modules on the vendored
 * wasm) in Spark-button mode for 300 frames and asserts the kernel state hash
 * equals `qas_sim` at every checked frame.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const HARNESS = fileURLToPath(new URL('./knallgas.js', import.meta.url));
const BIN = fileURLToPath(new URL('../../wasm-kernel/target/release/qas_sim', import.meta.url));
const skip =
  !existsSync(BIN) && 'qas_sim not built (cargo build --release --features cli --bin qas_sim)';
test(
  'knallgas --button: browser modules match the CLI bitwise for 300 frames',
  { skip, timeout: 120000 },
  () => {
    const r = spawnSync(process.execPath, [HARNESS, 'knallgas', '300', '--button'], {
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /knallgas: PARITY/);
    assert.doesNotMatch(r.stdout, /MISMATCH/);
  },
);
// T24 browser path (Req 12.7, 12.8): final molecule products of the real
// browser modules equal `qas_sim --molecules` for knallgas seed +0, 3000 frames
// after the spark (frames 3010, spark at 10). Equality, not water formation:
// T24 itself is a Target_Test expected to fail today (H2O = 0).
test(
  'knallgas --molecules: browser-path H2O count equals the CLI for seed +0',
  { skip, timeout: 180000 },
  () => {
    const r = spawnSync(
      process.execPath,
      [HARNESS, 'knallgas', '3010', '--button', '--molecules'],
      { encoding: 'utf8' },
    );
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const p = r.stdout.match(/PRODUCTS browser=(\{.*?\}) cli=(\{.*?\})/);
    assert.ok(p, r.stdout);
    assert.deepEqual(JSON.parse(p[1]), JSON.parse(p[2]));
    const h = r.stdout.match(/H2O browser=(\d+) cli=(\d+)/);
    assert.ok(h, r.stdout);
    assert.equal(h[1], h[2]);
  },
);
