//! Diagnostic for the decay recoil cap (subatomic-expansion task 3.6; design
//! R10, `decay_products::recoil_cap`): how far the MD integrator keeps the
//! energy ledger when one atom is kicked to a recoil speed. Not part of the
//! suite; the task 3.6 notes cite its output (`.check/subatomic-3.6/`). Run:
//! `cargo test --release --features cli --test diag_recoil -- --ignored --nocapture`.
use wasm_kernel::physics::composition::derive;
use wasm_kernel::physics::composition_api::set_layer;
use wasm_kernel::physics::{decay, ledger, nuclides};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{find_scene, load_scene_by_id_seeded, load_scene_def};

/// Eight fixed directions spread over the sphere.
fn dirs() -> Vec<[f64; 3]> {
    (0..8).map(|k| {
        let (th, ph) = (0.3 + 0.37 * k as f64, 0.9 * k as f64);
        [th.sin() * ph.cos(), th.sin() * ph.sin(), th.cos()]
    }).collect()
}

/// Max |ledger sum − its value after the kick| over 120 frames (baseline,
/// layer on) when the heaviest (`light` false) or lightest atom, its MD mass
/// set to `mass` when given, is kicked to speed `v` along `dir`.
fn drift(scene: &str, light: bool, mass: Option<f64>, v: f64, dir: [f64; 3]) -> f64 {
    let mut st = Box::new(State::new());
    st.cfg = find_config("baseline").unwrap();
    assert!(load_scene_by_id_seeded(&mut st, scene, None));
    set_layer(&mut st, true);
    step_frame_inner(&mut st);
    let m = |s: &usize| st.atoms[*s * ATOM_STRIDE + 9];
    let pick = if light { st.slots.iter().min_by(|a, b| m(a).total_cmp(&m(b))) } else { st.slots.iter().max_by(|a, b| m(a).total_cmp(&m(b))) };
    let b = *pick.unwrap() * ATOM_STRIDE;
    if let Some(x) = mass { st.atoms[b + 9] = x; }
    for d in 0..3 { st.atoms[b + 3 + d] = v * dir[d]; }
    let s0 = ledger::sum_now(&st);
    (0..120).map(|_| { step_frame_inner(&mut st); (ledger::sum_now(&st) - s0).abs() }).fold(0.0, f64::max)
}

#[test]
#[ignore]
fn recoil_scan() {
    for scene in ["atom_builder", "water_liquid", "water_cluster"] {
        let base = drift(scene, false, None, 0.0, dirs()[0]);
        eprintln!("{scene}: no kick: drift {base:.3e} kJ/mol");
        for (light, mass) in [(true, None), (false, Some(4.0)), (false, None), (false, Some(24.0)), (false, Some(128.0)),
                              (false, Some(206.0))] {
            for v in [8.0, 10.0, 12.0, 15.0, 20.0, 30.0] {
                let mut d: Vec<f64> = dirs().iter().map(|&u| drift(scene, light, mass, v, u)).collect();
                d.sort_by(f64::total_cmp);
                let who = mass.map_or(if light { "lightest".into() } else { "heaviest".into() }, |x| format!("{x} u"));
                eprintln!("{scene}: {who} at {v} pm/fs: drift median {:.3e}, max {:.3e} kJ/mol", d[4], d[7]);
            }
        }
    }
}

/// atom_builder with its lone H made ²¹⁰Po, then: 0 the α decay, 1 the decay
/// with the recoil taken back, 2 Pb²⁻ set by hand (no product, no recoil),
/// 3 Po kept, 4 only the ³H decays, 5 the ³H made ³He⁺ by hand. Splits the
/// drift after a decay between the recoil and the daughter's charge.
#[test]
#[ignore]
fn po210_attribution() {
    for variant in 0..6 {
        let mut st = Box::new(State::new());
        load_scene_def(&mut st, find_scene("atom_builder").unwrap());
        decay::set_scale(&mut st, 0.0);
        step_frame_inner(&mut st);
        let (s, t) = (st.slots[2], st.slots[4]);
        let set = |st: &mut State, s: usize, z: u8, n: u16, e: u8| {
            (st.comp.z[s], st.comp.n[s], st.comp.ne[s], st.comp.nuclide[s]) = (z, n as i16, e, nuclides::find(z, n).unwrap());
            derive(st, s);
        };
        if variant < 4 { set(&mut st, s, 84, 126, 84); }
        step_frame_inner(&mut st);
        let b = s * ATOM_STRIDE;
        let p0: Vec<f64> = (3..6).map(|d| st.atoms[b + d] * st.atoms[b + 9]).collect();
        match variant {
            0 | 1 | 4 => {
                decay::set_scale(&mut st, 1e40);
                step_frame_inner(&mut st);
                decay::set_scale(&mut st, 0.0);
                if variant == 1 { for d in 0..3 { st.atoms[b + 3 + d] = p0[d] / st.atoms[b + 9]; } }
            }
            2 => { set(&mut st, s, 82, 124, 84); step_frame_inner(&mut st); }
            5 => { set(&mut st, t, 2, 1, 1); step_frame_inner(&mut st); }
            _ => { step_frame_inner(&mut st); }
        }
        step_frame_inner(&mut st);
        let s0 = ledger::sum_now(&st);
        let d = (0..120).map(|_| { step_frame_inner(&mut st); (ledger::sum_now(&st) - s0).abs() }).fold(0.0, f64::max);
        eprintln!("variant {variant}: drift over 120 frames {d:.3e} kJ/mol");
    }
}
