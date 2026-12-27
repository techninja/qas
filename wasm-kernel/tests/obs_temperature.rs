//! Property 21: Temperature from kinetic energy (Req 11.2).
//!
//! For any set of N active atoms with random elements, masses and velocities,
//! the reported temperature equals 2·KE / ((3N − 3)·k_B) within 1e-12
//! relative, and is 0 when N ≤ 1.
//!
//! Kernel unit system (src/physics/types.rs, src/physics/observables.rs):
//! mass in amu, velocity in pm/fs, and 1 amu·(pm/fs)² = 1 kJ/mol, so ½mv² is
//! KE in kJ/mol directly. Temperature uses the molar Boltzmann
//! constant `R_GAS = 0.0083144626` kJ/(mol·K). This test restates that
//! constant independently (`K_B_KJ_MOL_K`) and asserts it matches.
//!
//! **Validates: Requirements 11.2**
//!
//! Run: `cargo test --release --features cli --test obs_temperature`
use proptest::prelude::*;
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{load_scene_by_id, EL_TABLE};

/// Molar Boltzmann constant k_B·N_A in kJ/(mol·K).
const K_B_KJ_MOL_K: f64 = 0.0083144626;
const REL_TOL: f64 = 1e-12;
const MAX_N: usize = 64;

/// Standard atomic masses (amu) in `EL_TABLE` element order.
const MASSES: [f64; N_ELEMENTS] = [
    1.008, 12.011, 14.007, 15.999, 18.998, 22.990, 24.305, 30.974,
    32.06, 35.45, 39.948, 39.098, 40.078, 55.845, 79.904, 126.904,
    4.0026, 6.94, 9.0122, 10.81, 20.180,
];

#[derive(Debug, Clone)]
struct AtomSpec { el: usize, v: [f64; 3] }

fn atom_strategy() -> impl Strategy<Value = AtomSpec> {
    (0..N_ELEMENTS, prop::array::uniform3(-5.0f64..5.0))
        .prop_map(|(el, v)| AtomSpec { el, v })
}

/// A State with the shipped element/pair tables and exactly `atoms` active,
/// placed on a 300 pm grid so no two atoms overlap.
fn build_state(atoms: &[AtomSpec]) -> State {
    let mut st = State::new();
    assert!(load_scene_by_id(&mut st, "water_cluster"));
    for a in st.active.iter_mut() { *a = false; }
    st.n_bonds = 0;
    st.n_angles = 0;
    st.n_morse_seed = 0;
    st.width_pm = 2400.0;
    st.height_pm = 2400.0;
    st.depth_pm = 2400.0;
    st.k_iso = 0.0;
    for (slot, a) in atoms.iter().enumerate() {
        let b = slot * ATOM_STRIDE;
        let (gx, gy, gz) = (slot % 4, (slot / 4) % 4, slot / 16);
        st.atoms[b..b + ATOM_STRIDE].fill(0.0);
        st.atoms[b] = 300.0 + 300.0 * gx as f64;
        st.atoms[b + 1] = 300.0 + 300.0 * gy as f64;
        st.atoms[b + 2] = -900.0 + 300.0 * gz as f64;
        st.atoms[b + 3] = a.v[0];
        st.atoms[b + 4] = a.v[1];
        st.atoms[b + 5] = a.v[2];
        st.atoms[b + 9] = MASSES[a.el];
        st.atoms[b + 11] = EL_TABLE[a.el * EL_STRIDE];
        st.atoms[b + 12] = EL_TABLE[a.el * EL_STRIDE + 1];
        st.atoms[b + 13] = st.bath_temp;
        for k in 0..REAX_STRIDE { st.reax[slot * REAX_STRIDE + k] = EL_TABLE[a.el * EL_STRIDE + 2 + k]; }
        st.el_idx[slot] = a.el;
        st.active[slot] = true;
        st.cooldowns[slot] = 0;
    }
    st.rebuild_slots();
    st
}

/// Independent reference: T = 2·KE / ((3N − 3)·k_B), 0 for N ≤ 1.
fn reference(atoms: &[AtomSpec]) -> (f64, f64) {
    // Sum in reverse order so the reference does not mirror the kernel loop.
    let ke: f64 = atoms.iter().rev()
        .map(|a| 0.5 * MASSES[a.el] * a.v.iter().map(|c| c * c).sum::<f64>())
        .sum();
    let n = atoms.len();
    let t = if n <= 1 { 0.0 } else { 2.0 * ke / ((3 * n - 3) as f64 * K_B_KJ_MOL_K) };
    (ke, t)
}

fn close(a: f64, b: f64) -> bool {
    (a - b).abs() <= REL_TOL * a.abs().max(b.abs()).max(f64::MIN_POSITIVE)
}

fn check(atoms: &[AtomSpec]) -> Result<(), TestCaseError> {
    let (ke_ref, t_ref) = reference(atoms);
    let mut st = build_state(atoms);
    prop_assert_eq!(st.n_atoms, atoms.len());
    let ke = total_ke(&st);
    prop_assert!(close(ke, ke_ref), "KE {} vs {}", ke, ke_ref);
    let t = temperature(ke, st.n_atoms);
    prop_assert!(close(t, t_ref), "temperature() {} vs {}", t, t_ref);
    refresh_obs(&mut st);
    prop_assert!(close(st.obs[OBS_KE], ke_ref), "obs KE {} vs {}", st.obs[OBS_KE], ke_ref);
    prop_assert!(close(st.obs[OBS_T], t_ref), "obs T {} vs {}", st.obs[OBS_T], t_ref);
    // refresh_obs must not touch velocities.
    for (slot, a) in atoms.iter().enumerate() {
        prop_assert_eq!(&st.atoms[slot * ATOM_STRIDE + 3..slot * ATOM_STRIDE + 6], &a.v[..]);
    }
    Ok(())
}

#[test]
fn kernel_boltzmann_constant_matches() {
    assert_eq!(R_GAS, K_B_KJ_MOL_K);
}

#[test]
fn small_n_cases() {
    // N = 0 and N = 1: no degrees of freedom after removing the centre of mass.
    check(&[]).unwrap();
    check(&[AtomSpec { el: 3, v: [1.0, -2.0, 0.5] }]).unwrap();
    assert_eq!(temperature(123.0, 0), 0.0);
    assert_eq!(temperature(123.0, 1), 0.0);
    // N = 2: 3 DOF, two H atoms at 1 pm/fs along x → KE = 1.008 kJ/mol.
    let two = [AtomSpec { el: 0, v: [1.0, 0.0, 0.0] }, AtomSpec { el: 0, v: [-1.0, 0.0, 0.0] }];
    check(&two).unwrap();
    let st = build_state(&two);
    let expected = 2.0 * 1.008 / (3.0 * K_B_KJ_MOL_K);
    assert!(close(temperature(total_ke(&st), 2), expected));
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(256))]
    #[test]
    fn temperature_from_kinetic_energy(atoms in prop::collection::vec(atom_strategy(), 0..=MAX_N)) {
        check(&atoms)?;
    }
}
