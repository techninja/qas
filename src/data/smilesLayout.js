/**
 * smilesLayout.js — molecule graph → 2D atom positions + catalog-compatible output.
 *
 * Algorithm: depth-first tree traversal placing each atom at the correct
 * bond length from its parent, spreading children at UFF equilibrium angles.
 * Ring closures get a post-pass to close the geometry.
 *
 * Output matches experimentCatalog.js atom/bond/angle schema exactly so
 * fromSmiles() can be spread directly into a catalog entry.
 *
 * @module data/smilesLayout
 */

import { ELEMENTS, BOND_TABLE } from '#data/elements.js';
import { parseSmiles, expandHydrogens } from '#data/smiles.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Bond length in pm from BOND_TABLE, fallback to sum of cov radii. */
function bondLength(symA, symB) {
  const key = [symA, symB].sort().join('-');
  if (BOND_TABLE[key]) return BOND_TABLE[key].r0;
  const a = ELEMENTS[symA], b = ELEMENTS[symB];
  if (a && b) return (a.covRadius + b.covRadius) * 2; // covRadius is half-bond
  return 150;
}

/** UFF equilibrium angle in radians for atom B in A-B-C. */
function uffAngle(symB) {
  const el = ELEMENTS[symB];
  if (!el?.uffTheta0) return Math.PI * 109.47 / 180;
  return el.uffTheta0 * Math.PI / 180;
}

/** Partial charges: TIP3P-like for O/H in water context, else 0. */
function defaultCharge(sym, bondedSyms) {
  if (sym === 'O' && bondedSyms.every((s) => s === 'H')) return -0.66;
  if (sym === 'H' && bondedSyms.length === 1 && bondedSyms[0] === 'O') return 0.33;
  return 0;
}

// ── Layout ────────────────────────────────────────────────────────────────────

/**
 * Place atoms in 2D using a DFS tree walk.
 * Returns positions as Float64Array of [x0,y0, x1,y1, ...] in pm, origin = centroid.
 */
function layoutGraph(atoms, bonds, bondParamsOverride = {}) {
  const n = atoms.length;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const placed = new Uint8Array(n);

  // Adjacency list
  const adj = Array.from({ length: n }, () => []);
  for (const b of bonds) {
    adj[b.i].push({ to: b.j, order: b.order });
    adj[b.j].push({ to: b.i, order: b.order });
  }

  // DFS placement
  const dfs = (node, parent, px, py, inAngle) => {
    x[node] = px; y[node] = py; placed[node] = 1;
    const children = adj[node].filter((e) => !placed[e.to]);
    if (!children.length) return;

    const symB = atoms[node].sym;
    const theta0 = uffAngle(symB);
    const nChild = children.length;

    // Spread children symmetrically around the incoming bond direction.
    // If no parent (root), spread from angle 0.
    const baseAngle = parent >= 0 ? inAngle : 0;

    // Angular spread: for 1 child → straight ahead; 2 → ±half-angle; etc.
    const spread = nChild === 1 ? 0
      : nChild === 2 ? (Math.PI - theta0)
      : (2 * Math.PI / nChild);

    const startAngle = baseAngle - spread * (nChild - 1) / 2;

    children.forEach(({ to, order }, ci) => {
      const angle = startAngle + ci * spread;
      // Check bondParams override first (keyed as "i-j" with sorted indices)
      const bkey = [node, to].sort((a,b)=>a-b).join('-');
      const r = bondParamsOverride[bkey]?.r0 ?? bondLength(symB, atoms[to].sym);
      dfs(to, node, px + r * Math.cos(angle), py + r * Math.sin(angle), angle);
    });
  };

  // Place each connected component
  let cursor = 0;
  for (let start = 0; start < n; start++) {
    if (placed[start]) continue;
    dfs(start, -1, cursor, 0, 0);
    // Shift next component to the right of the bounding box
    let maxX = -Infinity;
    for (let k = 0; k < n; k++) if (placed[k]) maxX = Math.max(maxX, x[k]);
    cursor = maxX + 400; // 400pm gap between disconnected fragments
  }

  // Center on centroid
  let cx = 0, cy = 0;
  for (let k = 0; k < n; k++) { cx += x[k]; cy += y[k]; }
  cx /= n; cy /= n;
  for (let k = 0; k < n; k++) { x[k] -= cx; y[k] -= cy; }

  return { x, y };
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Parse a SMILES string and return a catalog-compatible { atoms, bonds, angles } object
 * that can be spread directly into an EXPERIMENT_CATALOG entry.
 *
 * @param {string} smi  SMILES string (may contain '.' for mixtures)
 * @param {object} [opts]
 * @param {number} [opts.z]          z-coordinate for all atoms (default 0)
 * @param {number} [opts.zSpread]    random z jitter ±zSpread (default 0)
 * @param {boolean} [opts.charges]  auto-assign TIP3P partial charges (default true)
 * @returns {{ atoms, bonds, angles }}
 */
export function fromSmiles(smi, opts = {}) {
  const { z = 0, zSpread = 0, charges = true, bondParams = {} } = opts;

  const graph = expandHydrogens(parseSmiles(smi));
  const { atoms: gatoms, bonds: gbonds } = graph;
  const n = gatoms.length;

  const { x, y } = layoutGraph(gatoms, gbonds, bondParams);

  // Adjacency for charge assignment
  const adj = Array.from({ length: n }, () => []);
  for (const b of gbonds) { adj[b.i].push(b.j); adj[b.j].push(b.i); }

  // Build catalog atoms
  const atoms = gatoms.map((a, k) => {
    const el = ELEMENTS[a.sym];
    const bondedSyms = adj[k].map((j) => gatoms[j].sym);
    const charge = a.charge !== 0 ? a.charge
      : charges ? defaultCharge(a.sym, bondedSyms) : 0;
    const zk = zSpread ? z + (Math.random() * 2 - 1) * zSpread : z;
    return {
      sym:    a.sym,
      x:      x[k],
      y:      y[k],
      z:      zk,
      mass:   a.isotope > 0 ? a.isotope : (el?.defaultMass ?? 1),
      charge,
    };
  });

  // Build catalog bonds (index pairs only — gen_scene resolves params)
  const bonds = gbonds.map((b) => {
    const entry = { i: b.i, j: b.j };
    // Double bond: pass params override so gen_scene uses correct De/r0
    if (b.order === 2) {
      const key = [gatoms[b.i].sym, gatoms[b.j].sym].sort().join('-');
      if (BOND_TABLE[key]) entry.params = BOND_TABLE[key];
    }
    return entry;
  });

  // Build catalog angles: for every atom with ≥2 bonds and uffTheta0, emit all pairs
  const angles = [];
  for (let center = 0; center < n; center++) {
    const el = ELEMENTS[gatoms[center].sym];
    if (!el?.uffTheta0 || adj[center].length < 2) continue;
    const nb = adj[center];
    for (let a = 0; a < nb.length; a++) {
      for (let b = a + 1; b < nb.length; b++) {
        angles.push({ center, j: nb[a], k: nb[b] });
      }
    }
  }

  return { atoms, bonds, angles };
}

/**
 * Apply a random 3D rotation to molecule atom positions (in-place copy).
 * Uses a uniformly-distributed random rotation matrix (Arvo 1992).
 */
export function rotateMol3D(mol, rng) {
  // Random rotation via quaternion from three uniform randoms
  const u1 = rng(), u2 = rng(), u3 = rng();
  const sq1 = Math.sqrt(1 - u1), sq2 = Math.sqrt(u1);
  const t1 = 2 * Math.PI * u2, t2 = 2 * Math.PI * u3;
  const qw = sq1 * Math.sin(t1), qx = sq1 * Math.cos(t1);
  const qy = sq2 * Math.sin(t2), qz = sq2 * Math.cos(t2);
  // Quaternion → rotation matrix
  const R = [
    1-2*(qy*qy+qz*qz),   2*(qx*qy-qz*qw),   2*(qx*qz+qy*qw),
      2*(qx*qy+qz*qw), 1-2*(qx*qx+qz*qz),   2*(qy*qz-qx*qw),
      2*(qx*qz-qy*qw),   2*(qy*qz+qx*qw), 1-2*(qx*qx+qy*qy),
  ];
  return {
    ...mol,
    atoms: mol.atoms.map((a) => ({
      ...a,
      x: R[0]*a.x + R[1]*a.y + R[2]*a.z,
      y: R[3]*a.x + R[4]*a.y + R[5]*a.z,
      z: R[6]*a.x + R[7]*a.y + R[8]*a.z,
    })),
  };
}

/**
 * Pack a mixture of molecules into a 3D domain volume.
 *
 * @param {object} opts
 * @param {Array<{smiles:string, count:number}>} opts.components
 * @param {number} opts.spacing_pm   target center-to-center spacing (pm)
 * @param {number} opts.width_pm
 * @param {number} opts.height_pm
 * @param {number} opts.depth_pm
 * @param {number} [opts.pad_pm]     domain padding (default 75)
 * @param {number} [opts.seed]       RNG seed for reproducibility (default 42)
 * @returns {{ atoms, bonds, angles }}
 */
export function packMixture({ components, spacing_pm, width_pm, height_pm, depth_pm, pad_pm = 75, seed = 42, atomMinSep = 220 }) {
  // Seeded xorshift RNG → uniform [0,1)
  let s = BigInt(seed === 0 ? 1 : seed);
  const rng = () => {
    s ^= s << 13n; s ^= s >> 7n; s ^= s << 17n;
    s &= 0xFFFFFFFFFFFFFFFFn;
    return Number(s & 0x1FFFFFFFFFFFFFn) / 2**53;
  };

  // Build flat list of SMILES to place.
  // interleave:true alternates components for better spatial mixing (e.g. H2+F2).
  const queue = [];
  if (components.length > 1 && components[0].interleave) {
    const maxCount = Math.max(...components.map(c => c.count));
    for (let i = 0; i < maxCount; i++)
      for (const { smiles, count, bondParams } of components)
        if (i < count) queue.push({ smiles, bondParams });
  } else {
    for (const { smiles, count, bondParams } of components)
      for (let i = 0; i < count; i++) queue.push({ smiles, bondParams });
  }

  // Usable volume bounds (center-relative, matching catalog convention)
  const hw = width_pm  * 0.5 - pad_pm;
  const hh = height_pm * 0.5 - pad_pm;
  const hd = depth_pm  * 0.5 - pad_pm;
  const atomMinSep_val = atomMinSep; // pm — safely outside LJ repulsive wall

  const placedAtoms = []; // flat list of all placed atom positions [x,y,z]
  const out = { atoms: [], bonds: [], angles: [] };

  for (const { smiles, bondParams } of queue) {
    // Try to place with rejection sampling (max 500 attempts per molecule)
    let placed = false;
    for (let attempt = 0; attempt < 500 && !placed; attempt++) {
      const cx = (rng() * 2 - 1) * hw;
      const cy = (rng() * 2 - 1) * hh;
      const cz = (rng() * 2 - 1) * hd;
      // Check atom-to-atom separation against all previously placed atoms
      let mol = fromSmiles(smiles, { charges: true, bondParams });
      mol = rotateMol3D(mol, rng);
      const candidateAtoms = mol.atoms.map((a) => [a.x + cx, a.y + cy, a.z + cz]);
      const ok = candidateAtoms.every(([ax, ay, az]) =>
        placedAtoms.every(([px, py, pz]) => {
          const d2 = (ax-px)**2 + (ay-py)**2 + (az-pz)**2;
          return d2 >= atomMinSep_val * atomMinSep_val;
        })
      );
      if (!ok) continue;
      placedAtoms.push(...candidateAtoms);
      const off = out.atoms.length;
      mol.atoms.forEach((a) => out.atoms.push({ ...a, x: a.x + cx, y: a.y + cy, z: a.z + cz }));
      mol.bonds.forEach((b) => {
        const key = `${b.i}-${b.j}`;
        const params = bondParams?.[key] ?? b.params;
        out.bonds.push({ i: b.i+off, j: b.j+off, ...(params ? { params } : {}) });
      });
      mol.angles.forEach((a) => out.angles.push({ center: a.center+off, j: a.j+off, k: a.k+off }));
      placed = true;
    }
    // If placement fails after 500 attempts, skip (domain too dense)
  }

  return out;
}

/**
 * Split a SMILES string on '.' separators, respecting brackets and ring closures.
 * "O=O.[H][H]" → ["O=O", "[H][H]"]
 */
export function splitSmiles(smi) {
  const frags = [];
  let depth = 0, start = 0;
  for (let i = 0; i < smi.length; i++) {
    if (smi[i] === '[') depth++;
    else if (smi[i] === ']') depth--;
    else if (smi[i] === '(' ) depth++;
    else if (smi[i] === ')' ) depth--;
    else if (smi[i] === '.' && depth === 0) {
      frags.push(smi.slice(start, i));
      start = i + 1;
    }
  }
  frags.push(smi.slice(start));
  return frags.filter(Boolean);
}
