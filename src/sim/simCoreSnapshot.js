/**
 * Sim_Worker core: snapshot builder (split from simCore.js).
 * Relative imports only (worker scope has no import map).
 * @module sim/simCoreSnapshot
 */
import {
  H,
  HEADER_LEN,
  OBS_LEN,
  ATOM_STRIDE,
  BOND_STRIDE,
  TRANS_STRIDE,
  EVENT_STRIDE,
  PARTICLE_STRIDE,
  RAY_STRIDE,
  TRACK_STRIDE,
  VERSION,
  snapshotLen,
} from './simProtocol.js';
import { WB } from './simCoreReads.js';
import { takeTracks } from './simCoreTracks.js';
import { radiationDelivery } from './simCoreEvents.js';

const MAX_TRANSITIONS = 512;
const NO_PARTICLES = new Float64Array(0);

/** Kernel reads for a snapshot. */
function gather(wasm, memory) {
  const kin = wasm.get_atom_kinematics();
  const props = wasm.get_atom_props();
  const formal = wasm.get_atom_formal?.() ?? null;
  const slots = wasm.get_active_slots();
  const bonds = wasm.get_bonds();
  const nTrans = Math.min(wasm.transitions_len(), MAX_TRANSITIONS);
  const buf = memory().buffer;
  const trans = nTrans
    ? new Float64Array(buf, wasm.transitions_ptr(), nTrans * 3).slice()
    : new Float64Array(0);
  const obs = new Float64Array(buf, wasm.obs_ptr(), OBS_LEN).slice();
  // [z, n, ne, net, flags] per active slot, every snapshot (~6 µs at 384 atoms, task 1.11).
  const comp = wasm.get_composition();
  const layer = wasm.wasm_get_subatomic?.() === true; // the Inspector's buttons (task 1.13)
  // [id, kind, x, y, z, ke] per live Radiation_Particle, ascending id (task 3.5); none while off.
  const parts = wasm.get_particles?.() ?? NO_PARTICLES;
  // The Bath_Target in K (task 15.23, Req 63.2); NaN from a Wasm_Build without the read.
  const bathTemp = wasm.wasm_get_bath_temp?.() ?? NaN;
  return { kin, props, formal, slots, bonds, trans, nTrans, obs, comp, layer, parts, bathTemp };
}

/** The track vertices and Photon_Rays since the previous snapshot (task 3.27), and their counts. */
function tracksOf(c) {
  const t = takeTracks(c);
  return { ...t, nv: t.verts.length / TRACK_STRIDE, nr: t.rays.length / RAY_STRIDE };
}

/** Write the snapshot header; `g` the kernel reads (layer state, particles, Bath_Target). */
function fillHeader(f, st, n, nb, nTrans, ne, off, on, g) {
  f[H.EPOCH] = st.epoch;
  f[H.FRAME] = st.frame;
  f[H.N_ATOMS] = n;
  f[H.N_BONDS] = nb;
  f[H.N_TRANS] = nTrans;
  f[H.BOX_W] = st.box[0];
  f[H.BOX_H] = st.box[1];
  f[H.BOX_D] = st.box[2];
  f[H.STEPS_PER_SEC] = st.stepsPerSec;
  f[H.FORMED] = st.formed;
  f[H.BROKEN] = st.broken;
  f[H.PAUSED] = st.paused ? 1 : 0;
  f[H.REPORT_OFF] = off;
  f[H.REPORT_ON] = on;
  f[H.N_EVENTS] = ne;
  f[H.SPEED] = Number.isFinite(st.speed) ? st.speed : -1;
  f[H.ALIGN] = st.align ? 1 : 0;
  f[H.CMD_SEQ] = st.cmdSeq;
  f[H.VERSION] = VERSION;
  f[H.N_PARTICLES] = g.parts.length / PARTICLE_STRIDE;
  f[H.SUBATOMIC] = g.layer ? 1 : 0;
  f[H.N_TRACK_VERTS] = g.tracks.nv;
  f[H.N_PHOTON_RAYS] = g.tracks.nr;
  f[H.BATH_T] = g.bathTemp;
}

/**
 * Build the next snapshot: returns its length, a fill function that writes
 * it into a Float64Array of at least that length, and its Radiation_Delivery
 * (`tracks`, null without vertices, rays, births or events; task 13.1). Bond
 * events since the previous snapshot are handed over and cleared.
 * @param {any} c  Core context.
 */
export function snapshot(c) {
  const { wasm, st, slotToId } = c;
  const g = { ...gather(wasm, c.memory), tracks: tracksOf(c) };
  // The same blocks for the ordered channel (3.28), with the births and events (13.1).
  const tracks = radiationDelivery(c, g.tracks);
  const n = g.slots.length;
  const nb = g.bonds.length / WB;
  const ne = c.events.length / EVENT_STRIDE;
  const ev = c.events;
  c.events = [];
  const [off, on] = wasm.wasm_get_report_thresholds?.() ?? [0.25, 0.55];
  const np = g.parts.length / PARTICLE_STRIDE;
  const len = snapshotLen(n, nb, g.nTrans, ne, np, g.tracks.nv, g.tracks.nr);
  /** @param {Float64Array} f */
  const fill = (f) => {
    fillHeader(f, st, n, nb, g.nTrans, ne, off, on, g);
    let o = HEADER_LEN;
    f.set(g.obs, o);
    o += OBS_LEN;
    for (let si = 0; si < n; si++, o += ATOM_STRIDE) {
      f[o] = slotToId.get(g.slots[si]) ?? -1;
      f[o + 1] = g.props[si * 3 + 2];
      f[o + 2] = g.props[si * 3];
      f[o + 3] = g.props[si * 3 + 1];
      for (let d = 0; d < 6; d++) f[o + 4 + d] = g.kin[si * 6 + d];
      f[o + 10] = g.formal ? g.formal[si] : NaN;
    }
    for (let b = 0; b < nb; b++, o += BOND_STRIDE) {
      f[o] = slotToId.get(g.bonds[b * WB]) ?? -1;
      f[o + 1] = slotToId.get(g.bonds[b * WB + 1]) ?? -1;
      f[o + 2] = g.bonds[b * WB + 2];
      f[o + 3] = g.bonds[b * WB + 3];
      f[o + 4] = g.bonds[b * WB + 4];
    }
    for (let t = 0; t < g.nTrans; t++, o += TRANS_STRIDE) {
      f[o] = slotToId.get(g.trans[t * 3]) ?? -1;
      f[o + 1] = slotToId.get(g.trans[t * 3 + 1]) ?? -1;
      f[o + 2] = g.trans[t * 3 + 2];
    }
    for (let k = 0; k < ev.length; k++) f[o + k] = ev[k];
    f.set(g.comp, o + ev.length); // the composition block, in atom-record order
    o += ev.length + g.comp.length;
    f.set(g.parts, o); // then the Radiation_Particle block
    f.set(g.tracks.verts, o + g.parts.length); // the track vertices and Photon_Rays (task 3.27)
    f.set(g.tracks.rays, o + g.parts.length + g.tracks.verts.length);
  };
  return { len, fill, tracks };
}
