/**
 * Extended Hückel Theory solver — orbital energies, MO coefficients, bond orders.
 * Operates on the bonded cluster containing up to 8 atoms.
 * @module sim/ehtSolver
 */

import { ELEMENTS } from '#data/elements.js';
import { jacobi, loewdinInvSqrt, matMul } from '#utils/matrixMath.js';

const K_WH = 1.75; // Wolfsberg-Helmholtz constant

/**
 * Distance between two atoms in sim pixels, converted to Bohr via 0.56 px/pm → pm → Bohr.
 * 1 Bohr = 52.9 pm. Scale: px → pm via /0.56, pm → Bohr via /52.9
 */
function distBohr(a, b) {
  const px = Math.hypot(b.x - a.x, b.y - a.y);
  return px / (0.56 * 52.9);
}

/**
 * Slater-type overlap integral approximation: S_ij = exp(-ζ_avg * r²_bohr * 0.3)
 * Simplified but captures the exponential decay correctly.
 */
function overlapSTO(zetaA, zetaB, rBohr) {
  const zetaAvg = (zetaA + zetaB) * 0.5;
  return Math.exp(-zetaAvg * rBohr * rBohr * 0.18);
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

  // Bond orders: P_ij = Σ_occ 2·C_i·S_ij·C_j (Mulliken, overlap-weighted)
  const bondOrders = new Map();
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      let p = 0;
      for (let mo = 0; mo < nOcc; mo++)
        p += 2 * sortedC[i * n + mo] * S[i * n + j] * sortedC[j * n + mo];
      bondOrders.set(`${sub[i].id}-${sub[j].id}`, p);
    }

  return { energies: sortedE, coeffs: sortedC, bondOrders, density, atomIds: sub.map((a) => a.id) };
}
