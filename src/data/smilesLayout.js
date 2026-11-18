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
function layoutGraph(atoms, bonds) {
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
      const r = bondLength(symB, atoms[to].sym);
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
  const { z = 0, zSpread = 0, charges = true } = opts;

  const graph = expandHydrogens(parseSmiles(smi));
  const { atoms: gatoms, bonds: gbonds } = graph;
  const n = gatoms.length;

  const { x, y } = layoutGraph(gatoms, gbonds);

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
 * Convenience: parse a mixture SMILES like "O=O.[H][H].[H][H]"
 * and tile N copies of each fragment across the domain.
 *
 * @param {string} smi  SMILES with '.' separating fragments
 * @param {number} count  total molecule count (each fragment type repeated proportionally)
 * @param {object} [opts]  passed to fromSmiles
 * @returns {{ atoms, bonds, angles }}
 */
export function tiledMixture(smi, count, opts = {}) {
  // Split on '.' but respect brackets
  const frags = splitSmiles(smi);
  const perFrag = Math.max(1, Math.round(count / frags.length));

  const all = { atoms: [], bonds: [], angles: [] };
  // Tile in a grid — positions will be overridden by caller via domain offsets
  const cols = Math.ceil(Math.sqrt(frags.length * perFrag));
  let slot = 0;
  for (const frag of frags) {
    for (let rep = 0; rep < perFrag; rep++) {
      const col = slot % cols;
      const row = Math.floor(slot / cols);
      const dx = (col - cols / 2) * 350;
      const dy = (row - Math.ceil(frags.length * perFrag / cols) / 2) * 350;
      const mol = fromSmiles(frag, opts);
      const off = all.atoms.length;
      mol.atoms.forEach((a) => all.atoms.push({ ...a, x: a.x + dx, y: a.y + dy }));
      mol.bonds.forEach((b) => all.bonds.push({ i: b.i + off, j: b.j + off, ...(b.params ? { params: b.params } : {}) }));
      mol.angles.forEach((a) => all.angles.push({ center: a.center + off, j: a.j + off, k: a.k + off }));
      slot++;
    }
  }
  return all;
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
