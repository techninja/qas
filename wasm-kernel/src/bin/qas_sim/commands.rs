//! `--commands <file>`: timestamped user commands for a single run.
//!
//! The file is a JSON array of Sim_Worker command messages with an
//! `atFrame`, in the worker's shapes:
//!
//! ```json
//! [{"atFrame": 12, "type": "bath", "t": 500, "morseScale": 1.0},
//!  {"atFrame": 30, "type": "gamma", "g": 0.1},
//!  {"atFrame": 40, "type": "config", "name": "so-quench"},
//!  {"atFrame": 50, "type": "spark"}]
//! ```
//!
//! A command with `atFrame: f` is applied after `f` frames, before frame
//! f+1 is stepped and before a `--spark-at f` ignition; commands of the same
//! frame apply in file order. This is the order of `simCore.js` (due
//! commands, then the armed spark, then `step_frame`), so the same list sent
//! to the worker steps the same sequence (Req 4.4). Commands at frames ≥ the
//! run length never apply. Each command calls the kernel function of the
//! matching `wasm_*` export.
use super::single::LoadedScene;
use serde_json::Value;
use wasm_kernel::physics::*;

/// One user command.
#[derive(Debug, Clone, PartialEq)]
pub enum Command {
    /// `wasm_set_bath(t, morseScale)`; `morseScale` defaults to 1 as in the worker.
    Bath { t: f64, morse: f64 },
    /// `wasm_set_gamma(g)`.
    Gamma(f64),
    /// `wasm_set_config(name)`.
    Config(&'static str),
    /// The Spark button: `wasm_fire_ignition` (the scene's own ignition).
    Spark,
}

/// A command and the frame it applies at.
#[derive(Debug, Clone, PartialEq)]
pub struct Timed {
    pub frame: u64,
    pub cmd:   Command,
}

fn num(v: &Value, key: &str, i: usize, ok: impl Fn(f64) -> bool) -> Result<f64, String> {
    match v.get(key).and_then(Value::as_f64) {
        Some(x) if x.is_finite() && ok(x) => Ok(x),
        _ => Err(format!("--commands: entry {i}: '{key}' must be a valid number")),
    }
}

/// Parse a command list, stable-sorted by frame (file order within a frame).
pub fn parse(json: &str) -> Result<Vec<Timed>, String> {
    let v: Value = serde_json::from_str(json).map_err(|e| format!("--commands: JSON parse error: {e}"))?;
    let list = v.as_array().ok_or("--commands: expected a JSON array")?;
    let mut out = Vec::with_capacity(list.len());
    for (i, e) in list.iter().enumerate() {
        let frame = e.get("atFrame").and_then(Value::as_u64)
            .ok_or_else(|| format!("--commands: entry {i}: 'atFrame' must be an unsigned integer"))?;
        let cmd = match e.get("type").and_then(Value::as_str) {
            Some("bath") => Command::Bath {
                t: num(e, "t", i, |x| x >= 0.0)?,
                morse: if e.get("morseScale").is_some() { num(e, "morseScale", i, |x| x > 0.0)? } else { 1.0 },
            },
            Some("gamma") => Command::Gamma(num(e, "g", i, |x| x >= 0.0)?),
            Some("config") => {
                let n = e.get("name").and_then(Value::as_str).unwrap_or("");
                Command::Config(find_config(n).ok_or_else(|| format!("--commands: entry {i}: {}", unknown_config_msg(n)))?.name)
            }
            Some("spark") => Command::Spark,
            other => return Err(format!("--commands: entry {i}: unknown type {other:?} (bath, gamma, config, spark)")),
        };
        out.push(Timed { frame, cmd });
    }
    out.sort_by_key(|t| t.frame);
    Ok(out)
}

/// Read and parse a `--commands` file.
pub fn load(path: &str) -> Result<Vec<Timed>, String> {
    let s = std::fs::read_to_string(path).map_err(|e| format!("Cannot read {path}: {e}"))?;
    parse(&s)
}

/// Apply one command to the run state.
pub fn apply(st: &mut State, scene: &LoadedScene, cmd: &Command) {
    match cmd {
        Command::Bath { t, morse } => set_bath(st, *t, *morse),
        Command::Gamma(g) => set_gamma(st, *g),
        Command::Config(name) => { let _ = st.set_config(name); }
        Command::Spark => scene.fire(st, None),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn parses_worker_shapes_and_sorts_stably() {
        let c = parse(r#"[{"atFrame":5,"type":"spark"},{"atFrame":2,"type":"bath","t":500},
                          {"atFrame":2,"type":"gamma","g":0.1},{"atFrame":0,"type":"config","name":"so-quench"}]"#).unwrap();
        assert_eq!(c, vec![
            Timed { frame: 0, cmd: Command::Config("so-quench") },
            Timed { frame: 2, cmd: Command::Bath { t: 500.0, morse: 1.0 } },
            Timed { frame: 2, cmd: Command::Gamma(0.1) },
            Timed { frame: 5, cmd: Command::Spark },
        ]);
    }
    #[test]
    fn rejects_bad_entries() {
        for bad in [r#"{}"#, r#"[{"type":"spark"}]"#, r#"[{"atFrame":-1,"type":"spark"}]"#,
                    r#"[{"atFrame":1,"type":"bath"}]"#, r#"[{"atFrame":1,"type":"gamma","g":-1}]"#,
                    r#"[{"atFrame":1,"type":"config","name":"bogus"}]"#, r#"[{"atFrame":1,"type":"drag"}]"#] {
            assert!(parse(bad).is_err(), "{bad}");
        }
    }
}
