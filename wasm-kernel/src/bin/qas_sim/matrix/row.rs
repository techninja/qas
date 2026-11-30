//! Matrix_Row (Req 22.17–22.21): one result row per Matrix_Cell, written as
//! CSV and JSONL, and parsed back.
//!
//! Pure: no `State`. It needs only `super::spec` (for `Axis` and `Cell`) and
//! serde_json, so integration tests include it next to `spec.rs`:
//!
//! ```ignore
//! #[path = "../src/bin/qas_sim/matrix/spec.rs"] mod spec;
//! #[path = "../src/bin/qas_sim/matrix/row.rs"]  mod row;
//! ```
//!
//! (both at the test crate root, built with `--features cli`). The binary
//! turns a `single::CellProbe` into a `ProbeView` and the final `State` into
//! the `bonds`/`products` maps (`molecules.rs`) before calling `from_probe`.
//!
//! ## CSV
//! RFC 4180: fields separated by `,`, records by `\n`. A field that contains
//! `,`, `"`, `\r`, or `\n` is wrapped in `"` with inner `"` doubled; no other
//! field is quoted. An empty field is an absent value (`None`, a missing map
//! key, or an empty `products`). Floats use the shortest round-trip form
//! (`298.0`, `1e-7`); non-finite floats are written as absent. The column set
//! is `SCALAR_COLUMNS`, then `bonds.<A-B>`, `formed.<A-B>`, `broken.<A-B>`
//! (each the sorted union of keys over all rows written), then `products`
//! as `F:n;F:n` sorted by formula. `detail` is JSONL-only.
//!
//! ## `traj` detail
//! `"traj":{"stride":N,"frames":[{"frame":k,"i":[..],"el":[..],"pos":[x0,y0,z0,..],
//! "vel":[..],"q":[..],"comp":null}]}`: frame 0, then every N printed frames;
//! atoms in slot order. `comp` is `null` or `{"z","n","ne","formal"}` lists
//! (filled in Phase C). Non-finite floats are written as `null` and read as NaN.
//!
//! ## JSONL
//! One object per line, keys in the order of the design's Matrix_Row example,
//! absent values as `null`, then the requested `detail` items.
//!
//! An `error` of `Some("")` is written the same as `None`; keep messages
//! non-empty.
#![allow(dead_code)]

use super::spec::{Axis, Cell};
use serde_json::Value;
use std::collections::BTreeMap;
use std::io::{self, Write};

/// Number of Cell_Coordinates: block index, then one index per axis.
pub const N_COORDS: usize = 1 + Axis::COUNT;

/// Pair-type or formula map with deterministic (sorted) key order.
pub type Counts = BTreeMap<String, u32>;

// ── Types ─────────────────────────────────────────────────────────────────────

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Status { Ok, Error }

impl Status {
    pub fn as_str(self) -> &'static str { match self { Status::Ok => "ok", Status::Error => "error" } }
    pub fn parse(s: &str) -> Option<Status> {
        match s { "ok" => Some(Status::Ok), "error" => Some(Status::Error), _ => None }
    }
}

/// One atom of a `detail: atoms` snapshot.
#[derive(Clone, Debug, PartialEq)]
pub struct AtomRec { pub i: usize, pub el: String, pub x: f64, pub y: f64, pub z: f64 }

/// One reported bond of `detail: bond_list`; `pair` is `"A-B"`.
#[derive(Clone, Debug, PartialEq)]
pub struct BondRec { pub i: usize, pub j: usize, pub pair: String }

/// One molecule of `detail: molecules` (Req 24.1): Hill formula, slots
/// (ascending), net charge (e) and |μ| (D) of the final state.
#[derive(Clone, Debug, PartialEq)]
pub struct MolRec { pub formula: String, pub atoms: Vec<usize>, pub q: f64, pub dipole_d: f64 }

/// Captured standard output and standard error of a cell.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Captured { pub stdout: String, pub stderr: String }

/// Frame-0 and final atoms.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct AtomsDetail { pub init: Vec<AtomRec>, pub final_: Vec<AtomRec> }

/// Per-atom composition of a `traj` frame (design D11), in slot order. The
/// kernel has no composition buffers yet, so frames carry `None` until
/// Phase C fills them.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct TrajComp { pub z: Vec<u8>, pub n: Vec<i16>, pub ne: Vec<u8>, pub formal: Vec<i8> }

/// One frame of `detail: traj:<stride>`: active atoms in slot order.
/// `pos` and `vel` are flat `[x0, y0, z0, x1, …]` (pm, pm/fs); `q` is the
/// per-atom partial charge (e).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct TrajFrame {
    /// Printed-frame index: 0 is the state before the first step.
    pub frame: u64,
    pub i: Vec<usize>,
    pub el: Vec<String>,
    pub pos: Vec<f64>,
    pub vel: Vec<f64>,
    pub q: Vec<f64>,
    pub comp: Option<TrajComp>,
}

/// `detail: traj:<stride>`: frame 0, then every `stride` printed frames.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Traj { pub stride: u64, pub frames: Vec<TrajFrame> }

/// Detail items requested by the block (Req 22.18). `None` = not requested.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Detail {
    pub output: Option<Captured>,
    pub atoms: Option<AtomsDetail>,
    pub bond_list: Option<Vec<BondRec>>,
    pub traj: Option<Traj>,
    /// `detail: molecules`: per-molecule net charge and `dipole_D`.
    pub molecules: Option<Vec<MolRec>>,
}

/// One Matrix_Row (Req 22.17).
#[derive(Clone, Debug, PartialEq)]
pub struct Row {
    pub block: String,
    pub cell: usize,
    pub coords: [usize; N_COORDS],
    pub scene: String,
    pub preset: String,
    pub seed: Option<u64>,
    pub bath: f64,
    pub gamma: f64,
    pub morse: f64,
    pub spark: Option<u64>,
    pub photon: Option<f64>,
    pub frames: u64,
    pub ke_ratio_final: Option<f64>,
    pub ke_ratio_mean: Option<f64>,
    /// Observables fields (Req 22.17). `t_mean_k` and `p_mean_bar` average
    /// over the block's `obs_window` (printed-frame indices `[start, end)`),
    /// else all frames; `etot0_kj` is E_tot before the first printed frame.
    pub t_final_k: Option<f64>,
    pub t_mean_k: Option<f64>,
    pub p_mean_bar: Option<f64>,
    pub etot0_kj: Option<f64>,
    pub etot_final_kj: Option<f64>,
    pub etot_drift_max: Option<f64>,
    /// Final reported bonds by `"A-B"`.
    pub bonds: Counts,
    pub formed: Counts,
    pub broken: Counts,
    /// Final molecule formulas (Hill order) → count.
    pub products: Counts,
    pub frame_ms_mean: Option<f64>,
    pub frame_ms_p95: Option<f64>,
    pub spark_fired: bool,
    pub state_hash: Option<u64>,
    pub overflow: u64,
    /// Charge_Model the scene ran (`sqe::model_used`), only under a
    /// Charge_Model preset. JSONL only (`charge_model_used`), omitted when
    /// None; not a CSV column.
    pub charge_model_used: Option<String>,
    pub status: Status,
    pub error: Option<String>,
    pub detail: Detail,
}

/// What `from_probe` reads from a finished cell (a borrowed `single::CellProbe`).
#[derive(Clone, Copy, Debug)]
pub struct ProbeView<'a> {
    pub ke_ratio: &'a [f64],
    pub frame_ms: &'a [f64],
    pub formed: &'a Counts,
    pub broken: &'a Counts,
    pub spark_fired: bool,
    pub state_hash: u64,
    /// Observables per printed frame.
    pub t_k: &'a [f64],
    pub p_bar: &'a [f64],
    pub etot: &'a [f64],
    /// E_tot at frame 0; `None` falls back to the first printed frame.
    pub etot0: Option<f64>,
    pub overflow: u64,
    /// `sqe::model_used` of a Charge_Model run; None without one.
    pub charge_model_used: Option<&'a str>,
}
/// `v[start..end]` clamped to `v`; all of `v` without a window.
fn window(v: &[f64], w: Option<(u64, u64)>) -> &[f64] {
    match w {
        Some((a, z)) => {
            let a = usize::try_from(a).unwrap_or(usize::MAX).min(v.len());
            let z = usize::try_from(z).unwrap_or(usize::MAX).clamp(a, v.len());
            &v[a..z]
        }
        None => v,
    }
}
/// max over frames of |E(t) − E(0)| / |E(0)|; `None` without frames or when E(0) is 0.
fn drift_max(e0: Option<f64>, etot: &[f64]) -> Option<f64> {
    let e0 = e0.filter(|e| *e != 0.0)?;
    if etot.is_empty() { return None; }
    finite(etot.iter().fold(0.0f64, |m, e| m.max((e - e0).abs() / e0.abs())))
}
fn finite(x: f64) -> Option<f64> { x.is_finite().then_some(x) }

fn mean(v: &[f64]) -> Option<f64> {
    if v.is_empty() { None } else { finite(v.iter().sum::<f64>() / v.len() as f64) }
}

/// Nearest-rank 95th percentile.
fn p95(v: &[f64]) -> Option<f64> {
    if v.is_empty() { return None; }
    let mut s = v.to_vec();
    s.sort_by(|a, b| a.total_cmp(b));
    let k = ((0.95 * s.len() as f64).ceil() as usize).clamp(1, s.len()) - 1;
    finite(s[k])
}

impl Row {
    /// Row with the cell's coordinates and effective values, no metrics, status ok.
    pub fn for_cell(cell: &Cell) -> Row {
        Row {
            block: cell.block_id.clone(), cell: cell.cell, coords: cell.coords,
            scene: cell.scene.clone(), preset: cell.preset.clone(), seed: cell.seed,
            bath: cell.bath, gamma: cell.gamma, morse: cell.morse, spark: cell.spark,
            photon: cell.photon, frames: cell.frames,
            ke_ratio_final: None, ke_ratio_mean: None,
            t_final_k: None, t_mean_k: None, p_mean_bar: None,
            etot0_kj: None, etot_final_kj: None, etot_drift_max: None,
            bonds: Counts::new(), formed: Counts::new(), broken: Counts::new(), products: Counts::new(),
            frame_ms_mean: None, frame_ms_p95: None, spark_fired: false, state_hash: None,
            overflow: 0, charge_model_used: None, status: Status::Ok, error: None, detail: Detail::default(),
        }
    }

    /// Row of a finished cell. `bonds` and `products` come from the final
    /// state (`molecules::bond_counts`, `molecules::formulas`). `detail` is
    /// left for the caller.
    pub fn from_probe(cell: &Cell, p: &ProbeView, bonds: Counts, products: Counts) -> Row {
        let mut r = Row::for_cell(cell);
        r.ke_ratio_final = p.ke_ratio.last().copied().and_then(finite);
        r.ke_ratio_mean = mean(p.ke_ratio);
        r.bonds = bonds;
        r.formed = p.formed.clone();
        r.broken = p.broken.clone();
        r.products = products;
        r.frame_ms_mean = mean(p.frame_ms);
        r.frame_ms_p95 = p95(p.frame_ms);
        r.spark_fired = p.spark_fired;
        r.state_hash = Some(p.state_hash);
        r.t_final_k = p.t_k.last().copied().and_then(finite);
        r.t_mean_k = mean(window(p.t_k, cell.obs_window));
        r.p_mean_bar = mean(window(p.p_bar, cell.obs_window));
        let e0 = p.etot0.or_else(|| p.etot.first().copied()).and_then(finite);
        r.etot0_kj = e0;
        r.etot_final_kj = p.etot.last().copied().and_then(finite);
        r.etot_drift_max = drift_max(e0, p.etot);
        r.overflow = p.overflow;
        r.charge_model_used = p.charge_model_used.map(str::to_string);
        r
    }

    /// Row of a failed cell (Req 22.23). An empty message becomes `"error"`.
    pub fn error(cell: &Cell, msg: &str) -> Row {
        let mut r = Row::for_cell(cell);
        r.status = Status::Error;
        r.error = Some(if msg.is_empty() { "error".to_string() } else { msg.to_string() });
        r
    }
}

// ── Columns ───────────────────────────────────────────────────────────────────

/// Fixed CSV columns before the map columns, in output order.
pub const SCALAR_COLUMNS: &[&str] = &[
    "block", "cell",
    "i_block", "i_scene", "i_preset", "i_seed", "i_bath", "i_gamma", "i_morse", "i_spark", "i_photon", "i_frames",
    "scene", "preset", "seed", "bath", "gamma", "morse", "spark", "photon", "frames",
    "ke_ratio_final", "ke_ratio_mean", "t_final_k", "t_mean_k", "p_mean_bar",
    "etot0_kj", "etot_final_kj", "etot_drift_max",
    "frame_ms_mean", "frame_ms_p95", "spark_fired", "state_hash", "overflow", "status", "error",
];

/// Map prefixes in column order.
pub const MAP_PREFIXES: [&str; 3] = ["bonds", "formed", "broken"];

/// Pair-type keys of the `bonds.*`, `formed.*`, `broken.*` columns.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct MapColumns {
    pub bonds: Vec<String>,
    pub formed: Vec<String>,
    pub broken: Vec<String>,
}

impl MapColumns {
    /// Sorted union of each map's keys over `rows`.
    pub fn from_rows(rows: &[Row]) -> MapColumns {
        let union = |f: fn(&Row) -> &Counts| {
            let mut s = std::collections::BTreeSet::new();
            for r in rows { s.extend(f(r).keys().cloned()); }
            s.into_iter().collect::<Vec<_>>()
        };
        MapColumns { bonds: union(|r| &r.bonds), formed: union(|r| &r.formed), broken: union(|r| &r.broken) }
    }

    fn groups(&self) -> [(&'static str, &Vec<String>); 3] {
        [("bonds", &self.bonds), ("formed", &self.formed), ("broken", &self.broken)]
    }

    /// Every CSV column name in order.
    pub fn header(&self) -> Vec<String> {
        let mut h: Vec<String> = SCALAR_COLUMNS.iter().map(|s| s.to_string()).collect();
        for (p, keys) in self.groups() { h.extend(keys.iter().map(|k| format!("{p}.{k}"))); }
        h.push("products".to_string());
        h
    }
}

fn row_map<'a>(r: &'a Row, prefix: &str) -> &'a Counts {
    match prefix { "bonds" => &r.bonds, "formed" => &r.formed, _ => &r.broken }
}

// ── CSV ───────────────────────────────────────────────────────────────────────

/// One CSV field, quoted when it contains `,`, `"`, `\r`, or `\n`.
pub fn csv_field(s: &str) -> String {
    if s.contains([',', '"', '\r', '\n']) { format!("\"{}\"", s.replace('"', "\"\"")) } else { s.to_string() }
}

/// Shortest round-trip text of a finite float; empty otherwise.
pub fn fmt_f64(x: f64) -> String {
    if x.is_finite() { serde_json::to_string(&x).expect("finite f64 serializes") } else { String::new() }
}

fn opt_f(x: Option<f64>) -> String { x.map(fmt_f64).unwrap_or_default() }
fn opt_u(x: Option<u64>) -> String { x.map(|n| n.to_string()).unwrap_or_default() }
fn hash_hex(h: u64) -> String { format!("{h:016x}") }

/// `F:n;F:n` in key order.
pub fn products_field(p: &Counts) -> String {
    p.iter().map(|(k, v)| format!("{k}:{v}")).collect::<Vec<_>>().join(";")
}

/// Compute the map columns from `rows`, write the header line, and return the
/// columns to pass to `row_to_csv` for each of those rows.
pub fn write_csv_header(w: &mut dyn Write, rows: &[Row]) -> io::Result<MapColumns> {
    let cols = MapColumns::from_rows(rows);
    let h: Vec<String> = cols.header().iter().map(|c| csv_field(c)).collect();
    writeln!(w, "{}", h.join(","))?;
    Ok(cols)
}

/// One CSV record (no trailing newline). Keys of `r` missing from `cols` are dropped.
pub fn row_to_csv(r: &Row, cols: &MapColumns) -> String {
    let mut f: Vec<String> = Vec::with_capacity(SCALAR_COLUMNS.len() + 16);
    f.push(csv_field(&r.block));
    f.push(r.cell.to_string());
    f.extend(r.coords.iter().map(|c| c.to_string()));
    f.push(csv_field(&r.scene));
    f.push(csv_field(&r.preset));
    f.push(opt_u(r.seed));
    f.push(fmt_f64(r.bath));
    f.push(fmt_f64(r.gamma));
    f.push(fmt_f64(r.morse));
    f.push(opt_u(r.spark));
    f.push(opt_f(r.photon));
    f.push(r.frames.to_string());
    for x in [r.ke_ratio_final, r.ke_ratio_mean, r.t_final_k, r.t_mean_k, r.p_mean_bar,
              r.etot0_kj, r.etot_final_kj, r.etot_drift_max, r.frame_ms_mean, r.frame_ms_p95] {
        f.push(opt_f(x));
    }
    f.push(r.spark_fired.to_string());
    f.push(r.state_hash.map(hash_hex).unwrap_or_default());
    f.push(r.overflow.to_string());
    f.push(r.status.as_str().to_string());
    f.push(csv_field(r.error.as_deref().unwrap_or("")));
    for (p, keys) in cols.groups() {
        let m = row_map(r, p);
        f.extend(keys.iter().map(|k| m.get(k).map(|v| v.to_string()).unwrap_or_default()));
    }
    f.push(csv_field(&products_field(&r.products)));
    f.join(",")
}

/// Split one RFC 4180 record into fields. One trailing `\n` or `\r\n` is
/// ignored; quoted fields may contain `,`, `""`, and line breaks.
pub fn parse_csv_record(text: &str) -> Result<Vec<String>, String> {
    let text = text.strip_suffix('\n').map(|t| t.strip_suffix('\r').unwrap_or(t)).unwrap_or(text);
    let mut fields = Vec::new();
    let mut cur = String::new();
    let (mut in_q, mut quoted) = (false, false);
    let mut it = text.chars().peekable();
    while let Some(c) = it.next() {
        if in_q {
            if c == '"' {
                if it.peek() == Some(&'"') { cur.push('"'); it.next(); } else { in_q = false; }
            } else { cur.push(c); }
            continue;
        }
        match c {
            ',' => { fields.push(std::mem::take(&mut cur)); quoted = false; }
            '"' if cur.is_empty() && !quoted => { in_q = true; quoted = true; }
            '"' => return Err("csv: stray quote in unquoted field".into()),
            '\r' | '\n' => return Err("csv: line break outside quotes".into()),
            _ if quoted => return Err("csv: text after closing quote".into()),
            _ => cur.push(c),
        }
    }
    if in_q { return Err("csv: unterminated quoted field".into()); }
    fields.push(cur);
    Ok(fields)
}

fn parse_num<T: std::str::FromStr>(name: &str, s: &str) -> Result<T, String> {
    s.parse().map_err(|_| format!("{name}: cannot parse '{s}'"))
}

fn opt<T: std::str::FromStr>(name: &str, s: &str) -> Result<Option<T>, String> {
    if s.is_empty() { Ok(None) } else { parse_num(name, s).map(Some) }
}

fn parse_hash(s: &str) -> Result<Option<u64>, String> {
    if s.is_empty() { return Ok(None); }
    u64::from_str_radix(s, 16).map(Some).map_err(|_| format!("state_hash: cannot parse '{s}'"))
}

fn parse_products(s: &str) -> Result<Counts, String> {
    let mut m = Counts::new();
    if s.is_empty() { return Ok(m); }
    for item in s.split(';') {
        let (k, v) = item.rsplit_once(':').ok_or_else(|| format!("products: bad item '{item}'"))?;
        m.insert(k.to_string(), parse_num("products", v)?);
    }
    Ok(m)
}

impl Row {
    /// Parse a CSV record against its header record. `detail` is empty.
    pub fn from_csv(header: &str, record: &str) -> Result<Row, String> {
        let names = parse_csv_record(header)?;
        let vals = parse_csv_record(record)?;
        if names.len() != vals.len() {
            return Err(format!("csv: {} fields for {} columns", vals.len(), names.len()));
        }
        let by: BTreeMap<&str, &str> = names.iter().map(|s| s.as_str()).zip(vals.iter().map(|s| s.as_str())).collect();
        let get = |k: &str| by.get(k).copied().ok_or_else(|| format!("csv: missing column '{k}'"));
        let f = |k: &str| -> Result<Option<f64>, String> { opt(k, get(k)?) };
        let req = |k: &str| -> Result<f64, String> { f(k)?.ok_or_else(|| format!("{k}: empty")) };
        let mut coords = [0usize; N_COORDS];
        for (c, name) in coords.iter_mut().zip(&SCALAR_COLUMNS[2..2 + N_COORDS]) {
            *c = parse_num(name, get(name)?)?;
        }
        let mut maps: [Counts; 3] = Default::default();
        for (name, v) in names.iter().zip(&vals) {
            let Some((p, key)) = name.split_once('.') else { continue };
            let Some(gi) = MAP_PREFIXES.iter().position(|x| *x == p) else { continue };
            if !v.is_empty() { maps[gi].insert(key.to_string(), parse_num(name, v)?); }
        }
        let [bonds, formed, broken] = maps;
        let status = get("status")?;
        let error = get("error")?;
        Ok(Row {
            block: get("block")?.to_string(),
            cell: parse_num("cell", get("cell")?)?,
            coords,
            scene: get("scene")?.to_string(),
            preset: get("preset")?.to_string(),
            seed: opt("seed", get("seed")?)?,
            bath: req("bath")?, gamma: req("gamma")?, morse: req("morse")?,
            spark: opt("spark", get("spark")?)?,
            photon: f("photon")?,
            frames: parse_num("frames", get("frames")?)?,
            ke_ratio_final: f("ke_ratio_final")?, ke_ratio_mean: f("ke_ratio_mean")?,
            t_final_k: f("t_final_k")?, t_mean_k: f("t_mean_k")?, p_mean_bar: f("p_mean_bar")?,
            etot0_kj: f("etot0_kj")?, etot_final_kj: f("etot_final_kj")?, etot_drift_max: f("etot_drift_max")?,
            bonds, formed, broken,
            products: parse_products(get("products")?)?,
            frame_ms_mean: f("frame_ms_mean")?, frame_ms_p95: f("frame_ms_p95")?,
            spark_fired: parse_num("spark_fired", get("spark_fired")?)?,
            state_hash: parse_hash(get("state_hash")?)?,
            overflow: parse_num("overflow", get("overflow")?)?,
            charge_model_used: None,
            status: Status::parse(status).ok_or_else(|| format!("status: '{status}'"))?,
            error: (!error.is_empty()).then(|| error.to_string()),
            detail: Detail::default(),
        })
    }
}

// ── JSONL ─────────────────────────────────────────────────────────────────────

fn js(s: &str) -> String { serde_json::to_string(s).expect("string serializes") }
fn jf(x: f64) -> String { if x.is_finite() { fmt_f64(x) } else { "null".into() } }
fn jof(x: Option<f64>) -> String { x.map(jf).unwrap_or_else(|| "null".into()) }
fn jou(x: Option<u64>) -> String { x.map(|n| n.to_string()).unwrap_or_else(|| "null".into()) }
fn jmap(m: &Counts) -> String {
    let items: Vec<String> = m.iter().map(|(k, v)| format!("{}:{v}", js(k))).collect();
    format!("{{{}}}", items.join(","))
}
fn jatoms(v: &[AtomRec]) -> String {
    let items: Vec<String> = v.iter().map(|a| format!("{{\"i\":{},\"el\":{},\"x\":{},\"y\":{},\"z\":{}}}",
        a.i, js(&a.el), jf(a.x), jf(a.y), jf(a.z))).collect();
    format!("[{}]", items.join(","))
}

/// One JSONL line (no trailing newline): the Matrix_Row fields, then the
/// requested `detail` items.
pub fn row_to_jsonl(r: &Row) -> String {
    let coords: Vec<String> = r.coords.iter().map(|c| c.to_string()).collect();
    let mut s = format!(
        "{{\"block\":{},\"cell\":{},\"coords\":[{}],\"scene\":{},\"preset\":{},\"seed\":{},\
         \"bath\":{},\"gamma\":{},\"morse\":{},\"spark\":{},\"photon\":{},\"frames\":{},\
         \"ke_ratio_final\":{},\"ke_ratio_mean\":{},\"t_final_k\":{},\"t_mean_k\":{},\"p_mean_bar\":{},\
         \"etot0_kj\":{},\"etot_final_kj\":{},\"etot_drift_max\":{},\
         \"bonds\":{},\"formed\":{},\"broken\":{},\"products\":{},\
         \"frame_ms_mean\":{},\"frame_ms_p95\":{},\"spark_fired\":{},\"state_hash\":{},\
         \"overflow\":{},\"status\":{},\"error\":{}",
        js(&r.block), r.cell, coords.join(","), js(&r.scene), js(&r.preset), jou(r.seed),
        jf(r.bath), jf(r.gamma), jf(r.morse), jou(r.spark), jof(r.photon), r.frames,
        jof(r.ke_ratio_final), jof(r.ke_ratio_mean), jof(r.t_final_k), jof(r.t_mean_k), jof(r.p_mean_bar),
        jof(r.etot0_kj), jof(r.etot_final_kj), jof(r.etot_drift_max),
        jmap(&r.bonds), jmap(&r.formed), jmap(&r.broken), jmap(&r.products),
        jof(r.frame_ms_mean), jof(r.frame_ms_p95), r.spark_fired,
        r.state_hash.map(|h| js(&hash_hex(h))).unwrap_or_else(|| "null".into()),
        r.overflow, js(r.status.as_str()),
        r.error.as_deref().filter(|e| !e.is_empty()).map(js).unwrap_or_else(|| "null".into()),
    );
    if let Some(m) = &r.charge_model_used {
        s.push_str(&format!(",\"charge_model_used\":{}", js(m)));
    }
    if let Some(o) = &r.detail.output {
        s.push_str(&format!(",\"output\":{{\"stdout\":{},\"stderr\":{}}}", js(&o.stdout), js(&o.stderr)));
    }
    if let Some(a) = &r.detail.atoms {
        s.push_str(&format!(",\"atoms\":{{\"init\":{},\"final\":{}}}", jatoms(&a.init), jatoms(&a.final_)));
    }
    if let Some(b) = &r.detail.bond_list {
        let items: Vec<String> = b.iter()
            .map(|b| format!("{{\"i\":{},\"j\":{},\"pair\":{}}}", b.i, b.j, js(&b.pair))).collect();
        s.push_str(&format!(",\"bond_list\":[{}]", items.join(",")));
    }
    if let Some(t) = &r.detail.traj {
        let frames: Vec<String> = t.frames.iter().map(jtraj_frame).collect();
        s.push_str(&format!(",\"traj\":{{\"stride\":{},\"frames\":[{}]}}", t.stride, frames.join(",")));
    }
    if let Some(m) = &r.detail.molecules {
        let items: Vec<String> = m.iter().map(|m| format!("{{\"formula\":{},\"atoms\":{},\"q\":{},\"dipole_D\":{}}}",
            js(&m.formula), jlist(&m.atoms, |x| x.to_string()), jf(m.q), jf(m.dipole_d))).collect();
        s.push_str(&format!(",\"molecules\":[{}]", items.join(",")));
    }
    s.push('}');
    s
}

fn jlist<T>(v: &[T], f: impl Fn(&T) -> String) -> String {
    format!("[{}]", v.iter().map(f).collect::<Vec<_>>().join(","))
}
fn jtraj_frame(f: &TrajFrame) -> String {
    let comp = match &f.comp {
        None => "null".to_string(),
        Some(c) => format!("{{\"z\":{},\"n\":{},\"ne\":{},\"formal\":{}}}",
            jlist(&c.z, |x| x.to_string()), jlist(&c.n, |x| x.to_string()),
            jlist(&c.ne, |x| x.to_string()), jlist(&c.formal, |x| x.to_string())),
    };
    format!("{{\"frame\":{},\"i\":{},\"el\":{},\"pos\":{},\"vel\":{},\"q\":{},\"comp\":{}}}",
        f.frame, jlist(&f.i, |x| x.to_string()), jlist(&f.el, |e| js(e)),
        jlist(&f.pos, |x| jf(*x)), jlist(&f.vel, |x| jf(*x)), jlist(&f.q, |x| jf(*x)), comp)
}

fn field<'a>(o: &'a serde_json::Map<String, Value>, k: &str) -> Result<&'a Value, String> {
    o.get(k).ok_or_else(|| format!("jsonl: missing '{k}'"))
}
fn ju(v: &Value, k: &str) -> Result<u64, String> { v.as_u64().ok_or_else(|| format!("{k}: not an integer >= 0")) }
fn jstr(v: &Value, k: &str) -> Result<String, String> {
    v.as_str().map(str::to_string).ok_or_else(|| format!("{k}: not a string"))
}
fn jnum(v: &Value, k: &str) -> Result<f64, String> { v.as_f64().ok_or_else(|| format!("{k}: not a number")) }
fn jopt<T>(v: &Value, k: &str, f: impl Fn(&Value, &str) -> Result<T, String>) -> Result<Option<T>, String> {
    if v.is_null() { Ok(None) } else { f(v, k).map(Some) }
}
fn jcounts(v: &Value, k: &str) -> Result<Counts, String> {
    let o = v.as_object().ok_or_else(|| format!("{k}: not an object"))?;
    o.iter().map(|(key, n)| Ok((key.clone(), u32::try_from(ju(n, k)?).map_err(|_| format!("{k}: too large"))?)))
        .collect()
}
fn parse_atoms(v: &Value, k: &str) -> Result<Vec<AtomRec>, String> {
    let arr = v.as_array().ok_or_else(|| format!("{k}: not an array"))?;
    arr.iter().map(|a| {
        let o = a.as_object().ok_or_else(|| format!("{k}: item not an object"))?;
        Ok(AtomRec {
            i: ju(field(o, "i")?, "i")? as usize, el: jstr(field(o, "el")?, "el")?,
            x: jnum(field(o, "x")?, "x")?, y: jnum(field(o, "y")?, "y")?, z: jnum(field(o, "z")?, "z")?,
        })
    }).collect()
}
fn jarr<'a>(v: &'a Value, k: &str) -> Result<&'a Vec<Value>, String> {
    v.as_array().ok_or_else(|| format!("{k}: not an array"))
}
/// Float list; `null` (a non-finite value on write) reads as NaN.
fn jfloats(v: &Value, k: &str) -> Result<Vec<f64>, String> {
    jarr(v, k)?.iter().map(|x| if x.is_null() { Ok(f64::NAN) } else { jnum(x, k) }).collect()
}
fn jints<T: TryFrom<i64>>(v: &Value, k: &str) -> Result<Vec<T>, String> {
    jarr(v, k)?.iter().map(|x| {
        let n = x.as_i64().ok_or_else(|| format!("{k}: not an integer"))?;
        T::try_from(n).map_err(|_| format!("{k}: {n} out of range"))
    }).collect()
}
fn parse_traj(v: &Value) -> Result<Traj, String> {
    let o = v.as_object().ok_or("traj: not an object")?;
    let frames = jarr(field(o, "frames")?, "traj.frames")?.iter().map(|f| {
        let fo = f.as_object().ok_or("traj.frames: item not an object")?;
        let comp = field(fo, "comp")?;
        let comp = if comp.is_null() { None } else {
            let co = comp.as_object().ok_or("comp: not an object")?;
            Some(TrajComp {
                z: jints(field(co, "z")?, "comp.z")?, n: jints(field(co, "n")?, "comp.n")?,
                ne: jints(field(co, "ne")?, "comp.ne")?, formal: jints(field(co, "formal")?, "comp.formal")?,
            })
        };
        Ok(TrajFrame {
            frame: ju(field(fo, "frame")?, "frame")?,
            i: jarr(field(fo, "i")?, "i")?.iter().map(|x| ju(x, "i").map(|n| n as usize)).collect::<Result<_, _>>()?,
            el: jarr(field(fo, "el")?, "el")?.iter().map(|x| jstr(x, "el")).collect::<Result<_, _>>()?,
            pos: jfloats(field(fo, "pos")?, "pos")?, vel: jfloats(field(fo, "vel")?, "vel")?,
            q: jfloats(field(fo, "q")?, "q")?, comp,
        })
    }).collect::<Result<_, String>>()?;
    Ok(Traj { stride: ju(field(o, "stride")?, "traj.stride")?, frames })
}

impl Row {
    /// Parse one JSONL line written by `row_to_jsonl`, detail included.
    pub fn from_jsonl(line: &str) -> Result<Row, String> {
        let v: Value = serde_json::from_str(line).map_err(|e| format!("jsonl: {e}"))?;
        let o = v.as_object().ok_or("jsonl: not an object")?;
        let g = |k: &str| field(o, k);
        let of = |k: &str| -> Result<Option<f64>, String> { jopt(g(k)?, k, jnum) };
        let cv = g("coords")?.as_array().ok_or("coords: not an array")?;
        if cv.len() != N_COORDS { return Err(format!("coords: {} entries, expected {N_COORDS}", cv.len())); }
        let mut coords = [0usize; N_COORDS];
        for (c, x) in coords.iter_mut().zip(cv) { *c = ju(x, "coords")? as usize; }
        let status = jstr(g("status")?, "status")?;
        let mut detail = Detail::default();
        if let Some(out) = o.get("output") {
            let oo = out.as_object().ok_or("output: not an object")?;
            detail.output = Some(Captured {
                stdout: jstr(field(oo, "stdout")?, "stdout")?, stderr: jstr(field(oo, "stderr")?, "stderr")?,
            });
        }
        if let Some(a) = o.get("atoms") {
            let ao = a.as_object().ok_or("atoms: not an object")?;
            detail.atoms = Some(AtomsDetail {
                init: parse_atoms(field(ao, "init")?, "init")?, final_: parse_atoms(field(ao, "final")?, "final")?,
            });
        }
        if let Some(b) = o.get("bond_list") {
            let arr = b.as_array().ok_or("bond_list: not an array")?;
            detail.bond_list = Some(arr.iter().map(|x| {
                let bo = x.as_object().ok_or("bond_list: item not an object")?;
                Ok(BondRec {
                    i: ju(field(bo, "i")?, "i")? as usize, j: ju(field(bo, "j")?, "j")? as usize,
                    pair: jstr(field(bo, "pair")?, "pair")?,
                })
            }).collect::<Result<_, String>>()?);
        }
        if let Some(t) = o.get("traj") { detail.traj = Some(parse_traj(t)?); }
        if let Some(m) = o.get("molecules") {
            detail.molecules = Some(jarr(m, "molecules")?.iter().map(|x| {
                let mo = x.as_object().ok_or("molecules: item not an object")?;
                let num = |k: &str| -> Result<f64, String> {
                    let v = field(mo, k)?;
                    if v.is_null() { Ok(f64::NAN) } else { jnum(v, k) }
                };
                Ok(MolRec {
                    formula: jstr(field(mo, "formula")?, "formula")?,
                    atoms: jarr(field(mo, "atoms")?, "atoms")?.iter().map(|a| ju(a, "atoms").map(|n| n as usize))
                        .collect::<Result<_, _>>()?,
                    q: num("q")?, dipole_d: num("dipole_D")?,
                })
            }).collect::<Result<_, String>>()?);
        }
        Ok(Row {
            block: jstr(g("block")?, "block")?,
            cell: ju(g("cell")?, "cell")? as usize,
            coords,
            scene: jstr(g("scene")?, "scene")?,
            preset: jstr(g("preset")?, "preset")?,
            seed: jopt(g("seed")?, "seed", ju)?,
            bath: jnum(g("bath")?, "bath")?, gamma: jnum(g("gamma")?, "gamma")?, morse: jnum(g("morse")?, "morse")?,
            spark: jopt(g("spark")?, "spark", ju)?,
            photon: of("photon")?,
            frames: ju(g("frames")?, "frames")?,
            ke_ratio_final: of("ke_ratio_final")?, ke_ratio_mean: of("ke_ratio_mean")?,
            t_final_k: of("t_final_k")?, t_mean_k: of("t_mean_k")?, p_mean_bar: of("p_mean_bar")?,
            etot0_kj: of("etot0_kj")?, etot_final_kj: of("etot_final_kj")?, etot_drift_max: of("etot_drift_max")?,
            bonds: jcounts(g("bonds")?, "bonds")?, formed: jcounts(g("formed")?, "formed")?,
            broken: jcounts(g("broken")?, "broken")?, products: jcounts(g("products")?, "products")?,
            frame_ms_mean: of("frame_ms_mean")?, frame_ms_p95: of("frame_ms_p95")?,
            spark_fired: g("spark_fired")?.as_bool().ok_or("spark_fired: not a bool")?,
            state_hash: jopt(g("state_hash")?, "state_hash", |v, k| {
                parse_hash(&jstr(v, k)?)?.ok_or_else(|| format!("{k}: empty"))
            })?,
            overflow: ju(g("overflow")?, "overflow")?,
            charge_model_used: match o.get("charge_model_used") {
                Some(v) => Some(jstr(v, "charge_model_used")?),
                None => None,
            },
            status: Status::parse(&status).ok_or_else(|| format!("status: '{status}'"))?,
            error: jopt(g("error")?, "error", jstr)?,
            detail,
        })
    }
}

// ── Tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    fn cell() -> Cell {
        Cell {
            block: 1, block_id: "T12, \"hot\"".into(), cell: 3, coords: [1, 0, 1, 2, 0, 0, 0, 1, 0, 0],
            scene: "knallgas".into(), preset: "legacy-40a8639".into(), seed: Some(12),
            bath: 298.0, gamma: 0.05, morse: 1.0, spark: Some(10), photon: None, frames: 40,
            output: vec![], detail: vec![], obs_window: None,
        }
    }

    fn sample() -> Row {
        let formed: Counts = [("H-O".to_string(), 3)].into();
        let broken: Counts = [("H-H".to_string(), 2)].into();
        let ke = [1.0, 0.5, 1.5];
        let ms = [2.0, 1.0, 4.0, 3.0];
        let p = ProbeView { ke_ratio: &ke, frame_ms: &ms, formed: &formed, broken: &broken,
                            spark_fired: true, state_hash: 0x9f1c_0a2b_44e8_d613,
                            t_k: &[], p_bar: &[], etot: &[], etot0: None, overflow: 0, charge_model_used: None };
        let bonds: Counts = [("H-H".to_string(), 4), ("O-O".to_string(), 2)].into();
        let products: Counts = [("H2".to_string(), 4), ("O2".to_string(), 2)].into();
        Row::from_probe(&cell(), &p, bonds, products)
    }

    #[test]
    fn from_probe_metrics() {
        let r = sample();
        assert_eq!(r.ke_ratio_final, Some(1.5));
        assert_eq!(r.ke_ratio_mean, Some(1.0));
        assert_eq!(r.frame_ms_mean, Some(2.5));
        assert_eq!(r.frame_ms_p95, Some(4.0));
        assert_eq!((r.t_final_k, r.etot0_kj, r.p_mean_bar), (None, None, None));
        // Observables: window [1, 3) of T and P; drift against etot0.
        let mut c = cell();
        c.obs_window = Some((1, 3));
        let (t, pb, e) = ([100.0, 200.0, 300.0, 400.0], [1.0, f64::NAN, 3.0, 5.0], [-10.0, -10.5, -9.0]);
        let p = ProbeView { ke_ratio: &[], frame_ms: &[], formed: &r.formed, broken: &r.broken,
                            spark_fired: false, state_hash: 0, t_k: &t, p_bar: &pb, etot: &e,
                            etot0: Some(-10.0), overflow: 2, charge_model_used: None };
        let o = Row::from_probe(&c, &p, Counts::new(), Counts::new());
        assert_eq!((o.t_final_k, o.t_mean_k), (Some(400.0), Some(250.0)));
        assert_eq!(o.p_mean_bar, None, "NaN pressure in the window is absent");
        assert_eq!((o.etot0_kj, o.etot_final_kj, o.etot_drift_max), (Some(-10.0), Some(-9.0), Some(0.1)));
        assert_eq!(o.overflow, 2);
        c.obs_window = Some((10, 20));
        assert_eq!(Row::from_probe(&c, &p, Counts::new(), Counts::new()).t_mean_k, None);
        assert_eq!(window(&t, None), &t[..]);
        assert_eq!(r.coords, cell().coords);
        assert_eq!(r.status, Status::Ok);
        assert_eq!(p95(&[5.0; 20].iter().enumerate().map(|(i, _)| i as f64).collect::<Vec<_>>()), Some(18.0));
    }

    #[test]
    fn csv_round_trip_with_union_columns() {
        let a = sample();
        let mut b = Row::error(&cell(), "panic: line\nbreak, \"quoted\"");
        b.photon = Some(1e-7);
        b.seed = None;
        b.bonds.insert("Ar-H".into(), 0);
        let rows = vec![a.clone(), b.clone()];
        let mut buf = Vec::new();
        let cols = write_csv_header(&mut buf, &rows).unwrap();
        let header = String::from_utf8(buf).unwrap();
        assert!(header.trim_end().ends_with(
            "bonds.Ar-H,bonds.H-H,bonds.O-O,formed.H-O,broken.H-H,products"), "{header}");
        assert_eq!(header.trim_end().split(',').count(), cols.header().len());
        for r in &rows {
            let line = row_to_csv(r, &cols);
            assert_eq!(Row::from_csv(&header, &line).unwrap(), *r, "{line}");
        }
        assert!(row_to_csv(&a, &cols).ends_with(",H2:4;O2:2"));
    }

    #[test]
    fn jsonl_round_trip_with_detail() {
        let mut r = sample();
        r.detail = Detail {
            output: Some(Captured { stdout: "frame\tke\n1\t2\n".into(), stderr: "é \u{1}".into() }),
            atoms: Some(AtomsDetail {
                init: vec![AtomRec { i: 0, el: "H".into(), x: 1.5, y: -2.0, z: 0.0 }],
                final_: vec![],
            }),
            bond_list: Some(vec![BondRec { i: 0, j: 1, pair: "H-H".into() }]),
            traj: Some(Traj { stride: 5, frames: vec![
                TrajFrame { frame: 0, i: vec![0, 3], el: vec!["H".into(), "O".into()],
                            pos: vec![1.5, -2.0, 0.0, 3.0, 4.0, 5.0], vel: vec![0.1; 6], q: vec![0.41, -0.82],
                            comp: None },
                TrajFrame { frame: 5, i: vec![], el: vec![], pos: vec![], vel: vec![], q: vec![],
                            comp: Some(TrajComp { z: vec![8], n: vec![-1], ne: vec![9], formal: vec![-1] }) },
            ] }),
            molecules: Some(vec![MolRec { formula: "H2O".into(), atoms: vec![0, 1, 2], q: 0.0, dipole_d: 1.8473 }]),
        };
        let line = row_to_jsonl(&r);
        assert!(!line.contains('\n'));
        assert!(line.starts_with("{\"block\":") && line.contains("\"state_hash\":\"9f1c0a2b44e8d613\""));
        assert_eq!(Row::from_jsonl(&line).unwrap(), r);
        let e = Row::error(&cell(), "boom");
        let le = row_to_jsonl(&e);
        assert!(le.contains("\"t_final_k\":null") && le.contains("\"error\":\"boom\""));
        assert!(!le.contains("\"output\""));
        assert_eq!(Row::from_jsonl(&le).unwrap(), e);
    }

    #[test]
    fn csv_record_parser_rules() {
        assert_eq!(parse_csv_record("a,\"b,c\",\"d\"\"e\",\r\n").unwrap(), ["a", "b,c", "d\"e", ""]);
        assert_eq!(parse_csv_record("\"x\ny\"").unwrap(), ["x\ny"]);
        assert!(parse_csv_record("\"open").is_err());
        assert!(parse_csv_record("a\"b").is_err());
        assert!(parse_csv_record("\"a\"b").is_err());
        assert_eq!(csv_field("plain"), "plain");
        assert_eq!(csv_field("a\"b"), "\"a\"\"b\"");
    }

    #[test]
    fn non_finite_floats_are_absent() {
        let mut r = sample();
        r.ke_ratio_mean = Some(f64::NAN);
        let cols = MapColumns::from_rows(std::slice::from_ref(&r));
        let header = cols.header().join(",");
        assert_eq!(Row::from_csv(&header, &row_to_csv(&r, &cols)).unwrap().ke_ratio_mean, None);
        assert_eq!(Row::from_jsonl(&row_to_jsonl(&r)).unwrap().ke_ratio_mean, None);
    }
}
