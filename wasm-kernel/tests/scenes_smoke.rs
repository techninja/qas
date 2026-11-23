//! Scene smoke tests (Req 6.3, 12.1).
//!
//! The Ar scenes (`argon_water`, `argon_cluster`), the dense `water_liquid`
//! scene, and the 192-atom `knallgas_3d` scene load with the exact atom
//! counts and element composition, sit inside their box, have no overlapping atoms and no
//! seeded Ar bonds, and step a few frames without going non-finite. The
//! `grid_fill` layout seeds of the existing reactive scenes stay fixed.
//!
//! **Validates: Requirements 6.3, 12.1**
//!
//! Run: `cargo test --release --features cli --test scenes_smoke`
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{find_scene, layout_seed, load_scene_by_id};

const EL_H: usize = 0;
const EL_O: usize = 3;
const EL_AR: usize = 10;

fn load(id: &str) -> State {
    let mut st = State::new();
    assert!(load_scene_by_id(&mut st, id), "scene {id} is in the catalog");
    st
}

fn active_slots(st: &State) -> Vec<usize> {
    (0..MAX_ATOMS).filter(|&k| st.active[k]).collect()
}

fn pos(st: &State, k: usize) -> [f64; 3] {
    let b = k * ATOM_STRIDE;
    [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]]
}

/// (H, O, Ar, total) over active atoms.
fn composition(st: &State) -> (usize, usize, usize, usize) {
    let slots = active_slots(st);
    let n = |el| slots.iter().filter(|&&k| st.el_idx[k] == el).count();
    (n(EL_H), n(EL_O), n(EL_AR), slots.len())
}

fn min_pair_sep(st: &State) -> f64 {
    let slots = active_slots(st);
    let mut best = f64::INFINITY;
    for (a, &i) in slots.iter().enumerate() {
        let pi = pos(st, i);
        for &j in &slots[a + 1..] {
            let pj = pos(st, j);
            let d = ((pi[0] - pj[0]).powi(2) + (pi[1] - pj[1]).powi(2) + (pi[2] - pj[2]).powi(2)).sqrt();
            best = best.min(d);
        }
    }
    best
}

fn ar_bond_count(st: &State) -> usize {
    (0..st.n_bonds.min(MAX_BONDS))
        .filter(|&b| st.bonds[b * BOND_STRIDE + 6] >= 0.5)
        .filter(|&b| {
            let i = st.bonds[b * BOND_STRIDE] as usize;
            let j = st.bonds[b * BOND_STRIDE + 1] as usize;
            st.el_idx[i] == EL_AR || st.el_idx[j] == EL_AR
        })
        .count()
}

fn assert_inside_box(st: &State, id: &str) {
    // x ∈ [0, w], y ∈ [0, h], z ∈ [-d/2, d/2] (see `apply_boundary`).
    let lo = [0.0, 0.0, -st.depth_pm * 0.5];
    let hi = [st.width_pm, st.height_pm, st.depth_pm * 0.5];
    for k in active_slots(st) {
        let p = pos(st, k);
        for ax in 0..3 {
            assert!(p[ax].is_finite() && p[ax] >= lo[ax] - 1e-9 && p[ax] <= hi[ax] + 1e-9,
                "{id}: atom {k} axis {ax} at {} outside [{}, {}]", p[ax], lo[ax], hi[ax]);
        }
    }
}

fn assert_finite(st: &State, id: &str, frame: usize) {
    for k in active_slots(st) {
        let b = k * ATOM_STRIDE;
        for f in 0..6 {
            assert!(st.atoms[b + f].is_finite(), "{id}: atom {k} field {f} non-finite at frame {frame}");
        }
    }
}

fn check_scene(id: &str, expect: (usize, usize, usize, usize), min_sep: f64) -> State {
    let st = load(id);
    assert_eq!(composition(&st), expect, "{id}: (H, O, Ar, total)");
    assert_eq!(st.n_atoms, expect.3, "{id}: n_atoms");
    assert_inside_box(&st, id);
    let sep = min_pair_sep(&st);
    assert!(sep >= min_sep, "{id}: min pair separation {sep} pm < {min_sep} pm");
    assert_eq!(ar_bond_count(&st), 0, "{id}: Ar bonds seeded");
    st
}

fn step_finite(mut st: State, id: &str, frames: usize) {
    for f in 1..=frames {
        step_frame_inner(&mut st);
        assert_finite(&st, id, f);
    }
}

#[test]
fn argon_water_loads_water_cluster_plus_8_ar() {
    let st = check_scene("argon_water", (30, 15, 8, 53), 50.0);
    // The water part is the water_cluster layout, atom for atom.
    let wc = load("water_cluster");
    let wc_slots = active_slots(&wc);
    assert_eq!(wc_slots.len(), 45);
    for &k in &wc_slots {
        assert_eq!(st.el_idx[k], wc.el_idx[k], "slot {k} element");
        assert_eq!(pos(&st, k), pos(&wc, k), "slot {k} position");
    }
    // Ar sits clear of every water atom.
    let slots = active_slots(&st);
    for &a in slots.iter().filter(|&&k| st.el_idx[k] == EL_AR) {
        for &w in slots.iter().filter(|&&k| st.el_idx[k] != EL_AR) {
            let (pa, pw) = (pos(&st, a), pos(&st, w));
            let d = ((pa[0] - pw[0]).powi(2) + (pa[1] - pw[1]).powi(2) + (pa[2] - pw[2]).powi(2)).sqrt();
            assert!(d >= 150.0, "Ar {a} only {d} pm from water atom {w}");
        }
    }
    step_finite(st, "argon_water", 20);
}

#[test]
fn argon_cluster_loads_64_ar() {
    let st = check_scene("argon_cluster", (0, 0, 64, 64), 300.0 - 1e-6);
    assert_eq!(st.n_bonds, 0, "argon_cluster seeds no bonds");
    step_finite(st, "argon_cluster", 20);
}

#[test]
fn water_liquid_loads_128_waters() {
    let st = check_scene("water_liquid", (256, 128, 0, 384), 50.0);
    step_finite(st, "water_liquid", 3);
}

#[test]
fn knallgas_3d_loads_64_h2_and_32_o2() {
    let st = check_scene("knallgas_3d", (128, 64, 0, 192), 50.0);
    assert_eq!((st.width_pm, st.height_pm, st.depth_pm), (2400.0, 2400.0, 2400.0), "cubic box");
    assert_eq!(st.width_pm % 800.0, 0.0, "side a multiple of 800 pm (G18)");
    // Every seeded bond is an intramolecular H–H or O=O, one per molecule.
    let seeded: Vec<(usize, usize)> = (0..st.n_bonds.min(MAX_BONDS))
        .filter(|&b| st.bonds[b * BOND_STRIDE + 6] >= 0.5)
        .map(|b| (st.el_idx[st.bonds[b * BOND_STRIDE] as usize], st.el_idx[st.bonds[b * BOND_STRIDE + 1] as usize]))
        .collect();
    assert_eq!(seeded.iter().filter(|&&p| p == (EL_H, EL_H)).count(), 64, "H–H bonds");
    assert_eq!(seeded.iter().filter(|&&p| p == (EL_O, EL_O)).count(), 32, "O=O bonds");
    assert_eq!(seeded.len(), 96, "no other seeded bonds");
    step_finite(st, "knallgas_3d", 20);
}
#[test]
fn grid_fill_seeds_unchanged() {
    let seed = |id| layout_seed(find_scene(id).expect("scene exists"));
    assert_eq!(seed("knallgas"), Some(11));
    assert_eq!(seed("h2_f2"), Some(11));
    assert_eq!(seed("methane_burn"), Some(5));
    assert_eq!(seed("knallgas_3d"), Some(24));
}
