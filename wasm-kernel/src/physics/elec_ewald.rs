// QAS physics — Ewald summation, k-space part (realism-expansion Component 8,
// Req 22.1, 22.4, G16).
//
// The Ewald energy of point charges qᵢ in a periodic box of volume V is
//   E = E_real + E_recip + E_self + E_bg
//   E_real  = Σ_{i<j, r<R_CUT} K·qᵢqⱼ·erfc(αr)/r      (pair list, `elec::Kernel`)
//   E_recip = (4πK/V)·Σ_{k in half space, 0<|k|≤k_c} e^{−k²/4α²}/k²·|S(k)|²,
//             S(k) = Σᵢ qᵢ·e^{ik·rᵢ},  k = 2π(n_x/L_x, n_y/L_y, n_z/L_z)
//   E_self  = −K·α/√π·Σqᵢ²
//   E_bg    = −πK·(Σqᵢ)²/(2Vα²)                        (neutralizing background)
// Excluded (1-2/1-3) pairs get −K·qᵢqⱼ·erf(αr)/r on the pair list instead of
// the erfc term (`Kernel::ewald_excluded`), so their total interaction is 0.
//
// k_c is set by e^{−k_c²/4α²} = `EWALD_TOL` (10⁻⁶), so the number of k
// vectors per axis is n_max = ⌊k_c·L/2π⌋. e^{ik·r} is built per atom from
// per-axis tables cos/sin(n·g·x), n = 0..n_max, filled by the recurrence
// e^{inθ} = e^{i(n−1)θ}·e^{iθ} (one libm cos/sin per atom and axis). The
// tables are preallocated for `KMAX_CAP`; `check_box` rejects a box that
// needs more at scene load (design error table).
//
// All transcendentals go through `libm` and every sum runs in slot order, so
// the CLI and wasm builds agree bit for bit.
use super::elec::Elec;
use super::types::{ATOM_STRIDE, K_COUL, MAX_ATOMS};

/// Per-axis capacity of the e^{ik·r} tables (n = 0..=KMAX_CAP), the largest
/// `kmax` a preset may name (design buffer table: `cap × 33`).
pub const KMAX_CAP: usize = 32;
/// Reciprocal-sum truncation: k vectors with e^{−k²/4α²} below this are dropped.
pub const EWALD_TOL: f64 = 1e-6;
const TAU: f64 = std::f64::consts::TAU;
const PI: f64 = std::f64::consts::PI;
const SQRT_PI: f64 = 1.772_453_850_905_516;

/// Reciprocal cutoff k_c = 2α·√(ln(1/EWALD_TOL)) (1/pm).
pub fn k_cut(alpha: f64) -> f64 {
    2.0 * alpha * libm::sqrt(-libm::log(EWALD_TOL))
}

/// Largest n on an axis of length `l` (pm) with 2πn/l ≤ k_c.
fn n_max(kc: f64, l: f64) -> usize {
    libm::floor(kc * l / TAU) as usize
}

/// Per-axis table size a box `w × h × d` needs: max over the axes of ⌊k_c·L/2π⌋.
pub fn needed_kmax(alpha: f64, w: f64, h: f64, d: f64) -> usize {
    let kc = k_cut(alpha);
    n_max(kc, w).max(n_max(kc, h)).max(n_max(kc, d))
}

/// Scene-load check of an Electrostatics_Solver method against a box
/// (d = 0: z not periodic). Ok for every method but Ewald; for Ewald, Err
/// naming the box and the needed `kmax` when the box is not 3D periodic or
/// needs more than the preset's `kmax` (at most `KMAX_CAP`).
pub fn check_box(elec: &Elec, w: f64, h: f64, d: f64) -> Result<(), String> {
    let Elec::Ewald { alpha_per_pm, kmax } = *elec else { return Ok(()) };
    if d <= 0.0 {
        return Err(format!("Ewald summation needs a 3D periodic box; the box is {w} × {h} pm with no periodic z"));
    }
    let have = (kmax as usize).min(KMAX_CAP);
    let need = needed_kmax(alpha_per_pm, w, h, d);
    if need > have {
        return Err(format!("Ewald kmax buffer too small for the box {w} × {h} × {d} pm: \
                            needs kmax {need} (α = {alpha_per_pm} /pm), buffer holds {have}"));
    }
    Ok(())
}

/// Preallocated k-space buffers (structure of arrays, D26). The per-axis
/// tables are n-major, `[n·MAX_ATOMS + m]` with m the index of a charged atom
/// in `idx`, so the inner atom loops read contiguous memory.
pub struct EwaldScratch {
    /// Slots of the charged active atoms, in slot order (first `n` used).
    pub idx: Vec<u16>,
    /// Charge of each `idx` entry.
    pub q: Vec<f64>,
    pub cos_x: Vec<f64>, pub sin_x: Vec<f64>,
    pub cos_y: Vec<f64>, pub sin_y: Vec<f64>,
    pub cos_z: Vec<f64>, pub sin_z: Vec<f64>,
    /// e^{i(k_x x + k_y y)} of each charged atom for the current (n_x, n_y).
    pub cos_xy: Vec<f64>, pub sin_xy: Vec<f64>,
    /// Reciprocal force on each charged atom, `[3m + axis]`.
    pub f: Vec<f64>,
}

impl EwaldScratch {
    pub fn new() -> Self {
        let t = MAX_ATOMS * (KMAX_CAP + 1);
        EwaldScratch {
            idx: vec![0u16; MAX_ATOMS], q: vec![0.0; MAX_ATOMS],
            cos_x: vec![0.0; t], sin_x: vec![0.0; t],
            cos_y: vec![0.0; t], sin_y: vec![0.0; t],
            cos_z: vec![0.0; t], sin_z: vec![0.0; t],
            cos_xy: vec![0.0; MAX_ATOMS], sin_xy: vec![0.0; MAX_ATOMS],
            f: vec![0.0; MAX_ATOMS * 3],
        }
    }
}

impl Default for EwaldScratch {
    fn default() -> Self { Self::new() }
}

/// cos/sin(n·g·xₘ) for n = 0..=nmax of axis `axis` of the charged atoms.
fn fill_axis(c: &mut [f64], s: &mut [f64], atoms: &[f64], idx: &[u16], axis: usize, g: f64, nmax: usize) {
    for (m, &i) in idx.iter().enumerate() {
        let th = g * atoms[i as usize * ATOM_STRIDE + axis];
        let (c1, s1) = (libm::cos(th), libm::sin(th));
        c[m] = 1.0; s[m] = 0.0;
        let (mut cp, mut sp) = (1.0, 0.0);
        for n in 1..=nmax {
            let (cn, sn) = (cp * c1 - sp * s1, sp * c1 + cp * s1);
            c[n * MAX_ATOMS + m] = cn; s[n * MAX_ATOMS + m] = sn;
            cp = cn; sp = sn;
        }
    }
}

/// Reciprocal sum, self and background terms of the Ewald energy for the
/// active atoms `slots` of `atoms` (positions at `[0..3]`, charges at `[10]`)
/// in the box `w × h × d` (d > 0) with damping `alpha` (1/pm). Adds the
/// reciprocal forces to `atoms[6..9]` and returns `(energy, virial)` in
/// kJ/mol, the virial as −3V·dE/dV (the convention of `State::virial`).
/// Per-axis n is capped at min(`kmax`, `KMAX_CAP`). Allocation-free.
pub fn reciprocal(atoms: &mut [f64], slots: &[usize], w: f64, h: f64, d: f64,
                  alpha: f64, kmax: u16, sc: &mut EwaldScratch) -> (f64, f64) {
    let _t = super::phase::span(super::phase::Phase::Elec);
    let mut n = 0usize;
    let (mut q_sum, mut q2_sum) = (0.0f64, 0.0f64);
    for &i in slots {
        let q = atoms[i * ATOM_STRIDE + 10];
        if q == 0.0 { continue; }
        sc.idx[n] = i as u16; sc.q[n] = q; n += 1;
        q_sum += q; q2_sum += q * q;
    }
    if n == 0 || d <= 0.0 { return (0.0, 0.0); }
    let vol = w * h * d;
    let kc = k_cut(alpha);
    let kc2 = kc * kc;
    let cap = (kmax as usize).min(KMAX_CAP);
    let (mx, my, mz) = (n_max(kc, w).min(cap), n_max(kc, h).min(cap), n_max(kc, d).min(cap));
    let (gx, gy, gz) = (TAU / w, TAU / h, TAU / d);
    let EwaldScratch { idx, q, cos_x, sin_x, cos_y, sin_y, cos_z, sin_z, cos_xy, sin_xy, f } = sc;
    let (idx, q) = (&idx[..n], &q[..n]);
    fill_axis(cos_x, sin_x, atoms, idx, 0, gx, mx);
    fill_axis(cos_y, sin_y, atoms, idx, 1, gy, my);
    fill_axis(cos_z, sin_z, atoms, idx, 2, gz, mz);
    f[..3 * n].fill(0.0);

    // Half space: n_x > 0; n_x = 0, n_y > 0; n_x = n_y = 0, n_z > 0.
    let a = 4.0 * PI * K_COUL / vol;
    let inv_4a2 = 1.0 / (4.0 * alpha * alpha);
    let inv_2a2 = 1.0 / (2.0 * alpha * alpha);
    let (mut e, mut vir) = (0.0f64, 0.0f64);
    for nx in 0..=mx {
        let kx = nx as f64 * gx;
        let ny_lo = if nx == 0 { 0 } else { -(my as i64) };
        for ny in ny_lo..=my as i64 {
            let ky = ny as f64 * gy;
            let kxy2 = kx * kx + ky * ky;
            if kxy2 > kc2 { continue; }
            let (ay, sy) = (ny.unsigned_abs() as usize * MAX_ATOMS, if ny < 0 { -1.0 } else { 1.0 });
            let bx = nx * MAX_ATOMS;
            for m in 0..n {
                let (cx, sx) = (cos_x[bx + m], sin_x[bx + m]);
                let (cy, syv) = (cos_y[ay + m], sy * sin_y[ay + m]);
                cos_xy[m] = cx * cy - sx * syv;
                sin_xy[m] = sx * cy + cx * syv;
            }
            let nz_lo = if nx == 0 && ny == 0 { 1 } else { -(mz as i64) };
            for nz in nz_lo..=mz as i64 {
                let kz = nz as f64 * gz;
                let k2 = kxy2 + kz * kz;
                if k2 > kc2 { continue; }
                let (az, sz) = (nz.unsigned_abs() as usize * MAX_ATOMS, if nz < 0 { -1.0 } else { 1.0 });
                // S(k) = Σ q·e^{ik·r}.
                let (mut sr, mut si) = (0.0f64, 0.0f64);
                for m in 0..n {
                    let (cz, szv) = (cos_z[az + m], sz * sin_z[az + m]);
                    let c = cos_xy[m] * cz - sin_xy[m] * szv;
                    let s = sin_xy[m] * cz + cos_xy[m] * szv;
                    sr += q[m] * c; si += q[m] * s;
                }
                let wk = libm::exp(-k2 * inv_4a2) / k2;
                let ek = a * wk * (sr * sr + si * si);
                e += ek;
                vir += ek * (1.0 - k2 * inv_2a2);
                // F_m = 2A·w_k·q_m·k·(Re S·sin(k·r_m) − Im S·cos(k·r_m)).
                let pref = 2.0 * a * wk;
                for m in 0..n {
                    let (cz, szv) = (cos_z[az + m], sz * sin_z[az + m]);
                    let c = cos_xy[m] * cz - sin_xy[m] * szv;
                    let s = sin_xy[m] * cz + cos_xy[m] * szv;
                    let t = pref * q[m] * (sr * s - si * c);
                    f[3 * m] += t * kx; f[3 * m + 1] += t * ky; f[3 * m + 2] += t * kz;
                }
            }
        }
    }
    for (m, &i) in idx.iter().enumerate() {
        let b = i as usize * ATOM_STRIDE;
        atoms[b + 6] += f[3 * m]; atoms[b + 7] += f[3 * m + 1]; atoms[b + 8] += f[3 * m + 2];
    }
    let e_self = -K_COUL * alpha / SQRT_PI * q2_sum;
    let e_bg = -PI * K_COUL * q_sum * q_sum / (2.0 * vol * alpha * alpha);
    // E_bg ∝ 1/V: −3V·dE_bg/dV = 3·E_bg. E_self does not depend on V.
    (e + e_self + e_bg, vir + 3.0 * e_bg)
}

/// k-space grid of one Charge_Model solve (`qeq-ewald`), built by
/// [`recip_tables`] and read by [`recip_potential`].
#[derive(Clone, Copy, Debug)]
pub struct RecipGrid {
    /// Atoms in `EwaldScratch::idx` (every active slot, slot order).
    pub n: usize,
    mx: usize, my: usize, mz: usize,
    gx: f64, gy: f64, gz: f64,
    kc2: f64, a: f64, inv_4a2: f64, alpha: f64, vol: f64,
}

/// Fill `sc.idx` with every slot of `slots` (charged or not) and the per-axis
/// e^{ik·r} tables for the box `w × h × d` (d > 0), so [`recip_potential`]
/// can be applied many times at fixed positions. None when the box is not 3D
/// periodic or there are no atoms. Allocation-free.
pub fn recip_tables(atoms: &[f64], slots: &[usize], w: f64, h: f64, d: f64,
                    alpha: f64, kmax: u16, sc: &mut EwaldScratch) -> Option<RecipGrid> {
    let _t = super::phase::span(super::phase::Phase::Elec);
    let n = slots.len();
    if n == 0 || d <= 0.0 { return None; }
    for (m, &i) in slots.iter().enumerate() { sc.idx[m] = i as u16; }
    let kc = k_cut(alpha);
    let cap = (kmax as usize).min(KMAX_CAP);
    let (mx, my, mz) = (n_max(kc, w).min(cap), n_max(kc, h).min(cap), n_max(kc, d).min(cap));
    let (gx, gy, gz) = (TAU / w, TAU / h, TAU / d);
    let idx = &sc.idx[..n];
    fill_axis(&mut sc.cos_x, &mut sc.sin_x, atoms, idx, 0, gx, mx);
    fill_axis(&mut sc.cos_y, &mut sc.sin_y, atoms, idx, 1, gy, my);
    fill_axis(&mut sc.cos_z, &mut sc.sin_z, atoms, idx, 2, gz, mz);
    let vol = w * h * d;
    Some(RecipGrid { n, mx, my, mz, gx, gy, gz, kc2: kc * kc, a: 4.0 * PI * K_COUL / vol,
                     inv_4a2: 1.0 / (4.0 * alpha * alpha), alpha, vol })
}

/// ∂(E_recip + E_self + E_bg)/∂xₘ (kJ/mol per e) for the charge vector
/// `sc.q[..n]` (index m of `sc.idx`), written to `sc.f[..n]`:
///   2A·Σ_k w_k·(Re S·cos(k·rₘ) + Im S·sin(k·rₘ)) − 2Kα/√π·xₘ − πK·Σx/(Vα²),
/// the same k vectors and order as [`reciprocal`]. This is the Ewald part of
/// the Charge_Model matrix applied to x (H x is linear in x). Allocation-free.
pub fn recip_potential(g: &RecipGrid, sc: &mut EwaldScratch) {
    let _t = super::phase::span(super::phase::Phase::Elec);
    let n = g.n;
    let EwaldScratch { q, cos_x, sin_x, cos_y, sin_y, cos_z, sin_z, cos_xy, sin_xy, f, .. } = sc;
    let (q, f) = (&q[..n], &mut f[..n]);
    f.fill(0.0);
    for nx in 0..=g.mx {
        let kx = nx as f64 * g.gx;
        let ny_lo = if nx == 0 { 0 } else { -(g.my as i64) };
        for ny in ny_lo..=g.my as i64 {
            let ky = ny as f64 * g.gy;
            let kxy2 = kx * kx + ky * ky;
            if kxy2 > g.kc2 { continue; }
            let (ay, sy) = (ny.unsigned_abs() as usize * MAX_ATOMS, if ny < 0 { -1.0 } else { 1.0 });
            let bx = nx * MAX_ATOMS;
            for m in 0..n {
                let (cx, sx) = (cos_x[bx + m], sin_x[bx + m]);
                let (cy, syv) = (cos_y[ay + m], sy * sin_y[ay + m]);
                cos_xy[m] = cx * cy - sx * syv;
                sin_xy[m] = sx * cy + cx * syv;
            }
            let nz_lo = if nx == 0 && ny == 0 { 1 } else { -(g.mz as i64) };
            for nz in nz_lo..=g.mz as i64 {
                let kz = nz as f64 * g.gz;
                let k2 = kxy2 + kz * kz;
                if k2 > g.kc2 { continue; }
                let (az, sz) = (nz.unsigned_abs() as usize * MAX_ATOMS, if nz < 0 { -1.0 } else { 1.0 });
                let (mut sr, mut si) = (0.0f64, 0.0f64);
                for m in 0..n {
                    let (cz, szv) = (cos_z[az + m], sz * sin_z[az + m]);
                    let c = cos_xy[m] * cz - sin_xy[m] * szv;
                    let s = sin_xy[m] * cz + cos_xy[m] * szv;
                    sr += q[m] * c; si += q[m] * s;
                }
                let pref = 2.0 * g.a * libm::exp(-k2 * g.inv_4a2) / k2;
                for m in 0..n {
                    let (cz, szv) = (cos_z[az + m], sz * sin_z[az + m]);
                    let c = cos_xy[m] * cz - sin_xy[m] * szv;
                    let s = sin_xy[m] * cz + cos_xy[m] * szv;
                    f[m] += pref * (sr * c + si * s);
                }
            }
        }
    }
    let mut x_sum = 0.0;
    for &x in q.iter() { x_sum += x; }
    let self_k = -2.0 * K_COUL * g.alpha / SQRT_PI;
    let bg = -PI * K_COUL * x_sum / (g.vol * g.alpha * g.alpha);
    for m in 0..n { f[m] += self_k * q[m] + bg; }
}

#[cfg(test)]
mod tests {
    use super::*;
    use super::super::elec::Kernel;
    use super::super::types::R_CUT;

    const ALPHA: f64 = 0.0043;
    const KMAX: u16 = KMAX_CAP as u16;

    fn mic(d: f64, l: f64) -> f64 { d - l * (d / l).round() }

    /// Full Ewald energy and forces of charges at `pos` (cubic box `l`): the
    /// real-space term on every minimum-image pair within R_CUT (excluded
    /// pairs, given as (i, j) with i < j, get the erf correction) plus
    /// `reciprocal`. Returns (E, forces [3N]).
    fn ewald_full(pos: &[[f64; 3]], q: &[f64], l: f64, excl: &[(usize, usize)], sc: &mut EwaldScratch) -> (f64, Vec<f64>) {
        let n = pos.len();
        let mut atoms = vec![0.0; MAX_ATOMS * ATOM_STRIDE];
        for i in 0..n {
            atoms[i * ATOM_STRIDE..i * ATOM_STRIDE + 3].copy_from_slice(&pos[i]);
            atoms[i * ATOM_STRIDE + 10] = q[i];
        }
        let k = Kernel::erfc_real(ALPHA);
        let mut e = 0.0;
        for i in 0..n {
            for j in (i + 1)..n {
                let d = [0, 1, 2].map(|a| mic(pos[j][a] - pos[i][a], l));
                let r2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
                let r = r2.sqrt();
                let ex = excl.contains(&(i, j));
                if r >= R_CUT { assert!(!ex); continue; }
                let (fr, ep) = if ex { k.ewald_excluded(r, r2, q[i], q[j]) } else { k.pair(r, r2, q[i], q[j], 0.0) };
                e += ep;
                for a in 0..3 {
                    atoms[i * ATOM_STRIDE + 6 + a] -= fr * d[a];
                    atoms[j * ATOM_STRIDE + 6 + a] += fr * d[a];
                }
            }
        }
        let slots: Vec<usize> = (0..n).collect();
        e += reciprocal(&mut atoms, &slots, l, l, l, ALPHA, KMAX, sc).0;
        let f = (0..n).flat_map(|i| (0..3).map(move |a| (i, a))).map(|(i, a)| atoms[i * ATOM_STRIDE + 6 + a]).collect();
        (e, f)
    }

    /// 4×4×4 conventional rock-salt cells (a = 564.02 pm), 512 unit charges.
    fn rock_salt() -> (Vec<[f64; 3]>, Vec<f64>, f64) {
        let a = 564.02;
        let (mut pos, mut q) = (Vec::new(), Vec::new());
        for cx in 0..4 { for cy in 0..4 { for cz in 0..4 {
            for &(bx, by, bz) in &[(0, 0, 0), (1, 1, 0), (1, 0, 1), (0, 1, 1), (1, 0, 0), (0, 1, 0), (0, 0, 1), (1, 1, 1)] {
                let (ix, iy, iz) = (2 * cx + bx, 2 * cy + by, 2 * cz + bz);
                pos.push([ix as f64 * a / 2.0, iy as f64 * a / 2.0, iz as f64 * a / 2.0]);
                q.push(if (ix + iy + iz) % 2 == 0 { 1.0 } else { -1.0 });
            }
        }}}
        (pos, q, 4.0 * a)
    }

    // Req 22.4: E = −(N/2)·M·K/r₀ with r₀ = a/2.
    #[test]
    fn rock_salt_gives_the_madelung_constant() {
        let (pos, q, l) = rock_salt();
        assert_eq!(pos.len(), 512);
        assert_eq!(q.iter().sum::<f64>(), 0.0);
        assert!(check_box(&Elec::Ewald { alpha_per_pm: ALPHA, kmax: KMAX }, l, l, l).is_ok());
        let mut sc = EwaldScratch::new();
        let (e, f) = ewald_full(&pos, &q, l, &[], &mut sc);
        let r0 = l / 8.0;
        let m = -e * r0 / (256.0 * K_COUL);
        let rel = (m - 1.747_565).abs() / 1.747_565;
        eprintln!("Madelung constant {m:.9} (relative error {rel:.2e})");
        assert!(rel < 1e-4, "M = {m}");
        // Every ion sits at a centre of inversion symmetry: zero force.
        let fmax = f.iter().fold(0.0f64, |a, &x| a.max(x.abs()));
        assert!(fmax < 1e-6, "max |F| {fmax}");
    }

    fn lcg(s: &mut u64) -> f64 {
        *s = s.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
        (*s >> 11) as f64 / (1u64 << 53) as f64
    }

    /// 48 charges (net charge ≠ 0, so the background term is live) in a
    /// 1700 pm box, with the two closest pairs excluded.
    fn random_config(seed: u64) -> (Vec<[f64; 3]>, Vec<f64>, f64, Vec<(usize, usize)>) {
        let l = 1700.0;
        let mut s = seed;
        let (mut pos, mut q): (Vec<[f64; 3]>, Vec<f64>) = (Vec::new(), Vec::new());
        while pos.len() < 48 {
            let p = [lcg(&mut s) * l, lcg(&mut s) * l, lcg(&mut s) * l];
            let ok = pos.iter().all(|o| {
                let d = [0, 1, 2].map(|a| mic(p[a] - o[a], l));
                d[0] * d[0] + d[1] * d[1] + d[2] * d[2] > 120.0 * 120.0
            });
            if ok { pos.push(p); q.push(2.0 * lcg(&mut s) - 0.8); }
        }
        let mut pairs: Vec<(f64, usize, usize)> = Vec::new();
        for i in 0..pos.len() { for j in (i + 1)..pos.len() {
            let d = [0, 1, 2].map(|a| mic(pos[j][a] - pos[i][a], l));
            pairs.push(((d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt(), i, j));
        }}
        pairs.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap());
        let excl = pairs[..2].iter().map(|p| (p.1, p.2)).collect();
        (pos, q, l, excl)
    }

    // Req 22.3 / Property (force = −∇E) for the full Ewald sum.
    #[test]
    fn full_sum_force_is_negative_energy_gradient() {
        let mut sc = EwaldScratch::new();
        let h = 1e-3;
        for seed in [1u64, 7, 23] {
            let (pos, q, l, excl) = random_config(seed);
            let (_, f) = ewald_full(&pos, &q, l, &excl, &mut sc);
            let f_scale = f.iter().fold(0.0f64, |a, &x| a.max(x.abs()));
            for i in [0usize, 5, 17, 31, 47, excl[0].0, excl[0].1] {
                for a in 0..3 {
                    let mut p = pos.clone();
                    p[i][a] += h; let ep = ewald_full(&p, &q, l, &excl, &mut sc).0;
                    p[i][a] -= 2.0 * h; let em = ewald_full(&p, &q, l, &excl, &mut sc).0;
                    let fd = -(ep - em) / (2.0 * h);
                    let fi = f[3 * i + a];
                    let err = (fi - fd).abs() / fd.abs().max(1e-3 * f_scale);
                    assert!(err < 1e-5, "seed {seed} atom {i} axis {a}: F {fi} vs −dE/dx {fd}");
                }
            }
        }
    }

    // Req 22.6: Σ F = 0 within 10⁻⁶ kJ/mol/pm per atom.
    #[test]
    fn total_force_is_zero() {
        let mut sc = EwaldScratch::new();
        for seed in [3u64, 11] {
            let (pos, q, l, excl) = random_config(seed);
            let (_, f) = ewald_full(&pos, &q, l, &excl, &mut sc);
            for a in 0..3 {
                let s: f64 = (0..pos.len()).map(|i| f[3 * i + a]).sum();
                assert!(s.abs() < 1e-6 * pos.len() as f64, "seed {seed} axis {a}: ΣF {s}");
            }
        }
    }

    #[test]
    fn kmax_check_names_the_box_and_needed_kmax() {
        let e = Elec::Ewald { alpha_per_pm: ALPHA, kmax: KMAX };
        // k_c·L/2π: 2400 pm → 12, 6400 pm → 32 (fits), 12000 pm → 61.
        assert_eq!(needed_kmax(ALPHA, 2400.0, 2400.0, 2400.0), 12);
        assert_eq!(needed_kmax(ALPHA, 6400.0, 6400.0, 6400.0), 32);
        assert!(check_box(&e, 6400.0, 6400.0, 6400.0).is_ok());
        let msg = check_box(&e, 12000.0, 12000.0, 12000.0).unwrap_err();
        assert!(msg.contains("12000 × 12000 × 12000 pm") && msg.contains("needs kmax 61"), "{msg}");
        assert!(check_box(&e, 2000.0, 1200.0, 0.0).is_err());
        assert!(check_box(&Elec::Dsf { alpha_per_pm: 0.0025, rc_pm: 800.0 }, 12000.0, 12000.0, 12000.0).is_ok());
        // A smaller preset kmax limits the box sooner.
        assert!(check_box(&Elec::Ewald { alpha_per_pm: ALPHA, kmax: 11 }, 2400.0, 2400.0, 2400.0).is_err());
    }

    #[test]
    fn no_charges_is_zero() {
        let mut sc = EwaldScratch::new();
        let mut atoms = vec![0.0; MAX_ATOMS * ATOM_STRIDE];
        atoms[0] = 100.0;
        assert_eq!(reciprocal(&mut atoms, &[0, 1], 2000.0, 2000.0, 2000.0, ALPHA, KMAX, &mut sc), (0.0, 0.0));
        assert!(atoms.iter().skip(6).take(3).all(|&x| x == 0.0));
    }
}
