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
