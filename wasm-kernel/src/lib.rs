/*!
 * QAS physics kernel — pairwise LJ vdW + Coulomb forces in 3D.
 * Bond forces, Verlet integration, and bond formation stay in JS.
 *
 * Atom layout (stride = 12):
 *   [0] x  [1] y  [2] vx  [3] vy  [4] vz  [5] z
 *   [6] mass  [7] charge  [8] epsilon  [9] sigma (px)  [10] IP  [11] maxBonds
 *
 * Bonded pairs (stride = 2): [0] atom_a_idx  [1] atom_b_idx
 */

use wasm_bindgen::prelude::*;

const ATOM_STRIDE: usize = 12;
const KJ_MOL_TO_EV: f64 = 0.010364;

#[wasm_bindgen]
pub fn apply_pair_forces(atoms: &[f64], bonded_pairs: &[u32], n_atoms: usize) -> Vec<f64> {
    let mut buf = atoms.to_vec();
    let snap: Vec<f64> = atoms.to_vec();
    let n_pairs = bonded_pairs.len() / 2;

    for i in 0..n_atoms {
        for j in (i + 1)..n_atoms {
            let mut is_bonded = false;
            for p in 0..n_pairs {
                let a = bonded_pairs[p * 2] as usize;
                let b = bonded_pairs[p * 2 + 1] as usize;
                if (a == i && b == j) || (a == j && b == i) { is_bonded = true; break; }
            }
            if is_bonded { continue; }

            let dx = snap[j * ATOM_STRIDE] - snap[i * ATOM_STRIDE];
            let dy = snap[j * ATOM_STRIDE + 1] - snap[i * ATOM_STRIDE + 1];
            let dz = snap[j * ATOM_STRIDE + 5] - snap[i * ATOM_STRIDE + 5];
            let dist = (dx * dx + dy * dy + dz * dz).sqrt().max(1.0);
            let nx = dx / dist; let ny = dy / dist; let nz = dz / dist;

            let eps_i = snap[i * ATOM_STRIDE + 8];
            let eps_j = snap[j * ATOM_STRIDE + 8];
            let sig_i = snap[i * ATOM_STRIDE + 9];
            let sig_j = snap[j * ATOM_STRIDE + 9];
            let noble_i = snap[i * ATOM_STRIDE + 11] as i32 == 0;
            let noble_j = snap[j * ATOM_STRIDE + 11] as i32 == 0;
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
                let mi = snap[i * ATOM_STRIDE + 6].max(1.0);
                let mj = snap[j * ATOM_STRIDE + 6].max(1.0);
                buf[i * ATOM_STRIDE + 2] -= nx * f / (mi * 0.25);
                buf[i * ATOM_STRIDE + 3] -= ny * f / (mi * 0.25);
                buf[i * ATOM_STRIDE + 4] -= nz * f / (mi * 0.25);
                buf[j * ATOM_STRIDE + 2] += nx * f / (mj * 0.25);
                buf[j * ATOM_STRIDE + 3] += ny * f / (mj * 0.25);
                buf[j * ATOM_STRIDE + 4] += nz * f / (mj * 0.25);
            }

            let qi = snap[i * ATOM_STRIDE + 7];
            let qj = snap[j * ATOM_STRIDE + 7];
            if qi != 0.0 && qj != 0.0 && dist < 240.0 {
                let cf = -(qi * qj * 18.0) / (dist * dist).max(400.0);
                let mi = snap[i * ATOM_STRIDE + 6].max(1.0);
                let mj = snap[j * ATOM_STRIDE + 6].max(1.0);
                buf[i * ATOM_STRIDE + 2] += nx * cf / (mi * 0.3);
                buf[i * ATOM_STRIDE + 3] += ny * cf / (mi * 0.3);
                buf[i * ATOM_STRIDE + 4] += nz * cf / (mi * 0.3);
                buf[j * ATOM_STRIDE + 2] -= nx * cf / (mj * 0.3);
                buf[j * ATOM_STRIDE + 3] -= ny * cf / (mj * 0.3);
                buf[j * ATOM_STRIDE + 4] -= nz * cf / (mj * 0.3);
            }
        }
    }

    buf
}
