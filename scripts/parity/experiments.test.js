/**
 * Property 3 (task 3.25): the CLI, the raw Wasm_Build and the Sim_Worker
 * path (the real browser modules, `caseLegs.js`) give bitwise equal results
 * for generated scenes, seeds, presets, frame counts ≤ 300 and lists of
 * timestamped user commands. Compared per case: the final state hash and
 * the Product_Counts of all three legs, and the Product_Counts of the
 * snapshot mirrored into SimState. The Composition_Events and, since
 * subatomic task 3.2, the Decay_Log are compared by Property 6 below, whose
 * cases set a Decay_Clock; the partial charges named by Property 3 are left
 * to Phase C.
 *
 * User commands are the ones the page sends and `qas_sim --commands`
 * replays: bath (temperature and Morse scale), γ, preset change, and the
 * Spark button, each at frame `atFrame` < frames. Trap and Impulse Commands
 * (canvas-first-ui Property 2, task 5.2) are mixed in from `trapArb.js`: the
 * CLI gets them by kernel slot, the Sim_Worker by atom id. Per case the
 * worker also replies `true` to every trap set and impulse and applies every
 * command at its stamped frame. Drag is not generated. Composition `tickle`
 * ops and `subatomic` switches (subatomic task 1.14, `compArb.js`) are mixed
 * in too, by slot and by id; every leg gives the same reply and rejections.
 * The generators are in `caseArb.js`.
 *
 * Property 6 (subatomic-expansion task 1.15) runs the same three legs on
 * composition cases (`compCaseArb`): on atom_builder, on a scene with a beam
 * or on another scene with the Subatomic_Layer switched on mid-run, `tickle` ops and
 * switches interleaved with traps and impulses. Bitwise per case: the state
 * hash; the final per-atom Z, N, e, net charge and Snapshot flags (bit 0 the
 * Unsupported_Element marker) from `qas_sim --comp`, `get_composition` and
 * the mirrored final Snapshot; every Composition_Event, dE included (CE
 * lines, `wasm_comp_events` after each step, worker `compEvents` reads);
 * every frame's Energy-ledger row (LG lines, `wasm_ledger`, worker `ledger`
 * reads; task 3.1); every Decay_Event under the case's `decayScale` (DE
 * lines, `wasm_decay_log`, worker `decayLog` reads; task 3.2); every frame's
 * Radiation_Particle buffer after up to 3 generated `particle` spawns (P
 * lines, `get_particles`, worker `particles` reads; task 3.5); every frame's
 * track vertices and Photon_Rays (TV and PR lines, `get_track_verts` and
 * `get_photon_rays`, worker `trackVerts` and `photonRays` reads; task 3.27);
 * every frame's Particle_Births (PB lines, `get_particle_births`, worker
 * `particleBirths` reads; task 13.1, the Property 6 and 7 extension);
 * every frame's photolysis hits (PH lines, `get_photolysis_hits`, worker
 * `photolysisHits` reads; task 15.8, fixed cases in `photolysisCase.test.js`);
 * every Interaction_Event and Capture_Event (IX and NC lines,
 * `wasm_interact_log` and `wasm_capture_log`, worker `interactLog` and
 * `captureLog` reads; task 3.15, which closes the gaps tasks 3.9 and 3.23
 * left); and the rejection codes and spawn replies; since task 15.5 a third
 * of the cases run on a scene with a beam and every case draws up to three
 * Scene_Beam_Switches, whose replies and `[beam]` lines agree too. A fixed
 * case (task 3.15) adds a 1 keV α at a Range_Scale of 10⁵, whose track
 * continues across frame ends; `sceneBeamCase.test.js` (task 15.5) stops
 * and restarts neutron_activation's beam around a Spark. The Wasm_Build leg runs a second time in this process,
 * whose module has run every earlier case, and must give the same result
 * (Property 7's Wasm half). Failures shrink (toward atom_builder, 1 frame,
 * fewer commands); a failing case prints its first difference.
 *
 * Reproduce a failure: `QAS_P3_SEED=<seed>` or `QAS_P6_SEED=<seed> node --test scripts/parity/experiments.test.js`.
 */
// Feature: realism-expansion, Property 3: CLI, Wasm_Build, and Sim_Worker give bitwise equal results
// Feature: canvas-first-ui, Property 2: CLI, Wasm, and Worker agree under trap and impulse commands
// **Validates: Requirements 12.5, 13.4, 13.5, 13.6**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import fc from 'fast-check';
import { BIN, runCase } from './caseLegs.js';
import { wasmLeg } from './caseLegWasm.js';
import { caseArb, compCaseArb, sceneTable } from './caseArb.js';
import { expectsApplied } from './caseCommands.js';
import { compReplyMismatch, legsCompMismatch } from './compareComp.js';
import { decodeRows } from './composition.js';
import { particleReplyMismatch } from './particles.js';
import { addReplyMismatch } from './addAtoms.js';
import { hasBeam, sceneBeamReplyMismatch } from './sceneBeams.js';
import { loadWasm } from '../validate/tests/parityWasm.js';
import { TRACK_FLAG } from '../../src/sim/simProtocolTracks.js';
const w = existsSync(BIN) ? await loadWasm() : null;
const skip = !existsSync(BIN)
  ? 'qas_sim not built (cargo build --release --features cli --bin qas_sim)'
  : !w?.wasm_load_scene_seeded
    ? 'Wasm_Build missing or stale: run `npm run build:wasm`'
    : false;
/** Same formula → count map with sorted keys. */
const canon = (p) => JSON.stringify(Object.fromEntries(Object.entries(p ?? {}).sort()));
/** The scene table, built once for both properties. */
let table = null;
const scenes = () => (table ??= sceneTable(w));
const envSeed = (k) => (process.env[k] ? Number(process.env[k]) : undefined);

test(
  'Property 3: CLI, Wasm_Build, and Sim_Worker give bitwise equal results',
  { skip, timeout: 900000 },
  async () => {
    await fc.assert(
      fc.asyncProperty(caseArb(scenes()), async (c) => {
        const { cli, wasm, worker } = await runCase(c);
        const why = JSON.stringify({ c, cli, wasm, worker });
        assert.ok(cli.hash, why);
        assert.equal(wasm.hash, cli.hash, `Wasm_Build hash ≠ CLI: ${why}`);
        assert.equal(worker.hash, cli.hash, `Sim_Worker hash ≠ CLI: ${why}`);
        assert.equal(canon(wasm.products), canon(cli.products), `Wasm_Build products: ${why}`);
        assert.equal(canon(worker.products), canon(cli.products), `Sim_Worker products: ${why}`);
        assert.equal(canon(worker.mirror), canon(worker.products), `SimState mirror: ${why}`);
        for (const r of worker.applied) if (r && typeof r === 'object') assert.ok(r.ok, why);
        c.commands.forEach(
          (m, i) =>
            expectsApplied(m) && assert.equal(worker.applied[i], true, `reply ${i}: ${why}`),
        );
        assert.deepEqual(worker.late, [], `applied off its frame: ${why}`);
        const comp = compReplyMismatch(c.commands, wasm.replies, worker.applied, cli.rejections);
        assert.equal(comp, null, `composition commands: ${why}`);
      }),
      { numRuns: 32, seed: envSeed('QAS_P3_SEED'), endOnFailure: true },
    );
  },
);

/**
 * A child leg's hex rows as numbers; worker rows by load index → kernel slot.
 * A kernel-born atom's row (task 3.21) already holds its kernel slot, past
 * the load slots since no case removes an atom.
 */
const plain = (leg, slots = null) => ({
  comp: decodeRows(leg.comp).map((r) => (slots ? [slots[r[0]] ?? r[0], ...r.slice(1)] : r)),
  events: decodeRows(leg.events),
  ledger: decodeRows(leg.ledger),
  decays: decodeRows(leg.decays),
  interacts: decodeRows(leg.interacts ?? []), // task 3.15
  captures: decodeRows(leg.captures ?? []),
  particles: decodeRows(leg.particles),
  born: decodeRows(leg.born),
  tracks: decodeRows(leg.tracks ?? []),
  rays: decodeRows(leg.rays ?? []),
  births: decodeRows(leg.births ?? []), // task 13.1
  photolysis: decodeRows(leg.photolysis ?? []), // task 15.8
});

// Feature: subatomic-expansion, Property 6: CLI, Wasm, and Worker give bitwise-equal results
// **Validates: Requirements 5.6, 6.5**
test(
  'Property 6: CLI, Wasm_Build, and Sim_Worker agree bitwise on the composition',
  { skip, timeout: 900000 },
  async (t) => {
    const slotsOf = new Map(scenes().map((s) => [s.id, s.slots]));
    const t0 = performance.now();
    const stats = { runs: 0, events: 0, ledger: 0, decays: 0, breakups: 0, interacts: 0, captures: 0, particles: 0, spawns: 0, beams: 0, nucleons: 0, rejected: 0, builder: 0, born: 0, tracks: 0, rays: 0, births: 0, placed: 0, refused: 0, switches: 0, photolysis: 0 }; // prettier-ignore
    await fc.assert(
      fc.asyncProperty(compCaseArb(scenes()), async (c) => {
        const { cli, wasm, worker } = await runCase(c);
        const again = await wasmLeg(c);
        const why = `case ${JSON.stringify(c)}`;
        assert.ok(cli.hash, `no CLI hash: ${why}`);
        for (const [name, leg] of [
          ['Wasm_Build', wasm],
          ['Sim_Worker', worker],
          ['Wasm_Build repeat', again],
        ])
          assert.equal(leg.hash, cli.hash, `${name} hash ≠ CLI: ${why}`);
        assert.equal(worker.frame, c.frames, `the mirrored Snapshot is not the final one: ${why}`);
        const legs = {
          Wasm_Build: plain(wasm),
          'Sim_Worker Snapshot': plain(worker, slotsOf.get(c.scene)),
          'Wasm_Build repeat': plain(again),
        };
        assert.equal(legsCompMismatch(cli, legs), null, why);
        const replies = compReplyMismatch(c.commands, wasm.replies, worker.applied, cli.rejections);
        assert.equal(replies, null, `rejection codes: ${why}`);
        const spawned = particleReplyMismatch(c.commands, wasm.replies, worker.applied, cli.particleRefusals); // prettier-ignore
        assert.equal(spawned, null, `particle replies: ${why}`);
        const placed = addReplyMismatch(c.commands, wasm.replies, worker.applied, cli.adds); // task 13.3
        assert.equal(placed, null, `Z_Placement replies: ${why}`);
        const beamed = hasBeam(scenes().find((s) => s.id === c.scene) ?? {}); // task 15.5
        assert.equal(sceneBeamReplyMismatch(c.commands, wasm.replies, worker.applied, cli.sceneBeams, beamed), null, `Scene_Beam_Switch replies: ${why}`); // prettier-ignore
        assert.deepEqual(again.replies, wasm.replies, `Wasm_Build repeat replies: ${why}`);
        assert.deepEqual(worker.late, [], `applied off its frame: ${why}`);
        Object.assign(stats, {
          runs: stats.runs + 1,
          events: stats.events + cli.events.length,
          ledger: stats.ledger + cli.ledger.length,
          decays: stats.decays + cli.decays.length,
          breakups: stats.breakups + cli.decays.filter((r) => r[12] & 256).length, // task 3.19
          interacts: stats.interacts + cli.interacts.length, // task 3.15
          captures: stats.captures + cli.captures.length,
          particles: stats.particles + cli.particles.length,
          spawns: stats.spawns + wasm.replies.filter((r, i) => c.commands[i].type === 'particle' && r >= 0).length, // prettier-ignore
          // Task 3.32: the beams and the nucleons they emitted (a beam replies its count).
          beams: stats.beams + c.commands.filter((m) => m.type === 'emitNucleon').length,
          nucleons: stats.nucleons + wasm.replies.reduce((a, r, i) => a + (c.commands[i].type === 'emitNucleon' && r > 0 ? r : 0), 0), // prettier-ignore
          rejected: stats.rejected + cli.rejections.length,
          builder: stats.builder + (c.scene === 'atom_builder'),
          born: stats.born + cli.born.length,
          tracks: stats.tracks + cli.tracks.length, // task 3.27
          rays: stats.rays + cli.rays.length,
          births: stats.births + cli.births.length, // task 13.1
          photolysis: stats.photolysis + cli.photolysis.length, // task 15.8
          placed: stats.placed + cli.adds.filter((r) => r[5] === 0).length, // task 13.3
          refused: stats.refused + cli.adds.filter((r) => r[5] !== 0).length,
          switches: stats.switches + (beamed ? cli.sceneBeams.length : 0), // task 15.5: on a beam scene
        });
      }),
      { numRuns: 32, seed: envSeed('QAS_P6_SEED') },
    );
    const s = ((performance.now() - t0) / 1000).toFixed(1);
    t.diagnostic(
      `Property 6: ${stats.runs} runs (${stats.builder} atom_builder) in ${s} s, ` +
        `${stats.events} Composition_Events, ${stats.ledger} ledger rows, ` +
        `${stats.decays} Decay_Events (${stats.breakups} breakup steps), ` +
        `${stats.interacts} Interaction_Events, ${stats.captures} Capture_Events, ` +
        `${stats.spawns} particles spawned, ${stats.beams} beams (${stats.nucleons} nucleons), ` +
        `${stats.particles} particle rows, ${stats.born} atoms born, ` +
        `${stats.tracks} track vertices, ${stats.rays} Photon_Rays, ${stats.births} Particle_Births, ${stats.rejected} rejected ops, ` +
        `${stats.placed} Z_Placements (${stats.refused} refused), ${stats.switches} Scene_Beam_Switches on a beam, ${stats.photolysis} photolysis hits`,
    );
  },
);

/**
 * Property 6's fixed case of a track that continues across frames (task
 * 3.15; the gap task 3.27 found: at the default Range_Scale every charged
 * particle of the fixed scripts stops or leaves within its birth frame). On
 * atom_builder at a Range_Scale of 10⁵, a 1 keV α (as in `tests/stopping.rs`)
 * slows through several frames, so the three legs must agree on vertices
 * that join across frame ends, on the particle rows of a charged particle
 * alive at those ends, and on the He²⁺ it becomes.
 */
const ALPHA = { type: 'particle', kind: 'alpha', x: 100, y: 1000, z: 0, dx: 1, dy: 0, dz: 0 };
const CONTINUING = Object.freeze({
  scene: 'atom_builder',
  seed: null,
  preset: null,
  frames: 6,
  autoTrigger: false,
  sparkAt: null,
  commands: [
    { atFrame: 0, type: 'rangeScale', scale: 1e5 },
    { atFrame: 0, ...ALPHA, ke: 1 },
  ],
});

test(
  'Property 6 fixed case: an α track continues across frames on every leg',
  { skip, timeout: 120000 },
  async (t) => {
    const c = CONTINUING;
    const { cli, wasm, worker } = await runCase(c);
    const again = await wasmLeg(c);
    for (const [name, leg] of Object.entries({
      Wasm_Build: wasm,
      Sim_Worker: worker,
      'Wasm_Build repeat': again,
    }))
      assert.equal(leg.hash, cli.hash, `${name} hash ≠ CLI`);
    const slots = new Map(scenes().map((s) => [s.id, s.slots])).get(c.scene);
    const legs = {
      Wasm_Build: plain(wasm),
      'Sim_Worker Snapshot': plain(worker, slots),
      'Wasm_Build repeat': plain(again),
    };
    assert.equal(legsCompMismatch(cli, legs), null);
    assert.equal(
      worker.applied[0]?.ok,
      true,
      `rangeScale reply ${JSON.stringify(worker.applied[0])}`,
    );
    assert.equal(
      particleReplyMismatch(c.commands, wasm.replies, worker.applied, cli.particleRefusals),
      null,
    );
    // The α's vertices ([frame, id, x, y, z, ke, flags]) and its live rows at frame ends.
    const id = wasm.replies[1];
    // Task 13.1: spawned before frame 1, the α is frame 1's first Particle_Birth on every leg.
    assert.deepEqual(cli.births[0], [1, id, 3, 1, 100, 1000, 0]);
    const verts = cli.tracks.filter((r) => r[1] === id);
    const frames = [...new Set(verts.map((r) => r[0]))];
    const live = cli.particles.filter((r) => r[1] === id).map((r) => r[0]);
    const why = `vertices ${JSON.stringify(verts)}, live at ${live}`;
    assert.ok(id >= 0 && frames.length >= 2 && live.length >= 1, why);
    assert.ok(
      live.every((f) => f < frames.at(-1)),
      `alive after its last vertex: ${why}`,
    );
    // Only the last vertex ends the track; its energy falls all along it.
    assert.deepEqual(
      verts.map((r) => (r[6] & TRACK_FLAG.END) !== 0),
      verts.map((_, i) => i === verts.length - 1),
      why,
    );
    assert.ok(
      verts.every((r, i) => i === 0 || r[5] < verts[i - 1][5]),
      why,
    );
    t.diagnostic(
      `α ${verts.length} vertices over frames ${frames.join(', ')}, alive at frame ends ${live.join(', ')}, ${cli.born.length} born`,
    );
  },
);
