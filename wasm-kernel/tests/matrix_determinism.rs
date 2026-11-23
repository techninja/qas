//! Property 41: Per-cell results do not depend on thread count or neighbouring cells.
//!
//! **Validates: Requirements 22.12, 22.14**
//!
//! For small random Matrix_Specs (≤ 8 cells, ≤ 60 frames, catalog scenes,
//! presets `baseline` and `legacy-40a8639`, random seeds and parameters) the
//! release `qas_sim` binary runs with `--no-timing`:
//!
//! 1. under `RAYON_NUM_THREADS=1` and under the default thread count; the
//!    `.csv` and `.jsonl` outputs must be byte-identical (with `--no-timing`
//!    the frame-time fields are blank, so every remaining byte is a
//!    Deterministic_Column);
//! 2. once per cell as a one-cell sub-matrix (each axis of the block reduced
//!    to the cell's value); the cell's JSONL row must equal the full-matrix row
//!    byte for byte after blanking the fields that legitimately differ:
//!    Cell_Coordinates, the cell index, and the frame-time fields.
//!
//! Rows carry `detail: output, bond_list`, so the captured stdout/stderr and
//! the final bond list are compared too.
//!
//! Run: `cargo test --release --features cli --test matrix_determinism`
#![cfg(feature = "cli")]
#[path = "../src/bin/qas_sim/matrix/spec.rs"]
mod spec;
#[path = "../src/bin/qas_sim/matrix/row.rs"]
mod row;

use proptest::prelude::*;
use row::{Row, N_COORDS};
use spec::{Axis, AxisValues, Catalog, MatrixBlock, MatrixSpec, SeedVal, SparkVal};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::OnceLock;

const BIN: &str = env!("CARGO_BIN_EXE_qas_sim");
const PRESETS: [&str; 2] = ["baseline", "legacy-40a8639"];
const MAX_CELLS: usize = 8;
const MAX_FRAMES: u64 = 60;

// ── Binary helpers ────────────────────────────────────────────────────────────

/// Scene ids from `qas_sim --list-scenes` (a JSON array).
fn scene_ids() -> &'static [String] {
    static IDS: OnceLock<Vec<String>> = OnceLock::new();
    IDS.get_or_init(|| {
        let out = Command::new(BIN).arg("--list-scenes").output().expect("run qas_sim --list-scenes");
        assert!(out.status.success(), "--list-scenes failed");
        let ids: Vec<String> = serde_json::from_slice(&out.stdout).expect("--list-scenes prints a JSON array");
        assert!(!ids.is_empty());
        ids
    })
}

/// A fresh, empty directory under the system temp dir; removed on drop.
struct TempDir(PathBuf);

impl TempDir {
    fn new() -> TempDir {
        static N: AtomicUsize = AtomicUsize::new(0);
        let p = std::env::temp_dir().join(format!(
            "qas_matrix_det_{}_{}", std::process::id(), N.fetch_add(1, Ordering::Relaxed)));
        let _ = std::fs::remove_dir_all(&p);
        std::fs::create_dir_all(&p).expect("create temp dir");
        TempDir(p)
    }
}

impl Drop for TempDir {
    fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); }
}

/// Output of one Matrix_Sweep run.
struct Run { csv: Vec<u8>, jsonl: String, stderr: String }

/// Run `spec` from a `--matrix-file`. `one_thread` sets `RAYON_NUM_THREADS=1`;
/// otherwise the variable is removed so Rayon uses its default.
fn run(dir: &Path, tag: &str, spec: &MatrixSpec, one_thread: bool) -> Run {
    let file = dir.join(format!("{tag}.json"));
    std::fs::write(&file, spec.to_json()).expect("write matrix file");
    let prefix = dir.join(tag);
    let mut cmd = Command::new(BIN);
    cmd.arg("--matrix-file").arg(&file).arg("--matrix-out").arg(&prefix).arg("--no-timing");
    if one_thread { cmd.env("RAYON_NUM_THREADS", "1"); } else { cmd.env_remove("RAYON_NUM_THREADS"); }
    let out = cmd.output().expect("run qas_sim");
    let stderr = String::from_utf8_lossy(&out.stderr).into_owned();
    // Exit 1 only for error rows; those rows are still deterministic output.
    assert!(matches!(out.status.code(), Some(0 | 1)), "qas_sim {tag} exited {:?}: {stderr}", out.status);
    let csv = std::fs::read(prefix.with_extension("csv"))
        .unwrap_or_else(|e| panic!("{tag}.csv missing ({e}); stderr: {stderr}"));
    let jsonl = std::fs::read_to_string(prefix.with_extension("jsonl"))
        .unwrap_or_else(|e| panic!("{tag}.jsonl missing ({e}); stderr: {stderr}"));
    Run { csv, jsonl, stderr }
}

/// The JSONL line with the non-deterministic or position-dependent fields
/// blanked: Cell_Coordinates, cell index, frame times.
fn deterministic_line(line: &str) -> String {
    let mut r = Row::from_jsonl(line).unwrap_or_else(|e| panic!("{e}: {line}"));
    r.coords = [0; N_COORDS];
    r.cell = 0;
    r.frame_ms_mean = None;
    r.frame_ms_p95 = None;
    row::row_to_jsonl(&r)
}

// ── Sub-matrix of one cell ────────────────────────────────────────────────────

/// `v` reduced to its `i`-th value.
fn pick(v: &AxisValues, i: usize) -> AxisValues {
    match v {
        AxisValues::Scene(x) => AxisValues::Scene(vec![x[i].clone()]),
        AxisValues::Preset(x) => AxisValues::Preset(vec![x[i].clone()]),
        AxisValues::Seed(x) => AxisValues::Seed(vec![x[i]]),
        AxisValues::Bath(x) => AxisValues::Bath(vec![x[i]]),
        AxisValues::Gamma(x) => AxisValues::Gamma(vec![x[i]]),
        AxisValues::Morse(x) => AxisValues::Morse(vec![x[i]]),
        AxisValues::Spark(x) => AxisValues::Spark(vec![x[i]]),
        AxisValues::Photon(x) => AxisValues::Photon(vec![x[i]]),
        AxisValues::Frames(x) => AxisValues::Frames(vec![x[i]]),
    }
}

/// One-cell spec for the cell at `coords`: same block id, axes, and detail,
/// each axis reduced to the cell's value.
fn sub_spec(spec: &MatrixSpec, coords: &[usize; N_COORDS]) -> MatrixSpec {
    let b = &spec.blocks[coords[0]];
    let axes = b.axes.iter().map(|v| pick(v, coords[1 + v.axis() as usize])).collect();
    let mut one = MatrixBlock::new(b.id.clone(), axes);
    one.output = b.output.clone();
    one.detail = b.detail.clone();
    one.obs_window = b.obs_window;
    MatrixSpec { name: format!("{}-cell", spec.name), blocks: vec![one] }
}

// ── Generator ─────────────────────────────────────────────────────────────────

fn list<T: std::fmt::Debug + Clone>(s: impl Strategy<Value = T>) -> impl Strategy<Value = Vec<T>> {
    prop::collection::vec(s, 1..=2)
}

/// A float with at most 3 decimals in `[lo, hi]`.
fn num(lo: f64, hi: f64) -> impl Strategy<Value = f64> {
    let (a, b) = ((lo * 1000.0) as i64, (hi * 1000.0) as i64);
    (a..=b).prop_map(|n| n as f64 / 1000.0)
}

fn seed_val() -> impl Strategy<Value = SeedVal> {
    prop_oneof![(0u64..10_000).prop_map(SeedVal::Abs), (0u64..20).prop_map(SeedVal::Offset)]
}

fn spark_val() -> impl Strategy<Value = SparkVal> {
    prop_oneof![1 => Just(SparkVal::Off), 3 => (0u64..MAX_FRAMES).prop_map(SparkVal::At)]
}

/// Shrink value lists (last axis first) until the block has ≤ `MAX_CELLS` cells.
fn cap_cells(axes: &mut [AxisValues]) {
    let total = |a: &[AxisValues]| a.iter().map(|v| v.len()).product::<usize>();
    for k in (0..axes.len()).rev() {
        if total(axes) <= MAX_CELLS { break; }
        axes[k] = pick(&axes[k], 0);
    }
}

fn matrix_spec() -> impl Strategy<Value = MatrixSpec> {
    let ids = scene_ids().to_vec();
    let scenes = list(prop::sample::select(ids));
    let presets = prop::option::of(prop::sample::subsequence(PRESETS.to_vec(), 1..=2));
    let optional = (
        prop::option::of(list(seed_val())),
        prop::option::of(list(num(0.0, 600.0))),
        prop::option::of(list(num(0.0, 0.1))),
        prop::option::of(list(num(0.5, 2.0))),
        prop::option::of(list(spark_val())),
        prop::option::of(list(num(50.0, 500.0))),
    );
    let frames = list(1u64..=MAX_FRAMES);
    (scenes, presets, optional, frames).prop_map(
        |(scenes, presets, (seed, bath, gamma, morse, spark, photon), frames)| {
            let mut axes = vec![AxisValues::Scene(scenes)];
            if let Some(p) = presets {
                axes.push(AxisValues::Preset(p.into_iter().map(String::from).collect()));
            }
            if let Some(v) = seed { axes.push(AxisValues::Seed(v)); }
            if let Some(v) = bath { axes.push(AxisValues::Bath(v)); }
            if let Some(v) = gamma { axes.push(AxisValues::Gamma(v)); }
            if let Some(v) = morse { axes.push(AxisValues::Morse(v)); }
            // Photon requires a spark list without `off`.
            let spark_on = spark.as_ref().is_some_and(|s| !s.contains(&SparkVal::Off));
            if let Some(v) = spark { axes.push(AxisValues::Spark(v)); }
            if let (Some(v), true) = (photon, spark_on) { axes.push(AxisValues::Photon(v)); }
            axes.push(AxisValues::Frames(frames));
            cap_cells(&mut axes);
            let mut b = MatrixBlock::new("det", axes);
            b.detail = vec!["output".into(), "bond_list".into()];
            MatrixSpec { name: "determinism".into(), blocks: vec![b] }
        },
    )
}

// ── Property 41 ───────────────────────────────────────────────────────────────

// Feature: physics-platform-buildout, Property 41: Per-cell results do not depend on thread count or neighbouring cells
proptest! {
    #![proptest_config(ProptestConfig { cases: 32, ..ProptestConfig::default() })]

    #[test]
    fn per_cell_results_do_not_depend_on_threads_or_neighbours(spec in matrix_spec()) {
        let cat = Catalog::kernel();
        spec::validate(&spec, &cat).map_err(|e| TestCaseError::fail(e.to_string()))?;
        let n = spec.cell_count() as usize;
        prop_assert!((1..=MAX_CELLS).contains(&n));
        let dir = TempDir::new();

        let one = run(&dir.0, "t1", &spec, true);
        let many = run(&dir.0, "tn", &spec, false);
        prop_assert!(one.stderr.contains("threads=1"), "RAYON_NUM_THREADS=1 ignored: {}", one.stderr);
        prop_assert!(one.csv == many.csv, "CSV differs between 1 and default threads\nspec: {}", spec.to_json());
        prop_assert!(one.jsonl == many.jsonl, "JSONL differs between 1 and default threads\nspec: {}", spec.to_json());

        let lines: Vec<&str> = many.jsonl.lines().collect();
        prop_assert_eq!(lines.len(), n);
        for (k, line) in lines.iter().enumerate() {
            let full = Row::from_jsonl(line).map_err(TestCaseError::fail)?;
            let sub = sub_spec(&spec, &full.coords);
            prop_assert_eq!(sub.cell_count(), 1);
            let alone = run(&dir.0, &format!("c{k}"), &sub, false);
            let alone_lines: Vec<&str> = alone.jsonl.lines().collect();
            prop_assert_eq!(alone_lines.len(), 1);
            prop_assert_eq!(
                deterministic_line(alone_lines[0]), deterministic_line(line),
                "cell {:?} differs when run alone\nspec: {}", full.coords, spec.to_json()
            );
        }
    }
}

// ── Fixed example ─────────────────────────────────────────────────────────────

/// `sub_spec` keeps only the cell's value on every axis.
#[test]
fn sub_spec_selects_the_cells_values() {
    let spec = MatrixSpec::from_args("m", &["scene=knallgas", "preset=baseline,legacy-40a8639",
                                            "seed=+0,+1", "frames=5,6"]).unwrap();
    let cat = Catalog::kernel();
    let cells = spec::expand(&spec, &cat);
    let c = &cells[5];
    let sub = sub_spec(&spec, &c.coords);
    let one = spec::expand(&sub, &cat);
    assert_eq!(one.len(), 1);
    assert_eq!((&one[0].preset, one[0].seed, one[0].frames), (&c.preset, c.seed, c.frames));
    assert_eq!(sub.blocks[0].get(Axis::Seed).unwrap().len(), 1);
}
