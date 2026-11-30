//! Task 5.34.1 diagnostics for the EEQBC Charge_Model (`physics::eeqbc`).
//!
//! Every test is `#[ignore]`d documentation: it prints tables and asserts
//! nothing about the physics. Results are written up in
//! `docs/physics-electrostatics.md` (EEQBC section).
//!
//! Run all:
//!   cargo test --release --features cli --test diag_eeqbc -- --ignored --nocapture --test-threads 1
//! Environment: `EEQBC_DIAG_FRAMES` (default 200), `EEQBC_DIAG_SCENES`
//! (comma list), `EEQBC_DIAG_PRESETS` (comma list).
use std::time::Instant;
use wasm_kernel::physics::*;
use wasm_kernel::scenes::load_scene_checked;

fn env_frames(default: u64) -> u64 {
    std::env::var("EEQBC_DIAG_FRAMES").ok().and_then(|s| s.parse().ok()).unwrap_or(default)
}
fn env_list(name: &str, default: &[&str]) -> Vec<String> {
    std::env::var(name).map(|s| s.split(',').map(String::from).collect())
        .unwrap_or_else(|_| default.iter().map(|s| s.to_string()).collect())
}

fn loaded(preset: &str, scene: &str) -> Option<Box<State>> {
    let mut st = Box::new(State::new());
    st.set_config(preset).unwrap();
    load_scene_checked(&mut st, scene, None).ok()?;
    Some(st)
}

/// Per-scene charge-solve and adjoint statistics and charge magnitudes.
#[test]
#[ignore]
fn solver_stats() {
    let frames = env_frames(200);
    let presets = env_list("EEQBC_DIAG_PRESETS", &["eeqbc-dsf", "eeqbc-ewald", "sqe-dsf"]);
    let scenes = env_list("EEQBC_DIAG_SCENES",
                          &["water_liquid", "neutralization_3d", "nacl_dissolve_3d", "caf2_control", "caf2_precipitate"]);
    println!("preset\tscene\tmodel\tframes\tsolves\tfail%\titer_mean\titer_max\tadj_mean\tadj_max\tadj_fail\tmax|q|\tmax|q_O|\tms/frame");
    for p in &presets {
        for sc in &scenes {
            let Some(mut st) = loaded(p, sc) else { println!("{p}\t{sc}\trejected at load"); continue };
            let model = sqe::model_used(&st);
            let (mut qmax, mut qo) = (0.0f64, 0.0f64);
            let s0 = st.qeq;
            let t0 = Instant::now();
            for _ in 0..frames {
                step_frame_inner(&mut st);
                for &i in &st.slots {
                    let q = st.atoms[i * ATOM_STRIDE + 10].abs();
                    qmax = qmax.max(q);
                    if st.el_idx[i] == 3 { qo = qo.max(q); }
                }
            }
            let ms = t0.elapsed().as_secs_f64() * 1e3 / frames as f64;
            let s = st.qeq;
            let solves = s.solves - s0.solves;
            let adj = s.adj_solves - s0.adj_solves;
            println!("{p}\t{sc}\t{model}\t{frames}\t{solves}\t{:.1}\t{:.1}\t{}\t{:.1}\t{}\t{}\t{qmax:.3}\t{qo:.3}\t{ms:.2}",
                     100.0 * (s.fails - s0.fails) as f64 / solves.max(1) as f64,
                     (s.iters_total - s0.iters_total) as f64 / solves.max(1) as f64, s.iters_max,
                     (s.adj_iters_total - s0.adj_iters_total) as f64 / adj.max(1) as f64, s.adj_iters_max,
                     s.adj_fails - s0.adj_fails);
        }
    }
}

const BOX: f64 = 4000.0;

/// Charges of one isolated molecule (element index, position) under `cfg`.
fn molecule(cfg: &'static KernelConfig, atoms: &[(usize, [f64; 3], f64)]) -> Vec<f64> {
    let mut st = State::new();
    st.cfg = cfg;
    st.el_table[..wasm_kernel::scenes::EL_TABLE.len()].copy_from_slice(&wasm_kernel::scenes::EL_TABLE);
    st.load_pair_table(&wasm_kernel::scenes::PAIR_TABLE);
    st.width_pm = BOX; st.height_pm = BOX; st.depth_pm = BOX;
    for (slot, &(el, p, q)) in atoms.iter().enumerate() {
        let b = slot * ATOM_STRIDE;
        let eb = el * EL_STRIDE;
        st.atoms[b..b + 14].copy_from_slice(&[p[0] + BOX / 2.0, p[1] + BOX / 2.0, p[2] + BOX / 2.0, 0.0, 0.0, 0.0,
            0.0, 0.0, 0.0, wasm_kernel::layout::el_mass(el), q, st.el_table[eb], st.el_table[eb + 1], 0.0]);
        st.reax[slot * REAX_STRIDE..slot * REAX_STRIDE + 3]
            .copy_from_slice(&[st.el_table[eb + 2], st.el_table[eb + 3], st.el_table[eb + 4]]);
        st.el_idx[slot] = el;
        st.active[slot] = true;
    }
    st.rebuild_slots();
    qeq::assign_formal(&mut st);
    sqe::initial_solve(&mut st);
    eeqbc::initial_solve(&mut st);
    if st.cfg.charge_model != ChargeModel::None && !sqe::active(&st) && !eeqbc::active(&st) {
        st.qeq_due = true;
        accumulate_forces(&mut st);
    }
    st.slots.iter().map(|&i| st.atoms[i * ATOM_STRIDE + 10]).collect()
}

/// Isolated H₂O, NH₃, CH₄, HF, HCl, NaCl at experimental geometries (H₂O
/// `h2o.r_oh`/`h2o.theta_hoh`; NH₃ `nh3.r_nh`/`nh3.theta_hnh`; CH₄ 108.7 pm,
/// HF 91.68 pm, HCl 127.46 pm, NIST CCCBDB / Huber–Herzberg; NaCl 236.08 pm
/// `bond.Cl-Na.r`), bare kernel, under EEQBC, SQE and the reference QEq.
#[test]
#[ignore]
fn isolated_molecules() {
    let th = 104.48f64.to_radians() / 2.0;
    let h2o = vec![(3, [0.0; 3], 0.0), (0, [95.78 * th.sin(), 0.0, 95.78 * th.cos()], 0.0),
                   (0, [-95.78 * th.sin(), 0.0, 95.78 * th.cos()], 0.0)];
    let nh3 = {
        let (r, t) = (101.2f64, 106.67f64.to_radians());
        let s = 2.0 * (t / 2.0).sin() * r / 3f64.sqrt();
        let h = (r * r - s * s).sqrt();
        let mut v = vec![(2, [0.0; 3], 0.0)];
        for k in 0..3 { let a = 2.0 * std::f64::consts::PI * k as f64 / 3.0; v.push((0, [s * a.cos(), s * a.sin(), -h], 0.0)); }
        v
    };
    let ch4 = {
        let a = 108.7 / 3f64.sqrt();
        let mut v = vec![(1, [0.0; 3], 0.0)];
        for d in [[1.0, 1.0, 1.0], [1.0, -1.0, -1.0], [-1.0, 1.0, -1.0], [-1.0, -1.0, 1.0]] { v.push((0, [a * d[0], a * d[1], a * d[2]], 0.0)); }
        v
    };
    let hf = vec![(4, [0.0; 3], 0.0), (0, [91.68, 0.0, 0.0], 0.0)];
    let hcl = vec![(9, [0.0; 3], 0.0), (0, [127.46, 0.0, 0.0], 0.0)];
    let nacl = vec![(5, [0.0; 3], 1.0), (9, [236.08, 0.0, 0.0], -1.0)];
    let bare = |base: &str| -> &'static KernelConfig {
        Box::leak(Box::new(KernelConfig { name: "diag-bare", elec: Elec::Bare, ..*find_config(base).unwrap() }))
    };
    println!("molecule\tpreset(bare)\tq_heavy\tq_other");
    for (name, mol) in [("H2O", &h2o), ("NH3", &nh3), ("CH4", &ch4), ("HF", &hf), ("HCl", &hcl), ("NaCl", &nacl)] {
        for base in ["eeqbc-dsf", "sqe-dsf", "qeq-dsf"] {
            let q = molecule(bare(base), mol);
            println!("{name}\t{base}\t{:+.4}\t{:+.4}", q[0], q[1]);
        }
    }
}

/// Per-frame cost on `water_liquid` relative to `baseline` (single thread,
/// release build, after a 20-frame warm-up).
#[test]
#[ignore]
fn frame_cost() {
    let frames = env_frames(200);
    let mut base = 0.0;
    for p in ["baseline", "sqe-dsf", "eeqbc-dsf", "eeqbc-ewald"] {
        let mut st = loaded(p, "water_liquid").unwrap();
        for _ in 0..20 { step_frame_inner(&mut st); }
        let t0 = Instant::now();
        for _ in 0..frames { step_frame_inner(&mut st); }
        let ms = t0.elapsed().as_secs_f64() * 1e3 / frames as f64;
        if p == "baseline" { base = ms; }
        println!("{p}\t{ms:.3} ms/frame\t{:.2}× baseline", ms / base);
    }
}
