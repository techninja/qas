//! Golden reproduction test (Req 19.13, 22.25).
//!
//! Replays every entry of `tests/golden/manifest.json` against the freshly
//! built `qas_sim` binary (cwd = `wasm-kernel/`) and compares the outputs with
//! the recorded golden files byte for byte. The stderr splitting rule mirrors
//! `scripts/capture-golden.js` exactly:
//!   stdout       the whole stdout;
//!   final_atoms  the `A\t` stderr lines whose second tab field equals that of
//!                the last `A\t` line, each followed by `\n` (single runs only);
//!   stderr       every stderr line (split on `\n`) not starting with `A\t`,
//!                joined with `\n`.
//!
//! Run: `cargo test --release --features cli --test determinism`
#![cfg(feature = "cli")]

use std::path::{Path, PathBuf};
use std::process::Command;

use serde_json::Value;

const BIN: &str = env!("CARGO_BIN_EXE_qas_sim");

fn kernel_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

fn golden_dir() -> PathBuf {
    kernel_dir().join("tests").join("golden")
}

struct Entry {
    id: String,
    kind: String,
    argv: Vec<String>,
    /// (file key, golden file name), e.g. ("stdout", "<id>.stdout.tsv").
    files: Vec<(String, String)>,
}

fn load_manifest() -> Vec<Entry> {
    let path = golden_dir().join("manifest.json");
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("read {}: {e}", path.display()));
    let v: Value = serde_json::from_str(&text).expect("manifest.json is valid JSON");
    v["entries"]
        .as_array()
        .expect("manifest.entries is an array")
        .iter()
        .map(|e| Entry {
            id: e["id"].as_str().expect("entry.id").to_string(),
            kind: e["kind"].as_str().expect("entry.kind").to_string(),
            argv: e["argv"]
                .as_array()
                .expect("entry.argv")
                .iter()
                .map(|a| a.as_str().expect("argv item is a string").to_string())
                .collect(),
            files: e["files"]
                .as_object()
                .expect("entry.files")
                .iter()
                .map(|(k, f)| (k.clone(), f.as_str().expect("file name").to_string()))
                .collect(),
        })
        .collect()
}

/// Port of `splitStderr` in `scripts/capture-golden.js`.
fn split_stderr(stderr: &str) -> (Option<String>, String) {
    let lines: Vec<&str> = stderr.split('\n').collect();
    let atom_lines: Vec<&str> = lines.iter().copied().filter(|l| l.starts_with("A\t")).collect();
    let rest = lines
        .iter()
        .copied()
        .filter(|l| !l.starts_with("A\t"))
        .collect::<Vec<_>>()
        .join("\n");
    let Some(last) = atom_lines.last() else {
        return (None, rest);
    };
    let last_frame = last.split('\t').nth(1);
    let mut final_atoms = atom_lines
        .iter()
        .copied()
        .filter(|l| l.split('\t').nth(1) == last_frame)
        .collect::<Vec<_>>()
        .join("\n");
    final_atoms.push('\n');
    (Some(final_atoms), rest)
}

/// KernelConfig_Preset the golden files are replayed under. The golden outputs
/// were first captured at commit `40a8639`, and were re-recorded on 2026-11-22
/// after exp/powf/ln moved to `libm::` (native and wasm must agree bit for
/// bit, and the platform libm differs in the last bit). They are compared
/// against the frozen `legacy-40a8639` preset, which stays put when `baseline`
/// moves; its parameters are the 40a8639 ones, its numeric output is no longer
/// byte-equal to commit 40a8639.
const GOLDEN_CONFIG: &str = "legacy-40a8639";

/// Extra argv appended to every manifest entry (the manifest files are not
/// changed). `QAS_GOLDEN_CONFIG=<name>` replays under another preset and
/// `QAS_GOLDEN_CONFIG=` (empty) replays with no `--config` flag, for checking
/// that the default still reproduces the golden files.
fn config_args() -> Vec<String> {
    let name = std::env::var("QAS_GOLDEN_CONFIG").unwrap_or_else(|_| GOLDEN_CONFIG.to_string());
    if name.is_empty() { vec![] } else { vec!["--config".to_string(), name] }
}

/// Run one entry; return `(file key, content)` pairs.
fn capture(entry: &Entry) -> Result<Vec<(String, String)>, String> {
    let out = Command::new(BIN)
        .args(&entry.argv)
        .args(config_args())
        .current_dir(kernel_dir())
        .output()
        .map_err(|e| format!("{}: spawn {BIN}: {e}", entry.id))?;
    let stdout = String::from_utf8(out.stdout).map_err(|e| format!("{}: stdout not UTF-8: {e}", entry.id))?;
    let stderr = String::from_utf8(out.stderr).map_err(|e| format!("{}: stderr not UTF-8: {e}", entry.id))?;
    if !out.status.success() {
        return Err(format!("{}: qas_sim exited {}\n{stderr}", entry.id, out.status));
    }
    let (final_atoms, rest) = split_stderr(&stderr);
    let mut files = vec![("stdout".to_string(), stdout)];
    if entry.kind == "single" {
        match final_atoms {
            Some(fa) => files.push(("final_atoms".to_string(), fa)),
            None => return Err(format!("{}: no A lines on stderr", entry.id)),
        }
    }
    files.push(("stderr".to_string(), rest));
    Ok(files)
}

/// Describe the first differing line between `expected` and `actual`.
fn first_diff(expected: &str, actual: &str) -> String {
    let (mut e, mut a) = (expected.split('\n'), actual.split('\n'));
    let mut n = 1usize;
    loop {
        match (e.next(), a.next()) {
            (Some(x), Some(y)) if x == y => n += 1,
            (None, None) => return "contents equal line-wise but differ in bytes".to_string(),
            (x, y) => {
                return format!(
                    "line {n}:\n      golden: {}\n      actual: {}",
                    x.map_or("<EOF>".to_string(), |s| format!("{s:?}")),
                    y.map_or("<EOF>".to_string(), |s| format!("{s:?}")),
                )
            }
        }
    }
}

fn check_entry(entry: &Entry, dir: &Path) -> Vec<String> {
    let actual = match capture(entry) {
        Ok(f) => f,
        Err(e) => return vec![e],
    };
    let mut problems = Vec::new();
    let produced: Vec<&str> = actual.iter().map(|(k, _)| k.as_str()).collect();
    for (key, _) in &entry.files {
        if !produced.contains(&key.as_str()) {
            problems.push(format!("{}: manifest lists `{key}` but the run did not produce it", entry.id));
        }
    }
    for (key, content) in &actual {
        let Some((_, name)) = entry.files.iter().find(|(k, _)| k == key) else {
            problems.push(format!("{}: run produced `{key}` but the manifest has no golden file for it", entry.id));
            continue;
        };
        let path = dir.join(name);
        let golden = match std::fs::read(&path) {
            Ok(b) => b,
            Err(e) => {
                problems.push(format!("{}: read {}: {e}", entry.id, path.display()));
                continue;
            }
        };
        if golden != content.as_bytes() {
            let golden = String::from_utf8_lossy(&golden);
            problems.push(format!("{}: {name} differs at {}", entry.id, first_diff(&golden, content)));
        }
    }
    problems
}

/// Replay every entry of `kind` (in parallel) and fail listing all mismatches.
fn run_kind(kind: &str) {
    let entries: Vec<Entry> = load_manifest().into_iter().filter(|e| e.kind == kind).collect();
    assert!(!entries.is_empty(), "manifest has no `{kind}` entries");
    let dir = golden_dir();
    let workers = std::thread::available_parallelism().map_or(4, |n| n.get()).min(entries.len());
    let next = std::sync::atomic::AtomicUsize::new(0);
    let mut problems: Vec<(usize, Vec<String>)> = std::thread::scope(|s| {
        let handles: Vec<_> = (0..workers)
            .map(|_| {
                s.spawn(|| {
                    let mut out = Vec::new();
                    loop {
                        let i = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                        let Some(entry) = entries.get(i) else { break };
                        out.push((i, check_entry(entry, &dir)));
                    }
                    out
                })
            })
            .collect();
        handles.into_iter().flat_map(|h| h.join().expect("worker panicked")).collect()
    });
    problems.sort_by_key(|(i, _)| *i);
    let failures: Vec<String> = problems.into_iter().flat_map(|(_, p)| p).collect();
    assert!(
        failures.is_empty(),
        "{} golden mismatch(es) across {} `{kind}` entries:\n  {}",
        failures.len(),
        entries.len(),
        failures.join("\n  ")
    );
}

// Feature: physics-platform-buildout, Property 36: Fallback configuration reproduces baseline output
/// **Validates: Requirements 19.13**
#[test]
fn golden_single_runs_reproduce_baseline() {
    run_kind("single");
}

// Feature: physics-platform-buildout, Property 43: Legacy_Sweeps output is unchanged
/// **Validates: Requirements 22.25**
#[test]
fn golden_legacy_sweeps_unchanged() {
    run_kind("legacy_sweep");
}

#[test]
fn split_stderr_matches_capture_script_rule() {
    let stderr = "hdr\nA\t0\tx\nA\t1\ty\nmid\nA\t1\tz\ntail\n";
    let (fa, rest) = split_stderr(stderr);
    assert_eq!(fa.as_deref(), Some("A\t1\ty\nA\t1\tz\n"));
    assert_eq!(rest, "hdr\nmid\ntail\n");
    let (fa, rest) = split_stderr("only\n");
    assert_eq!(fa, None);
    assert_eq!(rest, "only\n");
}
