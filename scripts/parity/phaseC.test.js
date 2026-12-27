/** Focused CLI/Wasm/Sim_Worker parity for Phase C scene and photon command paths. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { BIN, runCase } from './caseLegs.js';
import { decodeRows } from './composition.js';
import { legsCompMismatch } from './compareComp.js';
import { particleReplyMismatch } from './particles.js';
import { LAB_EXPERIMENTS } from './experiments.js';

const canon = (p) => JSON.stringify(Object.fromEntries(Object.entries(p ?? {}).sort()));
const plain = (leg) => ({
  comp: decodeRows(leg.comp),
  events: decodeRows(leg.events),
  ledger: decodeRows(leg.ledger),
  decays: decodeRows(leg.decays),
  interacts: decodeRows(leg.interacts ?? []),
  captures: decodeRows(leg.captures ?? []),
  particles: decodeRows(leg.particles),
  tracks: decodeRows(leg.tracks ?? []),
  rays: decodeRows(leg.rays ?? []),
  births: decodeRows(leg.births ?? []),
  born: decodeRows(leg.born),
  photolysis: decodeRows(leg.photolysis ?? []),
});

async function matched(c) {
  const result = await runCase(c);
  const { cli, wasm, worker } = result;
  assert.equal(wasm.hash, cli.hash, 'Wasm_Build hash');
  assert.equal(worker.hash, cli.hash, 'Sim_Worker hash');
  assert.equal(canon(wasm.products), canon(cli.products), 'Wasm_Build products');
  assert.equal(canon(worker.products), canon(cli.products), 'Sim_Worker products');
  assert.equal(canon(worker.mirror), canon(worker.products), 'Snapshot mirror');
  assert.equal(worker.frame, c.frames, 'final mirrored frame');
  assert.equal(legsCompMismatch(cli, { Wasm_Build: plain(wasm), Sim_Worker: plain(worker) }), null);
  return result;
}

const skip = existsSync(BIN) ? false : 'qas_sim not built';

test(
  'Phase C scene flame_sodium has full three-leg emission parity',
  { skip, timeout: 180000 },
  async () => {
    assert.ok(
      LAB_EXPERIMENTS.some((e) => e.id === 'flame_sodium'),
      'scene missing from parity catalog',
    );
    const c = { scene: 'flame_sodium', seed: null, preset: null, frames: 180, autoTrigger: false, sparkAt: null, commands: [] }; // prettier-ignore
    const { cli } = await matched(c);
    assert.ok(
      cli.births.some((r) => r[2] === 0),
      'the focused window emitted no photons',
    );
    assert.ok(cli.rays.length > 0, 'the focused window produced no Photon_Rays');
  },
);

test(
  'emitPhoton Compton interaction has full three-leg command parity',
  { skip, timeout: 120000 },
  async () => {
    const command = { atFrame: 0, type: 'emitPhoton', x: 900, y: 430, z: 0, dx: 1, dy: 0, dz: 0, wavelength: 1239.8419843320026 / 100000 }; // prettier-ignore
    const c = { scene: 'atom_builder', seed: 54200, preset: null, frames: 3, autoTrigger: false, sparkAt: null, commands: [command] }; // prettier-ignore
    const { cli, wasm, worker } = await matched(c);
    assert.equal(
      particleReplyMismatch(c.commands, wasm.replies, worker.applied, cli.particleRefusals),
      null,
    );
    assert.ok(
      cli.interacts.some((r) => r[1] === 6),
      'expected a Compton event',
    );
    assert.ok(
      cli.rays.some((r) => (r[8] & 4) !== 0),
      'expected one scattered Photon_Ray',
    );
  },
);
