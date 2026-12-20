//! The Subatomic_Layer flag (subatomic-expansion task 1.1; design D1,
//! Component 1; Req 1.1, 1.5, 1.6).
//!
//! * Every KernelConfig_Preset and every catalog scene that predates the
//!   feature leaves the flag off; the opted-in scenes are exactly `OPTED_IN`
//!   (task 1.14), and each scene loads with its own flag under `baseline`
//!   and `legacy-40a8639`.
//! * A scene with `subatomic: true`, or a preset built as `{ name,
//!   subatomic: true, ..BASELINE }`, turns it on at load; the next load sets
//!   it again from the scene and the preset, so a manual switch (the
//!   `wasm_set_subatomic` / `--subatomic` path) lasts until then.
//! * With `subatomic_frame` still empty, a run with the flag on equals the
//!   same run with it off bit for bit: atoms, bonds, events, Observables, and
//!   the `qas_sim` state hash, through a spark, a photolysis (Ignition
//!   Random_Stream), a thermal pulse, and the plasma break.
//!
//! Run: `cargo test --release --test subatomic_flag`
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{find_scene, load_scene_by_id, load_scene_def, Geometry, Ignition, SceneDef, A, SCENES};

/// The `qas_sim --state-hash` value (`src/bin/qas_sim/single.rs::state_hash`).
fn state_hash(st: &State) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    let mut eat = |bytes: [u8; 8]| for b in bytes { h ^= b as u64; h = h.wrapping_mul(0x0000_0100_0000_01b3); };
    for off in [0usize, 3] {
        for &i in &st.slots { for d in 0..3 { eat(st.atoms[i * ATOM_STRIDE + off + d].to_le_bytes()); } }
    }
    for &i in &st.slots { eat((st.el_idx[i] as u64).to_le_bytes()); }
    h
}

/// A two-atom Ar scene with the flag on (a new scene, as later tasks add).
fn opted_in_scene() -> &'static SceneDef {
    let atoms = vec![
        A { x: 800.0, y: 600.0, z: 0.0, mass: 39.948, charge: 0.0, el: 10 },
        A { x: 1200.0, y: 600.0, z: 0.0, mass: 39.948, charge: 0.0, el: 10 },
    ];
    Box::leak(Box::new(SceneDef {
        id: "subatomic_flag_test", bath_temp: 298.0, gamma: 0.05, morse_scale: 1.0,
        width_pm: 2000.0, height_pm: 1200.0, depth_pm: 400.0, pad_pm: 75.0, k_iso: 0.0, subatomic: true,
        ignition: Ignition::None,
        geometry: Geometry::Explicit { atoms: Box::leak(atoms.into_boxed_slice()), bonds: &[], angles: &[] },
    }))
}

/// A new preset as the design builds them: `{ name, subatomic: true, ..BASELINE }`.
fn opted_in_preset() -> &'static KernelConfig {
    Box::leak(Box::new(KernelConfig { name: "subatomic-test", subatomic: true, ..*find_config("baseline").unwrap() }))
}

/// The catalog scenes that opt in to the Subatomic_Layer, in catalog order
/// (task 1.14 adds the first, task 3.11 the two decay scenes, task 3.33 the
/// activation scene, task 13.7 the superheavy chain, task 15.14 the
/// Beam_Target scene, task 5.10 the sodium flame and task 7.6 the X-ray
/// tube). Every other scene predates the feature.
const OPTED_IN: &[&str] = &[
    "atom_builder",
    "tritium_decay",
    "decay_chain",
    "neutron_activation",
    "superheavy_chain",
    "beam_target",
    "flame_sodium",
    "xray_tube",
];

#[test]
fn every_existing_scene_and_preset_leaves_the_layer_off() {
    assert!(!State::new().subatomic, "a new State");
    assert!(!DEFAULT_CONFIG.subatomic);
    for cfg in PRESETS { assert!(!cfg.subatomic, "preset {} opts in", cfg.name); }
    let on: Vec<&str> = SCENES.iter().filter(|d| d.subatomic).map(|d| d.id).collect();
    assert_eq!(on, OPTED_IN, "the opted-in scenes");
    assert_eq!(SCENES.len() - OPTED_IN.len(), 38, "the 38 scenes that predate the feature");
    for cfg in ["baseline", "legacy-40a8639"] {
        for def in SCENES {
            let mut st = State::new();
            st.set_config(cfg).unwrap();
            load_scene_def(&mut st, def);
            assert_eq!(st.subatomic, def.subatomic, "{} under {cfg} loads with the layer {}", def.id,
                       if st.subatomic { "on" } else { "off" });
        }
    }
}

#[test]
fn scene_or_preset_flag_turns_the_layer_on_at_load() {
    let mut st = State::new();
    load_scene_def(&mut st, opted_in_scene());
    assert!(st.subatomic, "scene flag");
    assert!(load_scene_by_id(&mut st, "knallgas"));
    assert!(!st.subatomic, "the next load recomputes it from the scene and preset");
    st.cfg = opted_in_preset();
    assert!(load_scene_by_id(&mut st, "knallgas"));
    assert!(st.subatomic, "preset flag");
    st.subatomic = false; // `wasm_set_subatomic(false)` for the loaded scene
    load_scene_def(&mut st, opted_in_scene());
    assert!(st.subatomic, "the scene flag again after a manual switch");
}

/// Every value a frame can change, as bits.
fn frame_bits(st: &State) -> (Vec<u64>, Vec<u64>, Vec<i32>, Vec<u64>, u64, u64) {
    let bits = |v: &[f64]| v.iter().map(|x| x.to_bits()).collect::<Vec<_>>();
    (bits(&st.atoms), bits(&st.bonds[..st.n_bonds * BOND_STRIDE]), st.events[..st.n_events * EVENT_STRIDE].to_vec(),
     bits(&st.obs), st.frame_count, state_hash(st))
}

/// `frames` frames of `id` under `cfg` with the flag `on`; the scene's
/// ignition fires after `spark` frames; `bath` overrides the bath as the
/// CLI `--bath` does. Returns the per-frame bits.
fn run(id: &str, cfg: &str, on: bool, frames: u64, spark: Option<u64>, bath: Option<f64>) -> Vec<(Vec<u64>, Vec<u64>, Vec<i32>, Vec<u64>, u64, u64)> {
    let def = find_scene(id).unwrap();
    let mut st = Box::new(State::new());
    st.set_config(cfg).unwrap();
    load_scene_def(&mut st, def);
    if let Some(t) = bath {
        let g = st.gamma;
        st.bath_temp = t;
        set_gamma(&mut st, g);
        for &i in &st.slots.clone() { st.atoms[i * ATOM_STRIDE + 13] = t; }
    }
    st.subatomic = on;
    (0..frames).map(|f| {
        if Some(f) == spark { def.fire_ignition(&mut st, None); }
        step_frame_inner(&mut st);
        assert_eq!(st.subatomic, on, "{id}: the flag is not changed by stepping");
        frame_bits(&st)
    }).collect()
}

#[test]
fn layer_on_with_the_empty_stub_equals_layer_off() {
    let cases: [(&str, &str, u64, Option<u64>, Option<f64>); 7] = [
        ("knallgas", "baseline", 60, Some(10), None),
        ("knallgas", "legacy-40a8639", 60, Some(10), None),
        ("knallgas_3d_ign", "baseline", 40, Some(10), None),
        ("methane_burn_3d", "baseline", 40, Some(10), None),
        ("nacl_water", "sqe-dsf", 30, None, None),
        ("water_cluster", "baseline", 30, None, Some(6000.0)),
        ("h2_f2", "legacy-40a8639", 60, Some(40), None),
    ];
    for (id, cfg, frames, spark, bath) in cases {
        let off = run(id, cfg, false, frames, spark, bath);
        let on = run(id, cfg, true, frames, spark, bath);
        for (f, (a, b)) in off.iter().zip(&on).enumerate() {
            assert!(a == b, "{id} ({cfg}): frame {} differs with the layer on", f + 1);
        }
        eprintln!("{id} ({cfg}): {frames} frames, hash {:016x} on and off", off.last().unwrap().5);
    }
}
