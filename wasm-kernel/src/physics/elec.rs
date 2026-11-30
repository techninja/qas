// QAS physics — Electrostatics_Solver pair kernels (realism-expansion
// Component 8, Req 22, G16).
//
// `Elec::Legacy` is today's softened 1/r³ term (`pair::coulomb_force`); every
// other method replaces it, and only under its own preset (D8). The kernels are
// written as K·qᵢ·qⱼ·v(r) with
//   Bare   v = 1/r                                   (within the pair list)
//   Dsf    v = erfc(αr)/r − erfc(αR_c)/R_c
//              + (erfc(αR_c)/R_c² + 2α/√π·e^{−α²R_c²}/R_c)(r − R_c),  r < R_c
//          (Fennell & Gezelter 2006, damped shifted force; v = 0 beyond R_c)
//   Ewald  v = erfc(αr)/r  (real-space part; the reciprocal sum, self and
//          background terms are `elec_ewald.rs`). An excluded pair gets
//          v = −erf(αr)/r instead, which removes the part of the pair the
//          reciprocal sum counts (`Kernel::ewald_excluded`).
// and an optional Gaussian shielding −erfc(r/γ)/r (γ > 0), which turns the
// short-range part into erf(r/γ)/r for the Charge_Model (D8).
//
// All transcendentals go through `libm`, so the CLI and wasm builds agree
// bit for bit.
use super::types::{K_COUL, R_CUT};

/// 2/√π.
const TWO_OVER_SQRT_PI: f64 = 1.128_379_167_095_512_6;

/// Largest active-atom count for which `dsf-long`'s all-pairs loop runs
/// (design Component 8). Above it the solver uses the pair list with
/// R_c = min(rc_pm, R_CUT), and `State::set_config` rejects the preset.
pub const DSF_LONG_MAX_ATOMS: usize = 128;

/// Electrostatics_Solver method of a KernelConfig_Preset (`KernelConfig.elec`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Elec {
    /// Today's softened term K·qq/((r² + 400)·r) within the pair list.
    Legacy,
    /// K·qq/r within the pair list; for non-periodic tests (Req 22.2).
    Bare,
    /// Damped shifted force with damping α (1/pm) and cutoff R_c (pm). With
    /// R_c ≤ R_CUT it runs on the pair list; with R_c > R_CUT (`dsf-long`) it
    /// runs an all-pairs minimum-image loop with R_c = min(rc_pm, L_min/2),
    /// for N ≤ `DSF_LONG_MAX_ATOMS`.
    Dsf { alpha_per_pm: f64, rc_pm: f64 },
    /// Ewald summation with damping α (1/pm): the real-space erfc term on the
    /// pair list plus `elec_ewald::reciprocal` (k-space sum, self and
    /// background terms). `kmax` is the per-axis bound of the preallocated
    /// e^{ik·r} tables (≤ `elec_ewald::KMAX_CAP`); a box that needs more is
    /// rejected at scene load (`elec_ewald::check_box`).
    Ewald { alpha_per_pm: f64, kmax: u16 },
}

impl Elec {
    /// True for a DSF cutoff beyond the pair list (`dsf-long`).
    pub fn is_long(&self) -> bool {
        matches!(*self, Elec::Dsf { rc_pm, .. } if rc_pm > R_CUT)
    }
}

/// Effective DSF cutoff and loop choice for a box `w × h × d` (d = 0: z not
/// periodic) with `n` active atoms: `(rc, all_pairs)`.
/// - `rc_pm ≤ R_CUT`: `(rc_pm, false)`, the pair list.
/// - `rc_pm > R_CUT`, `n ≤ DSF_LONG_MAX_ATOMS`: `(min(rc_pm, L_min/2), true)`.
/// - `rc_pm > R_CUT`, `n > DSF_LONG_MAX_ATOMS`: `(R_CUT, false)`.
pub fn dsf_cutoff(rc_pm: f64, w: f64, h: f64, d: f64, n: usize) -> (f64, bool) {
    if rc_pm <= R_CUT { return (rc_pm, false); }
    if n > DSF_LONG_MAX_ATOMS { return (R_CUT, false); }
    let l_min = if d > 0.0 { w.min(h).min(d) } else { w.min(h) };
    (rc_pm.min(0.5 * l_min), true)
}

/// A pair kernel with its cutoff constants evaluated once per force call.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Kernel {
    /// Damping α (1/pm); 0 for the bare kernel.
    alpha: f64,
    /// Cutoff (pm); `f64::INFINITY` when the kernel is not shifted.
    rc: f64,
    /// erfc(αR_c)/R_c (DSF energy shift).
    e_shift: f64,
    /// erfc(αR_c)/R_c² + 2α/√π·e^{−α²R_c²}/R_c (DSF force shift).
    f_shift: f64,
    damped: bool,
    shifted: bool,
}

impl Kernel {
    /// K·qq/r.
    pub fn bare() -> Self {
        Kernel { alpha: 0.0, rc: f64::INFINITY, e_shift: 0.0, f_shift: 0.0, damped: false, shifted: false }
    }
    /// Damped shifted force with damping `alpha` (1/pm) and cutoff `rc` (pm).
    pub fn dsf(alpha: f64, rc: f64) -> Self {
        let ec = libm::erfc(alpha * rc);
        let e_shift = ec / rc;
        let f_shift = ec / (rc * rc) + TWO_OVER_SQRT_PI * alpha * libm::exp(-alpha * alpha * rc * rc) / rc;
        Kernel { alpha, rc, e_shift, f_shift, damped: true, shifted: true }
    }
    /// Ewald real-space term K·qq·erfc(αr)/r, not shifted.
    pub fn erfc_real(alpha: f64) -> Self {
        Kernel { alpha, rc: f64::INFINITY, e_shift: 0.0, f_shift: 0.0, damped: true, shifted: false }
    }
    /// Kernel of a non-legacy method with effective cutoff `rc` (used by DSF
    /// only); None for `Elec::Legacy`.
    pub fn of(e: &Elec, rc: f64) -> Option<Self> {
        match *e {
            Elec::Legacy => None,
            Elec::Bare => Some(Self::bare()),
            Elec::Dsf { alpha_per_pm, .. } => Some(Self::dsf(alpha_per_pm, rc)),
            Elec::Ewald { alpha_per_pm, .. } => Some(Self::erfc_real(alpha_per_pm)),
        }
    }
    /// Cutoff (pm); infinite when the kernel is not shifted.
    pub fn rc(&self) -> f64 { self.rc }

    /// `(f_over_r, e)` of a pair at distance `r` (r2 = r²) with charges
    /// `qi`, `qj` and Gaussian shielding width `gamma` (pm; ≤ 0 is off).
    /// `f_over_r·r = −dE/dr`, positive (repulsive) for like charges; the force
    /// on i is −f_over_r·(r_j − r_i). Both are 0 at and beyond a DSF cutoff.
    #[inline]
    pub fn pair(&self, r: f64, r2: f64, qi: f64, qj: f64, gamma: f64) -> (f64, f64) {
        if r >= self.rc { return (0.0, 0.0); }
        let k = K_COUL * qi * qj;
        let (v, f) = self.unit(r, r2, gamma);
        (k * f / r, k * v)
    }

    /// The charge-independent part `(v, f)` of [`Kernel::pair`] for r < R_c
    /// (v = E/(K·qᵢqⱼ), f = −dv/dr): `pair` returns `(k·f/r, k·v)` with
    /// k = K·qᵢ·qⱼ, so a caller that caches `unit` once per force call and
    /// applies [`Kernel::scale`] gets the same bits as `pair`. The caller
    /// handles r ≥ R_c (`pair` gives exactly (0, 0) there).
    #[inline]
    pub fn unit(&self, r: f64, r2: f64, gamma: f64) -> (f64, f64) {
        // v = E/k and f = −dv/dr.
        let (mut v, mut f) = if self.damped {
            let ar = self.alpha * r;
            let ec = libm::erfc(ar);
            let g = TWO_OVER_SQRT_PI * self.alpha * libm::exp(-ar * ar);
            if self.shifted {
                (ec / r - self.e_shift + self.f_shift * (r - self.rc), ec / r2 + g / r - self.f_shift)
            } else {
                (ec / r, ec / r2 + g / r)
            }
        } else {
            (1.0 / r, 1.0 / r2)
        };
        if gamma > 0.0 {
            let x = r / gamma;
            let ec = libm::erfc(x);
            v -= ec / r;
            f -= ec / r2 + TWO_OVER_SQRT_PI / gamma * libm::exp(-x * x) / r;
        }
        (v, f)
    }

    /// [`Kernel::pair`] from a cached [`Kernel::unit`] value `vf` of the same
    /// r and γ: bit-identical to `pair(r, r2, qi, qj, gamma)`.
    #[inline]
    pub fn scale(&self, vf: (f64, f64), r: f64, qi: f64, qj: f64) -> (f64, f64) {
        if r >= self.rc { return (0.0, 0.0); }
        let k = K_COUL * qi * qj;
        (k * vf.1 / r, k * vf.0)
    }

    /// Ewald correction `(f_over_r, e)` of an excluded pair: v = −erf(αr)/r,
    /// so the pair's total (this plus its reciprocal-sum share) is 0. Finite
    /// as r → 0 (v → −2α/√π). Same conventions as [`Kernel::pair`].
    #[inline]
    pub fn ewald_excluded(&self, r: f64, r2: f64, qi: f64, qj: f64) -> (f64, f64) {
        let k = K_COUL * qi * qj;
        let ar = self.alpha * r;
        let erf = libm::erf(ar);
        let g = TWO_OVER_SQRT_PI * self.alpha * libm::exp(-ar * ar);
        // v = −erf/r, f = −dv/dr = g/r − erf/r².
        (k * (g / r - erf / r2) / r, -k * erf / r)
    }

    /// Self energy for Σqᵢ² = `sum_q2`: −K(erfc(αR_c)/(2R_c) + α/√π)·Σqᵢ²
    /// for DSF, 0 otherwise (the Ewald self term is in `elec_ewald::reciprocal`).
    pub fn self_energy(&self, sum_q2: f64) -> f64 {
        if !self.shifted { return 0.0; }
        -K_COUL * (0.5 * self.e_shift + 0.5 * TWO_OVER_SQRT_PI * self.alpha) * sum_q2
    }
}

/// `(f_over_r, e)` of one pair under `cfg` (design interface
/// `elec::pair(cfg, r, r2, qi, qj, gamma)`). DSF uses `rc_pm` as given; the
/// force loop uses [`Kernel`] with constants evaluated once instead.
/// `Elec::Legacy` returns the softened term (`gamma` ignored).
pub fn pair(cfg: &Elec, r: f64, r2: f64, qi: f64, qj: f64, gamma: f64) -> (f64, f64) {
    let rc = match *cfg { Elec::Dsf { rc_pm, .. } => rc_pm, _ => f64::INFINITY };
    match Kernel::of(cfg, rc) {
        Some(k) => k.pair(r, r2, qi, qj, gamma),
        None => (super::pair::coulomb_force(r2, qi, qj) / r, super::pair::coulomb_energy(r2, qi, qj)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const DSF: Elec = Elec::Dsf { alpha_per_pm: 0.0025, rc_pm: 800.0 };

    fn rel(a: f64, b: f64) -> f64 { (a - b).abs() / b.abs().max(1e-300) }

    #[test]
    fn bare_force_is_coulombs_law() {
        for &(qi, qj) in &[(1.0, 1.0), (1.0, -1.0), (-2.5, 0.3), (3.0, -3.0)] {
            for &r in &[50.0, 96.0, 236.08, 512.0, 799.9] {
                let (fr, e) = pair(&Elec::Bare, r, r * r, qi, qj, 0.0);
                let law = K_COUL * qi * qj / (r * r);
                assert!(rel(fr * r, law) < 1e-9, "q {qi},{qj} r {r}: {} vs {law}", fr * r);
                assert!(rel(e, K_COUL * qi * qj / r) < 1e-12);
            }
        }
        // Like charges repel: positive −dE/dr.
        assert!(pair(&Elec::Bare, 300.0, 9e4, 1.0, 1.0, 0.0).0 > 0.0);
    }

    #[test]
    fn dsf_force_and_energy_reach_zero_at_cutoff() {
        let k = Kernel::of(&DSF, 800.0).unwrap();
        // Force → 0 linearly and energy quadratically in δ = R_c − r (the bare
        // force at R_c is K/R_c² ≈ 0.217 kJ/mol/pm, 0 here within 10⁻⁹).
        for &d in &[1e-6, 1e-3, 1e-1] {
            let r = 800.0 - d;
            let (fr, e) = k.pair(r, r * r, 1.0, 1.0, 0.0);
            assert!((fr * r).abs() < 1e-3 * d, "δ {d}: f {}", fr * r);
            assert!(e.abs() < 1e-3 * d * d + 1e-12, "δ {d}: e {e}");
        }
        assert_eq!(k.pair(800.0, 640_000.0, 1.0, -1.0, 0.0), (0.0, 0.0));
        assert_eq!(k.pair(900.0, 810_000.0, 1.0, -1.0, 0.0), (0.0, 0.0));
        // Short range: DSF approaches the bare law (erfc(αr) → 1).
        let (fr, _) = k.pair(20.0, 400.0, 1.0, 1.0, 0.0);
        assert!(rel(fr * 20.0, K_COUL / 400.0) < 0.01);
    }

    #[test]
    fn force_is_negative_energy_derivative() {
        // (kernel, Gaussian width γ): every method, with and without shielding.
        let cases = [(Kernel::bare(), 0.0), (Kernel::bare(), 60.0),
                     (Kernel::dsf(0.0025, 800.0), 0.0), (Kernel::dsf(0.0025, 800.0), 140.0),
                     (Kernel::dsf(0.001, 1500.0), 0.0), (Kernel::erfc_real(0.0043), 0.0)];
        let h = 1e-3;
        for (ci, (k, gamma)) in cases.iter().enumerate() {
            for &(qi, qj) in &[(1.0, -1.0), (0.4, 0.8), (-2.0, -0.35)] {
                for &r in &[40.0, 97.0, 180.0, 333.3, 640.0, 790.0] {
                    let e = |x: f64| k.pair(x, x * x, qi, qj, *gamma).1;
                    let fd = -(e(r + h) - e(r - h)) / (2.0 * h);
                    let f = k.pair(r, r * r, qi, qj, *gamma).0 * r;
                    assert!(rel(f, fd) < 1e-5, "case {ci} q {qi},{qj} r {r}: {f} vs {fd}");
                }
            }
        }
        // Ewald excluded-pair correction −K·qq·erf(αr)/r.
        let k = Kernel::erfc_real(0.0043);
        for &r in &[40.0, 97.0, 150.0, 260.0, 500.0] {
            let e = |x: f64| k.ewald_excluded(x, x * x, 1.0, -0.8).1;
            let fd = -(e(r + h) - e(r - h)) / (2.0 * h);
            let f = k.ewald_excluded(r, r * r, 1.0, -0.8).0 * r;
            assert!(rel(f, fd) < 1e-5, "excluded r {r}: {f} vs {fd}");
            // erfc(αr)/r − (−erf(αr)/r) = 1/r: the correction is the bare
            // pair minus the real-space term.
            let bare = K_COUL * -0.8 / r;
            assert!(rel(k.pair(r, r * r, 1.0, -0.8, 0.0).1 - e(r), bare) < 1e-12, "r {r}");
        }
    }

    #[test]
    fn shielding_gives_erf_kernel() {
        // Bare + shielding = K·qq·erf(r/γ)/r, finite as r → 0.
        let k = Kernel::bare();
        for &r in &[1.0, 30.0, 150.0, 600.0] {
            let (_, e) = k.pair(r, r * r, 1.0, 1.0, 100.0);
            let erf = 1.0 - libm::erfc(r / 100.0);
            assert!(rel(e, K_COUL * erf / r) < 1e-12, "r {r}");
        }
        assert!(k.pair(1e-3, 1e-6, 1.0, 1.0, 100.0).1.is_finite());
    }

    #[test]
    fn dsf_self_energy_and_cutoff_rule() {
        let k = Kernel::dsf(0.0025, 800.0);
        let want = -K_COUL * (libm::erfc(2.0) / 1600.0 + 0.0025 / std::f64::consts::PI.sqrt()) * 2.0;
        assert!(rel(k.self_energy(2.0), want) < 1e-12);
        assert_eq!(Kernel::bare().self_energy(5.0), 0.0);
        assert_eq!(dsf_cutoff(800.0, 3000.0, 3000.0, 3000.0, 400), (800.0, false));
        assert_eq!(dsf_cutoff(f64::INFINITY, 3000.0, 2400.0, 0.0, 128), (1200.0, true));
        assert_eq!(dsf_cutoff(f64::INFINITY, 3000.0, 2400.0, 2000.0, 64), (1000.0, true));
        assert_eq!(dsf_cutoff(f64::INFINITY, 3000.0, 3000.0, 3000.0, 129), (R_CUT, false));
        assert!(!DSF.is_long() && Elec::Dsf { alpha_per_pm: 0.0025, rc_pm: f64::INFINITY }.is_long());
        assert!(!Elec::Legacy.is_long() && !Elec::Bare.is_long());
    }

    #[test]
    fn legacy_pair_is_the_softened_term() {
        let (fr, e) = pair(&Elec::Legacy, 250.0, 62_500.0, 1.0, -1.0, 0.0);
        assert_eq!(fr, super::super::pair::coulomb_force(62_500.0, 1.0, -1.0) / 250.0);
        assert_eq!(e, super::super::pair::coulomb_energy(62_500.0, 1.0, -1.0));
    }
}
