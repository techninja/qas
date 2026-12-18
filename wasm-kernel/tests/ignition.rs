//! Ignition kinds `Photolysis` and `ThermalPulse` (Req 12.3, 13.3, 17.1;
//! design Component 5).
//!
//! The scene definitions are built here from the `knallgas_3d` layout
//! (64 H₂ + 32 O₂), since no catalog scene uses the new kinds yet.
//! The Bath_Target examples (subatomic-expansion task 15.23, design
//! Component 33) run the catalog's methane_burn_3d and peroxide_decomp.
//!
//! **Validates: Requirements 12.3, 13.3, 17.1** (and subatomic-expansion 63.6–63.10)
//!
//! Run: `cargo test --release --features cli --test ignition`
use proptest::prelude::*;
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{find_scene, load_scene_def, load_scene_def_seeded, Geometry, Ignition, SceneDef};
const EL_O: usize = 3;
const N_O2: usize = 32;
/// `knallgas_3d` with the given ignition.
fn knallgas_def(id: &'static str, ignition: Ignition) -> SceneDef {
    let base = find_scene("knallgas_3d").expect("knallgas_3d in catalog");
    let Geometry::Fill { components, min_sep_pm, seed } = &base.geometry else { panic!("knallgas_3d is a Fill scene") };
    SceneDef {
        id, bath_temp: base.bath_temp, gamma: base.gamma, morse_scale: base.morse_scale,
        width_pm: base.width_pm, height_pm: base.height_pm, depth_pm: base.depth_pm,
        pad_pm: base.pad_pm, k_iso: base.k_iso, subatomic: base.subatomic, ignition,
        geometry: Geometry::Fill { components, min_sep_pm: *min_sep_pm, seed: *seed },
    }
}
fn photolysis(count: usize) -> Ignition {
    Ignition::Photolysis { frame: 10, el_a: EL_O, el_b: EL_O, count, energy_kj: 600.0 }
}
fn velocities(st: &State) -> Vec<[f64; 3]> {
    (0..MAX_ATOMS).map(|i| {
        let b = i * ATOM_STRIDE;
        [st.atoms[b+3], st.atoms[b+4], st.atoms[b+5]]
    }).collect()
}
/// Slots whose velocity changed between `before` and `st`.
fn kicked(before: &[[f64; 3]], st: &State) -> Vec<usize> {
    let after = velocities(st);
    (0..MAX_ATOMS).filter(|&i| st.active[i] && before[i] != after[i]).collect()
}
/// Reported pairs as (min, max) slots.
fn reported(st: &State) -> Vec<(usize, usize)> {
    (0..st.n_bonds).filter(|&b| st.bonds[b*BOND_STRIDE+6] >= 0.5).map(|b| {
        let (i, j) = (st.bonds[b*BOND_STRIDE] as usize, st.bonds[b*BOND_STRIDE+1] as usize);
        (i.min(j), i.max(j))
    }).collect()
}
/// Fire the ignition of `def` (seed `seed`) after `frames` frames; return the
/// kicked slots and the state.
fn fire_after(def: &SceneDef, seed: Option<u64>, frames: u64) -> (Vec<usize>, State) {
    let mut st = State::new();
    load_scene_def_seeded(&mut st, def, seed);
    for _ in 0..frames { step_frame_inner(&mut st); }
    let before = velocities(&st);
    def.fire_ignition(&mut st, None);
    (kicked(&before, &st), st)
}
/// The kicked slots are exactly `n` reported O–O pairs.
fn assert_pairs_excited(kicked: &[usize], st: &State, n: usize) {
    assert_eq!(kicked.len(), 2 * n, "atoms kicked");
    let oo: Vec<_> = reported(st).into_iter()
        .filter(|&(i, j)| st.el_idx[i] == EL_O && st.el_idx[j] == EL_O).collect();
    let hit = oo.iter().filter(|&&(i, j)| kicked.contains(&i) && kicked.contains(&j)).count();
    assert_eq!(hit, n, "kicked atoms form {n} reported O–O pairs");
    assert!(kicked.iter().all(|&i| st.el_idx[i] == EL_O), "only O atoms kicked");
}
#[test]
fn photolysis_excites_exactly_count_pairs() {
    for count in [0, 1, 4, 8] {
        let def = knallgas_def("ign_photolysis", photolysis(count));
        let (k, st) = fire_after(&def, None, 10);
        assert_pairs_excited(&k, &st, count);
        // Same plasma-break hold-off as the Spark photon mode.
        assert_eq!(st.spark_cooldown, 6000);
    }
}
#[test]
fn photolysis_count_above_candidates_excites_all() {
    let def = knallgas_def("ign_photolysis", photolysis(1000));
    let (k, st) = fire_after(&def, None, 0);
    let n_oo = reported(&st).iter().filter(|&&(i, j)| st.el_idx[i] == EL_O && st.el_idx[j] == EL_O).count();
    assert_eq!(n_oo, N_O2, "all O₂ reported at load");
    assert_pairs_excited(&k, &st, N_O2);
}
#[test]
fn photolysis_is_deterministic_and_seed_dependent() {
    let def = knallgas_def("ign_photolysis", photolysis(4));
    let (a, _) = fire_after(&def, Some(7), 0);
    let (b, _) = fire_after(&def, Some(7), 0);
    assert_eq!(a, b, "same seed, same pairs");
    let differs = (8..16).any(|s| fire_after(&def, Some(s), 0).0 != a);
    assert!(differs, "the Ignition stream depends on the scene seed");
}
#[test]
fn spark_ignition_unchanged() {
    let def = find_scene("knallgas_3d").unwrap();
    let mut a = State::new();
    load_scene_def(&mut a, def);
    let mut b = State::new();
    load_scene_def(&mut b, def);
    for _ in 0..10 { step_frame_inner(&mut a); step_frame_inner(&mut b); }
    def.fire_ignition(&mut a, None);
    inject_energy(&mut b, 0, EL_O, EL_O, 600.0);
    assert_eq!(velocities(&a), velocities(&b));
    assert_eq!((a.spark_cooldown, a.spark_ke_thresh), (b.spark_cooldown, b.spark_ke_thresh));
}
#[test]
fn thermal_pulse_switches_bath_at_stated_frames() {
    let (start, frames, pulse) = (3u64, 5u64, 1500.0);
    let def = knallgas_def("ign_pulse", Ignition::ThermalPulse { start, frames, temp_k: pulse });
    assert_eq!(def.ignition_spec().0, start);
    let mut st = State::new();
    load_scene_def(&mut st, &def);
    let bath = def.bath_temp;
    for k in 0..14u64 {
        if k == start { def.fire_ignition(&mut st, None); }
        step_frame_inner(&mut st);
        // The bath in effect during frame k (switches happen before a step).
        let want = if (start..start + frames).contains(&k) { pulse } else { bath };
        assert_eq!(st.bath_temp, want, "bath during frame {k}");
        assert!(st.slots.iter().all(|&i| st.atoms[i*ATOM_STRIDE+13] == want),
                "per-atom bath target during frame {k}");
    }
    assert_eq!(st.pulse_end, u64::MAX, "pulse over");
}
#[test]
fn thermal_pulse_keeps_overridden_bath() {
    // A bath set before the pulse (CLI --bath) is the one restored.
    let def = knallgas_def("ign_pulse", Ignition::ThermalPulse { start: 0, frames: 2, temp_k: 3000.0 });
    let mut st = State::new();
    load_scene_def(&mut st, &def);
    set_bath_temp(&mut st, 350.0);
    def.fire_ignition(&mut st, None);
    for _ in 0..3 { step_frame_inner(&mut st); }
    assert_eq!(st.bath_temp, 350.0);
}
/// Load the catalog scene `id` and step `to` frames, firing its ignition at
/// its catalog frame as the worker's `sparkAt` does; `at(k, st)` runs after
/// frame k. The Bath_Read (`wasm_get_bath_temp`) returns `st.bath_temp`.
fn run_scene(id: &str, to: u64, mut at: impl FnMut(u64, &mut State)) -> State {
    let def = find_scene(id).expect("catalog scene");
    let mut st = State::new();
    load_scene_def(&mut st, def);
    let start = def.ignition_spec().0;
    for k in 0..to {
        if k == start { def.fire_ignition(&mut st, None); }
        step_frame_inner(&mut st);
        at(k, &mut st);
    }
    st
}
#[test]
fn methane_burn_3d_bath_target_follows_its_pulse() {
    // Bath_Read amendment (Req 63.6, 63.7): 1500 K, 3000 K for frames 10–2009, 1500 K.
    let st = run_scene("methane_burn_3d", 2016, |k, st| {
        let want = if (10..2010).contains(&k) { 3000.0 } else { 1500.0 };
        assert_eq!(st.bath_temp, want, "Bath_Target during frame {k}");
    });
    assert_eq!(st.pulse_end, u64::MAX, "pulse over");
}
#[test]
fn bath_command_inside_the_pulse_window_survives_its_end() {
    // Req 63.8, 63.9: a `bath` Command ends the pulse; its temperature stays.
    let st = run_scene("methane_burn_3d", 2016, |k, st| {
        if k == 500 {
            assert_eq!(st.bath_temp, 3000.0, "inside the window");
            set_bath(st, 800.0, 1.0);
        }
        if k >= 500 { assert_eq!(st.bath_temp, 800.0, "Bath_Target after frame {k}"); }
    });
    assert_eq!(st.pulse_end, u64::MAX, "the Command ended the pulse");
}
#[test]
fn peroxide_decomp_bath_target_stays_at_its_scene_bath() {
    // Req 63.10: the Thermal_Ignition is a discharge; the 450 K never reaches the bath.
    let def = find_scene("peroxide_decomp").unwrap();
    assert_eq!((def.bath_temp, def.ignition_spec().0), (220.0, 10));
    run_scene("peroxide_decomp", 40, |k, st| assert_eq!(st.bath_temp, 220.0, "frame {k}"));
}
proptest! {
    #![proptest_config(ProptestConfig::with_cases(24))]
    /// Photolysis excites exactly min(count, k) of the k reported O–O pairs
    /// for any count and scene seed.
    #[test]
    fn photolysis_count_property(count in 0usize..40, seed in 0u64..1000) {
        let def = knallgas_def("ign_photolysis", photolysis(count));
        let (k, st) = fire_after(&def, Some(seed), 0);
        let n_oo = reported(&st).iter().filter(|&&(i, j)| st.el_idx[i] == EL_O && st.el_idx[j] == EL_O).count();
        assert_pairs_excited(&k, &st, count.min(n_oo));
    }
}
