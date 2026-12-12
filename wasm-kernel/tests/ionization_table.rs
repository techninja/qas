//! Electron ops book the Ionization_Table (subatomic-expansion task 3.17;
//! design Component 17; Req 30.4–30.8, 30.10), by example through the queue
//! and the Composition_Event log, as the CLI, the Wasm_Build and the
//! Sim_Worker apply them:
//!
//! * H − e books +13.598434599702 eV and Na − e +5.13907696 eV (NIST ASD);
//!   Cl + e books −3.612725 eV (−EA, Ning and Lu 2022) and Na⁺ + e
//!   −5.13907696 eV (recombination restores IE(Na⁰)).
//! * N + e is refused as `unboundAnion` (12) and changes nothing.
//! * Og − e books the Slater estimate of a stage NIST does not list, flagged.
//! * A remove then an add sum to exactly zero (Req 30.10).
//!
//! The Property 24 proptest is task 3.18. Run:
//! `cargo test --release --features cli --test ionization_table`
use wasm_kernel::layout::el_mass;
use wasm_kernel::physics::composition::*;
use wasm_kernel::physics::composition_api::{self as api, tickle, CE_DE, COMP_EVENT_STRIDE};
use wasm_kernel::physics::ionization::{self, IE_ESTIMATED, IE_THEORETICAL};
use wasm_kernel::physics::qeq::KJ_PER_EV;
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{load_scene_def, Geometry, Ignition, SceneDef, A};

/// (element index, partial charge): H, Na, Cl, N, Na⁺, and an Ar the tests turn into Og.
const ATOMS: [(usize, f64); 6] = [(0, 0.0), (5, 0.0), (9, 0.0), (2, 0.0), (5, 1.0), (10, 0.0)];

/// The lone atoms of `ATOMS` 600 pm or more apart, the layer on.
fn lone_atoms() -> Box<State> {
    let atoms: Vec<A> = ATOMS.iter().enumerate().map(|(k, &(el, charge))| A {
        x: 300.0 + 800.0 * (k % 3) as f64, y: 400.0 + 1200.0 * (k / 3) as f64, z: 0.0,
        mass: el_mass(el), charge, el,
    }).collect();
    let def: &'static SceneDef = Box::leak(Box::new(SceneDef {
        id: "ionization_table_test", bath_temp: 298.0, gamma: 0.3, morse_scale: 1.0,
        width_pm: 2400.0, height_pm: 2400.0, depth_pm: 2400.0, pad_pm: 75.0, k_iso: 0.0, subatomic: true,
        ignition: Ignition::None,
        geometry: Geometry::Explicit { atoms: Box::leak(atoms.into_boxed_slice()), bonds: &[], angles: &[] },
    }));
    let mut st = Box::new(State::new());
    st.cfg = find_config("baseline").unwrap();
    load_scene_def(&mut st, def);
    assert!(st.subatomic);
    st
}

/// Turn `slot` into a neutral ²⁹⁴Og (Z 118, an Unsupported_Element).
fn make_og(st: &mut State, slot: usize) {
    (st.comp.z[slot], st.comp.n[slot], st.comp.ne[slot]) = (118, 176, 118);
    derive(st, slot);
    assert!(st.comp.unsupported[slot]);
}

/// Queue `ops`, step one frame, and return the frame's event dE values (kJ/mol).
fn run(st: &mut State, ops: &[(usize, Op)]) -> Vec<f64> {
    for &(slot, op) in ops { tickle(st, slot, op).unwrap_or_else(|e| panic!("slot {slot} {op:?}: {e:?}")); }
    step_frame_inner(st);
    api::events(st).chunks_exact(COMP_EVENT_STRIDE).map(|e| e[CE_DE]).collect()
}

#[test]
fn electron_ops_book_nist_energies_and_electron_affinities() {
    let mut st = lone_atoms();
    let s = st.slots.clone();
    let (h, na, cl, na_ion) = (s[0], s[1], s[2], s[4]);
    assert_eq!([h, na, cl, na_ion].map(|i| net_charge(&st, i)), [0, 0, 0, 1]);
    let kj = run(&mut st, &[(h, Op::RemoveE), (na, Op::RemoveE), (cl, Op::AddE), (na_ion, Op::AddE)]);
    // The values to the precision the task states, then bit for bit: the table
    // value times F (kJ/mol per eV), with the sign of the op.
    let ev: Vec<f64> = kj.iter().map(|x| x / KJ_PER_EV).collect();
    for (got, want) in ev.iter().zip([13.598, 5.139, -3.613, -5.139]) {
        assert!((got - want).abs() < 5e-4, "{ev:?}");
    }
    assert_eq!(kj, vec![13.598434599702 * KJ_PER_EV, 5.13907696 * KJ_PER_EV, -3.612725 * KJ_PER_EV,
                        -5.13907696 * KJ_PER_EV]);
    assert_eq!(ionization::ie(1, 0).unwrap().1, IE_THEORETICAL, "NIST marks H's value ( )");
    assert_eq!([h, na, cl, na_ion].map(|i| net_charge(&st, i)), [1, 1, -1, 0]);
}

#[test]
fn an_unbound_anion_is_refused_and_changes_nothing() {
    let mut st = lone_atoms();
    let (n, cl) = (st.slots[3], st.slots[2]);
    let bits = |st: &State| st.atoms.iter().map(|x| x.to_bits()).collect::<Vec<u64>>();
    let (comp, atoms) = (st.comp.clone(), bits(&st));
    assert_eq!(apply_op(&mut st, n, Op::AddE, Cause::User), Err(CompError::UnboundAnion), "N⁻ has no bound state");
    assert_eq!(tickle(&mut st, n, Op::AddE), Err(CompError::UnboundAnion));
    assert_eq!(api::tickle_code(&mut st, n, Op::AddE as u8), 12);
    assert!(st.comp == comp && bits(&st) == atoms && st.n_pending == 0 && st.n_comp == 0);
    // Cl⁻ is bound, Cl²⁻ is not: the second queued + e is refused.
    assert_eq!(tickle(&mut st, cl, Op::AddE), Ok(()));
    assert_eq!(tickle(&mut st, cl, Op::AddE), Err(CompError::UnboundAnion));
    assert_eq!(CompError::UnboundAnion.name(), "unboundAnion");
}

#[test]
fn a_stage_nist_does_not_list_books_the_flagged_slater_estimate() {
    let mut st = lone_atoms();
    let og = st.slots[5];
    make_og(&mut st, og);
    let (v, flags) = ionization::ie(118, 0).unwrap();
    assert_eq!((flags & IE_ESTIMATED, v.to_bits()), (IE_ESTIMATED, ionization::slater_ie(118, 0).to_bits()));
    let kj = run(&mut st, &[(og, Op::RemoveE)]);
    assert_eq!(kj, vec![v * KJ_PER_EV]);
    assert!((v - 20.655).abs() < 1e-3, "Og⁰ ≈ {v} eV (Slater)");
}

#[test]
fn a_remove_then_an_add_sums_to_zero_exactly() {
    let mut st = lone_atoms();
    let s = st.slots.clone();
    make_og(&mut st, s[5]);
    let mut cases = 0;
    for &slot in &s {
        // Three stages deep where the atom has the electrons (H has one).
        for _ in 0..st.comp.ne[slot].min(3) {
            let (a, b) = (run(&mut st, &[(slot, Op::RemoveE)]), run(&mut st, &[(slot, Op::AddE)]));
            assert!(a[0] > 0.0 && a[0] + b[0] == 0.0, "slot {slot}: {a:?} {b:?}");
            run(&mut st, &[(slot, Op::RemoveE)]);
            cases += 1;
        }
    }
    assert_eq!(cases, 16);
    // From an anion: Cl⁻ − e books +EA, + e −EA.
    let mut st = lone_atoms();
    let cl = st.slots[2];
    run(&mut st, &[(cl, Op::AddE)]);
    let (a, b) = (run(&mut st, &[(cl, Op::RemoveE)]), run(&mut st, &[(cl, Op::AddE)]));
    assert_eq!((a[0], b[0]), (3.612725 * KJ_PER_EV, -3.612725 * KJ_PER_EV));
}
