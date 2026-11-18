/**
 * smiles.js — SMILES parser → molecule graph.
 *
 * Produces { atoms, bonds } where:
 *   atoms[i] = { sym, isotope, charge, hCount }
 *   bonds[k] = { i, j, order }   order: 1=single, 2=double, 3=triple, 1.5=aromatic
 *
 * Supported subset (sufficient for all QAS experiments):
 *   Atoms      : B C N O P S F Cl Br I H (organic subset, implicit H)
 *                [Na] [K] [Ca] [Mg] [Fe] [Ar] [2H] [Na+] [Cl-] etc.
 *   Bonds      : (implicit single) - = # : (aromatic, treated as 1.5)
 *   Branches   : ( )
 *   Ring closure: digit pairs 1–9
 *   Disconnected: .
 *   Charges    : [Na+] [O-] [NH4+] [Fe+2]
 *   Isotopes   : [2H] [18O]
 *
 * Does NOT handle: @/@@ stereo, / \ cis-trans, %nn ring closures >9.
 *
 * @module data/smiles
 */

// Organic subset — atoms that can appear without brackets and carry implicit H.
const ORGANIC = new Set(['B','C','N','O','P','S','F','Cl','Br','I']);

// Normal valences for implicit-H calculation (organic subset).
const NORMAL_VALENCE = { B:3, C:4, N:3, O:2, P:3, S:2, F:1, Cl:1, Br:1, I:1 };

/**
 * Parse a SMILES string into a flat molecule graph.
 * @param {string} smi
 * @returns {{ atoms: Array<{sym,isotope,charge,hCount}>, bonds: Array<{i,j,order}> }}
 */
export function parseSmiles(smi) {
  const atoms = [];
  const bonds = [];
  // Stack of atom indices for branch tracking
  const stack = [];
  // Ring-open bonds: digit → { atomIdx, order }
  const rings = {};
  // Pending bond order for the next bond (set by explicit bond chars)
  let pendingOrder = 1;
  let prevAtom = -1;
  let i = 0;

  const addAtom = (sym, isotope = 0, charge = 0, hCount = -1) => {
    const idx = atoms.length;
    atoms.push({ sym, isotope, charge, hCount });
    if (prevAtom >= 0) {
      bonds.push({ i: prevAtom, j: idx, order: pendingOrder });
      pendingOrder = 1;
    }
    prevAtom = idx;
    return idx;
  };

  while (i < smi.length) {
    const ch = smi[i];

    // ── Explicit bond ──────────────────────────────────────────────────────
    if (ch === '-') { pendingOrder = 1; i++; continue; }
    if (ch === '=') { pendingOrder = 2; i++; continue; }
    if (ch === '#') { pendingOrder = 3; i++; continue; }
    if (ch === ':') { pendingOrder = 1.5; i++; continue; }

    // ── Branch ────────────────────────────────────────────────────────────
    if (ch === '(') { stack.push(prevAtom); i++; continue; }
    if (ch === ')') { prevAtom = stack.pop(); pendingOrder = 1; i++; continue; }

    // ── Disconnected ──────────────────────────────────────────────────────
    if (ch === '.') { prevAtom = -1; pendingOrder = 1; i++; continue; }

    // ── Ring closure ──────────────────────────────────────────────────────
    if (ch >= '0' && ch <= '9') {
      const d = ch;
      if (rings[d] !== undefined) {
        const { atomIdx: ri, order: ro } = rings[d];
        bonds.push({ i: ri, j: prevAtom, order: Math.max(ro, pendingOrder) });
        delete rings[d];
        pendingOrder = 1;
      } else {
        rings[d] = { atomIdx: prevAtom, order: pendingOrder };
        pendingOrder = 1;
      }
      i++; continue;
    }

    // ── Bracket atom [isotope?sym charge? H?] ─────────────────────────────
    if (ch === '[') {
      i++;
      let isotope = 0;
      while (i < smi.length && smi[i] >= '0' && smi[i] <= '9') {
        isotope = isotope * 10 + +smi[i++];
      }
      // Symbol: uppercase + optional lowercase
      let sym = smi[i++];
      if (i < smi.length && smi[i] >= 'a' && smi[i] <= 'z') sym += smi[i++];
      // Charge / H inside bracket
      let charge = 0, hCount = 0;
      while (i < smi.length && smi[i] !== ']') {
        const c = smi[i];
        if (c === 'H') {
          i++;
          hCount = 1;
          if (i < smi.length && smi[i] >= '0' && smi[i] <= '9') hCount = +smi[i++];
        } else if (c === '+') {
          i++;
          charge = 1;
          if (i < smi.length && smi[i] >= '0' && smi[i] <= '9') charge = +smi[i++];
        } else if (c === '-') {
          i++;
          charge = -1;
          if (i < smi.length && smi[i] >= '0' && smi[i] <= '9') charge = -+smi[i++];
        } else { i++; }
      }
      i++; // consume ']'
      addAtom(sym, isotope, charge, hCount);
      continue;
    }

    // ── Organic subset atom ───────────────────────────────────────────────
    // Two-letter symbols first: Cl, Br
    if (i + 1 < smi.length) {
      const two = smi[i] + smi[i+1];
      if (ORGANIC.has(two)) { addAtom(two); i += 2; continue; }
    }
    if (ORGANIC.has(ch)) { addAtom(ch); i++; continue; }

    // Unknown character — skip
    i++;
  }

  // ── Implicit H for organic-subset atoms ──────────────────────────────────
  // Count explicit bonds per atom
  const bondCount = new Array(atoms.length).fill(0);
  for (const b of bonds) {
    const o = b.order === 1.5 ? 1 : b.order; // aromatic counts as 1 for H calc
    bondCount[b.i] += o;
    bondCount[b.j] += o;
  }
  for (let k = 0; k < atoms.length; k++) {
    const a = atoms[k];
    if (a.hCount >= 0) continue; // bracket atom — explicit
    const nv = NORMAL_VALENCE[a.sym];
    if (nv === undefined) { a.hCount = 0; continue; }
    a.hCount = Math.max(0, nv - Math.round(bondCount[k]));
  }

  return { atoms, bonds };
}

/**
 * Expand implicit H atoms into explicit graph nodes.
 * Returns a new { atoms, bonds } with H atoms appended and bonds added.
 * Positions are NOT set here — that's smilesLayout's job.
 * @param {{ atoms, bonds }} graph
 * @returns {{ atoms, bonds }}
 */
export function expandHydrogens(graph) {
  const atoms = graph.atoms.map((a) => ({ ...a }));
  const bonds = graph.bonds.map((b) => ({ ...b }));
  const n = atoms.length;
  for (let k = 0; k < n; k++) {
    const hc = atoms[k].hCount ?? 0;
    for (let h = 0; h < hc; h++) {
      const hi = atoms.length;
      atoms.push({ sym: 'H', isotope: 0, charge: 0, hCount: 0 });
      bonds.push({ i: k, j: hi, order: 1 });
    }
    atoms[k].hCount = 0;
  }
  return { atoms, bonds };
}
