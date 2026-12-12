//! Subatomic-expansion Property 7 (task 1.15, Req 6.3): runs with the
//! Subatomic_Layer and Composition_API ops are reproducible.
//!
//! A case is a catalog scene, a preset (`None`: the `qas_sim` default), a
//! layout seed (`None`: the catalog seed), a frame count and an op script:
//! up to 8 `tickle` ops on atoms active at load, a Subatomic_Layer switch on
//! at or before the first op and, sometimes, a switch off later. Half the
//! cases run `atom_builder`, which loads with the layer on; the other half
//! run any other catalog scene, which loads with it off, so the switch turns
//! it on mid-run. Frame counts follow the scene size as in the JS parity
//! cases: up to 300 frames for ≤ 64 atoms, 60 for ≤ 256, 8 above.
//!
//! * `two_in_process_runs_are_bit_identical` (100 cases) replays the case
//!   twice in-process, the way `bin/qas_sim/single.rs` runs it (load, the
//!   load-time electrostatics check, the frame-0 Observables, then per frame
//!   the due commands and `step_frame_inner`), and compares the bits of every
//!   active atom column, the element ids, the Atom_Composition, the Snapshot
//!   composition rows, every frame's Composition_Events, the queue, the
//!   Composition_API counters, External_Work, the Observables, every frame's
//!   Energy-ledger row (task 3.1) and the hash.
//! * `two_cli_runs_are_byte_identical` (32 cases, binary-spawning) runs
//!   `qas_sim --atoms --events --comp --ledger --state-hash --commands` twice
//!   and compares the exit status, stdout and stderr byte for byte. It also
//!   checks the CLI against the in-process replay: the state hash, the `COMP`
//!   rows, the `CE` lines (dE in the CLI's `{:e}` form), the `LG` lines and the `[tickle]`
//!   rejections, with the hint of an `unbound` or `noNuclide` one (task
//!   11.4). That ties the CLI half of Property 6 to the kernel.
//!
//! A case whose preset rejects the scene's box at load must be rejected the
//! same way by both CLI runs and by the replay. A failure shrinks to the
//! fewest ops on the earliest frames and slots, atom_builder and 1 frame
//! when those still fail (see `Raw`), and prints the built `Case`.
//! `generated_cases_apply_and_reject_ops_on_both_halves` checks that the
//! generator applies and rejects ops on both halves.
//!
//! Run with `cargo test --release --features cli --test subatomic_parity`
//! (about 14 s for the in-process property and 3 s for the CLI one).
#![cfg(feature = "cli")]

use proptest::prelude::*;
use std::process::{Command, Output};
use std::sync::atomic::{AtomicUsize, Ordering};
use wasm_kernel::physics::composition::{snapshot_rows, symbol, Composition};
use wasm_kernel::physics::composition_api::{self as api, Cause, CompStats, Op, PendingOp};
use wasm_kernel::physics::nuclides::BoundHint;
use wasm_kernel::physics::config::PRESETS;
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{load_scene_by_id_seeded, SCENES};

const BIN: &str = env!("CARGO_BIN_EXE_qas_sim");
const BUILDER: &str = "atom_builder";

/// One op-script entry, by kernel slot as in the Commands_File.
#[derive(Clone, Debug, PartialEq)]
enum Cmd {
    Tickle { slot: usize, op: Op },
    Layer(bool),
}

#[derive(Clone, Debug)]
struct Case {
    scene: &'static str,
    preset: Option<&'static str>,
    seed: Option<u64>,
    frames: u64,
    /// Sorted by frame, script order within a frame.
    cmds: Vec<(u64, Cmd)>,
}

/// The raw draws a case is built from; each shrinks on its own.
///
/// Shrinking: every index and frame is a draw in `0..SCALE` scaled to its
/// range (`scaled`), so a smaller draw never maps to a later frame, slot or
/// scene, and scaling the frame count keeps the order of the commands.
/// Proptest shrinks a tuple's draws once each, in order, so the switch off
/// and the ops shrink before the frame count: with a modulo map, a shorter
/// run moved an op behind the switch off and the shrink stopped at 141
/// frames and two ops (found with an injected fault, task 1.15).
#[derive(Clone, Debug)]
struct Raw {
    other: bool,
    scene: u64,
    preset: Option<u64>,
    seed: Option<u64>,
    off: Option<u64>,
    /// (frame, atom, op code)
    ops: Vec<(u64, u64, u8)>,
    on: u64,
    frames: u64,
}

const SCALE: u64 = 1 << 10;

/// Draw `k` in `0..SCALE` scaled to `0..n`.
fn scaled(k: u64, n: usize) -> usize { (k.min(SCALE - 1) * n as u64 / SCALE) as usize }

fn raw() -> impl Strategy<Value = Raw> {
    let k = || 0u64..SCALE;
    (any::<bool>(), k(), proptest::option::of(k()), proptest::option::of(any::<u64>()), proptest::option::of(k()),
     proptest::collection::vec((k(), k(), 0u8..6), 0..=8), k(), 1u64..=300)
        .prop_map(|(other, scene, preset, seed, off, ops, on, frames)| Raw { other, scene, preset, seed, off, ops, on,
                                                                          frames })
}

const fn max_frames(n: usize) -> u64 { if n <= 64 { 300 } else if n <= 256 { 60 } else { 8 } }

fn preset_of(c: &Case) -> &'static KernelConfig { c.preset.and_then(find_config).unwrap_or(DEFAULT_CONFIG) }

/// The case of `r`: the scene loaded under its preset and seed gives the
/// atom count (frames) and the active slots (op targets).
fn build(r: &Raw) -> Case {
    let others: Vec<&'static str> = SCENES.iter().map(|s| s.id).filter(|&id| id != BUILDER).collect();
    let scene = if r.other { others[scaled(r.scene, others.len())] } else { BUILDER };
    let preset = r.preset.map(|i| PRESETS[scaled(i, PRESETS.len())].name);
    let mut c = Case { scene, preset, seed: r.seed, frames: 1, cmds: Vec::new() };
    let mut st = Box::new(State::new());
    st.cfg = preset_of(&c);
    assert!(load_scene_by_id_seeded(&mut st, scene, r.seed), "unknown scene {scene}");
    c.frames = r.frames.min(max_frames(st.slots.len())).max(1);
    if st.slots.is_empty() || r.ops.is_empty() {
        return c;
    }
    let frame = |k: u64, n: u64| scaled(k, n as usize) as u64;
    let mut ops: Vec<(u64, Cmd)> = r.ops.iter()
        .map(|&(f, atom, op)| (frame(f, c.frames), Cmd::Tickle { slot: st.slots[scaled(atom, st.slots.len())],
                                                                op: Op::from_code(op).unwrap() }))
        .collect();
    let first = ops.iter().map(|o| o.0).min().unwrap();
    let mut cmds = vec![(frame(r.on, first + 1), Cmd::Layer(true))];
    cmds.append(&mut ops);
    // Off at or after the first op: the ops before it apply, the later ones are rejected.
    if let Some(off) = r.off {
        cmds.push((frame(off, c.frames).max(first), Cmd::Layer(false)));
    }
    cmds.sort_by_key(|c| c.0); // stable: the Commands_File order within a frame
    c.cmds = cmds;
    c
}

// ── In-process replay ────────────────────────────────────────────────────────

/// Everything a replay compares, as bits or as the CLI's text.
#[derive(Debug, PartialEq)]
struct Outcome {
    hash: u64,
    slots: Vec<usize>,
    el_idx: Vec<usize>,
    atoms: Vec<u64>,
    comp: Composition,
    comp_rows: Vec<u64>,
    /// The `CE` lines of every frame, in print order.
    ce: Vec<String>,
    events_bits: Vec<Vec<u64>>,
    /// The `[tickle]` lines.
    rejected: Vec<String>,
    /// The `LG` lines of every frame (`--ledger`, task 3.1).
    lg: Vec<String>,
    queue: Vec<PendingOp>,
    stats: CompStats,
    ext_work: u64,
    obs: Vec<u64>,
    frame: u64,
}

fn bits(v: &[f64]) -> Vec<u64> { v.iter().map(|x| x.to_bits()).collect() }

/// FNV-1a 64 over positions, velocities, then element ids (`single.rs::state_hash`).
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

/// The CLI's `CE` lines (`bin/qas_sim/output.rs::print_events`) of the last frame.
fn ce_lines(st: &State) -> Vec<String> {
    api::events(st).chunks_exact(api::COMP_EVENT_STRIDE).map(|e| {
        let cause = [Cause::User, Cause::Ionization, Cause::Capture, Cause::Decay, Cause::Deposition]
            .get(e[api::CE_CAUSE] as usize).map_or("?", |c| c.name());
        let int = |k: usize| e[k] as u64;
        format!("CE\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{:e}", int(api::CE_FRAME), int(api::CE_SLOT), int(api::CE_Z0),
                int(api::CE_N0), int(api::CE_NE0), int(api::CE_Z1), int(api::CE_N1), int(api::CE_NE1), cause,
                e[api::CE_DE])
    }).collect()
}

/// The CLI's `LG` line of the last frame (`output.rs::print_ledger`, task
/// 3.1): none while the layer is off.
fn lg_line(st: &State) -> Option<String> {
    let row = ledger::row(st)?;
    Some(format!("LG\t{}{}", st.frame_count, row.iter().map(|v| format!("\t{v:e}")).collect::<String>()))
}

/// The CLI's `COMP` lines (`output.rs::print_comp`).
fn comp_lines(st: &State) -> Vec<String> {
    st.slots.iter().zip(snapshot_rows(st).chunks_exact(5))
        .map(|(i, r)| format!("COMP\t{i}\t{}\t{}\t{}\t{}\t{}", r[0], r[1], r[2], r[3], r[4])).collect()
}

/// The `[tickle]` line's hint of an `unbound` or `noNuclide` rejection (task
/// 11.4), written here from `api::rejection_hint` as the CLI's
/// `commands.rs::hint_text` writes it: ` (4H sheds 1n, nearest bound 3H,
/// bound 1H-3H, listed 1H-7H)`.
fn hint_suffix((z, n, h): (u8, u16, BoundHint)) -> String {
    let at = |n: u8| format!("{}{}", z as u16 + n as u16, symbol(z));
    let shed = if h.sheds > 0 { format!("{}n", h.sheds) } else { format!("{}p", -h.sheds) };
    format!(" ({}{} sheds {shed}, nearest bound {}, bound {}-{}, listed {}-{})", z as u16 + n, symbol(z),
            at(h.nearest), at(h.bound.0), at(h.bound.1), at(h.listed.0), at(h.listed.1))
}
/// Replay `c` in-process; Err is the load rejection.
fn replay(c: &Case) -> Result<(Outcome, Vec<String>), String> {
    let mut st = Box::new(State::new());
    st.cfg = preset_of(c);
    st.align = false;
    assert!(load_scene_by_id_seeded(&mut st, c.scene, c.seed));
    st.elec_box_check().map_err(|e| format!("scene '{}' with config '{}': {e}", c.scene, st.cfg.name))?;
    refresh_obs(&mut st);
    let (mut ce, mut events_bits, mut rejected, mut lg) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
    let mut next = 0;
    for k in 0..c.frames {
        while let Some((_, cmd)) = c.cmds.get(next).filter(|t| t.0 <= k) {
            match *cmd {
                Cmd::Tickle { slot, op } => {
                    if let Err(e) = api::tickle(&mut st, slot, op) {
                        let hint = api::rejection_hint(&st, slot, op).map_or_else(String::new, hint_suffix);
                        rejected.push(format!("[tickle] frame {} slot {slot} {}: {}{hint}", st.frame_count, op.name(), e.name()));
                    }
                }
                Cmd::Layer(on) => api::set_layer(&mut st, on),
            }
            next += 1;
        }
        step_frame_inner(&mut st);
        ce.extend(ce_lines(&st));
        events_bits.push(bits(api::events(&st)));
        lg.extend(lg_line(&st));
    }
    let atoms = st.slots.iter().flat_map(|&i| bits(&st.atoms[i * ATOM_STRIDE..(i + 1) * ATOM_STRIDE])).collect();
    let out = Outcome {
        hash: state_hash(&st),
        slots: st.slots.clone(),
        el_idx: st.slots.iter().map(|&i| st.el_idx[i]).collect(),
        atoms,
        comp: st.comp.clone(),
        comp_rows: bits(&snapshot_rows(&st)),
        ce,
        events_bits,
        rejected,
        lg,
        queue: st.pending_ops[..st.n_pending].to_vec(),
        stats: st.comp_stats,
        ext_work: st.ext_work.to_bits(),
        obs: bits(&st.obs),
        frame: st.frame_count,
    };
    let comp = comp_lines(&st);
    Ok((out, comp))
}

// ── CLI ──────────────────────────────────────────────────────────────────────

static FILES: AtomicUsize = AtomicUsize::new(0);

/// The Commands_File entries of the case (`bin/qas_sim/commands.rs`).
fn commands_json(c: &Case) -> String {
    let entry = |(f, cmd): &(u64, Cmd)| match cmd {
        Cmd::Tickle { slot, op } => format!(r#"{{"atFrame":{f},"type":"tickle","slot":{slot},"op":"{}"}}"#, op.name()),
        Cmd::Layer(on) => format!(r#"{{"atFrame":{f},"type":"subatomic","on":{on}}}"#),
    };
    format!("[{}]", c.cmds.iter().map(entry).collect::<Vec<_>>().join(","))
}

/// The argv of the case, with the Commands_File at `file`.
fn argv(c: &Case, file: &str) -> Vec<String> {
    let mut a: Vec<String> = [c.scene, &c.frames.to_string(), "--atoms", "--events", "--comp", "--ledger", "--state-hash",
                              "--no-timing"]
        .iter().map(|s| s.to_string()).collect();
    if let Some(s) = c.seed { a.extend(["--seed".into(), s.to_string()]); }
    if let Some(p) = c.preset { a.extend(["--config".into(), p.to_string()]); }
    if !c.cmds.is_empty() { a.extend(["--commands".into(), file.to_string()]); }
    a
}

/// Two runs of the case through the binary.
fn cli_twice(c: &Case) -> (Vec<String>, Output, Output) {
    let n = FILES.fetch_add(1, Ordering::Relaxed);
    let path = std::env::temp_dir().join(format!("qas-p7-{}-{n}.json", std::process::id()));
    std::fs::write(&path, commands_json(c)).expect("write the Commands_File");
    let args = argv(c, path.to_str().unwrap());
    let run = || Command::new(BIN).args(&args).output().expect("run qas_sim");
    let (a, b) = (run(), run());
    let _ = std::fs::remove_file(&path);
    (args, a, b)
}

/// The first line where two outputs differ, for a readable failure.
fn first_diff(a: &[u8], b: &[u8]) -> String {
    let (a, b) = (String::from_utf8_lossy(a), String::from_utf8_lossy(b));
    let (la, lb): (Vec<&str>, Vec<&str>) = (a.lines().collect(), b.lines().collect());
    let k = (0..la.len().max(lb.len())).find(|&k| la.get(k) != lb.get(k)).unwrap_or(0);
    format!("line {k}: {:?} vs {:?}", la.get(k), lb.get(k))
}

fn with_prefix(err: &str, p: &str) -> Vec<String> {
    err.lines().filter(|l| l.starts_with(p)).map(String::from).collect()
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(100))]

    // Feature: subatomic-expansion, Property 7: Runs are reproducible across repeats (in-process)
    // **Validates: Requirements 6.3**
    #[test]
    fn two_in_process_runs_are_bit_identical(r in raw()) {
        let c = build(&r);
        let (a, b) = (replay(&c), replay(&c));
        match (a, b) {
            (Ok((a, _)), Ok((b, _))) => {
                for (name, same) in [("hash", a.hash == b.hash), ("atoms", a.atoms == b.atoms),
                                     ("composition", a.comp == b.comp), ("comp rows", a.comp_rows == b.comp_rows),
                                     ("events", a.events_bits == b.events_bits), ("rejections", a.rejected == b.rejected)] {
                    prop_assert!(same, "{name} differs between two in-process runs of {c:?}");
                }
                prop_assert!(a == b, "two in-process runs of {c:?} differ");
            }
            (Err(a), Err(b)) => prop_assert_eq!(a, b, "{:?}", c),
            (a, b) => prop_assert!(false, "one run loaded, one did not: {:?} / {:?} for {:?}",
                                   a.map(|_| ()), b.map(|_| ()), c),
        }
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(32))]

    // Feature: subatomic-expansion, Property 7: Runs are reproducible across repeats (CLI)
    // **Validates: Requirements 6.3**
    #[test]
    fn two_cli_runs_are_byte_identical(r in raw()) {
        let c = build(&r);
        let (args, a, b) = cli_twice(&c);
        prop_assert_eq!(a.status.code(), b.status.code(), "exit codes differ: qas_sim {:?}", args);
        prop_assert!(a.stdout == b.stdout, "stdout differs at {}: qas_sim {:?}", first_diff(&a.stdout, &b.stdout), args);
        prop_assert!(a.stderr == b.stderr, "stderr differs at {}: qas_sim {:?}", first_diff(&a.stderr, &b.stderr), args);
        let err = String::from_utf8(a.stderr).expect("utf-8 stderr");
        match replay(&c) {
            Err(e) => {
                prop_assert!(!a.status.success(), "the replay rejects the load, the CLI ran: {e}");
                prop_assert!(err.contains(&e), "rejection {e:?} not in the CLI stderr {err:?}");
            }
            Ok((m, comp)) => {
                prop_assert!(a.status.success(), "qas_sim {:?} failed: {}", args, err);
                let hash = with_prefix(&err, "HASH\t");
                prop_assert_eq!(hash, vec![format!("HASH\t{:016x}", m.hash)], "state hash: qas_sim {:?}", args);
                prop_assert_eq!(with_prefix(&err, "COMP\t"), comp, "COMP rows: qas_sim {:?}", args);
                prop_assert_eq!(with_prefix(&err, "CE\t"), m.ce, "CE lines: qas_sim {:?}", args);
                prop_assert_eq!(with_prefix(&err, "LG\t"), m.lg, "LG lines: qas_sim {:?}", args);
                prop_assert_eq!(with_prefix(&err, "[tickle]"), m.rejected, "rejections: qas_sim {:?}", args);
            }
        }
    }
}

/// The generator reaches both halves: atom_builder with the layer on at
/// load, and another scene whose op script switches it on mid-run, and each
/// case's commands stay inside the run.
#[test]
fn cases_cover_the_builder_and_a_mid_run_switch() {
    // 128 frames: a frame draw f maps to f / 8; atom draw a to a · 7 / 1024 on atom_builder's 7 atoms.
    let mk = |other, ops: Vec<(u64, u64, u8)>| Raw { other, scene: 3, preset: None, seed: None, off: Some(640), ops,
                                                      on: 512, frames: 128 };
    let b = build(&mk(false, vec![(320, 147, 2), (80, 0, 4)]));
    assert_eq!((b.scene, b.frames), (BUILDER, 128));
    assert_eq!(b.cmds, vec![(5, Cmd::Layer(true)), (10, Cmd::Tickle { slot: 0, op: Op::AddN }),
                            (40, Cmd::Tickle { slot: 1, op: Op::AddP }), (80, Cmd::Layer(false))]);
    assert_eq!((scaled(0, 7), scaled(SCALE - 1, 7), scaled(u64::MAX, 7)), (0, 6, 6));
    let o = build(&mk(true, vec![(400, 0, 0)]));
    assert_ne!(o.scene, BUILDER);
    assert!(o.cmds.iter().all(|t| t.0 < o.frames));
    assert_eq!(o.cmds[0].1, Cmd::Layer(true));
    let (m, _) = replay(&o).unwrap();
    assert!(m.rejected.iter().all(|l| !l.ends_with("layerOff")), "{:?}", m.rejected);
    assert!(build(&mk(true, vec![])).cmds.is_empty());
}

/// The generator is not degenerate: over 64 deterministic draws, both
/// halves apply ops (Composition_Events on atom_builder from its load, and on
/// another scene after its mid-run switch) and some ops are rejected.
#[test]
fn generated_cases_apply_and_reject_ops_on_both_halves() {
    use proptest::strategy::ValueTree;
    use proptest::test_runner::TestRunner;
    let mut runner = TestRunner::deterministic();
    let (mut builder, mut other, mut events, mut rejected) = (0, 0, 0, 0);
    for _ in 0..64 {
        let c = build(&raw().new_tree(&mut runner).unwrap().current());
        let Ok((m, _)) = replay(&c) else { continue };
        if !m.ce.is_empty() {
            *(if c.scene == BUILDER { &mut builder } else { &mut other }) += 1;
        }
        events += m.ce.len();
        rejected += m.rejected.len();
    }
    eprintln!("64 cases: {builder} atom_builder and {other} other cases with events, {events} events, {rejected} rejected");
    assert!(builder >= 8 && other >= 8 && rejected > 0, "{builder} / {other} / {rejected}");
}
