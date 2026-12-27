/**
 * Sim_Worker snapshot layout of the track vertices and Photon_Rays
 * (subatomic-expansion task 3.27, Req 34.1, 35.1; design Components 9, 19).
 * The two blocks follow the Radiation_Particle block of a version-2
 * snapshot; `H.N_TRACK_VERTS` (19, the former `PAD`) and `H.N_PHOTON_RAYS`
 * (23) count them, and a writer from before the task leaves both at 0, so
 * `VERSION` stays 2. A snapshot carries the vertices and rays of every frame
 * stepped since the previous snapshot, in step order, up to
 * `MAX_SNAP_TRACK_VERTS` and `MAX_SNAP_PHOTON_RAYS` (more are dropped and
 * counted by the worker). The Radiation_Delivery (task 13.1) adds the
 * Particle_Births and event rows and (task 15.8) the photolysis hits,
 * which no Snapshot block carries. Relative imports only (worker scope).
 * @module sim/simProtocolTracks
 */

/** Track vertex (`get_track_verts`, `tracks::TRACK_STRIDE`): id, x, y, z (pm), ke (keV), flags. */
export const TRACK_STRIDE = 6;
/** Field offsets inside a track vertex. */
export const TRACK_F = Object.freeze({ ID: 0, X: 1, KE: 4, FLAGS: 5 });
/**
 * Track vertex flags (`tracks::TV_*`): the birth point; the last point of a
 * particle gone or stopped; not joined to the previous vertex of its id (a
 * periodic face); a positron's annihilation; a capture.
 */
export const TRACK_FLAG = Object.freeze({
  START: 1,
  END: 2,
  BREAK: 4,
  ANNIHILATION: 8,
  CAPTURE: 16,
});
/**
 * The particle kind code (`PARTICLE_KINDS`: 1 electron, 2 positron, 3 α, 5
 * proton) sits in a vertex's flags above the event bits (`tracks::TV_KIND_SHIFT`,
 * task 3.28), so a track born and ended within one frame, which the particle
 * block never lists, still has its kind.
 */
export const TRACK_KIND_SHIFT = 8;
/** The kind code of a vertex with `flags`. @param {number} flags */
export const trackKind = (flags) => (flags >>> TRACK_KIND_SHIFT) & 0xff;
/** Photon_Ray (`get_photon_rays`, `tracks::RAY_STRIDE`): x0, y0, z0, x1, y1, z1 (pm), e (eV), flags. */
export const RAY_STRIDE = 8;
/** Field offsets inside a Photon_Ray. */
export const RAY_F = Object.freeze({ X0: 0, X1: 3, E_EV: 6, FLAGS: 7 });
/** Photon_Ray flags (`tracks::PR_*`): left the box; absorbed; scattered; an annihilation photon. */
export const RAY_FLAG = Object.freeze({ ESCAPED: 1, ABSORBED: 2, SCATTERED: 4, ANNIHILATION: 8 });
/** Vertices and rays a snapshot carries at most (the kernel's per-frame caps). */
export const MAX_SNAP_TRACK_VERTS = 1024;
export const MAX_SNAP_PHOTON_RAYS = 256;
/**
 * Particle_Birth (`get_particle_births`, `tracks::BIRTH_STRIDE`, task 13.1):
 * id, kind (`PARTICLE_KINDS` code), ke (keV) at birth, x, y, z (pm, box).
 */
export const BIRTH_STRIDE = 6;
/** Field offsets inside a Particle_Birth. */
export const BIRTH_F = Object.freeze({ ID: 0, KIND: 1, KE: 2, X: 3 });
/**
 * Per-Snapshot caps of a Radiation_Delivery (design Component 26): births,
 * and rows of each of the Decay, Capture and Interaction_Event logs; more
 * are dropped and counted in `trackInfo.snapshotDropped`.
 */
export const MAX_SNAP_BIRTHS = 2048;
export const MAX_SNAP_EVENT_ROWS = 1024;
/**
 * Photolysis_Record hit (`get_photolysis_hits`, `tracks::PHOTOLYSIS_STRIDE`,
 * task 15.8): the two atoms of a kicked pair (kernel slots; page ids in a
 * Radiation_Delivery, −1 when none), the photon energy in kJ/mol (eV =
 * kJ/mol / 96.48533212), the source code (`PHOTOLYSIS_SOURCES`) and the
 * frame count at the kick, the firing frame.
 */
export const PHOTOLYSIS_STRIDE = 5;
/** Field offsets inside a photolysis hit. */
export const PHOTOLYSIS_F = Object.freeze({ I: 0, J: 1, E_KJ: 2, SOURCE: 3, FRAME: 4 });
/** Photolysis hit sources by code (`tracks::PH_*`), the PH line spelling. */
export const PHOTOLYSIS_SOURCES = Object.freeze([null, 'photolysis', 'photon']);
/** Photolysis hits a Radiation_Delivery carries at most (the kernel's per-frame cap). */
export const MAX_SNAP_PHOTOLYSIS = 1024;
