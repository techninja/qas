//! `--bench`: time each `step_frame` of a single run (Req 17.1).
//!
//! The bench run builds its `State` with `single::build_state`, so `--config`,
//! `--seed`, `--bath`, `--gamma`, `--morse`, `--align`, `--spark`/`--spark-at`
//! and `--photon` apply as in a normal run. It prints no frame table and no
//! summary: stdout gets exactly one line, `bench mean_ms=<f> p95_ms=<f>`, so
//! the timed loop does no formatting or I/O and the line is easy to parse (T22).

use super::single::{build_state, RunParams};
use std::io::Write;
use std::time::Instant;
use wasm_kernel::physics::{inject_energy, step_frame_inner};

/// Run `p.frames` frames and return the wall-clock milliseconds of each
/// `step_frame_inner` call. Ignition, if requested, happens outside the timed
/// region.
pub fn time_frames(p: &RunParams) -> Result<Vec<f64>, String> {
    let (mut st, scene) = build_state(p)?;
    let (default_frame, mut mode, el_a, el_b, mut energy_kj) = scene.ignition();
    if let Some(e) = p.photon { mode = 0; energy_kj = e; }
    if p.legacy_spark && p.spark.is_none() {
        for _ in 0..default_frame { step_frame_inner(&mut st); }
        inject_energy(&mut st, mode, el_a, el_b, energy_kj);
    }
    // Preallocated: the timed loop never allocates.
    let mut samples = Vec::with_capacity(p.frames as usize);
    for k in 0..p.frames {
        if p.spark == Some(k) { inject_energy(&mut st, mode, el_a, el_b, energy_kj); }
        let t0 = Instant::now();
        step_frame_inner(&mut st);
        samples.push(t0.elapsed().as_secs_f64() * 1e3);
    }
    Ok(samples)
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

/// Run the bench and write the bench line to `out`.
pub fn run(p: &RunParams, out: &mut dyn Write) -> Result<(), String> {
    let mut samples = time_frames(p)?;
    let (mean, p95) = stats(&mut samples);
    writeln!(out, "{}", format_line(mean, p95)).map_err(|e| format!("write failed: {e}"))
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
    fn run_prints_one_parsable_line() {
        let a = super::super::args::parse(&["water_cluster", "5", "--bench"]).unwrap();
        let p = RunParams::from_args(&a);
        assert_eq!(time_frames(&p).unwrap().len(), 5);
        let mut out = Vec::new();
        run(&p, &mut out).unwrap();
        let s = String::from_utf8(out).unwrap();
        assert_eq!(s.lines().count(), 1);
        let rest = s.trim_end().strip_prefix("bench mean_ms=").unwrap();
        let (mean, p95) = rest.split_once(" p95_ms=").unwrap();
        let (mean, p95): (f64, f64) = (mean.parse().unwrap(), p95.parse().unwrap());
        assert!(mean >= 0.0 && p95 >= 0.0);
    }
}
