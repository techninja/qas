//! Allocation-free frame test (physics-platform Req 17.3; subatomic Req 21.6).
//!
//! Installs a counting `#[global_allocator]` that wraps `System`, loads each
//! catalog scene, then asserts that 50 `step_frame` calls perform zero heap
//! allocations. `step_frame` is the wasm export; it is a thin `STATE.with`
//! wrapper around `step_frame_inner`, which is what this test drives.
//!
//! Only allocations made on the current thread while counting is switched on
//! are counted, so the parallel test harness does not interfere.
//!
//! Set `QAS_ALLOC_TRACE=1` to print a backtrace for every counted allocation.
//!
//! **Validates: Requirements 17.3, 21.6**
//!
//! Run: `cargo test --release --features cli --test alloc`
use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;

use wasm_kernel::physics::{spark, step_frame_inner, State};
use wasm_kernel::scenes::{load_scene_def_seeded, SCENES};

const FRAMES: usize = 50;

struct Counting;

thread_local! {
    /// Counted allocations on this thread only. Keeping the count thread-local
    /// prevents the allocator's intentional self-test from contaminating a
    /// concurrently running zero-allocation test.
    static ALLOCS: Cell<usize> = const { Cell::new(0) };
    /// Counting is on for this thread.
    static ON: Cell<bool> = const { Cell::new(false) };
    /// Inside the allocator's own bookkeeping (backtrace capture).
    static BUSY: Cell<bool> = const { Cell::new(false) };
    /// `QAS_ALLOC_TRACE` was set when counting started.
    static TRACE: Cell<bool> = const { Cell::new(false) };
}

impl Counting {
    fn record(&self) {
        let on = ON.try_with(|c| c.get()).unwrap_or(false);
        if !on {
            return;
        }
        let busy = BUSY.try_with(|b| b.replace(true)).unwrap_or(true);
        if busy {
            return;
        }
        ALLOCS.with(|n| n.set(n.get() + 1));
        if TRACE.with(|t| t.get()) {
            eprintln!(
                "counted allocation:\n{}",
                std::backtrace::Backtrace::force_capture()
            );
        }
        BUSY.with(|b| b.set(false));
    }
}

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        self.record();
        System.alloc(layout)
    }
    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        self.record();
        System.alloc_zeroed(layout)
    }
    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        self.record();
        System.realloc(ptr, layout, new_size)
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        System.dealloc(ptr, layout)
    }
}

#[global_allocator]
static GLOBAL: Counting = Counting;

/// Number of allocations made on this thread while running `f`.
fn count_allocs(f: impl FnOnce()) -> usize {
    let trace = std::env::var_os("QAS_ALLOC_TRACE").is_some();
    TRACE.with(|t| t.set(trace));
    let before = ALLOCS.with(|n| n.get());
    ON.with(|c| c.set(true));
    f();
    ON.with(|c| c.set(false));
    ALLOCS.with(|n| n.get()) - before
}

fn loaded(id: &str) -> Box<State> {
    let def = SCENES.iter().find(|d| d.id == id).expect("scene id");
    let mut st = Box::new(State::new());
    load_scene_def_seeded(&mut st, def, None);
    st
}

fn assert_no_allocs(label: &str, st: &mut State) {
    let n = count_allocs(|| {
        for _ in 0..FRAMES {
            step_frame_inner(st);
        }
    });
    assert_eq!(
        n, 0,
        "{label}: {n} allocations in {FRAMES} frames (rerun with QAS_ALLOC_TRACE=1)"
    );
}

#[test]
fn counter_sees_allocations() {
    let n = count_allocs(|| {
        std::hint::black_box(vec![0u8; 64]);
    });
    assert!(n >= 1, "counting allocator is not active");
}

#[test]
fn parallel_counters_are_isolated() {
    let before = ALLOCS.with(|n| n.get());
    let worker = std::thread::spawn(|| {
        count_allocs(|| {
            std::hint::black_box(vec![0u8; 64]);
        })
    });
    assert!(worker.join().unwrap() >= 1, "worker allocation was not counted");
    assert_eq!(
        ALLOCS.with(|n| n.get()),
        before,
        "another test thread contaminated this count"
    );
}

#[test]
fn every_scene_steps_without_allocating() {
    for def in SCENES.iter() {
        let mut st = loaded(def.id);
        // beam_target (task 15.14) loads no atom by design; its empty frames run the beam.
        assert!(
            st.n_atoms > 0 || def.id == "beam_target",
            "{} loaded no atoms",
            def.id
        );
        assert_no_allocs(def.id, &mut st);
    }
}

/// Bath above 3800 K turns on `apply_plasma_break` every frame.
#[test]
fn plasma_path_steps_without_allocating() {
    for def in SCENES.iter() {
        let mut st = loaded(def.id);
        st.bath_temp = 6000.0;
        assert_no_allocs(&format!("{} (plasma)", def.id), &mut st);
    }
}

/// A spark stretches every bond, so the following frames break and re-form bonds.
#[test]
fn post_spark_frames_step_without_allocating() {
    for def in SCENES.iter() {
        let mut st = loaded(def.id);
        for _ in 0..5 {
            step_frame_inner(&mut st);
        }
        let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
        spark(&mut st, cx, cy);
        assert_no_allocs(&format!("{} (spark)", def.id), &mut st);
    }
}

/// Plane_Alignment (union-find clustering, Jacobi, rotation) must not allocate.
#[test]
fn align_enabled_frames_step_without_allocating() {
    for def in SCENES.iter() {
        let mut st = loaded(def.id);
        st.align = true;
        for _ in 0..2 {
            step_frame_inner(&mut st);
        }
        assert_no_allocs(&format!("{} (align)", def.id), &mut st);
    }
}
/// The T24 fix presets (tasks 24.4, 24.5) add no allocation to the step path.
#[test]
fn t24_fix_presets_step_without_allocating() {
    for cfg in [
        "morse-taper",
        "valence-pi",
        "overcoord-linear",
        "taper-overcoord",
        "water-fix",
        "water-fix-2",
        "water-fix-2-t3",
        "water-fix-3",
    ] {
        for def in SCENES.iter() {
            let mut st = Box::new(State::new());
            st.set_config(cfg).unwrap();
            load_scene_def_seeded(&mut st, def, None);
            for _ in 0..5 {
                step_frame_inner(&mut st);
            }
            let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
            spark(&mut st, cx, cy);
            assert_no_allocs(&format!("{} ({cfg})", def.id), &mut st);
        }
    }
}
/// `so-quench` (task 3.18, Req 39): the spin–orbit term uses only the
/// preallocated `scratch.so_*` buffers (every scene, `knallgas_3d_ign` included).
#[test]
fn so_quench_steps_without_allocating() {
    assert!(SCENES.iter().any(|d| d.id == "knallgas_3d_ign"));
    for def in SCENES.iter() {
        let mut st = Box::new(State::new());
        st.set_config("so-quench").unwrap();
        load_scene_def_seeded(&mut st, def, None);
        for _ in 0..5 {
            step_frame_inner(&mut st);
        }
        let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
        spark(&mut st, cx, cy);
        assert_no_allocs(&format!("{} (so-quench)", def.id), &mut st);
    }
}
/// `leps-smooth` (task 5.30, G38): the smooth-exclusion switches and
/// neighbour lists live in the preallocated `scratch.ls`
/// (`leps::LepsScratch`, sized `MAX_PAIRS`) and the LEPS triple pass uses
/// stack arrays, so every scene steps without allocating, with a spark
/// (bonds cross BO_ON) and with the plasma path on.
#[test]
fn leps_smooth_steps_without_allocating() {
    for def in SCENES.iter() {
        let mut st = Box::new(State::new());
        st.set_config("leps-smooth").unwrap();
        load_scene_def_seeded(&mut st, def, None);
        for _ in 0..5 {
            step_frame_inner(&mut st);
        }
        let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
        spark(&mut st, cx, cy);
        assert_no_allocs(&format!("{} (leps-smooth)", def.id), &mut st);
        st.bath_temp = 6000.0;
        assert_no_allocs(&format!("{} plasma (leps-smooth)", def.id), &mut st);
    }
}
/// `hb-intermol`, `hb-intermol-lj` (task 5.31, G39): the BO_Graph fragment
/// labels live in the preallocated `scratch.hb_frag` (union-find over the
/// pair list in place), so every scene steps without allocating, with a
/// spark (fragments merge and split) and with the plasma path on.
#[test]
fn hb_intermol_presets_step_without_allocating() {
    // `hb-scoped` (task 5.37) only changes a skip test in the same loop.
    for name in ["hb-intermol", "hb-intermol-lj", "hb-scoped"] {
        for def in SCENES.iter() {
            let mut st = Box::new(State::new());
            st.set_config(name).unwrap();
            load_scene_def_seeded(&mut st, def, None);
            for _ in 0..5 {
                step_frame_inner(&mut st);
            }
            let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
            spark(&mut st, cx, cy);
            assert_no_allocs(&format!("{} ({name})", def.id), &mut st);
            st.bath_temp = 6000.0;
            assert_no_allocs(&format!("{} plasma ({name})", def.id), &mut st);
        }
    }
}
/// `leps-cons` (task 5.35, G38): the conservative entrance channel uses only
/// stack arrays and the CSR adjacency already built (`leps_cons::cons`), and
/// the diagnostic split of the old block (`LepsBlock::Diag`, here all parts
/// on) reads the pass-1 buffers, so every scene steps without allocating,
/// with a spark and with the plasma path on.
#[test]
fn leps_cons_steps_without_allocating() {
    let cons = wasm_kernel::physics::find_config("leps-cons").unwrap();
    let split: &'static wasm_kernel::physics::KernelConfig =
        Box::leak(Box::new(wasm_kernel::physics::KernelConfig {
            leps_block: wasm_kernel::physics::LepsBlock::Diag {
                grad: true,
                nc_ab: true,
                nc_bc: true,
            },
            ..*wasm_kernel::physics::find_config("baseline").unwrap()
        }));
    for cfg in [cons, split] {
        for def in SCENES.iter() {
            let mut st = Box::new(State::new());
            st.cfg = cfg;
            load_scene_def_seeded(&mut st, def, None);
            st.cfg = cfg;
            for _ in 0..5 {
                step_frame_inner(&mut st);
            }
            let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
            spark(&mut st, cx, cy);
            let tag = if std::ptr::eq(cfg, cons) {
                "leps-cons"
            } else {
                "leps-block all"
            };
            assert_no_allocs(&format!("{} ({tag})", def.id), &mut st);
            st.bath_temp = 6000.0;
            assert_no_allocs(&format!("{} plasma ({tag})", def.id), &mut st);
        }
    }
}
/// `g15-lj` (task 5.1, Req 23.1): the LJ sign fix is a branch on existing
/// values, so every scene still steps without allocating.
#[test]
fn g15_lj_steps_without_allocating() {
    for def in SCENES.iter() {
        let mut st = Box::new(State::new());
        st.set_config("g15-lj").unwrap();
        load_scene_def_seeded(&mut st, def, None);
        for _ in 0..5 {
            step_frame_inner(&mut st);
        }
        let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
        spark(&mut st, cx, cy);
        assert_no_allocs(&format!("{} (g15-lj)", def.id), &mut st);
    }
}
/// `g17-excl` (task 5.3, Req 23.3): `excl12` is preallocated in `Scratch` and
/// the uncapped 1-3 pass iterates the CSR adjacency in place, so every scene
/// still steps without allocating.
#[test]
fn g17_excl_steps_without_allocating() {
    for def in SCENES.iter() {
        let mut st = Box::new(State::new());
        st.set_config("g17-excl").unwrap();
        load_scene_def_seeded(&mut st, def, None);
        for _ in 0..5 {
            step_frame_inner(&mut st);
        }
        let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
        spark(&mut st, cx, cy);
        assert_no_allocs(&format!("{} (g17-excl)", def.id), &mut st);
    }
}
/// `g18-cells` (task 5.5, Req 23.5): uniform cells never outnumber the
/// legacy R_CUT cells, so `CellList::head` (sized at `State::new`) does not
/// grow, and every scene still steps without allocating.
#[test]
fn g18_cells_steps_without_allocating() {
    for def in SCENES.iter() {
        let mut st = Box::new(State::new());
        st.set_config("g18-cells").unwrap();
        load_scene_def_seeded(&mut st, def, None);
        for _ in 0..5 {
            step_frame_inner(&mut st);
        }
        let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
        spark(&mut st, cx, cy);
        assert_no_allocs(&format!("{} (g18-cells)", def.id), &mut st);
        // A box that is not a multiple of 800 pm (non-integer cells/axis).
        if wasm_kernel::physics::set_volume_scale(&mut st, 1.07, 1.07, 1.07).is_ok() {
            step_frame_inner(&mut st);
            assert_no_allocs(&format!("{} ×1.07 (g18-cells)", def.id), &mut st);
        }
    }
}
/// `g19-bo-dyn` (task 5.7, Req 23.6): the backstop and plasma break read the
/// preallocated `scratch.excl12` bitset in place, so every scene still steps
/// without allocating, with a spark and with the plasma path on.
#[test]
fn g19_bo_dyn_steps_without_allocating() {
    for def in SCENES.iter() {
        let mut st = Box::new(State::new());
        st.set_config("g19-bo-dyn").unwrap();
        load_scene_def_seeded(&mut st, def, None);
        for _ in 0..5 {
            step_frame_inner(&mut st);
        }
        let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
        spark(&mut st, cx, cy);
        assert_no_allocs(&format!("{} (g19-bo-dyn)", def.id), &mut st);
        st.bath_temp = 6000.0;
        assert_no_allocs(&format!("{} plasma (g19-bo-dyn)", def.id), &mut st);
    }
}
/// `coul-dsf` and `dsf-long` (task 5.11, Req 22.1): the DSF kernel constants
/// are evaluated on the stack, the pair-list path reuses the pair geometry and
/// the `dsf-long` all-pairs loop walks `slots` in place, so every scene still
/// steps without allocating. `dsf-long` is selected before the scene load (an
/// empty state), so scenes above 128 atoms exercise the pair-list fallback.
#[test]
fn coul_dsf_presets_step_without_allocating() {
    for name in ["coul-dsf", "dsf-long"] {
        for def in SCENES.iter() {
            let mut st = Box::new(State::new());
            st.set_config(name).unwrap();
            load_scene_def_seeded(&mut st, def, None);
            for _ in 0..5 {
                step_frame_inner(&mut st);
            }
            let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
            spark(&mut st, cx, cy);
            assert_no_allocs(&format!("{} ({name})", def.id), &mut st);
        }
    }
}
/// `coul-ewald` (task 5.12, Req 22.1): the e^{ik·r} tables, structure-factor
/// partials and reciprocal forces live in the preallocated
/// `scratch.ewald` (`elec_ewald::EwaldScratch`), so every scene that passes
/// the scene-load kmax check steps without allocating. Only `water_vapor`
/// (12000 pm box) is rejected at load.
#[test]
fn coul_ewald_steps_without_allocating() {
    use wasm_kernel::scenes::load_scene_checked;
    for def in SCENES.iter() {
        let mut st = Box::new(State::new());
        st.set_config("coul-ewald").unwrap();
        if load_scene_checked(&mut st, def.id, None).is_err() {
            assert_eq!(def.id, "water_vapor");
            continue;
        }
        for _ in 0..5 {
            step_frame_inner(&mut st);
        }
        let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
        spark(&mut st, cx, cy);
        assert_no_allocs(&format!("{} (coul-ewald)", def.id), &mut st);
    }
}
/// `Photolysis` and `ThermalPulse` (task 1.19): firing and the pulse window,
/// including the bath switch back, do not allocate.
#[test]
fn photolysis_and_thermal_pulse_without_allocating() {
    use wasm_kernel::physics::{inject_photolysis, start_thermal_pulse};
    let mut st = loaded("knallgas_3d");
    for _ in 0..5 {
        step_frame_inner(&mut st);
    }
    let n = count_allocs(|| {
        std::hint::black_box(inject_photolysis(&mut st, 3, 3, 8, 600.0));
        start_thermal_pulse(&mut st, 1500.0, 10);
        for _ in 0..20 {
            step_frame_inner(&mut st);
        }
    });
    assert_eq!(n, 0, "photolysis/thermal pulse: {n} allocations");
    assert_eq!(st.bath_temp, 298.0, "pulse ended");
}

/// `qeq-dsf`, `qeq-ewald`, `qeq-dsf-sub1` (task 5.16, Req 21): the kernel
/// cache, CG vectors and fragment buffers live in the preallocated
/// `scratch.qeq` (`qeq::QeqScratch`), and the Ewald k-space potential reuses
/// `scratch.ewald`, so every scene that passes the scene-load check steps
/// without allocating, with a spark (fragment changes). Only `water_vapor`
/// is rejected at load, and only under `qeq-ewald`.
#[test]
fn qeq_presets_step_without_allocating() {
    use wasm_kernel::scenes::load_scene_checked;
    for name in ["qeq-dsf", "qeq-ewald", "qeq-dsf-sub1"] {
        for def in SCENES.iter() {
            let mut st = Box::new(State::new());
            st.set_config(name).unwrap();
            if load_scene_checked(&mut st, def.id, None).is_err() {
                assert_eq!((name, def.id), ("qeq-ewald", "water_vapor"));
                continue;
            }
            for _ in 0..5 {
                step_frame_inner(&mut st);
            }
            let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
            spark(&mut st, cx, cy);
            assert_no_allocs(&format!("{} ({name})", def.id), &mut st);
            assert!(
                st.n_atoms == 0 || st.qeq.solves > 0,
                "{} ({name}): no Charge_Model solve",
                def.id
            );
        }
    }
}

/// `sqe-dsf`, `sqe-ewald`, `sqe-dsf-sub1` (task 5.33.1, Req 21, 6.1): the
/// edge buffers, split charges and CG vectors live in the preallocated
/// `scratch.sqe` (`sqe::SqeScratch`, sized `MAX_PAIRS`), the atomic
/// expansion reuses `scratch.qeq`, and the Ewald k-space potential reuses
/// `scratch.ewald`, so every scene steps without allocating, with a spark
/// (bonds break and form). Scenes outside HSTF run the reference QEq
/// fallback under the same presets. Only `water_vapor` is rejected at load,
/// and only under `sqe-ewald`.
#[test]
fn sqe_presets_step_without_allocating() {
    use wasm_kernel::scenes::load_scene_checked;
    for name in ["sqe-dsf", "sqe-ewald", "sqe-dsf-sub1"] {
        for def in SCENES.iter() {
            let mut st = Box::new(State::new());
            st.set_config(name).unwrap();
            if load_scene_checked(&mut st, def.id, None).is_err() {
                assert_eq!((name, def.id), ("sqe-ewald", "water_vapor"));
                continue;
            }
            for _ in 0..5 {
                step_frame_inner(&mut st);
            }
            let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
            spark(&mut st, cx, cy);
            assert_no_allocs(&format!("{} ({name})", def.id), &mut st);
            assert!(
                st.n_atoms == 0 || st.qeq.solves > 0,
                "{} ({name}): no Charge_Model solve",
                def.id
            );
        }
    }
}

/// `eeqbc-dsf`, `eeqbc-ewald` (task 5.34.1, Req 21, 6.1): the per-pair
/// capacitance, CN and kernel buffers and the per-slot model vectors live in
/// the preallocated `scratch.eeqbc` (`eeqbc::EeqbcScratch`, sized
/// `MAX_PAIRS`), the charge and adjoint CG reuse `scratch.qeq`, and the Ewald
/// k-space potential of the adjoint right-hand side reuses `scratch.ewald`,
/// so every scene steps without allocating, with a spark (bonds break and
/// form). Only `water_vapor` is rejected at load, and only under
/// `eeqbc-ewald`.
#[test]
fn eeqbc_presets_step_without_allocating() {
    use wasm_kernel::scenes::load_scene_checked;
    for name in ["eeqbc-dsf", "eeqbc-ewald"] {
        for def in SCENES.iter() {
            let mut st = Box::new(State::new());
            st.set_config(name).unwrap();
            if load_scene_checked(&mut st, def.id, None).is_err() {
                assert_eq!((name, def.id), ("eeqbc-ewald", "water_vapor"));
                continue;
            }
            for _ in 0..5 {
                step_frame_inner(&mut st);
            }
            let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
            spark(&mut st, cx, cy);
            assert_no_allocs(&format!("{} ({name})", def.id), &mut st);
            assert!(
                st.n_atoms == 0 || st.qeq.solves > 0 && st.qeq.adj_solves > 0,
                "{} ({name}): no Charge_Model solve",
                def.id
            );
        }
    }
}

/// Phase B molecule scenes (task 5.22): `mol_h2o`, `mol_hf`, `mol_hcl`,
/// `mol_nh3`, `mol_nacl`, `water_dimer` are catalog scenes, so every loop
/// above covers them; this test names them so a renamed or dropped scene
/// fails here, and steps each under the fixed charges and the Charge_Model
/// presets (SQE, its QEq fallback for HF, HCl and NaCl, and EEQBC).
#[test]
fn phase_b_molecule_scenes_step_without_allocating() {
    use wasm_kernel::scenes::load_scene_checked;
    for id in [
        "mol_h2o",
        "mol_hf",
        "mol_hcl",
        "mol_nh3",
        "mol_nacl",
        "water_dimer",
    ] {
        for name in [
            "baseline",
            "sqe-dsf",
            "sqe-ewald",
            "eeqbc-dsf",
            "eeqbc-ewald",
        ] {
            let mut st = Box::new(State::new());
            st.set_config(name).unwrap();
            load_scene_checked(&mut st, id, None).unwrap_or_else(|e| panic!("{id} ({name}): {e}"));
            for _ in 0..5 {
                step_frame_inner(&mut st);
            }
            assert_no_allocs(&format!("{id} ({name})"), &mut st);
        }
    }
}

// --- Task 5.21 (Req 6.1, 6.2): dedicated electrostatics allocation tests ---

/// Load `id` under `cfg` through the checked loader, warm up 5 frames, then
/// assert 50 frames make zero allocations.
fn assert_preset_scene_no_allocs(cfg: &str, id: &str) -> Box<State> {
    use wasm_kernel::scenes::load_scene_checked;
    let mut st = Box::new(State::new());
    st.set_config(cfg).unwrap();
    load_scene_checked(&mut st, id, None).unwrap_or_else(|e| panic!("{id} ({cfg}): {e}"));
    assert!(st.n_atoms > 0, "{id} ({cfg}) loaded no atoms");
    for _ in 0..5 {
        step_frame_inner(&mut st);
    }
    assert_no_allocs(&format!("{id} ({cfg})"), &mut st);
    st
}

/// `sqe-dsf` on `water_liquid` (task 5.21): SQE split-charge solve on the
/// liquid every frame, zero allocations over 50 frames.
#[test]
fn sqe_dsf_water_liquid_steps_without_allocating() {
    let st = assert_preset_scene_no_allocs("sqe-dsf", "water_liquid");
    assert!(
        st.qeq.solves > 0,
        "water_liquid (sqe-dsf): no Charge_Model solve"
    );
}

/// `coul-ewald` on `nacl_crystal` (task 5.21): 512 ions (MAX_ATOMS) whose
/// Na–Cl contacts overflow MAX_BONDS in the Bond_Reporter; the Ewald sums
/// and the capped bond report still make zero allocations over 50 frames.
#[test]
fn coul_ewald_nacl_crystal_steps_without_allocating() {
    let st = assert_preset_scene_no_allocs("coul-ewald", "nacl_crystal");
    assert_eq!(st.n_atoms, 512);
}

/// The Charge_Model Ewald presets on `nacl_crystal` (task 5.21): SQE runs
/// its QEq fallback (no Na row) and EEQBC its charge plus adjoint solve.
#[test]
fn charge_model_ewald_nacl_crystal_steps_without_allocating() {
    let st = assert_preset_scene_no_allocs("sqe-ewald", "nacl_crystal");
    assert!(
        st.qeq.solves > 0,
        "nacl_crystal (sqe-ewald): no Charge_Model solve"
    );
    let st = assert_preset_scene_no_allocs("eeqbc-ewald", "nacl_crystal");
    assert!(
        st.qeq.solves > 0 && st.qeq.adj_solves > 0,
        "nacl_crystal (eeqbc-ewald): no Charge_Model solve"
    );
}
/// `val-pi` (task 5.32): the generated angle terms live in the preallocated
/// `scratch.gen_angles` (capacity `angles::MAX_GEN_ANGLES`, overflow counted),
/// the seeded-centre flags in `scratch.ang_seeded`, the O σ sums in
/// `scratch.o_bsum`, and the N–N blend uses a stack array, so every scene
/// steps without allocating, with a spark (fragments form and break, so the
/// generated list changes) and with the plasma path on.
#[test]
fn val_pi_steps_without_allocating() {
    for def in SCENES.iter() {
        let mut st = Box::new(State::new());
        st.set_config("val-pi").unwrap();
        load_scene_def_seeded(&mut st, def, None);
        for _ in 0..5 {
            step_frame_inner(&mut st);
        }
        let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
        spark(&mut st, cx, cy);
        assert_no_allocs(&format!("{} (val-pi)", def.id), &mut st);
        st.bath_temp = 6000.0;
        assert_no_allocs(&format!("{} plasma (val-pi)", def.id), &mut st);
    }
}
/// Traps (canvas-first-ui task 1.1): an active single trap and an active
/// group trap use only the preallocated `traps`/`trap_members` rows, and
/// updating their targets between frames (a drag) does not allocate either.
#[test]
fn traps_step_without_allocating() {
    use wasm_kernel::physics::{set_group_trap, set_trap};
    for def in SCENES.iter() {
        let mut st = loaded(def.id);
        if st.slots.is_empty() {
            assert_eq!(
                def.id, "beam_target",
                "{} unexpectedly loaded no atom",
                def.id
            );
            assert_no_allocs(&format!("{} (no trap target)", def.id), &mut st);
            continue;
        }
        let (w, h) = (st.width_pm, st.height_pm);
        let single = st.slots[0];
        let group: Vec<u32> = st.slots.iter().skip(1).take(8).map(|&s| s as u32).collect();
        assert!(
            set_trap(&mut st, 0, single, 0.5, 1.5, 0.25 * w, 0.25 * h),
            "{}",
            def.id
        );
        let has_group = !group.is_empty();
        if has_group {
            assert!(
                set_group_trap(&mut st, 5, &group, 0.5, 1.5, 0.75 * w, 0.75 * h),
                "{}",
                def.id
            );
        }
        for _ in 0..2 {
            step_frame_inner(&mut st);
        }
        let n = count_allocs(|| {
            for f in 0..FRAMES {
                let d = f as f64 * 2.0;
                set_trap(&mut st, 0, single, 0.5, 1.5, 0.25 * w + d, 0.25 * h);
                if has_group {
                    set_group_trap(&mut st, 5, &group, 0.5, 1.5, 0.75 * w - d, 0.75 * h);
                }
                step_frame_inner(&mut st);
            }
        });
        assert_eq!(
            n, 0,
            "{} (traps): {n} allocations in {FRAMES} frames (rerun with QAS_ALLOC_TRACE=1)",
            def.id
        );
        assert!(
            st.ext_work.is_finite(),
            "{}: External_Work {}",
            def.id,
            st.ext_work
        );
    }
}
/// Subatomic_Layer on (subatomic-expansion task 1.1, D1): the
/// `subatomic_frame` block adds no allocation to the step path (every scene,
/// with a spark and with the plasma path on). Off is every test above.
#[test]
fn subatomic_layer_on_steps_without_allocating() {
    for def in SCENES.iter() {
        let mut st = loaded(def.id);
        st.subatomic = true;
        for _ in 0..5 {
            step_frame_inner(&mut st);
        }
        let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
        spark(&mut st, cx, cy);
        assert_no_allocs(&format!("{} (subatomic)", def.id), &mut st);
        st.bath_temp = 6000.0;
        assert_no_allocs(&format!("{} plasma (subatomic)", def.id), &mut st);
    }
}

/// Composition_API (subatomic-expansion task 1.9): queueing ops with
/// `tickle` and applying them at the frame boundary (`subatomic_frame` →
/// `composition_api::drain` → `apply_op` → `derive`), element changes and
/// the Natural_Mode restore included, allocate nothing.
#[test]
fn composition_ops_apply_without_allocating() {
    use wasm_kernel::physics::composition_api::{self, tickle, Op};
    for id in ["isotope_ch4", "water_cluster", "nacl_dissolve_3d"] {
        let mut st = loaded(id);
        composition_api::set_layer(&mut st, true);
        let slots = st.slots.clone();
        let n = count_allocs(|| {
            for round in 0..4 {
                for &s in &slots {
                    let ops = if round % 2 == 0 {
                        [Op::AddN, Op::RemoveE]
                    } else {
                        [Op::RemoveN, Op::AddE]
                    };
                    for op in ops {
                        let _ = tickle(&mut st, s, op);
                    }
                }
                step_frame_inner(&mut st);
            }
        });
        assert_eq!(n, 0, "{id}: {n} allocations");
        assert!(
            st.comp_stats.stale == 0 && st.n_pending == 0,
            "{id}: {:?}",
            st.comp_stats
        );
    }
}

/// Energy ledger (subatomic-expansion task 3.1): the thermostat booking in
/// the O step, the op bookings, the end-of-frame row, a switch-on reset and
/// the readers (`row`, `sum_now`) allocate nothing.
#[test]
fn energy_ledger_books_without_allocating() {
    use wasm_kernel::physics::composition_api::{self, tickle, Op};
    use wasm_kernel::physics::ledger;
    for id in ["atom_builder", "water_cluster", "argon_liquid"] {
        let mut st = loaded(id);
        composition_api::set_layer(&mut st, true);
        step_frame_inner(&mut st);
        let slots = st.slots.clone();
        let mut sink = 0.0;
        let n = count_allocs(|| {
            for round in 0..6 {
                for &s in slots.iter().take(8) {
                    let op = if round % 2 == 0 {
                        Op::RemoveE
                    } else {
                        Op::AddE
                    };
                    let _ = tickle(&mut st, s, op);
                }
                if round == 3 {
                    composition_api::set_layer(&mut st, false);
                    composition_api::set_layer(&mut st, true);
                }
                step_frame_inner(&mut st);
                sink += ledger::sum_now(&st) + ledger::row(&st).map_or(0.0, |r| r[ledger::LG_SUM]);
            }
        });
        assert_eq!(n, 0, "{id}: {n} allocations");
        assert!(sink.is_finite() && st.ledger.started, "{id}");
    }
}

/// subatomic-expansion task 11.3: the Full_Tier lookups read the
/// `include_bytes!` blob in place, and ops that land on Full_Tier-only
/// nuclides (¹²C + p → ¹³N, ⁴⁰Ar + 3p → ⁴³Sc, an Unsupported_Element) run in
/// the step loop without allocating.
#[test]
fn full_tier_lookups_and_ops_allocate_nothing() {
    use wasm_kernel::physics::composition::{natural_nuclide, nuclide_label, standard_mass};
    use wasm_kernel::physics::composition_api::{self, tickle, Op};
    use wasm_kernel::physics::nuclides::{self, full};
    let mut sink = 0.0f64;
    let n = count_allocs(|| {
        for z in 0..=119u8 {
            for nn in 0..=260u16 {
                if let Some(k) = nuclides::find(z, nn) {
                    sink += nuclides::mass_u(k) + nuclides::is_stable(k) as u8 as f64;
                    sink += nuclides::detailed(k).map_or(0.0, |e| e.mass_u);
                    for m in full::first_mode(k)..full::first_mode(k) + full::n_modes(k) as u16 {
                        sink += full::q_kev(k, m).unwrap_or(0.0);
                    }
                }
                sink += nuclides::is_bound(z, nn) as u8 as f64;
            }
            sink += standard_mass(z) + natural_nuclide(z, standard_mass(z)) as f64;
        }
    });
    assert_eq!(n, 0, "lookups: {n} allocations");
    assert!(sink.is_finite());
    let mut st = loaded("isotope_ch4");
    composition_api::set_layer(&mut st, true);
    let (c, ar) = (st.slots[0], st.slots[5]);
    for round in 0..4 {
        let op = if round % 2 == 0 {
            Op::AddP
        } else {
            Op::RemoveP
        };
        let n = count_allocs(|| {
            let _ = tickle(&mut st, c, op);
            for _ in 0..3 {
                let _ = tickle(&mut st, ar, op);
            }
            step_frame_inner(&mut st);
        });
        assert_eq!(n, 0, "round {round}: {n} allocations");
        let want = if round % 2 == 0 {
            ("13N", "43Sc")
        } else {
            ("12C", "40Ar")
        };
        assert_eq!(
            (nuclide_label(&st, c), nuclide_label(&st, ar)),
            (want.0.to_string(), want.1.to_string())
        );
    }
    assert!(
        st.comp_stats.stale == 0 && st.n_pending == 0 && !st.comp.unsupported[ar],
        "{:?}",
        st.comp_stats
    );
}

/// Decay_Engine (subatomic-expansion task 3.2): decays of Detailed_Tier and
/// Full_Tier-only Nuclides at p = 1 (β⁻, β⁺/EC, α, the β-delayed two steps,
/// an isomer), the lazy β-cache fill of Nuclides that appear mid-run, the
/// Decay_Log overflow and the charge-shift Coulomb pass allocate nothing.
#[test]
fn decay_engine_steps_without_allocating() {
    use wasm_kernel::physics::composition::derive;
    use wasm_kernel::physics::{decay, nuclides::full};
    let mut st = loaded("atom_builder");
    decay::set_scale(&mut st, 1e40);
    step_frame_inner(&mut st); // ³H → ³He⁺ at p = 1
    let slots = st.slots.clone();
    // ¹⁰⁸Ag (Full_Tier only) took ¹²⁸I's place when task 3.33 gave ¹²⁸I a Detailed_Tier entry.
    let targets: [(u8, u16, u8); 7] = [
        (47, 61, 0),
        (3, 6, 0),
        (11, 11, 0),
        (11, 13, 1),
        (98, 154, 0),
        (5, 3, 0),
        (1, 2, 0),
    ];
    let mut sink = 0usize;
    let n = count_allocs(|| {
        for round in 0..6 {
            for (k, &s) in slots.iter().enumerate() {
                let (z, nn, iso) = targets[(k + round) % targets.len()];
                (st.comp.z[s], st.comp.n[s], st.comp.ne[s]) = (z, nn as i16, z);
                st.comp.nuclide[s] = full::find_state(z, nn, iso).unwrap();
                derive(&mut st, s);
            }
            step_frame_inner(&mut st);
            sink += st.n_decay + decay::events(&st).len();
        }
    });
    assert_eq!(n, 0, "decays: {n} allocations");
    assert!(
        sink > 0 && st.decay_stats.steps > 30 && st.beta_cache.n > 0,
        "{:?}",
        st.decay_stats
    );
}

/// Particle_System (subatomic-expansion task 3.5, Req 11.3, 11.6): spawns
/// of every kind up to `MAX_PARTICLES` and past it (dropped and counted),
/// the transport with its wraps, escapes and in-order compaction, the
/// ledger bookings and the switch-off clear allocate nothing.
#[test]
fn particle_system_steps_without_allocating() {
    use wasm_kernel::physics::composition_api::set_layer;
    use wasm_kernel::physics::particles::{self as pt, Kind, Spawn, MAX_PARTICLES};
    let mut st = loaded("atom_builder");
    step_frame_inner(&mut st);
    let mut refused = 0usize;
    let n = count_allocs(|| {
        for round in 0..4 {
            for k in 0..MAX_PARTICLES + 20 {
                let kind = Kind::ALL[(k + round) % 6];
                let ke = if kind == Kind::Neutron {
                    2.53e-5
                } else {
                    10f64.powi((k % 5) as i32)
                };
                let s = Spawn {
                    kind,
                    pos: [7.0 * k as f64, 1300.0 - 3.0 * k as f64, -150.0],
                    dir: [1.0, 0.5, -0.25],
                    ke_kev: ke,
                };
                refused += pt::inject(&mut st, &s).is_err() as usize;
            }
            for _ in 0..3 {
                step_frame_inner(&mut st);
            }
        }
        set_layer(&mut st, false);
        set_layer(&mut st, true);
        step_frame_inner(&mut st);
    });
    assert_eq!(n, 0, "particles: {n} allocations");
    let s = st.particles.stats;
    // Since task 3.9 the charged particles ionise atoms and their δ
    // electrons meet the full buffer too, so more drops than refusals.
    assert!(
        refused > 0 && s.dropped >= refused as u64 && s.escaped > 0 && s.wraps > 0,
        "{s:?}"
    );
    assert_eq!(st.particles.n, 0);
}

/// Excitation_Engine (subatomic task 5.2): matching photons use the shared
/// cell-list walk, sampled lifetimes, spontaneous emissions and repeated
/// Particle_System compaction without allocating.
#[test]
fn excitation_engine_steps_without_allocating() {
    use wasm_kernel::physics::excitation;
    use wasm_kernel::physics::particles::{self as pt, Kind, PhotonEmission, Spawn};
    let mut st = loaded("atom_builder");
    step_frame_inner(&mut st);
    let slot = 2; // the isolated neutral ¹H atom
    let e = excitation::transition_energy_kev(1, 0, 1).unwrap();
    let mut absorbed = 0usize;
    let n = count_allocs(|| {
        for _ in 0..8 {
            let b = slot * wasm_kernel::physics::ATOM_STRIDE;
            let pos = [st.atoms[b] - 150.0, st.atoms[b + 1], st.atoms[b + 2]];
            // Photon_Source zero direction (lamp) and a high-energy photon
            // through the Compton annulus exercise task 5.6's paths.
            pt::emit_photon(
                &mut st,
                &PhotonEmission {
                    pos: [50.0, 50.0, 0.0],
                    dir: [0.0; 3],
                    wavelength_nm: 589.0,
                },
            )
            .unwrap();
            pt::inject(
                &mut st,
                &Spawn {
                    kind: Kind::Photon,
                    pos: [pos[0], pos[1] - 30.0, pos[2]],
                    dir: [1.0, 0.0, 0.0],
                    ke_kev: 100.0,
                },
            )
            .unwrap();
            pt::inject(
                &mut st,
                &Spawn {
                    kind: Kind::Photon,
                    pos,
                    dir: [1.0, 0.0, 0.0],
                    ke_kev: e,
                },
            )
            .unwrap();
            step_frame_inner(&mut st);
            absorbed += (st.level[slot] == 1) as usize;
            st.level_timer[slot] = 0.0;
            step_frame_inner(&mut st); // spontaneous emission
            step_frame_inner(&mut st); // transport the emitted photon
        }
    });
    assert_eq!(n, 0, "excitation: {n} allocations");
    assert!(absorbed >= 1, "no matching photon was absorbed");
    assert!(st.particles.stats.spawned >= 8 + absorbed as u64);
}

/// Xray_Engine (subatomic task 7.4): one held K-shell vacancy, keyed
/// characteristic emission, nearby-atom electron deceleration and the
/// bremsstrahlung continuum all use preallocated state and particle caps.
#[test]
fn xray_engine_steps_without_allocating() {
    use wasm_kernel::physics::particles::{self as pt, ElectronEmission};
    use wasm_kernel::physics::xray;
    use wasm_kernel::physics::{decay, set_gamma};
    let mut st = loaded("argon_liquid");
    st.subatomic = true;
    set_gamma(&mut st, 0.0);
    decay::set_scale(&mut st, 0.0);
    step_frame_inner(&mut st);
    let slot = st
        .slots
        .iter()
        .copied()
        .find(|&s| st.comp.z[s] == 18)
        .unwrap();
    let b = slot * wasm_kernel::physics::ATOM_STRIDE;
    let pos = [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]];
    let line = xray::line_energies_kev(18).unwrap()[0];
    let n = count_allocs(|| {
        for _ in 0..4 {
            assert!(xray::hold_vacancy(&mut st, slot, line));
            pt::emit_electron(
                &mut st,
                &ElectronEmission {
                    pos: [pos[0] - 50.0, pos[1], pos[2]],
                    dir: [1.0, 0.0, 0.0],
                    ke_kev: 100.0,
                },
            )
            .unwrap();
            step_frame_inner(&mut st);
            step_frame_inner(&mut st);
        }
    });
    assert_eq!(n, 0, "Xray_Engine: {n} allocations");
    assert!(
        st.xray.stats.characteristic >= 4 && st.xray.stats.bremsstrahlung > 0,
        "{:?}",
        st.xray.stats
    );
}

/// Subatomic task 3.21: thermal protons and α particles that stop and
/// become atoms through the add-atom path (in preallocated slots), free
/// neutrons that decay at the boundary into a proton and an electron (the β
/// cache row of the neutron filled on first use), a 1 eV proton that flies
/// on, and the frames of the larger atom set that follow, allocate nothing.
#[test]
fn nucleon_particles_step_without_allocating() {
    use wasm_kernel::physics::decay;
    use wasm_kernel::physics::particles::{self as pt, Kind, Spawn};
    let mut st = loaded("atom_builder");
    step_frame_inner(&mut st);
    // The medium off (task 3.27): the 1 eV protons fly on, as the counts
    // below expect; `slowing_scattering_and_tracks_step_without_allocating`
    // covers the medium.
    st.range_scale = 0.0;
    let n = count_allocs(|| {
        for round in 0..4 {
            decay::set_scale(&mut st, if round % 2 == 0 { 1e30 } else { 1.0 });
            for k in 0..24 {
                let (kind, ke) = match k % 4 {
                    0 => (Kind::Proton, 2.53e-5),
                    1 => (Kind::Alpha, 1e-5),
                    2 => (Kind::Proton, 1e-3),
                    _ => (Kind::Neutron, 2.53e-5),
                };
                let pos = [
                    80.0 * k as f64 + 20.0 * round as f64,
                    100.0 + 40.0 * round as f64,
                    0.0,
                ];
                pt::inject(
                    &mut st,
                    &Spawn {
                        kind,
                        pos,
                        dir: [0.3, 1.0, 0.0],
                        ke_kev: ke,
                    },
                )
                .unwrap();
            }
            for _ in 0..3 {
                step_frame_inner(&mut st);
            }
        }
    });
    assert_eq!(n, 0, "nucleon particles: {n} allocations");
    assert!(
        st.particles.stats.settled == 48 && st.decay_stats.free >= 12 && st.n_atoms == 55,
        "{:?} {:?} {}",
        st.particles.stats,
        st.decay_stats,
        st.n_atoms
    );
}

/// Subatomic task 3.32: nucleon beams (thermal and Am-Be neutrons, an
/// isotropic and a collimated burst, mono protons into the medium, a burst
/// past the buffer's capacity) and a capture they cause allocate nothing.
#[test]
fn nucleon_beams_emit_without_allocating() {
    use wasm_kernel::physics::beam::{self, Beam, Spectrum};
    use wasm_kernel::physics::{capture, particles::Kind};
    let mut st = loaded("atom_builder");
    step_frame_inner(&mut st);
    capture::set_scale(&mut st, 1e12);
    let b = |kind, dir, spectrum, ke_kev, count| Beam {
        kind,
        pos: [760.0, 780.0, 0.0],
        dir,
        spectrum,
        ke_kev,
        count,
    };
    let n = count_allocs(|| {
        for round in 0..3 {
            beam::emit(
                &mut st,
                &b(Kind::Neutron, [0.0; 3], Spectrum::Thermal, 0.0, 40),
            )
            .unwrap();
            beam::emit(
                &mut st,
                &b(Kind::Neutron, [1.0, 0.0, 0.0], Spectrum::AmBe, 0.0, 20),
            )
            .unwrap();
            beam::emit(
                &mut st,
                &b(
                    Kind::Proton,
                    [1.0, 0.0, 0.0],
                    Spectrum::Mono,
                    1e3 * (1 + round) as f64,
                    4,
                ),
            )
            .unwrap();
            for _ in 0..3 {
                step_frame_inner(&mut st);
            }
        }
        let _ = beam::emit(
            &mut st,
            &b(Kind::Neutron, [0.0; 3], Spectrum::Thermal, 0.0, 600),
        );
        step_frame_inner(&mut st);
    });
    assert_eq!(n, 0, "nucleon beams: {n} allocations");
    assert!(
        st.particles.stats.spawned >= 192
            && st.particles.stats.dropped > 0
            && st.capture.stats.captured >= 1,
        "{:?} {:?}",
        st.particles.stats,
        st.capture.stats
    );
}

/// Subatomic task 3.9: Particle_Interactions, Unbound_Anion detachment and
/// the PE-jump booking in the step loop. α particles and protons through the
/// atoms (ionisation, δ electrons appended to the walk), slow electrons past
/// the cations (capture, recombination photons), a hard electron kick (the
/// cap), Cl⁻ − p (S²⁻ sheds an electron), Na⁺ − e and a ²¹⁰Po α decay (the
/// jump booked at the next force call, with a probe between the decay and
/// the detachment), and the guard allocate nothing.
#[test]
fn particle_interactions_step_without_allocating() {
    use wasm_kernel::physics::composition::derive;
    use wasm_kernel::physics::composition_api::{tickle, Op};
    use wasm_kernel::physics::particles::{self as pt, Kind, Spawn};
    use wasm_kernel::physics::{decay, interact, nuclides};
    let mut st = loaded("atom_builder");
    step_frame_inner(&mut st);
    // The medium off (task 3.27): the slow electrons fly past the cations
    // and are captured in flight, as the counts below expect.
    st.range_scale = 0.0;
    let s = st.slots.clone(); // H, H, H, ²H, ³H, Na⁺, Cl⁻
    let n = count_allocs(|| {
        for round in 0..3 {
            for &slot in &s {
                let b = slot * wasm_kernel::physics::ATOM_STRIDE;
                let a = [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]];
                for (kind, ke, dy) in [
                    (Kind::Electron, 100.0, 0.05),
                    (Kind::Alpha, 5000.0, 3.0),
                    (Kind::Proton, 2000.0, 2.0),
                    (Kind::Electron, 1e-3, 15.0),
                ] {
                    let pos = [a[0] - 60.0, a[1] - dy, a[2]];
                    let _ = pt::inject(
                        &mut st,
                        &Spawn {
                            kind,
                            pos,
                            dir: [1.0, 0.0, 0.0],
                            ke_kev: ke,
                        },
                    );
                }
            }
            if round == 1 {
                tickle(&mut st, s[6], Op::RemoveP).unwrap();
                tickle(&mut st, s[5], Op::RemoveE).unwrap();
            }
            if round == 2 {
                (st.comp.z[s[2]], st.comp.n[s[2]], st.comp.ne[s[2]]) = (84, 126, 84);
                st.comp.nuclide[s[2]] = nuclides::find(84, 126).unwrap();
                derive(&mut st, s[2]);
                decay::set_scale(&mut st, 1e40);
            }
            // The boundary first, while the atoms sit where the tracks aim.
            wasm_kernel::physics::subatomic_frame(&mut st);
            for _ in 0..3 {
                step_frame_inner(&mut st);
            }
            decay::set_scale(&mut st, 0.0);
            interact::guard(&mut st);
        }
    });
    assert_eq!(n, 0, "interactions: {n} allocations");
    let x = st.interact.stats;
    assert!(
        x.ionized > 0
            && x.captured > 0
            && x.detached > 0
            && x.capped > 0
            && st.ledger.jump.probes > 0,
        "{x:?}, probes {}",
        st.ledger.jump.probes
    );
}

/// Subatomic task 3.19: Unbound_Breakup in the step loop. Ops that land on
/// listed resonances (⁴H, ⁵He, ⁵Li), on (Z, N) outside the listed range
/// with liquid-drop masses (²He, ¹H + 6 n, Na + 12 n), a decay to an
/// unbound daughter (⁹C β⁺ → ⁹B), and a breakup cut by the cap allocate
/// nothing.
#[test]
fn unbound_breakup_steps_without_allocating() {
    use wasm_kernel::physics::composition::derive;
    use wasm_kernel::physics::composition_api::{tickle, Op};
    use wasm_kernel::physics::{decay, nuclides};
    let mut st = loaded("atom_builder");
    step_frame_inner(&mut st);
    let s = st.slots.clone(); // H, H, H, ²H, ³H, Na⁺, Cl⁻
    let n = count_allocs(|| {
        for round in 0..3 {
            decay::set_scale(&mut st, if round == 1 { 1e40 } else { 0.0 });
            tickle(&mut st, s[4], Op::AddN).unwrap(); // ⁴H
            tickle(&mut st, s[0], Op::AddP).unwrap(); // ²He
            for _ in 0..6 {
                tickle(&mut st, s[1], Op::AddN).unwrap();
            } // ⁷H, then ⁹H: listed, then liquid drop
            for _ in 0..12 {
                tickle(&mut st, s[5], Op::AddN).unwrap();
            } // ³⁵Na, then ⁴⁷Na past the listed ³⁹Na
            st.particles.n = 0;
            step_frame_inner(&mut st);
            // ⁹C, set by hand, decays at p = 1 in round 1; ¹H with 90 neutrons hits the cap.
            (st.comp.z[s[2]], st.comp.n[s[2]], st.comp.ne[s[2]]) = (6, 3, 1);
            st.comp.nuclide[s[2]] = nuclides::find(6, 3).unwrap();
            derive(&mut st, s[2]);
            (st.comp.z[s[3]], st.comp.n[s[3]], st.comp.ne[s[3]]) = (1, 90, 1);
            st.comp.nuclide[s[3]] = wasm_kernel::physics::composition::NO_NUCLIDE;
            derive(&mut st, s[3]);
            st.particles.n = 0;
            for _ in 0..2 {
                step_frame_inner(&mut st);
            }
        }
    });
    assert_eq!(n, 0, "breakups: {n} allocations");
    assert!(
        st.decay_stats.breakup > 100 && st.decay_stats.breakup_capped >= 3,
        "{:?}",
        st.decay_stats
    );
}
/// subatomic-expansion task 3.23: neutron capture in the transport walk on
/// every atom of atom_builder (¹H to ²H with one photon, ¹²⁷I set by hand
/// with a split 1–3 photon cascade and a capped recoil, ²H to ³H), the
/// capture-made ¹²⁸I's decay, and a direct capture onto ⁴He whose ⁵He
/// breaks up at once allocate nothing.
#[test]
fn neutron_capture_steps_without_allocating() {
    use wasm_kernel::physics::capture::{self, Encounter};
    use wasm_kernel::physics::composition::derive;
    use wasm_kernel::physics::particles::{self as pt, Kind, Spawn};
    use wasm_kernel::physics::{decay, nuclides};
    let mut st = loaded("atom_builder");
    step_frame_inner(&mut st);
    capture::set_scale(&mut st, 1e12);
    let s = st.slots.clone(); // H, H, H, ²H, ³H, Na⁺, Cl⁻
    let set = |st: &mut State, slot: usize, z: u8, n: u16, e: u8| {
        (st.comp.z[slot], st.comp.n[slot], st.comp.ne[slot]) = (z, n as i16, e);
        st.comp.nuclide[slot] = nuclides::find(z, n).unwrap();
        derive(st, slot);
    };
    let at = |st: &State, slot: usize| {
        let b = slot * wasm_kernel::physics::ATOM_STRIDE;
        [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]]
    };
    set(&mut st, s[6], 53, 74, 53);
    let n = count_allocs(|| {
        for round in 0..4 {
            for &slot in &s {
                let a = at(&st, slot);
                let spawn = Spawn {
                    kind: Kind::Neutron,
                    pos: [a[0] - 1.0, a[1] + 2.0, a[2]],
                    dir: [1.0, 0.0, 0.0],
                    ke_kev: 2.53e-5,
                };
                let _ = pt::inject(&mut st, &spawn);
            }
            if round == 1 {
                set(&mut st, s[6], 53, 74, 53);
            }
            if round == 2 {
                decay::set_scale(&mut st, 1e30);
            }
            wasm_kernel::physics::subatomic_frame(&mut st);
            decay::set_scale(&mut st, 0.0);
            if round == 3 {
                set(&mut st, s[3], 2, 2, 2);
                let a = at(&st, s[3]);
                let spawn = Spawn {
                    kind: Kind::Neutron,
                    pos: [a[0] - 1.0, a[1], a[2]],
                    dir: [1.0, 0.0, 0.0],
                    ke_kev: 2.53e-5,
                };
                pt::inject(&mut st, &spawn).unwrap();
                let i = st.particles.n - 1;
                let enc = Encounter {
                    b_pm: 0.0,
                    e_rel_ev: 0.0253,
                    sigma_b: 0.0,
                    row_flags: 0,
                    p: 1.0,
                };
                assert!(capture::absorb(&mut st, i, s[3], &enc));
            }
            st.particles.n = 0;
            for _ in 0..2 {
                step_frame_inner(&mut st);
            }
        }
    });
    assert_eq!(n, 0, "captures: {n} allocations");
    let c = st.capture.stats;
    assert!(c.captured >= 10 && c.capped > 0 && c.breakups == 1, "{c:?}");
}

/// Task 3.24: proton capture. 20 MeV protons through every atom of
/// atom_builder at k = 10¹² (²He breakups, ³He, ⁴He, Mg, Ar and their γ
/// cascades, the ionisation encounters after a missed capture) and 1 MeV ones
/// below the heavier barriers, over 4 rounds with frames between: no
/// allocation.
#[test]
fn proton_capture_steps_without_allocating() {
    use wasm_kernel::physics::capture;
    use wasm_kernel::physics::particles::{self as pt, Kind, Spawn};
    let mut st = loaded("atom_builder");
    step_frame_inner(&mut st);
    capture::set_scale(&mut st, 1e12);
    let s = st.slots.clone(); // H, H, H, ²H, ³H, Na⁺, Cl⁻
    let at = |st: &State, slot: usize| {
        let b = slot * wasm_kernel::physics::ATOM_STRIDE;
        [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]]
    };
    let n = count_allocs(|| {
        for round in 0..4 {
            for &slot in &s {
                let a = at(&st, slot);
                let ke_kev = if round % 2 == 0 { 2e4 } else { 1e3 };
                let spawn = Spawn {
                    kind: Kind::Proton,
                    pos: [a[0] + 1.0, a[1], a[2] - 60.0],
                    dir: [0.0, 0.0, 1.0],
                    ke_kev,
                };
                let _ = pt::inject(&mut st, &spawn);
            }
            wasm_kernel::physics::subatomic_frame(&mut st);
            st.particles.n = 0;
            for _ in 0..2 {
                step_frame_inner(&mut st);
            }
        }
    });
    assert_eq!(n, 0, "proton captures: {n} allocations");
    let c = st.capture.stats;
    assert!(
        c.protons >= 7 && c.breakups > 0 && c.below_barrier > 0,
        "{c:?}"
    );
}

/// Tasks 3.27 and 7.2: slowing, scattering, nearby-atom e-/e+ deposits
/// with delta electrons, stops, track vertices and Photon_Rays, with both
/// buffers overflowing:
/// 4 rounds of 120 electrons, 8 positrons, 8 α particles, 8 protons and 300
/// photons on atom_builder, with frames between: no allocation. The log
/// table of the Stopping_Table is filled before the counted region, as the
/// first walk of a process does.
#[test]
fn slowing_scattering_and_tracks_step_without_allocating() {
    use wasm_kernel::physics::particles::{self as pt, Kind, Spawn};
    use wasm_kernel::physics::{stopping, tracks};
    let mut st = loaded("atom_builder");
    step_frame_inner(&mut st);
    std::hint::black_box(stopping::range_g_cm2(Kind::Alpha, 5000.0));
    let at = |k: u32| {
        let a = k as f64 * 0.61;
        [a.cos(), a.sin(), 0.2]
    };
    let n = count_allocs(|| {
        for round in 0..4u32 {
            for k in 0..120u32 {
                let ke_kev = if k % 2 == 0 { 1e3 } else { 30.0 };
                let _ = pt::inject(
                    &mut st,
                    &Spawn {
                        kind: Kind::Electron,
                        pos: [1000.0, 600.0, 0.0],
                        dir: at(k + round),
                        ke_kev,
                    },
                );
            }
            for (k, kind) in (0..32u32).map(|k| {
                (
                    k,
                    [Kind::Positron, Kind::Alpha, Kind::Proton, Kind::Positron][k as usize % 4],
                )
            }) {
                let ke_kev = if kind == Kind::Positron { 20.0 } else { 3e3 };
                let _ = pt::inject(
                    &mut st,
                    &Spawn {
                        kind,
                        pos: [500.0, 300.0, 0.0],
                        dir: at(k),
                        ke_kev,
                    },
                );
            }
            for k in 0..300u32 {
                let _ = pt::inject(
                    &mut st,
                    &Spawn {
                        kind: Kind::Photon,
                        pos: [1500.0, 900.0, 0.0],
                        dir: at(k),
                        ke_kev: 10.0,
                    },
                );
            }
            for _ in 0..2 {
                step_frame_inner(&mut st);
            }
        }
    });
    assert_eq!(n, 0, "slowing and tracks: {n} allocations");
    let (t, p) = (st.tracks.stats, st.particles.stats);
    assert!(
        t.vert_overflow > 0
            && t.ray_overflow > 0
            && p.annihilated > 0
            && p.thermalised > 0
            && p.settled > 0
            && st.interact.stats.ionized > 0,
        "{t:?} {p:?} {:?}",
        st.interact.stats
    );
    let _ = tracks::verts(&st);
}

/// Task 13.1: the Particle_Births of the spawns between frames and in the
/// step (a positron's two annihilation photons, the δ electrons), with the
/// record overflowing: 4 rounds of 400 photons, 8 positrons and 60
/// electrons spawned, 700 births more recorded directly, then two frames:
/// no allocation, and every round's first record full.
#[test]
fn particle_births_record_without_allocating() {
    use wasm_kernel::physics::particles::{self as pt, Kind, Spawn};
    use wasm_kernel::physics::{stopping, tracks};
    let mut st = loaded("atom_builder");
    step_frame_inner(&mut st);
    std::hint::black_box(stopping::range_g_cm2(Kind::Alpha, 5000.0));
    let at = |k: u32| {
        let a = k as f64 * 0.61;
        [a.cos(), a.sin(), 0.2]
    };
    let n = count_allocs(|| {
        for round in 0..4u32 {
            let spawn = |kind, pos, k, ke_kev| Spawn {
                kind,
                pos,
                dir: at(k + round),
                ke_kev,
            };
            for k in 0..400u32 {
                let _ = pt::inject(&mut st, &spawn(Kind::Photon, [1500.0, 900.0, 0.0], k, 10.0));
            }
            for k in 0..8u32 {
                let _ = pt::inject(
                    &mut st,
                    &spawn(Kind::Positron, [500.0, 300.0, 0.0], k, 20.0),
                );
            }
            for k in 0..60u32 {
                let _ = pt::inject(
                    &mut st,
                    &spawn(Kind::Electron, [1000.0, 600.0, 0.0], k, 1e3),
                );
            }
            for k in 0..700u32 {
                tracks::birth(&mut st, 1_000_000 + k, Kind::Neutron, 2.53e-5, [0.0; 3]);
            }
            for _ in 0..2 {
                step_frame_inner(&mut st);
            }
        }
    });
    assert_eq!(n, 0, "Particle_Births: {n} allocations");
    let t = st.tracks.stats;
    assert!(
        t.births >= 4 * tracks::MAX_BIRTHS as u64 && t.birth_overflow > 0,
        "{t:?}"
    );
    assert!(tracks::births(&st).len() <= tracks::MAX_BIRTHS * tracks::BIRTH_STRIDE);
}
