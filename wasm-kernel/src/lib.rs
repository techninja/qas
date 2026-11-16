/*!
 * QAS physics kernel — BAOAB Langevin integrator, Morse + LJ + Coulomb forces.
 * Full 3D: x, y, z. z-confinement keeps atoms near the viewing plane.
 *
 * Atom layout (ATOM_STRIDE = 14, all in pm/fs/u/kJ·mol⁻¹):
 *   [0]  x      [1]  y      [2]  z
 *   [3]  vx     [4]  vy     [5]  vz
 *   [6]  fx     [7]  fy     [8]  fz   ← force scratch, zeroed each substep
 *   [9]  mass   [10] charge
 *   [11] uffD1 (kJ/mol)     [12] uffX1 (pm)
 *   [13] t_eff  ← per-atom effective bath temp (K)
 *
 * Bond layout (BOND_STRIDE = 5, f64):
 *   [0] a_idx  [1] b_idx  [2] De (kJ/mol)  [3] r0 (pm)  [4] alpha (Å⁻¹)
 *
 * Angle layout (ANGLE_STRIDE = 6, f64):
 *   [0] center  [1] j  [2] k  [3] cos_theta0  [4] sin2_theta0  [5] ktheta (kJ/mol/rad²)
 */

use wasm_bindgen::prelude::*;

const ATOM_STRIDE: usize = 14;
const BOND_STRIDE: usize = 5;
const ANGLE_STRIDE: usize = 6;
const DT: f64 = 0.25;
const N_SUB: usize = 6;
const C1: f64 = 0.98757860_f64; // exp(-0.05 * 0.25)  γ=0.05 fs⁻¹
const C2: f64 = 0.15713108_f64; // sqrt(1 - C1²)
const R_GAS: f64 = 0.0083144626;
const K_COUL: f64 = 138_935.458;
// z-confinement: F_z = -K_Z * z. K_Z = 0.006 kJ/mol/pm²
// Thermal z amplitude at 298K: sqrt(R*T/K_Z) ≈ 20pm. Period for H: ~81fs.
const K_Z: f64 = 0.006;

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

    // z-confinement: harmonic well F_z = -K_Z * z
    for i in 0..n {
        let z = snap[i*ATOM_STRIDE + 2];
        buf[i*ATOM_STRIDE + 8] -= K_Z * z;
    }

    // Bonded: Morse (3D)
    for b in 0..nb {
        let i  = bonds[b*BOND_STRIDE  ] as usize;
        let j  = bonds[b*BOND_STRIDE+1] as usize;
        let de = bonds[b*BOND_STRIDE+2];
        let r0 = bonds[b*BOND_STRIDE+3];
        let al = bonds[b*BOND_STRIDE+4];
        if i >= n || j >= n { continue; }

        let dx = snap[j*ATOM_STRIDE  ] - snap[i*ATOM_STRIDE  ];
        let dy = snap[j*ATOM_STRIDE+1] - snap[i*ATOM_STRIDE+1];
        let dz = snap[j*ATOM_STRIDE+2] - snap[i*ATOM_STRIDE+2];
        let r  = (dx*dx + dy*dy + dz*dz).sqrt().max(1.0);
        let nx = dx/r; let ny = dy/r; let nz = dz/r;

        let al_pm = al / 100.0;
        let u   = (al_pm * (r - r0)).max(-2.17_f64);
        let eu  = (-u).exp();
        let f   = (-2.0 * al_pm * de * (1.0 - eu) * eu * morse_scale).clamp(-500.0, 500.0);
        buf[i*ATOM_STRIDE+6] -= nx*f; buf[i*ATOM_STRIDE+7] -= ny*f; buf[i*ATOM_STRIDE+8] -= nz*f;
        buf[j*ATOM_STRIDE+6] += nx*f; buf[j*ATOM_STRIDE+7] += ny*f; buf[j*ATOM_STRIDE+8] += nz*f;
    }

    // Angle: UFF cosine potential (3D)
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
        let jz = snap[ji*ATOM_STRIDE+2] - snap[ci*ATOM_STRIDE+2];
        let kx = snap[ki*ATOM_STRIDE  ] - snap[ci*ATOM_STRIDE  ];
        let ky = snap[ki*ATOM_STRIDE+1] - snap[ci*ATOM_STRIDE+1];
        let kz = snap[ki*ATOM_STRIDE+2] - snap[ci*ATOM_STRIDE+2];
        let rj = (jx*jx + jy*jy + jz*jz).sqrt().max(20.0);
        let rk = (kx*kx + ky*ky + kz*kz).sqrt().max(20.0);
        let ux = jx/rj; let uy = jy/rj; let uz = jz/rj;
        let vx = kx/rk; let vy = ky/rk; let vz = kz/rk;
        let cos_t = (ux*vx + uy*vy + uz*vz).max(-0.9999).min(0.9999);

        let r0_ref = 100.0_f64;
        let bo_j = (-(((rj - r0_ref) / r0_ref) * ((rj - r0_ref) / r0_ref))).exp();
        let bo_k = (-(((rk - r0_ref) / r0_ref) * ((rk - r0_ref) / r0_ref))).exp();
        let bo_scale = bo_j * bo_k;

        let k_eff = if sin2 < 1e-6 {
            kth * bo_scale
        } else {
            kth / sin2 * (cos_t - cos0) * bo_scale
        };

        // In 3D, fi = -(fj+fk) is correct — out-of-plane motion absorbs radial component
        let fjx = -k_eff * (vx - cos_t*ux) / rj;
        let fjy = -k_eff * (vy - cos_t*uy) / rj;
        let fjz = -k_eff * (vz - cos_t*uz) / rj;
        let fkx = -k_eff * (ux - cos_t*vx) / rk;
        let fky = -k_eff * (uy - cos_t*vy) / rk;
        let fkz = -k_eff * (uz - cos_t*vz) / rk;
        buf[ji*ATOM_STRIDE+6] += fjx; buf[ji*ATOM_STRIDE+7] += fjy; buf[ji*ATOM_STRIDE+8] += fjz;
        buf[ki*ATOM_STRIDE+6] += fkx; buf[ki*ATOM_STRIDE+7] += fky; buf[ki*ATOM_STRIDE+8] += fkz;
        // fi = -(fj+fk), strip radial components along each bond to prevent
        // bond expansion. Works correctly in 3D.
        let fix = -(fjx + fkx);
        let fiy = -(fjy + fky);
        let fiz = -(fjz + fkz);
        let tj_dot = fix*ux + fiy*uy + fiz*uz;
        let tk_dot = fix*vx + fiy*vy + fiz*vz;
        buf[ci*ATOM_STRIDE+6] += fix - tj_dot*ux*0.5 - tk_dot*vx*0.5;
        buf[ci*ATOM_STRIDE+7] += fiy - tj_dot*uy*0.5 - tk_dot*vy*0.5;
        buf[ci*ATOM_STRIDE+8] += fiz - tj_dot*uz*0.5 - tk_dot*vz*0.5;
    }

    // Non-bonded: LJ + Coulomb (3D) — exclude 1-2 and 1-3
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
            let dz = snap[j*ATOM_STRIDE+2] - snap[i*ATOM_STRIDE+2];
            let r2 = (dx*dx + dy*dy + dz*dz).max(1.0);
            let r  = r2.sqrt();
            let nx = dx/r; let ny = dy/r; let nz = dz/r;

            let x1i = snap[i*ATOM_STRIDE+12]; let x1j = snap[j*ATOM_STRIDE+12];
            let d1i = snap[i*ATOM_STRIDE+11]; let d1j = snap[j*ATOM_STRIDE+11];
            let x_ij = (x1i * x1j).sqrt();
            let d_ij = (d1i * d1j).sqrt();

            if r < x_ij * 3.0 {
                let safe = r.max(x_ij * 0.5);
                let sr   = x_ij / safe;
                let sr6  = sr.powi(6);
                let f_lj = ((12.0 * d_ij / safe) * (sr6*sr6 - sr6)).clamp(-500.0, 500.0);
                buf[i*ATOM_STRIDE+6] -= nx*f_lj; buf[i*ATOM_STRIDE+7] -= ny*f_lj; buf[i*ATOM_STRIDE+8] -= nz*f_lj;
                buf[j*ATOM_STRIDE+6] += nx*f_lj; buf[j*ATOM_STRIDE+7] += ny*f_lj; buf[j*ATOM_STRIDE+8] += nz*f_lj;
            }

            let qi = snap[i*ATOM_STRIDE+10]; let qj = snap[j*ATOM_STRIDE+10];
            if qi != 0.0 && qj != 0.0 {
                let f_c = (-(K_COUL * qi * qj) / ((r2 + 400.0) * r)).clamp(-500.0, 500.0);
                buf[i*ATOM_STRIDE+6] += nx*f_c; buf[i*ATOM_STRIDE+7] += ny*f_c; buf[i*ATOM_STRIDE+8] += nz*f_c;
                buf[j*ATOM_STRIDE+6] -= nx*f_c; buf[j*ATOM_STRIDE+7] -= ny*f_c; buf[j*ATOM_STRIDE+8] -= nz*f_c;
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
        // B-half kick (x, y, z)
        for i in 0..n_atoms {
            let m   = buf[i*ATOM_STRIDE+9].max(1.0);
            let hdt = 0.5 * DT / m;
            buf[i*ATOM_STRIDE+3] += hdt * buf[i*ATOM_STRIDE+6];
            buf[i*ATOM_STRIDE+4] += hdt * buf[i*ATOM_STRIDE+7];
            buf[i*ATOM_STRIDE+5] += hdt * buf[i*ATOM_STRIDE+8];
        }
        // A-half drift
        for i in 0..n_atoms {
            buf[i*ATOM_STRIDE  ] += 0.5 * DT * buf[i*ATOM_STRIDE+3];
            buf[i*ATOM_STRIDE+1] += 0.5 * DT * buf[i*ATOM_STRIDE+4];
            buf[i*ATOM_STRIDE+2] += 0.5 * DT * buf[i*ATOM_STRIDE+5];
        }
        // O — Ornstein-Uhlenbeck thermostat (x, y, z), per-atom t_eff
        for i in 0..n_atoms {
            let m     = buf[i*ATOM_STRIDE+9].max(1.0);
            let t_eff = buf[i*ATOM_STRIDE+13].max(0.0);
            let sv    = (R_GAS * t_eff / m).sqrt();
            let seed = rng_seed
                .wrapping_add(1)
                .wrapping_add(i as u64 * 6364136223846793005)
                .wrapping_add(sub as u64 * 1442695040888963407);
            let mut rng = seed ^ (seed >> 30);
            rng = rng.wrapping_mul(0xbf58476d1ce4e5b9);
            rng ^= rng >> 27;
            rng = rng.wrapping_mul(0x94d049bb133111eb);
            rng ^= rng >> 31;
            buf[i*ATOM_STRIDE+3] = C1*buf[i*ATOM_STRIDE+3] + c2*sv*normal(&mut rng);
            buf[i*ATOM_STRIDE+4] = C1*buf[i*ATOM_STRIDE+4] + c2*sv*normal(&mut rng);
            buf[i*ATOM_STRIDE+5] = C1*buf[i*ATOM_STRIDE+5] + c2*sv*normal(&mut rng);
        }
        // A-half drift
        for i in 0..n_atoms {
            buf[i*ATOM_STRIDE  ] += 0.5 * DT * buf[i*ATOM_STRIDE+3];
            buf[i*ATOM_STRIDE+1] += 0.5 * DT * buf[i*ATOM_STRIDE+4];
            buf[i*ATOM_STRIDE+2] += 0.5 * DT * buf[i*ATOM_STRIDE+5];
        }
        // Force eval at new positions
        for i in 0..n_atoms {
            buf[i*ATOM_STRIDE+6] = 0.0; buf[i*ATOM_STRIDE+7] = 0.0; buf[i*ATOM_STRIDE+8] = 0.0;
        }
        let snap = buf.clone();
        accumulate_forces(&mut buf, &snap, n_atoms, bonds, angles, morse_scale);
        // B-half kick with new forces
        for i in 0..n_atoms {
            let m   = buf[i*ATOM_STRIDE+9].max(1.0);
            let hdt = 0.5 * DT / m;
            buf[i*ATOM_STRIDE+3] += hdt * buf[i*ATOM_STRIDE+6];
            buf[i*ATOM_STRIDE+4] += hdt * buf[i*ATOM_STRIDE+7];
            buf[i*ATOM_STRIDE+5] += hdt * buf[i*ATOM_STRIDE+8];
        }
    }

    buf
}
