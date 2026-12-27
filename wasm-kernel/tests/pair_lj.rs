//! Property 15: LJ weighting is smooth in BO and the LJ force is continuous in r
//! (Req 10.4, 10.5).
//!
//! * `lj_weight(bo, false)` equals clamp(1 − BO, 0, 1) for any BO, lies in
//!   [0, 1], and is 1-Lipschitz in BO, so the weighted force has no step at any
//!   BO threshold. Excluded pairs get weight 0.
//! * For any element pair from `EL_TABLE` mixed with `lj_mix`, any BO, and any
//!   r, r + δ inside the cutoff 3.5σ, the weighted force satisfies
//!   |w·F(r + δ) − w·F(r)| ≤ w·L·δ, with L the analytic bound of |dF/dr| on
//!   [r, r + δ]. The interval may straddle the 0.7σ inner floor.
//!
//! The force is NOT continuous at the cutoff r = 3.5σ itself: the energy is
//! unshifted, so F drops from F(3.5σ⁻) ≠ 0 to 0. Property 15 and Req 10.5 only
//! cover r inside the cutoff; `cutoff_jump_is_the_unshifted_tail` measures and
//! prints that jump so it stays visible.
//!
//! **Validates: Requirements 10.4, 10.5**
//!
//! Run: `cargo test --release --features cli --test pair_lj`
use proptest::prelude::*;
use wasm_kernel::physics::pair::{lj_force, lj_mix, lj_weight, ElParams, LJ_CUT_FRAC, LJ_INNER_FRAC};
use wasm_kernel::physics::{NbSet, EL_STRIDE, EL_UFF_D1, EL_UFF_X1};
use wasm_kernel::scenes::EL_TABLE;

const N_EL: usize = EL_TABLE.len() / EL_STRIDE;

/// Row k of the element table: lj_eps at +0, lj_sig at +1, UFF x1/D1 at +6/+7.
fn el(k: usize) -> ElParams {
    ElParams {
        sigma: EL_TABLE[k * EL_STRIDE + 1],
        epsilon: EL_TABLE[k * EL_STRIDE],
        x1: EL_TABLE[k * EL_STRIDE + EL_UFF_X1],
        d1: EL_TABLE[k * EL_STRIDE + EL_UFF_D1],
    }
}

fn mixed(a: usize, b: usize) -> (f64, f64) { lj_mix(NbSet::LegacyLB, &el(a), &el(b)) }

/// Upper bound of |dF/dr| on [r_lo, ∞) ∩ [0.7σ, 3.5σ). Above the floor
/// dF/dr = −(4ε/r²)(156(σ/r)^12 − 42(σ/r)^6); each term's magnitude decreases
/// with r, so the triangle bound at the lowest unfloored r bounds the interval.
/// Below the floor F is constant (dF/dr = 0).
fn dfdr_bound(r_lo: f64, sig: f64, eps: f64) -> f64 {
    let r = r_lo.max(sig * LJ_INNER_FRAC);
    let s6 = (sig / r).powi(6);
    4.0 * eps / (r * r) * (156.0 * s6 * s6 + 42.0 * s6)
}

/// r as a fraction of σ: uniform inside the cutoff, or clustered at the floor.
fn r_frac() -> impl Strategy<Value = f64> {
    prop_oneof![
        2 => 0.05f64..LJ_CUT_FRAC,
        1 => (LJ_INNER_FRAC - 0.01)..(LJ_INNER_FRAC + 0.01),
        1 => (LJ_CUT_FRAC - 0.05)..LJ_CUT_FRAC,
    ]
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(4000))]

    /// lj_weight is clamp(1 − BO, 0, 1), in [0, 1], and 1-Lipschitz in BO.
    #[test]
    fn lj_weight_is_clamped_and_lipschitz(a in -1.0f64..3.0, b in -1.0f64..3.0) {
        let (wa, wb) = (lj_weight(a, false), lj_weight(b, false));
        prop_assert_eq!(wa, (1.0 - a).clamp(0.0, 1.0));
        prop_assert!((0.0..=1.0).contains(&wa), "w({a}) = {wa}");
        prop_assert!((wa - wb).abs() <= (a - b).abs() * (1.0 + 1e-12) + 1e-15,
            "|w({a}) − w({b})| = {} > |Δbo| = {}", (wa - wb).abs(), (a - b).abs());
        prop_assert_eq!(lj_weight(a, true), 0.0);
    }

    /// For fixed r, the weighted force changes by at most |F|·|ΔBO| in BO, so
    /// no BO threshold produces a step.
    #[test]
    fn weighted_force_has_no_bo_step(
        i in 0..N_EL, j in 0..N_EL, f in r_frac(), a in 0.0f64..1.5, b in 0.0f64..1.5,
    ) {
        let (sig, eps) = mixed(i, j);
        let fr = lj_force(f * sig, sig, eps);
        let d = (lj_weight(a, false) * fr - lj_weight(b, false) * fr).abs();
        // Rounding allowance: w·F is rounded at the scale of |F|, so the
        // difference of two products carries a few ulps of |F|, not of ΔF.
        let tol = 1e-12 * fr.abs() + 1e-15;
        prop_assert!(d <= fr.abs() * (a - b).abs() + tol,
            "el=({i},{j}) r={} bo {a}→{b}: ΔF={d}, |F|={}", f * sig, fr.abs());
    }

    /// Weighted LJ force is Lipschitz in r inside the cutoff, across the floor.
    #[test]
    fn weighted_force_is_lipschitz_in_r(
        i in 0..N_EL, j in 0..N_EL, f in r_frac(), delta in 1e-6f64..1.0, bo in 0.0f64..1.2,
    ) {
        let (sig, eps) = mixed(i, j);
        let r = f * sig;
        prop_assume!(r + delta < sig * LJ_CUT_FRAC);
        let w = lj_weight(bo, false);
        let (f0, f1) = (w * lj_force(r, sig, eps), w * lj_force(r + delta, sig, eps));
        prop_assert!(f0.is_finite() && f1.is_finite());
        let bound = w * dfdr_bound(r, sig, eps) * delta;
        // Rounding allowance: a few ulps of the force magnitude.
        let tol = 1e-12 * f0.abs().max(f1.abs()) + 1e-15;
        prop_assert!((f1 - f0).abs() <= bound + tol,
            "el=({i},{j}) σ={sig} ε={eps} bo={bo} r={r} δ={delta}: |ΔF|={} > L·δ={bound}",
            (f1 - f0).abs());
    }
}

/// The 0.7σ floor joins without a step: F just below equals F at the floor.
#[test]
fn inner_floor_is_continuous() {
    for a in 0..N_EL {
        for b in 0..N_EL {
            let (sig, eps) = mixed(a, b);
            let r_in = sig * LJ_INNER_FRAC;
            let (below, at) = (lj_force(r_in - 1e-9, sig, eps), lj_force(r_in, sig, eps));
            assert_eq!(below, at, "el=({a},{b}) floor step {below} vs {at}");
            let above = lj_force(r_in + 1e-9, sig, eps);
            assert!((above - at).abs() <= dfdr_bound(r_in, sig, eps) * 1e-9 + 1e-12 * at.abs());
        }
    }
}

/// Outside Property 15's scope: at r = 3.5σ the unshifted LJ force jumps from
/// F(3.5σ⁻) to 0. Checks the jump is exactly the analytic tail and prints the
/// largest one over the element table so the discontinuity is not hidden.
#[test]
fn cutoff_jump_is_the_unshifted_tail() {
    let mut worst = (0.0f64, 0, 0);
    for a in 0..N_EL {
        for b in 0..N_EL {
            let (sig, eps) = mixed(a, b);
            let rc = sig * LJ_CUT_FRAC;
            let r_in = rc * (1.0 - 1e-12);
            let s6 = (1.0 / LJ_CUT_FRAC).powi(6);
            let tail = 4.0 * eps / rc * (12.0 * s6 * s6 - 6.0 * s6);
            let below = lj_force(r_in, sig, eps);
            assert_eq!(lj_force(rc, sig, eps), 0.0);
            assert!((below - tail).abs() <= 1e-9 * tail.abs(), "el=({a},{b}): {below} vs {tail}");
            if below.abs() > worst.0 { worst = (below.abs(), a, b); }
        }
    }
    println!("LJ cutoff jump (unshifted): max |F(3.5σ⁻)| = {:.3e} kJ/mol/pm at el=({}, {})",
        worst.0, worst.1, worst.2);
}
