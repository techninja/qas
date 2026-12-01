//! Matrix_Spec (Req 22): axes, value lists, blocks, parsing, validation, and
//! expansion into Matrix_Cells with Cell_Coordinates.
//!
//! Pure: no `State`. It reads only the static scene and preset catalogs, and
//! `validate`/`expand` take them as a `Catalog` so tests can pass their own.
//! The `qas_sim` binary includes it through `matrix/mod.rs`; integration tests
//! include it with `#[path = "../src/bin/qas_sim/matrix/spec.rs"] mod spec;`
//! (it needs the `cli` feature for serde).
#![allow(dead_code)]

use serde::de::{Deserializer, MapAccess, Visitor};
use serde::Deserialize;
use serde_json::Value;
use std::fmt;

/// Longest inclusive range `a..b` accepted for one axis item.
pub const MAX_RANGE_LEN: u64 = 100_000;
/// Preset used when a block has no `preset` axis (Req 22.5).
pub const DEFAULT_PRESET: &str = "baseline";
/// Valid `detail` items (Req 22.18).
pub const DETAIL_ITEMS: &[&str] = &["output", "atoms", "bond_list", "molecules"];
/// Prefix of the parameterized `traj:<stride>` detail item (stride ≥ 1).
pub const TRAJ_PREFIX: &str = "traj:";

/// Stride of a `traj:<stride>` item: `Some(Ok(n))` for n ≥ 1, `Some(Err(_))`
/// for a malformed or zero stride, `None` when `d` is not a `traj` item.
pub fn parse_traj_item(d: &str) -> Option<Result<u64, String>> {
    let s = d.strip_prefix(TRAJ_PREFIX).or_else(|| (d == "traj").then_some(""))?;
    Some(match s.parse::<u64>() {
        Ok(n) if n >= 1 => Ok(n),
        _ => Err(format!("traj stride '{s}' is not an integer >= 1")),
    })
}

/// The stride of the first valid `traj:<stride>` item in `detail`.
pub fn traj_stride(detail: &[String]) -> Option<u64> {
    detail.iter().find_map(|d| parse_traj_item(d).and_then(Result::ok))
}
/// Block id of the block built from `--matrix` options.
pub const CLI_BLOCK_ID: &str = "cli";

// ── Axis ──────────────────────────────────────────────────────────────────────

/// Matrix_Axis in canonical order; `as usize` is the Cell_Coordinates slot - 1.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Axis { Scene, Preset, Seed, Bath, Gamma, Morse, Spark, Photon, Frames }

impl Axis {
    pub const COUNT: usize = 9;
    pub const ALL: [Axis; Axis::COUNT] = [
        Axis::Scene, Axis::Preset, Axis::Seed, Axis::Bath, Axis::Gamma,
        Axis::Morse, Axis::Spark, Axis::Photon, Axis::Frames,
    ];

    pub fn name(self) -> &'static str {
        match self {
            Axis::Scene => "scene", Axis::Preset => "preset", Axis::Seed => "seed",
            Axis::Bath => "bath", Axis::Gamma => "gamma", Axis::Morse => "morse",
            Axis::Spark => "spark", Axis::Photon => "photon", Axis::Frames => "frames",
        }
    }

    pub fn from_name(s: &str) -> Option<Axis> {
        Axis::ALL.iter().copied().find(|a| a.name() == s)
    }

    /// All axis names, comma-separated, in canonical order.
    pub fn names() -> String {
        Axis::ALL.iter().map(|a| a.name()).collect::<Vec<_>>().join(", ")
    }

    /// Human-readable valid values for error messages.
    pub fn valid_values(self, cat: Option<&Catalog>) -> String {
        match self {
            Axis::Scene => cat.map(|c| c.scene_ids()).unwrap_or_else(|| "Scene_Catalog id".into()),
            Axis::Preset => cat.map(|c| c.presets.join(", ")).unwrap_or_else(|| "preset name".into()),
            Axis::Seed => "integer >= 0, +k (offset from the catalog seed), a..b, +a..+b".into(),
            Axis::Bath => "finite number >= 0 (K), or integer range a..b".into(),
            Axis::Gamma => "finite number >= 0 (fs^-1), or integer range a..b".into(),
            Axis::Morse => "finite number > 0, or integer range a..b".into(),
            Axis::Spark => "frame number >= 0, a..b, or off".into(),
            Axis::Photon => "finite number > 0 (kJ/mol), or integer range a..b".into(),
            Axis::Frames => "integer >= 1, or a..b".into(),
        }
    }
}

// ── Values ────────────────────────────────────────────────────────────────────

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SeedVal { Abs(u64), Offset(u64) }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SparkVal { Off, At(u64) }

/// One axis with its value list (ranges already expanded).
#[derive(Clone, Debug, PartialEq)]
pub enum AxisValues {
    Scene(Vec<String>),
    Preset(Vec<String>),
    Seed(Vec<SeedVal>),
    Bath(Vec<f64>),
    Gamma(Vec<f64>),
    Morse(Vec<f64>),
    Spark(Vec<SparkVal>),
    Photon(Vec<f64>),
    Frames(Vec<u64>),
}

impl AxisValues {
    pub fn axis(&self) -> Axis {
        match self {
            AxisValues::Scene(_) => Axis::Scene, AxisValues::Preset(_) => Axis::Preset,
            AxisValues::Seed(_) => Axis::Seed, AxisValues::Bath(_) => Axis::Bath,
            AxisValues::Gamma(_) => Axis::Gamma, AxisValues::Morse(_) => Axis::Morse,
            AxisValues::Spark(_) => Axis::Spark, AxisValues::Photon(_) => Axis::Photon,
            AxisValues::Frames(_) => Axis::Frames,
        }
    }

    pub fn len(&self) -> usize {
        match self {
            AxisValues::Scene(v) | AxisValues::Preset(v) => v.len(),
            AxisValues::Seed(v) => v.len(),
            AxisValues::Bath(v) | AxisValues::Gamma(v) | AxisValues::Morse(v)
            | AxisValues::Photon(v) => v.len(),
            AxisValues::Spark(v) => v.len(),
            AxisValues::Frames(v) => v.len(),
        }
    }

    pub fn is_empty(&self) -> bool { self.len() == 0 }

    /// Each value as a command-line token (floats in shortest round-trip `{}`).
    fn arg_tokens(&self) -> Vec<String> {
        match self {
            AxisValues::Scene(v) | AxisValues::Preset(v) => v.clone(),
            AxisValues::Seed(v) => v.iter().map(|s| match s {
                SeedVal::Abs(n) => n.to_string(),
                SeedVal::Offset(k) => format!("+{k}"),
            }).collect(),
            AxisValues::Bath(v) | AxisValues::Gamma(v) | AxisValues::Morse(v)
            | AxisValues::Photon(v) => v.iter().map(|x| format!("{x}")).collect(),
            AxisValues::Spark(v) => v.iter().map(|s| match s {
                SparkVal::Off => "off".to_string(),
                SparkVal::At(n) => n.to_string(),
            }).collect(),
            AxisValues::Frames(v) => v.iter().map(|n| n.to_string()).collect(),
        }
    }

    /// `axis=v1,v2,...`; `parse_axis_arg` gives back an equal value.
    pub fn to_arg(&self) -> String {
        format!("{}={}", self.axis().name(), self.arg_tokens().join(","))
    }

    /// The value list as a JSON array. Floats use `{:?}`, which is shortest
    /// round-trip and always valid JSON for finite values.
    fn to_json_array(&self) -> String {
        let items: Vec<String> = match self {
            AxisValues::Scene(v) | AxisValues::Preset(v) => v.iter().map(|s| json_str(s)).collect(),
            AxisValues::Seed(v) => v.iter().map(|s| match s {
                SeedVal::Abs(n) => n.to_string(),
                SeedVal::Offset(k) => format!("\"+{k}\""),
            }).collect(),
            AxisValues::Bath(v) | AxisValues::Gamma(v) | AxisValues::Morse(v)
            | AxisValues::Photon(v) => v.iter().map(|x| format!("{x:?}")).collect(),
            AxisValues::Spark(v) => v.iter().map(|s| match s {
                SparkVal::Off => "\"off\"".to_string(),
                SparkVal::At(n) => n.to_string(),
            }).collect(),
            AxisValues::Frames(v) => v.iter().map(|n| n.to_string()).collect(),
        };
        format!("[{}]", items.join(","))
    }
}

// ── Errors ────────────────────────────────────────────────────────────────────

/// A Matrix_Spec error. `axis` is the offending axis name when there is one
/// (it may be an unknown name); `valid` lists the valid values.
#[derive(Clone, Debug, PartialEq)]
pub struct SpecError {
    pub axis: Option<String>,
    pub field: Option<String>,
    pub block: Option<String>,
    pub reason: String,
    pub valid: String,
}

impl SpecError {
    fn axis(axis: Axis, reason: impl Into<String>, valid: String) -> SpecError {
        SpecError::named(axis.name(), reason, valid)
    }
    fn named(axis: &str, reason: impl Into<String>, valid: String) -> SpecError {
        SpecError { axis: Some(axis.to_string()), field: None, block: None, reason: reason.into(), valid }
    }
    fn field(field: &str, reason: impl Into<String>, valid: impl Into<String>) -> SpecError {
        SpecError { axis: None, field: Some(field.to_string()), block: None,
                    reason: reason.into(), valid: valid.into() }
    }
    fn general(reason: impl Into<String>) -> SpecError {
        SpecError { axis: None, field: None, block: None, reason: reason.into(), valid: String::new() }
    }
    fn in_block(mut self, id: &str) -> SpecError {
        if self.block.is_none() { self.block = Some(id.to_string()); }
        self
    }
}

impl fmt::Display for SpecError {
    /// `matrix: axis '<name>': <reason> (block '<id>'); valid: <list>`
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "matrix: ")?;
        if let Some(a) = &self.axis { write!(f, "axis '{a}': ")?; }
        else if let Some(x) = &self.field { write!(f, "field '{x}': ")?; }
        write!(f, "{}", self.reason)?;
        if let Some(b) = &self.block { write!(f, " (block '{b}')")?; }
        if !self.valid.is_empty() { write!(f, "; valid: {}", self.valid)?; }
        Ok(())
    }
}

impl std::error::Error for SpecError {}

// ── Catalog ───────────────────────────────────────────────────────────────────

/// Per-scene defaults for Req 22.5.
#[derive(Clone, Debug, PartialEq)]
pub struct SceneInfo {
    pub id: String,
    /// Catalog layout seed; `None` for explicit geometry.
    pub seed: Option<u64>,
    pub bath: f64,
    pub gamma: f64,
    pub morse: f64,
}

/// Valid scene ids (with defaults) and preset names.
#[derive(Clone, Debug, PartialEq)]
pub struct Catalog {
    pub scenes: Vec<SceneInfo>,
    pub presets: Vec<String>,
}

impl Catalog {
    /// The compiled-in Scene_Catalog and KernelConfig_Presets.
    pub fn kernel() -> Catalog {
        use wasm_kernel::scenes::{layout_seed, SCENES};
        Catalog {
            scenes: SCENES.iter().map(|s| SceneInfo {
                id: s.id.to_string(), seed: layout_seed(s),
                bath: s.bath_temp, gamma: s.gamma, morse: s.morse_scale,
            }).collect(),
            presets: wasm_kernel::physics::config::PRESETS.iter().map(|c| c.name.to_string()).collect(),
        }
    }

    pub fn scene(&self, id: &str) -> Option<&SceneInfo> {
        self.scenes.iter().find(|s| s.id == id)
    }

    /// True for a listed preset or a diagnostic `<preset>+leps-block=<mode>`
    /// name whose preset is listed (task 5.40).
    pub fn has_preset(&self, name: &str) -> bool {
        let listed = |n: &str| self.presets.iter().any(|p| p == n);
        listed(name) || split_diag_name(name).is_some_and(|(base, _)| listed(base))
    }

    pub fn scene_ids(&self) -> String {
        self.scenes.iter().map(|s| s.id.as_str()).collect::<Vec<_>>().join(", ")
    }
}

/// `--leps-block` modes accepted in a diagnostic preset name (task 5.35);
/// `args::leps_block_mode` maps each one to its `LepsBlock`.
pub const LEPS_BLOCK_MODES: &[&str] = &["off", "grad", "nc", "nc-ab", "nc-bc", "all"];

/// Split a diagnostic preset name `<preset>+leps-block=<mode>` into the
/// preset name and a known mode. Pure; `None` for any other name. Kept here,
/// not in `args.rs`, because the matrix test crates include this file alone.
pub fn split_diag_name(name: &str) -> Option<(&str, &str)> {
    let (base, mode) = name.split_once("+leps-block=")?;
    LEPS_BLOCK_MODES.contains(&mode).then_some((base, mode))
}

// ── Blocks and spec ───────────────────────────────────────────────────────────

#[derive(Clone, Debug, PartialEq)]
pub struct MatrixBlock {
    pub id: String,
    /// Axes in the order given; `validate` rejects repeats.
    pub axes: Vec<AxisValues>,
    /// Output flags for every cell (e.g. `events`, `reaction`).
    pub output: Vec<String>,
    /// Detail items added to the JSONL row (Req 22.18).
    pub detail: Vec<String>,
    /// Frame window `[start, end)` for windowed means.
    pub obs_window: Option<(u64, u64)>,
}

impl MatrixBlock {
    pub fn new(id: impl Into<String>, axes: Vec<AxisValues>) -> MatrixBlock {
        MatrixBlock { id: id.into(), axes, output: Vec::new(), detail: Vec::new(), obs_window: None }
    }

    /// First value list given for `axis`.
    pub fn get(&self, axis: Axis) -> Option<&AxisValues> {
        self.axes.iter().find(|v| v.axis() == axis)
    }

    /// Product of the value-list lengths (saturating).
    pub fn cell_count(&self) -> u64 {
        self.axes.iter().fold(1u64, |n, v| n.saturating_mul(v.len() as u64))
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct MatrixSpec {
    pub name: String,
    pub blocks: Vec<MatrixBlock>,
}

impl MatrixSpec {
    /// One `cli` block from `--matrix <axis>=<values>` arguments.
    pub fn from_args<S: AsRef<str>>(name: &str, args: &[S]) -> Result<MatrixSpec, SpecError> {
        let axes = args.iter().map(|a| parse_axis_arg(a.as_ref()))
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.in_block(CLI_BLOCK_ID))?;
        Ok(MatrixSpec { name: name.to_string(), blocks: vec![MatrixBlock::new(CLI_BLOCK_ID, axes)] })
    }

    /// Parse a `--matrix-file` document (Req 22.4). Axis order and repeated
    /// axes are kept so `validate` can report them.
    pub fn from_json(text: &str) -> Result<MatrixSpec, SpecError> {
        let raw: RawSpec = serde_json::from_str(text)
            .map_err(|e| SpecError::general(format!("invalid matrix JSON: {e}")))?;
        let mut blocks = Vec::with_capacity(raw.blocks.len());
        for (i, rb) in raw.blocks.into_iter().enumerate() {
            let id = rb.id.unwrap_or_else(|| format!("b{i}"));
            let mut axes = Vec::with_capacity(rb.axes.0.len());
            for (name, val) in &rb.axes.0 {
                let axis = Axis::from_name(name).ok_or_else(|| {
                    SpecError::named(name, "unknown axis", Axis::names()).in_block(&id)
                })?;
                axes.push(parse_json_values(axis, val).map_err(|e| e.in_block(&id))?);
            }
            blocks.push(MatrixBlock {
                id, axes, output: rb.output, detail: rb.detail,
                obs_window: rb.obs_window.map(|[a, b]| (a, b)),
            });
        }
        Ok(MatrixSpec { name: raw.name.unwrap_or_else(|| "matrix".to_string()), blocks })
    }

    /// Print as JSON in the `--matrix-file` schema; `from_json` gives back an
    /// equal spec (Req 22.22).
    pub fn to_json(&self) -> String {
        let blocks: Vec<String> = self.blocks.iter().map(|b| {
            let axes: Vec<String> = b.axes.iter()
                .map(|v| format!("{}:{}", json_str(v.axis().name()), v.to_json_array()))
                .collect();
            let mut s = format!("{{\"id\":{},\"axes\":{{{}}},\"output\":{},\"detail\":{}",
                json_str(&b.id), axes.join(","), json_str_list(&b.output), json_str_list(&b.detail));
            if let Some((a, z)) = b.obs_window { s.push_str(&format!(",\"obs_window\":[{a},{z}]")); }
            s.push('}');
            s
        }).collect();
        format!("{{\"name\":{},\"blocks\":[\n  {}\n]}}\n", json_str(&self.name), blocks.join(",\n  "))
    }

    /// Sum over blocks of the product of the value-list lengths (saturating).
    pub fn cell_count(&self) -> u64 {
        self.blocks.iter().fold(0u64, |n, b| n.saturating_add(b.cell_count()))
    }
}

fn json_str(s: &str) -> String { serde_json::to_string(s).expect("string serializes") }
fn json_str_list(v: &[String]) -> String { serde_json::to_string(v).expect("string list serializes") }

// ── JSON input ────────────────────────────────────────────────────────────────

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawSpec {
    name: Option<String>,
    blocks: Vec<RawBlock>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawBlock {
    id: Option<String>,
    axes: RawAxes,
    #[serde(default)] output: Vec<String>,
    #[serde(default)] detail: Vec<String>,
    obs_window: Option<[u64; 2]>,
}

/// Axis entries in file order, duplicates kept (a `Map` would drop them).
struct RawAxes(Vec<(String, Value)>);

impl<'de> Deserialize<'de> for RawAxes {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct V;
        impl<'de> Visitor<'de> for V {
            type Value = RawAxes;
            fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
                f.write_str("an object mapping axis names to value lists")
            }
            fn visit_map<M: MapAccess<'de>>(self, mut m: M) -> Result<RawAxes, M::Error> {
                let mut v = Vec::new();
                while let Some(e) = m.next_entry::<String, Value>()? { v.push(e); }
                Ok(RawAxes(v))
            }
        }
        d.deserialize_map(V)
    }
}

/// JSON array of numbers or strings. Each element is one item (a value or a
/// range string); numbers keep their exact text.
fn parse_json_values(axis: Axis, val: &Value) -> Result<AxisValues, SpecError> {
    let arr = val.as_array().ok_or_else(|| {
        SpecError::axis(axis, "expected an array of values", axis.valid_values(None))
    })?;
    let toks = arr.iter().map(|v| match v {
        Value::Number(n) => Ok(n.to_string()),
        Value::String(s) => Ok(s.clone()),
        other => Err(SpecError::axis(axis, format!("value {other} is not a number or string"),
                                     axis.valid_values(None))),
    }).collect::<Result<Vec<_>, _>>()?;
    parse_tokens(axis, &toks)
}

// ── Axis argument grammar ─────────────────────────────────────────────────────

/// Parse `<axis>=<item>(,<item>)*` where an item is a value, `a..b`, `+a..+b`
/// (seed only), or `off` (spark only). Ranges are inclusive and expanded.
pub fn parse_axis_arg(arg: &str) -> Result<AxisValues, SpecError> {
    let (name, values) = arg.split_once('=').ok_or_else(|| {
        SpecError::named(arg.trim(), "expected <axis>=<values>", Axis::names())
    })?;
    let name = name.trim();
    let axis = Axis::from_name(name)
        .ok_or_else(|| SpecError::named(name, "unknown axis", Axis::names()))?;
    let toks: Vec<String> = values.split(',').map(|t| t.trim().to_string()).collect();
    parse_tokens(axis, &toks)
}

fn parse_tokens(axis: Axis, toks: &[String]) -> Result<AxisValues, SpecError> {
    let bad = |t: &str, why: &str| {
        SpecError::axis(axis, format!("cannot parse '{t}': {why}"), axis.valid_values(None))
    };
    let int_range = |t: &str| -> Result<Option<Vec<u64>>, SpecError> {
        let Some((a, b)) = t.split_once("..") else { return Ok(None) };
        let (a, b) = match (parse_u64(a), parse_u64(b)) {
            (Some(a), Some(b)) => (a, b),
            _ => return Err(bad(t, "range bounds must be integers >= 0")),
        };
        if a > b { return Err(bad(t, "range start is after its end")); }
        if b - a >= MAX_RANGE_LEN { return Err(bad(t, "range is too long")); }
        Ok(Some((a..=b).collect()))
    };
    let out = match axis {
        Axis::Scene | Axis::Preset => {
            let mut v = Vec::new();
            for t in toks {
                if t.is_empty() { return Err(bad(t, "empty name")); }
                v.push(t.clone());
            }
            if axis == Axis::Scene { AxisValues::Scene(v) } else { AxisValues::Preset(v) }
        }
        Axis::Seed => {
            let mut v = Vec::new();
            for t in toks {
                if let Some(rest) = t.strip_prefix('+') {
                    if let Some((a, b)) = rest.split_once("..") {
                        let b = b.strip_prefix('+')
                            .ok_or_else(|| bad(t, "offset range must be +a..+b"))?;
                        let r = int_range(&format!("{a}..{b}"))?.expect("has ..");
                        v.extend(r.into_iter().map(SeedVal::Offset));
                    } else {
                        v.push(SeedVal::Offset(parse_u64(rest).ok_or_else(|| bad(t, "not an offset +k"))?));
                    }
                } else if let Some(r) = int_range(t)? {
                    v.extend(r.into_iter().map(SeedVal::Abs));
                } else {
                    v.push(SeedVal::Abs(parse_u64(t).ok_or_else(|| bad(t, "not an integer >= 0"))?));
                }
            }
            AxisValues::Seed(v)
        }
        Axis::Spark => {
            let mut v = Vec::new();
            for t in toks {
                if t == "off" { v.push(SparkVal::Off); }
                else if let Some(r) = int_range(t)? { v.extend(r.into_iter().map(SparkVal::At)); }
                else { v.push(SparkVal::At(parse_u64(t).ok_or_else(|| bad(t, "not a frame number or off"))?)); }
            }
            AxisValues::Spark(v)
        }
        Axis::Frames => {
            let mut v = Vec::new();
            for t in toks {
                if let Some(r) = int_range(t)? { v.extend(r); }
                else { v.push(parse_u64(t).ok_or_else(|| bad(t, "not an integer"))?); }
            }
            AxisValues::Frames(v)
        }
        Axis::Bath | Axis::Gamma | Axis::Morse | Axis::Photon => {
            let mut v = Vec::new();
            for t in toks {
                if let Some(r) = int_range(t)? { v.extend(r.into_iter().map(|n| n as f64)); }
                else { v.push(parse_f64(t).ok_or_else(|| bad(t, "not a finite number"))?); }
            }
            match axis {
                Axis::Bath => AxisValues::Bath(v),
                Axis::Gamma => AxisValues::Gamma(v),
                Axis::Morse => AxisValues::Morse(v),
                _ => AxisValues::Photon(v),
            }
        }
    };
    Ok(out)
}

/// Digits only (Rust's `parse` would also accept a leading `+`).
fn parse_u64(t: &str) -> Option<u64> {
    if t.is_empty() || !t.bytes().all(|b| b.is_ascii_digit()) { return None; }
    t.parse().ok()
}

fn parse_f64(t: &str) -> Option<f64> {
    t.parse::<f64>().ok().filter(|x| x.is_finite())
}

// ── Validation (Req 22.6) ─────────────────────────────────────────────────────

/// Check a parsed spec against the catalogs. The first defect found is
/// returned; its message names the axis and the valid values.
pub fn validate(spec: &MatrixSpec, cat: &Catalog) -> Result<(), SpecError> {
    if spec.blocks.is_empty() {
        return Err(SpecError::field("blocks", "matrix has no blocks", "one or more blocks"));
    }
    let mut ids: Vec<&str> = Vec::new();
    for b in &spec.blocks {
        if ids.contains(&b.id.as_str()) {
            return Err(SpecError::field("id", format!("duplicate block id '{}'", b.id), "unique block ids"));
        }
        ids.push(&b.id);
        validate_block(b, cat).map_err(|e| e.in_block(&b.id))?;
    }
    Ok(())
}

fn validate_block(b: &MatrixBlock, cat: &Catalog) -> Result<(), SpecError> {
    let err = |axis: Axis, reason: String| SpecError::axis(axis, reason, axis.valid_values(Some(cat)));
    let mut seen = [false; Axis::COUNT];
    for v in &b.axes {
        let a = v.axis();
        if seen[a as usize] { return Err(err(a, "repeated in one block".into())); }
        seen[a as usize] = true;
        if v.is_empty() { return Err(err(a, "empty value list".into())); }
    }
    for a in [Axis::Scene, Axis::Frames] {
        if !seen[a as usize] { return Err(err(a, "required axis is missing".into())); }
    }
    let floats = |a: Axis, v: &[f64], min: f64, strict: bool| -> Result<(), SpecError> {
        for &x in v {
            let ok = x.is_finite() && if strict { x > min } else { x >= min };
            if !ok { return Err(err(a, format!("value {x} is out of range"))); }
        }
        Ok(())
    };
    for v in &b.axes {
        match v {
            AxisValues::Scene(s) => for id in s {
                if cat.scene(id).is_none() { return Err(err(Axis::Scene, format!("unknown scene '{id}'"))); }
            },
            AxisValues::Preset(p) => for name in p {
                if !cat.has_preset(name) { return Err(err(Axis::Preset, format!("unknown preset '{name}'"))); }
            },
            AxisValues::Seed(s) => for sv in s {
                if let SeedVal::Offset(k) = sv { check_offset(b, cat, *k).map_err(|r| err(Axis::Seed, r))?; }
            },
            AxisValues::Bath(x) => floats(Axis::Bath, x, 0.0, false)?,
            AxisValues::Gamma(x) => floats(Axis::Gamma, x, 0.0, false)?,
            AxisValues::Morse(x) => floats(Axis::Morse, x, 0.0, true)?,
            AxisValues::Photon(x) => floats(Axis::Photon, x, 0.0, true)?,
            AxisValues::Spark(_) => {}
            AxisValues::Frames(f) => if f.contains(&0) { return Err(err(Axis::Frames, "value 0 is out of range".into())); },
        }
    }
    if let (Some(_), Some(AxisValues::Spark(s))) = (b.get(Axis::Photon), b.get(Axis::Spark)) {
        if s.contains(&SparkVal::Off) {
            return Err(SpecError::axis(Axis::Photon, "not allowed when the spark list contains off",
                "omit photon or remove off from spark".into()));
        }
    }
    let valid_detail = || format!("{}, {TRAJ_PREFIX}<stride>", DETAIL_ITEMS.join(", "));
    let mut n_traj = 0;
    for d in &b.detail {
        match parse_traj_item(d) {
            Some(Ok(_)) => n_traj += 1,
            Some(Err(m)) => return Err(SpecError::field("detail", m, "traj:<stride> with stride >= 1")),
            None if DETAIL_ITEMS.contains(&d.as_str()) => {}
            None => return Err(SpecError::field("detail", format!("unknown detail item '{d}'"), valid_detail())),
        }
    }
    if n_traj > 1 {
        return Err(SpecError::field("detail", "more than one traj item", "one traj:<stride>"));
    }
    if let Some((a, z)) = b.obs_window {
        if a >= z { return Err(SpecError::field("obs_window", format!("[{a}, {z}] is empty"), "[start, end] with start < end")); }
    }
    Ok(())
}

/// A seed offset must not overflow any scene's catalog seed in the block.
fn check_offset(b: &MatrixBlock, cat: &Catalog, k: u64) -> Result<(), String> {
    if let Some(AxisValues::Scene(ids)) = b.get(Axis::Scene) {
        for id in ids {
            if let Some(Some(s)) = cat.scene(id).map(|i| i.seed) {
                if s.checked_add(k).is_none() { return Err(format!("offset +{k} overflows the seed of '{id}'")); }
            }
        }
    }
    Ok(())
}

// ── Expansion ─────────────────────────────────────────────────────────────────

/// One Matrix_Cell with its Cell_Coordinates and effective axis values.
#[derive(Clone, Debug, PartialEq)]
pub struct Cell {
    /// Block index in the spec.
    pub block: usize,
    pub block_id: String,
    /// Position in Cell_Coordinates order over the whole spec.
    pub cell: usize,
    /// `[block, i_scene, i_preset, i_seed, i_bath, i_gamma, i_morse, i_spark, i_photon, i_frames]`;
    /// a missing axis has index 0.
    pub coords: [usize; 1 + Axis::COUNT],
    pub scene: String,
    pub preset: String,
    /// Effective layout seed; `None` when the scene has explicit geometry and
    /// no absolute seed was given.
    pub seed: Option<u64>,
    pub bath: f64,
    pub gamma: f64,
    pub morse: f64,
    pub spark: Option<u64>,
    pub photon: Option<f64>,
    pub frames: u64,
    pub output: Vec<String>,
    pub detail: Vec<String>,
    pub obs_window: Option<(u64, u64)>,
}

/// Expand a validated spec into cells, in ascending Cell_Coordinates order
/// (blocks in spec order, then the last canonical axis varying fastest).
/// Missing axes take the defaults of Req 22.5. Panics if a scene id is not in
/// `cat`; call `validate` first.
pub fn expand(spec: &MatrixSpec, cat: &Catalog) -> Vec<Cell> {
    let mut cells = Vec::new();
    for (bi, b) in spec.blocks.iter().enumerate() {
        let mut lens = [1usize; Axis::COUNT];
        for a in Axis::ALL { if let Some(v) = b.get(a) { lens[a as usize] = v.len(); } }
        let total: usize = lens.iter().product();
        for n in 0..total {
            let mut idx = [0usize; Axis::COUNT];
            let mut rem = n;
            for k in (0..Axis::COUNT).rev() { idx[k] = rem % lens[k]; rem /= lens[k]; }
            let cell = cells.len();
            cells.push(make_cell(bi, b, cell, idx, cat));
        }
    }
    cells
}

fn make_cell(bi: usize, b: &MatrixBlock, cell: usize, idx: [usize; Axis::COUNT], cat: &Catalog) -> Cell {
    let i = |a: Axis| idx[a as usize];
    let scene = match b.get(Axis::Scene) {
        Some(AxisValues::Scene(v)) => v[i(Axis::Scene)].clone(),
        _ => panic!("block '{}' has no scene axis; validate first", b.id),
    };
    let info = cat.scene(&scene).unwrap_or_else(|| panic!("unknown scene '{scene}'; validate first"));
    let float = |a: Axis, default: f64| match b.get(a) {
        Some(AxisValues::Bath(v) | AxisValues::Gamma(v) | AxisValues::Morse(v)
             | AxisValues::Photon(v)) => v[i(a)],
        _ => default,
    };
    let mut coords = [0usize; 1 + Axis::COUNT];
    coords[0] = bi;
    coords[1..].copy_from_slice(&idx);
    Cell {
        block: bi, block_id: b.id.clone(), cell, coords,
        preset: match b.get(Axis::Preset) {
            Some(AxisValues::Preset(v)) => v[i(Axis::Preset)].clone(),
            _ => DEFAULT_PRESET.to_string(),
        },
        seed: match b.get(Axis::Seed) {
            Some(AxisValues::Seed(v)) => match v[i(Axis::Seed)] {
                SeedVal::Abs(s) => Some(s),
                SeedVal::Offset(k) => info.seed.map(|s| s + k),
            },
            _ => info.seed,
        },
        bath: float(Axis::Bath, info.bath),
        gamma: float(Axis::Gamma, info.gamma),
        morse: float(Axis::Morse, info.morse),
        spark: match b.get(Axis::Spark) {
            Some(AxisValues::Spark(v)) => match v[i(Axis::Spark)] { SparkVal::Off => None, SparkVal::At(f) => Some(f) },
            _ => None,
        },
        photon: b.get(Axis::Photon).map(|_| float(Axis::Photon, 0.0)),
        frames: match b.get(Axis::Frames) {
            Some(AxisValues::Frames(v)) => v[i(Axis::Frames)],
            _ => panic!("block '{}' has no frames axis; validate first", b.id),
        },
        scene,
        output: b.output.clone(), detail: b.detail.clone(), obs_window: b.obs_window,
    }
}

// ── Tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    fn cat() -> Catalog {
        Catalog {
            scenes: vec![
                SceneInfo { id: "knallgas".into(), seed: Some(10), bath: 298.0, gamma: 0.05, morse: 1.0 },
                SceneInfo { id: "fixed".into(), seed: None, bath: 300.0, gamma: 0.1, morse: 2.0 },
            ],
            presets: vec!["baseline".into(), "legacy-40a8639".into()],
        }
    }

    #[test]
    fn parses_lists_ranges_offsets_and_off() {
        assert_eq!(parse_axis_arg("seed=+0..+2,7,3..4").unwrap(), AxisValues::Seed(vec![
            SeedVal::Offset(0), SeedVal::Offset(1), SeedVal::Offset(2),
            SeedVal::Abs(7), SeedVal::Abs(3), SeedVal::Abs(4)]));
        assert_eq!(parse_axis_arg("spark=off,10").unwrap(), AxisValues::Spark(vec![SparkVal::Off, SparkVal::At(10)]));
        assert_eq!(parse_axis_arg("bath=298.5,300..301").unwrap(), AxisValues::Bath(vec![298.5, 300.0, 301.0]));
        let e = parse_axis_arg("frames=+3").unwrap_err();
        assert_eq!(e.axis.as_deref(), Some("frames"));
        let e = parse_axis_arg("temp=3").unwrap_err();
        assert!(e.to_string().contains("axis 'temp'") && e.to_string().contains("scene, preset"), "{e}");
        assert!(parse_axis_arg("bath=inf").is_err());
        assert!(parse_axis_arg("seed=5..3").is_err());
    }

    #[test]
    fn arg_and_json_round_trip() {
        let v = parse_axis_arg("gamma=0.1,1e-7,298,0.30000000000000004").unwrap();
        assert_eq!(parse_axis_arg(&v.to_arg()).unwrap(), v);
        let text = r#"{"name":"t","blocks":[
            {"id":"T12","axes":{"scene":["knallgas"],"frames":[1500],"bath":[450.25]},"output":["events"]},
            {"axes":{"scene":["knallgas"],"frames":["10..11"],"seed":["+0..+1"],"spark":[10,"off"]},
             "detail":["output"],"obs_window":[2,6]}]}"#;
        let spec = MatrixSpec::from_json(text).unwrap();
        assert_eq!(spec.blocks[1].id, "b1");
        assert_eq!(MatrixSpec::from_json(&spec.to_json()).unwrap(), spec);
        validate(&spec, &cat()).unwrap();
    }

    #[test]
    fn validate_reports_each_defect_by_axis() {
        let check = |json: &str, axis: &str| {
            let r = MatrixSpec::from_json(json).and_then(|s| validate(&s, &cat()));
            let e = r.expect_err(json);
            assert_eq!(e.axis.as_deref(), Some(axis), "{e}");
            assert!(e.to_string().contains("valid: "), "{e}");
        };
        let b = |axes: &str| format!(r#"{{"blocks":[{{"axes":{{{axes}}}}}]}}"#);
        check(&b(r#""scene":["knallgas"],"frames":[5],"nope":[1]"#), "nope");
        check(&b(r#""scene":["knallgas"],"frames":["x"]"#), "frames");
        check(&b(r#""scene":["mars"],"frames":[5]"#), "scene");
        check(&b(r#""scene":["knallgas"],"frames":[5],"preset":["fast"]"#), "preset");
        check(&b(r#""scene":["knallgas"],"frames":[5],"seed":[1],"seed":[2]"#), "seed");
        check(&b(r#""frames":[5]"#), "scene");
        check(&b(r#""scene":["knallgas"]"#), "frames");
        check(&b(r#""scene":["knallgas"],"frames":[5],"spark":["off"],"photon":[200]"#), "photon");
        check(&b(r#""scene":["knallgas"],"frames":[5],"morse":[0]"#), "morse");
    }

    #[test]
    fn expands_in_coordinate_order_with_defaults() {
        let spec = MatrixSpec::from_args("m", &["scene=knallgas,fixed", "seed=+1,5", "frames=40"]).unwrap();
        validate(&spec, &cat()).unwrap();
        let cells = expand(&spec, &cat());
        assert_eq!(cells.len() as u64, spec.cell_count());
        assert_eq!(cells.len(), 4);
        let coords: Vec<_> = cells.iter().map(|c| c.coords).collect();
        let mut sorted = coords.clone();
        sorted.sort();
        assert_eq!(coords, sorted);
        assert_eq!(cells[0].seed, Some(11));
        assert_eq!(cells[1].seed, Some(5));
        assert_eq!(cells[2].seed, None);
        assert_eq!((cells[0].preset.as_str(), cells[0].bath, cells[0].spark, cells[0].photon),
                   ("baseline", 298.0, None, None));
        assert_eq!((cells[3].gamma, cells[3].morse, cells[3].frames, cells[3].block_id.as_str()),
                   (0.1, 2.0, 40, "cli"));
        assert_eq!(cells[3].coords, [0, 1, 0, 1, 0, 0, 0, 0, 0, 0]);
    }

    #[test]
    fn kernel_catalog_lists_scenes_and_presets() {
        let c = Catalog::kernel();
        assert!(c.scene("knallgas").is_some());
        assert!(c.presets.iter().any(|p| p == DEFAULT_PRESET));
    }

    #[test]
    fn diagnostic_preset_names_need_a_listed_preset_and_a_known_mode() {
        assert_eq!(split_diag_name("baseline+leps-block=off"), Some(("baseline", "off")));
        assert_eq!(split_diag_name("baseline+leps-block=half"), None);
        assert_eq!(split_diag_name("baseline"), None);
        let c = Catalog::kernel();
        assert!(c.has_preset("baseline") && c.has_preset("leps-cons+leps-block=nc-bc"));
        assert!(!c.has_preset("nope+leps-block=off") && !c.has_preset("baseline+leps-block="));
    }
}
