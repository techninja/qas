/**
 * Extended Hückel Theory solver — orbital energies, MO coefficients, bond orders.
 * Operates on the bonded cluster containing up to 8 atoms.
 * @module sim/ehtSolver
 */

import { ELEMENTS } from '#data/elements.js';
import { jacobi, loewdinInvSqrt, matMul } from '#utils/matrixMath.js';

const K_WH = 1.75; // Wolfsberg-Helmholtz constant

/** Distance in Bohr between two atoms (3D) */
function distBohr(a, b) {
  const pm = Math.hypot(b.x - a.x, b.y - a.y, (b.z ?? 0) - (a.z ?? 0));
  return pm / 52.9;
}

/** Slater-type overlap integral approximation */
function overlapSTO(zetaA, zetaB, rBohr) {
  const zetaAvg = (zetaA + zetaB) * 0.5;
  return Math.exp(-zetaAvg * rBohr * rBohr * 0.18);
}

/**
 * Fast 2-atom EHT energy — returns total electronic energy (eV) for the pair at current positions.
 * Unbonded reference: E_ref = −IP_A − IP_B (each atom's HOMO = −IP in EHT diagonal).
 * ΔE = computePairEnergy(a,b) − E_ref < 0 means bonding is energetically favourable.
 * @param {import('#sim/atomManager.js').Atom} atomA
 * @param {import('#sim/atomManager.js').Atom} atomB
 * @returns {number} total EHT energy in eV
 */
export function computePairEnergy(atomA, atomB) {
  const elA = ELEMENTS[atomA.symbol],
    elB = ELEMENTS[atomB.symbol];
  const r = distBohr(atomA, atomB);
  const s01 = overlapSTO(elA.slaterExp, elB.slaterExp, r);
  // 2×2 H matrix
  const h00 = -elA.IP,
    h11 = -elB.IP;
  const h01 = 0.5 * K_WH * (h00 + h11) * s01;
  // Löwdin: S = [[1, s],[s, 1]], eigenvalues 1±s → S^{-1/2} = [[a+b, a-b],[a-b, a+b]]
  // where a=0.5/sqrt(1+s), b=0.5/sqrt(1-s)
  const sp = Math.max(1e-9, 1 + s01),
    sm = Math.max(1e-9, 1 - s01);
  const a = 0.5 / Math.sqrt(sp),
    b = 0.5 / Math.sqrt(sm);
  const p = a + b,
    q = a - b; // S^{-1/2} = [[p,q],[q,p]]
  // H' = S^{-1/2} H S^{-1/2}
  const hp00 = p * p * h00 + 2 * p * q * h01 + q * q * h11;
  const hp11 = q * q * h00 + 2 * p * q * h01 + p * p * h11;
  const hp01 = p * q * h00 + (p * p + q * q) * h01 + p * q * h11;
  // eigenvalues of 2×2 symmetric: (tr ± sqrt(tr²-4det))/2
  const tr = hp00 + hp11;
  const disc = Math.max(0, (hp00 - hp11) ** 2 + 4 * hp01 * hp01);
  const e1 = (tr - Math.sqrt(disc)) * 0.5; // bonding MO
  const e2 = (tr + Math.sqrt(disc)) * 0.5; // antibonding MO
  // Aufbau: fill valence electrons (2 per MO)
  const totalV = Math.max(0, elA.baseValence) + Math.max(0, elB.baseValence);
  const nOcc = Math.min(2, Math.ceil(totalV / 2));
  return nOcc >= 2 ? 2 * e1 + 2 * e2 : 2 * e1;
}

/**
 * Solve EHT for a set of atoms (max 8).
 * @param {import('#sim/atomManager.js').Atom[]} atoms
 * @returns {{ energies: Float64Array, coeffs: Float64Array, bondOrders: Map<string,number>, density: Float64Array }}
 */
export function solveEHT(atoms) {
  const n = Math.min(8, atoms.length);
  const sub = atoms.slice(0, n);
  const els = sub.map((a) => ELEMENTS[a.symbol]);

  // Build S and H matrices (flat row-major Float64Array)
  const S = new Float64Array(n * n);
  const H = new Float64Array(n * n);

  for (let i = 0; i < n; i++) {
    S[i * n + i] = 1;
    H[i * n + i] = -els[i].IP;
    for (let j = i + 1; j < n; j++) {
      const r = distBohr(sub[i], sub[j]);
      const sij = overlapSTO(els[i].slaterExp, els[j].slaterExp, r);
      S[i * n + j] = S[j * n + i] = sij;
      const hij = 0.5 * K_WH * (-els[i].IP + -els[j].IP) * sij;
      H[i * n + j] = H[j * n + i] = hij;
    }
  }

  // Löwdin orthogonalization: H' = S^{-1/2} · H · S^{-1/2}
  const Sinvhalf = loewdinInvSqrt(S, n);
  const Hprime = matMul(matMul(Sinvhalf, H, n), Sinvhalf, n);

  // Diagonalize H' → eigenvalues = orbital energies, eigenvectors = MO coeffs in orthog basis
  const { values: energies, vectors: Cprime } = jacobi(Hprime, n);

  // Transform back: C = S^{-1/2} · C'
  const coeffs = matMul(Sinvhalf, Cprime, n);

  // Sort MOs by energy (ascending)
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => energies[a] - energies[b]);
  const sortedE = new Float64Array(n);
  const sortedC = new Float64Array(n * n);
  for (let col = 0; col < n; col++) {
    sortedE[col] = energies[order[col]];
    for (let row = 0; row < n; row++) sortedC[row * n + col] = coeffs[row * n + order[col]];
  }

  // Aufbau: fill valence electrons (2 per MO), cap at available MOs
  const totalElectrons = sub.reduce((s, a) => s + Math.max(0, ELEMENTS[a.symbol].baseValence), 0);
  const nOcc = Math.min(n, Math.ceil(totalElectrons / 2));

  // Per-atom electron density: ρ_i = Σ_occ 2·|C_ij|²
  const density = new Float64Array(n);
  for (let mo = 0; mo < nOcc; mo++)
    for (let i = 0; i < n; i++) density[i] += 2 * sortedC[i * n + mo] * sortedC[i * n + mo];

  // Wiberg Bond Index (Löwdin) — uses C_L = Cprime (eigenvectors in orthonormal Löwdin basis)
  // P_L[μ][ν] = Σ_k_occ n_k · C_L[μ][k] · C_L[ν][k]
  // WBI_AB = Σ_{μ∈A} Σ_{ν∈B} (P_L[μ][ν])²   (always ≥ 0, no negative bond orders)
  // Löwdin charge: q_A = Z_A_val - P_L[μ][μ]
  const sortedCL = new Float64Array(n * n); // Cprime sorted by energy
  for (let col = 0; col < n; col++)
    for (let row = 0; row < n; row++) sortedCL[row * n + col] = Cprime[row * n + order[col]];

  const PL = new Float64Array(n * n);
  for (let mo = 0; mo < nOcc; mo++)
    for (let mu = 0; mu < n; mu++)
      for (let nu = 0; nu < n; nu++)
        PL[mu * n + nu] += 2 * sortedCL[mu * n + mo] * sortedCL[nu * n + mo];

  // Overwrite density with Löwdin diagonal
  for (let i = 0; i < n; i++) density[i] = PL[i * n + i];

  // WBI_AB = Σ_{μ∈A} Σ_{ν∈B} P_L[μ][ν]² — one orbital per atom in this basis, so μ=i, ν=j
  const bondOrders = new Map();
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      bondOrders.set(`${sub[i].id}-${sub[j].id}`, PL[i * n + j] ** 2);

  return { energies: sortedE, coeffs: sortedC, bondOrders, density, atomIds: sub.map((a) => a.id) };
}
