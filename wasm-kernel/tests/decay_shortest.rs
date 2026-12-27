//! The shortest-lived Decaying_Nuclide read (subatomic-expansion task 13.5;
//! design Component 24; Req 42.6), the page's Auto_Clock input:
//!
//! * atom_builder's ³H is the shortest at load, with its Detailed_Tier
//!   half-life; two placed ²⁹⁴Og take over, counted twice;
//! * ²⁸²Cn (fission only) is radioactive but not a Decaying_Nuclide, so a
//!   box of it has none, and nothing counts with the Subatomic_Layer off;
//! * a placed ²⁹⁴Og chain moves the shortest to ²⁹⁰Lv and ²⁸⁶Fl, and none
//!   is left once only ²⁸²Cn remains;
//! * the read changes no state: a run that reads it every frame steps the
//!   same atoms, compositions and decays as one that does not.
//!
//! Run: `cargo test --release --features cli --test decay_shortest`
use wasm_kernel::physics::atom_add::{place_z, NewAtomZ};
use wasm_kernel::physics::decay::{self, Shortest};
use wasm_kernel::physics::nuclides::{self, find, full};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::load_scene_by_id;

/// ²⁹⁴Og at rest, neutral, at (x, 600) pm.
fn og(x: f64) -> NewAtomZ { NewAtomZ { pos: [x, 600.0, 0.0], vel: [0.0; 3], z: 118, n: 176, q: 0, t_eff: 298.0 } }

fn builder() -> Box<State> {
    let mut st = Box::new(State::new());
    st.set_config("baseline").unwrap();
    assert!(load_scene_by_id(&mut st, "atom_builder"));
    st
}

fn bits(v: &[f64]) -> Vec<u64> { v.iter().map(|x| x.to_bits()).collect() }

#[test]
fn the_shortest_decaying_nuclide_and_the_atoms_that_hold_it() {
    let mut st = builder();
    let t3 = find(1, 2).unwrap();
    let h3 = nuclides::detailed(t3).unwrap().half_life_s;
    assert_eq!(decay::shortest(&st), Some(Shortest { t_half_s: h3, row: t3, count: 1 }));
    assert_eq!(decay::half_life_s(t3), h3);
    let k294 = find(118, 176).unwrap();
    for x in [300.0, 1700.0] { place_z(&mut st, &og(x)).unwrap(); }
    let s = decay::shortest(&st).unwrap();
    assert_eq!((s.row, s.count, s.t_half_s), (k294, 2, full::half_life_s(k294) as f64));
    assert!((s.t_half_s - 7e-4).abs() < 1e-9, "NUBASE2020: 0.7 ms");
    assert_eq!(s.record(), [s.t_half_s, k294 as f64, 2.0, 118.0, 176.0, 0.0]);
    st.subatomic = false;
    assert_eq!(decay::shortest(&st), None, "the layer off: nothing decays");
}

#[test]
fn a_nuclide_with_only_unmodelled_modes_is_not_decaying() {
    let cn = find(112, 170).unwrap();
    assert!(decay::lambda(cn) > 0.0 && !nuclides::is_stable(cn), "²⁸²Cn is radioactive");
    assert!(!decay::is_decaying(cn) && decay::is_decaying(find(118, 176).unwrap()));
    assert!(!decay::is_decaying(find(1, 0).unwrap()), "¹H is stable");
    let mut st = Box::new(State::new());
    st.subatomic = true;
    assert_eq!(decay::shortest(&st), None, "an empty box");
    for x in [300.0, 900.0] { place_z(&mut st, &NewAtomZ { z: 112, n: 170, ..og(x) }).unwrap(); }
    assert_eq!(decay::shortest(&st), None, "²⁸²Cn only");
    place_z(&mut st, &NewAtomZ { z: 1, n: 2, ..og(1500.0) }).unwrap();
    assert_eq!(decay::shortest(&st).map(|s| (s.row, s.count)), Some((find(1, 2).unwrap(), 1)));
}

#[test]
fn a_placed_oganesson_chain_moves_the_shortest_and_the_read_changes_nothing() {
    let (mut a, mut b) = (builder(), builder());
    for st in [&mut a, &mut b] {
        // ³H out of the way (it would be the shortest after the chain), then ²⁹⁴Og.
        let h3 = st.slots[4];
        st.active[h3] = false;
        st.rebuild_slots();
        place_z(st, &og(1000.0)).unwrap();
        assert!(decay::set_scale(st, 1e40), "every Decaying_Nuclide decays at the next boundary");
    }
    let mut seen = Vec::new();
    for _ in 0..6 {
        let s = decay::shortest(&a).map(|s| (full::z(s.row), full::n(s.row), s.count));
        if seen.last() != Some(&s) { seen.push(s); }
        step_frame_inner(&mut a);
        step_frame_inner(&mut b);
    }
    assert_eq!(seen, [Some((118, 176, 1)), Some((116, 174, 1)), Some((114, 172, 1)), None], "Og → Lv → Fl → Cn");
    let cn = find(112, 170).unwrap();
    assert!(a.slots.iter().any(|&s| a.comp.nuclide[s] == cn), "²⁸²Cn stays");
    assert_eq!((bits(&a.atoms), &a.comp, a.decay_stats), (bits(&b.atoms), &b.comp, b.decay_stats), "read-only");
    assert_eq!((a.decay_scale, a.frame_count, a.slots.clone()), (b.decay_scale, b.frame_count, b.slots.clone()));
}
