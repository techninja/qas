//! `--relax`: FIRE minimisation at 0 K under the active `--config` (design
//! Component 10, Req 24.2, 24.3). No dynamics are run and the kernel is not
//! changed.
//!
//! The scene is loaded as for a single run (`single::build_state`, so
//! `--seed` applies), velocities are set to 0, and FIRE (Bitzek et al.,
//! Phys. Rev. Lett. 97, 170201 (2006); the parameters of `path.rs`) moves
//! every active atom along the kernel force until the largest per-atom |F|
//! is below `F_TOL` = 10⁻⁴ kJ/mol/pm or `MAX_STEPS` = 20000 steps. Each force
//! evaluation is one `accumulate_forces` call with `pe_on` set and, under a
//! Charge_Model preset, `qeq_due` set, so the charges are re-equilibrated at
//! every geometry and the force is the converged-charge (envelope) force of
//! the model. FIRE uses unit masses (the minimum does not depend on mass)
//! and moves no atom more than `MAX_MOVE` = 2 pm per step. Atoms are not
//! wrapped into the box; every kernel distance is minimum-image. A failed
//! Charge_Model solve stops the relaxation unconverged (`charge_failed=1`).
//!
//! The box is fixed. `--box-scale s` first multiplies the box and every
//! coordinate by s, so a scan over s gives the relaxed E(V) of a crystal
//! (T43 fits its minimum for the lattice constant). `e_ion_ref_kj` is the
//! kernel PE of the same atoms infinitely apart with their Formal_Charges
//! (`ion_reference`), the zero of a lattice energy.
//!
//! The energy is the kernel PE (`st.pe`), which at 0 K is E_tot. Charges are
//! `atoms[i·ATOM_STRIDE + 10]` after the last force call; molecules and
//! dipoles are `molecules::dipoles` (the reported-bond graph, here the
//! scene's seeded bonds, since no frame runs the bond reporter).
//!
//! Output (stdout only; all arithmetic sequential f64, deterministic):
//! ```text
//! # relax scene=<id> config=<name> charge_model=<none|qeq|sqe|qeq-fallback|eeqbc> atoms=<n> max_steps=20000 f_tol=0.0001
//! # charge_detail <sqe::fallback_detail or eeqbc::run_detail>     (Charge_Model presets only)
//! # box box_scale=<s> width_pm=<..> height_pm=<..> depth_pm=<..>
//! # steps=<n> converged=<0|1> fmax_kj_pm=<..> e_tot_kj=<..>
//! # reference e_ion_ref_kj=<..> charge_failed=<0|1>
//! atom	i	el	x_pm	y_pm	z_pm	q_e
//! atom	<slot>	<sym>	...
//! molecule	formula	atoms	q_e	dipole_D
//! molecule	<formula>	<i,j,..>	<net q>	<|μ| D>
//! ```
use super::molecules;
use super::output::EL_SYMS;
use super::single::{build_state, RunParams};
use std::io::Write;
use wasm_kernel::physics::*;

/// FIRE step cap (design Component 10).
pub const MAX_STEPS: usize = 20000;
/// Convergence: largest per-atom |F| (kJ/mol/pm).
pub const F_TOL: f64 = 1e-4;
const DT0: f64 = 0.05;
const DT_MAX: f64 = 1.0;
const MAX_MOVE: f64 = 2.0;
const N_MIN: usize = 5;
const F_INC: f64 = 1.1;
const F_DEC: f64 = 0.5;
const ALPHA0: f64 = 0.1;
const F_ALPHA: f64 = 0.99;

/// Result of one relaxation.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Relaxed {
    /// FIRE steps taken.
    pub steps: usize,
    pub converged: bool,
    /// Largest per-atom |F| at the final geometry (kJ/mol/pm).
    pub fmax: f64,
    /// Kernel PE at the final geometry (kJ/mol).
    pub e_kj: f64,
    /// A Charge_Model solve failed during the relaxation (it stopped there).
    pub charge_failed: bool,
}

/// Kernel PE and forces (`atoms[6..9]`) at the current positions, with the
/// Charge_Model solved at this geometry.
fn evaluate(st: &mut State) -> f64 {
    for &i in &st.slots { for k in 6..9 { st.atoms[i * ATOM_STRIDE + k] = 0.0; } }
    st.pe_on = true;
    st.qeq_due = st.cfg.charge_model != ChargeModel::None;
    accumulate_forces(st);
    st.pe_on = false;
    st.qeq_due = false;
    st.pe
}

fn force(st: &State, i: usize) -> [f64; 3] {
    let b = i * ATOM_STRIDE;
    [st.atoms[b + 6], st.atoms[b + 7], st.atoms[b + 8]]
}
fn norm(a: [f64; 3]) -> f64 { (a[0] * a[0] + a[1] * a[1] + a[2] * a[2]).sqrt() }

/// Charge_Model solves (charge and EEQBC adjoint) that failed since load.
fn charge_fails(st: &State) -> u64 { st.qeq.fails + st.qeq.adj_fails }

/// FIRE-relax every active atom of `st` (velocities set to 0). Stops,
/// unconverged, at the first force evaluation whose Charge_Model solve
/// fails: the solver then keeps the previous charges, so the force is not
/// the model's force at that geometry (`Relaxed::charge_failed`).
pub fn relax(st: &mut State, max_steps: usize, f_tol: f64) -> Relaxed {
    let slots = st.slots.clone();
    for &i in &slots { for k in 3..6 { st.atoms[i * ATOM_STRIDE + k] = 0.0; } }
    let n = slots.len();
    let mut v = vec![[0.0f64; 3]; n];
    let (mut dt, mut alpha, mut since_neg) = (DT0, ALPHA0, 0usize);
    let fails0 = charge_fails(st);
    let mut e = evaluate(st);
    for step in 0..max_steps {
        let f: Vec<[f64; 3]> = slots.iter().map(|&i| force(st, i)).collect();
        let fmax = f.iter().map(|x| norm(*x)).fold(0.0, f64::max);
        if charge_fails(st) > fails0 {
            return Relaxed { steps: step, converged: false, fmax, e_kj: e, charge_failed: true };
        }
        if fmax < f_tol { return Relaxed { steps: step, converged: true, fmax, e_kj: e, charge_failed: false }; }
        let p: f64 = (0..n).map(|k| f[k][0] * v[k][0] + f[k][1] * v[k][1] + f[k][2] * v[k][2]).sum();
        if p > 0.0 {
            let vn = v.iter().map(|x| x[0] * x[0] + x[1] * x[1] + x[2] * x[2]).sum::<f64>().sqrt();
            let fnorm = f.iter().map(|x| x[0] * x[0] + x[1] * x[1] + x[2] * x[2]).sum::<f64>().sqrt();
            for k in 0..n { for d in 0..3 { v[k][d] = (1.0 - alpha) * v[k][d] + alpha * vn * f[k][d] / fnorm; } }
            since_neg += 1;
            if since_neg > N_MIN { dt = (dt * F_INC).min(DT_MAX); alpha *= F_ALPHA; }
        } else {
            for x in v.iter_mut() { *x = [0.0; 3]; }
            since_neg = 0;
            dt *= F_DEC;
            alpha = ALPHA0;
        }
        for k in 0..n { for d in 0..3 { v[k][d] += dt * f[k][d]; } }
        let vmax = v.iter().map(|x| norm(*x)).fold(0.0, f64::max);
        let scale = if vmax * dt > MAX_MOVE { MAX_MOVE / (vmax * dt) } else { 1.0 };
        for (k, &i) in slots.iter().enumerate() {
            for d in 0..3 { st.atoms[i * ATOM_STRIDE + d] += scale * dt * v[k][d]; }
        }
        e = evaluate(st);
    }
    let fmax = slots.iter().map(|&i| norm(force(st, i))).fold(0.0, f64::max);
    let charge_failed = charge_fails(st) > fails0;
    Relaxed { steps: max_steps, converged: fmax < f_tol && !charge_failed, fmax, e_kj: e, charge_failed }
}

/// Kernel PE (kJ/mol) of the active atoms of `st` infinitely far apart,
/// each as its own fragment, so each carries the Formal_Charge D9 gives a
/// one-atom fragment: round(fixed charge), the fixed charges read from
/// `fixed` (the same scene loaded without a Charge_Model). This is the zero
/// of a lattice energy (T43: Na⁺ and Cl⁻ at ±1). Every pair and Coulomb
/// term is then 0, so only the Charge_Model atomic term is left: Σ(χq +
/// ½Jq²) (QEq parameters) under `qeq-*` presets and the SQE QEq fallback,
/// Σ(χq + ½ηq²) (HSTF) under SQE proper. It is 0 without a Charge_Model
/// (fixed charges) and under EEQBC, whose PE has no atomic term (open point
/// E1, `eeqbc.rs`).
pub fn ion_reference(st: &State, fixed: &State) -> f64 {
    let q = |i: usize| fixed.atoms[i * ATOM_STRIDE + 10].round();
    match sqe::model_used(st) {
        "qeq" | "qeq-fallback" => {
            let mut e = 0.0;
            for &i in &st.slots {
                let (chi, j, _) = qeq::QEQ_PARAMS[st.el_idx[i]];
                e += chi * q(i) + 0.5 * j * q(i) * q(i);
            }
            e * qeq::KJ_PER_EV
        }
        "sqe" => {
            let mut e = 0.0;
            for &i in &st.slots {
                let (chi, eta) = sqe::HSTF_ATOM[st.el_idx[i]].unwrap_or((0.0, 0.0));
                e += chi * q(i) + 0.5 * eta * q(i) * q(i);
            }
            e * qeq::KJ_PER_EV
        }
        _ => 0.0,
    }
}

/// Model name and detail string of the active Charge_Model (`None` without one).
fn charge_info(st: &State) -> (&'static str, Option<String>) {
    match st.cfg.charge_model {
        ChargeModel::None => ("none", None),
        ChargeModel::Eeqbc { .. } => (sqe::model_used(st), Some(eeqbc::run_detail(st))),
        _ => (sqe::model_used(st), Some(sqe::fallback_detail(st))),
    }
}

/// Apply `--box-scale s` to a loaded scene: box and coordinates times s
/// (`set_volume_scale`), then the Electrostatics_Solver box check (Ewald
/// `kmax`) for the new box, and the Charge_Model re-solved at the new
/// geometry by the first force evaluation of `relax`.
pub fn scale_box(st: &mut State, s: f64) -> Result<(), String> {
    set_volume_scale(st, s, s, s).map_err(|e| format!("--box-scale {s}: {e:?}"))?;
    st.elec_box_check().map_err(|e| format!("--box-scale {s}: {e}"))
}

/// `--relax` options besides the scene and preset.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Opts {
    /// `--box-scale`: box and coordinates times this factor before relaxing.
    pub box_scale: Option<f64>,
    /// `--relax-steps`: FIRE step cap (`MAX_STEPS` when `None`).
    pub max_steps: Option<usize>,
}

impl Opts {
    pub fn from_args(a: &super::args::Args) -> Self {
        Opts { box_scale: a.box_scale, max_steps: a.relax_steps }
    }
}

/// Relax `p.scene` under `p.preset` (box scaled first when `o.box_scale`
/// is given) and write the report to `out`.
pub fn run(p: &RunParams, o: Opts, out: &mut dyn Write) -> Result<Relaxed, String> {
    let (mut st, _) = build_state(p)?;
    if let Some(s) = o.box_scale { scale_box(&mut st, s)?; }
    let max_steps = o.max_steps.unwrap_or(MAX_STEPS);
    let box_scale = o.box_scale;
    let io = |e: std::io::Error| format!("write failed: {e}");
    let (model, detail) = charge_info(&st);
    writeln!(out, "# relax scene={} config={} charge_model={model} atoms={} max_steps={max_steps} f_tol={F_TOL}",
             p.scene, st.cfg.name, st.n_atoms).map_err(io)?;
    if let Some(d) = detail { writeln!(out, "# charge_detail {d}").map_err(io)?; }
    writeln!(out, "# box box_scale={} width_pm={} height_pm={} depth_pm={}",
             box_scale.unwrap_or(1.0), st.width_pm, st.height_pm, st.depth_pm).map_err(io)?;
    let r = relax(&mut st, max_steps, F_TOL);
    writeln!(out, "# steps={} converged={} fmax_kj_pm={:e} e_tot_kj={:.6}",
             r.steps, r.converged as u8, r.fmax, r.e_kj).map_err(io)?;
    let fixed = build_state(&RunParams { preset: DEFAULT_CONFIG, ..p.clone() })?.0;
    writeln!(out, "# reference e_ion_ref_kj={:.6} charge_failed={}", ion_reference(&st, &fixed), r.charge_failed as u8).map_err(io)?;
    writeln!(out, "atom\ti\tel\tx_pm\ty_pm\tz_pm\tq_e").map_err(io)?;
    let mut slots = st.slots.clone();
    slots.sort_unstable();
    for i in slots {
        let b = i * ATOM_STRIDE;
        writeln!(out, "atom\t{i}\t{}\t{:.6}\t{:.6}\t{:.6}\t{:.6}", EL_SYMS.get(st.el_idx[i]).copied().unwrap_or("?"),
                 st.atoms[b], st.atoms[b + 1], st.atoms[b + 2], st.atoms[b + 10]).map_err(io)?;
    }
    writeln!(out, "molecule\tformula\tatoms\tq_e\tdipole_D").map_err(io)?;
    for m in molecules::dipoles(&st) {
        let atoms: Vec<String> = m.atoms.iter().map(|i| i.to_string()).collect();
        writeln!(out, "molecule\t{}\t{}\t{:.6}\t{:.6}", m.formula, atoms.join(","), m.q, m.dipole_d).map_err(io)?;
    }
    Ok(r)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::args::parse;

    fn params(scene: &str, config: &str) -> RunParams {
        RunParams::from_args(&parse(&[scene, "--relax", "--config", config]).unwrap())
    }

    #[test]
    fn relax_converges_on_isolated_water_and_reports_its_dipole() {
        let (mut st, _) = build_state(&params("mol_h2o", "baseline")).unwrap();
        let r = relax(&mut st, MAX_STEPS, F_TOL);
        assert!(r.converged && r.fmax < F_TOL, "{r:?}");
        let m = molecules::dipoles(&st);
        assert_eq!(m.len(), 1);
        assert_eq!((m[0].formula.as_str(), m[0].atoms.as_slice()), ("H2O", &[0usize, 1, 2][..]));
        assert!(m[0].q.abs() < 1e-12 && m[0].dipole_d > 1.0 && m[0].dipole_d < 3.0, "{m:?}");
        // At the minimum the energy cannot drop by moving one atom a little.
        let e0 = evaluate(&mut st);
        for d in 0..3 {
            st.atoms[ATOM_STRIDE + d] += 0.01;
            assert!(evaluate(&mut st) >= e0 - 1e-9);
            st.atoms[ATOM_STRIDE + d] -= 0.01;
        }
    }

    #[test]
    fn box_scale_scan_point_and_ion_reference() {
        // A perfect rock-salt lattice under fixed ±1 charges: every ion is a
        // centre of inversion, so the scaled crystal is already relaxed.
        let mut out = Vec::new();
        let r = run(&params("nacl_crystal", "coul-ewald"), Opts { box_scale: Some(0.96), max_steps: Some(10) }, &mut out).unwrap();
        assert!(r.converged && !r.charge_failed && r.steps == 0, "{r:?}");
        let s = String::from_utf8(out).unwrap();
        assert!(s.contains("atoms=512 max_steps=10 ") && s.contains("# box box_scale=0.96 width_pm=2165.83"), "{s}");
        assert!(s.contains("# reference e_ion_ref_kj=0.000000 charge_failed=0"), "{s}");
        assert!(run(&params("nacl_crystal", "coul-ewald"), Opts { box_scale: Some(6.0), max_steps: None }, &mut Vec::new()).is_err());
        // QEq fallback (SQE has no Na row): Σ(χq + ½Jq²) of 256 Na⁺ + 256 Cl⁻.
        let (st, _) = build_state(&params("nacl_crystal", "sqe-ewald")).unwrap();
        let (fixed, _) = build_state(&params("nacl_crystal", "baseline")).unwrap();
        assert_eq!(sqe::model_used(&st), "qeq-fallback");
        let ((cn, jn, _), (cc, jc, _)) = (qeq::QEQ_PARAMS[5], qeq::QEQ_PARAMS[9]);
        let want = 256.0 * (cn + 0.5 * jn - cc + 0.5 * jc) * qeq::KJ_PER_EV;
        assert!((ion_reference(&st, &fixed) - want).abs() < 1e-9 * want, "{} vs {want}", ion_reference(&st, &fixed));
        let (eq, _) = build_state(&params("nacl_crystal", "eeqbc-ewald")).unwrap();
        assert_eq!(ion_reference(&eq, &fixed), 0.0);
    }

    #[test]
    fn report_is_deterministic_and_lists_every_atom() {
        let p = params("water_dimer", "sqe-dsf");
        let (mut a, mut b) = (Vec::new(), Vec::new());
        run(&p, Opts::default(), &mut a).unwrap();
        run(&p, Opts::default(), &mut b).unwrap();
        assert_eq!(a, b);
        let s = String::from_utf8(a).unwrap();
        assert!(s.starts_with("# relax scene=water_dimer config=sqe-dsf charge_model=sqe atoms=6"), "{s}");
        assert_eq!(s.lines().filter(|l| l.starts_with("atom\t") && !l.starts_with("atom\ti")).count(), 6);
        assert_eq!(s.lines().filter(|l| l.starts_with("molecule\tH2O\t")).count(), 2);
    }
}
