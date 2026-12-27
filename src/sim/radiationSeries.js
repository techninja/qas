/** Fixed-capacity emitted/absorbed radiation ring storage. */
/** Births the ring keeps, and the numbers per photon record. */
export const BIRTH_CAP = 65536;
export const BIRTH_FIELDS = 7;
/** Field offsets inside an emitted or absorbed photon record. */
export const RING_F = Object.freeze({
  FRAME: 0,
  KIND: 1,
  KEV: 2,
  PARENT: 3,
  X: 4,
  Y: 5,
  Z: 6,
});
/** The kind codes (`PARTICLE_KINDS`) the per-kind totals count. */
export const KIND_COUNT = 6;

/** @typedef {{ epoch: number, frame: number, ring: Float64Array | null, head: number,
 *   count: number, total: number, kinds: number[] }} RadiationSeries */

/** An empty ring series matching the Energy_Histogram accumulator's input. */
export function createSeries() {
  return {
    epoch: NaN,
    frame: 0,
    ring: null,
    head: 0,
    count: 0,
    total: 0,
    kinds: Array(KIND_COUNT).fill(0),
  };
}

/** Forget one ring series while retaining its allocation. */
export function clearSeries(s) {
  Object.assign(s, { head: 0, count: 0, total: 0 });
  s.kinds.fill(0);
}

/** Append one photon record to a ring series. */
export function ringRecord(s, frame, kind, keV, parent, pos) {
  const ring = (s.ring ??= new Float64Array(BIRTH_CAP * BIRTH_FIELDS));
  const o = s.head * BIRTH_FIELDS;
  [ring[o], ring[o + 1], ring[o + 2], ring[o + 3]] = [frame, kind, keV, parent];
  [ring[o + 4], ring[o + 5], ring[o + 6]] = pos;
  s.head = (s.head + 1) % BIRTH_CAP;
  s.count = Math.min(BIRTH_CAP, s.count + 1);
  s.total++;
  if (kind >= 0 && kind < KIND_COUNT) s.kinds[kind]++;
}

/** Birth `i`, oldest first, as `[frame, kind, keV, parent]`, or null. */
export function ringAt(s, i) {
  if (!s.ring || i < 0 || i >= s.count) return null;
  const o = ((s.head - s.count + i + BIRTH_CAP) % BIRTH_CAP) * BIRTH_FIELDS;
  return Array.from(s.ring.subarray(o, o + 4));
}
