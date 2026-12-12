//! Allocation-free frame test (Req 17.3).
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
//! **Validates: Requirements 17.3**
//!
//! Run: `cargo test --release --features cli --test alloc`
use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;
use std::sync::atomic::{AtomicUsize, Ordering};

use wasm_kernel::physics::{spark, step_frame_inner, State};
use wasm_kernel::scenes::{load_scene_def_seeded, SCENES};

const FRAMES: usize = 50;

struct Counting;

static ALLOCS: AtomicUsize = AtomicUsize::new(0);

thread_local! {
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
        if !on { return; }
        let busy = BUSY.try_with(|b| b.replace(true)).unwrap_or(true);
        if busy { return; }
        ALLOCS.fetch_add(1, Ordering::SeqCst);
        if TRACE.with(|t| t.get()) {
            eprintln!("counted allocation:\n{}", std::backtrace::Backtrace::force_capture());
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
    let before = ALLOCS.load(Ordering::SeqCst);
    ON.with(|c| c.set(true));
    f();
    ON.with(|c| c.set(false));
    ALLOCS.load(Ordering::SeqCst) - before
}

fn loaded(id: &str) -> Box<State> {
    let def = SCENES.iter().find(|d| d.id == id).expect("scene id");
    let mut st = Box::new(State::new());
    load_scene_def_seeded(&mut st, def, None);
    st
}

fn assert_no_allocs(label: &str, st: &mut State) {
    let n = count_allocs(|| {
        for _ in 0..FRAMES { step_frame_inner(st); }
    });
    assert_eq!(n, 0, "{label}: {n} allocations in {FRAMES} frames (rerun with QAS_ALLOC_TRACE=1)");
}

#[test]
fn counter_sees_allocations() {
    let n = count_allocs(|| { std::hint::black_box(vec![0u8; 64]); });
    assert!(n >= 1, "counting allocator is not active");
}

#[test]
fn every_scene_steps_without_allocating() {
    for def in SCENES.iter() {
        let mut st = loaded(def.id);
        assert!(st.n_atoms > 0, "{} loaded no atoms", def.id);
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
        for _ in 0..5 { step_frame_inner(&mut st); }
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
        for _ in 0..2 { step_frame_inner(&mut st); }
        assert_no_allocs(&format!("{} (align)", def.id), &mut st);
    }
}
/// The T24 fix presets (tasks 24.4, 24.5) add no allocation to the step path.
#[test]
fn t24_fix_presets_step_without_allocating() {
    for cfg in ["morse-taper", "valence-pi", "overcoord-linear", "taper-overcoord", "water-fix", "water-fix-2", "water-fix-2-t3", "water-fix-3"] {
        for def in SCENES.iter() {
            let mut st = Box::new(State::new());
            st.set_config(cfg).unwrap();
            load_scene_def_seeded(&mut st, def, None);
            for _ in 0..5 { step_frame_inner(&mut st); }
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
        for _ in 0..5 { step_frame_inner(&mut st); }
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
        for _ in 0..5 { step_frame_inner(&mut st); }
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
            for _ in 0..5 { step_frame_inner(&mut st); }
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
    let split: &'static wasm_kernel::physics::KernelConfig = Box::leak(Box::new(wasm_kernel::physics::KernelConfig {
        leps_block: wasm_kernel::physics::LepsBlock::Diag { grad: true, nc_ab: true, nc_bc: true },
        ..*wasm_kernel::physics::find_config("baseline").unwrap() }));
    for cfg in [cons, split] {
        for def in SCENES.iter() {
            let mut st = Box::new(State::new());
            st.cfg = cfg;
            load_scene_def_seeded(&mut st, def, None);
            st.cfg = cfg;
            for _ in 0..5 { step_frame_inner(&mut st); }
            let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
            spark(&mut st, cx, cy);
            let tag = if std::ptr::eq(cfg, cons) { "leps-cons" } else { "leps-block all" };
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
        for _ in 0..5 { step_frame_inner(&mut st); }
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
        for _ in 0..5 { step_frame_inner(&mut st); }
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
        for _ in 0..5 { step_frame_inner(&mut st); }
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
        for _ in 0..5 { step_frame_inner(&mut st); }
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
            for _ in 0..5 { step_frame_inner(&mut st); }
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
        for _ in 0..5 { step_frame_inner(&mut st); }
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
    for _ in 0..5 { step_frame_inner(&mut st); }
    let n = count_allocs(|| {
        std::hint::black_box(inject_photolysis(&mut st, 3, 3, 8, 600.0));
        start_thermal_pulse(&mut st, 1500.0, 10);
        for _ in 0..20 { step_frame_inner(&mut st); }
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
            for _ in 0..5 { step_frame_inner(&mut st); }
            let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
            spark(&mut st, cx, cy);
            assert_no_allocs(&format!("{} ({name})", def.id), &mut st);
            assert!(st.qeq.solves > 0, "{} ({name}): no Charge_Model solve", def.id);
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
            for _ in 0..5 { step_frame_inner(&mut st); }
            let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
            spark(&mut st, cx, cy);
            assert_no_allocs(&format!("{} ({name})", def.id), &mut st);
            assert!(st.qeq.solves > 0, "{} ({name}): no Charge_Model solve", def.id);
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
            for _ in 0..5 { step_frame_inner(&mut st); }
            let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5);
            spark(&mut st, cx, cy);
            assert_no_allocs(&format!("{} ({name})", def.id), &mut st);
            assert!(st.qeq.solves > 0 && st.qeq.adj_solves > 0, "{} ({name}): no Charge_Model solve", def.id);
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
    for id in ["mol_h2o", "mol_hf", "mol_hcl", "mol_nh3", "mol_nacl", "water_dimer"] {
        for name in ["baseline", "sqe-dsf", "sqe-ewald", "eeqbc-dsf", "eeqbc-ewald"] {
            let mut st = Box::new(State::new());
            st.set_config(name).unwrap();
            load_scene_checked(&mut st, id, None).unwrap_or_else(|e| panic!("{id} ({name}): {e}"));
            for _ in 0..5 { step_frame_inner(&mut st); }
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
    for _ in 0..5 { step_frame_inner(&mut st); }
    assert_no_allocs(&format!("{id} ({cfg})"), &mut st);
    st
}

/// `sqe-dsf` on `water_liquid` (task 5.21): SQE split-charge solve on the
/// liquid every frame, zero allocations over 50 frames.
#[test]
fn sqe_dsf_water_liquid_steps_without_allocating() {
    let st = assert_preset_scene_no_allocs("sqe-dsf", "water_liquid");
    assert!(st.qeq.solves > 0, "water_liquid (sqe-dsf): no Charge_Model solve");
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
    assert!(st.qeq.solves > 0, "nacl_crystal (sqe-ewald): no Charge_Model solve");
    let st = assert_preset_scene_no_allocs("eeqbc-ewald", "nacl_crystal");
    assert!(st.qeq.solves > 0 && st.qeq.adj_solves > 0, "nacl_crystal (eeqbc-ewald): no Charge_Model solve");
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
        for _ in 0..5 { step_frame_inner(&mut st); }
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
        let (w, h) = (st.width_pm, st.height_pm);
        let single = st.slots[0];
        let group: Vec<u32> = st.slots.iter().skip(1).take(8).map(|&s| s as u32).collect();
        assert!(set_trap(&mut st, 0, single, 0.5, 1.5, 0.25 * w, 0.25 * h), "{}", def.id);
        let has_group = !group.is_empty();
        if has_group { assert!(set_group_trap(&mut st, 5, &group, 0.5, 1.5, 0.75 * w, 0.75 * h), "{}", def.id); }
        for _ in 0..2 { step_frame_inner(&mut st); }
        let n = count_allocs(|| {
            for f in 0..FRAMES {
                let d = f as f64 * 2.0;
                set_trap(&mut st, 0, single, 0.5, 1.5, 0.25 * w + d, 0.25 * h);
                if has_group { set_group_trap(&mut st, 5, &group, 0.5, 1.5, 0.75 * w - d, 0.75 * h); }
                step_frame_inner(&mut st);
            }
        });
        assert_eq!(n, 0, "{} (traps): {n} allocations in {FRAMES} frames (rerun with QAS_ALLOC_TRACE=1)", def.id);
        assert!(st.ext_work.is_finite(), "{}: External_Work {}", def.id, st.ext_work);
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
        for _ in 0..5 { step_frame_inner(&mut st); }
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
                    let ops = if round % 2 == 0 { [Op::AddN, Op::RemoveE] } else { [Op::RemoveN, Op::AddE] };
                    for op in ops { let _ = tickle(&mut st, s, op); }
                }
                step_frame_inner(&mut st);
            }
        });
        assert_eq!(n, 0, "{id}: {n} allocations");
        assert!(st.comp_stats.stale == 0 && st.n_pending == 0, "{id}: {:?}", st.comp_stats);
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
                    let op = if round % 2 == 0 { Op::RemoveE } else { Op::AddE };
                    let _ = tickle(&mut st, s, op);
                }
                if round == 3 { composition_api::set_layer(&mut st, false); composition_api::set_layer(&mut st, true); }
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
        let op = if round % 2 == 0 { Op::AddP } else { Op::RemoveP };
        let n = count_allocs(|| {
            let _ = tickle(&mut st, c, op);
            for _ in 0..3 { let _ = tickle(&mut st, ar, op); }
            step_frame_inner(&mut st);
        });
        assert_eq!(n, 0, "round {round}: {n} allocations");
        let want = if round % 2 == 0 { ("13N", "43Sc") } else { ("12C", "40Ar") };
        assert_eq!((nuclide_label(&st, c), nuclide_label(&st, ar)), (want.0.to_string(), want.1.to_string()));
    }
    assert!(st.comp_stats.stale == 0 && st.n_pending == 0 && !st.comp.unsupported[ar], "{:?}", st.comp_stats);
}
