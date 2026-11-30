//! Loader for the start-of-feature manifest `tests/golden/start/manifest.json`
//! (written by `scripts/golden/capture-start.js`). Shared by
//! `tests/start_hashes.rs` (Property 1) and `tests/inactive_models.rs`
//! (Property 2) through `#[path = "support/start_manifest.rs"] mod ...;`.
#![allow(dead_code)] // each including test uses a different subset

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;

use serde_json::Value;

pub fn kernel_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

pub struct Cell {
    pub id: String,
    pub preset: String,
    pub argv: Vec<String>,
    pub state_hash: String,
    pub stdout_sha256: String,
}

pub struct Manifest {
    pub cells: Vec<Cell>,
    pub scenes: Vec<String>,
    pub presets: Vec<String>,
    /// Ids of `baseline` cells that a fold allows to differ.
    pub allowed: HashSet<String>,
}

pub fn str_list(v: &Value, what: &str) -> Vec<String> {
    v.as_array()
        .unwrap_or_else(|| panic!("manifest {what} is an array"))
        .iter()
        .map(|s| s.as_str().unwrap_or_else(|| panic!("{what} item is a string")).to_string())
        .collect()
}

pub fn load_manifest() -> Manifest {
    let path = kernel_dir().join("tests").join("golden").join("start").join("manifest.json");
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("read {}: {e}", path.display()));
    let v: Value = serde_json::from_str(&text).expect("manifest.json is valid JSON");
    let cells: Vec<Cell> = v["cells"]
        .as_array()
        .expect("manifest.cells is an array")
        .iter()
        .map(|c| Cell {
            id: c["id"].as_str().expect("cell.id").to_string(),
            preset: c["preset"].as_str().expect("cell.preset").to_string(),
            argv: str_list(&c["argv"], "cell.argv"),
            state_hash: c["state_hash"].as_str().expect("cell.state_hash").to_string(),
            stdout_sha256: c["stdout_sha256"].as_str().expect("cell.stdout_sha256").to_string(),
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
    let scenes = str_list(&v["scenes"], "scenes");
    let presets = str_list(&v["presets"], "presets");
    Manifest { cells, scenes, presets, allowed }
}
