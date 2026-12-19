//! `coul-ewald` wiring in `accumulate_forces` (task 5.12, Req 22.1, 22.3, 22.6).
//!
//! The Ewald energy and forces are checked on real scenes through the force
//! pass. `coul-ewald` and `coul-dsf` differ only in the Electrostatics_Solver
//! (both are `baseline` + strict 1-2/1-3 exclusion), so the difference of the
//! two passes, ΔF = F_ewald − F_dsf and ΔE = E_ewald − E_dsf, cancels every
//! other term. DSF is a conservative pair term, so ΔF = −∇ΔE checks the full
//! Ewald sum (real space, excluded-pair erf correction, reciprocal sum) and
//! ΣΔF = 0 its momentum invariant.
//!
//! Run: `cargo test --release --features cli --test elec_ewald`
use wasm_kernel::physics::{accumulate_forces, compute_bond_list, step_frame_inner, State, ATOM_STRIDE};
use wasm_kernel::scenes::{load_scene_by_id_seeded, load_scene_checked, SCENES};

/// Forces of the active slots ([3N]) and PE of one force pass under `cfg`.
fn pass(st: &mut State, cfg: &str) -> (Vec<f64>, f64) {
    st.set_config(cfg).unwrap();
    for &i in &st.slots.clone() { for k in 6..9 { st.atoms[i * ATOM_STRIDE + k] = 0.0; } }
    st.pe_on = true;
    accumulate_forces(st);
    let f = st.slots.iter().flat_map(|&i| (6..9).map(move |k| i * ATOM_STRIDE + k)).map(|k| st.atoms[k]).collect();
    (f, st.pe)
}

/// ΔF and ΔE of Ewald minus DSF at the current positions.
fn delta(st: &mut State) -> (Vec<f64>, f64) {
    let (fe, ee) = pass(st, "coul-ewald");
    let (fd, ed) = pass(st, "coul-dsf");
    (fe.iter().zip(&fd).map(|(a, b)| a - b).collect(), ee - ed)
}

fn loaded(scene: &str) -> State {
    let mut st = State::new();
    st.set_config("coul-ewald").unwrap();
    assert!(load_scene_by_id_seeded(&mut st, scene, None), "scene {scene}");
    for _ in 0..3 { step_frame_inner(&mut st); }
    compute_bond_list(&mut st);
    st
}

/// Charged scenes with 1-2/1-3 exclusions (water, ions), 3D and thin boxes.
const SCENES_CHARGED: &[&str] = &["nacl_dissolve_3d", "water_cluster", "neutralization_3d"];

#[test]
fn ewald_force_is_negative_energy_gradient_in_the_force_pass() {
    // ΔE is the difference of two whole-scene PEs (10⁴–10⁵ kJ/mol), so its
    // round-off is ~10⁻¹¹ kJ/mol; h = 10⁻² pm keeps the FD noise below 10⁻⁸
    // kJ/mol/pm (h = 10⁻³ gives ~10⁻⁷, above 10⁻⁵ of the smallest forces).
    // The unit test in `elec_ewald.rs` uses h = 10⁻³ on the bare Ewald sum.
    let h = 1e-2;
    for &scene in SCENES_CHARGED {
        let mut st = loaded(scene);
        let slots = st.slots.clone();
        let charged: Vec<usize> = (0..slots.len()).filter(|&n| st.atoms[slots[n] * ATOM_STRIDE + 10] != 0.0).collect();
        assert!(charged.len() >= 6, "{scene}: {} charged atoms", charged.len());
        let (df, _) = delta(&mut st);
        let scale = df.iter().fold(0.0f64, |a, &x| a.max(x.abs()));
        assert!(scale > 0.0, "{scene}: Ewald and DSF forces agree exactly");
        let step = (charged.len() / 6).max(1);
        for &n in charged.iter().step_by(step).take(6) {
            let i = slots[n];
            for a in 0..3 {
                st.atoms[i * ATOM_STRIDE + a] += h; let ep = delta(&mut st).1;
                st.atoms[i * ATOM_STRIDE + a] -= 2.0 * h; let em = delta(&mut st).1;
                st.atoms[i * ATOM_STRIDE + a] += h;
                let fd = -(ep - em) / (2.0 * h);
                let f = df[3 * n + a];
                let err = (f - fd).abs() / fd.abs().max(1e-3 * scale);
                assert!(err < 1e-5, "{scene} slot {i} axis {a}: ΔF {f} vs −dΔE/dx {fd} (err {err:.2e})");
            }
        }
    }
}

#[test]
fn ewald_total_force_is_zero_in_the_force_pass() {
    for &scene in SCENES_CHARGED {
        let mut st = loaded(scene);
        let n = st.n_atoms as f64;
        let (df, _) = delta(&mut st);
        for a in 0..3 {
            let s: f64 = df.iter().skip(a).step_by(3).sum();
            assert!(s.abs() < 1e-6 * n, "{scene} axis {a}: ΣΔF {s}");
        }
    }
}

/// Design error table: a box that needs more than the preset's kmax is a
/// scene load error naming the box and the needed kmax. Of the catalog only
/// `water_vapor` (12000 pm, needs 61 > 32) is rejected.
#[test]
fn kmax_check_at_scene_load() {
    let mut rejected = Vec::new();
    for def in SCENES.iter() {
        let mut st = State::new();
        st.set_config("coul-ewald").unwrap();
        match load_scene_checked(&mut st, def.id, None) {
            Ok(()) => assert!(st.n_atoms > 0 || def.id == "beam_target",
                              "{} unexpectedly loaded no atom", def.id),
            Err(m) => {
                assert!(m.contains("needs kmax") && m.contains(" pm"), "{m}");
                assert_eq!(st.n_atoms, 0, "{}: rejected scene left loaded", def.id);
                assert_eq!(st.cfg.name, "coul-ewald");
                rejected.push(def.id);
            }
        }
        // Other presets never reject.
        let mut st = State::new();
        assert!(load_scene_checked(&mut st, def.id, None).is_ok());
    }
    assert_eq!(rejected, ["water_vapor"]);
    // `set_config` on a loaded scene applies the same check.
    let mut st = State::new();
    assert!(load_scene_by_id_seeded(&mut st, "water_vapor", None));
    let m = st.set_config("coul-ewald").unwrap_err();
    assert!(m.contains("12000 × 12000 × 12000 pm") && m.contains("needs kmax 61"), "{m}");
    assert_eq!(st.cfg.name, "baseline");
}
