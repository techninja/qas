/**
 * The worker `sceneBeam` command, the Scene_Beam_Switch (subatomic-expansion
 * task 15.5, Req 52.1, 52.2; design Component 28, D30), on the real vendored
 * Wasm_Build: on neutron_activation a stamped switch off stops the beam's
 * neutrons from the next boundary and a switch on restarts them; the reply
 * says whether the scene has a beam (knallgas has none); a load turns the
 * beam on again; the log holds each switch frame-stamped in the
 * Commands_File spelling (`simCoreLogForms.js`), and the log's entries
 * replay on `qas_sim --commands` with the worker's hash and neutrons.
 * **Validates: Requirements 52.1, 52.2, 52.3**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from './simCore.js';
import { LOG_FORMS, sceneBeamEntries, sceneBeamEntry } from './simCoreLogForms.js';
import { BIRTH_STRIDE } from './simProtocolTracks.js';
import { PARTICLE_KINDS } from './simProtocolLayout.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const BIN = fileURLToPath(new URL('../../wasm-kernel/target/release/qas_sim', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const hex = (/** @type {bigint} */ h) => h.toString(16).padStart(16, '0');
const NEUTRON = PARTICLE_KINDS.indexOf('neutron');

/** `scene` on a fresh core; `ask` submits and returns the reply. */
function loaded(/** @type {string} */ scene) {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: scene, idBase: 1 });
  const ask = (/** @type {object} */ m) => {
    /** @type {any} */
    let r;
    core.submit(m, (v) => (r = v));
    return r;
  };
  return { core, ask };
}

/** Step `n` frames; the frames at whose end a neutron was born. */
function neutronFrames(/** @type {any} */ core, /** @type {number} */ n) {
  const frames = [];
  for (let k = 0; k < n; k++) {
    core.stepOnce();
    const b = kernel.get_particle_births();
    for (let i = 0; i < b.length; i += BIRTH_STRIDE)
      if (b[i + 1] === NEUTRON) frames.push(core.st.frame);
  }
  return frames;
}

test('the log form is the Commands_File entry with a boolean on', () => {
  assert.equal(LOG_FORMS.sceneBeam, sceneBeamEntry);
  assert.deepEqual(sceneBeamEntry({ type: 'sceneBeam', on: 0, seq: 3, atFrame: 9 }), {
    atFrame: 9,
    type: 'sceneBeam',
    on: false,
  });
  assert.deepEqual(sceneBeamEntry({ type: 'sceneBeam', on: true }), { type: 'sceneBeam', on: true }); // prettier-ignore
});

test('a stamped switch stops and restarts the scene beam, is logged and replays on the CLI', () => {
  const { core, ask } = loaded('neutron_activation');
  /** @type {[number, any][]} */
  const replies = [];
  const send = (/** @type {object} */ m) => core.submit(m, (v) => replies.push([core.st.frame, v]));
  send({ type: 'sceneBeam', on: false, atFrame: 1 });
  send({ type: 'sceneBeam', on: true, atFrame: 100 });
  const frames = neutronFrames(core, 140);
  // Bursts at frames 0, 45, 90 and 135 without the switch; 90 falls while it is off.
  assert.deepEqual(frames, [1, 136]);
  assert.deepEqual(replies, [
    [1, { on: false, beam: true }],
    [100, { on: true, beam: true }],
  ]);
  const entries = sceneBeamEntries(ask({ type: 'eventLog' }));
  assert.deepEqual(entries, [
    { atFrame: 1, type: 'sceneBeam', on: false },
    { atFrame: 100, type: 'sceneBeam', on: true },
  ]);
  const hash = hex(core.stateHash());
  if (!existsSync(BIN)) return;
  const file = join(mkdtempSync(join(tmpdir(), 'qas-15.5-')), 'commands.json');
  writeFileSync(file, JSON.stringify(entries));
  const argv = ['neutron_activation', '140', '--commands', file, '--births', '--no-timing', '--state-hash']; // prettier-ignore
  const r = spawnSync(BIN, argv, { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stderr.trim().split('\n');
  assert.equal(lines.at(-1), `HASH\t${hash}`, 'CLI vs worker');
  assert.deepEqual(
    lines.filter((l) => l.startsWith('[beam]')),
    ['[beam] frame=1 on=false', '[beam] frame=100 on=true'],
  );
  const pb = lines.filter((l) => l.startsWith('PB\t') && l.split('\t')[3] === 'neutron');
  assert.deepEqual(pb.map((l) => Number(l.split('\t')[1])), frames); // prettier-ignore
});

test('a scene without a beam takes the switch; a load turns the beam on again', () => {
  const k = loaded('knallgas');
  assert.deepEqual(k.ask({ type: 'sceneBeam', on: false }), { on: false, beam: false });
  const { core, ask } = loaded('neutron_activation');
  assert.deepEqual(ask({ type: 'sceneBeam', on: 0 }), { on: false, beam: true });
  ask({ type: 'loadScene', id: 'neutron_activation', idBase: 1 });
  assert.deepEqual(neutronFrames(core, 50), [1, 46], 'on from the load');
});
