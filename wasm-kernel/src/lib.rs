/*!
 * QAS physics kernel — Verlet integration, Morse potential, Lennard-Jones vdW.
 * Units: positions in pm, velocities in pm/fs, masses in amu, energies in eV.
 * Atom layout in f64 slice (stride = ATOM_STRIDE):
 *   [0] x  [1] y  [2] vx  [3] vy  [4] mass  [5] charge
 *   [6] epsilon (kJ/mol)  [7] sigma (pm)  [8] IP (eV)  [9] maxBonds (f64 cast)
 */

use wasm_bindgen::prelude::*;

const ATOM_STRIDE: usize = 10;

// Unit conversion: 1 eV/pm → amu·pm/fs²
// F(eV/pm) × 9648.5 = F(amu·pm/fs²)
const EV_PM_TO_AMU_PM_FS2: f64 = 9648.5;
// kJ/mol → eV
const KJ_MOL_TO_EV: f64 = 0.010364;

/// Bond layout in f64 slice (stride = BOND_STRIDE):
///   [0] atom_a  [1] atom_b  [2] De (kJ/mol)  [3] r0 (pm)  [4] alpha (Å⁻¹)
const BOND_STRIDE: usize = 5;

#[wasm_bindgen]
pub fn step_physics(
    atoms: &mut [f64],
    bonds: &[f64],
    n_atoms: usize,
    n_bonds: usize,
    dt: f64,        // fs
    width: f64,     // pm (canvas width in pm)
    height: f64,    // pm
    pad: f64,       // pm boundary pad
    morse_scale: f64,
) {
    // --- Morse bond forces ---
    for bi in 0..n_bonds {
        let b = &bonds[bi * BOND_STRIDE..bi * BOND_STRIDE + BOND_STRIDE];
        let ia = b[0] as usize;
        let ib = b[1] as usize;
        let de = b[2] * KJ_MOL_TO_EV;   // eV
        let r0 = b[3];                   // pm
        let alpha = b[4] * 100.0;        // Å⁻¹ → pm⁻¹  (1 Å⁻¹ = 0.01 pm⁻¹)

        let ax = atoms[ia * ATOM_STRIDE];
        let ay = atoms[ia * ATOM_STRIDE + 1];
        let bx = atoms[ib * ATOM_STRIDE];
        let by = atoms[ib * ATOM_STRIDE + 1];

        let dx = bx - ax;
        let dy = by - ay;
        let dist = (dx * dx + dy * dy).sqrt().max(1.0);
        let nx = dx / dist;
        let ny = dy / dist;

        let s = dist - r0;
        let e = (-alpha * s).exp();
        // dV/dr = 2α·De·e^{-αs}·(1 - e^{-αs}), positive = repulsive at r<r0
        let f_ev_pm = 2.0 * alpha * de * e * (1.0 - e) * morse_scale;
        let f = f_ev_pm * EV_PM_TO_AMU_PM_FS2;

        let ma = atoms[ia * ATOM_STRIDE + 4].max(1.0);
        let mb = atoms[ib * ATOM_STRIDE + 4].max(1.0);

        atoms[ia * ATOM_STRIDE + 2] += nx * f / (ma.sqrt() * 0.6);
        atoms[ia * ATOM_STRIDE + 3] += ny * f / (ma.sqrt() * 0.6);
        atoms[ib * ATOM_STRIDE + 2] -= nx * f / (mb.sqrt() * 0.6);
        atoms[ib * ATOM_STRIDE + 3] -= ny * f / (mb.sqrt() * 0.6);
    }

    // --- Pairwise LJ + Coulomb (unbonded pairs) ---
    // Build bonded-pair set as flat list of (min,max) pairs
    let mut bonded_pairs: Vec<(usize, usize)> = Vec::with_capacity(n_bonds);
    for bi in 0..n_bonds {
        let ia = bonds[bi * BOND_STRIDE] as usize;
        let ib = bonds[bi * BOND_STRIDE + 1] as usize;
        bonded_pairs.push((ia.min(ib), ia.max(ib)));
    }

    for i in 0..n_atoms {
        for j in (i + 1)..n_atoms {
            let pair = (i, j);
            if bonded_pairs.contains(&pair) { continue; }

            let ix = atoms[i * ATOM_STRIDE];
            let iy = atoms[i * ATOM_STRIDE + 1];
            let jx = atoms[j * ATOM_STRIDE];
            let jy = atoms[j * ATOM_STRIDE + 1];

            let dx = jx - ix;
            let dy = jy - iy;
            let dist = (dx * dx + dy * dy).sqrt().max(1.0);
            let nx = dx / dist;
            let ny = dy / dist;

            let eps_i = atoms[i * ATOM_STRIDE + 6];
            let eps_j = atoms[j * ATOM_STRIDE + 6];
            let sig_i = atoms[i * ATOM_STRIDE + 7];
            let sig_j = atoms[j * ATOM_STRIDE + 7];
            let max_bonds_i = atoms[i * ATOM_STRIDE + 9] as i32;
            let max_bonds_j = atoms[j * ATOM_STRIDE + 9] as i32;

            let noble_i = max_bonds_i == 0;
            let noble_j = max_bonds_j == 0;
            let mixed_noble = noble_i != noble_j;

            // Lorentz-Berthelot mixing
            let sigma = (sig_i + sig_j) * 0.5;
            let eps = (eps_i * eps_j).sqrt() * KJ_MOL_TO_EV; // eV
            let cutoff = sigma * 3.5;

            if dist < cutoff {
                let safe = dist.max(sigma * 0.55);
                let sr = sigma / safe;
                let sr6 = sr.powi(6);
                let scale = if mixed_noble { 1.5 } else { 8.0 };
                let raw = (24.0 * eps / safe) * (2.0 * sr6 * sr6 - sr6) * scale;
                let f = raw.clamp(-2.0, 2.0) * EV_PM_TO_AMU_PM_FS2;

                let mi = atoms[i * ATOM_STRIDE + 4].max(1.0);
                let mj = atoms[j * ATOM_STRIDE + 4].max(1.0);

                atoms[i * ATOM_STRIDE + 2] -= nx * f / (mi * 0.25);
                atoms[i * ATOM_STRIDE + 3] -= ny * f / (mi * 0.25);
                atoms[j * ATOM_STRIDE + 2] += nx * f / (mj * 0.25);
                atoms[j * ATOM_STRIDE + 3] += ny * f / (mj * 0.25);
            }

            // Coulomb
            let qi = atoms[i * ATOM_STRIDE + 5];
            let qj = atoms[j * ATOM_STRIDE + 5];
            if qi != 0.0 && qj != 0.0 && dist < 240.0 {
                let cf = -(qi * qj * 18.0) / (dist * dist).max(400.0) * EV_PM_TO_AMU_PM_FS2;
                let mi = atoms[i * ATOM_STRIDE + 4].max(1.0);
                let mj = atoms[j * ATOM_STRIDE + 4].max(1.0);
                atoms[i * ATOM_STRIDE + 2] += nx * cf / (mi * 0.3);
                atoms[i * ATOM_STRIDE + 3] += ny * cf / (mi * 0.3);
                atoms[j * ATOM_STRIDE + 2] -= nx * cf / (mj * 0.3);
                atoms[j * ATOM_STRIDE + 3] -= ny * cf / (mj * 0.3);
            }
        }
    }

    // --- Verlet integration + boundary ---
    for i in 0..n_atoms {
        let vx = atoms[i * ATOM_STRIDE + 2];
        let vy = atoms[i * ATOM_STRIDE + 3];
        atoms[i * ATOM_STRIDE] += vx * dt;
        atoms[i * ATOM_STRIDE + 1] += vy * dt;

        // Boundary reflection
        if atoms[i * ATOM_STRIDE] < pad {
            atoms[i * ATOM_STRIDE] = pad;
            atoms[i * ATOM_STRIDE + 2] = vx.abs() * 0.8;
        } else if atoms[i * ATOM_STRIDE] > width - pad {
            atoms[i * ATOM_STRIDE] = width - pad;
            atoms[i * ATOM_STRIDE + 2] = -vx.abs() * 0.8;
        }
        if atoms[i * ATOM_STRIDE + 1] < pad {
            atoms[i * ATOM_STRIDE + 1] = pad;
            atoms[i * ATOM_STRIDE + 3] = vy.abs() * 0.8;
        } else if atoms[i * ATOM_STRIDE + 1] > height - pad {
            atoms[i * ATOM_STRIDE + 1] = height - pad;
            atoms[i * ATOM_STRIDE + 3] = -vy.abs() * 0.8;
        }
    }
}
