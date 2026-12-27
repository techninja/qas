//! Unit tests for the `qas_sim` Matrix_Sweep command line.
//!
//! **Validates: Requirements 22.6, 22.7, 22.8, 22.9, 22.11, 22.18, 22.20, 22.23, 22.24**
//!
//! Each test runs the real binary with a tiny matrix (knallgas, a few frames)
//! and checks the exit code, stderr, stdout, and any `--matrix-out` files.
//!
//! Run: `cargo test --release --features cli --test matrix_cli`
#![cfg(feature = "cli")]
#[path = "../src/bin/qas_sim/matrix/spec.rs"]
#[allow(dead_code)]
mod spec;
#[path = "../src/bin/qas_sim/matrix/row.rs"]
#[allow(dead_code)]
mod row;

use row::{Row, Status};
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering};

struct Out { code: i32, stdout: String, stderr: String }

fn run_env(args: &[&str], env: &[(&str, &str)]) -> Out {
    let mut c = Command::new(env!("CARGO_BIN_EXE_qas_sim"));
    c.args(args).env_remove("QAS_FORCE_CELL_ERROR");
    for (k, v) in env { c.env(k, v); }
    let o = c.output().expect("qas_sim runs");
    Out {
        code: o.status.code().expect("exit code"),
        stdout: String::from_utf8(o.stdout).unwrap(),
        stderr: String::from_utf8(o.stderr).unwrap(),
    }
}

fn run(args: &[&str]) -> Out { run_env(args, &[]) }

/// Fresh empty temp directory, unique per test and process.
fn temp_dir(tag: &str) -> PathBuf {
    static N: AtomicUsize = AtomicUsize::new(0);
    let d = std::env::temp_dir().join(format!("qas_matrix_cli_{}_{tag}_{}",
        std::process::id(), N.fetch_add(1, Ordering::SeqCst)));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

/// Parse CSV text (header + records, no embedded newlines) into rows.
fn csv_rows(text: &str) -> Vec<Row> {
    let mut lines = text.lines();
    let header = lines.next().expect("csv header");
    assert!(header.starts_with("block,cell,i_block"), "{header}");
    lines.map(|l| Row::from_csv(header, l).unwrap_or_else(|e| panic!("{e}: {l}"))).collect()
}

fn jsonl_values(path: &PathBuf) -> Vec<serde_json::Value> {
    std::fs::read_to_string(path).unwrap().lines()
        .map(|l| serde_json::from_str(l).unwrap()).collect()
}

const BASE: [&str; 4] = ["--matrix", "scene=knallgas", "seed=+0,+1", "frames=3"];

fn with<'a>(extra: &[&'a str]) -> Vec<&'a str> {
    BASE.iter().copied().chain(extra.iter().copied()).collect()
}

#[test]
fn count_and_cap_are_printed_before_any_cell() {
    let o = run(&with(&["--threads", "2", "--no-timing", "--detail", "output"]));
    assert_eq!(o.code, 0, "{}", o.stderr);
    let first = o.stderr.lines().next().unwrap();
    assert_eq!(first, "matrix cells=2 cap=512 blocks=1 threads=2");
    let o = run(&with(&["--max-cells", "7", "--threads", "1", "--dry-run"]));
    assert_eq!(o.stderr.lines().next().unwrap(), "matrix cells=2 cap=7 blocks=1 threads=1");
}

#[test]
fn cap_refusal_runs_nothing_and_writes_no_files() {
    let dir = temp_dir("cap");
    let prefix = dir.join("m");
    let o = run(&["--matrix", "scene=knallgas", "seed=+0..+2", "frames=3", "--max-cells", "2",
                  "--matrix-out", prefix.to_str().unwrap()]);
    assert_eq!(o.code, 1);
    let mut lines = o.stderr.lines();
    assert!(lines.next().unwrap().starts_with("matrix cells=3 cap=2 "), "{}", o.stderr);
    assert!(o.stderr.contains("3 cells exceed the cap of 2"), "{}", o.stderr);
    assert!(o.stdout.is_empty());
    assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 0, "no <prefix>.* files");
    // The cap check runs before --dry-run.
    let o = run(&["--matrix", "scene=knallgas", "seed=+0..+2", "frames=3", "--max-cells", "2", "--dry-run"]);
    assert_eq!(o.code, 1);
    assert!(o.stdout.is_empty());
}

#[test]
fn dry_run_lists_cells_and_exits_zero() {
    let dir = temp_dir("dry");
    let prefix = dir.join("m");
    let o = run(&with(&["--dry-run", "--matrix-out", prefix.to_str().unwrap()]));
    assert_eq!(o.code, 0, "{}", o.stderr);
    let lines: Vec<&str> = o.stdout.lines().collect();
    assert_eq!(lines.len(), 2);
    assert!(lines[0].starts_with("cli\t0\t[0,0,0,0,0,0,0,0,0,0]\tscene=knallgas"), "{}", lines[0]);
    assert!(lines[1].starts_with("cli\t1\t[0,0,0,1,0,0,0,0,0,0]\tscene=knallgas"), "{}", lines[1]);
    assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 0);
}

#[test]
fn legacy_sweep_flags_conflict_with_matrix() {
    let o = run(&with(&["--sweep"]));
    assert_eq!(o.code, 1);
    assert!(o.stderr.contains("matrix: --matrix cannot be combined with --sweep"), "{}", o.stderr);
    assert!(o.stdout.is_empty());
    let o = run(&with(&["--sweep-photon"]));
    assert_eq!(o.code, 1);
    assert!(o.stderr.contains("matrix: --matrix cannot be combined with --sweep-photon"), "{}", o.stderr);
    let dir = temp_dir("legacy");
    let f = dir.join("m.json");
    std::fs::write(&f, r#"{"blocks":[{"axes":{"scene":["knallgas"],"frames":[3]}}]}"#).unwrap();
    let o = run(&["--matrix-file", f.to_str().unwrap(), "--sweep-morse"]);
    assert_eq!(o.code, 1);
    assert!(o.stderr.contains("matrix: --matrix-file cannot be combined with --sweep-morse"), "{}", o.stderr);
}

#[test]
fn invalid_specs_name_the_axis_and_valid_values() {
    let cases: [(&[&str], &str, &str); 4] = [
        (&["--matrix", "scene=nope", "frames=3"], "axis 'scene'", "knallgas"),
        (&["--matrix", "scene=knallgas", "preset=bogus", "frames=3"], "axis 'preset'", "baseline"),
        (&["--matrix", "scene=knallgas", "frames=0"], "axis 'frames'", "integer >= 1"),
        (&["--matrix", "scene=knallgas", "temp=3", "frames=3"], "axis 'temp'", "scene, preset"),
    ];
    for (args, axis, valid) in cases {
        let o = run(args);
        assert_eq!(o.code, 1, "{args:?}");
        assert!(o.stderr.contains(axis) && o.stderr.contains(valid), "{args:?}: {}", o.stderr);
        assert!(o.stdout.is_empty());
    }
    let dir = temp_dir("invalid");
    let f = dir.join("m.json");
    std::fs::write(&f, r#"{"blocks":[{"id":"T1","axes":{"scene":["knallgas"],"frames":[3],"bath":[-1]}}]}"#).unwrap();
    let o = run(&["--matrix-file", f.to_str().unwrap()]);
    assert_eq!(o.code, 1);
    assert!(o.stderr.contains("axis 'bath'") && o.stderr.contains("block 'T1'"), "{}", o.stderr);
}

#[test]
fn detail_items_appear_only_when_requested() {
    let keys = ["output", "atoms", "bond_list", "traj"];
    for (detail, want) in [(None, vec![]), (Some("atoms"), vec!["atoms"]),
                           (Some("output,atoms,bond_list,traj:2"), keys.to_vec())] {
        let dir = temp_dir("detail");
        let prefix = dir.join("m");
        let mut args = with(&["--no-timing", "--matrix-out", prefix.to_str().unwrap()]);
        if let Some(d) = detail { args.extend(["--detail", d]); }
        let o = run(&args);
        assert_eq!(o.code, 0, "{}", o.stderr);
        let vals = jsonl_values(&prefix.with_extension("jsonl"));
        assert_eq!(vals.len(), 2);
        for v in &vals {
            for k in keys {
                assert_eq!(v.get(k).is_some(), want.contains(&k), "{detail:?} key {k}");
            }
        }
        if want.contains(&"output") {
            let line = std::fs::read_to_string(prefix.with_extension("jsonl")).unwrap();
            let r = Row::from_jsonl(line.lines().next().unwrap()).unwrap();
            assert_eq!(r.detail.output.unwrap().stdout.lines().count(), 4); // header + 3 frames
            assert!(r.detail.bond_list.is_some() && r.detail.atoms.is_some());
            let t = r.detail.traj.unwrap();
            assert_eq!((t.stride, t.frames.iter().map(|f| f.frame).collect::<Vec<_>>()), (2, vec![0, 2]));
        }
        // The CSV never carries detail items.
        let csv = std::fs::read_to_string(prefix.with_extension("csv")).unwrap();
        assert!(!csv.lines().next().unwrap().split(',').any(|c| keys.contains(&c)));
    }
}

#[test]
fn csv_goes_to_stdout_without_matrix_out() {
    let o = run(&with(&["--no-timing"]));
    assert_eq!(o.code, 0, "{}", o.stderr);
    let rows = csv_rows(&o.stdout);
    assert_eq!(rows.len(), 2);
    assert_eq!(rows.iter().map(|r| r.cell).collect::<Vec<_>>(), [0, 1]);
    assert!(rows.iter().all(|r| r.status == Status::Ok && r.scene == "knallgas" && r.frames == 3));

    let dir = temp_dir("out");
    let prefix = dir.join("m");
    let o = run(&with(&["--no-timing", "--matrix-out", prefix.to_str().unwrap()]));
    assert_eq!(o.code, 0, "{}", o.stderr);
    assert!(o.stdout.is_empty());
    let file_rows = csv_rows(&std::fs::read_to_string(prefix.with_extension("csv")).unwrap());
    assert_eq!(file_rows, rows);
}

#[test]
fn forced_cell_error_gives_error_row_and_exit_one() {
    let o = run_env(&["--matrix", "scene=knallgas", "seed=+0..+2", "frames=3", "--no-timing"],
                    &[("QAS_FORCE_CELL_ERROR", "1")]);
    assert_eq!(o.code, 1);
    assert!(o.stderr.contains("matrix: cell 1 [cli] failed: forced error"), "{}", o.stderr);
    let rows = csv_rows(&o.stdout);
    assert_eq!(rows.len(), 3, "the other cells still run");
    assert_eq!(rows.iter().map(|r| r.status).collect::<Vec<_>>(), [Status::Ok, Status::Error, Status::Ok]);
    let bad = &rows[1];
    assert!(bad.error.as_deref().unwrap().contains("forced error"));
    assert_eq!((bad.ke_ratio_final, bad.state_hash), (None, None));
    assert!(rows[0].error.is_none() && rows[0].state_hash.is_some());
}

#[test]
fn no_timing_blanks_frame_time_columns() {
    let timed = csv_rows(&run(&with(&[])).stdout);
    assert!(timed.iter().all(|r| r.frame_ms_mean.is_some() && r.frame_ms_p95.is_some()));
    let o = run(&with(&["--no-timing"]));
    let rows = csv_rows(&o.stdout);
    assert!(rows.iter().all(|r| r.frame_ms_mean.is_none() && r.frame_ms_p95.is_none()));
    // Timing changes nothing else.
    for (a, b) in timed.iter().zip(&rows) {
        assert_eq!(a.state_hash, b.state_hash);
    }
}
