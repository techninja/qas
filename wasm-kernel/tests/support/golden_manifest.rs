//! Loader for the Golden_Test manifest `tests/golden/manifest.json` (written
//! by `scripts/capture-golden.js`). Shared by `tests/determinism.rs` (the
//! binary replay) and `tests/subatomic_inactive.rs` (the in-process replay
//! with the Subatomic_Layer off) through
//! `#[path = "support/golden_manifest.rs"] mod ...;`.
#![allow(dead_code)] // each including test uses a different subset

use std::path::PathBuf;

use serde_json::Value;

pub fn kernel_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

pub fn golden_dir() -> PathBuf {
    kernel_dir().join("tests").join("golden")
}

pub struct Entry {
    pub id: String,
    pub kind: String,
    pub argv: Vec<String>,
    /// (file key, golden file name), e.g. ("stdout", "<id>.stdout.tsv").
    pub files: Vec<(String, String)>,
}

impl Entry {
    /// The golden file recorded under `key` (`stdout`, `final_atoms`, `stderr`).
    pub fn file(&self, key: &str) -> Option<PathBuf> {
        self.files.iter().find(|(k, _)| k == key).map(|(_, name)| golden_dir().join(name))
    }
}

pub fn load_manifest() -> Vec<Entry> {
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
