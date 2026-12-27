/**
 * Property 6's fixed Scene_Beam_Switch case (subatomic-expansion task 15.5,
 * Req 52.1–52.3, 52.6; the generated switches are in `experiments.test.js`,
 * `sceneBeams.js`). On neutron_activation the beam stops after frame 1, the
 * Spark fires its one burst at frame 60 while it is stopped, and the beam
 * restarts at frame 100, so every leg's neutrons are born at frames 1, 61
 * and 136 (1, 46, 91 and 136 without the switch). The CLI, the raw
 * Wasm_Build (run twice) and the Sim_Worker agree bit for bit on the state
 * hash and every Property 6 part, and on the switch replies and `[beam]` lines.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { BIN, runCase } from './caseLegs.js';
import { wasmLeg } from './caseLegWasm.js';
import { legsCompMismatch } from './compareComp.js';
import { decodeRows } from './composition.js';
import { sceneBeamReplyMismatch } from './sceneBeams.js';
import { sceneAtoms } from './trapArb.js';
import { loadWasm } from '../validate/tests/parityWasm.js';

const w = existsSync(BIN) ? await loadWasm() : null;
const skip = !existsSync(BIN) ? 'qas_sim not built' : !w?.wasm_scene_beam ? 'Wasm_Build without wasm_scene_beam: run `node scripts/build-wasm.js`' : false; // prettier-ignore
const PARTS = 'comp events ledger decays interacts captures particles born tracks rays births'.split(' '); // prettier-ignore
const STOPPED = Object.freeze({
  ...{ scene: 'neutron_activation', seed: null, preset: null, frames: 140, autoTrigger: false, sparkAt: null }, // prettier-ignore
  commands: [
    { atFrame: 1, type: 'sceneBeam', on: false },
    { atFrame: 60, type: 'spark' },
    { atFrame: 100, type: 'sceneBeam', on: true },
  ],
});

/** A leg's hex rows as numbers, worker rows by load index → kernel slot. */
const plain = (leg, slots = null) => ({
  ...Object.fromEntries(PARTS.map((p) => [p, decodeRows(leg[p] ?? [])])),
  comp: decodeRows(leg.comp).map((r) => (slots ? [slots[r[0]] ?? r[0], ...r.slice(1)] : r)),
});

test(
  'fixed Scene_Beam_Switch case: the beam stops and restarts on every leg',
  { skip, timeout: 120000 },
  async (t) => {
    const c = STOPPED;
    const { cli, wasm, worker } = await runCase(c);
    const again = await wasmLeg(c);
    for (const [name, leg] of [['Wasm_Build', wasm], ['Sim_Worker', worker], ['Wasm_Build repeat', again]]) assert.equal(leg.hash, cli.hash, `${name} hash ≠ CLI`); // prettier-ignore
    const slots = sceneAtoms(w, c.scene).slots;
    const legs = { Wasm_Build: plain(wasm), 'Sim_Worker Snapshot': plain(worker, slots), 'Wasm_Build repeat': plain(again) }; // prettier-ignore
    assert.equal(legsCompMismatch(cli, legs), null);
    assert.equal(sceneBeamReplyMismatch(c.commands, wasm.replies, worker.applied, cli.sceneBeams, true), null); // prettier-ignore
    assert.deepEqual([again.replies, worker.late], [wasm.replies, []]);
    const neutrons = cli.births.filter((r) => r[2] === 4).map((r) => r[0]); // [frame, id, kind, …]
    assert.deepEqual(neutrons, [1, 61, 136], 'the neutrons born');
    t.diagnostic(`neutrons born at ${neutrons.join(', ')}; ${cli.births.length} births, ${cli.decays.length} decays, ${cli.captures.length} captures; [beam] lines ${JSON.stringify(cli.sceneBeams)}`); // prettier-ignore
  },
);
