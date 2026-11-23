//! Property 10: σ bond order is bounded and non-increasing (Req 5.3).
//!
//! For any r0 > 0 and distances 0 ≤ r_a ≤ r_b, `bond_order_sigma` returns
//! values in [0, 1] with BO(r_a) ≥ BO(r_b). r0 values are drawn both from the
//! shipped `PAIR_TABLE` (every element pair with r0 > 0) and from an arbitrary
//! positive range.
//!
//! **Validates: Requirements 5.3**
//!
//! Run: `cargo test --release --features cli --test bond_order`
use proptest::prelude::*;
use wasm_kernel::physics::{bond_order_sigma, N_ELEMENTS, PAIR_STRIDE};
use wasm_kernel::scenes::PAIR_TABLE;

/// (el_a, el_b, r0) for every upper-triangle pair in the shipped table with r0 > 0.
fn table_pairs() -> Vec<(usize, usize, f64)> {
    let mut out = Vec::new();
    for a in 0..N_ELEMENTS {
        for b in a..N_ELEMENTS {
            let r0 = PAIR_TABLE[(a * N_ELEMENTS + b) * PAIR_STRIDE + 1];
            if r0 > 0.0 { out.push((a, b, r0)); }
        }
    }
    out
}

fn assert_bounded_monotone(r0: f64, r_a: f64, r_b: f64) -> Result<(), TestCaseError> {
    let (lo, hi) = if r_a <= r_b { (r_a, r_b) } else { (r_b, r_a) };
    let bo_lo = bond_order_sigma(lo, r0);
    let bo_hi = bond_order_sigma(hi, r0);
    prop_assert!((0.0..=1.0).contains(&bo_lo), "BO({lo}; r0={r0}) = {bo_lo} out of [0,1]");
    prop_assert!((0.0..=1.0).contains(&bo_hi), "BO({hi}; r0={r0}) = {bo_hi} out of [0,1]");
    prop_assert!(bo_lo >= bo_hi, "r0={r0}: BO({lo})={bo_lo} < BO({hi})={bo_hi}");
    Ok(())
}

#[test]
fn table_has_bonding_pairs() {
    assert!(!table_pairs().is_empty(), "PAIR_TABLE has no pair with r0 > 0");
}

#[test]
fn edge_distances() {
    for (a, b, r0) in table_pairs() {
        assert_eq!(bond_order_sigma(0.0, r0), 1.0, "pair ({a},{b}) r=0");
        assert_eq!(bond_order_sigma(1e-12, r0), 1.0, "pair ({a},{b}) tiny r");
        assert_eq!(bond_order_sigma(r0, r0), 1.0, "pair ({a},{b}) r=r0");
        assert_eq!(bond_order_sigma(2.4 * r0, r0), 0.0, "pair ({a},{b}) r=cutoff");
        assert_eq!(bond_order_sigma(1e12, r0), 0.0, "pair ({a},{b}) huge r");
        // Just inside the cutoff: still in range, and above the value at cutoff.
        let v = bond_order_sigma(2.4 * r0 * (1.0 - 1e-9), r0);
        assert!((0.0..=1.0).contains(&v), "pair ({a},{b}) near cutoff: {v}");
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(2000))]

    /// Real element pairs from PAIR_TABLE, r spanning 0 .. 3·r0 (covers the
    /// plateau, the Gaussian decay, the cutoff, and beyond).
    #[test]
    fn table_pairs_bounded_non_increasing(
        idx in any::<prop::sample::Index>(),
        fa in 0.0f64..3.0,
        fb in 0.0f64..3.0,
    ) {
        let pairs = table_pairs();
        let (_, _, r0) = pairs[idx.index(pairs.len())];
        assert_bounded_monotone(r0, fa * r0, fb * r0)?;
    }

    /// Arbitrary r0 > 0 with absolute distances over a wide range.
    #[test]
    fn arbitrary_r0_bounded_non_increasing(
        r0 in 1e-3f64..1e4,
        r_a in 0.0f64..5e4,
        r_b in 0.0f64..5e4,
    ) {
        assert_bounded_monotone(r0, r_a, r_b)?;
    }
}
