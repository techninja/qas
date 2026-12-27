/**
 * The fixed Composition_API op script of a layer-on parity run (subatomic
 * tasks 1.14, 3.6 and 3.19; split from `composition.js`, which re-exports
 * it). Every leg applies the same ops by slot at the same frame boundaries:
 * the CLI `--tickle` options, the raw Wasm_Build `wasm_tickle` and the
 * Sim_Worker `tickle` by atom id.
 * @module scripts/parity/opScript
 */
/**
 * The op script as [fraction of the run, slot, op]. On `atom_builder` (slots
 * H, H, H, ²H, ³H, Na⁺, Cl⁻) it makes ⁴H, which sheds its neutron at once
 * (task 3.19), then ⁵H, which sheds two in two steps; ²⁴Na⁺ (β⁻, 2 γ and a
 * capped recoil to ²⁴Mg²⁺, task 3.6); ³He⁺; ²He, which sheds a proton back
 * to ¹H; S²⁻ from the Cl⁻, an Unbound_Anion that sheds an electron at once
 * (task 3.9) to S⁻; ²H, Mg⁺, S; ⁴He⁺ or, once the ³H has decayed to ³He⁺,
 * ⁴Li, which sheds a proton back to ³He⁺; H⁺; undoes the ²H; and refuses
 * ¹H − p (zBelowOne). On another scene each slot is taken modulo its atom
 * count, and the kernel rejects what is invalid. A scene with no atom at
 * load (beam_target, task 15.14) has no op to run, so its script is empty.
 */
const SCRIPT = [
  [1 / 32, 4, '+n'],
  [1 / 16, 5, '+n'],
  [3 / 32, 4, '+n'],
  [3 / 32, 4, '+n'],
  [1 / 8, 3, '+p'],
  [5 / 32, 2, '+p'],
  [7 / 32, 6, '-p'],
  [2 / 8, 0, '+n'],
  [3 / 8, 5, '+e'],
  [4 / 8, 6, '-e'],
  [5 / 8, 4, '+p'],
  [6 / 8, 1, '-e'],
  [7 / 8, 0, '-n'],
  [7 / 8, 2, '-p'],
];
/**
 * The script for a run of `frames` frames on `n` atoms: `{ atFrame, slot, op }`.
 * @param {number} frames @param {number} n
 */
export const tickleScript = (frames, n) =>
  (n > 0 ? SCRIPT : []).map(([f, s, op]) => ({
    atFrame: Math.min(frames - 1, Math.floor(Number(f) * frames)),
    slot: Number(s) % n,
    op: String(op),
  }));
