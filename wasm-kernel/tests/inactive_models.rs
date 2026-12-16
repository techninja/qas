//! Inactive-models regression test (realism-expansion task 5.20).
//!
//! With every atom in Natural_Mode and no new model option active (Req 3.3),
//! no Charge_Model (Req 21.8) and no Tunneling_Model (Req 36.5), a run SHALL
//! give the start-of-feature state hash, and the partial-charge column
//! `atoms[b+10]` SHALL keep the scene's fixed charges.
//!
//! The runs are in-process (`State` + `step_frame_inner`), the same calls the
//! `qas_sim` single run makes, so every frame can be inspected:
//!
//! * `baseline_cells_reproduce_start_hash_with_fixed_charges` replays every
//!   `baseline` cell of `tests/golden/start/manifest.json` under
//!   `baseline-pre-b`, the start-of-feature `baseline` config (task 5.27
//!   folded `coul-dsf` into `baseline`) (all scenes, both
//!   recorded seeds, 300 frames). After every frame the partial charges equal
//!   the charges at load bit for bit and `OBS_QEQ_FAIL` / `OBS_FRAG_CHANGES`
//!   are 0; the final state hash equals the manifest.
//! * `prop_inactive_preset_cells_reproduce_start_hash` draws further manifest
//!   cells whose preset has every new option inactive (Property 2 holds "for
//!   the same preset", not only `baseline`).
//! * `prop_any_seed_keeps_fixed_charges` draws any catalog scene, any seed
//!   and a short frame count under `baseline` (no manifest hash exists for
//!   arbitrary seeds, so only the charge half and the counters are checked).
//!
//! The slow full replay through the binary stays in `start_hashes.rs`
//! (Property 1); this test shares its manifest loader.
//!
//! Run: `cargo test --release --features cli --test inactive_models`
#![cfg(feature = "cli")]

// Feature: realism-expansion, Property 2: Inactive new models leave the trajectory unchanged
// **Validates: Requirements 3.3, 21.8, 36.5**

#[path = "support/start_manifest.rs"]
mod start_manifest;

use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

use proptest::prelude::*;
use proptest::sample::Index;
use start_manifest::{load_manifest, Cell};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{load_scene_by_id_seeded, SCENES};

// ── Inactive-option predicate ────────────────────────────────────────────────

/// True when no option added by realism-expansion is active in `c`.
///
/// EXTENSION POINT (task 9.5): add `&& c.tunneling == Tunneling::None` (or the
/// name Phase D gives the field) once the Tunneling_Model field exists.
fn new_options_inactive(c: &KernelConfig) -> bool {
    !c.lj_sign_fix
        && !c.excl_strict
        && !c.cells_uniform
        && !c.bo_dynamics
        && c.elec == Elec::Legacy
        // None of the reference QEq (`Qeq`), split-charge (`Sqe`) or
        // bond-capacitor (`Eeqbc`, task 5.34) models.
        && matches!(c.charge_model, ChargeModel::None)
        && c.spin_orbit == SpinOrbit::None
        // Nor the `leps-smooth` LEPS gate / smooth exclusion (task 5.30).
        && c.leps_smooth == 0.0
        // Nor the `hb-intermol` damping of intermolecular H···O in Δ (task 5.31).
        && c.hb_intermol.is_none()
        // Nor the `leps-cons` replacement of the old 3D-LEPS block (task 5.35).
        && c.leps_block == LepsBlock::Legacy
}

// ── Code paths that are built in but must stay inactive ──────────────────────

/// A build-time code path that is present but inactive in the run. `prepare`
/// runs once after the scene load (frame 0); `check` runs after every frame
/// and returns an error text when the inactive path left a trace.
struct CodePath {
    name: &'static str,
    prepare: fn(&mut State),
    check: fn(&State) -> Result<(), String>,
}

fn no_prepare(_: &mut State) {}
fn no_check(_: &State) -> Result<(), String> {
    Ok(())
}

/// Every run below is repeated once per entry.
const CODE_PATHS: &[CodePath] = &[
    CodePath { name: "plain", prepare: no_prepare, check: no_check },
    // EXTENSION POINT (task 7.10): composition code paths. Add an entry whose
    // `prepare` leaves every atom in Natural_Mode with the composition buffers
    // present and an empty Composition_API op queue, and whose `check`
    // asserts the queue stays empty and no Composition_Event was logged.
    //
    // EXTENSION POINT (task 9.5): tunneling code paths. Add an entry for the
    // build with the tunneling code present and `tunneling: None` (for
    // example a `prepare` that installs a preset copy with the field set to
    // None), and whose `check` asserts no tunneling event or counter moved.
];

// ── One run ──────────────────────────────────────────────────────────────────

/// FNV-1a 64 over the active slots' positions, velocities, then element ids:
/// the `qas_sim` `--state-hash` value (`src/bin/qas_sim/single.rs::state_hash`).
fn state_hash(st: &State) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    let mut eat = |bytes: [u8; 8]| {
        for b in bytes {
            h ^= b as u64;
            h = h.wrapping_mul(0x0000_0100_0000_01b3);
        }
    };
    for off in [0usize, 3] {
        for &i in &st.slots {
            for d in 0..3 {
                eat(st.atoms[i * ATOM_STRIDE + off + d].to_le_bytes());
            }
        }
    }
    for &i in &st.slots {
        eat((st.el_idx[i] as u64).to_le_bytes());
    }
    h
}

/// Run `scene` for `frames` frames under `cfg` the way the `qas_sim` single
/// run does (no spark, no commands). After every frame the slots and their
/// partial charges equal those at load bit for bit and the new counters are
/// 0. Returns the final state hash.
fn run_checked(
    cfg: &'static KernelConfig,
    scene: &str,
    seed: Option<u64>,
    frames: u64,
    path: &CodePath,
) -> Result<u64, String> {
    let mut st = State::new();
    st.cfg = cfg;
    if !load_scene_by_id_seeded(&mut st, scene, seed) {
        return Err(format!("unknown scene {scene}"));
    }
    (path.prepare)(&mut st);
    let slots0 = st.slots.clone();
    let fixed: Vec<u64> = slots0.iter().map(|&i| st.atoms[i * ATOM_STRIDE + 10].to_bits()).collect();
    // The CLI computes frame-0 Observables before the first step.
    refresh_obs(&mut st);
    for k in 1..=frames {
        step_frame_inner(&mut st);
        if st.slots != slots0 {
            return Err(format!("frame {k}: active slots changed"));
        }
        for (n, &i) in slots0.iter().enumerate() {
            let q = st.atoms[i * ATOM_STRIDE + 10];
            if q.to_bits() != fixed[n] {
                return Err(format!(
                    "frame {k}: slot {i} partial charge {q:e} != fixed scene charge {:e}",
                    f64::from_bits(fixed[n])
                ));
            }
        }
        for (idx, what) in [(OBS_QEQ_FAIL, "qeq_fail"), (OBS_FRAG_CHANGES, "frag_changes")] {
            if st.obs[idx] != 0.0 {
                return Err(format!("frame {k}: OBS {idx} ({what}) = {} under an inactive Charge_Model", st.obs[idx]));
            }
        }
        (path.check)(&st).map_err(|e| format!("frame {k}: {e}"))?;
    }
    Ok(state_hash(&st))
}

/// (scene, seed, frames) of a manifest cell, from its `qas_sim` argv
/// `<scene> <frames> … [--seed N] …`.
fn cell_run(cell: &Cell) -> (String, Option<u64>, u64) {
    let scene = cell.argv[0].clone();
    let frames = cell.argv[1].parse().unwrap_or_else(|_| panic!("{}: argv[1] is the frame count", cell.id));
    let seed = cell
        .argv
        .iter()
        .position(|a| a == "--seed")
        .map(|p| cell.argv[p + 1].parse().unwrap_or_else(|_| panic!("{}: --seed value", cell.id)));
    (scene, seed, frames)
}

/// The start-of-feature `baseline` physics. Since the task 5.27 fold
/// `baseline` is `coul-dsf` (a new option active) and the pre-fold config is
/// the preset `baseline-pre-b`, so the manifest's `baseline` cells (recorded
/// at the start of the feature) are replayed under it.
const START_BASELINE: &str = "baseline-pre-b";

/// Whether manifest scene `id` is a scene of this test's start of feature.
/// A Subatomic_Layer scene (subatomic-expansion task 1.14 on, `subatomic:
/// true`) was recorded after the 5.27 fold, under the folded `baseline`
/// with the layer on: it has no pre-fold hash for `START_BASELINE` to
/// reproduce, so this test leaves its cells to `start_hashes.rs`.
fn start_scene(id: &str) -> bool {
    wasm_kernel::scenes::find_scene(id).map_or(true, |d| !d.subatomic)
}

/// Run one manifest cell on every code path; error text on the first failure.
fn check_cell(cell: &Cell, hash_may_differ: bool) -> Result<(), String> {
    let name = if cell.preset == "baseline" { START_BASELINE } else { cell.preset.as_str() };
    let cfg = find_config(name).ok_or_else(|| format!("{}: unknown preset", cell.id))?;
    if !new_options_inactive(cfg) {
        return Err(format!("{}: preset {} has a new option active", cell.id, cell.preset));
    }
    let (scene, seed, frames) = cell_run(cell);
    for path in CODE_PATHS {
        let hash = run_checked(cfg, &scene, seed, frames, path).map_err(|e| format!("{} [{}]: {e}", cell.id, path.name))?;
        let hex = format!("{hash:016x}");
        if hex != cell.state_hash && !hash_may_differ {
            return Err(format!("{} [{}]: state_hash {hex} (want {})", cell.id, path.name, cell.state_hash));
        }
    }
    Ok(())
}

// ── Tests ────────────────────────────────────────────────────────────────────

#[test]
fn predicate_separates_baseline_from_new_model_presets() {
    assert!(new_options_inactive(find_config(START_BASELINE).unwrap()), "{START_BASELINE} has a new option active");
    // The predicate is not vacuous: each new-option preset trips it, and so
    // does `baseline` since the task 5.27 fold of `coul-dsf`.
    for name in ["g15-lj", "g17-excl", "g18-cells", "g19-bo-dyn", "coul-dsf", "qeq-dsf", "sqe-dsf", "sqe-ewald", "sqe-dsf-sub1",
                 "eeqbc-dsf", "eeqbc-ewald", "polar-1", "uff-geometric-g15", "baseline", "leps-smooth",
                 "hb-intermol", "hb-intermol-lj", "baseline-pre-hb", "leps-cons"] {
        let cfg = find_config(name).unwrap_or_else(|| panic!("preset {name} exists"));
        assert!(!new_options_inactive(cfg), "{name} counts as inactive");
    }
}

#[test]
fn baseline_cells_reproduce_start_hash_with_fixed_charges() {
    let m = load_manifest();
    let cells: Vec<&Cell> = m.cells.iter().filter(|c| c.preset == "baseline" && start_scene(&c.scene)).collect();
    assert!(!cells.is_empty(), "manifest has baseline cells");

    let next = AtomicUsize::new(0);
    let failures = Mutex::new(Vec::<String>::new());
    let threads = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4);
    std::thread::scope(|s| {
        for _ in 0..threads {
            s.spawn(|| loop {
                let i = next.fetch_add(1, Ordering::Relaxed);
                let Some(&cell) = cells.get(i) else { break };
                // Replayed under `baseline-pre-b`, so even the cells the
                // 5.27 fold lists in `allowed_changes` must reproduce.
                if let Err(e) = check_cell(cell, false) {
                    failures.lock().unwrap().push(e);
                }
            });
        }
    });
    let mut failures = failures.into_inner().unwrap();
    failures.sort();
    assert!(
        failures.is_empty(),
        "{} of {} baseline cell(s) fail with every new model inactive:\n{}",
        failures.len(),
        cells.len(),
        failures.join("\n")
    );
    eprintln!(
        "inactive_models: {} baseline cell(s) × {} code path(s) reproduce with fixed charges",
        cells.len(),
        CODE_PATHS.len()
    );
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(8))]

    /// Manifest cells of other start-of-feature presets with every new option
    /// inactive reproduce their recorded hash with fixed charges.
    #[test]
    fn prop_inactive_preset_cells_reproduce_start_hash(pick in any::<Index>()) {
        let m = load_manifest();
        let cells: Vec<&Cell> = m
            .cells
            .iter()
            .filter(|c| c.preset != "baseline" && start_scene(&c.scene))
            .filter(|c| find_config(&c.preset).map_or(false, new_options_inactive))
            .collect();
        prop_assume!(!cells.is_empty());
        let cell = cells[pick.index(cells.len())];
        if let Err(e) = check_cell(cell, false) {
            return Err(TestCaseError::fail(e));
        }
    }

    /// Any catalog scene and any seed under `baseline` keeps its fixed
    /// charges and leaves the Charge_Model counters at 0. A Subatomic_Layer
    /// scene is left out: its decays change charges by design (³H → ³He⁺;
    /// superheavy_chain's ²⁹⁴Og decays within a few frames, task 13.7).
    #[test]
    fn prop_any_seed_keeps_fixed_charges(pick in any::<Index>(), seed in any::<u64>(), frames in 1u64..=20) {
        let scenes: Vec<&str> = SCENES.iter().map(|d| d.id).filter(|id| start_scene(id)).collect();
        let scene = scenes[pick.index(scenes.len())];
        for path in CODE_PATHS {
            if let Err(e) = run_checked(DEFAULT_CONFIG, scene, Some(seed), frames, path) {
                return Err(TestCaseError::fail(format!("{scene} seed {seed} [{}]: {e}", path.name)));
            }
        }
    }
}
