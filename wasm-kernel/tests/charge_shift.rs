//! A composition charge change reaches the forces under a fixed-charge
//! preset (subatomic-expansion task 3.2; the checkpoint 37 finding; design
//! Component 2 "As built (task 3.2)").
//!
//! Before the fix, a −e or +e on atom_builder's Na⁺ or Cl⁻ under `baseline`
//! gave the run without the op (state hash `2baf46c669abb836` at frame
//! 200): the two ions are bonded, their pair is a 1-2 pair whose Coulomb term
//! the force loop excludes, and every other atom is neutral. Only the DSF
//! self energy moved the PE. `charge_shift` now counts the Coulomb of the
//! charge an op or a decay added across the excluded pairs.
//!
//! Run: `cargo test --release --features cli --test charge_shift`
use wasm_kernel::physics::composition_api::{apply_op, tickle, Cause, Op};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{find_scene, load_scene_def};

const NA: usize = 5;
const CL: usize = 6;

fn builder(cfg: &str) -> Box<State> {
    let mut st = Box::new(State::new());
    st.cfg = find_config(cfg).unwrap();
    load_scene_def(&mut st, find_scene("atom_builder").unwrap());
    assert!(st.subatomic && st.el_idx[NA] == 5 && st.el_idx[CL] == 9);
    st
}

/// FNV-1a 64 over positions, velocities, then element ids (`single.rs::state_hash`).
fn state_hash(st: &State) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    let mut eat = |bytes: [u8; 8]| for b in bytes { h ^= b as u64; h = h.wrapping_mul(0x0000_0100_0000_01b3); };
    for off in [0usize, 3] {
        for &i in &st.slots { for d in 0..3 { eat(st.atoms[i * ATOM_STRIDE + off + d].to_le_bytes()); } }
    }
    for &i in &st.slots { eat((st.el_idx[i] as u64).to_le_bytes()); }
    h
}

/// atom_builder under `cfg` for 200 frames, `op` on `slot` queued after frame 1 (the CLI `--tickle 1:slot:op`).
fn run(cfg: &str, op: Option<(usize, Op)>) -> u64 {
    let mut st = builder(cfg);
    for f in 0..200 {
        if f == 1 { if let Some((s, o)) = op { tickle(&mut st, s, o).unwrap(); } }
        step_frame_inner(&mut st);
    }
    state_hash(&st)
}

/// The force on Na along Na → Cl (positive: attraction) at the current positions.
fn pull(st: &mut State) -> f64 {
    for &i in &st.slots.clone() { for d in 6..9 { st.atoms[i * ATOM_STRIDE + d] = 0.0; } }
    accumulate_forces(st);
    let (a, b) = (NA * ATOM_STRIDE, CL * ATOM_STRIDE);
    let d: Vec<f64> = (0..3).map(|k| st.atoms[b + k] - st.atoms[a + k]).collect();
    let r = (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt();
    (0..3).map(|k| st.atoms[a + 6 + k] * d[k] / r).sum()
}

#[test]
fn electron_ops_on_the_ion_pair_change_the_baseline_run() {
    let plain = run("baseline", None);
    assert_eq!(plain, 0x2baf_46c6_69ab_b836, "the run without an op keeps its checkpoint 37 hash");
    let na2 = run("baseline", Some((NA, Op::RemoveE)));
    assert_ne!(na2, plain, "Na⁺ − e (Na²⁺) moves the ions");
    assert_ne!(run("baseline", Some((NA, Op::AddE))), plain, "Na⁺ + e (Na)");
    assert_ne!(run("baseline", Some((CL, Op::RemoveE))), plain, "Cl⁻ − e (Cl)");
    assert_ne!(run("legacy-40a8639", Some((NA, Op::RemoveE))), run("legacy-40a8639", None), "the softened Coulomb term too");
}

#[test]
fn sodium_two_plus_attracts_chloride_more_strongly() {
    let mut st = builder("baseline");
    let base = pull(&mut st);
    apply_op(&mut st, NA, Op::RemoveE, Cause::User).unwrap();
    assert_eq!((st.atoms[NA * ATOM_STRIDE + 10], st.comp.shift[NA], st.comp.n_shifted), (2.0, 1, 1));
    let na2 = pull(&mut st);
    // The extra pull is the DSF force of one unit charge pair at the bond length.
    let r = {
        let d: Vec<f64> = (0..3).map(|k| st.atoms[CL * ATOM_STRIDE + k] - st.atoms[NA * ATOM_STRIDE + k]).collect();
        (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt()
    };
    let k = wasm_kernel::physics::elec::Kernel::dsf(0.0025, 800.0);
    let (fo, _) = k.pair(r, r * r, -1.0, 1.0, 0.0);
    assert!(na2 > base, "Na²⁺ pull {na2} vs Na⁺ {base} kJ/mol/pm");
    assert!(((na2 - base) - (-(fo * r))).abs() < 1e-9 * (1.0 + base.abs()), "Δ {} vs {}", na2 - base, -(fo * r));
    // Na⁺ + e: the bond's ionic attraction is taken away.
    let mut st = builder("baseline");
    apply_op(&mut st, NA, Op::AddE, Cause::User).unwrap();
    assert!(pull(&mut st) < base);
    // A short run: Na²⁺ holds Cl⁻ closer than Na⁺ does.
    let mean_r = |op: Option<Op>| {
        let mut st = builder("baseline");
        if let Some(o) = op { apply_op(&mut st, NA, o, Cause::User).unwrap(); }
        let mut sum = 0.0;
        for _ in 0..200 {
            step_frame_inner(&mut st);
            let d: Vec<f64> = (0..3).map(|k| st.atoms[CL * ATOM_STRIDE + k] - st.atoms[NA * ATOM_STRIDE + k]).collect();
            sum += (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt();
        }
        sum / 200.0
    };
    let (r1, r2) = (mean_r(None), mean_r(Some(Op::RemoveE)));
    assert!(r2 < r1 - 1.0, "mean Na–Cl distance: Na²⁺ {r2} pm vs Na⁺ {r1} pm");
}

#[test]
fn the_shift_resets_with_the_element_and_charge_models_need_none() {
    let mut st = builder("baseline");
    apply_op(&mut st, NA, Op::RemoveE, Cause::User).unwrap();
    apply_op(&mut st, NA, Op::AddE, Cause::User).unwrap();
    assert_eq!((st.comp.shift[NA], st.comp.n_shifted), (0, 0), "a round trip leaves no shift");
    apply_op(&mut st, NA, Op::RemoveE, Cause::User).unwrap();
    apply_op(&mut st, NA, Op::AddP, Cause::User).unwrap();
    assert_eq!((st.el_idx[NA], st.comp.shift[NA], st.comp.n_shifted), (6, 0, 0), "Mg: a new element starts at 0");
    // Under a Charge_Model every pair counts (D8) and `formal` carries the op:
    // the correction is not applied, and the op changes the run anyway.
    let mut st = builder("qeq-dsf");
    let base = pull(&mut st);
    apply_op(&mut st, NA, Op::RemoveE, Cause::User).unwrap();
    assert!(st.comp.n_shifted == 1 && st.formal.iter().map(|&f| f as i32).sum::<i32>() == 1);
    assert!(pull(&mut st) > base);
}
