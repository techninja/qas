/**
 * Pure Nucleus_View layout (subatomic-expansion task 15.18; Req 60.1, 60.8).
 * Nucleons fill a deterministic low-discrepancy sphere of R = 1.2 A^(1/3)
 * fm, then project onto x/y. Every supported Full_Tier nuclide fits below
 * MAX_NUCLEON_MARKERS; the cap is the large-A render guard (OD39).
 * @module sim/nucleusLayout
 */

export const NUCLEAR_RADIUS_FM = 1.2;
export const MAX_NUCLEON_MARKERS = 320;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** A non-negative integer count. @param {unknown} value */
const count = (value) => Math.max(0, Math.trunc(Number(value) || 0));

/** Nuclear radius in femtometres. */
export function nucleusRadiusFm(z, n) {
  const a = count(z) + count(n);
  return a ? NUCLEAR_RADIUS_FM * Math.cbrt(a) : 0;
}

/** Base-two radical inverse, used to distribute points between the poles. */
function radicalInverse2(value) {
  let n = value;
  let out = 0;
  let place = 0.5;
  while (n > 0) {
    out += (n & 1) * place;
    n = Math.floor(n / 2);
    place *= 0.5;
  }
  return out;
}

/** Evenly interleave exactly `protons` proton markers among `total` markers. */
const isProton = (i, protons, total) =>
  Math.floor(((i + 1) * protons) / total) > Math.floor((i * protons) / total);

/**
 * @typedef {{ index: number, kind: 'proton'|'neutron', x: number, y: number,
 *   depth: number }} NucleonPoint
 * @typedef {{ z: number, n: number, a: number, radiusFm: number, shown: number,
 *   omitted: number, nucleons: NucleonPoint[] }} NucleusLayout
 */

/**
 * Pack and project one composition. The current nuclide table has A ≤ 295,
 * so every valid nucleus is represented marker-for-marker. Inputs beyond the
 * table use a representative 320-marker fill rather than growing draw cost.
 * @param {number} z @param {number} n @param {number} [limit]
 * @returns {NucleusLayout}
 */
export function nucleusLayout(z, n, limit = MAX_NUCLEON_MARKERS) {
  const [protons, neutrons] = [count(z), count(n)];
  const a = protons + neutrons;
  const radiusFm = nucleusRadiusFm(protons, neutrons);
  const shown = Math.min(a, Math.max(1, count(limit)));
  /** @type {NucleonPoint[]} */
  const nucleons = [];
  for (let i = 0; i < shown; i++) {
    const source = Math.min(a - 1, Math.floor(((i + 0.5) * a) / shown));
    const r = radiusFm * Math.cbrt((i + 0.5) / shown);
    const pole = 1 - 2 * radicalInverse2(source + 1);
    const ring = Math.sqrt(Math.max(0, 1 - pole * pole));
    const angle = source * GOLDEN_ANGLE;
    nucleons.push({
      index: source,
      kind: isProton(source, protons, a) ? "proton" : "neutron",
      x: r * ring * Math.cos(angle),
      y: r * ring * Math.sin(angle),
      depth: r * pole,
    });
  }
  nucleons.sort((a0, b0) => a0.depth - b0.depth || a0.index - b0.index);
  return {
    z: protons,
    n: neutrons,
    a,
    radiusFm,
    shown,
    omitted: a - shown,
    nucleons,
  };
}
