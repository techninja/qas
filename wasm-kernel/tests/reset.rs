//! Property 25: Reset is a round trip to the loaded scene (Req 14.9).
//!
//! Reset calls `wasm_load_scene(id)`, which is `load_scene_by_id` with the
//! catalog seed. For any catalog scene, loading it, stepping k frames with
//! random user controls applied in between (bath, gamma, volume scale,
//! align on/off, config change, spark, drag, impulse), then reloading must
//! give a State bit-identical to a fresh load of the same scene.
//!
//! By design the active KernelConfig_Preset (`cfg`) and the Plane_Alignment
//! flag (`align`) are kept across scene loads ("Scene loads keep cfg and
//! align"), so the reference is a fresh `State` given the same cfg and align
//! before its load. Everything else must match the fresh load. Both States
//! are then stepped a few frames to catch differences in hidden buffers.
//!
//! `water_liquid` (~105 ms/frame) is excluded to keep the run short.
//!
//! Run: `cargo test --release --features cli --test reset`
use proptest::prelude::*;
use wasm_kernel::physics::*;
use wasm_kernel::scenes::load_scene_by_id;

const SCENES: &[&str] = &[
    "water_sphere", "water_cluster", "hf_water", "h2_f2", "nacl_water", "isotope_ch4",
    "knallgas", "methane_burn", "neutralization", "sodium_water", "peroxide_decomp",
    "argon_water", "argon_cluster",
];

/// One user control from the sandbox UI.
#[derive(Debug, Clone)]
enum Control {
    /// `wasm_set_bath(bath_temp, morse_scale)`.
    Bath(f64, f64),
    Gamma(f64),
    Volume(f64, f64, f64),
    Align(bool),
    /// Index into `PRESETS`.
    Config(usize),
    /// Spark at a fractional point of the box.
    Spark(f64, f64),
    /// Drag the n-th active atom to a fractional point (`wasm_set_drag`).
    Drag(usize, f64, f64),
    Impulse(usize, f64, f64),
}

fn control() -> impl Strategy<Value = Control> {
    let frac = 0.0f64..1.0;
    prop_oneof![
        (50.0f64..3000.0, 0.5f64..2.0).prop_map(|(t, m)| Control::Bath(t, m)),
        (0.0f64..1.0).prop_map(Control::Gamma),
        prop::array::uniform3(0.8f64..1.25).prop_map(|s| Control::Volume(s[0], s[1], s[2])),
        any::<bool>().prop_map(Control::Align),
        (0..PRESETS.len()).prop_map(Control::Config),
        (frac.clone(), frac.clone()).prop_map(|(x, y)| Control::Spark(x, y)),
        (0usize..512, frac.clone(), frac).prop_map(|(n, x, y)| Control::Drag(n, x, y)),
        (0usize..512, -5.0f64..5.0, -5.0f64..5.0).prop_map(|(n, x, y)| Control::Impulse(n, x, y)),
    ]
}

fn apply(st: &mut State, c: &Control) {
    let nth = |st: &State, n: usize| st.slots[n % st.slots.len()];
    match *c {
        Control::Bath(t, m) => {
            // Same as `wasm_set_bath`.
            st.bath_temp = t;
            st.morse_scale = m;
            for &i in &st.slots.clone() {
                if Some(i) != st.drag_slot { st.atoms[i * ATOM_STRIDE + 13] = t; }
            }
        }
        Control::Gamma(g) => set_gamma(st, g),
        Control::Volume(sx, sy, sz) => { let _ = set_volume_scale(st, sx, sy, sz); }
        Control::Align(on) => st.align = on,
        Control::Config(k) => st.set_config(PRESETS[k].name).expect("preset name is valid"),
        Control::Spark(x, y) => { let (w, h) = (st.width_pm, st.height_pm); spark(st, x * w, y * h) }
        Control::Drag(n, x, y) => {
            // Same as `wasm_set_drag` with a valid slot.
            if st.slots.is_empty() { return; }
            st.drag_slot = Some(nth(st, n));
            st.drag_x = x * st.width_pm;
            st.drag_y = y * st.height_pm;
        }
        Control::Impulse(n, dx, dy) => {
            if st.slots.is_empty() { return; }
            let i = nth(st, n);
            add_impulse(st, i, dx, dy);
        }
    }
}

fn bits(v: &[f64]) -> Vec<u64> { v.iter().map(|x| x.to_bits()).collect() }

/// Every public piece of State the reset must restore, as comparable bits.
fn assert_same(a: &State, b: &State, when: &str) -> Result<(), TestCaseError> {
    macro_rules! same {
        ($($f:ident),*) => { $( prop_assert!(a.$f == b.$f, "{}: field `{}` differs", when, stringify!($f)); )* };
    }
    macro_rules! same_f64 {
        ($($f:ident),*) => { $( prop_assert!(a.$f.to_bits() == b.$f.to_bits(),
            "{}: field `{}` differs: {} vs {}", when, stringify!($f), a.$f, b.$f); )* };
    }
    macro_rules! same_vec {
        ($($f:ident),*) => { $( prop_assert!(bits(&a.$f) == bits(&b.$f), "{}: field `{}` differs", when, stringify!($f)); )* };
    }
    same_vec!(atoms, reax, bonds, angles, pair_table, pair_base, el_table, positions,
              transitions, morse_seed);
    same!(active, n_atoms, slots, n_bonds, n_angles, angles_dirty, el_idx, cooldowns, drag_slot,
          frame_count, events, n_events, reported, n_transitions, spark_cooldown, n_morse_seed,
          overflow, pe_on, align);
    same_f64!(drag_x, drag_y, width_pm, height_pm, pad_pm, depth_pm, k_iso, bath_temp,
              morse_scale, gamma, c1, c2, spark_ke_thresh, virial, pe);
    prop_assert!(bits(&a.obs) == bits(&b.obs), "{}: obs differs: {:?} vs {:?}", when, a.obs, b.obs);
    prop_assert!(std::ptr::eq(a.cfg, b.cfg), "{}: cfg {} vs {}", when, a.cfg.name, b.cfg.name);
    let (ca, cb) = (&a.cell_list, &b.cell_list);
    prop_assert!((ca.nx, ca.ny, ca.nz) == (cb.nx, cb.ny, cb.nz), "{}: cell grid differs", when);
    Ok(())
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(32))]
    /// Property 25: load, step k frames with random controls, reset equals a
    /// fresh load (with the same kept cfg and align), and both step alike.
    /// **Validates: Requirements 14.9**
    #[test]
    fn reset_round_trips_to_loaded_scene(
        id in prop::sample::select(SCENES),
        frames in 0usize..=200,
        controls in prop::collection::vec((0usize..200, control()), 0..8),
        after in 1usize..4,
    ) {
        let mut st = State::new();
        prop_assert!(load_scene_by_id(&mut st, id), "scene {}", id);
        for f in 0..frames {
            for (_, c) in controls.iter().filter(|(at, _)| *at == f) { apply(&mut st, c); }
            step_frame_inner(&mut st);
        }
        // Controls scheduled at or past the last frame land just before reset.
        for (_, c) in controls.iter().filter(|(at, _)| *at >= frames) { apply(&mut st, c); }

        prop_assert!(load_scene_by_id(&mut st, id), "reset {}", id);

        let mut fresh = State::new();
        fresh.cfg = st.cfg;
        fresh.align = st.align;
        prop_assert!(load_scene_by_id(&mut fresh, id), "fresh {}", id);

        assert_same(&st, &fresh, "after reset")?;
        prop_assert_eq!(st.obs[OBS_FRAME], 0.0);
        prop_assert_eq!(st.frame_count, 0);
        for k in 1..=after {
            step_frame_inner(&mut st);
            step_frame_inner(&mut fresh);
            assert_same(&st, &fresh, &format!("frame {k} after reset"))?;
        }
    }
}

/// Reset with no controls and no frames equals a fresh default load, and
/// cfg/align set before the run survive the reset.
#[test]
fn reset_keeps_cfg_and_align_only() {
    let mut st = State::new();
    assert!(load_scene_by_id(&mut st, "knallgas"));
    st.set_config(PRESETS[PRESETS.len() - 1].name).unwrap();
    st.align = !st.align;
    let align = st.align;
    let (w, h) = (st.width_pm, st.height_pm);
    set_volume_scale(&mut st, 1.2, 0.9, 1.1).unwrap();
    set_gamma(&mut st, 0.9);
    for _ in 0..5 { step_frame_inner(&mut st); }
    assert!(load_scene_by_id(&mut st, "knallgas"));
    assert_eq!(st.cfg.name, PRESETS[PRESETS.len() - 1].name);
    assert_eq!(st.align, align);
    assert_eq!((st.width_pm, st.height_pm), (w, h), "box restored after volume scale");
    assert_eq!(st.frame_count, 0);
    assert_eq!(st.overflow, 0);
    assert_eq!(st.n_transitions, 0);
    assert_eq!(st.obs, [0.0; OBS_LEN]);
}
