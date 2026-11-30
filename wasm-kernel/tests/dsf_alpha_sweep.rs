//! DSF α selection by the DSF − Ewald energy error (task 5.27, design
//! Component 8 "Defaults": "the Phase B sweep selects α by the DSF − Ewald
//! energy error on `water_liquid` and `nacl_crystal` snapshots").
//!
//! Snapshots: each scene is run under `coul-ewald` (fixed scene charges,
//! strict 1-2/1-3 exclusion) and sampled every `EVERY` frames. At each
//! snapshot the force pass is evaluated under `coul-ewald` and under
//! `coul-dsf` with α replaced by each sweep value (R_c = 800 pm). Both presets
//! are `baseline` + strict exclusion and differ only in the
//! Electrostatics_Solver, so PE(DSF) − PE(Ewald) is the electrostatic energy
//! error and F(DSF) − F(Ewald) the force error. The Ewald electrostatic
//! energy E_ew itself is PE(Ewald) − PE(Ewald, all charges 0).
//!
//! Reported per α and scene: mean relative energy error ⟨|ΔE|⟩/|⟨E_ew⟩|, the
//! mean offset ⟨ΔE⟩ per atom, the spread (standard deviation over snapshots)
//! of ΔE per atom, and the RMS force error relative to the RMS Ewald
//! electrostatic force. The offset is nearly constant over the snapshots, so
//! it changes no force or energy difference; it comes from the DSF self term
//! and the excluded pairs (the strict 1-2/1-3 exclusion: intramolecular water
//! pairs and, in `nacl_crystal`, the Na–Cl neighbours with BO_σ > BO_ON),
//! which Ewald removes with its −erf(αr)/r correction while DSF omits them. Rule: α minimises the larger of the two scenes' spreads, the
//! configuration-dependent DSF − Ewald energy error.
//!
//! Run: `cargo test --release --features cli --test dsf_alpha_sweep -- --ignored --nocapture`
use wasm_kernel::physics::{accumulate_forces, find_config, step_frame_inner, Elec, KernelConfig, State, ATOM_STRIDE};
use wasm_kernel::scenes::load_scene_by_id_seeded;

/// α sweep in pm⁻¹ (0 … 0.40 Å⁻¹); 0.0025 is the `coul-dsf` default, α = 0
/// is the undamped shifted-force Coulomb.
const ALPHAS: [f64; 9] = [0.0, 0.0005, 0.0010, 0.0015, 0.0020, 0.0025, 0.0030, 0.0035, 0.0040];
const SCENES: [&str; 2] = ["water_liquid", "nacl_crystal"];
const SNAPSHOTS: usize = 5;
const EVERY: usize = 25;

fn pass(st: &mut State, cfg: &'static KernelConfig) -> (Vec<f64>, f64) {
    st.cfg = cfg;
    for &i in &st.slots.clone() { for k in 6..9 { st.atoms[i * ATOM_STRIDE + k] = 0.0; } }
    st.pe_on = true;
    accumulate_forces(st);
    let f = st.slots.iter().flat_map(|&i| (6..9).map(move |k| i * ATOM_STRIDE + k)).map(|k| st.atoms[k]).collect();
    (f, st.pe)
}

fn dsf(alpha: f64) -> &'static KernelConfig {
    let base = *find_config("coul-dsf").unwrap();
    Box::leak(Box::new(KernelConfig { elec: Elec::Dsf { alpha_per_pm: alpha, rc_pm: 800.0 }, ..base }))
}

struct Row { rel: f64, spread_kj_atom: f64, mean_kj_atom: f64, f_rel: f64 }

fn sweep(scene: &str, cfgs: &[&'static KernelConfig]) -> (Vec<Row>, f64) {
    let ewald = find_config("coul-ewald").unwrap();
    let mut st = State::new();
    st.set_config("coul-ewald").unwrap();
    assert!(load_scene_by_id_seeded(&mut st, scene, None), "scene {scene}");
    let n = st.n_atoms as f64;
    let charged = st.slots.iter().filter(|&&i| st.atoms[i * ATOM_STRIDE + 10] != 0.0).count();
    assert!(charged > 0, "{scene}: no charged atoms");
    let mut de = vec![Vec::new(); cfgs.len()];
    let mut fe = vec![0.0; cfgs.len()];
    let (mut e_ew_sum, mut f_ew2) = (0.0, 0.0);
    for s in 0..SNAPSHOTS {
        if s > 0 { for _ in 0..EVERY { st.cfg = ewald; step_frame_inner(&mut st); } }
        // Positions/charges must be untouched by the passes below.
        let (f_ew, pe_ew) = pass(&mut st, ewald);
        let q: Vec<f64> = st.slots.iter().map(|&i| st.atoms[i * ATOM_STRIDE + 10]).collect();
        for &i in &st.slots.clone() { st.atoms[i * ATOM_STRIDE + 10] = 0.0; }
        let (f0, pe0) = pass(&mut st, ewald);
        for (k, &i) in st.slots.clone().iter().enumerate() { st.atoms[i * ATOM_STRIDE + 10] = q[k]; }
        e_ew_sum += pe_ew - pe0;
        f_ew2 += f_ew.iter().zip(&f0).map(|(a, b)| (a - b) * (a - b)).sum::<f64>();
        for (c, &cfg) in cfgs.iter().enumerate() {
            let (f_d, pe_d) = pass(&mut st, cfg);
            de[c].push(pe_d - pe_ew);
            fe[c] += f_d.iter().zip(&f_ew).map(|(a, b)| (a - b) * (a - b)).sum::<f64>();
        }
        // Leave the Ewald forces in place for the next integrator half-kick.
        pass(&mut st, ewald);
    }
    st.cfg = ewald;
    let e_ew = e_ew_sum / SNAPSHOTS as f64;
    let rows = de.iter().zip(&fe).map(|(d, &f2)| {
        let m = d.iter().sum::<f64>() / d.len() as f64;
        let var = d.iter().map(|x| (x - m) * (x - m)).sum::<f64>() / d.len() as f64;
        Row {
            rel: d.iter().map(|x| x.abs()).sum::<f64>() / d.len() as f64 / e_ew.abs(),
            spread_kj_atom: var.sqrt() / n,
            mean_kj_atom: m / n,
            f_rel: (f2 / f_ew2).sqrt(),
        }
    }).collect();
    (rows, e_ew / n)
}

#[test]
#[ignore = "diagnostic sweep (≈ 1–2 min release): cargo test --release --features cli --test dsf_alpha_sweep -- --ignored --nocapture"]
fn dsf_alpha_by_dsf_minus_ewald_energy_error() {
    let cfgs: Vec<_> = ALPHAS.iter().map(|&a| dsf(a)).collect();
    let mut worst = vec![0.0f64; ALPHAS.len()];
    for scene in SCENES {
        let (rows, e_ew) = sweep(scene, &cfgs);
        println!("{scene}: {SNAPSHOTS} snapshots every {EVERY} frames under coul-ewald, E_ew = {e_ew:.3} kJ/mol per atom");
        println!("alpha_per_pm  rel_E_err  mean_dE_kj_atom  spread_dE_kj_atom  rms_F_err_rel");
        for (k, r) in rows.iter().enumerate() {
            println!("{:.4}        {:.3e}  {:+.4e}      {:.4e}         {:.3e}", ALPHAS[k], r.rel, r.mean_kj_atom, r.spread_kj_atom, r.f_rel);
            worst[k] = worst[k].max(r.spread_kj_atom);
        }
    }
    let best = (0..ALPHAS.len()).min_by(|&a, &b| worst[a].total_cmp(&worst[b])).unwrap();
    println!("max over scenes of spread_dE_kj_atom: {:?}", worst.iter().map(|x| format!("{x:.3e}")).collect::<Vec<_>>());
    println!("selected alpha = {:.4} pm^-1", ALPHAS[best]);
    let Elec::Dsf { alpha_per_pm, .. } = find_config("coul-dsf").unwrap().elec else { panic!("coul-dsf is not DSF") };
    println!("coul-dsf / sqe-dsf / eeqbc-dsf alpha = {alpha_per_pm:.4} pm^-1");
}
