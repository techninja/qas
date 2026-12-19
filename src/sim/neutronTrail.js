/**
 * The neutron trail (subatomic-expansion task 15.12; Req 55.1, 55.3; design
 * Component 29, D29, OD34). Pure: a ring of the recent mirrored positions of
 * each in-flight neutron by particle id, which `rendererParticles.js` draws
 * as a short fading trail in the normal view. Page-side, in no hash. A
 * neutron leaves no Ionisation_Track (Req 34.8), so the Cloud_Chamber_View
 * draws none, and its legend says why (Req 55.2).
 *
 * - Clock: the Snapshot frame. Each neutron gains a point when the mirrored
 *   frame changes, so a paused run holds its trails. A point is drawn while
 *   younger than TRAIL_AGE frames (0.8 s at 1×; 158 pm at a thermal
 *   neutron's 3.3 pm a frame), in a band by its age, newest 0.
 * - Memory: TRAIL_POINTS points for each of at most TRAIL_IDS ids,
 *   preallocated. A new neutron past the cap takes the slot of the vanished
 *   trail seen longest ago, else it has none (`dropped`).
 * - Wrap: a step of more than half the box on a periodic axis is a jump
 *   through a face, so no segment joins those two points.
 * - Vanish: an id missing from the newest Snapshot (captured, escaped or
 *   decayed) adds no point; its trail ages out, then its slot is freed.
 * - A new mirror generation (a load, reset or clear) or a frame that goes
 *   back clears every trail.
 * @module sim/neutronTrail
 */
import { PARTICLE_F, PARTICLE_KINDS, PARTICLE_STRIDE } from '#sim/simProtocolLayout.js';

/** Points kept per neutron; neutrons followed at once; frames a point stays drawn; bands. */
export const [TRAIL_POINTS, TRAIL_IDS, TRAIL_AGE, TRAIL_BANDS] = [48, 256, 48, 4];
/** The neutron's ink (Tailwind slate-200): its ring, its trail, the chamber legend's glyph. */
export const NEUTRON_INK = '#e2e8f0';
const NEUTRON = PARTICLE_KINDS.indexOf('neutron');

/**
 * A trail for `ids` neutrons of `points` points each, preallocated: per point
 * x, y, z (pm), its frame, and 1 where no segment joins it to the one before;
 * per slot the newest point's index, the points held, the frame last seen.
 * @param {number} [ids] @param {number} [points]
 */
export function createTrail(ids = TRAIL_IDS, points = TRAIL_POINTS) {
  const [pos, at, gap] = [new Float32Array(ids * points * 3), new Int32Array(ids * points), new Uint8Array(ids * points)]; // prettier-ignore
  const [head, count, last] = [new Int32Array(ids), new Int32Array(ids), new Int32Array(ids)];
  const free = Array.from({ length: ids }, (_, i) => ids - 1 - i);
  /** @type {Map<number, number>} particle id → slot */
  const slots = new Map();
  return { ids, points, pos, at, gap, head, count, last, slots, free, frame: NaN, gen: NaN, dropped: 0, seg: new Float64Array(6) }; // prettier-ignore
}
/** @typedef {ReturnType<typeof createTrail>} Trail */

/** Forget every trail. @param {Trail} t */
export function clearTrail(t) {
  for (const s of t.slots.values()) t.free.push(s);
  t.slots.clear();
  t.frame = NaN;
}

/** Append the point at `buf[o … o+2]` to slot `s` at `frame`, a gap after a face jump in `box`. */
function push(/** @type {Trail} */ t, s, buf, o, frame, /** @type {number[]} */ box) {
  const P = t.points;
  const prev = 3 * (s * P + t.head[s]);
  const h = t.count[s] ? (t.head[s] + 1) % P : 0;
  const i = s * P + h;
  let gap = t.count[s] === 0;
  for (let a = 0; a < 3; a++) {
    if (box[a] > 0 && Math.abs(buf[o + a] - t.pos[prev + a]) > box[a] / 2) gap = true;
    t.pos[3 * i + a] = buf[o + a];
  }
  t.at[i] = frame;
  t.gap[i] = gap ? 1 : 0;
  t.head[s] = h;
  t.last[s] = frame;
  t.count[s] = Math.min(P, t.count[s] + 1);
}

/** The slot of the vanished trail (not seen at `frame`) seen longest ago, taken from its id; −1 if none. */
function evict(/** @type {Trail} */ t, /** @type {number} */ frame) {
  let [id, slot, seen] = [NaN, -1, frame];
  t.slots.forEach((s, k) => {
    if (t.last[s] < seen) [id, slot, seen] = [k, s, t.last[s]];
  });
  if (slot >= 0) t.slots.delete(id);
  return slot;
}

/**
 * Take the neutrons of the mirrored particle block `m` (`particleMirror.js`)
 * in a box `box` (pm; 0 on an axis: not periodic).
 * @param {Trail} t
 * @param {{ buf: Float64Array, n: number, frame: number, gen: number }} m
 * @param {number[]} box
 * @returns {boolean} whether the frame was new (false: held, or cleared)
 */
export function recordTrail(t, m, box) {
  if (m.gen !== t.gen || m.frame < t.frame || !Number.isFinite(m.frame)) {
    clearTrail(t);
    t.gen = m.gen;
  }
  if (!Number.isFinite(m.frame) || m.frame === t.frame) return false;
  const { buf, n, frame } = m;
  const [K, X] = [PARTICLE_F.KIND, PARTICLE_F.X];
  t.frame = frame;
  for (let o = 0; o < n * PARTICLE_STRIDE; o += PARTICLE_STRIDE) {
    const s = buf[o + K] === NEUTRON ? t.slots.get(buf[o]) : undefined;
    if (s !== undefined) push(t, s, buf, o + X, frame, box);
  }
  t.slots.forEach((s, id) => {
    if (frame - t.last[s] < TRAIL_AGE) return;
    t.slots.delete(id); // a Map's forEach visits the rest after a delete
    t.free.push(s);
  });
  for (let o = 0; o < n * PARTICLE_STRIDE; o += PARTICLE_STRIDE) {
    if (buf[o + K] !== NEUTRON || t.slots.has(buf[o])) continue;
    const s = t.free.pop() ?? evict(t, frame);
    if (s < 0) {
      t.dropped++;
      continue;
    }
    t.count[s] = 0;
    t.slots.set(buf[o], s);
    push(t, s, buf, o + X, frame, box);
  }
  return true;
}

/**
 * Walk every trail from its newest point, calling `emit(seg, band)` for each
 * segment whose older end is younger than TRAIL_AGE frames: `seg` is
 * [x0, y0, z0, x1, y1, z1] in box pm, the newer point first (one scratch
 * array for every call), `band` 0 (newest) to TRAIL_BANDS − 1.
 * @param {Trail} t @param {(seg: Float64Array, band: number) => void} emit
 * @returns {number} the segments emitted
 */
export function trailSegments(t, emit) {
  const [P, seg] = [t.points, t.seg];
  let n = 0;
  for (const s of t.slots.values()) {
    for (let j = 0; j < t.count[s] - 1; j++) {
      const i = s * P + ((t.head[s] - j + P) % P);
      const q = s * P + ((t.head[s] - j - 1 + P) % P);
      const age = t.frame - t.at[q];
      if (age >= TRAIL_AGE) break;
      if (t.gap[i]) continue;
      for (let a = 0; a < 3; a++) {
        seg[a] = t.pos[3 * i + a];
        seg[3 + a] = t.pos[3 * q + a];
      }
      emit(seg, Math.floor((age * TRAIL_BANDS) / TRAIL_AGE));
      n++;
    }
  }
  return n;
}
