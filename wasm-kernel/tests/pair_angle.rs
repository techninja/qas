//! Property 11: Angle forces sum to zero (Req 5.4).
//!
//! For any angle triplet A–B–C and parameter set with cos θ in
//! [−0.9999, 0.9999], the three force vectors returned by `angle_forces` sum
//! to zero within 1e-9 kJ/mol/pm. Parameters are drawn from the shipped scene
//! angle tables (water, CH4) and from realistic UFF ranges. Degenerate
//! geometry (coincident or collinear atoms) must never produce NaN/inf.
//!
//! **Validates: Requirements 5.4**
//!
//! Run: `cargo test --release --features cli --test pair_angle`
use proptest::prelude::*;
use wasm_kernel::physics::pair::{angle_forces, AngleParams};

/// Absolute tolerance from design.md; scaled up only if forces are huge.
const TOL: f64 = 1e-9;

/// Angle parameter rows shipped in `scenes.rs` (cos0, sin2, kθ, r0_ba, r0_bc).
const SCENE_PARAMS: &[(f64, f64, f64, f64, f64)] = &[
    (-0.250549, 0.937225, 600.499, 96.0, 96.0),     // H–O–H water
    (-0.333313, 0.888902, 280.3592, 109.0, 109.0),  // H–C–H methane
];

fn params_strategy() -> impl Strategy<Value = AngleParams> {
    let scene = prop::sample::select(SCENE_PARAMS.to_vec()).prop_map(|(cos0, sin2, kth, r0_ba, r0_bc)| {
        AngleParams { cos0, sin2, kth, r0_ba, r0_bc }
    });
    // UFF-like: θ0 in [60°, 180°], kθ in [10, 1500] kJ/mol, r0 in [60, 250] pm.
    let random = (60.0f64..=180.0, 10.0f64..1500.0, 60.0f64..250.0, 60.0f64..250.0)
        .prop_map(|(theta_deg, kth, r0_ba, r0_bc)| {
            let cos0 = theta_deg.to_radians().cos();
            AngleParams { cos0, sin2: 1.0 - cos0 * cos0, kth, r0_ba, r0_bc }
        });
    prop_oneof![1 => scene, 3 => random]
}

fn unit_vec() -> impl Strategy<Value = [f64; 3]> {
    (-1.0f64..1.0, -1.0f64..1.0, -1.0f64..1.0)
        .prop_filter("non-zero direction", |(x, y, z)| x * x + y * y + z * z > 1e-4)
        .prop_map(|(x, y, z)| {
            let n = (x * x + y * y + z * z).sqrt();
            [x / n, y / n, z / n]
        })
}

fn add(p: [f64; 3], d: [f64; 3], s: f64) -> [f64; 3] {
    [p[0] + d[0] * s, p[1] + d[1] * s, p[2] + d[2] * s]
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }

/// Checks every component is finite and, if the gate is open, the net force is ~0.
fn check(a: [f64; 3], b: [f64; 3], c: [f64; 3], p: &AngleParams) -> Result<(), TestCaseError> {
    let Some(f) = angle_forces(a, b, c, p) else { return Ok(()) };
    let scale = f.iter().flatten().fold(0.0f64, |m, v| m.max(v.abs()));
    for (i, v) in f.iter().flatten().enumerate() {
        prop_assert!(v.is_finite(), "non-finite force component {i}: {f:?} for a={a:?} b={b:?} c={c:?} p={p:?}");
    }
    let tol = TOL.max(1e-12 * scale);
    for k in 0..3 {
        let s = f[0][k] + f[1][k] + f[2][k];
        prop_assert!(s.abs() <= tol, "axis {k}: net {s} > {tol} (scale {scale}); f={f:?} a={a:?} b={b:?} c={c:?} p={p:?}");
    }
    Ok(())
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(2000))]

    /// Property 11 over random non-degenerate triplets inside the BO gate range.
    #[test]
    fn angle_forces_sum_to_zero(
        p in params_strategy(),
        b in (-500.0f64..500.0, -500.0f64..500.0, -500.0f64..500.0),
        du in unit_vec(),
        dv in unit_vec(),
        // Fraction of the BO cutoff (2.4·r0); 20 pm floor matches the kernel clamp.
        fj in 0.0f64..1.0,
        fk in 0.0f64..1.0,
    ) {
        let cos_t = dot(du, dv);
        prop_assume!(cos_t.abs() <= 0.9999);
        let b = [b.0, b.1, b.2];
        let rj = 20.0 + fj * (2.4 * p.r0_ba - 20.0);
        let rk = 20.0 + fk * (2.4 * p.r0_bc - 20.0);
        check(add(b, du, rj), b, add(b, dv, rk), &p)?;
    }

    /// Degenerate geometry: coincident and collinear triplets must stay finite.
    #[test]
    fn degenerate_triplets_are_finite(
        p in params_strategy(),
        b in (-500.0f64..500.0, -500.0f64..500.0, -500.0f64..500.0),
        d in unit_vec(),
        r in 0.0f64..200.0,
    ) {
        let b = [b.0, b.1, b.2];
        let cases = [
            (b, b, b),                                  // all coincident
            (b, b, add(b, d, r)),                       // A on B
            (add(b, d, r), b, b),                       // C on B
            (add(b, d, r), b, add(b, d, r)),            // A on C
            (add(b, d, r), b, add(b, d, 0.5 * r + 30.0)), // collinear, same side
            (add(b, d, r), b, add(b, d, -r)),           // collinear, opposite (θ = 180°)
        ];
        for (a, bb, c) in cases { check(a, bb, c, &p)?; }
    }
}

#[test]
fn linear_center_sin2_zero_is_finite() {
    // θ0 = 180° gives sin2 = 0, which takes the kθ-only branch.
    let p = AngleParams { cos0: -1.0, sin2: 0.0, kth: 500.0, r0_ba: 116.0, r0_bc: 116.0 };
    for c in [[-116.0, 0.0, 0.0], [116.0, 0.0, 0.0], [0.0, 116.0, 0.0], [0.0; 3]] {
        let f = angle_forces([116.0, 0.0, 0.0], [0.0; 3], c, &p).expect("gate open");
        assert!(f.iter().flatten().all(|v| v.is_finite()), "c={c:?}: {f:?}");
        for k in 0..3 { assert!((f[0][k] + f[1][k] + f[2][k]).abs() <= TOL); }
    }
}
