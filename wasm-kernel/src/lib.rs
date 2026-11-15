/*!
 * QAS physics kernel — BAOAB Langevin integrator, Morse + LJ + Coulomb forces.
 * Pure 2D: x, y only. No z component anywhere.
 * Owns the full substep loop: 6 × Δt=0.25fs per JS frame = 1.5fs physical time.
 *
 * Atom layout (ATOM_STRIDE = 10, all in pm/fs/u/kJ·mol⁻¹):
 *   [0]  x      [1]  y
 *   [2]  vx     [3]  vy
 *   [4]  fx     [5]  fy     ← force scratch, zeroed each substep
 *   [6]  mass   [7]  charge
 *   [8]  uffD1 (kJ/mol)     [9]  uffX1 (pm)
 *
 * Bond layout (BOND_STRIDE = 5, f64):
 *   [0] a_idx  [1] b_idx  [2] De (kJ/mol)  [3] r0 (pm)  [4] alpha (Å⁻¹)
 *
 * Angle layout (ANGLE_STRIDE = 6, f64):
 *   [0] center  [1] j  [2] k  [3] cos_theta0  [4] sin2_theta0  [5] ktheta (kJ/mol/rad²)
 */

use wasm_bindgen::prelude::*;

const ATOM_STRIDE: usize = 10;
const BOND_STRIDE: usize = 5;
const ANGLE_STRIDE: usize = 6;
const DT: f64 = 0.25;
const N_SUB: usize = 6;
const C1: f64 = 0.98757860_f64; // exp(-0.05 * 0.25)  γ=0.05 fs⁻¹ → τ=20fs ≈ 2×T_vib(O-H), 90% equil in ~15 frames
const C2: f64 = 0.15713108_f64; // sqrt(1 - C1²)
const R_GAS: f64 = 0.0083144626;
const K_COUL: f64 = 138_935.458;

#[inline]
fn xorshift64(s: &mut u64) -> u64 {
    *s ^= *s << 13; *s ^= *s >> 7; *s ^= *s << 17; *s
}

#[inline]
fn normal(rng: &mut u64) -> f64 {
    let u1 = ((xorshift64(rng) >> 11) as f64 * (1.0 / (1u64 << 53) as f64)).max(1e-300);
    let u2 =  (xorshift64(rng) >> 11) as f64 * (1.0 / (1u64 << 53) as f64);
    (-2.0 * u1.ln()).sqrt() * (2.0 * std::f64::consts::PI * u2).cos()
}

fn accumulate_forces(buf: &mut [f64], snap: &[f64], n: usize, bonds: &[f64], angles: &[f64], morse_scale: f64) {
    let nb = bonds.len() / BOND_STRIDE;

    // Bonded: Morse
    for b in 0..nb {
        let i  = bonds[b*BOND_STRIDE  ] as usize;
        let j  = bonds[b*BOND_STRIDE+1] as usize;
        let de = bonds[b*BOND_STRIDE+2];
        let r0 = bonds[b*BOND_STRIDE+3];
        let al = bonds[b*BOND_STRIDE+4];
        if i >= n || j >= n { continue; }

        let dx = snap[j*ATOM_STRIDE  ] - snap[i*ATOM_STRIDE  ];
        let dy = snap[j*ATOM_STRIDE+1] - snap[i*ATOM_STRIDE+1];
        let r  = (dx*dx + dy*dy).sqrt().max(1.0);
        let nx = dx/r; let ny = dy/r;

        // α in BOND_TABLE is Å⁻¹; r and r0 are in pm → al_pm = al/100 pm⁻¹
        // Inner wall clamp: u ≥ -2.17 → ω·Δt ≤ 2 unconditionally
        let al_pm = al / 100.0;
        let u   = (al_pm * (r - r0)).max(-2.17_f64);
        let eu  = (-u).exp();
        let f   = (-2.0 * al_pm * de * (1.0 - eu) * eu * morse_scale).clamp(-500.0, 500.0);
        buf[i*ATOM_STRIDE+4] -= nx*f; buf[i*ATOM_STRIDE+5] -= ny*f;
        buf[j*ATOM_STRIDE+4] += nx*f; buf[j*ATOM_STRIDE+5] += ny*f;
    }

    // Angle: UFF cosine potential — V = kθ/(2·sin²θ₀)·(cosθ−cosθ₀)²
    // fj and fk are provably purely tangential (fj·ûj = 0 by construction).
    // fi = -(fj+fk) has radial components that compress bonds in 2D.
    // Fix: apply fj/fk only, set fi=0. Langevin bath absorbs momentum difference.
    let na = angles.len() / ANGLE_STRIDE;
    for a in 0..na {
        let ci = angles[a*ANGLE_STRIDE  ] as usize;
        let ji = angles[a*ANGLE_STRIDE+1] as usize;
        let ki = angles[a*ANGLE_STRIDE+2] as usize;
        let cos0  = angles[a*ANGLE_STRIDE+3];
        let sin2  = angles[a*ANGLE_STRIDE+4];
        let kth   = angles[a*ANGLE_STRIDE+5];
        if ci >= n || ji >= n || ki >= n { continue; }

        let jx = snap[ji*ATOM_STRIDE  ] - snap[ci*ATOM_STRIDE  ];
        let jy = snap[ji*ATOM_STRIDE+1] - snap[ci*ATOM_STRIDE+1];
        let kx = snap[ki*ATOM_STRIDE  ] - snap[ci*ATOM_STRIDE  ];
        let ky = snap[ki*ATOM_STRIDE+1] - snap[ci*ATOM_STRIDE+1];
        let rj = (jx*jx + jy*jy).sqrt().max(20.0);
        let rk = (kx*kx + ky*ky).sqrt().max(20.0);
        let ux = jx/rj; let uy = jy/rj;
        let vx = kx/rk; let vy = ky/rk;
        let cos_t = (ux*vx + uy*vy).max(-0.9999).min(0.9999);

        let r0_ref = 100.0_f64;
        let bo_j = (-((rj - r0_ref) / r0_ref).powi(2)).exp();
        let bo_k = (-((rk - r0_ref) / r0_ref).powi(2)).exp();
        let bo_scale = bo_j * bo_k;

        let k_eff = if sin2 < 1e-6 {
            kth * bo_scale
        } else {
            kth / sin2 * (cos_t - cos0) * bo_scale
        };

        let fjx = -k_eff * (vx - cos_t*ux) / rj;
        let fjy = -k_eff * (vy - cos_t*uy) / rj;
        let fkx = -k_eff * (ux - cos_t*vx) / rk;
        let fky = -k_eff * (uy - cos_t*vy) / rk;
        buf[ji*ATOM_STRIDE+4] += fjx; buf[ji*ATOM_STRIDE+5] += fjy;
        buf[ki*ATOM_STRIDE+4] += fkx; buf[ki*ATOM_STRIDE+5] += fky;
        // fi = -(fj+fk) but strip radial components along each bond to prevent
        // bond expansion in 2D. Project fi onto tangents of both bonds, apply half each.
        let fix = -(fjx + fkx);
        let fiy = -(fjy + fky);
        // tangent of j-bond at ci: perp to ux/uy
        let tj_dot = fix*ux + fiy*uy;
        let tk_dot = fix*vx + fiy*vy;
        buf[ci*ATOM_STRIDE+4] += fix - tj_dot*ux*0.5 - tk_dot*vx*0.5;
        buf[ci*ATOM_STRIDE+5] += fiy - tj_dot*uy*0.5 - tk_dot*vy*0.5;
    }

    // Non-bonded: LJ + Coulomb — exclude 1-2 and 1-3
    for i in 0..n {
        for j in (i+1)..n {
            let mut excluded = false;
            'outer: for b1 in 0..nb {
                let a1  = bonds[b1*BOND_STRIDE  ] as usize;
                let b1e = bonds[b1*BOND_STRIDE+1] as usize;
                if (a1==i && b1e==j) || (a1==j && b1e==i) { excluded = true; break; }
                let k = if a1==i { b1e } else if b1e==i { a1 } else { continue };
                for b2 in 0..nb {
                    let a2  = bonds[b2*BOND_STRIDE  ] as usize;
                    let b2e = bonds[b2*BOND_STRIDE+1] as usize;
                    if (a2==k && b2e==j) || (a2==j && b2e==k) { excluded = true; break 'outer; }
                }
            }
            if excluded { continue; }

            let dx = snap[j*ATOM_STRIDE  ] - snap[i*ATOM_STRIDE  ];
            let dy = snap[j*ATOM_STRIDE+1] - snap[i*ATOM_STRIDE+1];
            let r2 = (dx*dx + dy*dy).max(1.0);
            let r  = r2.sqrt();
            let nx = dx/r; let ny = dy/r;

            let x1i = snap[i*ATOM_STRIDE+9]; let x1j = snap[j*ATOM_STRIDE+9];
            let d1i = snap[i*ATOM_STRIDE+8]; let d1j = snap[j*ATOM_STRIDE+8];
            let x_ij = (x1i * x1j).sqrt();
            let d_ij = (d1i * d1j).sqrt();

            if r < x_ij * 3.0 {
                let safe = r.max(x_ij * 0.5);
                let sr   = x_ij / safe;
                let sr6  = sr.powi(6);
                let f_lj = ((12.0 * d_ij / safe) * (sr6*sr6 - sr6)).clamp(-500.0, 500.0);
                buf[i*ATOM_STRIDE+4] -= nx*f_lj; buf[i*ATOM_STRIDE+5] -= ny*f_lj;
                buf[j*ATOM_STRIDE+4] += nx*f_lj; buf[j*ATOM_STRIDE+5] += ny*f_lj;
            }

            let qi = snap[i*ATOM_STRIDE+7]; let qj = snap[j*ATOM_STRIDE+7];
            if qi != 0.0 && qj != 0.0 {
                let f_c = (-(K_COUL * qi * qj) / ((r2 + 400.0) * r)).clamp(-500.0, 500.0);
                buf[i*ATOM_STRIDE+4] += nx*f_c; buf[i*ATOM_STRIDE+5] += ny*f_c;
                buf[j*ATOM_STRIDE+4] -= nx*f_c; buf[j*ATOM_STRIDE+5] -= ny*f_c;
            }
        }
    }
}

#[wasm_bindgen]
pub fn baoab_step(
    atoms: &[f64],
    bonds: &[f64],
    angles: &[f64],
    n_atoms: usize,
    bath_temp: f64,
    morse_scale: f64,
    rng_seed: u64,
) -> Vec<f64> {
    let mut buf = atoms.to_vec();
    let c2 = C2;

    // Seed initial forces before the loop so the first B-half has them.
    {
        let snap = buf.clone();
        accumulate_forces(&mut buf, &snap, n_atoms, bonds, angles, morse_scale);
    }

    for sub in 0..N_SUB {
        // B-half kick
        for i in 0..n_atoms {
            let m   = buf[i*ATOM_STRIDE+6].max(1.0);
            let hdt = 0.5 * DT / m;
            buf[i*ATOM_STRIDE+2] += hdt * buf[i*ATOM_STRIDE+4];
            buf[i*ATOM_STRIDE+3] += hdt * buf[i*ATOM_STRIDE+5];
        }
        // A-half drift
        for i in 0..n_atoms {
            buf[i*ATOM_STRIDE  ] += 0.5 * DT * buf[i*ATOM_STRIDE+2];
            buf[i*ATOM_STRIDE+1] += 0.5 * DT * buf[i*ATOM_STRIDE+3];
        }
        // O — Ornstein-Uhlenbeck thermostat
        for i in 0..n_atoms {
            let m  = buf[i*ATOM_STRIDE+6].max(1.0);
            let sv = (R_GAS * bath_temp / m).sqrt();
            // splitmix64 finalizer — maps any seed (including 0) to a well-distributed u64
            let seed = rng_seed
                .wrapping_add(1)
                .wrapping_add(i as u64 * 6364136223846793005)
                .wrapping_add(sub as u64 * 1442695040888963407);
            let mut rng = seed ^ (seed >> 30);
            rng = rng.wrapping_mul(0xbf58476d1ce4e5b9);
            rng ^= rng >> 27;
            rng = rng.wrapping_mul(0x94d049bb133111eb);
            rng ^= rng >> 31;
            buf[i*ATOM_STRIDE+2] = C1*buf[i*ATOM_STRIDE+2] + c2*sv*normal(&mut rng);
            buf[i*ATOM_STRIDE+3] = C1*buf[i*ATOM_STRIDE+3] + c2*sv*normal(&mut rng);
        }
        // A-half drift
        for i in 0..n_atoms {
            buf[i*ATOM_STRIDE  ] += 0.5 * DT * buf[i*ATOM_STRIDE+2];
            buf[i*ATOM_STRIDE+1] += 0.5 * DT * buf[i*ATOM_STRIDE+3];
        }
        // Force eval at new positions
        for i in 0..n_atoms {
            buf[i*ATOM_STRIDE+4] = 0.0; buf[i*ATOM_STRIDE+5] = 0.0;
        }
        let snap = buf.clone();
        accumulate_forces(&mut buf, &snap, n_atoms, bonds, angles, morse_scale);
        // B-half kick with new forces
        for i in 0..n_atoms {
            let m   = buf[i*ATOM_STRIDE+6].max(1.0);
            let hdt = 0.5 * DT / m;
            buf[i*ATOM_STRIDE+2] += hdt * buf[i*ATOM_STRIDE+4];
            buf[i*ATOM_STRIDE+3] += hdt * buf[i*ATOM_STRIDE+5];
        }
    }

    buf
}
