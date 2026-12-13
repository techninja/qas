//! The Energy ledger (subatomic-expansion task 3.1, design Component 6, D7;
//! Req 13.3, 13.4, 30.9).
//!
//! * Every user Composition_API op, applied directly or drained from the
//!   queue, leaves the ledger sum unchanged: a nucleon op moves
//!   (M_after − M_before)·c² and an electron op ±m_e·c² between rest_mass
//!   and external, and an electron op moves its Ionization_Table dE between
//!   ionization and external.
//! * Over long layer-on runs with conservative forces the sum drifts by at
//!   most `DRIFT_TOL` of the largest |atom_ke| + |pe| of the run, while the
//!   thermostat column moves hundreds of times more; with γ = 0 the
//!   thermostat column is exactly 0.
//! * The ledger starts at the end of the first layer-on frame, a switch-on
//!   resets it, and a layer-off run books nothing and steps as before.
//! * The Composition_API drop counters reach the row.
//!
//! Run: `cargo test --release --features cli --test energy_ledger` (about 25 s).
use wasm_kernel::physics::composition::M_E_U;
use wasm_kernel::physics::composition_api::{self as api, apply_op, tickle, Cause, CompError, Op};
use wasm_kernel::physics::composition_api::{M_N_U, M_P_U, U_C2_KJ_MOL};
use wasm_kernel::physics::ledger::{self, Col, Ledger, LG_ATOM_KE, LG_DRIFT_MAX, LG_PE, LG_SUM, LG_THERMOSTAT};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::load_scene_by_id;

/// Largest ledger drift accepted over a long run, relative to the largest
/// |atom_ke| + |pe| of the run (measured: 6·10⁻⁵ to 4·10⁻⁴, see `drift_run`).
const DRIFT_TOL: f64 = 1e-3;

fn loaded(id: &str, preset: &str, on: bool) -> Box<State> {
    let mut st = Box::new(State::new());
    st.cfg = find_config(preset).expect("preset");
    assert!(load_scene_by_id(&mut st, id), "{id}");
    api::set_layer(&mut st, on);
    st
}

fn bits(v: &[f64]) -> Vec<u64> { v.iter().map(|x| x.to_bits()).collect() }

/// What an op is checked against: the sum, the ledger and External_Work before it.
struct Before { sum: f64, l: Ledger, w: f64 }
impl Before {
    fn of(st: &State) -> Before { Before { sum: ledger::sum_now(st), l: st.ledger, w: st.ext_work } }
}

/// The sum is unchanged, and the columns moved as design Component 6 books `op` with dE `de`.
fn check_op(at: &str, b: &Before, st: &State, op: Op, de: f64) {
    let scale = total_ke(st).abs() + st.pe.abs() + 1.0;
    let sum = ledger::sum_now(st);
    assert!((sum - b.sum).abs() <= 1e-12 * scale, "{at}: sum {} → {sum}", b.sum);
    let l = st.ledger;
    let d = |c: Col| l.col(c) - b.l.col(c);
    let (dz, dn, dne) = op.delta();
    let rest_tol = 1e-15 * l.col(Col::RestMass).abs().max(b.l.col(Col::RestMass).abs()) * 8.0 + 1e-6;
    if dne != 0 {
        let ion_tol = 1e-15 * l.col(Col::Ionization).abs().max(1e3) * 8.0;
        assert!((d(Col::Ionization) - de).abs() <= ion_tol, "{at}: ionization moved {} for dE {de}", d(Col::Ionization));
        let me = dne as f64 * M_E_U * U_C2_KJ_MOL;
        assert!((d(Col::RestMass) - me).abs() <= rest_tol, "{at}: rest_mass moved {} for ±m_e", d(Col::RestMass));
    } else {
        assert_eq!(d(Col::Ionization), 0.0, "{at}: a nucleon op books no ionization");
        let m = if dz != 0 { M_P_U } else { M_N_U };
        let want = de + (dz + dn) as f64 * m * U_C2_KJ_MOL;
        assert!((d(Col::RestMass) - want).abs() <= rest_tol + 1e-4, "{at}: rest_mass moved {}, want {want}",
                d(Col::RestMass));
    }
    let d_ext = l.external(st.ext_work) - b.l.external(b.w);
    let want = d(Col::RestMass) + d(Col::Ionization) + (st.ext_work - b.w);
    assert!((d_ext - want).abs() <= rest_tol * 4.0 + 1e-4, "{at}: external moved {d_ext}, want {want}");
    for c in [Col::ParticleKe, Col::Escaped, Col::Medium] { assert_eq!(d(c), 0.0, "{at}: {c:?}"); }
}

#[test]
fn every_user_op_leaves_the_ledger_sum_unchanged() {
    for id in ["atom_builder", "isotope_ch4", "water_cluster", "nacl_dissolve_3d"] {
        let mut st = loaded(id, "baseline", true);
        for _ in 0..3 { step_frame_inner(&mut st); }
        let mut n = [0usize; 2]; // nucleon, electron
        for s in st.slots.clone() {
            for op in Op::ALL {
                let b = Before::of(&st);
                let Ok(ev) = apply_op(&mut st, s, op, Cause::User) else { continue };
                check_op(&format!("{id} slot {s} {}", op.name()), &b, &st, op, ev.de_kj);
                n[(op.delta().2 != 0) as usize] += 1;
                let b = Before::of(&st);
                if let Ok(back) = apply_op(&mut st, s, op.inverse(), Cause::User) {
                    check_op(&format!("{id} slot {s} {} back", op.name()), &b, &st, op.inverse(), back.de_kj);
                    if op.delta().2 != 0 { assert_eq!(ev.de_kj + back.de_kj, 0.0, "{id}: electron round trip"); }
                }
            }
        }
        assert!(n[0] > 0 && n[1] > 0, "{id}: {n:?}");
        assert!(ledger::sum_now(&st).is_finite(), "{id}");
    }
}

/// The parity op script (`scripts/parity/composition.js`) queued at one
/// boundary: the drain applies seven ops and the sum is unchanged; the
/// ionization column moved by the electron ops' dE.
#[test]
fn queued_ops_leave_the_ledger_sum_unchanged_at_the_drain() {
    let mut st = loaded("atom_builder", "baseline", true);
    for _ in 0..4 { step_frame_inner(&mut st); }
    let s = st.slots.clone();
    let script = [(3, Op::AddP), (0, Op::AddN), (5, Op::AddE), (6, Op::RemoveE), (4, Op::AddP), (1, Op::RemoveE),
                  (0, Op::RemoveN), (2, Op::RemoveP)];
    let queued: Vec<_> = script.iter().map(|&(k, op)| tickle(&mut st, s[k], op)).collect();
    assert_eq!(queued.last(), Some(&Err(CompError::ZBelowOne)));
    let (b, scale) = (Before::of(&st), total_ke(&st).abs() + st.pe.abs() + 1.0);
    api::drain(&mut st);
    assert_eq!((st.n_comp, st.n_pending), (7, 0));
    assert!((ledger::sum_now(&st) - b.sum).abs() <= 1e-12 * scale);
    let ev = api::events(&st);
    let ion: f64 = ev.chunks_exact(api::COMP_EVENT_STRIDE)
        .filter(|e| e[api::CE_Z0] == e[api::CE_Z1] && e[api::CE_N0] == e[api::CE_N1]).map(|e| e[api::CE_DE]).sum();
    assert!((st.ledger.col(Col::Ionization) - b.l.col(Col::Ionization) - ion).abs() < 1e-9);
    assert!(ion != 0.0);
    step_frame_inner(&mut st);
    assert!(ledger::row(&st).is_some_and(|r| r[LG_SUM].is_finite()));
}

struct Drift { drift_max: f64, scale: f64, thermostat: f64 }

/// A layer-on run of `frames` frames: the row every frame, its drift
/// non-decreasing, its sum equal to the displayed columns' sum to rounding,
/// and with γ = 0 a thermostat column of exactly 0.
fn drift_run(id: &str, preset: &str, gamma: Option<f64>, frames: u64) -> Drift {
    let mut st = loaded(id, preset, true);
    if let Some(g) = gamma { set_gamma(&mut st, g); }
    let (mut scale, mut prev) = (0f64, 0f64);
    for _ in 0..frames {
        step_frame_inner(&mut st);
        let r = *ledger::row(&st).expect("a row every layer-on frame");
        scale = scale.max(r[LG_ATOM_KE].abs() + r[LG_PE].abs());
        assert!(r[LG_DRIFT_MAX] >= prev, "{id}: drift_max fell at frame {}", st.frame_count);
        prev = r[LG_DRIFT_MAX];
        let shown = r[0] + r[1] + r[2] + r[3] + r[4] + r[5] + r[6] - r[7] - r[8];
        assert!((shown - r[LG_SUM]).abs() <= 1e-12 * (scale + 1.0), "{id}: {shown} vs {}", r[LG_SUM]);
        if gamma == Some(0.0) { assert_eq!(r[LG_THERMOSTAT].to_bits(), 0f64.to_bits(), "{id}: γ = 0"); }
    }
    let r = ledger::row(&st).unwrap();
    eprintln!("{id} {preset} γ={:?} {frames} frames: drift_max {:.3e} kJ/mol, scale {scale:.1}, rel {:.2e}, thermostat {:.3}",
              gamma, r[LG_DRIFT_MAX], r[LG_DRIFT_MAX] / scale, r[LG_THERMOSTAT]);
    Drift { drift_max: r[LG_DRIFT_MAX], scale, thermostat: r[LG_THERMOSTAT] }
}

/// Long layer-on runs: argon_liquid under `g15-lj` (the LJ force with the
/// sign of its energy) heats from 4 % of its bath under the scene thermostat,
/// so the thermostat column carries the heat and the sum stays within
/// `DRIFT_TOL`; the same scene at γ = 0, water_cluster under `baseline`, and
/// atom_builder at γ = 0 (NVE) drift within it too.
#[test]
fn the_ledger_drift_stays_within_tolerance_over_long_runs() {
    let heat = drift_run("argon_liquid", "g15-lj", None, 2000);
    assert!(heat.drift_max <= DRIFT_TOL * heat.scale, "argon: {:.3e} of {}", heat.drift_max, heat.scale);
    assert!(heat.thermostat.abs() >= 100.0 * heat.drift_max, "argon: the thermostat column {}", heat.thermostat);
    for (id, preset, g, frames) in [("argon_liquid", "g15-lj", Some(0.0), 1500), ("water_cluster", "baseline", None, 1000),
                                    ("atom_builder", "baseline", Some(0.0), 3000)] {
        let d = drift_run(id, preset, g, frames);
        assert!(d.drift_max <= DRIFT_TOL * d.scale, "{id}: {:.3e} of {}", d.drift_max, d.scale);
    }
}

#[test]
fn the_ledger_starts_at_the_first_layer_on_frame_and_a_switch_on_resets_it() {
    let mut st = loaded("water_cluster", "baseline", false);
    step_frame_inner(&mut st);
    assert!(ledger::row(&st).is_none() && st.ledger == Ledger::default());
    api::set_layer(&mut st, true);
    assert!(ledger::row(&st).is_none(), "no row before the first layer-on frame");
    step_frame_inner(&mut st);
    let r = *ledger::row(&st).unwrap();
    assert_eq!((r[LG_DRIFT_MAX], r[LG_THERMOSTAT], r[LG_SUM]), (0.0, 0.0, st.ledger.sum0));
    for _ in 0..5 { step_frame_inner(&mut st); }
    assert!(st.ledger.thermostat != 0.0, "γ 0.3 exchanges energy");
    api::set_layer(&mut st, false);
    let frozen = st.ledger;
    assert!(ledger::row(&st).is_none());
    for _ in 0..3 { step_frame_inner(&mut st); }
    assert_eq!(st.ledger, frozen, "nothing is booked while off");
    api::set_layer(&mut st, true);
    assert_eq!(st.ledger, Ledger::default(), "switch-on resets");
    step_frame_inner(&mut st);
    assert_eq!(ledger::row(&st).unwrap()[LG_THERMOSTAT], 0.0);
}

/// The ledger reads the atoms and never writes them: a layer-on run with no
/// op steps bit for bit as the layer-off run, which books nothing.
#[test]
fn a_layer_off_run_books_nothing_and_the_ledger_changes_no_trajectory() {
    for id in ["water_cluster", "atom_builder", "nacl_dissolve_3d"] {
        let (mut off, mut on) = (loaded(id, "baseline", false), loaded(id, "baseline", true));
        for _ in 0..60 {
            step_frame_inner(&mut off);
            step_frame_inner(&mut on);
            assert_eq!(bits(&off.atoms), bits(&on.atoms), "{id} frame {}", on.frame_count);
            assert_eq!(bits(&off.obs), bits(&on.obs), "{id} frame {}", on.frame_count);
        }
        assert!(off.ledger == Ledger::default() && ledger::row(&off).is_none(), "{id}");
        assert!(ledger::row(&on).is_some(), "{id}");
    }
}

/// Composition_Event overflow, a full queue and a stale op show in the row;
/// the Phase B counters are 0.
#[test]
fn the_overflow_counters_reach_the_row() {
    let mut st = loaded("atom_builder", "baseline", true);
    step_frame_inner(&mut st);
    let (h, na) = (st.slots[2], st.slots[5]);
    // A stale op: −e queued on ¹H, then its electron taken directly (and a
    // +n), so the queued −e finds none. (Until task 3.19 a queued +n made
    // stale by ¹H → ³H did this; ⁴H is accepted now.)
    tickle(&mut st, h, Op::RemoveE).unwrap();
    for op in [Op::RemoveE, Op::AddN] { apply_op(&mut st, h, op, Cause::User).unwrap(); }
    // With the two H ops, 130 events in one frame: 2 past MAX_COMP_EVENTS.
    for k in 0..128 { apply_op(&mut st, na, if k % 2 == 0 { Op::AddE } else { Op::RemoveE }, Cause::User).unwrap(); }
    // 63 more queued ops fill the queue; the 64th is refused.
    for k in 0..64 {
        let r = tickle(&mut st, na, if k % 2 == 0 { Op::AddE } else { Op::RemoveE });
        assert_eq!(r.is_ok(), k < 63, "op {k}: {r:?}");
    }
    step_frame_inner(&mut st);
    let r = ledger::row(&st).unwrap();
    assert_eq!(r[ledger::LG_COMP_OVERFLOW..], [2.0, 1.0, 1.0, 0.0, 0.0, 0.0, 0.0]);
    assert_eq!(ledger::LEDGER_NAMES[ledger::LG_COMP_OVERFLOW..],
               ["comp_overflow", "queue_full", "stale", "decay_overflow", "particle_overflow", "track_overflow",
                "ray_overflow"]);
}
