/**
 * Property 6's fixed photolysis cases (subatomic-expansion task 15.8, Req
 * 56.1, 56.6; the leg half of Property 44). The generated cases of
 * `experiments.test.js` reach the record when a case's autoTrigger fires a
 * photolysis or a photon-mode Spark; these two always do, with the
 * Subatomic_Layer off. ozone's photolysis armed at frame 10 (the
 * Lab_Drawer's autoTrigger, the CLI `--spark-at 10`) kicks 8 O–O pairs, on
 * frame 11's record with the firing frame 10. knallgas_3d's photon-mode
 * Spark, sent as a Command between frames 3 and 4 as the Spark tool sends
 * it, kicks its O–O pairs, on frame 4's record only. The CLI, the raw
 * Wasm_Build (run twice) and the Sim_Worker agree bit for bit on the state
 * hash and every Property 6 part, the photolysis hits by kernel slot
 * included.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { BIN, runCase } from './caseLegs.js';
import { wasmLeg } from './caseLegWasm.js';
import { legsCompMismatch } from './compareComp.js';
import { decodeRows } from './composition.js';
import { sceneAtoms } from './trapArb.js';
import { loadWasm } from '../validate/tests/parityWasm.js';

const w = existsSync(BIN) ? await loadWasm() : null;
const skip = !existsSync(BIN) ? 'qas_sim not built' : !w?.get_photolysis_hits ? 'Wasm_Build without get_photolysis_hits: run `node scripts/build-wasm.js`' : false; // prettier-ignore
const PARTS = 'comp events ledger decays interacts captures particles born tracks rays births photolysis'.split(' '); // prettier-ignore
const BASE = { seed: null, preset: null, autoTrigger: false, sparkAt: null, commands: [] };
/** [case, kicks expected (null: any), source code, energy kJ/mol, firing frame]. */
const CASES = [
  [{ ...BASE, scene: 'ozone', frames: 13, autoTrigger: true, sparkAt: 10 }, 8, 1, 984, 10],
  [{ ...BASE, scene: 'knallgas_3d', frames: 6, commands: [{ atFrame: 3, type: 'spark' }] }, null, 2, 600, 3], // prettier-ignore
];

/** A leg's hex rows as numbers, worker rows by load index → kernel slot. */
const plain = (leg, slots = null) => ({
  ...Object.fromEntries(PARTS.map((p) => [p, decodeRows(leg[p] ?? [])])),
  comp: decodeRows(leg.comp).map((r) => (slots ? [slots[r[0]] ?? r[0], ...r.slice(1)] : r)),
});

for (const [c, n, source, eKj, fired] of CASES)
  test(
    `fixed photolysis case: ${c.scene} with the layer off on every leg`,
    { skip, timeout: 180000 },
    async (t) => {
      const { cli, wasm, worker } = await runCase(c);
      const again = await wasmLeg(c);
      for (const [name, leg] of [['Wasm_Build', wasm], ['Sim_Worker', worker], ['Wasm_Build repeat', again]]) assert.equal(leg.hash, cli.hash, `${name} hash ≠ CLI`); // prettier-ignore
      const slots = sceneAtoms(w, c.scene).slots;
      const legs = { Wasm_Build: plain(wasm), 'Sim_Worker Snapshot': plain(worker, slots), 'Wasm_Build repeat': plain(again) }; // prettier-ignore
      assert.equal(legsCompMismatch(cli, legs), null);
      assert.deepEqual([again.replies, worker.late], [wasm.replies, []]);
      // [frame, i, j, e_kj, source, fired]: every hit on the step after the firing frame.
      const rows = cli.photolysis;
      assert.ok(rows.length > 0 && (n === null || rows.length === n), `${rows.length} hits`);
      for (const r of rows) assert.deepEqual([r[0], r[3], r[4], r[5]], [fired + 1, eKj, source, fired]); // prettier-ignore
      assert.ok(
        rows.every((r) => slots.includes(r[1]) && slots.includes(r[2])),
        'kernel slots',
      );
      assert.equal(cli.births.length + cli.events.length, 0, 'the layer stays off');
      t.diagnostic(`${c.scene}: ${rows.length} hits on frame ${fired + 1}, slots ${rows.map((r) => `${r[1]}–${r[2]}`).join(' ')}`); // prettier-ignore
    },
  );
