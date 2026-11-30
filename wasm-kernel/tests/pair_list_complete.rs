//! 24.6 performance invariants that the bit-identical fast paths rely on.
//!
//! `accumulate_forces` reads the LEPS free-atom test from the pass-1 bond
//! flags, which only see `cell_pair_list`. That is exact when (a) every pair
//! closer than `pair_list_complete_r` is in the pair list and (b) no
//! non-noble pair-table entry has BO_σ > BO_ON at that distance
//! (`leps_free_from_pairs`). (a) is a property over random boxes and
//! positions; (b) is checked for every preset, plus its fallback trigger.
//!
//! Run: `cargo test --release --features cli --test pair_list_complete`
use proptest::prelude::*;
use wasm_kernel::physics::forces::{leps_free_from_pairs, pair_list_complete_r};
use wasm_kernel::physics::{cell_pair_list, mic, State, ATOM_STRIDE, N_ELEMENTS, PAIR_STRIDE, PRESETS, R_CUT};
use wasm_kernel::scenes::load_scene_by_id_seeded;

/// State with `pos` as its active atoms in a `w × h × d` box (d = 0: 2D).
fn state_with(w: f64, h: f64, d: f64, pos: &[(f64, f64, f64)]) -> State {
    let mut st = State::new();
    st.width_pm = w; st.height_pm = h; st.depth_pm = d;
    for (i, &(x, y, z)) in pos.iter().enumerate() {
        st.active[i] = true;
        st.atoms[i*ATOM_STRIDE] = x; st.atoms[i*ATOM_STRIDE+1] = y; st.atoms[i*ATOM_STRIDE+2] = z;
    }
    st.rebuild_slots();
    st
}

fn rebuild(st: &mut State) {
    let (w, h, d) = (st.width_pm, st.height_pm, st.depth_pm);
    st.cell_list.rebuild_from(&st.atoms, &st.slots, w, h, d, st.cfg.cells_uniform);
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(256))]

    /// Property: every pair with minimum-image distance < min(pair_list_complete_r,
    /// R_CUT) appears in `cell_pair_list`, exactly once, for any box size (1 to
    /// ~6 cells per axis, 2D or 3D) and any positions in the box.
    /// **Validates: Requirements 14.3, 17.1**
    #[test]
    fn close_pairs_are_always_listed(
        w in 200.0f64..5000.0, h in 200.0f64..5000.0,
        d in prop_oneof![Just(0.0f64), 200.0f64..5000.0],
        unit in prop::collection::vec((0.0f64..1.0, 0.0f64..1.0, 0.0f64..1.0), 2..120),
    ) {
        let pos: Vec<_> = unit.iter().map(|&(u, v, t)|
            (u * w, v * h, if d > 0.0 { (t - 0.5) * d } else { 0.0 })).collect();
        let mut st = state_with(w, h, d, &pos);
        rebuild(&mut st);
        let n = cell_pair_list(&mut st);
        let r_c = pair_list_complete_r(&st).min(R_CUT);
        let mut listed = vec![false; pos.len() * pos.len()];
        for &(a, b) in &st.scratch.pair_list[..n] {
            let (a, b) = (a as usize, b as usize);
            prop_assert!(a < b);
            prop_assert!(!listed[a * pos.len() + b], "pair ({a},{b}) listed twice");
            listed[a * pos.len() + b] = true;
        }
        for a in 0..pos.len() { for b in (a + 1)..pos.len() {
            let (dx, dy, dz) = mic(pos[b].0 - pos[a].0, pos[b].1 - pos[a].1, pos[b].2 - pos[a].2, w, h, d);
            let r = (dx*dx + dy*dy + dz*dz).sqrt();
            if r < r_c {
                prop_assert!(listed[a * pos.len() + b], "missing pair ({a},{b}) r={r} box {w}x{h}x{d}");
            }
        }}
    }
}

#[test]
fn every_preset_uses_the_fast_free_atom_test() {
    for cfg in PRESETS {
        let mut st = State::new();
        st.set_config(cfg.name).unwrap();
        for scene in ["knallgas", "knallgas_3d", "water_liquid"] {
            assert!(load_scene_by_id_seeded(&mut st, scene, None));
            rebuild(&mut st);
            assert!(leps_free_from_pairs(&st), "preset {} scene {scene}", cfg.name);
        }
    }
}

#[test]
fn long_bonds_or_narrow_cells_fall_back_to_the_full_scan() {
    let mut st = State::new();
    assert!(load_scene_by_id_seeded(&mut st, "knallgas_3d", None));
    // 3200 pm: 4 full cells per axis, complete up to R_CUT.
    st.width_pm = 3200.0; st.height_pm = 3200.0;
    rebuild(&mut st);
    assert_eq!(pair_list_complete_r(&st), R_CUT);
    assert!(leps_free_from_pairs(&st));
    // An H–O r0 of 600 pm gives BO_σ(800 pm) = exp(−3.5/9) ≈ 0.68 > BO_ON.
    let k = (0 * N_ELEMENTS + 3) * PAIR_STRIDE;
    let r0 = st.pair_table[k + 1];
    st.pair_table[k + 1] = 600.0;
    assert!(!leps_free_from_pairs(&st));
    st.pair_table[k + 1] = r0;
    // 3300 pm: the last cell is 100 pm wide; H–H (r0 74) has BO_σ(100) > BO_ON.
    st.width_pm = 3300.0;
    rebuild(&mut st);
    assert_eq!(pair_list_complete_r(&st), 100.0);
    assert!(!leps_free_from_pairs(&st));
}
