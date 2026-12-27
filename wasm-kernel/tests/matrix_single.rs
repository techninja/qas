//! Property 42: A single-cell matrix equals the equivalent single run.
//!
//! **Validates: Requirements 22.5, 22.16**
//!
//! For a random scene, preset, seed, bath, γ, Morse scale, spark frame,
//! photon energy, and frame count, the one-cell Matrix_Sweep's `output`
//! detail and `state_hash` equal the stdout, stderr, and `--state-hash`
//! value of `qas_sim <scene> <frames>` run with the equivalent flags and
//! `--no-timing`. The matrix cell does not request the `state_hash` output,
//! so its captured stderr is the single run's stderr without the final
//! `HASH\t<hex>` line. Omitted axes take scene defaults, matching a single
//! run without the flag.
//!
//! Run: `cargo test --release --features cli --test matrix_single`
#![cfg(feature = "cli")]
#[path = "../src/bin/qas_sim/matrix/spec.rs"]
#[allow(dead_code)]
mod spec;
#[path = "../src/bin/qas_sim/matrix/row.rs"]
#[allow(dead_code)]
mod row;
use proptest::prelude::*;
use row::Row;
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering};

const BIN: &str = env!("CARGO_BIN_EXE_qas_sim");
const PRESETS: [&str; 2] = ["baseline", "legacy-40a8639"];

fn scenes() -> Vec<String> {
    let out = Command::new(BIN).arg("--list-scenes").output().expect("run qas_sim --list-scenes");
    assert!(out.status.success());
    serde_json::from_slice(&out.stdout).expect("scene list is JSON")
}

#[derive(Debug, Clone)]
struct Case {
    scene: String,
    preset: &'static str,
    seed: Option<u64>,
    bath: Option<String>,
    gamma: Option<String>,
    morse: Option<String>,
    spark: Option<u64>,
    photon: Option<String>,
    frames: u64,
}

/// Values are generated as decimal strings so both runs parse the same text.
fn num(lo: u32, hi: u32, scale: f64) -> impl Strategy<Value = String> {
    (lo..=hi).prop_map(move |n| format!("{}", n as f64 * scale))
}

fn case(scenes: Vec<String>) -> impl Strategy<Value = Case> {
    (
        prop::sample::select(scenes),
        prop::sample::select(PRESETS.to_vec()),
        prop::option::of(0u64..1000),
        prop::option::of(num(100, 800, 1.0)),      // bath, K
        prop::option::of(num(0, 20, 0.01)),        // γ
        prop::option::of(num(5, 20, 0.1)),         // Morse scale > 0
        1u64..=60,
    )
        .prop_flat_map(|(scene, preset, seed, bath, gamma, morse, frames)| {
            // Spark frames may fall past the end (never fire); photon only
            // matters when a spark fires but is allowed without one.
            (prop::option::of(0..frames + 5), prop::option::of(num(10, 500, 1.0)))
                .prop_map(move |(spark, photon)| Case {
                    scene: scene.clone(), preset, seed, bath: bath.clone(), gamma: gamma.clone(),
                    morse: morse.clone(), spark, photon, frames,
                })
        })
}

fn single(c: &Case) -> (String, String) {
    let mut cmd = Command::new(BIN);
    cmd.arg(&c.scene).arg(c.frames.to_string()).args(["--config", c.preset]);
    if let Some(s) = c.seed { cmd.args(["--seed", &s.to_string()]); }
    if let Some(v) = &c.bath { cmd.args(["--bath", v]); }
    if let Some(v) = &c.gamma { cmd.args(["--gamma", v]); }
    if let Some(v) = &c.morse { cmd.args(["--morse", v]); }
    if let Some(s) = c.spark { cmd.args(["--spark-at", &s.to_string()]); }
    if let Some(v) = &c.photon { cmd.args(["--photon", v]); }
    cmd.args(["--no-timing", "--state-hash"]);
    let out = cmd.output().expect("run single");
    assert!(out.status.success(), "single run failed: {}", String::from_utf8_lossy(&out.stderr));
    (String::from_utf8(out.stdout).unwrap(), String::from_utf8(out.stderr).unwrap())
}

fn matrix(c: &Case) -> Row {
    static N: AtomicUsize = AtomicUsize::new(0);
    let prefix = std::env::temp_dir().join(format!("qas_matrix_single_{}_{}",
        std::process::id(), N.fetch_add(1, Ordering::Relaxed)));
    let prefix = prefix.to_str().unwrap().to_string();
    let mut axes = vec![format!("scene={}", c.scene), format!("preset={}", c.preset)];
    if let Some(s) = c.seed { axes.push(format!("seed={s}")); }
    if let Some(v) = &c.bath { axes.push(format!("bath={v}")); }
    if let Some(v) = &c.gamma { axes.push(format!("gamma={v}")); }
    if let Some(v) = &c.morse { axes.push(format!("morse={v}")); }
    if let Some(s) = c.spark { axes.push(format!("spark={s}")); }
    if let Some(v) = &c.photon { axes.push(format!("photon={v}")); }
    axes.push(format!("frames={}", c.frames));
    let out = Command::new(BIN).arg("--matrix").args(&axes)
        .args(["--detail", "output", "--no-timing", "--matrix-out", &prefix])
        .output().expect("run matrix");
    assert!(out.status.success(), "matrix failed: {}", String::from_utf8_lossy(&out.stderr));
    let jsonl = std::fs::read_to_string(format!("{prefix}.jsonl")).expect("read jsonl");
    let _ = std::fs::remove_file(format!("{prefix}.jsonl"));
    let _ = std::fs::remove_file(format!("{prefix}.csv"));
    let lines: Vec<&str> = jsonl.lines().collect();
    assert_eq!(lines.len(), 1, "one-cell matrix must give one row");
    Row::from_jsonl(lines[0]).expect("parse row")
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 24, ..ProptestConfig::default() })]

    #[test]
    fn single_cell_matrix_equals_single_run(c in case(scenes())) {
        let (stdout, stderr) = single(&c);
        let (rest, hash_line) = stderr.trim_end_matches('\n').rsplit_once('\n')
            .unwrap_or(("", stderr.trim_end_matches('\n')));
        let hex = hash_line.strip_prefix("HASH\t").expect("last stderr line is HASH");
        prop_assert_eq!(hex.len(), 16);
        let hash = u64::from_str_radix(hex, 16).unwrap();
        let expected_stderr = if rest.is_empty() { String::new() } else { format!("{rest}\n") };

        let r = matrix(&c);
        prop_assert_eq!(r.state_hash, Some(hash));
        let o = r.detail.output.as_ref().expect("output detail");
        prop_assert_eq!(&o.stdout, &stdout);
        prop_assert_eq!(&o.stderr, &expected_stderr);
    }
}
