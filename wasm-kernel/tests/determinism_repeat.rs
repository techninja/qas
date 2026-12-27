//! CLI determinism: repeated `qas_sim` runs with the same scene id, seed and
//! frame count must produce byte-identical output.
//!
//! Run with `cargo test --release --features cli --test determinism_repeat`.
#![cfg(feature = "cli")]

use proptest::prelude::*;
use std::process::{Command, Output};

const BIN: &str = env!("CARGO_BIN_EXE_qas_sim");

/// Scene_Catalog ids, as printed by `qas_sim --list-scenes` (a JSON string array).
fn scene_ids() -> Vec<String> {
    let out = Command::new(BIN).arg("--list-scenes").output().expect("run qas_sim --list-scenes");
    assert!(out.status.success(), "--list-scenes failed: {}", String::from_utf8_lossy(&out.stderr));
    let text = String::from_utf8(out.stdout).expect("utf-8 scene list");
    let ids: Vec<String> = text
        .trim()
        .trim_start_matches('[')
        .trim_end_matches(']')
        .split(',')
        .map(|s| s.trim().trim_matches('"').to_string())
        .filter(|s| !s.is_empty())
        .collect();
    assert!(!ids.is_empty(), "empty scene catalog: {text}");
    ids
}

fn run(args: &[String]) -> Output {
    Command::new(BIN).args(args).output().expect("run qas_sim")
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(24))]

    // Feature: physics-platform-buildout, Property 27: Same scene and seed give identical states across targets and runs (CLI half)
    // **Validates: Requirements 8.4**
    #[test]
    fn same_scene_seed_frames_give_identical_output(
        scene_idx in any::<prop::sample::Index>(),
        seed in any::<u64>(),
        frames in 1u64..=120,
        dump_init in any::<bool>(),
        atoms in any::<bool>(),
    ) {
        let ids = scene_ids();
        let scene = ids[scene_idx.index(ids.len())].clone();
        let mut args = vec![scene.clone(), frames.to_string(), "--seed".into(), seed.to_string()];
        if dump_init { args.push("--dump-init".into()); }
        if atoms { args.push("--atoms".into()); }

        let a = run(&args);
        let b = run(&args);
        prop_assert!(a.status.success(), "qas_sim {:?} failed: {}", args, String::from_utf8_lossy(&a.stderr));
        prop_assert!(!a.stdout.is_empty(), "qas_sim {:?} printed nothing", args);
        prop_assert_eq!(a.status.code(), b.status.code(), "exit codes differ for {:?}", args);
        prop_assert!(a.stdout == b.stdout, "stdout differs for scene={} seed={} frames={} args={:?}", scene, seed, frames, args);
        prop_assert!(a.stderr == b.stderr, "stderr differs for scene={} seed={} frames={} args={:?}", scene, seed, frames, args);
    }
}
