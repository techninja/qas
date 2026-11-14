/*!
 * QAS physics kernel — pairwise LJ vdW + Coulomb forces only.
 * Bond forces, Verlet integration, and bond formation stay in JS.
 * Works in sim-pixel units matching JS physics exactly.
 *
 * Atom layout (stride = 10):
 *   [0] x  [1] y  [2] vx  [3] vy  [4] mass  [5] charge
 *   [6] epsilon  [7] sigma (px)  [8] IP (eV)  [9] maxBonds
 *
 * Bond layout (stride = 2): [0] atom_a_idx  [1] atom_b_idx
 * (only indices needed — just to skip bonded pairs)
 */

use wasm_bindgen::prelude::*;

const ATOM_STRIDE: usize = 10;
const KJ_MOL_TO_EV: f64 = 0.010364;

#[wasm_bindgen]
pub fn apply_pair_forces(atoms: &[f64], bonded_pairs: &[u32], n_atoms: usize) -> Vec<f64> {
    let mut buf = atoms.to_vec();
    let snap: Vec<f64> = atoms.to_vec();

    let n_pairs = bonded_pairs.len() / 2;

    for i in 0..n_atoms {
        for j in (i + 1)..n_atoms {
            // Skip bonded pairs
            let mut is_bonded = false;
            for p in 0..n_pairs {
                let a = bonded_pairs[p * 2] as usize;
                let b = bonded_pairs[p * 2 + 1] as usize;
                if (a == i && b == j) || (a == j && b == i) {
                    is_bonded = true;
                    break;
                }
            }
            if is_bonded { continue; }

            let dx = snap[j * ATOM_STRIDE] - snap[i * ATOM_STRIDE];
            let dy = snap[j * ATOM_STRIDE + 1] - snap[i * ATOM_STRIDE + 1];
            let dist = (dx * dx + dy * dy).sqrt().max(1.0);
            let nx = dx / dist;
            let ny = dy / dist;

            let eps_i = snap[i * ATOM_STRIDE + 6];
            let eps_j = snap[j * ATOM_STRIDE + 6];
            let sig_i = snap[i * ATOM_STRIDE + 7];
            let sig_j = snap[j * ATOM_STRIDE + 7];
            let noble_i = snap[i * ATOM_STRIDE + 9] as i32 == 0;
            let noble_j = snap[j * ATOM_STRIDE + 9] as i32 == 0;
            let mixed_noble = noble_i != noble_j;

            let sigma = (sig_i + sig_j) * 0.5;
            let eps = (eps_i * eps_j).sqrt() * KJ_MOL_TO_EV;
            let cutoff = sigma * 3.5;

            if dist < cutoff {
                let safe = dist.max(sigma * 0.55);
                let sr = sigma / safe;
                let sr6 = sr.powi(6);
                let scale = if mixed_noble { 1.5 } else { 8.0 };
                let raw = (24.0 * eps / safe) * (2.0 * sr6 * sr6 - sr6) * scale;
                let f = raw.clamp(-2.0, 2.0);

                let mi = snap[i * ATOM_STRIDE + 4].max(1.0);
                let mj = snap[j * ATOM_STRIDE + 4].max(1.0);

                buf[i * ATOM_STRIDE + 2] -= nx * f / (mi * 0.25);
                buf[i * ATOM_STRIDE + 3] -= ny * f / (mi * 0.25);
                buf[j * ATOM_STRIDE + 2] += nx * f / (mj * 0.25);
                buf[j * ATOM_STRIDE + 3] += ny * f / (mj * 0.25);
            }

            // Coulomb
            let qi = snap[i * ATOM_STRIDE + 5];
            let qj = snap[j * ATOM_STRIDE + 5];
            if qi != 0.0 && qj != 0.0 && dist < 240.0 {
                let cf = -(qi * qj * 18.0) / (dist * dist).max(400.0);
                let mi = snap[i * ATOM_STRIDE + 4].max(1.0);
                let mj = snap[j * ATOM_STRIDE + 4].max(1.0);
                buf[i * ATOM_STRIDE + 2] += nx * cf / (mi * 0.3);
                buf[i * ATOM_STRIDE + 3] += ny * cf / (mi * 0.3);
                buf[j * ATOM_STRIDE + 2] -= nx * cf / (mj * 0.3);
                buf[j * ATOM_STRIDE + 3] -= ny * cf / (mj * 0.3);
            }
        }
    }

    buf
}
