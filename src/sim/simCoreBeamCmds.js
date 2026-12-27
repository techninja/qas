/**
 * Sim_Worker core: the `emitNucleon` command (subatomic-expansion task
 * 3.32, Req 33.1–33.3; design Components 9 and 18). It emits a burst of
 * `count` neutrons or protons with `wasm_emit_nucleon`, as the CLI `--beam`
 * and the Commands_File `emitNucleon` entry do, and the Neutron_Source sends
 * it fire-and-forget. With `atFrame: f` the core applies it before frame f+1
 * is stepped (`simCore.js` `applyDue`) and logs it frame-stamped like every
 * command, so a session replays on the CLI.
 *
 * It is a command of its own, not a run of `particle` Commands: the kernel
 * draws each nucleon's energy from the spectrum and, for a zero direction,
 * its isotropic direction (`physics::beam`, keyed by the particle's id), so a
 * scene's `Ignition::Beam` and the CLI share the sampling with the page.
 * Relative imports only (worker scope has no import map).
 * @module sim/simCoreBeamCmds
 */
import { PARTICLE_KINDS } from './simProtocolLayout.js';

/** Spectra by kernel code (`beam::Spectrum`): mono at `ke`, the bath's thermal Maxwellian, Am-Be. */
export const BEAM_SPECTRA = Object.freeze(['mono', 'thermal', 'ambe']);
/** `emitNucleon` replies for a refused burst, by `wasm_emit_nucleon`'s −code. */
const REFUSED = ['ok', 'badKind', 'badPosition', 'badDirection', 'badEnergy', 'layerOff', 'full'];

/** The kernel kind code of `name` (a `PARTICLE_KINDS` name, or `n` / `p`), or −1. @param {unknown} name */
export const nucleonKind = (name) =>
  name === 'n' ? 4 : name === 'p' ? 5 : PARTICLE_KINDS.indexOf(/** @type {string} */ (name));

/** The reply to a `wasm_emit_nucleon` return value: the number spawned, or the reason. */
export const beamReply = (/** @type {number} */ v) => (v >= 0 ? v : (REFUSED[-v] ?? 'unknown'));

/** @type {Record<string, (c: any, cmd: any) => any>} */
export const BEAM_COMMANDS = {
  /**
   * Emit `count` nucleons: `kind` 'neutron' or 'proton' ('n', 'p'), the
   * point `x`, `y`, `z` in pm, the direction `dx`, `dy`, `dz` (zero:
   * isotropic), `spectrum` a BEAM_SPECTRA name and `ke` in keV for 'mono'.
   * It needs the Subatomic_Layer on. Returns the number spawned (a full
   * buffer drops the rest and counts them), or the reason when refused:
   * 'badKind', 'badPosition', 'badDirection', 'badEnergy' (an unknown
   * spectrum, or a mono energy that is not finite and > 0), 'layerOff', or
   * 'badCount' (not an unsigned 32-bit integer; the kernel is not called).
   */
  emitNucleon(c, cmd) {
    const kind = nucleonKind(cmd.kind);
    if (kind < 0) return 'badKind';
    const count = Number(cmd.count);
    if (!Number.isInteger(count) || count < 0 || count > 0xffffffff) return 'badCount';
    const spectrum = BEAM_SPECTRA.indexOf(cmd.spectrum);
    const n = (/** @type {string} */ k) => Number(cmd[k]);
    const [x, y, z, dx, dy, dz] = ['x', 'y', 'z', 'dx', 'dy', 'dz'].map(n);
    const ke = cmd.ke === undefined ? 0 : n('ke');
    const v = c.wasm.wasm_emit_nucleon(kind, x, y, z, dx, dy, dz, spectrum < 0 ? 255 : spectrum, ke, count); // prettier-ignore
    return beamReply(v);
  },
};
