//! Diagnostic for the ³He⁺ drift finding of subatomic-expansion task 3.6
//! (`diag_recoil.rs::po210_attribution`, variant 5), investigated in task
//! 3.9: atom_builder's ³H made ³He⁺ by hand drifts the energy ledger by about
//! 1.6·10³ kJ/mol over 120 frames with no product and no recoil. Not part of
//! the suite; the task 3.9 notes cite its output (`.check/subatomic-3.9/`).
//! Run: `cargo test --release --features cli --test diag_he3 -- --ignored --nocapture`.
use wasm_kernel::physics::composition::derive;
use wasm_kernel::physics::composition_api::set_layer;
use wasm_kernel::physics::{decay, ledger, nuclides};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{find_scene, load_scene_def};

/// One run: atom_builder under `cfg`, γ from the scene unless `gamma` is
/// given, the ³H (slot 4) set to (Z, N, e) at frame 1 (None: kept). Returns
/// (the ledger sum's jump across the change, the drift over the next 120
/// frames from two frames after it, the closest approach (pm) of slot 4 to
/// any other atom in those frames, the frames with a pair inside the
/// backstop's r_min = 0.325(σ_i + σ_j)).
fn run(cfg: &str, gamma: Option<f64>, comp: Option<(u8, u16, u8)>) -> (f64, f64, f64, usize) {
    let mut st = Box::new(State::new());
    st.cfg = match cfg {
        // `baseline` with only the LJ sign of G15 corrected, so the
        // electrostatics stay `baseline`'s (the `g15-lj` preset is built on
        // an older base).
        "baseline+lj-sign" => Box::leak(Box::new(KernelConfig { lj_sign_fix: true, ..*find_config("baseline").unwrap() })),
        _ => find_config(cfg).unwrap(),
    };
    load_scene_def(&mut st, find_scene("atom_builder").unwrap());
    if let Some(g) = gamma { set_gamma(&mut st, g); }
    set_layer(&mut st, true);
    decay::set_scale(&mut st, 0.0);
    step_frame_inner(&mut st);
    let t = st.slots[4];
    let before = ledger::sum_now(&st);
    if let Some((z, n, e)) = comp {
        (st.comp.z[t], st.comp.n[t], st.comp.ne[t], st.comp.nuclide[t]) = (z, n as i16, e, nuclides::find(z, n).unwrap());
        derive(&mut st, t);
    }
    step_frame_inner(&mut st);
    let jump = ledger::sum_now(&st) - before;
    step_frame_inner(&mut st);
    let s0 = ledger::sum_now(&st);
    let (mut drift, mut closest, mut inside) = (0.0f64, f64::INFINITY, 0);
    for _ in 0..120 {
        step_frame_inner(&mut st);
        drift = drift.max((ledger::sum_now(&st) - s0).abs());
        let bt = t * ATOM_STRIDE;
        let mut hit = false;
        for &j in st.slots.iter().filter(|&&j| j != t) {
            let bj = j * ATOM_STRIDE;
            let (dx, dy, dz) = mic(st.atoms[bj] - st.atoms[bt], st.atoms[bj + 1] - st.atoms[bt + 1],
                                   st.atoms[bj + 2] - st.atoms[bt + 2], st.width_pm, st.height_pm, st.depth_pm);
            let r = (dx * dx + dy * dy + dz * dz).sqrt();
            closest = closest.min(r);
            if r < 0.325 * (st.atoms[bt + 12] + st.atoms[bj + 12]) { hit = true; }
        }
        if hit { inside += 1; }
    }
    (jump, drift, closest, inside)
}

#[test]
#[ignore]
fn he3_ion_drift_attribution() {
    for cfg in ["baseline", "baseline+lj-sign", "g15-lj"] {
        for gamma in [None, Some(0.0)] {
            for (name, comp) in [("³H kept", None), ("³He⁺", Some((2, 1, 1))), ("³He", Some((2, 1, 2))),
                                 ("³H⁺", Some((1, 2, 0)))] {
                let (jump, drift, closest, inside) = run(cfg, gamma, comp);
                let g = gamma.map_or("scene γ 0.05".to_string(), |g| format!("γ {g}"));
                eprintln!("{cfg}, {g}, {name}: jump {jump:.4e}, drift {drift:.4e} kJ/mol, closest {closest:.1} pm, \
                           {inside} frames inside r_min");
            }
        }
    }
}
