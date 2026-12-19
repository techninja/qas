/**
 * Parity case generators of `experiments.test.js` (moved out of it in
 * subatomic-expansion task 1.15): the scene table, asked of the Wasm_Build,
 * the Property 3 case (realism task 3.25) and the Property 6 case (subatomic
 * task 1.15). Frame counts by scene size keep a run near a minute: ≤ 64
 * atoms up to 300 frames, ≤ 256 up to 60, larger scenes (80–190 ms per frame
 * in the Wasm_Build) up to 8.
 * @module scripts/parity/caseArb
 */
import { execFileSync } from 'node:child_process';
import fc from 'fast-check';
import { BIN } from './caseLegs.js';
import { addAtoms } from './addAtomArb.js';
import { hasBeam, sceneBeams } from './sceneBeams.js';
import { compositionCommands, layerOnCommands } from './compArb.js';
import { sceneAtoms, trapImpulseCommands } from './trapArb.js';

const TIMED = new Set(['spark', 'photolysis', 'thermal_pulse']);
/** The Subatomic_Layer demo scene (task 1.14); it loads with the layer on. */
export const BUILDER = 'atom_builder';
export const maxFrames = (/** @type {number} */ n) => (n <= 64 ? 300 : n <= 256 ? 60 : 8);

/**
 * Presets the kernel accepts on a scene, asked of the Wasm_Build `w`: the
 * scene is loaded under the default preset, then each preset is selected
 * with `wasm_set_config`, which throws for a preset the loaded scene rejects
 * (`dsf-long` above `DSF_LONG_MAX_ATOMS` atoms, an Ewald preset whose kmax
 * cannot cover the box). A rejected preset is neither a case's starting
 * preset nor a `config` command. The default preset is always accepted.
 */
function acceptedPresets(w, id, presets) {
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
export function sceneTable(w) {
  const presets = JSON.parse(w.wasm_list_configs());
  const ids = JSON.parse(execFileSync(BIN, ['--list-scenes'], { encoding: 'utf8' }));
  return ids.map((id) => {
    const m = JSON.parse(w.wasm_get_scene_meta(id));
    const ok = acceptedPresets(w, id, presets);
    return { id, n: m.n_atoms, ignition: m.ignition ?? null, presets: ok, ...sceneAtoms(w, id) };
  });
}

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

/** Scene, seed, preset, ignition and frame count of a case on one of `scenes`. */
const start = (scenes) =>
  scenes.chain((s) =>
    fc.record({
      s: fc.constant(s),
      seed: fc.option(fc.maxSafeNat(), { nil: null }),
      preset: fc.option(fc.constantFrom(...s.presets), { nil: null }),
      autoTrigger: fc.boolean(),
      frames: fc.integer({ min: 1, max: maxFrames(s.n) }),
    }),
  );
/** Scenes with an atom at load: beam_target (task 15.14) has none to tickle, trap or kick. */
const withAtoms = (/** @type {any[]} */ scenes) => scenes.filter((s) => s.slots.length > 0);
/** The case object the legs run (`caseLegs.js`). */
function caseOf({ s, seed, preset, autoTrigger, frames }, commands) {
  const ig = s.ignition;
  const sparkAt = autoTrigger && TIMED.has(ig?.type) ? (ig.frame ?? 10) : null;
  return { scene: s.id, seed, preset, frames, autoTrigger, sparkAt, commands };
}

/**
 * Property 3: any scene, seed, accepted preset and frame count, with user
 * commands (bath, γ, preset, Spark), trap and impulse gestures and
 * composition commands. The draw order is the one it had in the test file,
 * so a `QAS_P3_SEED` gives the same cases as before the move.
 */
export function caseArb(scenes) {
  return fc
    .constantFrom(...withAtoms(scenes))
    .chain((s) =>
      fc.record({
        s: fc.constant(s),
        seed: fc.option(fc.maxSafeNat(), { nil: null }),
        preset: fc.option(fc.constantFrom(...s.presets), { nil: null }),
        autoTrigger: fc.boolean(),
      }),
    )
    .chain((b) =>
      fc
        .integer({ min: 1, max: maxFrames(b.s.n) })
        .chain((frames) =>
          fc
            .tuple(
              fc.array(command(frames, b.s.presets), { maxLength: 4 }),
              trapImpulseCommands(b.s, frames),
              compositionCommands(b.s, frames),
            )
            .map(([user, kernel, comp]) => caseOf({ ...b, frames }, [...user, ...kernel, ...comp])),
        ),
    );
}

/**
 * Property 6: a third of the cases on atom_builder, a third on a scene with a
 * beam (task 15.5), a third on any other, whose ops need the layer switched on
 * mid-run (`layerOnCommands`), with trap and impulse gestures, up to two
 * Z_Placements (`addAtomArb.js`, task 13.3) and three Scene_Beam_Switches
 * (`sceneBeams.js`); any seed, accepted preset and frame count. The scene shrinks toward atom_builder.
 */
export function compCaseArb(scenes) {
  const builder = scenes.find((s) => s.id === BUILDER);
  if (!builder) throw new Error(`${BUILDER} is not in the Scene_Catalog`);
  const atoms = withAtoms(scenes);
  const [others, beamed] = [atoms.filter((s) => s !== builder), atoms.filter(hasBeam)];
  const scene = fc.oneof({ withCrossShrink: true }, fc.constant(builder), fc.constantFrom(...beamed), fc.constantFrom(...others)); // prettier-ignore
  // prettier-ignore
  return start(scene).chain((b) =>
    fc.tuple(layerOnCommands(b.s, b.frames), trapImpulseCommands(b.s, b.frames, 2), addAtoms(b.s, b.frames), sceneBeams(b.frames))
      .map(([comp, kernel, placed, switches]) => caseOf(b, [...comp, ...kernel, ...placed, ...switches])));
}
