/**
 * The worker `emitNucleon` command (subatomic-expansion task 3.32, Req
 * 33.1–33.3) on the real vendored Wasm_Build, atom_builder with the layer
 * on at load: a thermal isotropic burst and a 20 MeV proton beam reply the
 * number spawned, appear in the particle block where they were emitted with
 * the kernel's energies, and are logged frame-stamped; every refusal is
 * named; and the logged session replayed by `qas_sim --commands` gives the
 * worker's particle rows bit for bit and its state hash (and the CLI
 * `--beam` option the same run).
 * **Validates: Requirements 33.1, 33.2, 33.3**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from './simCore.js';
import { BEAM_SPECTRA, beamReply, nucleonKind } from './simCoreBeamCmds.js';
import { PARTICLE_KINDS } from './simProtocol.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const BIN = fileURLToPath(new URL('../../wasm-kernel/target/release/qas_sim', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const bits = (/** @type {ArrayLike<number>} */ v) =>
  Array.from(new BigUint64Array(Float64Array.from(v).buffer));
const at = { x: 760, y: 780, z: 0 };
const THERMAL = { kind: 'neutron', ...at, dx: 0, dy: 0, dz: 0, spectrum: 'thermal', count: 4 };
const PROTON = { kind: 'proton', ...at, dx: 1, dy: 0, dz: 0, spectrum: 'mono', ke: 2e4, count: 1 };
const AMBE = { kind: 'n', x: 300, y: 600, z: 0, dx: 1, dy: 0.5, dz: 0, spectrum: 'ambe', count: 3 };

/** atom_builder on a fresh core; `ask` submits and returns the reply. */
function builder() {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: 'atom_builder', idBase: 700 });
  /** @param {object} m */
  const ask = (m) => {
    let r;
    core.submit(m, (v) => (r = v));
    return r;
  };
  return { core, ask };
}

test('names and codes follow the kernel', () => {
  assert.deepEqual(BEAM_SPECTRA, ['mono', 'thermal', 'ambe']);
  assert.deepEqual(['n', 'p', 'neutron', 'proton', 'alpha', 'muon'].map(nucleonKind), [4, 5, 4, 5, 3, -1]); // prettier-ignore
  assert.deepEqual([beamReply(3), beamReply(-4), beamReply(-5), beamReply(-9)], [3, 'badEnergy', 'layerOff', 'unknown']); // prettier-ignore
});

test('a burst spawns where it was emitted, with the kernel’s energies, and is logged', () => {
  const { ask } = builder();
  assert.deepEqual([ask({ type: 'emitNucleon', ...THERMAL }), ask({ type: 'emitNucleon', ...PROTON })], [4, 1]); // prettier-ignore
  const rows = [];
  const flat = ask({ type: 'particles' });
  for (let k = 0; k < flat.length; k += 6) rows.push(flat.slice(k, k + 6));
  assert.deepEqual(
    rows.map((r) => [r[0], PARTICLE_KINDS[r[1]], r[2], r[3], r[4]]),
    [...[0, 1, 2, 3].map((id) => [id, 'neutron', 760, 780, 0]), [4, 'proton', 760, 780, 0]],
  );
  const kt = 25.68e-6; // keV at the 298 K bath
  assert.ok(rows.slice(0, 4).every((r) => r[5] > 0 && r[5] < 30 * kt), `thermal: ${rows.map((r) => r[5])}`); // prettier-ignore
  assert.equal(new Set(rows.slice(0, 4).map((r) => r[5])).size, 4, 'each its own draw');
  assert.equal(rows[4][5], 2e4);
  const log = ask({ type: 'eventLog' }).filter((/** @type {any} */ e) => e.cmd.type === 'emitNucleon'); // prettier-ignore
  assert.deepEqual(
    log.map((/** @type {any} */ e) => [e.frame, e.cmd.count]),
    [
      [0, 4],
      [0, 1],
    ],
  );
});

test('every refusal is named and spawns nothing', () => {
  const { ask } = builder();
  const bad = [
    [{ ...PROTON, kind: 'alpha' }, 'badKind'],
    [{ ...PROTON, kind: 'muon' }, 'badKind'],
    [{ ...PROTON, x: NaN }, 'badPosition'],
    [{ ...PROTON, dy: Infinity }, 'badDirection'],
    [{ ...PROTON, ke: 0 }, 'badEnergy'],
    [{ ...THERMAL, spectrum: 'fast' }, 'badEnergy'],
    [{ ...THERMAL, count: -1 }, 'badCount'],
    [{ ...THERMAL, count: 1.5 }, 'badCount'],
    [{ ...THERMAL, count: 0 }, 0],
  ];
  assert.deepEqual(
    bad.map(([m]) => ask({ type: 'emitNucleon', ...m })),
    bad.map(([, r]) => r),
  );
  ask({ type: 'subatomic', on: false });
  assert.equal(ask({ type: 'emitNucleon', ...THERMAL }), 'layerOff');
  ask({ type: 'subatomic', on: true });
  assert.deepEqual(ask({ type: 'particles' }), []);
});

test('the logged session replays on the CLI bit for bit', { skip: !existsSync(BIN) }, () => {
  const { core, ask } = builder();
  const FRAMES = 12;
  const reads = [];
  for (let f = 0; f < FRAMES; f++) {
    if (f === 2) [THERMAL, PROTON].forEach((m) => ask({ type: 'emitNucleon', ...m }));
    if (f === 5) ask({ type: 'emitNucleon', ...AMBE });
    core.submit({ type: 'step', n: 1 });
    reads.push(ask({ type: 'particles' }));
  }
  const entries = ask({ type: 'eventLog' })
    .filter((/** @type {any} */ e) => e.cmd.type === 'emitNucleon')
    .map((/** @type {any} */ { frame, cmd: { atFrame, ...c } }) => ({ atFrame: frame, ...c }));
  const file = join(mkdtempSync(join(tmpdir(), 'qas-3.32-')), 'commands.json');
  writeFileSync(file, JSON.stringify(entries));
  const base = ['atom_builder', String(FRAMES), '--particles', '--no-timing', '--state-hash'];
  const cli = spawnSync(BIN, [...base, '--commands', file], { encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
  const p = cli.stderr.split('\n').filter((l) => l.startsWith('P\t'));
  const rows = p.map((l) => l.split('\t').slice(1)).map((c) => [Number(c[0]), Number(c[1]), PARTICLE_KINDS.indexOf(c[2]), ...c.slice(3).map(Number)]); // prettier-ignore
  const mine = reads.flatMap((r, k) => {
    const o = [];
    for (let i = 0; i < r.length; i += 6) o.push([k + 1, ...r.slice(i, i + 6)]);
    return o;
  });
  assert.ok(mine.length > 20, `${mine.length} rows`);
  assert.deepEqual(bits(rows.flat()), bits(mine.flat()));
  const hex = core.stateHash().toString(16).padStart(16, '0');
  assert.equal(cli.stderr.trim().split('\n').at(-1), `HASH\t${hex}`);
  // The `--beam` options run the same.
  const opts = [
    '2:n:thermal:760,780,0:0,0,0:4',
    '2:p:20000:760,780,0:1,0,0:1',
    '5:n:ambe:300,600,0:1,0.5,0:3',
  ];
  const beam = spawnSync(BIN, [...base, ...opts.flatMap((o) => ['--beam', o])], {
    encoding: 'utf8',
  });
  assert.equal(beam.stderr, cli.stderr);
});
