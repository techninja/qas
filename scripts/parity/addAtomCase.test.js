/**
 * Property 6's fixed Z_Placement cases (subatomic-expansion task 13.3, Req
 * 41.8; the generated ones are in `experiments.test.js`, `addAtomArb.js`).
 * On atom_builder, which loads with the Subatomic_Layer on, ²⁹⁴Og is placed
 * by Z at frame 0 under a Decay_Clock of 10¹², so it α-decays within the run,
 * then a natural Xe⁺, a ²H⁺, a Na⁺ with N omitted (the `wasm_add_atom`
 * atom), and two refusals, H²⁺ (6 `neNegative`) and N⁻ (12
 * `unboundAnion`). On knallgas, with the layer off, the same Og stays Og.
 * The CLI, the raw Wasm_Build (run twice) and the Sim_Worker agree bit for
 * bit on the state hash, every composition row, Decay_Event and the other
 * Property 6 parts, and on the slots and codes of every placement.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { BIN, runCase } from './caseLegs.js';
import { wasmLeg } from './caseLegWasm.js';
import { legsCompMismatch } from './compareComp.js';
import { decodeRows } from './composition.js';
import { addReplyMismatch } from './addAtoms.js';
import { sceneAtoms } from './trapArb.js';
import { loadWasm } from '../validate/tests/parityWasm.js';

const w = existsSync(BIN) ? await loadWasm() : null;
const skip = !existsSync(BIN) ? 'qas_sim not built' : !w?.wasm_add_atom_z ? 'Wasm_Build without wasm_add_atom_z: run `node scripts/build-wasm.js`' : false; // prettier-ignore
const PARTS = 'comp events ledger decays interacts captures particles born tracks rays births'.split(' '); // prettier-ignore
const OG = { type: 'addAtom', protons: 118, neutrons: 176, x: 1700, y: 900, z: 0, atom: 0 };
const caseOf = (scene, frames, commands) => ({ scene, seed: null, preset: null, frames, autoTrigger: false, sparkAt: null, commands }); // prettier-ignore
const LAYER_ON = caseOf('atom_builder', 10, [
  { atFrame: 0, type: 'decayScale', scale: 1e12 },
  { atFrame: 0, ...OG },
  { atFrame: 1, type: 'addAtom', protons: 54, x: 300, y: 300, z: 30, charge: 1, atom: 1 },
  { atFrame: 2, type: 'addAtom', protons: 1, neutrons: 1, x: 1000, y: 150, z: 0, charge: 1, atom: 2 }, // prettier-ignore
  { atFrame: 2, type: 'addAtom', protons: 11, x: 200, y: 1000, z: 0, vx: 0.3, charge: 1, atom: 3 }, // prettier-ignore
  { atFrame: 3, type: 'addAtom', protons: 1, x: 10, y: 10, z: 0, charge: 2, atom: 4 },
  { atFrame: 3, type: 'addAtom', protons: 7, x: 20, y: 10, z: 0, charge: -1, atom: 5 },
]);
const LAYER_OFF = caseOf('knallgas', 4, [{ atFrame: 0, type: 'decayScale', scale: 1e12 }, { atFrame: 0, ...OG }]); // prettier-ignore

/** A leg's hex rows as numbers, worker rows by load index → kernel slot. */
const plain = (leg, slots = null) => ({
  ...Object.fromEntries(PARTS.map((p) => [p, decodeRows(leg[p] ?? [])])),
  comp: decodeRows(leg.comp).map((r) => (slots ? [slots[r[0]] ?? r[0], ...r.slice(1)] : r)),
});

/** The three legs and the Wasm_Build repeat of case `c`, checked bitwise; the CLI leg. */
async function agreed(c) {
  const { cli, wasm, worker } = await runCase(c);
  const again = await wasmLeg(c);
  for (const [name, leg] of Object.entries({
    Wasm_Build: wasm,
    Sim_Worker: worker,
    'Wasm_Build repeat': again,
  }))
    // prettier-ignore
    assert.equal(leg.hash, cli.hash, `${name} hash ≠ CLI`);
  const slots = sceneAtoms(w, c.scene).slots;
  const legs = { Wasm_Build: plain(wasm), 'Sim_Worker Snapshot': plain(worker, slots), 'Wasm_Build repeat': plain(again) }; // prettier-ignore
  assert.equal(legsCompMismatch(cli, legs), null);
  assert.equal(addReplyMismatch(c.commands, wasm.replies, worker.applied, cli.adds), null);
  assert.deepEqual(again.replies, wasm.replies);
  assert.deepEqual(worker.late, []);
  return { cli, n: slots.length };
}

test(
  'fixed Z_Placement case, layer on: ²⁹⁴Og decays on every leg',
  { skip, timeout: 120000 },
  async (t) => {
    // prettier-ignore
    const { cli, n } = await agreed(LAYER_ON);
    assert.deepEqual(cli.adds.map((r) => [r[0], r[5]]), [[0, 0], [1, 0], [2, 0], [2, 0], [3, 6], [3, 12]]); // prettier-ignore
    assert.equal(cli.adds[0][1], n, 'the Og takes the first free slot');
    const og = cli.comp.find((r) => r[0] === n);
    assert.ok(og && og[1] < 118, `the Og slot holds ${og}`);
    assert.ok(
      cli.decays.some((r) => r[2] === n && r[3] === 118),
      'a Decay_Event of the Og',
    ); // [frame, sub, slot, z0, …]
    const na = cli.comp.find((r) => r[0] === cli.adds[3][1]);
    assert.deepEqual(na?.slice(1, 5), [11, 12, 10, 1], 'Na⁺, natural ²³Na');
    t.diagnostic(`slots ≥ ${n} at frame 10: ${cli.comp.filter((r) => r[0] >= n).map((r) => r.join(' ')).join('; ')}; ${cli.decays.length} Decay_Events`); // prettier-ignore
  },
);

test(
  'fixed Z_Placement case, layer off: ²⁹⁴Og stays Og on every leg',
  { skip, timeout: 120000 },
  async () => {
    // prettier-ignore
    const { cli, n } = await agreed(LAYER_OFF);
    assert.deepEqual(cli.adds, [[0, n, 118, 176, 0, 0]]);
    assert.deepEqual(cli.comp.find((r) => r[0] === n)?.slice(1, 5), [118, 176, 118, 0]);
    assert.deepEqual(cli.decays, [], 'no decay with the layer off');
  },
);
