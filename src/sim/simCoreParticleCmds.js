/**
 * Sim_Worker core: Particle_System commands (subatomic-expansion task 3.5,
 * Req 11.1, 11.3, 34.1). `particle` spawns one Radiation_Particle with
 * `wasm_spawn_particle`, as the CLI `--particle` and the Commands_File
 * `particle` entry do; `particles` reads the live particles
 * (`get_particles`, the `qas_sim --particles` P lines), and `bornAtoms` the
 * atoms the kernel made from stopped protons and α particles (task 3.21).
 * With `atFrame: f` the core applies either before frame f+1 is stepped
 * (`simCore.js` `applyDue`). The Snapshot carries the same records in its
 * particle block (`simCoreSnapshot.js`). Relative imports only (worker scope has no import map).
 * @module sim/simCoreParticleCmds
 */
import { PARTICLE_KINDS } from './simProtocolLayout.js';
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
};
/** The reads of this module: not logged (`simCore.js` READS). */
export const PARTICLE_READS = ['particles', 'bornAtoms'];
