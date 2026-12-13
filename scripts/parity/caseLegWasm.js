/**
 * The raw Wasm_Build leg of a parity case (split from caseLegs.js, which runs
 * it in a child process): the kernel exports called in a loop, the P3/P4
 * style, with no JS modules between frames. Case commands apply by kernel
 * slot (`wasmApply`, caseCommands.js) in frame order before their frame.
 *
 * It also returns the final composition rows (`get_composition`, flags
 * whole), every frame's Composition_Events (`wasm_comp_events` after each
 * step, as the CLI prints its CE lines), Energy-ledger row (`wasm_ledger`,
 * the LG lines; task 3.1), Decay_Events (`wasm_decay_log`, the DE lines;
 * task 3.2), particle rows (`get_particles`, the P lines; task 3.5) and
 * track vertices and Photon_Rays (`get_track_verts`, `get_photon_rays`, the
 * TV and PR lines; task 3.27), and the final kernel-born atoms
 * (`get_born_atoms`, the BORN lines; task 3.21), hex-encoded so the JSON hand-off
 * keeps NaN and −0 (Property 6, subatomic task 1.15). The leg selects its
 * preset, or the default one, after `wasm_init` (which keeps the active
 * preset), so it gives the same result when it runs again in a process
 * whose module has run other cases (Property 6's repeat run).
 * @module scripts/parity/caseLegWasm
 */
import { wasmApply } from './caseCommands.js';
import { encodeRows, eventRows } from './composition.js';
import { snapRows } from './compareComp.js';
import { decayRows } from './decay.js';
import { ledgerRows } from './ledger.js';
import { bornRows, particleRows } from './particles.js';
import { rayRows, trackRows } from './tracks.js';

/**
 * `[command, case index]` stable-sorted by frame (the order the worker and
 * `--commands` apply them).
 */
const byFrame = (cmds) =>
  cmds.map((c, i) => [c, i]).sort((a, b) => a[0].atFrame - b[0].atFrame || a[1] - b[1]);

/** Child: the raw Wasm_Build, no JS modules between frames. */
export async function wasmLeg(c) {
  const { loadWasm, wasmStateHash } = await import('../validate/tests/parityWasm.js');
  const { products } = await import('../../src/sim/simCoreReads.js');
  const w = await loadWasm();
  if (!w) throw new Error('Wasm_Build missing');
  w.wasm_init();
  w.wasm_set_config(c.preset ?? JSON.parse(w.wasm_list_configs())[0]);
  const ok =
    c.seed === null
      ? w.wasm_load_scene(c.scene)
      : w.wasm_load_scene_seeded(c.scene, BigInt(c.seed));
  if (!ok) throw new Error(`load ${c.scene} failed`);
  const cmds = byFrame(c.commands);
  // Each command's return value by case index: a tickle's code, a switch's
  // layer state (subatomic task 1.14), compared with the worker's replies.
  const replies = c.commands.map(() => null);
  const [events, ledger, decays, particles, tracks, rays] = [[], [], [], [], [], []];
  let next = 0;
  for (let k = 0; k < c.frames; k++) {
    for (; next < cmds.length && cmds[next][0].atFrame <= k; next++)
      replies[cmds[next][1]] = wasmApply(w, cmds[next][0]) ?? null;
    if (k === c.sparkAt) w.wasm_fire_ignition();
    w.step_frame();
    events.push(...eventRows(w.wasm_comp_events()));
    ledger.push(...ledgerRows(k + 1, w.wasm_ledger()));
    decays.push(...decayRows(w.wasm_decay_log()));
    particles.push(...particleRows(k + 1, w.get_particles()));
    tracks.push(...trackRows(k + 1, w.get_track_verts?.())); // task 3.27
    rays.push(...rayRows(k + 1, w.get_photon_rays?.()));
  }
  const comp = snapRows(w.get_composition(), w.get_active_slots());
  return {
    hash: wasmStateHash(w),
    products: products(w),
    replies,
    comp: encodeRows(comp),
    events: encodeRows(events),
    ledger: encodeRows(ledger),
    decays: encodeRows(decays),
    particles: encodeRows(particles),
    born: encodeRows(bornRows(w.get_born_atoms())),
    tracks: encodeRows(tracks),
    rays: encodeRows(rays),
  };
}
