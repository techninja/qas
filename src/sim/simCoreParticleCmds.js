/**
 * Sim_Worker core: Particle_System commands (subatomic-expansion task 3.5,
 * Req 11.1, 11.3, 34.1). `particle` spawns one Radiation_Particle with
 * `wasm_spawn_particle`, as the CLI `--particle` and the Commands_File
 * `particle` entry do; `particles` reads the live particles
 * (`get_particles`, the `qas_sim --particles` P lines), `bornAtoms` the
 * atoms the kernel made from stopped protons and α particles (task 3.21),
 * `interactLog` the Particle_Interactions of the last frame (task 3.9), the
 * neutron capture commands of `simCoreCaptureCmds.js` (task 3.23), the
 * track and Range_Scale commands of `simCoreTracks.js` (task 3.27), the
 * nucleon bursts of `simCoreBeamCmds.js` (`emitNucleon`, task 3.32), and the
 * Photolysis_Record reads of `simCorePhotolysis.js` (task 15.8, kept beside
 * the births in the kernel's `st.tracks`, the layer on or off).
 * With `atFrame: f` the core applies either before frame f+1 is stepped
 * (`simCore.js` `applyDue`). The Snapshot carries the same records in its
 * particle block (`simCoreSnapshot.js`). Relative imports only (worker scope has no import map).
 * @module sim/simCoreParticleCmds
 */
import { PARTICLE_KINDS } from './simProtocolLayout.js';
import { CAPTURE_COMMANDS, CAPTURE_READS } from './simCoreCaptureCmds.js';
import { TRACK_COMMANDS, TRACK_READS } from './simCoreTracks.js';
import { BEAM_COMMANDS } from './simCoreBeamCmds.js';
import { PHOTOLYSIS_COMMANDS, PHOTOLYSIS_READS } from './simCorePhotolysis.js';
/**
 * `particle` replies for a refused spawn, by `wasm_spawn_particle`'s −code
 * (`particles::SpawnError`); a spawn that is not refused replies its id.
 */
export const PARTICLE_RESULTS = Object.freeze([
  'ok',
  'badKind',
  'badPosition',
  'badDirection',
  'badEnergy',
  'layerOff',
  'full',
]);
/** The worker reply to a `wasm_spawn_particle` return value: the id, or the reason. */
export const particleReply = (/** @type {number} */ v) =>
  v >= 0 ? v : (PARTICLE_RESULTS[-v] ?? 'unknown');
/** @type {Record<string, (c: any, cmd: any) => any>} */
export const PARTICLE_COMMANDS = {
  /**
   * Spawn one particle: `kind` a `PARTICLE_KINDS` name, the position `x`,
   * `y`, `z` in pm, the direction `dx`, `dy`, `dz` (normalised by the
   * kernel) and `ke` in keV. It needs the Subatomic_Layer on, takes the next
   * per-run id and moves from the next frame boundary. Returns the id, or the
   * reason (`PARTICLE_RESULTS`) when refused; a full buffer drops it and
   * counts it in the ledger's `particle_overflow`.
   */
  particle(c, cmd) {
    const kind = PARTICLE_KINDS.indexOf(cmd.kind);
    if (kind < 0) return 'badKind';
    const n = (k) => Number(cmd[k]);
    const v = c.wasm.wasm_spawn_particle(
      kind,
      n('x'),
      n('y'),
      n('z'),
      n('dx'),
      n('dy'),
      n('dz'),
      n('ke'),
    );
    return particleReply(v);
  },
  /** Photon_Source lamp/laser emission; wavelength is in nm (task 5.6). */
  emitPhoton(c, cmd) {
    const n = (k) => Number(cmd[k]);
    const wavelength = Number(cmd.wavelength ?? cmd.wl);
    const v = c.wasm.wasm_emit_photon(
      n('x'), n('y'), n('z'), n('dx'), n('dy'), n('dz'), wavelength,
    );
    return particleReply(v);
  },
  /**
   * Read: the live particles, `PARTICLE_STRIDE` numbers each (`[id, kind,
   * x, y, z, ke]`, ascending id); empty while the layer is off. Stamped
   * `atFrame: k`, it reads the buffer after the step to frame k.
   */
  particles: (c) => Array.from(c.wasm.get_particles()),
  /**
   * Read (task 3.21): `[slot, particleId, id]` of every live atom the kernel
   * made from a stopped proton or α, in slot order: the `get_born_atoms`
   * rows (the `qas_sim --particles` BORN lines) and the page id the core
   * gave it (`simCoreState.js::adoptBorn`).
   */
  bornAtoms: (c) => {
    const r = c.wasm.get_born_atoms?.() ?? [];
    const out = [];
    for (let k = 0; k + 1 < r.length; k += 2)
      out.push([r[k], r[k + 1], c.slotToId.get(r[k]) ?? -1]);
    return out;
  },
  /**
   * Read (task 3.9): the last frame's Interaction_Events, `INTERACT_STRIDE`
   * numbers each (`INTERACT_COLUMNS`; `wasm_interact_log`, the `qas_sim
   * --events` IX lines); empty for an older build. Stamped `atFrame: k`, it
   * reads the interactions of the step to frame k.
   */
  interactLog: (c) => Array.from(c.wasm.wasm_interact_log?.() ?? []),
  ...CAPTURE_COMMANDS, // neutron capture (task 3.23)
  ...TRACK_COMMANDS, // tracks, Photon_Rays and the Range_Scale (task 3.27)
  ...BEAM_COMMANDS, // `emitNucleon`, the Neutron_Source's bursts (task 3.32)
  ...PHOTOLYSIS_COMMANDS, // the Photolysis_Record reads (task 15.8)
};
/** The reads of this module: not logged (`simCore.js` READS). */
export const PARTICLE_READS = ['particles', 'bornAtoms', 'interactLog', ...CAPTURE_READS, ...TRACK_READS, ...PHOTOLYSIS_READS]; // prettier-ignore
/** f64 per Interaction_Event (`interact::IX_STRIDE`, task 3.9). */
export const INTERACT_STRIDE = 15;
/** Interaction_Event columns in kernel order (`interact::IX_*`). */
export const INTERACT_COLUMNS = Object.freeze(
  'frame type particle kind slot z q0 b_pm deposit_kev bind_kev secondary secondary_kev recoil_kev medium_kev flags'.split(
    ' ',
  ),
);
/** Interaction_Event types by code (`interact::Ix`), the IX line spelling. */
export const INTERACT_TYPES = Object.freeze([
  null, 'ionization', 'capture', 'detachment', 'guard', 'photoelectric', 'compton', 'annihilation',
]);
/** Interaction_Event flag bits (`interact::IXF_*`). */
export const INTERACT_FLAGS = Object.freeze({ CAPPED: 1, UNSPAWNED: 2, NONFINITE: 4 });
