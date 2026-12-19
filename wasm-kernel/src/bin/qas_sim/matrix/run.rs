//! Matrix_Sweep runner (Req 22.1, 22.7–22.12, 22.15, 22.19–22.20, 22.23–22.24).
//!
//! `main` turns the command line into a validated `MatrixSpec`, checks the
//! Cell_Cap, runs every cell on a Rayon pool, sorts the rows by integer
//! Cell_Coordinates, and writes CSV (and JSONL with `--matrix-out`).
//! Each cell builds its own `State` through `single::run_single_state`, so a
//! row depends only on its `Cell`, never on the thread or the other cells.

use super::row::{self, AtomsDetail, Captured, Row, Status, Traj};
use super::spec::{self, Axis, Catalog, Cell, MatrixSpec, CLI_BLOCK_ID};
use crate::args::Args;
use crate::{molecules, single};
use rayon::prelude::*;
use std::fs::File;
use std::io::{self, BufWriter, Write};
use std::panic::{catch_unwind, AssertUnwindSafe};

/// Cell_Cap without `--max-cells` (Req 22.10).
pub const DEFAULT_CAP: u64 = 512;

/// Options that apply to the whole sweep.
#[derive(Clone, Debug, Default)]
pub struct RunOpts {
    pub no_timing: bool,
}

/// Build the Matrix_Spec from `--matrix` or `--matrix-file`. Command-line
/// output flags and `--detail` apply to the `cli` block.
pub fn spec_from_args(a: &Args) -> Result<MatrixSpec, String> {
    if a.matrix_file.is_some() && !a.matrix.is_empty() {
        return Err("matrix: --matrix and --matrix-file cannot be combined".into());
    }
    if let Some(path) = &a.matrix_file {
        let text = std::fs::read_to_string(path).map_err(|e| format!("matrix: cannot read {path}: {e}"))?;
        return MatrixSpec::from_json(&text).map_err(|e| e.to_string());
    }
    let mut spec = MatrixSpec::from_args("matrix", &a.matrix).map_err(|e| e.to_string())?;
    for b in spec.blocks.iter_mut().filter(|b| b.id == CLI_BLOCK_ID) {
        b.output = a.output_names();
        b.detail = a.detail.clone();
    }
    Ok(spec)
}

/// `RunParams` for one cell. Axes absent from the block stay `None`, so the
/// cell is the same run as `qas_sim <scene> <frames>` with the equivalent
/// flags (Req 22.16).
pub fn cell_params(spec: &MatrixSpec, cell: &Cell, no_timing: bool) -> Result<single::RunParams, String> {
    let block = &spec.blocks[cell.block];
    let has = |a: Axis| block.get(a).is_some();
    let preset = crate::args::resolve_config(&cell.preset).ok_or_else(|| format!("unknown preset '{}'", cell.preset))?;
    let on = |n: &str| cell.output.iter().any(|o| o == n);
    Ok(single::RunParams {
        scene: cell.scene.clone(),
        preset,
        align: false, // Matrix_Cells run without display aids (Req 15.6)
        subatomic: false, // the scene's and preset's flags decide
        decay_scale: None, // every load's real half-lives
        decay_at: Vec::new(),
        xs_scale: None, // every load's tabulated cross sections
        range_scale: None, // every load's Range_Scale default
        seed: if has(Axis::Seed) { cell.seed } else { None },
        bath: has(Axis::Bath).then_some(cell.bath),
        gamma: has(Axis::Gamma).then_some(cell.gamma),
        morse: has(Axis::Morse).then_some(cell.morse),
        spark: cell.spark,
        legacy_spark: false,
        photon: cell.photon,
        commands: Vec::new(),
        frames: cell.frames,
        output: single::OutputFlags {
            csv: on("csv"), atoms: on("atoms"), bo: on("bo"), reaction: on("reaction"),
            bonds: on("bonds"), molecules: on("molecules"), events: on("events"), comp: false, ledger: false, particles: false, tracks: false, births: false, photolysis: false, trans: on("trans"), state_hash: on("state_hash"), obs: on("obs"), no_timing,
        },
    })
}

fn panic_message(p: Box<dyn std::any::Any + Send>) -> String {
    let msg = p.downcast_ref::<&str>().map(|s| s.to_string())
        .or_else(|| p.downcast_ref::<String>().cloned())
        .unwrap_or_else(|| "unknown panic".into());
    format!("panic: {msg}")
}

/// Test hook: `QAS_FORCE_CELL_ERROR=<cell index>` makes that cell fail, so the
/// CLI tests can exercise the `error` row path (no valid spec fails otherwise).
fn forced_error(cell: usize) -> bool {
    std::env::var("QAS_FORCE_CELL_ERROR").ok().and_then(|v| v.trim().parse::<usize>().ok()) == Some(cell)
}

/// Run one cell; a returned `Err` or a panic becomes an `error` row (Req 22.23).
pub fn run_cell(spec: &MatrixSpec, cell: &Cell, no_timing: bool) -> Row {
    let want = |d: &str| cell.detail.iter().any(|x| x == d);
    let (mut out, mut err) = (Vec::<u8>::new(), Vec::<u8>::new());
    let mut init = None;
    let result = catch_unwind(AssertUnwindSafe(|| {
        if forced_error(cell.cell) { return Err(format!("forced error (QAS_FORCE_CELL_ERROR={})", cell.cell)); }
        let p = cell_params(spec, cell, no_timing)?;
        let mut probe = single::CellProbe::default();
        let stride = spec::traj_stride(&cell.detail);
        probe.traj_stride = stride.unwrap_or(0);
        let st = single::run_single_state(&p, &mut out, &mut err, &mut probe, &mut |st| {
            if want("atoms") { init = Some(molecules::atom_list(st)); }
        })?;
        let mut r = Row::from_probe(cell, &probe.view(), molecules::bond_counts(&st), molecules::formulas(&st));
        if want("atoms") {
            r.detail.atoms = Some(AtomsDetail { init: init.take().unwrap_or_default(),
                                                final_: molecules::atom_list(&st) });
        }
        if want("bond_list") { r.detail.bond_list = Some(molecules::bond_list(&st)); }
        if want("molecules") { r.detail.molecules = Some(molecules::dipoles(&st)); }
        if let Some(stride) = stride {
            r.detail.traj = Some(Traj { stride, frames: std::mem::take(&mut probe.traj) });
        }
        Ok::<Row, String>(r)
    }));
    let mut r = match result {
        Ok(Ok(r)) => r,
        Ok(Err(e)) => Row::error(cell, &e),
        Err(p) => Row::error(cell, &panic_message(p)),
    };
    if want("output") {
        r.detail.output = Some(Captured {
            stdout: String::from_utf8_lossy(&out).into_owned(),
            stderr: String::from_utf8_lossy(&err).into_owned(),
        });
    }
    r
}

/// Run every cell on `pool` (built from `--threads`, else `RAYON_NUM_THREADS`
/// or the core count) and return the rows in Cell_Coordinates
/// order with the exit code: 1 if any row has status `error`.
pub fn run_matrix(spec: &MatrixSpec, cells: &[Cell], pool: &rayon::ThreadPool, opts: &RunOpts) -> (Vec<Row>, i32) {
    let mut rows: Vec<Row> = pool.install(|| {
        cells.par_iter().map(|c| run_cell(spec, c, opts.no_timing)).collect()
    });
    rows.sort_by_key(|r| r.coords);
    let code = if rows.iter().any(|r| r.status == Status::Error) { 1 } else { 0 };
    (rows, code)
}

/// `--dry-run` line: Cell_Coordinates, then the effective axis values.
pub fn dry_run_line(c: &Cell) -> String {
    let coords: Vec<String> = c.coords.iter().map(|n| n.to_string()).collect();
    let opt = |v: Option<String>| v.unwrap_or_else(|| "-".into());
    format!("{}\t{}\t[{}]\tscene={} preset={} seed={} bath={} gamma={} morse={} spark={} photon={} frames={}",
        c.block_id, c.cell, coords.join(","), c.scene, c.preset, opt(c.seed.map(|s| s.to_string())),
        row::fmt_f64(c.bath), row::fmt_f64(c.gamma), row::fmt_f64(c.morse),
        c.spark.map(|s| s.to_string()).unwrap_or_else(|| "off".into()),
        opt(c.photon.map(row::fmt_f64)), c.frames)
}

pub fn write_csv(w: &mut dyn Write, rows: &[Row]) -> io::Result<()> {
    let cols = row::write_csv_header(w, rows)?;
    for r in rows { writeln!(w, "{}", row::row_to_csv(r, &cols))?; }
    w.flush()
}

pub fn write_jsonl(w: &mut dyn Write, rows: &[Row]) -> io::Result<()> {
    for r in rows { writeln!(w, "{}", row::row_to_jsonl(r))?; }
    w.flush()
}

fn write_file(path: &str, f: impl FnOnce(&mut dyn Write) -> io::Result<()>) -> Result<(), String> {
    let file = File::create(path).map_err(|e| format!("matrix: cannot create {path}: {e}"))?;
    f(&mut BufWriter::new(file)).map_err(|e| format!("matrix: cannot write {path}: {e}"))
}

/// The Matrix_Sweep entry point; returns the process exit code.
pub fn main(a: &Args) -> i32 {
    let fail = |m: &str| { eprintln!("{m}"); 1 };
    let sweeps = a.sweep_flags();
    if !sweeps.is_empty() {
        let m = if a.matrix_file.is_some() { "--matrix-file" } else { "--matrix" };
        return fail(&format!("matrix: {m} cannot be combined with {}", sweeps.join(", ")));
    }
    let spec = match spec_from_args(a) { Ok(s) => s, Err(e) => return fail(&e) };
    let cat = Catalog::kernel();
    if let Err(e) = spec::validate(&spec, &cat) { return fail(&e.to_string()); }

    let cap = a.max_cells.unwrap_or(DEFAULT_CAP);
    let n = spec.cell_count();
    let pool = match rayon::ThreadPoolBuilder::new().num_threads(a.threads.unwrap_or(0)).build() {
        Ok(p) => p,
        Err(e) => return fail(&format!("matrix: cannot start worker threads: {e}")),
    };
    eprintln!("matrix cells={n} cap={cap} blocks={} threads={}", spec.blocks.len(), pool.current_num_threads());
    if n > cap {
        return fail(&format!("matrix: {n} cells exceed the cap of {cap}; pass --max-cells {n} to run them"));
    }
    let cells = spec::expand(&spec, &cat);
    if a.dry_run {
        let mut out = io::stdout().lock();
        for c in &cells { let _ = writeln!(out, "{}", dry_run_line(c)); }
        return 0;
    }

    let opts = RunOpts { no_timing: a.no_timing };
    let (rows, code) = run_matrix(&spec, &cells, &pool, &opts);
    for r in rows.iter().filter(|r| r.status == Status::Error) {
        eprintln!("matrix: cell {} [{}] failed: {}", r.cell, r.block, r.error.as_deref().unwrap_or(""));
    }
    let written = match &a.matrix_out {
        Some(prefix) => write_file(&format!("{prefix}.csv"), |w| write_csv(w, &rows))
            .and_then(|_| write_file(&format!("{prefix}.jsonl"), |w| write_jsonl(w, &rows))),
        None => write_csv(&mut BufWriter::new(io::stdout().lock()), &rows)
            .map_err(|e| format!("matrix: cannot write stdout: {e}")),
    };
    if let Err(e) = written { return fail(&e); }
    code
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::args::parse;

    fn spec_of(argv: &[&str]) -> (MatrixSpec, Vec<Cell>) {
        let spec = spec_from_args(&parse(argv).unwrap()).unwrap();
        let cat = Catalog::kernel();
        spec::validate(&spec, &cat).unwrap();
        let cells = spec::expand(&spec, &cat);
        (spec, cells)
    }

    fn pool(n: usize) -> rayon::ThreadPool { rayon::ThreadPoolBuilder::new().num_threads(n).build().unwrap() }

    #[test]
    fn rows_are_sorted_and_identical_across_thread_counts() {
        let (spec, cells) = spec_of(&["--matrix", "scene=knallgas", "preset=baseline,legacy-40a8639",
                                      "seed=+0,+1", "frames=15", "--detail", "output,atoms,bond_list"]);
        let opts = RunOpts { no_timing: true };
        let (a, ca) = run_matrix(&spec, &cells, &pool(1), &opts);
        let (b, cb) = run_matrix(&spec, &cells, &pool(4), &opts);
        assert_eq!((ca, cb), (0, 0));
        assert_eq!(a.len(), 4);
        assert_eq!(a, b);
        assert!(a.windows(2).all(|w| w[0].coords < w[1].coords));
        let r = &a[0];
        assert!(r.state_hash.is_some() && r.frame_ms_mean.is_none() && !r.products.is_empty());
        let atoms = r.detail.atoms.as_ref().unwrap();
        assert_eq!(atoms.init.len(), atoms.final_.len());
        assert_ne!(atoms.init, atoms.final_);
        assert_eq!(r.detail.bond_list.as_ref().unwrap().len() as u32, r.bonds.values().sum::<u32>());
        assert_eq!(r.detail.output.as_ref().unwrap().stdout.lines().count(), 16);
    }

    #[test]
    fn single_cell_matches_run_single() {
        let (spec, cells) = spec_of(&["--matrix", "scene=knallgas", "frames=12", "spark=4",
                                      "--detail", "output", "--reaction"]);
        let r = run_cell(&spec, &cells[0], true);
        let p = parse(&["knallgas", "12", "--spark-at", "4", "--reaction", "--no-timing"]).unwrap();
        let (mut o, mut e, mut probe) = (Vec::new(), Vec::new(), single::CellProbe::default());
        single::run_single(&single::RunParams::from_args(&p), &mut o, &mut e, &mut probe).unwrap();
        let out = r.detail.output.unwrap();
        assert_eq!(out.stdout.as_bytes(), o.as_slice());
        assert_eq!(out.stderr.as_bytes(), e.as_slice());
        assert_eq!(r.state_hash, Some(probe.state_hash));
        assert!(r.spark_fired);
    }

    #[test]
    fn molecules_line_equals_row_products() {
        let (spec, cells) = spec_of(&["--matrix", "scene=knallgas", "frames=60", "spark=5",
                                      "--detail", "output", "--molecules"]);
        assert!(cell_params(&spec, &cells[0], true).unwrap().output.molecules);
        let r = run_cell(&spec, &cells[0], true);
        let p = parse(&["knallgas", "60", "--spark-at", "5", "--molecules", "--no-timing"]).unwrap();
        let (mut o, mut e, mut probe) = (Vec::new(), Vec::new(), single::CellProbe::default());
        single::run_single(&single::RunParams::from_args(&p), &mut o, &mut e, &mut probe).unwrap();
        let e = String::from_utf8(e).unwrap();
        assert_eq!(r.detail.output.unwrap().stderr, e);
        let line = e.lines().find_map(|l| l.strip_prefix("  molecules  ")).expect("molecules line");
        let parsed: row::Counts = line.split(' ').map(|kv| {
            let (k, v) = kv.split_once(':').unwrap();
            (k.to_string(), v.parse().unwrap())
        }).collect();
        assert!(!parsed.is_empty());
        assert_eq!(parsed, r.products);
    }
    #[test]
    fn traj_detail_is_strided_and_leaves_the_run_unchanged() {
        let (spec, cells) = spec_of(&["--matrix", "scene=knallgas", "frames=12", "spark=4",
                                      "--detail", "output,atoms,traj:5"]);
        let r = run_cell(&spec, &cells[0], true);
        let (plain_spec, plain) = spec_of(&["--matrix", "scene=knallgas", "frames=12", "spark=4",
                                            "--detail", "output,atoms"]);
        let p = run_cell(&plain_spec, &plain[0], true);
        assert_eq!((r.state_hash, &r.detail.output, &r.detail.atoms), (p.state_hash, &p.detail.output, &p.detail.atoms));
        assert!(p.detail.traj.is_none());
        let t = r.detail.traj.as_ref().unwrap();
        assert_eq!(t.stride, 5);
        assert_eq!(t.frames.iter().map(|f| f.frame).collect::<Vec<_>>(), [0, 5, 10]);
        let atoms = r.detail.atoms.as_ref().unwrap();
        let n = atoms.init.len();
        for f in &t.frames {
            assert_eq!((f.i.len(), f.el.len(), f.pos.len(), f.vel.len(), f.q.len()), (n, n, 3 * n, 3 * n, n));
            assert!(f.comp.is_none());
        }
        let f0 = &t.frames[0];
        for (k, a) in atoms.init.iter().enumerate() {
            assert_eq!((f0.i[k], f0.el[k].as_str(), f0.pos[3*k], f0.pos[3*k+1], f0.pos[3*k+2]),
                       (a.i, a.el.as_str(), a.x, a.y, a.z));
        }
        assert_ne!(t.frames[1].pos, f0.pos);
        assert_eq!(Row::from_jsonl(&row::row_to_jsonl(&r)).unwrap(), r);
    }

    #[test]
    fn failing_cell_gives_error_row() {
        let (spec, cells) = spec_of(&["--matrix", "scene=knallgas", "frames=3", "--detail", "output"]);
        let mut bad = cells[0].clone();
        bad.preset = "no-such-preset".into();
        let r = run_cell(&spec, &bad, true);
        assert_eq!(r.status, Status::Error);
        assert!(r.error.as_deref().unwrap().contains("no-such-preset"));
        assert!(r.detail.output.is_some());
    }

    #[test]
    fn cli_flags_apply_to_cli_block() {
        let (spec, cells) = spec_of(&["--matrix", "scene=knallgas", "frames=2", "--bonds", "--detail", "atoms"]);
        assert_eq!(spec.blocks[0].output, ["bonds"]);
        assert_eq!(cells[0].detail, ["atoms"]);
        let p = cell_params(&spec, &cells[0], false).unwrap();
        assert!(p.output.bonds && !p.legacy_spark);
        assert_eq!((p.seed, p.bath, p.gamma, p.morse), (None, None, None, None));
        assert!(dry_run_line(&cells[0]).starts_with("cli\t0\t[0,0,0,0,0,0,0,0,0,0]\tscene=knallgas"));
    }
}
