/**
 * Neutron capture on the Sim_Worker core (subatomic-expansion task 3.23,
 * Req 31.4, 31.5, 31.7) on the real vendored wasm: `crossSectionScale` sets
 * the Cross_Section_Scale, a thermal neutron spawned at atom_builder's lone
 * ¹H is captured at the first boundary, the `captureLog` read returns its
 * Capture_Event bit for bit as the CLI's NC line (`qas_sim
 * --cross-section-scale`), `captureInfo` names the scale, the count, the
 * Capture_Table row and the last capture, and the reads are not logged.
 * Task 3.24: a 20 MeV proton through the Cl⁻ is captured the same way, and
 * the kernel's Coulomb barrier equals the page formula for Z 1–118.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from '#sim/simCore.js';
import { CAPTURE_STRIDE, CAPTURE_FLAGS } from '#sim/simCoreCaptureCmds.js';
import { PARTICLE_KINDS } from '#sim/simProtocolLayout.js';
import { coulombBarrierMeV } from '#sim/inspectorCompWhy.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const BIN = fileURLToPath(new URL('../../wasm-kernel/target/release/qas_sim', import.meta.url));
const N = { kind: 'neutron', x: 999.8, y: 377.2, z: -0.4, dx: 1, dy: 0, dz: 0, ke: 2.53e-5 };
const P = { kind: 'proton', x: 838.08, y: 780, z: -150, dx: 0, dy: 0, dz: 1, ke: 2e4 };
/** The rows of the CLI's NC lines (the kind by name). @param {string} err */
const cliCaptures = (err) =>
  err
    .split('\n')
    .filter((l) => l.startsWith('NC\t'))
    .map((l) => l.split('\t').slice(1))
    .map((c) => [
      Number(c[0]),
      Number(c[1]),
      PARTICLE_KINDS.indexOf(c[2]),
      ...c.slice(3).map(Number),
    ]);
const bits = (r) =>
  Array.from(new Float64Array(r), (x) => new BigUint64Array(new Float64Array([x]).buffer)[0]);

/** The reply of one command. */
function ask(core, cmd) {
  /** @type {any} */
  let v;
  core.submit(cmd, (r) => (v = r));
  return v;
}

test('a thermal neutron at the lone ¹H is captured and read as the CLI prints it', () => {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: 'atom_builder', idBase: 100 });
  assert.deepEqual(ask(core, { type: 'crossSectionScale', scale: -1 }), { ok: false, scale: 1 });
  assert.deepEqual(ask(core, { type: 'crossSectionScale', scale: 1e12 }), { ok: true, scale: 1e12 });
  assert.equal(ask(core, { type: 'particle', ...N }), 0);
  const { barrierKev, ...before } = ask(core, { type: 'captureInfo', id: 102, z: 1, n: 0 });
  assert.deepEqual(before, { scale: 1e12, captured: 0, protons: 0, row: { sigma: 0.3326, channel: 'ng', limit: false }, last: null }); // prettier-ignore
  assert.ok(Math.abs(barrierKev - 600) < 1e-9, `p + ¹H barrier ${barrierKev} keV`);
  core.submit({ type: 'step', n: 1 });
  const r = ask(core, { type: 'captureLog' });
  assert.equal(r.length, CAPTURE_STRIDE);
  // ¹H in slot 2 → ²H, S_n 2224.566 keV, one photon (id 1) of 2223.25 keV, capped, scaled.
  assert.deepEqual(r.slice(0, 8), [0, 0, 4, 2, 1, 0, 1, 1]);
  assert.ok(Math.abs(r[12] - 2224.566) < 2e-3 && r[14] === 1 && r[15] === 1, `${r}`);
  assert.ok(Math.abs(r[16] - 2223.25) < 0.02, `E_γ ${r[16]}`);
  assert.equal(r[21], CAPTURE_FLAGS.CAPPED | CAPTURE_FLAGS.SCALED);
  const info = ask(core, { type: 'captureInfo', id: 102, z: 1, n: 1 });
  assert.deepEqual([info.captured, info.row.sigma, info.last.here, info.last.e1_kev], [1, 0.000519, true, r[16]]);
  assert.equal(ask(core, { type: 'captureInfo', id: 103, z: 1, n: 1 }).last.here, false, 'another atom');
  assert.equal(ask(core, { type: 'captureInfo', z: 53, n: 75 }).row, null, '¹²⁸I has no row');
  assert.deepEqual(ask(core, { type: 'captureInfo', z: 5, n: 5 }).row, { sigma: 3835, channel: 'na', limit: false });
  /** @type {string[]} */
  let logged = [];
  core.submit({ type: 'eventLog' }, (v) => (logged = v.map((/** @type {any} */ e) => e.cmd.type)));
  assert.ok(!logged.includes('captureLog') && !logged.includes('captureInfo'), 'reads are not logged');
  assert.ok(logged.includes('crossSectionScale'));
  if (!existsSync(BIN)) return;
  const p = `0:neutron:${N.x},${N.y},${N.z}:1,0,0:${N.ke}`;
  const args = ['atom_builder', '1', '--events', '--no-timing', '--cross-section-scale', '1e12', '--particle', p];
  const cli = spawnSync(BIN, args, { encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
  const nc = cliCaptures(cli.stderr);
  assert.equal(nc.length, 1, cli.stderr);
  assert.deepEqual(bits(nc[0]), bits(r));
  assert.match(cli.stderr, /^\[capture\] xs_scale=1e12 captured=1 encounters=1 /m);
}); // prettier-ignore

test('a 20 MeV proton through the Cl⁻ is captured above its barrier, as the CLI prints it (task 3.24)', () => {
  // The kernel's barrier is the page's (the ±p tooltip and the Inspector line), Z 1–118.
  for (let z = 1; z <= 118; z += 1)
    for (const a of [z, 2 * z + 1, 3 * z]) {
      const k = kernel.wasm_coulomb_barrier_kev(z, a);
      assert.ok(Math.abs(k / (coulombBarrierMeV(z, a) * 1e3) - 1) < 1e-12, `(${z}, ${a}): ${k}`);
    }
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: 'atom_builder', idBase: 100 });
  ask(core, { type: 'crossSectionScale', scale: 1e12 });
  assert.equal(ask(core, { type: 'particle', ...P }), 0);
  core.submit({ type: 'step', n: 1 });
  const r = ask(core, { type: 'captureLog' });
  // ³⁵Cl⁻ in slot 6 → ³⁶Ar, kind 5, S_p 8506.98 keV, E_cm above the 4776 keV barrier.
  assert.deepEqual(r.slice(0, 8), [0, 0, 5, 6, 17, 18, 18, 18]);
  assert.ok(Math.abs(r[12] - 8506.98) < 0.01 && r[9] / 1e3 > 4776.32, `${r}`);
  const info = ask(core, { type: 'captureInfo', id: 106, z: 18, n: 18 });
  assert.deepEqual([info.captured, info.protons, info.last.kind, info.last.here], [1, 1, 5, true]);
  assert.ok(Math.abs(info.barrierKev / (coulombBarrierMeV(18, 36) * 1e3) - 1) < 1e-12);
  if (!existsSync(BIN)) return;
  const p = `0:proton:${P.x},${P.y},${P.z}:0,0,1:${P.ke}`;
  const args = ['atom_builder', '1', '--events', '--no-timing', '--cross-section-scale', '1e12', '--particle', p];
  const cli = spawnSync(BIN, args, { encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
  const nc = cliCaptures(cli.stderr);
  assert.equal(nc.length, 1, cli.stderr);
  assert.deepEqual(bits(nc[0]), bits(r));
  assert.match(cli.stderr, /^\[capture\] xs_scale=1e12 captured=1 .* protons=1 below_barrier=0$/m);
}); // prettier-ignore
