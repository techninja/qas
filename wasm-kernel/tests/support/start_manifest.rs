//! Loader for the start-of-feature manifest `tests/golden/start/manifest.json`
//! (written by `scripts/golden/capture-start.js`). Shared by
//! `tests/start_hashes.rs` (realism-expansion Property 1),
//! `tests/inactive_models.rs` (realism-expansion Property 2) and
//! `tests/subatomic_inactive.rs` (subatomic-expansion Properties 1 and 2)
//! through `#[path = "support/start_manifest.rs"] mod ...;`.
#![allow(dead_code)] // each including test uses a different subset

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;

use serde_json::Value;

pub fn kernel_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

pub struct Cell {
    pub id: String,
    pub scene: String,
    pub preset: String,
    /// The seed axis label (`+0` catalog seed, `+1` the next one).
    pub seed_axis: String,
    pub argv: Vec<String>,
    pub state_hash: String,
    pub stdout_sha256: String,
}

/// A scene × preset × seed row the capture recorded as a scene-load
/// rejection (the design error table) instead of a cell.
pub struct Rejected {
    pub id: String,
    pub scene: String,
    pub preset: String,
    pub seed_axis: String,
    /// The `qas_sim` load error, e.g. `scene 'water_vapor' with config 'coul-ewald': …`.
    pub error: String,
}

pub struct Manifest {
    pub cells: Vec<Cell>,
    pub scenes: Vec<String>,
    pub presets: Vec<String>,
    /// Seed axis labels, in manifest order.
    pub seeds: Vec<String>,
    /// Ids of `baseline` cells that a fold allows to differ.
    pub allowed: HashSet<String>,
    pub rejected: Vec<Rejected>,
}

pub fn str_list(v: &Value, what: &str) -> Vec<String> {
    v.as_array()
        .unwrap_or_else(|| panic!("manifest {what} is an array"))
        .iter()
        .map(|s| s.as_str().unwrap_or_else(|| panic!("{what} item is a string")).to_string())
        .collect()
}

fn text(v: &Value, what: &str) -> String {
    v.as_str().unwrap_or_else(|| panic!("manifest {what} is a string")).to_string()
}

pub fn load_manifest() -> Manifest {
    let path = kernel_dir().join("tests").join("golden").join("start").join("manifest.json");
    let raw = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("read {}: {e}", path.display()));
    let v: Value = serde_json::from_str(&raw).expect("manifest.json is valid JSON");
    let cells: Vec<Cell> = v["cells"]
        .as_array()
        .expect("manifest.cells is an array")
        .iter()
        .map(|c| Cell {
            id: text(&c["id"], "cell.id"),
            scene: text(&c["scene"], "cell.scene"),
            preset: text(&c["preset"], "cell.preset"),
            seed_axis: text(&c["seed_axis"], "cell.seed_axis"),
            argv: str_list(&c["argv"], "cell.argv"),
            state_hash: text(&c["state_hash"], "cell.state_hash"),
            stdout_sha256: text(&c["stdout_sha256"], "cell.stdout_sha256"),
        })
        .collect();
    let by_id: HashMap<&str, &Cell> = cells.iter().map(|c| (c.id.as_str(), c)).collect();
    assert_eq!(by_id.len(), cells.len(), "manifest cell ids are unique");

    let mut allowed = HashSet::new();
    for entry in v["allowed_changes"].as_array().expect("manifest.allowed_changes is an array") {
        let preset = entry["preset"].as_str().unwrap_or("?");
        for id in str_list(&entry["cells"], "allowed_changes[].cells") {
            let cell = by_id
                .get(id.as_str())
                .unwrap_or_else(|| panic!("allowed_changes ({preset}) names unknown cell {id}"));
            assert_eq!(
                cell.preset, "baseline",
                "allowed_changes ({preset}) names non-baseline cell {id}; only baseline cells may change"
            );
            allowed.insert(id);
        }
    }
    let rejected = v["rejected"]
        .as_array()
        .map(|a| a.as_slice())
        .unwrap_or(&[])
        .iter()
        .map(|r| Rejected {
            id: text(&r["id"], "rejected[].id"),
            scene: text(&r["scene"], "rejected[].scene"),
            preset: text(&r["preset"], "rejected[].preset"),
            seed_axis: text(&r["seed_axis"], "rejected[].seed_axis"),
            error: text(&r["error"], "rejected[].error"),
        })
        .collect();
    Manifest {
        cells,
        scenes: str_list(&v["scenes"], "scenes"),
        presets: str_list(&v["presets"], "presets"),
        seeds: str_list(&v["seeds"], "seeds"),
        allowed,
        rejected,
    }
}
