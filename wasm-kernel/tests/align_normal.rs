//! Property 29: Plane_Alignment turns the normal toward z in proportion to
//! planarity (Req 15.1, 15.2).
//!
//! For any cluster, the planarity factor η lies in [0, 1], the applied angle
//! equals min(k_align·η·|n × ẑ|·DT, θ_max), and after the step the angle
//! between the normal and ẑ is no larger than before. When θ is below that
//! angle, the angle shrinks by exactly θ.
//!
//! Clusters are 3–12 atoms with random masses. In-plane coordinates are drawn
//! in a local frame, an out-of-plane noise scale controls η (zero noise gives
//! a planar cluster, η = 1), and the cluster is then rotated to a random
//! orientation and translated.
//!
//! **Validates: Requirements 15.1, 15.2**

use proptest::prelude::*;
use wasm_kernel::physics::align::{
    align_angle, align_cluster, jacobi_eigen, mass_moments, plane_normal, planarity, rotate,
    torque_magnitude, Vec3, K_ALIGN_DEFAULT, THETA_MAX,
};
use wasm_kernel::physics::DT;

const Z: Vec3 = [0.0, 0.0, 1.0];

fn dot(a: Vec3, b: Vec3) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn cross(a: Vec3, b: Vec3) -> Vec3 {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
fn norm(a: Vec3) -> f64 { dot(a, a).sqrt() }
fn unit(a: Vec3) -> Vec3 { let n = norm(a); [a[0] / n, a[1] / n, a[2] / n] }

/// Angle between a normal and ẑ, sign-insensitive (normals are axes).
fn tilt(n: Vec3) -> f64 { norm(cross(n, Z)).atan2(dot(n, Z).abs()) }

/// Random rotation from Euler angles (z-y-z), applied to a vector.
fn euler(v: Vec3, a: f64, b: f64, c: f64) -> Vec3 {
    let rz = |v: Vec3, t: f64| [v[0] * t.cos() - v[1] * t.sin(), v[0] * t.sin() + v[1] * t.cos(), v[2]];
    let ry = |v: Vec3, t: f64| [v[0] * t.cos() + v[2] * t.sin(), v[1], -v[0] * t.sin() + v[2] * t.cos()];
    rz(ry(rz(v, c), b), a)
}

#[derive(Debug, Clone)]
struct Cluster {
    pos: Vec<Vec3>,
    vel: Vec<Vec3>,
    mass: Vec<f64>,
}

/// A near-planar cluster: in-plane spread up to 150 pm, out-of-plane noise
/// `noise` × spread, random orientation and offset.
fn cluster() -> impl Strategy<Value = Cluster> {
    (3usize..=12).prop_flat_map(|n| {
        (
            prop::collection::vec((-1.0f64..1.0, -1.0f64..1.0, -1.0f64..1.0, 1.0f64..32.0,
                                   -1.0f64..1.0, -1.0f64..1.0, -1.0f64..1.0), n),
            prop_oneof![Just(0.0), 0.0f64..0.05, 0.0f64..1.2],
            30.0f64..150.0,
            0.0f64..std::f64::consts::TAU,
            0.0f64..std::f64::consts::PI,
            0.0f64..std::f64::consts::TAU,
            prop::array::uniform3(-500.0f64..500.0),
        )
    }).prop_map(|(pts, noise, spread, a, b, c, off)| {
        let mut pos = Vec::new();
        let mut vel = Vec::new();
        let mut mass = Vec::new();
        for (x, y, z, m, vx, vy, vz) in pts {
            let local = [x * spread, y * spread * 0.7, z * spread * noise];
            let r = euler(local, a, b, c);
            pos.push([r[0] + off[0], r[1] + off[1], r[2] + off[2]]);
            vel.push([vx, vy, vz]);
            mass.push(m);
        }
        Cluster { pos, vel, mass }
    })
}

fn moments(pos: &[Vec3], mass: &[f64]) -> (Vec3, [[f64; 3]; 3]) {
    mass_moments(pos.iter().copied().zip(mass.iter().copied())).unwrap()
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(512))]

    /// η ∈ [0, 1]; θ = min(k·η·|n×ẑ|·DT, θ_max); the tilt never grows and
    /// shrinks by exactly θ when θ < tilt.
    #[test]
    fn step_turns_normal_by_theta(c in cluster(),
                                  k_align in prop_oneof![Just(K_ALIGN_DEFAULT), 0.0f64..2.0]) {
        let (_, cov) = moments(&c.pos, &c.mass);
        let (vals, _) = jacobi_eigen(cov);
        let (n, eta) = plane_normal(cov);
        prop_assert!((0.0..=1.0).contains(&eta), "eta {eta}");
        prop_assert!(n[2] >= 0.0 && (norm(n) - 1.0).abs() < 1e-12, "normal {n:?}");

        let (mut pos, mut vel) = (c.pos.clone(), c.vel.clone());
        let s = align_cluster(&mut pos, &mut vel, &c.mass, k_align, THETA_MAX).unwrap();
        prop_assert_eq!(s.normal, n);
        prop_assert_eq!(s.eta, eta);
        let s_cross = norm(cross(n, Z));
        let expect = if s_cross > 1e-12 { (k_align * eta * s_cross * DT).min(THETA_MAX) } else { 0.0 };
        prop_assert!((s.theta - expect).abs() <= 1e-12, "theta {} vs {expect}", s.theta);
        prop_assert!(s.theta <= THETA_MAX);
        prop_assert!((torque_magnitude(n, eta, k_align) - k_align * eta * s_cross).abs() <= 1e-12);

        // The pre-step normal carried by the applied rotation.
        let before = tilt(n);
        let rn = rotate(n, s.axis, s.theta.cos(), s.theta.sin());
        let after = tilt(rn);
        prop_assert!(after <= before + 1e-12, "tilt {before} -> {after}");
        if s.theta < before {
            prop_assert!((before - after - s.theta).abs() < 1e-10,
                         "tilt {before} -> {after}, theta {}", s.theta);
        }

        // The normal recomputed from the rotated cluster agrees, when the
        // smallest eigenvalue is well separated (normal well defined).
        if vals[1] - vals[2] > 0.05 * vals[0] {
            let (_, cov2) = moments(&pos, &c.mass);
            let (n2, eta2) = plane_normal(cov2);
            prop_assert!((tilt(n2) - after).abs() < 1e-8, "recomputed tilt {} vs {after}", tilt(n2));
            prop_assert!((eta2 - eta).abs() < 1e-9, "eta {eta} -> {eta2}");
        }
    }

    /// θ is proportional to η for fixed n while below the cap, and capped at θ_max.
    #[test]
    fn theta_proportional_to_eta_and_capped(
        nv in prop::array::uniform3(-1.0f64..1.0).prop_filter("nonzero", |v| norm(*v) > 0.1),
        eta in 0.0f64..1.0, scale in 0.0f64..1.0, k_align in 0.0f64..2.0,
    ) {
        let mut n = unit(nv);
        if n[2] < 0.0 { n = [-n[0], -n[1], -n[2]]; }
        prop_assume!(norm(cross(n, Z)) > 1e-6);
        let (ax1, t1) = align_angle(n, eta, k_align, f64::INFINITY);
        let (ax2, t2) = align_angle(n, eta * scale, k_align, f64::INFINITY);
        prop_assert!((t2 - scale * t1).abs() <= 1e-15 + 1e-12 * t1, "{t2} vs {scale}·{t1}");
        prop_assert!(dot(ax1, n).abs() < 1e-12 && dot(ax1, Z).abs() < 1e-12);
        prop_assert_eq!(ax1, ax2);
        let (_, tc) = align_angle(n, eta, k_align, THETA_MAX);
        prop_assert_eq!(tc, t1.min(THETA_MAX));
        // Large enough rate always hits the cap exactly.
        let (_, tbig) = align_angle(n, 1.0, 1e6, THETA_MAX);
        prop_assert_eq!(tbig, THETA_MAX);
    }

    /// A cluster lying in the x–y plane (normal ∥ ẑ) is not rotated.
    #[test]
    fn normal_parallel_to_z_gives_no_rotation(c in cluster(), spin in 0.0f64..std::f64::consts::TAU) {
        let pos: Vec<Vec3> = c.pos.iter().enumerate()
            .map(|(i, _)| {
                let (x, y) = ((i as f64 * 37.0).sin() * 80.0, (i as f64 * 53.0).cos() * 60.0);
                [x * spin.cos() - y * spin.sin() + 10.0, x * spin.sin() + y * spin.cos() - 5.0, 42.0]
            }).collect();
        let (mut p, mut v) = (pos.clone(), c.vel.clone());
        let s = align_cluster(&mut p, &mut v, &c.mass, 1.0, THETA_MAX).unwrap();
        prop_assert_eq!(s.theta, 0.0);
        prop_assert_eq!(p, pos);
        prop_assert_eq!(v, c.vel);
        prop_assert_eq!(align_angle(Z, 1.0, 1.0, THETA_MAX).1, 0.0);
    }
}

/// Planar cluster has η = 1; isotropic spectrum has η = 0.
#[test]
fn planarity_extremes() {
    assert_eq!(planarity([3.0, 1.0, 0.0]), 1.0);
    assert_eq!(planarity([2.0, 2.0, 2.0]), 0.0);
    assert_eq!(planarity([0.0, 0.0, 0.0]), 0.0);
}
