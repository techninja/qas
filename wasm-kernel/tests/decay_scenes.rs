//! The Phase B decay scenes `tritium_decay` and `decay_chain`
//! (subatomic-expansion task 3.11; design Component 12; Req 20.1–20.3, OD8).
//!
//! * Both opt in to the Subatomic_Layer, load with it on under every preset,
//!   and load their designed atoms: 24 T₂ (48 ³H); 16 ²¹⁰Bi and 24 ²²Na.
//! * Each sets its own Decay_Clock at load (`scenes::SCENE_LAYERS`), and
//!   decay_chain its Range_Scale; every scene the table does not list keeps
//!   the load defaults (neutron_activation, task 3.33, superheavy_chain,
//!   task 13.7, and beam_target, task 15.14, have their own tests).
//! * With the scene's factor, ³H decays to ³He⁺ at the per-frame rate the
//!   factor gives: half of the 48 in 600 frames (10 s at the worker's 60
//!   frames/s), within the binomial 3σ band.
//! * Over 1800 frames (30 s) decay_chain shows every mode it is for: the
//!   ²¹⁰Bi β⁻, the ²¹⁰Po α of the daughters (one slot goes ²¹⁰Bi → ²¹⁰Po →
//!   ²⁰⁶Pb), and the ²²Na β⁺, with no α stopping in the box as He²⁺.
//!
//! Run: `cargo test --release --test decay_scenes`
use wasm_kernel::physics::composition::*;
use wasm_kernel::physics::decay::{self, *};
use wasm_kernel::physics::decay_modes::Mode;
use wasm_kernel::physics::nuclides;
use wasm_kernel::physics::stopping::RANGE_SCALE_DEFAULT;
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{find_scene, load_scene_by_id, load_scene_by_id_seeded, scene_layer, SCENES, SCENE_LAYERS};

const EL_HE: usize = 16;

fn load(id: &str, seed: Option<u64>) -> State {
    let mut st = State::new();
    st.set_config("baseline").unwrap();
    assert!(load_scene_by_id_seeded(&mut st, id, seed), "{id}");
    st
}

/// Each slot's (Z, N, e) at the load, counted.
fn census(st: &State) -> Vec<((u8, i16, u8), usize)> {
    let mut out: Vec<((u8, i16, u8), usize)> = Vec::new();
    for &i in &st.slots {
        let k = (st.comp.z[i], st.comp.n[i], st.comp.ne[i]);
        match out.iter_mut().find(|(c, _)| *c == k) { Some(e) => e.1 += 1, None => out.push((k, 1)) }
    }
    out.sort();
    out
}

/// Every Decay_Event of `frames` frames, one row per event.
fn run_events(st: &mut State, frames: usize) -> Vec<Vec<f64>> {
    let mut rows = Vec::new();
    for _ in 0..frames {
        step_frame_inner(st);
        rows.extend(decay::events(st).chunks(DECAY_EVENT_STRIDE).map(|r| r.to_vec()));
    }
    rows
}

fn mode_of(r: &[f64]) -> Mode { Mode::from_code(r[DE_MODE] as u8).unwrap() }

#[test]
fn the_layer_defaults_name_opted_in_scenes_and_no_other_scene_changes() {
    assert_eq!(
        SCENE_LAYERS.iter().map(|l| l.id).collect::<Vec<_>>(),
        [
            "tritium_decay",
            "decay_chain",
            "neutron_activation",
            "superheavy_chain",
            "xray_tube",
            "beam_target"
        ]
    );
    for l in SCENE_LAYERS {
        assert!(
            find_scene(l.id).is_some_and(|d| d.subatomic),
            "{}: an opted-in scene",
            l.id
        );
    }
    // Tritium first (OD8), after atom_builder, then the activation scene (task 3.33), the
    // superheavy chain (task 13.7), the Beam_Target scene (task 15.14), the sodium flame
    // (task 5.10), and the X-ray tube (task 7.6), as the last catalog entries.
    // beam_target's row keeps factor 1, so Auto sets its clock.
    let ids: Vec<&str> = SCENES.iter().map(|d| d.id).collect();
    assert_eq!(
        ids[ids.len() - 8..],
        [
            "atom_builder",
            "tritium_decay",
            "decay_chain",
            "neutron_activation",
            "superheavy_chain",
            "beam_target",
            "flame_sodium",
            "xray_tube"
        ]
    );
    assert_eq!(
        scene_layer("beam_target").map(|l| (l.decay_scale, l.range_scale, l.xs_scale)),
        Some((1.0, Some(0.0), Some(1e8)))
    );
    for def in SCENES {
        let st = load(def.id, None);
        let (s, r, k) = match scene_layer(def.id) {
            Some(l) => (l.decay_scale, l.range_scale.unwrap_or(RANGE_SCALE_DEFAULT), l.xs_scale.unwrap_or(1.0)),
            None => (1.0, RANGE_SCALE_DEFAULT, 1.0),
        };
        assert_eq!((st.decay_scale, st.range_scale, st.xs_scale), (s, r, k), "{}", def.id);
    }
}

#[test]
fn both_scenes_load_with_the_layer_on_and_their_designed_atoms() {
    for id in ["tritium_decay", "decay_chain"] {
        for cfg in PRESETS {
            let mut st = State::new();
            st.cfg = cfg;
            assert!(load_scene_by_id(&mut st, id));
            assert!(st.subatomic, "{id} under {}: the scene flag turns the layer on", cfg.name);
            assert_eq!(st.decay_scale, scene_layer(id).unwrap().decay_scale, "{id} under {}", cfg.name);
        }
    }
    for seed in [None, Some(312)] {
        let st = load("tritium_decay", seed);
        assert_eq!(census(&st), [((1, 2, 1), 48)], "48 ³H atoms, each neutral");
        assert_eq!(st.n_bonds, 24, "24 T–T bonds");
        let t = nuclides::find(1, 2).unwrap();
        for &i in &st.slots {
            assert_eq!((st.comp.nuclide[i], st.el_idx[i]), (t, 0), "slot {i}");
            assert!(snapshot_flags(&st, i) & SNAP_RADIOACTIVE != 0);
            assert!((st.atoms[i * ATOM_STRIDE + 9] - 3.016049).abs() < 1e-5, "the ³H atomic mass");
        }
        let st = load("decay_chain", seed);
        assert_eq!(census(&st), [((11, 11, 11), 24), ((83, 127, 83), 16)], "16 ²¹⁰Bi and 24 ²²Na, neutral");
        assert_eq!(st.range_scale, 1e7);
        for &i in &st.slots {
            assert!(snapshot_flags(&st, i) & SNAP_RADIOACTIVE != 0, "slot {i} is radioactive");
            assert_eq!(st.comp.unsupported[i], st.comp.z[i] == 83, "Bi is the Unsupported_Fallback, Na is not");
        }
    }
}

#[test]
fn tritium_decays_to_helium_3_at_the_scene_clock_rate() {
    let t = nuclides::find(1, 2).unwrap();
    let he3 = nuclides::find(2, 1).unwrap();
    let p = frame_probability(lambda(t), scene_layer("tritium_decay").unwrap().decay_scale);
    // The shown half-life: 600 frames, 10 s at the worker's 60 frames/s.
    let frames_half = core::f64::consts::LN_2 / -(-p).ln_1p();
    assert!((frames_half - 600.0).abs() < 1.0, "t½ shown = {frames_half} frames");
    let mut pooled = 0;
    for seed in [None, Some(312)] {
        let mut st = load("tritium_decay", seed);
        let rows = run_events(&mut st, 600);
        assert!(rows.first().is_some_and(|r| r[DE_FRAME] < 120.0), "the first decay comes within 120 frames");
        for r in &rows {
            assert_eq!(mode_of(r), Mode::BetaMinus);
            assert_eq!([r[DE_Z0], r[DE_N0], r[DE_Z1], r[DE_N1]], [1.0, 2.0, 2.0, 1.0]);
            assert_eq!(r[DE_Q_KEV], 18.59202);
            let s = r[DE_SLOT] as usize;
            assert_eq!((st.comp.nuclide[s], st.comp.ne[s], st.el_idx[s], net_charge(&st, s)), (he3, 1, EL_HE, 1),
                       "slot {s} is ³He⁺");
        }
        let left = st.slots.iter().filter(|&&i| st.comp.nuclide[i] == t).count();
        assert_eq!(left + rows.len(), 48);
        // Binomial: 48 atoms, survival (1 − p)^600 = 0.5, σ = 3.46.
        let (mean, sd) = (48.0 * (1.0 - p).powi(600), (48.0f64 * 0.25).sqrt());
        assert!(((left as f64) - mean).abs() <= 3.0 * sd, "{left} ³H left of 48, expected {mean:.1} ± {sd:.2}");
        pooled += left;
        for &i in &st.slots {
            let b = i * ATOM_STRIDE;
            assert!(st.atoms[b..b + 11].iter().all(|x| x.is_finite()), "slot {i} is finite");
        }
    }
    let (mean, sd) = (96.0 * (1.0 - p).powi(600), (96.0f64 * 0.25).sqrt());
    assert!(((pooled as f64) - mean).abs() <= 3.0 * sd, "{pooled} of 96 left over both seeds");
}

#[test]
fn decay_chain_shows_beta_minus_alpha_and_beta_plus_over_a_run() {
    let mut st = load("decay_chain", None);
    let rows = run_events(&mut st, 1800);
    let count = |m: Mode, z0: f64| rows.iter().filter(|r| mode_of(r) == m && r[DE_Z0] == z0).count();
    assert_eq!(count(Mode::BetaMinus, 83.0), 16, "every ²¹⁰Bi β⁻-decays (t½ 21.7 frames)");
    let alphas = count(Mode::Alpha, 84.0);
    let plus = count(Mode::BetaPlus, 11.0);
    assert!(alphas >= 6 && plus >= 1, "{alphas} ²¹⁰Po α and {plus} ²²Na β⁺ in 1800 frames");
    // One slot carries the whole chain, parent → daughter → granddaughter.
    let chain = st.slots.iter().any(|&s| {
        let zs: Vec<f64> = rows.iter().filter(|r| r[DE_SLOT] as usize == s).map(|r| r[DE_Z1]).collect();
        zs == [84.0, 82.0]
    });
    assert!(chain, "a ²¹⁰Bi → ²¹⁰Po → ²⁰⁶Pb slot");
    // The Range_Scale sends every α out of the box: no He atom is born.
    assert!(st.slots.iter().all(|&i| st.comp.z[i] != 2), "no α stopped as He²⁺");
    assert!(rows.iter().filter(|r| mode_of(r) == Mode::Alpha).all(|r| r[DE_FLAGS] as u8 & DF_RECOIL_MEDIUM != 0),
            "every α recoil is capped (task 3.6)");
    for &i in &st.slots {
        let b = i * ATOM_STRIDE;
        assert!(st.atoms[b..b + 11].iter().all(|x| x.is_finite()), "slot {i} is finite");
    }
}
