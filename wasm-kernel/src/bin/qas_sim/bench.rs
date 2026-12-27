//! `--bench`: time each `step_frame` of a single run (Req 17.1) and the
//! share of the Charge_Model and the Electrostatics_Solver in it (Req 26.2).
//!
//! The bench run builds its `State` with `single::build_state`, so `--config`,
//! `--seed`, `--bath`, `--gamma`, `--morse`, `--align`, `--spark`/`--spark-at`
//! and `--photon` apply as in a normal run. It prints no frame table and no
//! summary: stdout gets exactly two lines, so the timed loop does no
//! formatting or I/O and the lines are easy to parse (T22, T48):
//!
//! ```text
//! bench mean_ms=<f> p95_ms=<f>
//! bench_phases charge_frac=<f> elec_frac=<f> rest_frac=<f> cg_iters=<f> adj_iters=<f> solves=<n> adj_solves=<n>
//! ```
//!
//! Phase timing: the kernel marks its Charge_Model and Electrostatics_Solver
//! spans (`physics::phase`, no clock in the kernel); this file installs the
//! hook that reads `Instant` (monotonic) at each phase change, on this thread
//! only, for the timed loop only. The fractions are phase time over the sum
//! of the frame times. `cg_iters` and `adj_iters` are the mean Charge_Model
//! CG iterations per solve and EEQBC adjoint iterations per adjoint solve
//! over the timed frames (0 without solves). The marks change no state, so a
//! bench run steps the same trajectory as a normal run.

use super::single::{build_state, RunParams};
use std::cell::Cell;
use std::io::Write;
use std::time::Instant;
use wasm_kernel::physics::phase::{self, Phase, N_PHASES};
use wasm_kernel::physics::step_frame_inner;

thread_local! {
    /// Start of the current phase interval.
    static LAST: Cell<Option<Instant>> = const { Cell::new(None) };
    /// Milliseconds per phase (index `Phase as usize`).
    static ACC: Cell<[f64; N_PHASES]> = const { Cell::new([0.0; N_PHASES]) };
}

/// Phase hook: add the interval that just ended to phase `ended`.
fn on_phase_end(ended: Phase) {
    let now = Instant::now();
    if let Some(l) = LAST.with(|c| c.replace(Some(now))) {
        ACC.with(|a| { let mut v = a.get(); v[ended as usize] += (now - l).as_secs_f64() * 1e3; a.set(v); });
    }
}

/// Result of a bench run.
#[derive(Debug, Clone)]
pub struct BenchRun {
    /// Wall-clock ms of each timed `step_frame_inner` call.
    pub samples: Vec<f64>,
    /// ms per phase summed over the timed frames (index `Phase as usize`).
    pub phase_ms: [f64; N_PHASES],
    /// Charge_Model solves and their CG iterations in the timed frames.
    pub solves: u64,
    pub iters: u64,
    /// EEQBC adjoint solves and their CG iterations in the timed frames.
    pub adj_solves: u64,
    pub adj_iters: u64,
}

/// Run `p.frames` frames and time each `step_frame_inner` call and its
/// phases. Ignition, if requested, happens outside the timed region.
pub fn time_frames(p: &RunParams) -> Result<BenchRun, String> {
    let (mut st, scene) = build_state(p)?;
    let default_frame = scene.ignition().0;
    if p.legacy_spark && p.spark.is_none() {
        for _ in 0..default_frame { step_frame_inner(&mut st); }
        scene.fire(&mut st, p.photon);
    }
    let q0 = (st.qeq.solves, st.qeq.iters_total, st.qeq.adj_solves, st.qeq.adj_iters_total);
    // Preallocated: the timed loop never allocates.
    let mut samples = Vec::with_capacity(p.frames as usize);
    ACC.with(|a| a.set([0.0; N_PHASES]));
    phase::set_hook(Some(on_phase_end));
    for k in 0..p.frames {
        if p.spark == Some(k) { scene.fire(&mut st, p.photon); }
        let t0 = Instant::now();
        LAST.with(|c| c.set(Some(t0)));
        step_frame_inner(&mut st);
        // Close the frame's last interval (the phase is `Rest` here); its end
        // is the frame's end, so the phases add up to the frame time.
        on_phase_end(phase::current());
        let t1 = LAST.with(Cell::get).unwrap_or(t0);
        samples.push((t1 - t0).as_secs_f64() * 1e3);
    }
    phase::set_hook(None);
    LAST.with(|c| c.set(None));
    Ok(BenchRun {
        samples,
        phase_ms: ACC.with(Cell::get),
        solves: st.qeq.solves - q0.0,
        iters: st.qeq.iters_total - q0.1,
        adj_solves: st.qeq.adj_solves - q0.2,
        adj_iters: st.qeq.adj_iters_total - q0.3,
    })
}

/// `(mean, p95)` of `samples` in the samples' unit. p95 is the nearest-rank
/// percentile: the value at 1-based rank `ceil(0.95 * n)` of the sorted
/// samples. Both are 0 for no samples. Sorts `samples` in place.
pub fn stats(samples: &mut [f64]) -> (f64, f64) {
    let n = samples.len();
    if n == 0 { return (0.0, 0.0); }
    let mean = samples.iter().sum::<f64>() / n as f64;
    samples.sort_by(f64::total_cmp);
    let rank = ((0.95 * n as f64).ceil() as usize).clamp(1, n);
    (mean, samples[rank - 1])
}

/// The bench line, with 3 decimals: `bench mean_ms=<f> p95_ms=<f>`.
pub fn format_line(mean_ms: f64, p95_ms: f64) -> String {
    format!("bench mean_ms={mean_ms:.3} p95_ms={p95_ms:.3}")
}

/// `a / b`, 0 when `b` is 0.
fn ratio(a: f64, b: f64) -> f64 { if b > 0.0 { a / b } else { 0.0 } }

/// The phase line of `r` (fractions with 4 decimals, iterations with 2).
pub fn format_phases(r: &BenchRun) -> String {
    let total: f64 = r.samples.iter().sum();
    let f = |ph: Phase| ratio(r.phase_ms[ph as usize], total);
    format!(
        "bench_phases charge_frac={:.4} elec_frac={:.4} rest_frac={:.4} cg_iters={:.2} adj_iters={:.2} solves={} adj_solves={}",
        f(Phase::Charge), f(Phase::Elec), f(Phase::Rest),
        ratio(r.iters as f64, r.solves as f64), ratio(r.adj_iters as f64, r.adj_solves as f64),
        r.solves, r.adj_solves,
    )
}

/// Run the bench and write the bench and phase lines to `out`.
pub fn run(p: &RunParams, out: &mut dyn Write) -> Result<(), String> {
    let mut r = time_frames(p)?;
    let line2 = format_phases(&r);
    let (mean, p95) = stats(&mut r.samples);
    let w = |e: std::io::Error| format!("write failed: {e}");
    writeln!(out, "{}", format_line(mean, p95)).map_err(w)?;
    writeln!(out, "{line2}").map_err(w)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn format_line_has_exact_shape() {
        assert_eq!(format_line(1.23456, 4.0), "bench mean_ms=1.235 p95_ms=4.000");
        assert_eq!(format_line(0.0, 0.0), "bench mean_ms=0.000 p95_ms=0.000");
    }

    #[test]
    fn stats_mean_and_nearest_rank_p95() {
        // 1..=20: mean 10.5; rank ceil(19.0) = 19 → 19.
        let mut v: Vec<f64> = (1..=20).rev().map(f64::from).collect();
        assert_eq!(stats(&mut v), (10.5, 19.0));
        // n = 10: rank ceil(9.5) = 10 → max.
        let mut w: Vec<f64> = (1..=10).map(f64::from).collect();
        assert_eq!(stats(&mut w).1, 10.0);
        assert_eq!(stats(&mut [7.0]), (7.0, 7.0));
        assert_eq!(stats(&mut []), (0.0, 0.0));
    }

    #[test]
    fn format_phases_has_exact_shape() {
        let r = BenchRun { samples: vec![2.0, 2.0], phase_ms: [1.0, 2.0, 1.0], solves: 4, iters: 10,
                           adj_solves: 0, adj_iters: 0 };
        assert_eq!(format_phases(&r),
                   "bench_phases charge_frac=0.5000 elec_frac=0.2500 rest_frac=0.2500 cg_iters=2.50 adj_iters=0.00 solves=4 adj_solves=0");
    }

    #[test]
    fn run_prints_two_parsable_lines() {
        let a = super::super::args::parse(&["water_cluster", "5", "--bench"]).unwrap();
        let p = RunParams::from_args(&a);
        assert_eq!(time_frames(&p).unwrap().samples.len(), 5);
        let mut out = Vec::new();
        run(&p, &mut out).unwrap();
        let s = String::from_utf8(out).unwrap();
        let lines: Vec<&str> = s.lines().collect();
        assert_eq!(lines.len(), 2);
        let rest = lines[0].strip_prefix("bench mean_ms=").unwrap();
        let (mean, p95) = rest.split_once(" p95_ms=").unwrap();
        let (mean, p95): (f64, f64) = (mean.parse().unwrap(), p95.parse().unwrap());
        assert!(mean >= 0.0 && p95 >= 0.0);
        assert!(lines[1].starts_with("bench_phases charge_frac="));
    }

    /// Phase fractions sum to ≤ 1 and the Charge_Model share is > 0 under a
    /// Charge_Model preset; the timed trajectory equals an untimed one.
    #[test]
    fn phases_under_sqe_dsf_and_trajectory_unchanged() {
        let a = super::super::args::parse(&["water_cluster", "6", "--bench", "--config", "sqe-dsf"]).unwrap();
        let p = RunParams::from_args(&a);
        let r = time_frames(&p).unwrap();
        let total: f64 = r.samples.iter().sum();
        let sum: f64 = r.phase_ms.iter().sum();
        assert!((sum - total).abs() <= 1e-6 * total + 1e-9, "{sum} vs {total}");
        assert!(r.phase_ms[Phase::Charge as usize] > 0.0 && r.solves > 0 && r.iters > 0);
        assert!(r.phase_ms[Phase::Elec as usize] > 0.0);
        // Same run without the hook: identical atoms.
        let (mut s1, _) = build_state(&p).unwrap();
        let (mut s2, _) = build_state(&p).unwrap();
        phase::set_hook(Some(on_phase_end));
        for _ in 0..6 { step_frame_inner(&mut s1); }
        phase::set_hook(None);
        for _ in 0..6 { step_frame_inner(&mut s2); }
        assert!(s1.atoms.iter().zip(&s2.atoms).all(|(x, y)| x.to_bits() == y.to_bits()));
    }
}
