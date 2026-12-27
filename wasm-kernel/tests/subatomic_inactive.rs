//! Start-of-feature regression with the Subatomic_Layer present and off
//! (subatomic-expansion task 1.3; design D1, Component 1, Testing Strategy;
//! Req 1.2–1.5, 6.4). It is the regression net for every later task.
//!
//! Already covered through the `qas_sim` binary, run without `--subatomic`:
//! `start_hashes.rs` replays every Start_Hash_Manifest cell (state hash and
//! stdout SHA-256) and `determinism.rs` every Golden_Test entry (stdout,
//! final atoms, stderr). This file replays the same recordings in-process,
//! with the layer explicitly off, and adds the legacy random-draw checks:
//!
//! Property 1 (`support/layer_off.rs`):
//! * every run asserts that its scene and preset load with the layer off,
//!   switches it off explicitly (`wasm_set_subatomic(false)`), and checks
//!   after every frame that the layer left no trace (`LAYER_OFF_CHECKS`, the
//!   extension point for the buffers later tasks add);
//! * `stratified_manifest_cells_reproduce_with_the_layer_off` (default): all
//!   `legacy-40a8639` and `baseline` cells plus two cells per other preset,
//!   one per seed axis, on rotating scenes; the state hash must equal the
//!   manifest unless the cell is in `allowed_changes`;
//! * `every_manifest_cell_reproduces_with_the_layer_off` (`#[ignore]`, about
//!   22 minutes on 12 cores, as long as `start_hashes.rs`): the same for all
//!   5008 cells;
//! * `prop_any_manifest_cell_reproduces_with_the_layer_off`: 8 random cells
//!   per run, so the whole manifest is sampled over time;
//! * `rejected_cells_stay_rejected`: the recorded scene-load rejections;
//! * `golden_single_runs_reproduce_with_the_layer_off`: every `single`
//!   Golden_Test entry under `legacy-40a8639`, the final atoms byte for byte
//!   and every stdout column except `spike` on every frame (the 4
//!   `legacy_sweep` entries need the CLI's JSON loader and sweep drivers and
//!   stay with `determinism.rs`);
//! * `plasma_and_thermostat_heavy_runs_keep_their_start_hashes`: no manifest
//!   cell or golden entry runs the plasma break (bath above 3800 K) or a high
//!   thermostat γ, so those runs are pinned to hashes recorded with the
//!   start-of-feature binary.
//!
//! Property 2 (`support/legacy_draws.rs`): the thermostat and plasma-break
//! draws are pinned to recorded values, and two probes read them back out of
//! the running kernel bit for bit, with the layer on and off.
//!
//! Run: `cargo test --release --features cli --test subatomic_inactive`
//! (add `-- --ignored` for the full manifest).
#![cfg(feature = "cli")]

#[path = "support/golden_manifest.rs"]
mod golden_manifest;
#[path = "support/layer_off.rs"]
mod layer_off;
#[path = "support/legacy_draws.rs"]
mod legacy_draws;
#[path = "support/start_manifest.rs"]
mod start_manifest;

use std::collections::{BTreeSet, HashMap};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::Instant;

use golden_manifest::Entry;
use layer_off::{
    atom_lines, build_layer_off, build_with_layer, frame_row_columns, run_layer_off, state_hash, strip_spike, RunArgs,
};
use legacy_draws::*;
use proptest::prelude::*;
use proptest::sample::Index;
use start_manifest::{load_manifest, Cell, Manifest};
use wasm_kernel::layout::el_mass;
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{find_scene, load_scene_def, Geometry, Ignition, SceneDef, A, SCENES};

// ── Shared ───────────────────────────────────────────────────────────────────

fn manifest() -> &'static Manifest {
    static M: OnceLock<Manifest> = OnceLock::new();
    M.get_or_init(load_manifest)
}

/// Whether manifest scene `id` predates the feature: its Scene_Catalog flag
/// is off. An opted-in scene (task 1.14's `atom_builder`) loads with the
/// layer on by design; its cells are new cells (Req 1.7) recorded with the
/// layer on, which `start_hashes.rs` replays through the binary and
/// `opted_in_scene_cells_are_new_cells` checks. Property 1 is about the
/// other scenes.
fn predates(id: &str) -> bool {
    find_scene(id).map_or(true, |d| !d.subatomic)
}

/// The manifest cells of the scenes that predate the feature.
fn layer_off_cells(m: &Manifest) -> Vec<&Cell> {
    m.cells.iter().filter(|c| predates(&c.scene)).collect()
}

/// Run `f` on every item on all cores; the sorted error texts.
fn parallel<T: Sync>(items: &[T], f: impl Fn(&T) -> Result<(), String> + Sync) -> Vec<String> {
    let next = AtomicUsize::new(0);
    let failures = Mutex::new(Vec::new());
    let threads = std::thread::available_parallelism().map_or(4, |n| n.get()).min(items.len().max(1));
    std::thread::scope(|s| {
        for _ in 0..threads {
            s.spawn(|| {
                while let Some(item) = items.get(next.fetch_add(1, Ordering::Relaxed)) {
                    if let Err(e) = f(item) {
                        failures.lock().unwrap().push(e);
                    }
                }
            });
        }
    });
    let mut v = failures.into_inner().unwrap();
    v.sort();
    v
}

// ── Property 1: manifest cells ───────────────────────────────────────────────

/// Replay one cell in-process with the layer off. Ok(true) when the state
/// hash matches the manifest, Ok(false) when it differs and the cell is in
/// `allowed_changes`.
fn replay_cell(m: &Manifest, cell: &Cell) -> Result<bool, String> {
    let a = RunArgs::parse(&cell.argv).map_err(|e| format!("{}: {e}", cell.id))?;
    let cfg = a.config(&cell.preset).map_err(|e| format!("{}: {e}", cell.id))?;
    if a.scene != cell.scene || cfg.name != cell.preset {
        return Err(format!("{}: argv names {} under {}", cell.id, a.scene, cfg.name));
    }
    let st = run_layer_off(&a, cfg, &mut |_| Ok(())).map_err(|e| format!("{}: {e}", cell.id))?;
    let hex = format!("{:016x}", state_hash(&st));
    match (hex == cell.state_hash, m.allowed.contains(&cell.id)) {
        (true, _) => Ok(true),
        (false, true) => Ok(false),
        (false, false) => Err(format!("{}: state_hash {hex} (want {})", cell.id, cell.state_hash)),
    }
}

/// Replay `cells` in parallel and fail listing every differing cell.
fn replay_cells(what: &str, cells: &[&Cell]) {
    let m = manifest();
    let t0 = Instant::now();
    let differ_allowed = AtomicUsize::new(0);
    let failures = parallel(cells, |c| {
        if !replay_cell(m, c)? {
            differ_allowed.fetch_add(1, Ordering::Relaxed);
        }
        Ok(())
    });
    assert!(
        failures.is_empty(),
        "{} of {} {what} cell(s) differ with the Subatomic_Layer off:\n{}",
        failures.len(),
        cells.len(),
        failures.join("\n")
    );
    eprintln!(
        "subatomic_inactive: {} {what} cell(s) reproduce with the layer off ({} allowed_changes cell(s) differ) in {:.1} s",
        cells.len(),
        differ_allowed.load(Ordering::Relaxed),
        t0.elapsed().as_secs_f64()
    );
}

/// Presets whose every cell is in the default sample: the Golden_Test preset
/// and the preset every new subatomic preset is built on.
const FULL_ROWS: &[&str] = &["legacy-40a8639", "baseline"];

/// The default sample: every `FULL_ROWS` cell, and for every other preset one
/// cell per seed axis. The scene rotates with the preset, and each seed axis
/// starts half a catalog further on, so every scene meets every seed axis; a
/// rejected coordinate moves on to the next scene.
fn stratified(m: &Manifest) -> Vec<&Cell> {
    let cells = layer_off_cells(m);
    let by_coord: HashMap<(&str, &str, &str), &Cell> =
        cells.iter().map(|&c| ((c.scene.as_str(), c.preset.as_str(), c.seed_axis.as_str()), c)).collect();
    let mut out: Vec<&Cell> = cells.iter().copied().filter(|c| FULL_ROWS.contains(&c.preset.as_str())).collect();
    let scenes: Vec<&str> = m.scenes.iter().map(String::as_str).filter(|s| predates(s)).collect();
    let n = scenes.len();
    let others = m.presets.iter().filter(|p| !FULL_ROWS.contains(&p.as_str()));
    for (q, p) in others.enumerate() {
        for (k, axis) in m.seeds.iter().enumerate() {
            let start = q + k * n / m.seeds.len();
            let cell = (0..n)
                .map(|t| scenes[(start + t) % n])
                .find_map(|s| by_coord.get(&(s, p.as_str(), axis.as_str())).copied());
            out.extend(cell);
        }
    }
    out
}

#[test]
fn stratified_sample_covers_every_preset_scene_and_seed_axis() {
    let m = manifest();
    let sample = stratified(m);
    let has = |f: &dyn Fn(&Cell) -> bool| sample.iter().any(|c| f(c));
    assert!(sample.iter().all(|c| predates(&c.scene)), "the sample holds only scenes that predate the feature");
    for axis in &m.seeds {
        for p in &m.presets {
            assert!(has(&|c| &c.preset == p && &c.seed_axis == axis), "sample misses preset {p} seed {axis}");
        }
        for s in m.scenes.iter().filter(|s| predates(s)) {
            assert!(has(&|c| &c.scene == s && &c.seed_axis == axis), "sample misses scene {s} seed {axis}");
        }
    }
    let ids: BTreeSet<&str> = sample.iter().map(|c| c.id.as_str()).collect();
    assert_eq!(ids.len(), sample.len(), "sample cells are distinct");
    eprintln!("subatomic_inactive: default sample {} of {} cells", sample.len(), m.cells.len());
}

// Feature: subatomic-expansion, Property 1: Existing scenes and presets reproduce their start-of-feature output
// **Validates: Requirements 1.2, 1.3, 1.4, 1.5**
#[test]
fn stratified_manifest_cells_reproduce_with_the_layer_off() {
    replay_cells("sampled", &stratified(manifest()));
}

// Feature: subatomic-expansion, Property 1: Existing scenes and presets reproduce their start-of-feature output
// **Validates: Requirements 1.2, 1.4, 1.5**
#[test]
#[ignore = "full Start_Hash_Manifest in-process (about 22 min); the default run replays a stratified sample"]
fn every_manifest_cell_reproduces_with_the_layer_off() {
    replay_cells("manifest", &layer_off_cells(manifest()));
}

/// Req 1.7: an opted-in scene's cells are new cells. Each such scene is in
/// the manifest after every scene that predates the feature (so
/// `capture-start.js --add-new` appended it), has a cell or a load
/// rejection for every preset and seed axis, and none of its cells is in
/// `allowed_changes`, the list a fold uses to change existing cells.
#[test]
fn opted_in_scene_cells_are_new_cells() {
    let m = manifest();
    for def in SCENES.iter().filter(|d| d.subatomic) {
        assert!(m.scenes.iter().any(|s| s == def.id),
                "{} is not in the manifest: run `node scripts/golden/capture-start.js --check --add-new`", def.id);
    }
    let first_new = m.scenes.iter().position(|s| !predates(s)).unwrap_or(m.scenes.len());
    assert!(m.scenes[first_new..].iter().all(|s| !predates(s)), "opted-in scenes are appended last");
    for s in &m.scenes[first_new..] {
        for p in &m.presets {
            for axis in &m.seeds {
                let at = |sc: &str, pr: &str, ax: &str| sc == s && pr == p && ax == axis;
                let n = m.cells.iter().filter(|c| at(&c.scene, &c.preset, &c.seed_axis)).count()
                    + m.rejected.iter().filter(|r| at(&r.scene, &r.preset, &r.seed_axis)).count();
                assert_eq!(n, 1, "{s} × {p} × {axis}: one cell or one rejection");
            }
        }
        let cells: Vec<&Cell> = m.cells.iter().filter(|c| &c.scene == s).collect();
        assert!(cells.iter().all(|c| !m.allowed.contains(&c.id)), "{s}: a new cell is in allowed_changes");
        eprintln!("subatomic_inactive: opted-in scene {s} has {} new cell(s)", cells.len());
    }
}

#[test]
fn rejected_cells_stay_rejected() {
    let m = manifest();
    assert!(!m.rejected.is_empty(), "the manifest records the water_vapor Ewald rejections");
    for r in m.rejected.iter().filter(|r| predates(&r.scene)) {
        let a = RunArgs { scene: r.scene.clone(), preset: Some(r.preset.clone()), ..RunArgs::default() };
        let cfg = a.config("").unwrap();
        match build_layer_off(&a, cfg) {
            Ok(_) => panic!("{} ({}) loads; the manifest records the rejection {}", r.id, r.seed_axis, r.error),
            Err(e) => assert_eq!(e, r.error, "{}: rejection message", r.id),
        }
    }
}

// ── Property 1: Golden_Test ──────────────────────────────────────────────────

/// The preset `determinism.rs` replays the golden files under.
const GOLDEN_CONFIG: &str = "legacy-40a8639";

/// The golden stdout header of a run without `--obs`.
const GOLDEN_HEADER: &str = "frame\tke_kj\tke_target\tke_ratio\tbonds\tz_mean_pm\tz_max_pm\tspike\tevents\tbond_log";

fn read(e: &Entry, key: &str) -> Result<String, String> {
    let path = e.file(key).ok_or_else(|| format!("{}: no `{key}` golden file", e.id))?;
    std::fs::read_to_string(&path).map_err(|err| format!("{}: read {}: {err}", e.id, path.display()))
}

/// First differing line of two texts.
fn first_diff(want: &str, got: &str) -> String {
    let (mut w, mut g) = (want.lines(), got.lines());
    for n in 1.. {
        match (w.next(), g.next()) {
            (Some(x), Some(y)) if x == y => {}
            (None, None) => return "same lines, different bytes".to_string(),
            (x, y) => return format!("line {n}: golden {x:?}, in-process {y:?}"),
        }
    }
    unreachable!()
}

fn golden_entry(e: &Entry) -> Result<(), String> {
    let a = RunArgs::parse(&e.argv).map_err(|err| format!("{}: {err}", e.id))?;
    let cfg = a.config(GOLDEN_CONFIG)?;
    let stdout = read(e, "stdout")?;
    let mut lines = stdout.lines();
    if lines.next() != Some(GOLDEN_HEADER) {
        return Err(format!("{}: golden stdout header changed", e.id));
    }
    let rows: Vec<&str> = lines.collect();
    let mut k = 0;
    let st = run_layer_off(&a, cfg, &mut |f| {
        let want = rows.get(k).ok_or_else(|| format!("frame {}: no golden row", f.st.frame_count))?;
        if strip_spike(want) != frame_row_columns(&f) {
            return Err(format!("stdout row {}: golden {want:?}, in-process {:?}", k + 1, frame_row_columns(&f)));
        }
        k += 1;
        Ok(())
    })
    .map_err(|err| format!("{}: {err}", e.id))?;
    if k != rows.len() {
        return Err(format!("{}: {k} frames, the golden stdout has {}", e.id, rows.len()));
    }
    let want = read(e, "final_atoms")?;
    let got = atom_lines(&st);
    if got != want {
        return Err(format!("{}: final_atoms {}", e.id, first_diff(&want, &got)));
    }
    Ok(())
}

// Feature: subatomic-expansion, Property 1: Existing scenes and presets reproduce their start-of-feature output
// **Validates: Requirements 1.2, 1.3, 1.5**
#[test]
fn golden_single_runs_reproduce_with_the_layer_off() {
    let all = golden_manifest::load_manifest();
    let kinds: BTreeSet<&str> = all.iter().map(|e| e.kind.as_str()).collect();
    assert_eq!(kinds, BTreeSet::from(["legacy_sweep", "single"]), "a new golden entry kind needs an in-process replay here");
    let single: Vec<&Entry> = all.iter().filter(|e| e.kind == "single").collect();
    let failures = parallel(&single, |e| golden_entry(e));
    assert!(failures.is_empty(), "{} golden single run(s) differ with the layer off:\n{}", failures.len(), failures.join("\n"));
    eprintln!(
        "subatomic_inactive: {} golden single run(s) reproduce with the layer off; {} legacy_sweep entries stay with determinism.rs",
        single.len(),
        all.len() - single.len()
    );
}

/// `qas_sim <argv> --state-hash --no-timing` at the start of the feature:
/// recorded with the binary built from `git archive` of commit e4df627 (the
/// tree before task 1.1) and equal from the tree with tasks 1.1 and 1.2. The
/// first six run the plasma break, the last three a thermostat at γ = 1/fs.
/// A fold into `baseline` under the Fold_Rule re-records the `baseline` pins,
/// as it extends the manifest's `allowed_changes`.
const START_PINS: &[(&str, &str)] = &[
    ("water_cluster 100 --bath 6000 --config baseline", "528ba71770ff9dee"),
    ("water_cluster 100 --bath 6000 --config legacy-40a8639", "6abedb225d93bab8"),
    ("knallgas_3d 100 --bath 5000 --config baseline", "28136381d1e8e2b8"),
    ("knallgas_3d 100 --bath 5000 --config legacy-40a8639", "b2018821aa801961"),
    ("h2_f2 100 --bath 6000 --config baseline", "c68863379c1d7985"),
    ("h2_f2 100 --bath 6000 --config legacy-40a8639", "74d4440d47a5a2b7"),
    ("water_cluster 100 --gamma 1.0 --config baseline", "36c8330ae4119680"),
    ("water_cluster 100 --gamma 1.0 --config legacy-40a8639", "d7bf445d918266be"),
    ("argon_liquid 100 --gamma 1.0 --config baseline", "1118d1c40c3cb0f6"),
];

// Feature: subatomic-expansion, Property 1: Existing scenes and presets reproduce their start-of-feature output
// **Validates: Requirements 1.2, 1.5**
#[test]
fn plasma_and_thermostat_heavy_runs_keep_their_start_hashes() {
    let failures = parallel(START_PINS, |&(argv, want)| {
        let argv: Vec<String> = argv.split(' ').map(String::from).collect();
        let a = RunArgs::parse(&argv)?;
        let st = run_layer_off(&a, a.config("")?, &mut |_| Ok(())).map_err(|e| format!("{argv:?}: {e}"))?;
        let got = format!("{:016x}", state_hash(&st));
        if got == want { Ok(()) } else { Err(format!("{argv:?}: state_hash {got} (want {want})")) }
    });
    assert!(failures.is_empty(), "start-of-feature pins differ:\n{}", failures.join("\n"));
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(8))]

    // Feature: subatomic-expansion, Property 1: Existing scenes and presets reproduce their start-of-feature output
    // **Validates: Requirements 1.2, 1.4, 1.5**
    /// Any manifest cell reproduces with the layer off. Each case is a full
    /// 300-frame run, so the case count is kept low; the stratified sample
    /// above is the fixed part of the default coverage.
    #[test]
    fn prop_any_manifest_cell_reproduces_with_the_layer_off(pick in any::<Index>()) {
        let m = manifest();
        let cells = layer_off_cells(m);
        let cell = cells[pick.index(cells.len())];
        replay_cell(m, cell).map_err(TestCaseError::fail)?;
    }
}

// ── Property 2: pinned legacy draws ──────────────────────────────────────────

/// (frame, slot index, substep) → the six `xorshift64` states of the three O
/// step normals and the normals' bits. The states come from an independent
/// BigInt port of `integrator.rs`; the bits were recorded from
/// `types::normal` at the start of the feature, and the port's own
/// double-precision Box–Muller agrees with them to 1e-15.
type ThermostatPin = ((u64, usize, usize), [u64; 6], [u64; 3]);
const THERMOSTAT_PINS: &[ThermostatPin] = &[
    (
        (0, 0, 0),
        [0x3a91_87d9_dd0a_caae, 0xd87e_83af_1c21_b4bb, 0xe5cd_8f2c_0ec7_b912, 0xe952_7ec5_75d6_32e0, 0x2c79_5c05_01e7_2685, 0x1875_223a_45ed_e988],
        // 0.971468236658874, 0.3945248111680018, 1.5438867877524844
        [0x3fef_1644_8e31_af54, 0x3fd9_3fe4_fe5b_5651, 0x3ff8_b3c2_a1e1_f981],
    ),
    (
        (41, 7, 5),
        [0x6e98_d20c_ed67_78b9, 0x8e4e_79d6_3264_b808, 0xec3d_76bb_76df_7378, 0xdacf_7f52_7ebd_139e, 0xc086_d40a_4b05_4e39, 0x3e93_fc5f_e2cd_eae5],
        // -1.2165425809036203, 0.24512582120058568, 0.02634049002944343
        [0xbff3_76f5_5a72_c27e, 0x3fcf_6048_6cbb_17a4, 0x3f9a_f900_5cf2_c36d],
    ),
    (
        (1_000_000, 300, 3),
        [0xb10b_2561_4557_f715, 0x53ac_1a54_57b4_3dbb, 0x6a40_76c5_23a3_5b00, 0xa279_b7b1_913e_ddb6, 0xa09c_56a7_7d07_0d8d, 0x7af7_0f6a_1223_c0d6],
        // -0.39873740833020327, -0.8790752410333026, -0.9582390012111398
        [0xbfd9_84e9_e81e_14d3, 0xbfec_2162_665e_c365, 0xbfee_a9e4_d67e_837b],
    ),
];

/// frame → the first four plasma-break `xorshift64` states, from the same
/// BigInt port. Frame 0 seeds the generator with 0, so every draw is 0 and
/// every live bond breaks: a legacy property, pinned as such.
const PLASMA_PINS: &[(u64, [u64; 4])] = &[
    (0, [0, 0, 0, 0]),
    (1, [0x6661_260e_8cc5_7df4, 0x2ed7_a803_1b23_0a0f, 0x1383_0ddd_eb20_2fdb, 0xf16d_fbd5_6f8e_f944]),
    (299, [0xef8b_75ed_d1a2_1788, 0xc4b8_e2ad_433b_b1a7, 0xf9e3_d295_3f6d_4f04, 0xad92_d8d3_ce94_d49a]),
    (1000, [0xa2f2_5c63_9c64_2d46, 0x4fcd_5c4e_2ec7_749c, 0xc4c7_cb0d_573e_5d75, 0x678f_be7a_f0b7_dc8f]),
];

// Feature: subatomic-expansion, Property 2: Inactive layer leaves legacy random sequences unchanged
// **Validates: Requirements 6.4**
#[test]
fn legacy_thermostat_draws_match_recorded_values() {
    for &((f, si, sub), states, _) in THERMOSTAT_PINS {
        assert_eq!(thermostat_xorshifts(f, si, sub), states, "thermostat states at ({f}, {si}, {sub})");
    }
    let got: Vec<[f64; 3]> = THERMOSTAT_PINS.iter().map(|&((f, si, sub), _, _)| thermostat_normals(f, si, sub)).collect();
    let want: Vec<[u64; 3]> = THERMOSTAT_PINS.iter().map(|p| p.2).collect();
    assert_eq!(
        got.iter().map(|n| n.map(f64::to_bits)).collect::<Vec<_>>(),
        want,
        "thermostat normals {got:?} as bits {:#018x?}",
        got.iter().map(|n| n.map(f64::to_bits)).collect::<Vec<_>>()
    );
}

// Feature: subatomic-expansion, Property 2: Inactive layer leaves legacy random sequences unchanged
// **Validates: Requirements 6.4**
#[test]
fn legacy_plasma_draws_match_recorded_values() {
    for &(f, states) in PLASMA_PINS {
        assert_eq!(plasma_xorshifts(f, 4), states, "plasma states at frame {f}");
    }
    // The uniforms the BigInt port prints for frame 1 (hits at draws 1 and 2).
    let r = plasma_uniforms(1, 4);
    assert_eq!(r, [0.3999198709032238, 0.1829781539519325, 0.07621847789698732, 0.9430844684680401]);
    assert_eq!(r.iter().map(|&x| x < PLASMA_P).collect::<Vec<_>>(), [false, true, true, false]);
    assert!(plasma_uniforms(0, 8).iter().all(|&x| x == 0.0));
}

// ── Property 2: probes ───────────────────────────────────────────────────────

/// Probe sites, 3200 pm apart in a 6400 × 6400 × 1600 pm periodic box: every
/// pair is beyond `R_CUT` through the minimum image, so no force acts.
const PROBE_SITES: [(f64, f64, f64); 4] = [(800.0, 800.0, 0.0), (4000.0, 800.0, 0.0), (800.0, 4000.0, 0.0), (4000.0, 4000.0, 0.0)];

/// A force-free scene of up to four lone atoms of the given elements.
fn probe_scene(els: &[usize], bath: f64, gamma: f64) -> &'static SceneDef {
    assert!(els.len() <= PROBE_SITES.len());
    let atoms: Vec<A> =
        els.iter().zip(PROBE_SITES).map(|(&el, (x, y, z))| A { x, y, z, mass: el_mass(el), charge: 0.0, el }).collect();
    Box::leak(Box::new(SceneDef {
        id: "thermostat_probe", bath_temp: bath, gamma, morse_scale: 1.0,
        width_pm: 6400.0, height_pm: 6400.0, depth_pm: 1600.0, pad_pm: 75.0, k_iso: 0.0, subatomic: false,
        ignition: Ignition::None,
        geometry: Geometry::Explicit { atoms: Box::leak(atoms.into_boxed_slice()), bonds: &[], angles: &[] },
    }))
}

/// Run the thermostat probe for `frames` frames from `frame0`.
fn thermostat_probe(cfg: &str, on: bool, frame0: u64, els: &[usize], bath: f64, gamma: f64, frames: u64) -> Result<(), String> {
    let mut st = Box::new(State::new());
    st.cfg = find_config(cfg).ok_or_else(|| format!("unknown preset {cfg}"))?;
    load_scene_def(&mut st, probe_scene(els, bath, gamma));
    st.subatomic = on;
    st.frame_count = frame0;
    for _ in 0..frames {
        step_thermostat_probe(&mut st).map_err(|e| format!("{cfg} layer {}: {e}", if on { "on" } else { "off" }))?;
    }
    Ok(())
}

/// Run the plasma probe on a catalog scene at `bath`; (draws, hits).
fn plasma_probe(scene: &str, cfg: &str, seed: Option<u64>, bath: f64, on: bool, frames: u64) -> Result<(usize, usize), String> {
    let a = RunArgs { scene: scene.to_string(), seed, bath: Some(bath), ..RunArgs::default() };
    let mut st = build_with_layer(&a, find_config(cfg).ok_or_else(|| format!("unknown preset {cfg}"))?, on)?;
    refresh_obs(&mut st);
    let (mut draws, mut hits) = (0, 0);
    for _ in 0..frames {
        let (d, h) = step_plasma_probe(&mut st)
            .map_err(|e| format!("{scene} {cfg} layer {}: {e}", if on { "on" } else { "off" }))?;
        draws += d;
        hits += h;
    }
    Ok((draws, hits))
}

const PROBE_PRESETS: [&str; 2] = ["baseline", "legacy-40a8639"];

// Feature: subatomic-expansion, Property 2: Inactive layer leaves legacy random sequences unchanged
// **Validates: Requirements 6.4**
#[test]
fn thermostat_probe_reads_back_the_legacy_draws_with_the_layer_on_and_off() {
    for cfg in PROBE_PRESETS {
        for on in [false, true] {
            // H, O, Na, Ar at room temperature, then hot and strongly coupled.
            thermostat_probe(cfg, on, 0, &[0, 3, 5, 10], 298.0, 0.05, 60).unwrap();
            thermostat_probe(cfg, on, 0, &[0, 3, 5, 10], 2500.0, 1.0, 60).unwrap();
        }
    }
}

// Feature: subatomic-expansion, Property 2: Inactive layer leaves legacy random sequences unchanged
// **Validates: Requirements 6.4**
#[test]
fn plasma_probe_reads_back_the_legacy_draws_with_the_layer_on_and_off() {
    for (scene, bath) in [("water_cluster", 6000.0), ("knallgas_3d", 5000.0), ("h2_f2", 6000.0)] {
        for cfg in PROBE_PRESETS {
            for on in [false, true] {
                let (draws, hits) = plasma_probe(scene, cfg, None, bath, on, 100).unwrap();
                assert!(draws > 0 && hits > 0, "{scene} {cfg}: the plasma break drew {draws} and hit {hits}");
            }
        }
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(100))]

    // Feature: subatomic-expansion, Property 2: Inactive layer leaves legacy random sequences unchanged
    // **Validates: Requirements 6.4**
    /// Any start frame, elements, bath and γ, under either probe preset, with
    /// the layer on or off: every velocity is the legacy thermostat's.
    #[test]
    fn prop_thermostat_draws_are_the_legacy_ones(
        frame0 in 0u64..(1 << 40),
        els in prop::collection::vec(0usize..16, 1..=4),
        bath in 1.0f64..5000.0,
        gamma in 0.001f64..2.0,
        cfg in 0usize..PROBE_PRESETS.len(),
        on in any::<bool>(),
        frames in 1u64..=4,
    ) {
        thermostat_probe(PROBE_PRESETS[cfg], on, frame0, &els, bath, gamma, frames).map_err(TestCaseError::fail)?;
    }

    // Feature: subatomic-expansion, Property 2: Inactive layer leaves legacy random sequences unchanged
    // **Validates: Requirements 6.4**
    /// Any catalog scene and seed above the plasma threshold, under either
    /// probe preset, with the layer on or off: the plasma break hits exactly
    /// the atoms the legacy draws pick.
    #[test]
    fn prop_plasma_draws_are_the_legacy_ones(
        pick in any::<Index>(),
        seed in prop::option::of(any::<u64>()),
        bath in 3800.5f64..9000.0,
        cfg in 0usize..PROBE_PRESETS.len(),
        on in any::<bool>(),
        frames in 1u64..=5,
    ) {
        let scene = SCENES[pick.index(SCENES.len())].id;
        plasma_probe(scene, PROBE_PRESETS[cfg], seed, bath, on, frames)
            .map_err(|e| TestCaseError::fail(format!("seed {seed:?} bath {bath}: {e}")))?;
    }
}
