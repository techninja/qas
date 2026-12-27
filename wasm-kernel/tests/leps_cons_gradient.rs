//! Task 5.35 (G38): the old 3D-LEPS block split (`LepsBlock::Diag`) and the
//! conservative `leps-cons` term (`physics/leps_cons.rs`) on small bent
//! clusters. Each check compares a config with `off` (the same config with
//! the old block removed and no new term), so the residual of the other
//! `baseline` terms cancels: ΔF = F(cfg) − F(off) against −∇ΔE by central
//! differences (h = 1e-4 pm, every atom and axis).
//!
//! Run: `cargo test --release --features cli --test leps_cons_gradient`
use wasm_kernel::physics::{accumulate_forces, find_config, KernelConfig, LepsBlock, State, ATOM_STRIDE};
use wasm_kernel::scenes::{load_scene_def, Geometry, Ignition, SceneDef, A};
const EL_H: usize = 0;
const EL_O: usize = 3;
const EL_F: usize = 4;
const EL_CL: usize = 9;
const C: f64 = 1000.0;
type Atoms = Vec<(usize, [f64; 3])>;

fn mass(el: usize) -> f64 {
    match el { EL_O => 15.999, EL_F => 18.998, EL_CL => 35.45, _ => 1.008 }
}
fn build(atoms: &[(usize, [f64; 3])], cfg: &'static KernelConfig) -> State {
    let a: Vec<A> = atoms.iter().map(|&(el, p)| A { x: C + p[0], y: C + p[1], z: C + p[2], mass: mass(el), charge: 0.0, el }).collect();
    let def: &'static SceneDef = Box::leak(Box::new(SceneDef {
        id: "leps_cons_test", bath_temp: 0.0, gamma: 0.0, morse_scale: 1.0,
        width_pm: 2.0 * C, height_pm: 2.0 * C, depth_pm: 2.0 * C, pad_pm: 0.0, k_iso: 0.0, subatomic: false,
        ignition: Ignition::None,
        geometry: Geometry::Explicit { atoms: Box::leak(a.into_boxed_slice()), bonds: &[], angles: &[] },
    }));
    let mut st = State::new();
    st.cfg = cfg;
    load_scene_def(&mut st, def);
    st.cfg = cfg;
    st.n_angles = 0;
    st.pe_on = true;
    st
}
fn eval(st: &mut State) -> (f64, Vec<f64>) {
    for &i in &st.slots.clone() { for k in 6..9 { st.atoms[i * ATOM_STRIDE + k] = 0.0; } }
    accumulate_forces(st);
    let f = st.slots.iter().flat_map(|&i| (6..9).map(move |k| i * ATOM_STRIDE + k)).map(|q| st.atoms[q]).collect();
    (st.pe, f)
}
/// Energy, force and −∇E (central differences) of `atoms` under `cfg`.
fn force_fd(atoms: &[(usize, [f64; 3])], cfg: &'static KernelConfig) -> (f64, Vec<f64>, Vec<f64>) {
    let mut st = build(atoms, cfg);
    let (e, f) = eval(&mut st);
    let h = 1e-4;
    let mut g = Vec::new();
    for &slot in &st.slots.clone() {
        for x in 0..3 {
            let idx = slot * ATOM_STRIDE + x;
            let x0 = st.atoms[idx];
            st.atoms[idx] = x0 + h; let ep = eval(&mut st).0;
            st.atoms[idx] = x0 - h; let em = eval(&mut st).0;
            st.atoms[idx] = x0;
            g.push(-(ep - em) / (2.0 * h));
        }
    }
    (e, f, g)
}
fn with_block(base: &'static KernelConfig, b: LepsBlock) -> &'static KernelConfig {
    Box::leak(Box::new(KernelConfig { leps_block: b, ..*base }))
}
const OFF: LepsBlock = LepsBlock::Diag { grad: false, nc_ab: false, nc_bc: false };
/// (|ΔE|, largest |ΔF − (−∇ΔE)|, largest |−∇ΔE|) of `cfg` against `off`.
fn diff(atoms: &[(usize, [f64; 3])], cfg: &'static KernelConfig, off: &'static KernelConfig) -> (f64, f64, f64) {
    let (ec, fc, gc) = force_fd(atoms, cfg);
    let (eo, fo, go) = force_fd(atoms, off);
    let (mut worst, mut big) = (0.0f64, 0.0f64);
    for k in 0..fc.len() {
        let (df, dg) = (fc[k] - fo[k], gc[k] - go[k]);
        worst = worst.max((df - dg).abs() / (1.0 + dg.abs()));
        big = big.max(dg.abs());
    }
    ((ec - eo).abs(), worst, big)
}
/// Bent reactive triples of the `leps-cons` table, with spectators whose
/// bonds put the free-valence gates inside their switch windows.
fn cons_clusters() -> Vec<Atoms> {
    vec![
        // H + H₂ (H–H–H, K > 0).
        vec![(EL_H, [0.0, 0.0, 0.0]), (EL_H, [95.0, 10.0, 0.0]), (EL_H, [170.0, 60.0, 8.0])],
        // OH (stretched O–H: f_O inside the bump window) + H₂.
        vec![(EL_O, [0.0, 0.0, 0.0]), (EL_H, [-40.0, 125.0, 0.0]), (EL_H, [118.0, 10.0, 3.0]), (EL_H, [205.0, 45.0, -6.0])],
        // Cl + H₂ with an H near Cl (partial Cl–H outside the triple).
        vec![(EL_CL, [0.0, 0.0, 0.0]), (EL_H, [150.0, 12.0, 0.0]), (EL_H, [240.0, 40.0, 5.0]), (EL_H, [-60.0, 185.0, 0.0])],
        // H + Cl₂ (H–Cl–Cl), bent.
        vec![(EL_H, [0.0, 0.0, 0.0]), (EL_CL, [175.0, 20.0, 0.0]), (EL_CL, [370.0, 80.0, 10.0])],
        // F + H₂ and H + F₂.
        vec![(EL_F, [0.0, 0.0, 0.0]), (EL_H, [125.0, 8.0, 0.0]), (EL_H, [205.0, 40.0, 4.0])],
        vec![(EL_H, [0.0, 0.0, 0.0]), (EL_F, [135.0, 15.0, 0.0]), (EL_F, [280.0, 50.0, 6.0])],
    ]
}

#[test]
fn leps_cons_force_change_is_neg_gradient_of_its_energy() {
    let cons = find_config("leps-cons").unwrap();
    let off = with_block(cons, OFF);
    for (k, c) in cons_clusters().iter().enumerate() {
        let (de, worst, big) = diff(c, cons, off);
        assert!(de > 1e-3 && big > 1e-3, "cluster {k}: the term is not active (|ΔE| {de}, |∇ΔE| {big})");
        assert!(worst < 1e-6, "cluster {k}: |ΔF + ∇ΔE|/(1 + |∇ΔE|) {worst}");
    }
}

/// A bare O + H₂ (O–H–H with f_O = 2, the `o_h2` reactant side) is outside
/// the end-atom gate: `leps-cons` equals `off` bit for bit.
#[test]
fn leps_cons_is_off_for_a_bare_o_atom() {
    let cons = find_config("leps-cons").unwrap();
    let off = with_block(cons, OFF);
    let c = vec![(EL_O, [0.0, 0.0, 0.0]), (EL_H, [118.0, 15.0, 0.0]), (EL_H, [194.0, 20.0, 5.0])];
    let (a, b) = (eval(&mut build(&c, cons)), eval(&mut build(&c, off)));
    assert_eq!(a.0.to_bits(), b.0.to_bits());
    assert_eq!(a.1, b.1);
}

/// Free H (or O) near H₂ inside the old block's cutoff (A free, B–C above BO_ON).
fn old_clusters() -> Vec<Atoms> {
    vec![
        vec![(EL_H, [0.0, 0.0, 0.0]), (EL_H, [150.0, 20.0, 0.0]), (EL_H, [222.0, 35.0, 6.0])],
        vec![(EL_O, [0.0, 0.0, 0.0]), (EL_H, [168.0, 10.0, 0.0]), (EL_H, [240.0, 30.0, 4.0])],
        vec![(EL_H, [0.0, 0.0, 0.0]), (EL_H, [160.0, 5.0, 0.0]), (EL_H, [232.0, -15.0, 3.0])],
    ]
}

/// The `Diag` split reproduces the old block: all three parts on give the
/// `baseline` force within 1e-9·(1 + |F|) and its PE to 1e-9; `grad` alone
/// is the exact −∇E of the old energy; the old force is not (|ΔF + ∇ΔE| >
/// 0.1·(1 + |∇ΔE|) on every cluster).
#[test]
fn diag_split_reproduces_the_old_block_and_grad_is_exact() {
    let base = find_config("baseline").unwrap();
    let off = with_block(base, OFF);
    let all = with_block(base, LepsBlock::Diag { grad: true, nc_ab: true, nc_bc: true });
    let grad = with_block(base, LepsBlock::Diag { grad: true, nc_ab: false, nc_bc: false });
    for (k, c) in old_clusters().iter().enumerate() {
        let (el, fl) = eval(&mut build(c, base));
        let (ea, fa) = eval(&mut build(c, all));
        assert!((el - ea).abs() < 1e-9, "cluster {k}: PE {el} vs {ea}");
        for q in 0..fl.len() { assert!((fl[q] - fa[q]).abs() < 1e-9 * (1.0 + fl[q].abs()), "cluster {k} q{q}: {} vs {}", fl[q], fa[q]); }
        let (de, worst, _) = diff(c, grad, off);
        assert!(de > 1e-3, "cluster {k}: old block not active");
        assert!(worst < 1e-6, "cluster {k}: grad |ΔF + ∇ΔE| {worst}");
        let (_, worst_old, _) = diff(c, base, off);
        assert!(worst_old > 0.1, "cluster {k}: old block residual {worst_old}");
    }
}
