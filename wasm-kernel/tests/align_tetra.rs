//! Property 30: Tetrahedral clusters receive negligible torque (Req 15.4).
//!
//! For any rotation and uniform scale of an ideal tetrahedral CH₄ geometry,
//! the Plane_Alignment torque τ = k_align·η·|n × ẑ| is less than 1% of the
//! torque on a planar H₂O cluster with equal total mass and extent at the
//! same tilt. "Same tilt" means the H₂O cluster is rotated by the same random
//! rotation; rotations that leave the water normal within ~6° of z
//! (|n × ẑ| < 0.1) are rejected, since the reference torque then tends to 0.
//!
//! The applied angle θ from `align_cluster` is compared the same way.
//!
//! A second property adds small random per-atom distortions to CH₄ and checks
//! the same 1% bound up to a fixed amplitude. A deterministic scan prints how
//! η grows with distortion amplitude (run with `--nocapture` to see it).
use proptest::prelude::*;
use wasm_kernel::physics::align::{
    align_cluster, mass_moments, plane_normal, torque_magnitude, Vec3, K_ALIGN_DEFAULT, THETA_MAX,
};

const M_C: f64 = 12.011;
const M_H: f64 = 1.008;
const M_O: f64 = 15.999;
const R_CH: f64 = 108.7; // pm
const R_OH: f64 = 95.84; // pm
const HOH_DEG: f64 = 104.45;
/// Largest per-coordinate distortion (pm) in the distorted-CH₄ property.
/// Measured η ≈ 4.5·amp/r_CH (see the scan test), so 0.02 pm gives η ≲ 1e-3.
/// The torque ratio is η·|n_CH4 × ẑ|/|n_H2O × ẑ| ≤ η/0.1 ≲ 1%, so a larger
/// amplitude could fail on rare draws even though the physics is fine.
const DISTORT_MAX: f64 = 0.02;

fn dot(a: Vec3, b: Vec3) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn cross(a: Vec3, b: Vec3) -> Vec3 {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
fn norm(a: Vec3) -> f64 { dot(a, a).sqrt() }

/// Rotation matrix from a unit quaternion (w, x, y, z).
fn quat_matrix(q: [f64; 4]) -> [[f64; 3]; 3] {
    let n = (q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]).sqrt();
    let [w, x, y, z] = [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
    [
        [1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y - w * z), 2.0 * (x * z + w * y)],
        [2.0 * (x * y + w * z), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z - w * x)],
        [2.0 * (x * z - w * y), 2.0 * (y * z + w * x), 1.0 - 2.0 * (x * x + y * y)],
    ]
}
fn apply(r: &[[f64; 3]; 3], v: Vec3) -> Vec3 { [dot(r[0], v), dot(r[1], v), dot(r[2], v)] }

/// Ideal CH₄: C at the origin, H at (±1, ±1, ±1)/√3 · r_CH (even sign parity).
fn methane() -> (Vec<Vec3>, Vec<f64>) {
    let s = R_CH / 3f64.sqrt();
    let mut p = vec![[0.0; 3]];
    for d in [[1.0, 1.0, 1.0], [1.0, -1.0, -1.0], [-1.0, 1.0, -1.0], [-1.0, -1.0, 1.0]] {
        p.push([d[0] * s, d[1] * s, d[2] * s]);
    }
    (p, vec![M_C, M_H, M_H, M_H, M_H])
}

/// Planar H₂O in the x–y plane (normal along z before rotation).
fn water() -> (Vec<Vec3>, Vec<f64>) {
    let a = HOH_DEG.to_radians() / 2.0;
    (
        vec![[0.0, 0.0, 0.0], [R_OH * a.sin(), R_OH * a.cos(), 0.0], [-R_OH * a.sin(), R_OH * a.cos(), 0.0]],
        vec![M_O, M_H, M_H],
    )
}

fn com(p: &[Vec3], m: &[f64]) -> Vec3 {
    let mt: f64 = m.iter().sum();
    let mut c = [0.0; 3];
    for (x, &mi) in p.iter().zip(m) { for k in 0..3 { c[k] += mi * x[k] / mt; } }
    c
}
/// Largest distance of any atom from the centre of mass.
fn extent(p: &[Vec3], m: &[f64]) -> f64 {
    let c = com(p, m);
    p.iter().map(|x| norm([x[0] - c[0], x[1] - c[1], x[2] - c[2]])).fold(0.0, f64::max)
}

/// Rescale `p` about its COM so its extent is `target`, and `m` so its sum is `mt`.
fn match_mass_extent(p: &mut [Vec3], m: &mut [f64], target: f64, mt: f64) {
    let c = com(p, m);
    let f = target / extent(p, m);
    for x in p.iter_mut() { for k in 0..3 { x[k] = c[k] + (x[k] - c[k]) * f; } }
    let g = mt / m.iter().sum::<f64>();
    for mi in m.iter_mut() { *mi *= g; }
}

/// (η, |n × ẑ|, τ, θ) for a cluster.
fn measure(p: &[Vec3], m: &[f64]) -> (f64, f64, f64, f64) {
    let (_, cov) = mass_moments(p.iter().copied().zip(m.iter().copied())).unwrap();
    let (n, eta) = plane_normal(cov);
    let tilt = norm(cross(n, [0.0, 0.0, 1.0]));
    let tau = torque_magnitude(n, eta, K_ALIGN_DEFAULT);
    let mut pos = p.to_vec();
    let mut vel = vec![[0.0; 3]; p.len()];
    let theta = align_cluster(&mut pos, &mut vel, m, K_ALIGN_DEFAULT, THETA_MAX).unwrap().theta;
    (eta, tilt, tau, theta)
}

/// Rotate and scale CH₄ and H₂O the same way; H₂O gets CH₄'s mass and extent.
/// Returns None when the H₂O normal lies too close to z.
fn pair(q: [f64; 4], scale: f64, distort: &[Vec3])
        -> Option<((f64, f64, f64, f64), (f64, f64, f64, f64))> {
    let r = quat_matrix(q);
    let (mut pc, mc) = methane();
    for (i, x) in pc.iter_mut().enumerate() {
        let d = distort.get(i).copied().unwrap_or([0.0; 3]);
        *x = apply(&r, [x[0] * scale + d[0], x[1] * scale + d[1], x[2] * scale + d[2]]);
    }
    let (mut pw, mut mw) = water();
    for x in pw.iter_mut() { *x = apply(&r, *x); }
    match_mass_extent(&mut pw, &mut mw, extent(&pc, &mc), mc.iter().sum());
    let w = measure(&pw, &mw);
    if w.1 < 0.1 { return None; }
    Some((measure(&pc, &mc), w))
}

fn quat() -> impl Strategy<Value = [f64; 4]> {
    prop::array::uniform4(-1.0f64..1.0).prop_filter("non-degenerate quaternion", |q| {
        q.iter().map(|v| v * v).sum::<f64>() > 0.01
    })
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 512, ..ProptestConfig::default() })]

    /// **Validates: Requirements 15.4**
    #[test]
    fn tetrahedral_torque_below_one_percent_of_planar(q in quat(), scale in 0.5f64..2.0) {
        let Some((c, w)) = pair(q, scale, &[]) else { return Ok(()) };
        prop_assert!(c.0 < 1e-6, "CH4 eta {}", c.0);
        prop_assert!((w.0 - 1.0).abs() < 1e-9, "H2O eta {}", w.0);
        prop_assert!(c.2 < 0.01 * w.2, "tau CH4 {} vs H2O {} (eta {})", c.2, w.2, c.0);
        prop_assert!(c.3 < 0.01 * w.3, "theta CH4 {} vs H2O {}", c.3, w.3);
    }

    /// **Validates: Requirements 15.4**
    #[test]
    fn slightly_distorted_tetrahedron_torque_below_one_percent(
        q in quat(), scale in 0.5f64..2.0,
        d in prop::collection::vec(prop::array::uniform3(-DISTORT_MAX..DISTORT_MAX), 5),
    ) {
        let Some((c, w)) = pair(q, scale, &d) else { return Ok(()) };
        prop_assert!(c.2 < 0.01 * w.2, "tau CH4 {} vs H2O {} (eta {})", c.2, w.2, c.0);
        prop_assert!(c.3 < 0.01 * w.3, "theta CH4 {} vs H2O {}", c.3, w.3);
    }
}

/// Prints the largest CH₄ η over 2000 random distortions per amplitude.
/// Asserts only that η grows with amplitude (it is a report, not a bound).
#[test]
fn eta_scaling_with_distortion_amplitude() {
    let mut rng = 0x2545_f491_4f6c_dd1du64;
    let mut next = || { rng ^= rng << 13; rng ^= rng >> 7; rng ^= rng << 17; (rng >> 11) as f64 / (1u64 << 53) as f64 * 2.0 - 1.0 };
    let mut prev = 0.0;
    println!("amplitude_pm  max_eta     max_eta/(amp/r_CH)");
    for amp in [0.001, 0.01, 0.05, 0.1, 0.5, 1.0, 5.0] {
        let mut max_eta = 0.0f64;
        for _ in 0..2000 {
            let (mut p, m) = methane();
            for x in p.iter_mut() { for k in 0..3 { x[k] += amp * next(); } }
            let (_, cov) = mass_moments(p.iter().copied().zip(m.iter().copied())).unwrap();
            max_eta = max_eta.max(plane_normal(cov).1);
        }
        println!("{amp:>12.3}  {max_eta:<10.3e}  {:.2}", max_eta / (amp / R_CH));
        assert!(max_eta > prev, "eta did not grow at amplitude {amp}");
        prev = max_eta;
    }
}
