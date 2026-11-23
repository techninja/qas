//! Property 18: Bond_Reporter matches the hysteresis model and events alternate.
//!
//! **Validates: Requirements 9.1, 9.2, 9.3, 9.7**
//!
//! Test 1 drives `report_step` (plus modelled `force_break` calls) with random
//! BO series and compares it with an independent hysteresis model. Test 2 runs
//! real scenes through `step_frame_inner`, with plasma breaks and direct
//! `force_break` calls, and checks per-pair event alternation across frames.
//!
//! Run: `cargo test --release --features cli --test reporter_hysteresis`
use std::collections::HashMap;

use proptest::prelude::*;
use wasm_kernel::physics::report::{force_break, is_reported, report_step, Event};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::load_scene_by_id;

/// One step of the series: either a BO sample or a plasma-style forced break.
#[derive(Debug, Clone, Copy)]
enum Op { Bo(f64), ForceBreak }

fn op_strategy() -> impl Strategy<Value = Op> {
    prop_oneof![
        8 => (0.0f64..1.2).prop_map(Op::Bo),
        1 => Just(Op::ForceBreak),
    ]
}

/// Thresholds with 0 < off < on.
fn thresholds() -> impl Strategy<Value = (f64, f64)> {
    (0.01f64..0.9, 0.01f64..0.5).prop_map(|(off, gap)| (off + gap, off))
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(512))]

    #[test]
    fn report_step_matches_model_and_events_alternate(
        (on, off) in thresholds(),
        init in any::<bool>(),
        ops in prop::collection::vec(op_strategy(), 0..200),
        exact in prop::collection::vec(0usize..2, 0..200),
    ) {
        let mut flag = init;   // code under test
        let mut model = init;  // reference model
        let mut events: Vec<Event> = Vec::new();
        for (k, op) in ops.iter().enumerate() {
            match *op {
                Op::Bo(raw) => {
                    // Sometimes land exactly on a threshold to probe the boundaries.
                    let bo = match exact.get(k) { Some(0) if k % 3 == 0 => on, Some(1) if k % 3 == 0 => off, _ => raw };
                    let (now, ev) = report_step(flag, bo, on, off);
                    let expect = if model { bo >= off } else { bo > on };
                    prop_assert_eq!(now, expect, "bo={} on={} off={} prev={}", bo, on, off, model);
                    let expect_ev = match (model, expect) {
                        (false, true) => Some(Event::Formed),
                        (true, false) => Some(Event::Broken),
                        _ => None,
                    };
                    prop_assert_eq!(ev, expect_ev);
                    events.extend(ev);
                    flag = now;
                    model = expect;
                }
                Op::ForceBreak => {
                    // force_break semantics: BROKEN only if reported.
                    if flag { events.push(Event::Broken); }
                    flag = false;
                    model = false;
                }
            }
        }
        // Strict alternation; first event is FORMED unless initially reported.
        let mut expect_next = if init { Event::Broken } else { Event::Formed };
        for ev in &events {
            prop_assert_eq!(*ev, expect_next);
            expect_next = if *ev == Event::Formed { Event::Broken } else { Event::Formed };
        }
    }
}

// ── Integration: real scenes ─────────────────────────────────────────────────

const SCENES: &[&str] = &["h2_f2", "knallgas", "water_cluster", "peroxide_decomp", "hf_water"];

fn key(i: usize, j: usize) -> (usize, usize) { if i < j { (i, j) } else { (j, i) } }

/// Per-pair reported state as implied by the event stream.
struct Tracker { reported: HashMap<(usize, usize), bool>, n_events: usize }

impl Tracker {
    fn from_state(st: &State) -> Self {
        let mut t = Tracker { reported: HashMap::new(), n_events: 0 };
        t.resync(st);
        t
    }
    fn resync(&mut self, st: &State) {
        self.reported.clear();
        for b in 0..st.n_bonds {
            if st.bonds[b*BOND_STRIDE+6] < 0.5 { continue; }
            let (i, j) = (st.bonds[b*BOND_STRIDE] as usize, st.bonds[b*BOND_STRIDE+1] as usize);
            self.reported.insert(key(i, j), true);
        }
    }
    /// Apply events[from..st.n_events]; panics on a non-alternating event.
    fn apply(&mut self, st: &State, from: usize, ctx: &str) -> Result<(), TestCaseError> {
        for e in from..st.n_events {
            let (i, j, kind) = (st.events[e*3] as usize, st.events[e*3+1] as usize, st.events[e*3+2]);
            let was = self.reported.get(&key(i, j)).copied().unwrap_or(false);
            match kind {
                1 => prop_assert!(!was, "{}: FORMED for already-reported pair ({}, {})", ctx, i, j),
                -1 => prop_assert!(was, "{}: BROKEN for unreported pair ({}, {})", ctx, i, j),
                k => prop_assert!(false, "{}: bad event kind {}", ctx, k),
            }
            self.reported.insert(key(i, j), kind == 1);
            self.n_events += 1;
        }
        Ok(())
    }
    /// The event-implied state must equal the reporter's bitset and bond list.
    fn check(&self, st: &State, ctx: &str) -> Result<(), TestCaseError> {
        for (&(i, j), &r) in &self.reported {
            prop_assert_eq!(r, is_reported(st, i, j), "{}: pair ({}, {})", ctx, i, j);
        }
        for b in 0..st.n_bonds {
            if st.bonds[b*BOND_STRIDE+6] < 0.5 { continue; }
            let (i, j) = (st.bonds[b*BOND_STRIDE] as usize, st.bonds[b*BOND_STRIDE+1] as usize);
            prop_assert!(is_reported(st, i, j), "{}: live bond ({}, {}) not flagged", ctx, i, j);
            prop_assert_eq!(self.reported.get(&key(i, j)).copied(), Some(true),
                "{}: live bond ({}, {}) without FORMED event", ctx, i, j);
        }
        Ok(())
    }
}

fn live_bonds(st: &State) -> Vec<(usize, usize)> {
    (0..st.n_bonds)
        .filter(|&b| st.bonds[b*BOND_STRIDE+6] >= 0.5)
        .map(|b| (st.bonds[b*BOND_STRIDE] as usize, st.bonds[b*BOND_STRIDE+1] as usize))
        .collect()
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(48))]

    #[test]
    fn scene_events_alternate_across_frames(
        scene in 0..SCENES.len(),
        n_frames in 20u64..50,
        plasma_at in 0u64..40,
        breaks in prop::collection::vec((0u64..50, any::<prop::sample::Index>(), any::<bool>()), 0..8),
    ) {
        let mut st = State::new();
        prop_assert!(load_scene_by_id(&mut st, SCENES[scene]), "load {}", SCENES[scene]);
        let mut tr = Tracker::from_state(&st);
        tr.check(&st, "after load")?;
        for f in 0..n_frames {
            if f == plasma_at { st.bath_temp = 5000.0; } // enables apply_plasma_break
            step_frame_inner(&mut st);
            let ctx = format!("{} frame {}", SCENES[scene], f);
            if st.n_events >= MAX_EVENTS {
                tr.resync(&st); // events dropped at capacity: cannot verify this frame
            } else {
                tr.apply(&st, 0, &ctx)?;
            }
            tr.check(&st, &ctx)?;
            // Direct force_break calls between frames (wasm-side break path).
            for &(bf, idx, pick_live) in &breaks {
                if bf != f { continue; }
                let live = live_bonds(&st);
                let (i, j) = if pick_live && !live.is_empty() {
                    live[idx.index(live.len())]
                } else {
                    let s = &st.slots;
                    if s.len() < 2 { continue; }
                    (s[idx.index(s.len())], s[(idx.index(s.len()) + 1) % s.len()])
                };
                let was = is_reported(&st, i, j);
                let before = st.n_events;
                let ret = force_break(&mut st, i, j);
                prop_assert_eq!(ret, was);
                if before < MAX_EVENTS {
                    prop_assert_eq!(st.n_events - before, was as usize, "{}: force_break event count", ctx);
                    tr.apply(&st, before, &ctx)?;
                } else {
                    tr.resync(&st);
                }
                prop_assert!(!is_reported(&st, i, j));
                tr.check(&st, &ctx)?;
            }
        }
    }
}

/// Sanity: a hot scene produces at least one plasma BROKEN followed by a
/// consistent event stream, so the integration test exercises Req 9.7.
#[test]
fn plasma_breaks_emit_alternating_events() {
    let mut st = State::new();
    assert!(load_scene_by_id(&mut st, "h2_f2"));
    let mut tr = Tracker::from_state(&st);
    st.bath_temp = 5000.0;
    let mut broken = 0;
    for f in 0..30 {
        step_frame_inner(&mut st);
        if st.n_events >= MAX_EVENTS { tr.resync(&st); continue; }
        broken += (0..st.n_events).filter(|&e| st.events[e*3+2] == -1).count();
        tr.apply(&st, 0, &format!("frame {f}")).unwrap();
        tr.check(&st, &format!("frame {f}")).unwrap();
    }
    assert!(broken > 0, "plasma produced no BROKEN events");
}
