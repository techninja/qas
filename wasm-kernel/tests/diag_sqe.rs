//! Task 5.33.1 diagnostics for the SQE Charge_Model (`physics::sqe`).
//!
//! Every test is `#[ignore]`d documentation: it prints tables and asserts
//! nothing about the physics. Results are written up in
//! `docs/physics-electrostatics.md`.
//!
//! Run all:
//!   cargo test --release --features cli --test diag_sqe -- --ignored --nocapture --test-threads 1
//! Environment: `SQE_DIAG_FRAMES` (default 200), `SQE_DIAG_SCENES`
//! (comma list, default every catalog scene), `SQE_DIAG_PRESETS`.
use std::time::Instant;
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{load_scene_checked, SCENES};

fn env_frames(default: u64) -> u64 {
    std::env::var("SQE_DIAG_FRAMES").ok().and_then(|s| s.parse().ok()).unwrap_or(default)
}

fn loaded(preset: &str, scene: &str) -> Option<Box<State>> {
    let mut st = Box::new(State::new());
    st.set_config(preset).unwrap();
    load_scene_checked(&mut st, scene, None).ok()?;
    Some(st)
}

/// BO_σ of the H···O contacts (an O that is not the H's highest-BO O
/// partner) and of the covalent O–H (the highest) over a run.
fn ho_bo(st: &State, contacts: &mut Vec<f64>, covalent: &mut Vec<f64>) {
    for &h in &st.slots {
        if st.el_idx[h] != 0 { continue; }
        let mut bos: Vec<f64> = Vec::new();
        for &o in &st.slots {
            if st.el_idx[o] != 3 { continue; }
            let d: Vec<f64> = (0..3).map(|c| st.atoms[o * ATOM_STRIDE + c] - st.atoms[h * ATOM_STRIDE + c]).collect();
            let (dx, dy, dz) = mic(d[0], d[1], d[2], st.width_pm, st.height_pm, st.depth_pm);
            let r = (dx * dx + dy * dy + dz * dz).sqrt().max(1.0);
            let (_, r0, ..) = pair_params(st, 0, 3);
            bos.push(bond_order_sigma(r, r0));
        }
        bos.sort_by(|a, b| b.total_cmp(a));
        if let Some(&c) = bos.first() { covalent.push(c); }
        contacts.extend(bos.iter().skip(1).copied().filter(|&b| b > 0.0));
    }
}

fn quantiles(v: &mut [f64]) -> String {
    if v.is_empty() { return "n=0".into(); }
    v.sort_by(|a, b| a.total_cmp(b));
    let q = |f: f64| v[((f * (v.len() - 1) as f64).round() as usize).min(v.len() - 1)];
    format!("n={} min={:.4} p50={:.4} p99={:.4} p99.9={:.4} max={:.4}", v.len(), v[0], q(0.5), q(0.99), q(0.999), v[v.len() - 1])
}

/// SQE edge rule input (design Component 9): BO_σ of H···O contacts in
/// `water_liquid` and of the linear water dimer, vs covalent O–H.
#[test]
#[ignore]
fn bo_sigma_distributions() {
    let frames = env_frames(500);
    let (r0, ..) = { let st = loaded("baseline", "water_liquid").unwrap(); let p = pair_params(&st, 0, 3); (p.1, 0) };
    println!("H–O table r0 = {r0} pm; BO_ON = {BO_ON}");
    println!("linear water dimer (r_OH 95.78 pm): R_OO  r_H···O  BO_σ(H···O)");
    for roo in [240.0, 250.0, 260.0, 270.0, 280.0, 291.0, 300.0, 320.0] {
        let rho = roo - 95.78;
        println!("  {roo:6.1}  {rho:6.1}  {:.4}", bond_order_sigma(rho, r0));
    }
    println!("BO_σ(O–H) at r = 110, 120, 125, 130, 135, 140 pm: {:?}",
             [110.0, 120.0, 125.0, 130.0, 135.0, 140.0].map(|r| (bond_order_sigma(r, r0) * 1e4).round() / 1e4));
    for preset in ["baseline", "sqe-dsf"] {
        for seed_scene in ["water_liquid", "water_cluster"] {
            let Some(mut st) = loaded(preset, seed_scene) else { continue };
            let (mut c, mut v) = (Vec::new(), Vec::new());
            for _ in 0..frames { step_frame_inner(&mut st); ho_bo(&st, &mut c, &mut v); }
            println!("{preset} {seed_scene} {frames} frames: H···O contacts {}", quantiles(&mut c));
            println!("{preset} {seed_scene} {frames} frames: covalent O–H   {}", quantiles(&mut v));
        }
    }
}

/// Per-scene solver statistics and charges under the Charge_Model presets.
#[test]
#[ignore]
fn solver_stats() {
    let frames = env_frames(200);
    let presets: Vec<String> = std::env::var("SQE_DIAG_PRESETS").map(|s| s.split(',').map(String::from).collect())
        .unwrap_or_else(|_| ["qeq-dsf", "qeq-ewald", "sqe-dsf", "sqe-ewald", "sqe-dsf-sub1"].map(String::from).to_vec());
    let scenes: Vec<String> = std::env::var("SQE_DIAG_SCENES").map(|s| s.split(',').map(String::from).collect())
        .unwrap_or_else(|_| SCENES.iter().map(|d| d.id.to_string()).collect());
    println!("preset\tscene\tmodel\tfallback\tframes\tsolves\tfail%\titer_mean\titer_max\tedges\tuncovered\tmax|q|\tmax|q_O|\tms/frame");
    for p in &presets {
        for sc in &scenes {
            let Some(mut st) = loaded(p, sc) else { println!("{p}\t{sc}\trejected at load"); continue };
            let model = sqe::model_used(&st);
            let fb = if model == "qeq-fallback" { sqe::fallback_detail(&st) } else { "-".into() };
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
            let fails = s.fails - s0.fails;
            let iters = s.iters_total - s0.iters_total;
            println!("{p}\t{sc}\t{model}\t{fb}\t{frames}\t{solves}\t{:.1}\t{:.1}\t{}\t{}\t{}\t{qmax:.3}\t{qo:.3}\t{ms:.2}",
                     100.0 * fails as f64 / solves.max(1) as f64, iters as f64 / solves.max(1) as f64, s.iters_max,
                     s.edges_last, s.uncovered_edges);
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
    for p in ["baseline", "coul-dsf", "qeq-dsf", "sqe-dsf", "sqe-ewald", "sqe-dsf-sub1"] {
        let mut st = loaded(p, "water_liquid").unwrap();
        for _ in 0..20 { step_frame_inner(&mut st); }
        let t0 = Instant::now();
        for _ in 0..frames { step_frame_inner(&mut st); }
        let ms = t0.elapsed().as_secs_f64() * 1e3 / frames as f64;
        if p == "baseline" { base = ms; }
        println!("{p}\t{ms:.3} ms/frame\t{:.2}× baseline", ms / base);
    }
}
