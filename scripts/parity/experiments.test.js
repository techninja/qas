/**
 * Property 3 (task 3.25): the CLI, the raw Wasm_Build and the Sim_Worker
 * path (the real browser modules, `caseLegs.js`) give bitwise equal results
 * for generated scenes, seeds, presets, frame counts ≤ 300 and lists of
 * timestamped user commands. Compared per case: the final state hash and
 * the Product_Counts of all three legs, and the Product_Counts of the
 * snapshot mirrored into SimState. The Decay_Log, Composition_Events and
 * partial charges named by Property 3 do not exist in the kernel yet
 * (Phases B and C); their tasks add them to `caseLegs.js` and here.
 *
 * User commands are the ones the page sends and `qas_sim --commands`
 * replays: bath (temperature and Morse scale), γ, preset change, and the
 * Spark button, each at frame `atFrame` < frames. Trap and Impulse Commands
 * (canvas-first-ui Property 2, task 5.2) are mixed in from `trapArb.js`: the
 * CLI gets them by kernel slot, the Sim_Worker by atom id. Per case the
 * worker also replies `true` to every trap set and impulse and applies every
 * command at its stamped frame. Drag is not generated.
 *
 * Frame counts by scene size keep the run near a minute: ≤ 64 atoms up to
 * 300 frames, ≤ 256 atoms up to 60, larger scenes (80–190 ms per frame in
 * the Wasm_Build) up to 8. `experiments.js` runs the Phase A scenes for
 * 300–600 frames at their catalog seeds.
 *
 * Reproduce a failure: `QAS_P3_SEED=<seed> node --test scripts/parity/experiments.test.js`.
 */
// Feature: realism-expansion, Property 3: CLI, Wasm_Build, and Sim_Worker give bitwise equal results
// Feature: canvas-first-ui, Property 2: CLI, Wasm, and Worker agree under trap and impulse commands
// **Validates: Requirements 12.5, 13.4, 13.5, 13.6**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import fc from 'fast-check';
import { BIN, runCase } from './caseLegs.js';
import { expectsApplied } from './caseCommands.js';
import { sceneAtoms, trapImpulseCommands } from './trapArb.js';
import { loadWasm } from '../validate/tests/parityWasm.js';
const TIMED = new Set(['spark', 'photolysis', 'thermal_pulse']);
const w = existsSync(BIN) ? await loadWasm() : null;
const skip = !existsSync(BIN)
  ? 'qas_sim not built (cargo build --release --features cli --bin qas_sim)'
  : !w?.wasm_load_scene_seeded
    ? 'Wasm_Build missing or stale: run `npm run build:wasm`'
    : false;
/** Same formula → count map with sorted keys. */
const canon = (p) => JSON.stringify(Object.fromEntries(Object.entries(p ?? {}).sort()));
/**
 * Presets the kernel accepts on a scene, asked of the Wasm_Build: the scene
 * is loaded under the default preset, then each preset is selected with
 * `wasm_set_config`, which throws for a preset the loaded scene rejects
 * (`dsf-long` above `DSF_LONG_MAX_ATOMS` atoms, an Ewald preset whose kmax
 * cannot cover the box). A rejected preset is neither a case's starting
 * preset nor a `config` command. The default preset is always accepted.
 */
function acceptedPresets(id, presets) {
  w.wasm_init();
  w.wasm_set_config(presets[0]);
  if (!w.wasm_load_scene(id)) throw new Error(`load ${id} under ${presets[0]} failed`);
  const ok = presets.filter((p) => {
    try {
      w.wasm_set_config(p);
      return true;
    } catch {
      return false;
    }
  });
  w.wasm_set_config(presets[0]);
  return ok;
}
/**
 * Scene id → { n, ignition, presets, slots, molecules, box } from the
 * Wasm_Build scene meta, the preset probe, and the atoms at load.
 */
function sceneTable(presets) {
  const ids = JSON.parse(execFileSync(BIN, ['--list-scenes'], { encoding: 'utf8' }));
  return ids.map((id) => {
    const m = JSON.parse(w.wasm_get_scene_meta(id));
    const ok = acceptedPresets(id, presets);
    return { id, n: m.n_atoms, ignition: m.ignition ?? null, presets: ok, ...sceneAtoms(w, id) };
  });
}
const maxFrames = (n) => (n <= 64 ? 300 : n <= 256 ? 60 : 8);
/** A user command at a frame in [0, frames). */
const command = (frames, presets) =>
  fc
    .oneof(
      fc.record({
        type: fc.constant('bath'),
        t: fc.double({ min: 1, max: 3000, noNaN: true }),
        morseScale: fc.double({ min: 0.25, max: 4, noNaN: true }),
      }),
      // γ uniform by value: fc.double over [0, 0.6] almost always draws ≈ 0.
      fc.record({
        type: fc.constant('gamma'),
        g: fc.integer({ min: 0, max: 2 ** 32 - 1 }).map((i) => (0.6 * i) / (2 ** 32 - 1)),
      }),
      fc.record({ type: fc.constant('config'), name: fc.constantFrom(...presets) }),
      fc.record({ type: fc.constant('spark') }),
    )
    .chain((cmd) => fc.nat(frames - 1).map((atFrame) => ({ atFrame, ...cmd })));
function caseArb() {
  const scenes = sceneTable(JSON.parse(w.wasm_list_configs()));
  return fc
    .constantFrom(...scenes)
    .chain((s) =>
      fc.record({
        s: fc.constant(s),
        seed: fc.option(fc.maxSafeNat(), { nil: null }),
        preset: fc.option(fc.constantFrom(...s.presets), { nil: null }),
        autoTrigger: fc.boolean(),
      }),
    )
    .chain(({ s, seed, preset, autoTrigger }) =>
      fc.integer({ min: 1, max: maxFrames(s.n) }).chain((frames) =>
        fc
          .tuple(
            fc.array(command(frames, s.presets), { maxLength: 4 }),
            trapImpulseCommands(s, frames),
          )
          .map(([user, kernel]) => {
            const ig = s.ignition;
            const sparkAt = autoTrigger && TIMED.has(ig?.type) ? (ig.frame ?? 10) : null;
            return {
              scene: s.id,
              seed,
              preset,
              frames,
              autoTrigger,
              sparkAt,
              commands: [...user, ...kernel],
            };
          }),
      ),
    );
}
test(
  'Property 3: CLI, Wasm_Build, and Sim_Worker give bitwise equal results',
  { skip, timeout: 900000 },
  async () => {
    const seed = process.env.QAS_P3_SEED ? Number(process.env.QAS_P3_SEED) : undefined;
    await fc.assert(
      fc.asyncProperty(caseArb(), async (c) => {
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
      }),
      { numRuns: 32, seed, endOnFailure: true },
    );
  },
);
