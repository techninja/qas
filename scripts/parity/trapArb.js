/**
 * Trap and Impulse Command generator for the parity cases (canvas-first-ui
 * task 5.2, Property 2, Req 13.4, 13.5). Each generated command picks its
 * atoms once and names them both ways (`caseCommands.js`): kernel slots for
 * the CLI and the raw Wasm_Build, load-order indices for the Sim_Worker ids.
 *
 * Generated gestures, each at frames in [0, frames):
 * - grab: set trap `trapId` (0..MAX_TRAPS-1) on one atom or, as a group
 *   trap, on a molecule's atoms; move its target 0–3 times (the same atoms,
 *   tool and spring, so the kernel keeps the work segment); release it at
 *   the last frame or leave it set. Trap ids may repeat across gestures, so
 *   a later grab re-targets a set trap.
 * - kick: one Slingshot impulse on one atom or on each atom of a molecule.
 * - stray clear: clear a trap id that may never have been set.
 *
 * Values: the Optical_Tweezer, AFM_Tip, or Force_Hand Force_Cap (design
 * "Force_Cap values", 1 kJ/mol/pm ≈ 1.66 nN), a spring constant k
 * log-uniform in [1e-4, 1] kJ/mol/pm² (both the linear and the capped
 * branch: a tweezer cap of 0.03 is reached 0.03–300 pm from the target), a
 * target inside the x–y box, and an impulse speed log-uniform up to the
 * Speed_Cap in a uniform direction. A Force_Hand grab is damped (task
 * 19.17): c log-uniform in DAMPING for the grab (c·DT/m ≤ 1 for m ≥ 1 u)
 * and a target velocity up to the Speed_Cap at each set and move. Only atoms
 * active at load are targeted and none is removed, so every id maps to a
 * slot on the worker (an unmapped id clears there; the CLI no-ops).
 * @module scripts/parity/trapArb
 */
import fc from 'fast-check';
import { MAX_TRAPS } from '../../src/sim/simCoreControlCmds.js';
import { WB } from '../../src/sim/simCoreReads.js';

/** Force_Cap ranges in kJ/mol/pm: Optical_Tweezer ~1–60 pN, AFM_Tip 1–4 nN, Force_Hand ~33–83 nN. */
export const CAPS = { tweezer: [0.01, 0.04], afm: [0.6, 2.4], hand: [20, 50] };
/** Force_Hand damping range, u/fs (its 2√(k·m) is 0.8 for ¹H, 3.2 for O). */
export const DAMPING = [0.05, 4];
/** Speed_Cap, pm/fs (`SimState.launchMaxSpeedPmFs` default). */
export const SPEED_CAP = 62;

/**
 * Atoms of scene `id` just after load in the Wasm_Build `w`: kernel slots in
 * load order (`get_active_slots`, the order the worker gives ids in), the
 * molecules (bond-graph components of ≥ 2 atoms, as load-order indices), and
 * the x–y box in pm. Loads the scene under the active preset.
 */
export function sceneAtoms(w, id) {
  w.wasm_init();
  if (!w.wasm_load_scene(id)) throw new Error(`load ${id} failed`);
  const slots = Array.from(w.get_active_slots());
  const index = new Map(slots.map((s, i) => [s, i]));
  const root = slots.map((_, i) => i);
  const find = (i) => (root[i] === i ? i : (root[i] = find(root[i])));
  const b = w.get_bonds();
  for (let k = 0; k + 1 < b.length; k += WB) {
    const [i, j] = [index.get(b[k]), index.get(b[k + 1])];
    if (i !== undefined && j !== undefined) root[find(i)] = find(j);
  }
  const groups = new Map();
  for (let i = 0; i < slots.length; i++) groups.set(find(i), [...(groups.get(find(i)) ?? []), i]);
  const m = JSON.parse(w.wasm_get_scene_meta(id));
  const molecules = [...groups.values()].filter((g) => g.length > 1);
  return { slots, molecules, box: [m.width_pm, m.height_pm] };
}

/**
 * Uniform by value in [min, max]. `fc.double` is uniform over representable
 * doubles, so most of its draws sit next to 0 (k ≈ 1, targets < 1 pm,
 * angles ≈ 0, speeds ≈ 1 pm/fs).
 */
const U32 = 2 ** 32 - 1;
const num = (min, max) =>
  fc.integer({ min: 0, max: U32 }).map((i) => min + ((max - min) * i) / U32);
const logUniform = (lo, hi) => num(Math.log10(lo), Math.log10(hi)).map((e) => 10 ** e);
/** One active tool's spring: Force_Cap, k, and (Force_Hand) damping c, fixed for a whole grab. */
const tool = fc.constantFrom(...Object.keys(CAPS)).chain((name) => {
  const [lo, hi] = CAPS[name];
  const spring = { k: logUniform(1e-4, 1), cap: num(lo, hi) };
  return fc.record(name === 'hand' ? { ...spring, c: logUniform(...DAMPING) } : spring);
});
/** A target velocity up to the Speed_Cap in a uniform direction, pm/fs. */
const velocity = fc
  .record({ v: logUniform(0.01, SPEED_CAP), a: num(0, 2 * Math.PI) })
  .map(({ v, a }) => ({ vx: v * Math.cos(a), vy: v * Math.sin(a) }));
/** A target position inside the x–y box. */
const target = (s) => fc.record({ x: num(0, s.box[0]), y: num(0, s.box[1]) });
/** One atom, or a molecule (a few atoms when the scene has no molecule). */
function who(s) {
  const n = s.slots.length;
  const group = s.molecules.length
    ? fc.constantFrom(...s.molecules)
    : fc.uniqueArray(fc.nat(n - 1), { minLength: 1, maxLength: Math.min(n, 8) });
  return fc.oneof(fc.nat(n - 1), group);
}
/** The atoms of `w` both ways: kernel slots and load-order indices. */
const addr = (s, w) =>
  Array.isArray(w) ? { slots: w.map((i) => s.slots[i]), atoms: w } : { slot: s.slots[w], atom: w };
const clear = (atFrame, trapId) => ({ atFrame, type: 'trap', trapId, slot: -1, atom: -1 });
const trapId = fc.nat(MAX_TRAPS - 1);

function grab(s, frames) {
  const step = fc.record({ f: fc.nat(frames - 1), at: target(s), v: velocity });
  return fc
    .record({
      id: trapId,
      w: who(s),
      spring: tool,
      steps: fc.array(step, { minLength: 1, maxLength: 4 }),
      release: fc.boolean(),
    })
    .map(({ id, w, spring, steps, release }) => {
      const out = [...steps]
        .sort((a, b) => a.f - b.f)
        .map(({ f, at, v }) => ({
          atFrame: f,
          type: 'trap',
          trapId: id,
          ...addr(s, w),
          ...spring,
          ...at,
          ...(spring.c !== undefined && v),
        }));
      if (release && out.length > 1) out[out.length - 1] = clear(out[out.length - 1].atFrame, id);
      return out;
    });
}

function kick(s, frames) {
  const dv = velocity.map(({ vx, vy }) => ({ dvx: vx, dvy: vy }));
  return fc
    .record({ f: fc.nat(frames - 1), w: who(s), dv })
    .map(({ f, w, dv }) => [{ atFrame: f, type: 'impulse', ...addr(s, w), ...dv }]);
}

/**
 * Up to `max` gestures on scene `s` (from `sceneAtoms`), flattened to case
 * commands with `atFrame` < `frames`, gesture by gesture.
 */
export function trapImpulseCommands(s, frames, max = 3) {
  const stray = fc.record({ f: fc.nat(frames - 1), id: trapId }).map(({ f, id }) => [clear(f, id)]);
  return fc
    .array(
      fc.oneof(
        { arbitrary: grab(s, frames), weight: 3 },
        { arbitrary: kick(s, frames), weight: 2 },
        { arbitrary: stray, weight: 1 },
      ),
      { maxLength: max },
    )
    .map((g) => g.flat());
}
