/**
 * Particle_System on the Command_Channel and in the Snapshot
 * (subatomic-expansion task 3.5, Req 11.1, 11.3, 34.1) on the real vendored
 * wasm: the worker `particle` command spawns through `wasm_spawn_particle`
 * and replies the per-run id or the refusal; the Snapshot carries
 * `H.N_PARTICLES` records of `[id, kind, x, y, z, ke]` that decode to the
 * `get_particles` rows bit for bit (through a plain buffer and the triple
 * buffer); a full buffer drops and counts; a switch-off empties the block;
 * and the `particles` read equals the `qas_sim --particles` P lines.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from './simCore.js';
import { PARTICLE_RESULTS, particleReply } from './simCoreParticleCmds.js';
import { PARTICLE_F, PARTICLE_KINDS, PARTICLE_STRIDE, decodeSnapshot } from './simProtocol.js';
import { createTripleBuffer, tripleReader, tripleWriter } from './simProtocol.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const BIN = fileURLToPath(new URL('../../wasm-kernel/target/release/qas_sim', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const bits = (/** @type {ArrayLike<number>} */ v) =>
  Array.from(new BigUint64Array(Float64Array.from(v).buffer));
const NEUTRON = { kind: 'neutron', x: 400, y: 1000, z: 0, dx: 1, dy: 0, dz: 0, ke: 2.53e-5 };

/** A core with atom_builder (layer on at load) and the replies of `cmds`. */
function withSpawns(cmds) {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: 'atom_builder', idBase: 700 });
  const replies = [];
  for (const m of cmds) core.submit({ type: 'particle', ...m }, (v) => replies.push(v));
  return { core, replies };
}
/** The core's next snapshot, decoded from a plain buffer. */
function snap(core) {
  const { len, fill } = core.snapshot();
  const buf = new Float64Array(len);
  fill(buf);
  return decodeSnapshot(buf);
}

test('the reply names follow the kernel codes', () => {
  assert.deepEqual(PARTICLE_RESULTS.slice(5), ['layerOff', 'full']);
  assert.deepEqual(
    [particleReply(0), particleReply(17), particleReply(-3)],
    [0, 17, 'badDirection'],
  );
  assert.equal(PARTICLE_KINDS[PARTICLE_F.KIND + 3], 'neutron');
});

test('spawned particles round-trip through the Snapshot block, ascending id', () => {
  const alpha = { ...NEUTRON, kind: 'alpha', ke: 5000, dy: 0.5 };
  const photon = { ...NEUTRON, kind: 'photon', ke: 661.657 };
  const slow = { ...NEUTRON, kind: 'proton', ke: 1e-3, y: 200 };
  const bad = [
    { ...NEUTRON, kind: 'muon' },
    { ...NEUTRON, dx: 0 },
    { ...NEUTRON, ke: -1 },
  ];
  const { core, replies } = withSpawns([NEUTRON, alpha, photon, slow, ...bad]);
  assert.deepEqual(replies, [0, 1, 2, 3, 'badKind', 'badDirection', 'badEnergy']);
  // The medium off (task 3.27): nothing slows, so the α reaches its diagonal and the proton drifts.
  core.submit({ type: 'rangeScale', scale: 0 });
  const before = snap(core);
  assert.equal(before.nParticles, 4, 'spawned at the boundary, not yet moved');
  core.submit({ type: 'step', n: 1 });
  const s = snap(core);
  // The α (one box diagonal within the frame) and the photon (at the face) escaped.
  assert.equal(s.nParticles, 2);
  assert.equal(s.particles.length, 2 * PARTICLE_STRIDE);
  assert.deepEqual(bits(s.particles), bits(kernel.get_particles()));
  const ids = [0, PARTICLE_STRIDE].map((o) => s.particles[o + PARTICLE_F.ID]);
  const kinds = [0, PARTICLE_STRIDE].map((o) => PARTICLE_KINDS[s.particles[o + PARTICLE_F.KIND]]);
  assert.deepEqual(
    [ids, kinds],
    [
      [0, 3],
      ['neutron', 'proton'],
    ],
  );
  assert.equal(s.particles[PARTICLE_F.KE], 2.53e-5);
  assert.ok(
    s.particles[PARTICLE_F.X] > 400 && s.particles[PARTICLE_F.X] < 404,
    'a thermal neutron drifts 3.3 pm',
  );
  // The same snapshot through the SharedArrayBuffer triple buffer.
  const sab = createTripleBuffer(8192);
  const { len, fill } = core.snapshot();
  tripleWriter(sab).write(len, fill);
  const t = decodeSnapshot(tripleReader(sab).read());
  assert.deepEqual([t.nParticles, bits(t.particles)], [2, bits(s.particles)]);
  /** @type {any} */
  let row = null;
  core.submit({ type: 'ledger' }, (v) => (row = v));
  assert.ok(row[5] > 3e11, 'the α and the photon booked as escaped, rest energy included');
  // A switch-off empties the block and refuses spawns; the ids go on after a switch-on.
  core.submit({ type: 'subatomic', on: false });
  assert.deepEqual([snap(core).nParticles, snap(core).particles.length], [0, 0]);
  const later = [];
  core.submit({ type: 'particle', ...NEUTRON }, (v) => later.push(v));
  core.submit({ type: 'subatomic', on: true });
  core.submit({ type: 'particle', ...NEUTRON }, (v) => later.push(v));
  assert.deepEqual(later, ['layerOff', 4]);
  /** @type {string[]} */
  let logged = [];
  core.submit({ type: 'particles' }, () => {});
  core.submit({ type: 'eventLog' }, (v) => (logged = v.map((/** @type {any} */ e) => e.cmd.type)));
  assert.ok(logged.includes('particle') && !logged.includes('particles'), 'the read is not logged');
});

test('a full buffer drops and counts, and the run goes on', () => {
  const { core, replies } = withSpawns(Array.from({ length: 514 }, () => NEUTRON));
  assert.deepEqual(replies.slice(510), [510, 511, 'full', 'full']);
  core.submit({ type: 'step', n: 2 });
  /** @type {any} */
  let row = null;
  core.submit({ type: 'ledger' }, (v) => (row = v));
  assert.equal(row[15], 2, 'particle_overflow');
  const s = snap(core);
  assert.deepEqual([s.nParticles, s.frame, s.particles.length], [512, 2, 512 * PARTICLE_STRIDE]);
});

test(
  'the particles read equals the qas_sim --particles P lines bit for bit',
  { skip: !existsSync(BIN) },
  () => {
    const electron = { ...NEUTRON, kind: 'electron', ke: 1e-6, dy: 1 };
    const { core } = withSpawns([NEUTRON, electron]);
    core.submit({ type: 'rangeScale', scale: 0 }); // the medium off: the slow electron drifts (task 3.27)
    /** @type {number[]} */
    let read = [];
    core.submit({ type: 'step', n: 3 });
    core.submit({ type: 'particles' }, (v) => (read = v));
    const spec = (m) => `0:${m.kind}:${m.x},${m.y},${m.z}:${m.dx},${m.dy},${m.dz}:${m.ke}`;
    const args = ['atom_builder', '3', '--particles', '--no-timing', '--range-scale', '0', '--particle', spec(NEUTRON)]; // prettier-ignore
    const cli = spawnSync(BIN, [...args, '--particle', spec(electron)], { encoding: 'utf8' });
    assert.equal(cli.status, 0, cli.stderr);
    const p = cli.stderr.split('\n').filter((l) => l.startsWith('P\t3\t'));
    const rows = p.map((l) => l.split('\t').slice(2)).map((c) => [Number(c[0]), PARTICLE_KINDS.indexOf(c[1]), ...c.slice(2).map(Number)]); // prettier-ignore
    assert.equal(rows.length, 2, cli.stderr);
    assert.deepEqual(bits(rows.flat()), bits(read));
    assert.match(
      cli.stderr,
      /^\[particles\] spawned=2 dropped=0 escaped=0 live=2 segments=\d+ wraps=0 settled=0 no_slot=0$/m,
    );
  },
);
