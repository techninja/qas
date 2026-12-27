//! Start-of-feature regression test (realism-expansion task 1.5).
//!
//! Replays every cell of `tests/golden/start/manifest.json` (written by
//! `scripts/golden/capture-start.js`) as the single run
//! `qas_sim <argv>` from `wasm-kernel/` and compares the final stderr `HASH`
//! line with `state_hash` and the SHA-256 of the whole stdout with
//! `stdout_sha256`. Only cells of the manifest are replayed, so a scene or
//! preset added after the capture is reported as "new" and never fails.
//!
//! A cell may differ only when its preset is `baseline` and an
//! `allowed_changes` entry (`{ preset, fidelity_report, cells }`, appended by
//! a fold under the Fold_Rule) names its id. An entry naming a non-`baseline`
//! cell or an id missing from the manifest fails the test.
//!
//! Legacy tables (Req 3.4): every cell is also loaded from the legacy
//! 16-element element and pair tables. Until Phase C extends the tables to 24
//! elements the current tables are the legacy ones, so the legacy load is the
//! same run and `LEGACY_TABLE_ARGS` is empty. See the TODO there.
//!
//! Run: `cargo test --release --features cli --test start_hashes`
//!
//! Set `QAS_START_SHARD=I/N` (e.g. `1/4`) to replay only the 1-in-N round-robin
//! slice of cells. CI uses this to split the 6 000+ cells across parallel jobs.
#![cfg(feature = "cli")]

// Feature: realism-expansion, Property 1: Existing scenes and presets reproduce their start-of-feature output
// **Validates: Requirements 2.1, 3.2, 3.4, 12.5**

use std::collections::BTreeSet;
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

use serde_json::Value;
use sha2::{Digest, Sha256};

const BIN: &str = env!("CARGO_BIN_EXE_qas_sim");

/// Extra CLI arguments that make `qas_sim` load the scene from the legacy
/// 16-element element and pair tables.
///
/// TODO(realism-expansion Phase C): when the 24-element tables land, set this
/// to the CLI switch that loads the 16-element legacy tables (for example
/// `&["--legacy-tables"]`, whatever Phase C names it). Every manifest cell is
/// then run a second time with these arguments appended and must give the
/// same state hash and stdout. While it is empty the current tables are the
/// legacy ones and the second run would repeat the first, so it is skipped.
const LEGACY_TABLE_ARGS: &[&str] = &[];

#[path = "support/start_manifest.rs"]
mod start_manifest;
use start_manifest::{kernel_dir, load_manifest, str_list, Cell};

/// Run one cell; returns (state hash, stdout SHA-256) or an error text.
fn run_cell(argv: &[String], extra: &[&str]) -> Result<(String, String), String> {
    let out = Command::new(BIN)
        .args(argv)
        .args(extra)
        .current_dir(kernel_dir())
        .output()
        .map_err(|e| format!("spawn {BIN}: {e}"))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!("exit {:?}: {}", out.status.code(), err.lines().last().unwrap_or("")));
    }
    // `--state-hash` writes `HASH\t<16 hex>` to stderr after the run.
    let stderr = String::from_utf8_lossy(&out.stderr);
    let hash = stderr
        .lines()
        .filter_map(|l| l.strip_prefix("HASH\t"))
        .last()
        .ok_or("no HASH line in stderr")?
        .trim()
        .to_string();
    let sha: String = Sha256::digest(&out.stdout).iter().map(|b| format!("{b:02x}")).collect();
    Ok((hash, sha))
}

fn list_flag(flag: &str) -> Vec<String> {
    let out = Command::new(BIN).arg(flag).current_dir(kernel_dir()).output().expect("spawn qas_sim");
    assert!(out.status.success(), "qas_sim {flag} failed");
    let v: Value = serde_json::from_slice(&out.stdout).expect("list output is JSON");
    str_list(&v, flag)
}

#[test]
fn start_of_feature_hashes_reproduce() {
    let m = load_manifest();
    assert!(!m.cells.is_empty(), "manifest has cells");

    // Scenes and presets added after the capture are reported, not tested.
    let known_scenes: BTreeSet<&str> = m.scenes.iter().map(String::as_str).collect();
    let known_presets: BTreeSet<&str> = m.presets.iter().map(String::as_str).collect();
    for s in list_flag("--list-scenes").iter().filter(|s| !known_scenes.contains(s.as_str())) {
        eprintln!("start_hashes: new scene {s} (not in manifest, not replayed)");
    }
    for p in list_flag("--list-configs").iter().filter(|p| !known_presets.contains(p.as_str())) {
        eprintln!("start_hashes: new preset {p} (not in manifest, not replayed)");
    }

    let mut variants: Vec<(&str, &[&str])> = vec![("current tables", &[])];
    if !LEGACY_TABLE_ARGS.is_empty() {
        variants.push(("legacy 16-element tables", LEGACY_TABLE_ARGS));
    }

    // Optional CI sharding: QAS_START_SHARD=I/N keeps every cell whose
    // position in the manifest satisfies `position % N == I-1`.
    let shard: Option<(usize, usize)> = std::env::var("QAS_START_SHARD").ok().and_then(|v| {
        let (a, b) = v.split_once('/')?;
        let i: usize = a.parse().ok()?;
        let n: usize = b.parse().ok()?;
        if i >= 1 && i <= n && n >= 1 { Some((i - 1, n)) } else { None }
    });
    let cells: Vec<&Cell> = m
        .cells
        .iter()
        .enumerate()
        .filter(|(pos, _)| shard.map_or(true, |(rem, n)| pos % n == rem))
        .map(|(_, c)| c)
        .collect();
    if let Some((rem, n)) = shard {
        eprintln!("start_hashes: shard {}/{n}: {} of {} cells", rem + 1, cells.len(), m.cells.len());
    }
    let jobs: Vec<(&Cell, &str, &[&str])> = cells
        .iter()
        .flat_map(|c| variants.iter().map(move |(name, extra)| (*c, *name, *extra)))
        .collect();
    let next = AtomicUsize::new(0);
    let failures = Mutex::new(Vec::<String>::new());
    let threads = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4);
    std::thread::scope(|s| {
        for _ in 0..threads {
            s.spawn(|| loop {
                let i = next.fetch_add(1, Ordering::Relaxed);
                let Some(&(cell, variant, extra)) = jobs.get(i) else { break };
                let msg = match run_cell(&cell.argv, extra) {
                    Err(e) => Some(format!("{} [{variant}]: run failed: {e}", cell.id)),
                    Ok((hash, sha)) if hash != cell.state_hash || sha != cell.stdout_sha256 => {
                        if m.allowed.contains(&cell.id) {
                            None
                        } else {
                            Some(format!(
                                "{} [{variant}]: state_hash {hash} (want {}), stdout_sha256 {} (want {})",
                                cell.id,
                                cell.state_hash,
                                &sha[..16],
                                &cell.stdout_sha256[..16.min(cell.stdout_sha256.len())]
                            ))
                        }
                    }
                    Ok(_) => None,
                };
                if let Some(msg) = msg {
                    failures.lock().unwrap().push(msg);
                }
            });
        }
    });

    let mut failures = failures.into_inner().unwrap();
    failures.sort();
    assert!(
        failures.is_empty(),
        "{} of {} start-of-feature run(s) differ:\n{}\nargv for a cell: target/release/qas_sim <manifest argv> (cwd wasm-kernel/)",
        failures.len(),
        jobs.len(),
        failures.join("\n")
    );
    let shard_note = shard.map_or(String::new(), |(rem, n)| format!(" (shard {}/{})", rem + 1, n));
    eprintln!(
        "start_hashes: {} cell(s) × {} table variant(s) reproduce ({} allowed to differ){shard_note}",
        cells.len(),
        variants.len(),
        m.allowed.len()
    );
}
