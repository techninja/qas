//! Property 37: UFF geometric mixing (Req 20.3).
//!
//! For `NbSet::UffGeometric`, `lj_mix` returns σ_ij = √(x_i·x_j)/2^{1/6} and
//! ε_ij = √(D_i·D_j), so the LJ minimum distance 2^{1/6}·σ_ij equals the UFF
//! x_ij = √(x_i·x_j) and the well depth equals D_ij = √(D_i·D_j).
//!
//! * The mixed values match the formula within 1e-12 relative, for random
//!   positive parameters and for every element pair of `EL_TABLE`.
//! * Mixing is symmetric in (i, j).
//! * Self-mixing gives σ_ii = x_i/2^{1/6} and ε_ii = D_i.
//! * `lj_energy` with the mixed parameters has its minimum at r = x_ij with
//!   depth −ε_ij. x_ij = 2^{1/6}·σ ≈ 1.12σ lies between the inner floor 0.7σ
//!   and the cutoff 3.5σ, so neither interferes.
//! * `NbSet::LegacyLB` ignores x1/D1.
//!
//! **Validates: Requirements 20.3**
//!
//! Run: `cargo test --release --features cli --test pair_uff_mix`
use proptest::prelude::*;
use wasm_kernel::physics::pair::{lj_energy, lj_force, lj_mix, ElParams, LJ_CUT_FRAC, LJ_INNER_FRAC, TWO_POW_SIXTH};
use wasm_kernel::physics::{NbSet, EL_STRIDE};
use wasm_kernel::scenes::EL_TABLE;

const N_EL: usize = EL_TABLE.len() / EL_STRIDE;
const REL: f64 = 1e-12;

fn el(k: usize) -> ElParams {
    ElParams {
        sigma: EL_TABLE[k * EL_STRIDE + 1],
        epsilon: EL_TABLE[k * EL_STRIDE],
        x1: EL_TABLE[k * EL_STRIDE + 6],
        d1: EL_TABLE[k * EL_STRIDE + 7],
    }
}

fn rel_close(a: f64, b: f64, tol: f64) -> bool {
    (a - b).abs() <= tol * a.abs().max(b.abs()).max(f64::MIN_POSITIVE)
}

fn two_pow_sixth() -> f64 { 2f64.powf(1.0 / 6.0) }

/// Check the UFF formula for one pair; returns an error message on failure.
fn check_formula(a: &ElParams, b: &ElParams) -> Result<(), String> {
    let (sig, eps) = lj_mix(NbSet::UffGeometric, a, b);
    let x_ij = (a.x1 * b.x1).sqrt();
    let d_ij = (a.d1 * b.d1).sqrt();
    if !rel_close(sig, x_ij / two_pow_sixth(), REL) {
        return Err(format!("sigma {sig} != {}", x_ij / two_pow_sixth()));
    }
    if !rel_close(sig * two_pow_sixth(), x_ij, REL) {
        return Err(format!("x_ij {} != {x_ij}", sig * two_pow_sixth()));
    }
    if !rel_close(eps, d_ij, REL) {
        return Err(format!("eps {eps} != {d_ij}"));
    }
    Ok(())
}

/// Check that `lj_energy(·, σ, ε)` has its minimum at x = 2^{1/6}σ with depth −ε.
fn check_minimum(sig: f64, eps: f64) -> Result<(), String> {
    let x = sig * TWO_POW_SIXTH;
    assert!(x > LJ_INNER_FRAC * sig && x < LJ_CUT_FRAC * sig);
    let e0 = lj_energy(x, sig, eps);
    if !rel_close(e0, -eps, 1e-12) {
        return Err(format!("depth {e0} != {}", -eps));
    }
    // Force (−dE/dr) at the minimum is ~0 relative to the force scale ε/σ.
    let f0 = lj_force(x, sig, eps);
    if f0.abs() > 1e-10 * eps / sig {
        return Err(format!("force at minimum {f0}"));
    }
    // Neighbours on both sides are higher, from near the floor to near the cutoff.
    for &k in &[0.75, 0.9, 0.99, 0.999, 1.001, 1.01, 1.1, 1.5, 2.5, 3.0] {
        let r = x * k;
        if r <= LJ_INNER_FRAC * sig || r >= LJ_CUT_FRAC * sig { continue; }
        let e = lj_energy(r, sig, eps);
        if e <= e0 {
            return Err(format!("E({r}) = {e} <= E(x_ij) = {e0}"));
        }
    }
    Ok(())
}

#[test]
fn two_pow_sixth_constant_is_exact() {
    assert!(rel_close(TWO_POW_SIXTH, two_pow_sixth(), 1e-15), "{TWO_POW_SIXTH} vs {}", two_pow_sixth());
}

#[test]
fn every_element_pair_matches_formula_and_is_symmetric() {
    for i in 0..N_EL {
        for j in 0..N_EL {
            let (a, b) = (el(i), el(j));
            check_formula(&a, &b).unwrap_or_else(|e| panic!("pair ({i},{j}): {e}"));
            assert_eq!(lj_mix(NbSet::UffGeometric, &a, &b), lj_mix(NbSet::UffGeometric, &b, &a), "pair ({i},{j})");
            let (sig, eps) = lj_mix(NbSet::UffGeometric, &a, &b);
            check_minimum(sig, eps).unwrap_or_else(|e| panic!("pair ({i},{j}): {e}"));
        }
    }
}

#[test]
fn every_element_self_mix() {
    for i in 0..N_EL {
        let a = el(i);
        let (sig, eps) = lj_mix(NbSet::UffGeometric, &a, &a);
        assert!(rel_close(sig, a.x1 / two_pow_sixth(), REL), "el {i}: sigma {sig}");
        assert!(rel_close(eps, a.d1, REL), "el {i}: eps {eps}");
    }
}

fn params() -> impl Strategy<Value = ElParams> {
    (50.0..500.0f64, 0.01..5.0f64, 100.0..600.0f64, 1e-3..5.0f64)
        .prop_map(|(sigma, epsilon, x1, d1)| ElParams { sigma, epsilon, x1, d1 })
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(512))]

    #[test]
    fn uff_formula_holds(a in params(), b in params()) {
        prop_assert!(check_formula(&a, &b).is_ok(), "{:?}", check_formula(&a, &b));
    }

    #[test]
    fn uff_mix_is_symmetric(a in params(), b in params()) {
        let ab = lj_mix(NbSet::UffGeometric, &a, &b);
        let ba = lj_mix(NbSet::UffGeometric, &b, &a);
        prop_assert!(rel_close(ab.0, ba.0, REL) && rel_close(ab.1, ba.1, REL), "{ab:?} vs {ba:?}");
    }

    #[test]
    fn uff_self_mix(a in params()) {
        let (sig, eps) = lj_mix(NbSet::UffGeometric, &a, &a);
        prop_assert!(rel_close(sig, a.x1 / two_pow_sixth(), REL), "sigma {} vs {}", sig, a.x1 / two_pow_sixth());
        prop_assert!(rel_close(eps, a.d1, REL), "eps {} vs {}", eps, a.d1);
    }

    #[test]
    fn uff_lj_minimum_at_x_ij(a in params(), b in params()) {
        let (sig, eps) = lj_mix(NbSet::UffGeometric, &a, &b);
        let x_ij = (a.x1 * b.x1).sqrt();
        prop_assert!(rel_close(sig * TWO_POW_SIXTH, x_ij, REL));
        let r = check_minimum(sig, eps);
        prop_assert!(r.is_ok(), "{:?}", r);
    }

    #[test]
    fn legacy_lb_ignores_uff_fields(a in params(), b in params(), x1a in 100.0..600.0f64,
                                    d1a in 1e-3..5.0f64, x1b in 100.0..600.0f64, d1b in 1e-3..5.0f64) {
        let base = lj_mix(NbSet::LegacyLB, &a, &b);
        let a2 = ElParams { x1: x1a, d1: d1a, ..a };
        let b2 = ElParams { x1: x1b, d1: d1b, ..b };
        prop_assert_eq!(base, lj_mix(NbSet::LegacyLB, &a2, &b2));
        prop_assert!(rel_close(base.0, (a.sigma + b.sigma) * 0.5, REL));
        prop_assert!(rel_close(base.1, (a.epsilon * b.epsilon).sqrt(), REL));
    }
}
