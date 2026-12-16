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
//!   Energy-ledger row (task 3.1), every frame's Decay_Log and the decay
//!   counters (task 3.2), every frame's Radiation_Particle buffer and the
//!   Particle_System counters (task 3.5) and the hash. A case sets a
//!   Decay_Clock factor from `SCALES` with its layer switch half the time (a
//!   Commands_File `decayScale`), so atom_builder's ³H and the nuclides the
//!   ops make decay, and spawns up to 3 Radiation_Particles (a Commands_File
//!   `particle`) of any kind, from `KES`, in the box. Half the cases also
//!   set a Cross_Section_Scale from `XS_SCALES` (a Commands_File
//!   `crossSectionScale`, task 3.23), so the neutrons are captured, and
//!   every frame's Capture_Events (the `NC` lines) and the counters are
//!   compared too; the CLI half compares the `NC` lines with the replay's.
//! * `two_cli_runs_are_byte_identical` (32 cases, binary-spawning) runs
//!   `qas_sim --atoms --events --comp --ledger --particles --state-hash
//!   --commands` twice
//!   and compares the exit status, stdout and stderr byte for byte. It also
//!   checks the CLI against the in-process replay: the state hash, the `COMP`
//!   rows, the `CE` lines (dE in the CLI's `{:e}` form), the `LG` lines, the
//!   `DE` lines (task 3.2), the `P` lines and the `[particle]` refusals (task
//!   3.5), the `BORN` lines of the atoms made from stopped protons and α
//!   particles (a `KES` thermal one stops at once; task 3.21, which also
//!   decays the free neutrons under the case's factor) and the `[tickle]`
//!   rejections. An op onto a Particle_Unbound_Nuclide is applied and broken
//!   up at its boundary (task 3.19; task 11.4 refused it with a hint), so
//!   the breakup's `DE` lines and neutrons and protons are compared with the
//!   rest. That ties the CLI half of Property 6 to the kernel.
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
use wasm_kernel::physics::composition::{snapshot_rows, Composition};
use wasm_kernel::physics::composition_api::{self as api, Cause, CompStats, Op, PendingOp};
use wasm_kernel::physics::config::PRESETS;
use wasm_kernel::physics::particles::{self as pt, Kind, Spawn};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{load_scene_by_id_seeded, SCENES};

const BIN: &str = env!("CARGO_BIN_EXE_qas_sim");
const BUILDER: &str = "atom_builder";

/// One op-script entry, by kernel slot as in the Commands_File.
#[derive(Clone, Debug, PartialEq)]
enum Cmd {
    Tickle { slot: usize, op: Op },
    Layer(bool),
    /// The Commands_File `decayScale` (task 3.2).
    DecayScale(f64),
    /// The Commands_File `particle` (task 3.5).
    Particle(Spawn),
    /// The Commands_File `crossSectionScale` (task 3.23).
    XsScale(f64),
}

/// Decay_Clock factors a case may set with its layer switch (task 3.2): off,
/// real half-lives, ³H in about 40 frames, and every radioactive atom at
/// once.
const SCALES: [f64; 4] = [0.0, 1.0, 1e22, 1e30];

/// Cross_Section_Scales a case may set with its layer switch (task 3.23):
/// off, the tabulated cross sections, a thermal neutron captured at every
/// encounter with ¹H, and any neutron at any encounter with a capturing row.
const XS_SCALES: [f64; 4] = [0.0, 1.0, 1e12, 1e20];

/// Kinetic energies (keV) a case's particle may take (task 3.5): thermal (a
/// neutron drifts 3.3 pm a frame), 1 eV, 1 keV, 100 keV and 5 MeV.
const KES: [f64; 5] = [2.53e-5, 1e-3, 1.0, 100.0, 5000.0];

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
    /// A `SCALES` index set with the layer switch on (task 3.2).
    decay: Option<u64>,
    /// (frame, kind code, x, y, direction angle, `KES` index) of each spawn (task 3.5).
    particles: Vec<(u64, u8, u64, u64, u64, u64)>,
    /// An `XS_SCALES` index set with the layer switch on (task 3.23).
    xs: Option<u64>,
}

const SCALE: u64 = 1 << 10;

/// Draw `k` in `0..SCALE` scaled to `0..n`.
fn scaled(k: u64, n: usize) -> usize { (k.min(SCALE - 1) * n as u64 / SCALE) as usize }

fn raw() -> impl Strategy<Value = Raw> {
    let k = || 0u64..SCALE;
    (any::<bool>(), k(), proptest::option::of(k()), proptest::option::of(any::<u64>()), proptest::option::of(k()),
     proptest::collection::vec((k(), k(), 0u8..6), 0..=8), k(), 1u64..=300, proptest::option::of(k()),
     proptest::collection::vec((k(), 0u8..6, k(), k(), k(), k()), 0..=3), proptest::option::of(k()))
        .prop_map(|(other, scene, preset, seed, off, ops, on, frames, decay, particles, xs)| Raw {
            other, scene, preset, seed, off, ops, on, frames, decay, particles, xs })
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
    let on = frame(r.on, first + 1);
    let mut cmds = vec![(on, Cmd::Layer(true))];
    if let Some(d) = r.decay { cmds.push((on, Cmd::DecayScale(SCALES[scaled(d, SCALES.len())]))); }
    if let Some(x) = r.xs { cmds.push((on, Cmd::XsScale(XS_SCALES[scaled(x, XS_SCALES.len())]))); }
    cmds.append(&mut ops);
    // Off at or after the first op: the ops before it apply, the later ones are rejected.
    if let Some(off) = r.off {
        cmds.push((frame(off, c.frames).max(first), Cmd::Layer(false)));
    }
    // Spawns anywhere in the box, in the x–y plane tilted up, at any frame:
    // one before the switch on or after the switch off is refused (`layerOff`).
    for &(f, kind, x, y, a, e) in &r.particles {
        let th = std::f64::consts::TAU * scaled(a, 360) as f64 / 360.0;
        let pos = [st.width_pm * scaled(x, 1000) as f64 / 1000.0, st.height_pm * scaled(y, 1000) as f64 / 1000.0, 0.0];
        let s = Spawn { kind: Kind::from_code(kind).unwrap(), pos, dir: [th.cos(), th.sin(), 0.25], ke_kev: KES[scaled(e, KES.len())] };
        cmds.push((frame(f, c.frames), Cmd::Particle(s)));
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
    /// The `DE` lines of every frame (`--events`, task 3.2) and the
    /// Decay_Log bits.
    de: Vec<String>,
    decay_bits: Vec<Vec<u64>>,
    decay_stats: decay::DecayStats,
    /// The `P` lines of every frame (`--particles`, task 3.5), the
    /// `[particle]` refusals and the counters.
    p: Vec<String>,
    particle_rejected: Vec<String>,
    particle_stats: pt::ParticleStats,
    /// The `BORN` lines after the run (`--particles`, task 3.21): the atoms
    /// made from stopped protons and α particles.
    born: Vec<String>,
    /// The `IX` lines of every frame (`--events`, task 3.9) and the counters.
    ix: Vec<String>,
    interact_stats: wasm_kernel::physics::interact::InteractStats,
    /// The `NC` lines of every frame (`--events`, task 3.23) and the counters.
    nc: Vec<String>,
    capture_stats: wasm_kernel::physics::capture::CaptureStats,
    /// The `TV` and `PR` lines of every frame (`--tracks`, task 3.27) and the counters.
    tv: Vec<String>,
    pr: Vec<String>,
    track_stats: wasm_kernel::physics::tracks::TrackStats,
    /// The `PB` lines of every frame (`--births`, task 13.1).
    pb: Vec<String>,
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
        let cause = Cause::from_code(e[api::CE_CAUSE] as u8).map_or("?", |c| c.name());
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

/// The CLI's `DE` lines of the last frame (`output.rs::decay_line`, task 3.2).
fn de_lines(st: &State) -> Vec<String> {
    use decay::*;
    decay::events(st).chunks_exact(DECAY_EVENT_STRIDE).map(|e| {
        let int = |k: usize| e[k] as i64;
        let mode = wasm_kernel::physics::decay_modes::Mode::from_code(e[DE_MODE] as u8).map_or("?", |m| m.name());
        format!("DE\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{mode}\t{:e}\t{:e}\t{}\t{}\t{}\t{:e}\t{:e}\t{:e}\t{}", int(DE_FRAME),
                int(DE_SUB), int(DE_SLOT), int(DE_Z0), int(DE_N0), int(DE_Z1), int(DE_N1), int(DE_PARENT),
                int(DE_DAUGHTER), e[DE_Q_KEV], e[DE_LEVEL_KEV], int(DE_FLAGS), int(DE_N_PARTICLES),
                int(DE_FIRST_PARTICLE), e[DE_NU_KEV], e[DE_RECOIL_KEV], e[DE_MEDIUM_KEV], int(DE_PARENT_PARTICLE))
    }).collect()
}

/// The CLI's `IX` lines of the last frame (`output.rs::interact_line`, task 3.9).
fn ix_lines(st: &State) -> Vec<String> {
    use wasm_kernel::physics::interact::*;
    events(st).chunks_exact(IX_STRIDE).map(|e| {
        let int = |k: usize| e[k] as i64;
        let ty = Ix::from_code(e[IX_TYPE] as u8).map_or("?", Ix::name);
        format!("IX\t{}\t{ty}\t{}\t{}\t{}\t{}\t{}\t{:e}\t{:e}\t{:e}\t{}\t{:e}\t{:e}\t{:e}\t{}", int(IX_FRAME), int(IX_PARTICLE),
                int(IX_KIND), int(IX_SLOT), int(IX_Z), int(IX_Q0), e[IX_B_PM], e[IX_DEPOSIT_KEV], e[IX_BIND_KEV],
                int(IX_SECONDARY), e[IX_SECONDARY_KEV], e[IX_RECOIL_KEV], e[IX_MEDIUM_KEV], int(IX_FLAGS))
    }).collect()
}

/// The CLI's `NC` lines of the last frame (`output.rs::capture_line`, task 3.23).
fn nc_lines(st: &State) -> Vec<String> {
    use wasm_kernel::physics::capture::*;
    events(st).chunks_exact(CX_STRIDE).map(|e| {
        let int = |k: usize| e[k] as i64;
        let kind = Kind::from_code(e[CX_KIND] as u8).map_or("?", Kind::name);
        let mut s = format!("NC\t{}\t{}\t{kind}", int(CX_FRAME), int(CX_PARTICLE));
        for k in [CX_SLOT, CX_Z0, CX_N0, CX_Z1, CX_N1] { s += &format!("\t{}", int(k)); }
        for k in CX_B_PM..=CX_E_STAR_KEV { s += &format!("\t{:e}", e[k]); }
        s += &format!("\t{}\t{}", int(CX_N_GAMMA), int(CX_FIRST_PHOTON));
        for k in CX_E_GAMMA..=CX_MEDIUM_KEV { s += &format!("\t{:e}", e[k]); }
        s + &format!("\t{}", int(CX_FLAGS))
    }).collect()
}

/// The CLI's `TV` and `PR` lines of the last frame (`output.rs::print_tracks`, task 3.27).
fn track_lines(st: &State) -> (Vec<String>, Vec<String>) {
    use wasm_kernel::physics::tracks::{rays, verts, RAY_STRIDE, TRACK_STRIDE};
    let f = st.frame_count;
    (verts(st).chunks_exact(TRACK_STRIDE)
        .map(|v| format!("TV\t{f}\t{}\t{:e}\t{:e}\t{:e}\t{:e}\t{}", v[0] as u64, v[1], v[2], v[3], v[4], v[5] as u64)).collect(),
     rays(st).chunks_exact(RAY_STRIDE)
        .map(|r| format!("PR\t{f}\t{:e}\t{:e}\t{:e}\t{:e}\t{:e}\t{:e}\t{:e}\t{}", r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7] as u64))
        .collect())
}

/// The CLI's `PB` lines of the last frame (`output.rs::print_births`, task 13.1).
fn pb_lines(st: &State) -> Vec<String> {
    use wasm_kernel::physics::tracks::{births, BIRTH_STRIDE};
    births(st).chunks_exact(BIRTH_STRIDE).map(|b| {
        let kind = Kind::from_code(b[1] as u8).map_or("?", Kind::name);
        format!("PB\t{}\t{}\t{kind}\t{:e}\t{:e}\t{:e}\t{:e}", st.frame_count, b[0] as u64, b[2], b[3], b[4], b[5])
    }).collect()
}

/// The CLI's `P` lines of the last frame (`output.rs::print_particles`, task 3.5).
fn p_lines(st: &State) -> Vec<String> {
    (0..st.particles.n).map(|i| {
        let r = st.particles.record(i);
        let kind = Kind::from_code(r[1] as u8).map_or("?", Kind::name);
        format!("P\t{}\t{}\t{kind}\t{:e}\t{:e}\t{:e}\t{:e}", st.frame_count, r[0] as u64, r[2], r[3], r[4], r[5])
    }).collect()
}

/// The CLI's `COMP` lines (`output.rs::print_comp`).
fn comp_lines(st: &State) -> Vec<String> {
    st.slots.iter().zip(snapshot_rows(st).chunks_exact(5))
        .map(|(i, r)| format!("COMP\t{i}\t{}\t{}\t{}\t{}\t{}", r[0], r[1], r[2], r[3], r[4])).collect()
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
    let (mut de, mut decay_bits) = (Vec::new(), Vec::new());
    let (mut p, mut particle_rejected, mut ix, mut nc) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
    let (mut tv, mut pr, mut pb) = (Vec::new(), Vec::new(), Vec::new());
    let mut next = 0;
    for k in 0..c.frames {
        while let Some((_, cmd)) = c.cmds.get(next).filter(|t| t.0 <= k) {
            match *cmd {
                Cmd::Tickle { slot, op } => {
                    if let Err(e) = api::tickle(&mut st, slot, op) {
                        rejected.push(format!("[tickle] frame {} slot {slot} {}: {}", st.frame_count, op.name(), e.name()));
                    }
                }
                Cmd::Layer(on) => api::set_layer(&mut st, on),
                Cmd::DecayScale(s) => { decay::set_scale(&mut st, s); }
                Cmd::XsScale(k) => { wasm_kernel::physics::capture::set_scale(&mut st, k); }
                Cmd::Particle(s) => {
                    if let Err(e) = pt::inject(&mut st, &s) {
                        particle_rejected.push(format!("[particle] frame {} {}: {}", st.frame_count, s.kind.name(), e.name()));
                    }
                }
            }
            next += 1;
        }
        step_frame_inner(&mut st);
        ce.extend(ce_lines(&st));
        events_bits.push(bits(api::events(&st)));
        lg.extend(lg_line(&st));
        de.extend(de_lines(&st));
        decay_bits.push(bits(decay::events(&st)));
        p.extend(p_lines(&st));
        ix.extend(ix_lines(&st));
        nc.extend(nc_lines(&st));
        let (v, r) = track_lines(&st);
        tv.extend(v);
        pr.extend(r);
        pb.extend(pb_lines(&st));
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
        de,
        decay_bits,
        decay_stats: st.decay_stats,
        p,
        particle_rejected,
        particle_stats: st.particles.stats,
        ix,
        interact_stats: st.interact.stats,
        nc,
        capture_stats: st.capture.stats,
        tv,
        pr,
        track_stats: st.tracks.stats,
        pb,
        born: atom_add::born_rows(&st).chunks_exact(2).map(|r| format!("BORN\t{}\t{}", r[0] as u64, r[1] as u64)).collect(),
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
        Cmd::DecayScale(s) => format!(r#"{{"atFrame":{f},"type":"decayScale","scale":{s:e}}}"#),
        Cmd::XsScale(k) => format!(r#"{{"atFrame":{f},"type":"crossSectionScale","scale":{k:e}}}"#),
        Cmd::Particle(s) => format!(r#"{{"atFrame":{f},"type":"particle","kind":"{}","x":{:e},"y":{:e},"z":{:e},"dx":{:e},"dy":{:e},"dz":{:e},"ke":{:e}}}"#,
                                    s.kind.name(), s.pos[0], s.pos[1], s.pos[2], s.dir[0], s.dir[1], s.dir[2], s.ke_kev),
    };
    format!("[{}]", c.cmds.iter().map(entry).collect::<Vec<_>>().join(","))
}

/// The argv of the case, with the Commands_File at `file`.
fn argv(c: &Case, file: &str) -> Vec<String> {
    let mut a: Vec<String> = [c.scene, &c.frames.to_string(), "--atoms", "--events", "--comp", "--ledger", "--particles",
                              "--tracks", "--births", "--state-hash", "--no-timing"]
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
                                     ("events", a.events_bits == b.events_bits), ("rejections", a.rejected == b.rejected),
                                     ("Decay_Log", a.decay_bits == b.decay_bits), ("particles", a.p == b.p),
                                     ("captures", a.nc == b.nc), ("track vertices", a.tv == b.tv),
                                     ("Photon_Rays", a.pr == b.pr), ("Particle_Births", a.pb == b.pb)] {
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
                prop_assert_eq!(with_prefix(&err, "DE\t"), m.de, "DE lines: qas_sim {:?}", args);
                prop_assert_eq!(with_prefix(&err, "[tickle]"), m.rejected, "rejections: qas_sim {:?}", args);
                prop_assert_eq!(with_prefix(&err, "P\t"), m.p, "P lines: qas_sim {:?}", args);
                prop_assert_eq!(with_prefix(&err, "[particle]"), m.particle_rejected, "[particle] lines: qas_sim {:?}", args);
                prop_assert_eq!(with_prefix(&err, "BORN\t"), m.born, "BORN lines: qas_sim {:?}", args);
                prop_assert_eq!(with_prefix(&err, "IX\t"), m.ix, "IX lines: qas_sim {:?}", args);
                prop_assert_eq!(with_prefix(&err, "NC\t"), m.nc, "NC lines: qas_sim {:?}", args);
                prop_assert_eq!(with_prefix(&err, "TV\t"), m.tv, "TV lines: qas_sim {:?}", args);
                prop_assert_eq!(with_prefix(&err, "PR\t"), m.pr, "PR lines: qas_sim {:?}", args);
                prop_assert_eq!(with_prefix(&err, "PB\t"), m.pb, "PB lines: qas_sim {:?}", args);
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
                                                      on: 512, frames: 128, decay: None, particles: vec![], xs: None };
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
    let (mut builder, mut other, mut events, mut rejected, mut decays) = (0, 0, 0, 0, 0);
    let (mut spawned, mut p_lines, mut born, mut free, mut breakups, mut captures) = (0, 0, 0, 0, 0, 0);
    for _ in 0..64 {
        let c = build(&raw().new_tree(&mut runner).unwrap().current());
        let Ok((m, _)) = replay(&c) else { continue };
        if !m.ce.is_empty() {
            *(if c.scene == BUILDER { &mut builder } else { &mut other }) += 1;
        }
        events += m.ce.len();
        rejected += m.rejected.len();
        decays += m.de.len();
        spawned += m.particle_stats.spawned;
        p_lines += m.p.len();
        born += m.particle_stats.settled;
        free += m.decay_stats.free;
        breakups += m.decay_stats.breakup;
        captures += m.capture_stats.captured;
    }
    eprintln!("64 cases: {builder} atom_builder and {other} other cases with events, {events} events, {rejected} rejected, \
               {decays} Decay_Events ({free} free neutrons, {breakups} breakup steps), {spawned} particles spawned, \
               {p_lines} P lines, {born} atoms born, {captures} neutron captures");
    assert!(builder >= 8 && other >= 8 && rejected > 0 && decays > 0, "{builder} / {other} / {rejected} / {decays}");
    assert!(breakups > 0, "the generated ops make unbound nuclei (task 3.19)");
    assert!(spawned > 0 && p_lines > 0, "{spawned} particles, {p_lines} P lines");
}

/// Task 3.23: a capture case through the binary and the replay. A thermal
/// neutron at frame 0 meets atom_builder's lone ¹H 1.5 pm along its track at
/// k = 10¹²: ¹H(n,γ)²H. Task 3.24 adds a 20 MeV proton along +z through the
/// Cl⁻, above its 4.78 MeV Coulomb_Barrier: ³⁵Cl⁻ + p → ³⁶Ar. Both CLI runs
/// are byte-identical and their `NC`, `CE`, `P` and `LG` lines and hash
/// equal the replay's.
#[test]
fn a_capture_case_matches_the_cli() {
    let n = Spawn { kind: Kind::Neutron, pos: [999.8, 377.2, -0.4], dir: [1.0, 0.0, 0.0], ke_kev: 2.53e-5 };
    let p = Spawn { kind: Kind::Proton, pos: [838.08, 780.0, -150.0], dir: [0.0, 0.0, 1.0], ke_kev: 2e4 };
    let c = Case { scene: BUILDER, preset: None, seed: None, frames: 12,
                   cmds: vec![(0, Cmd::XsScale(1e12)), (0, Cmd::Particle(n)), (0, Cmd::Particle(p))] };
    let (args, a, b) = cli_twice(&c);
    assert!(a.status.success() && a.stdout == b.stdout && a.stderr == b.stderr, "qas_sim {args:?}");
    let err = String::from_utf8(a.stderr).unwrap();
    let (m, _) = replay(&c).unwrap();
    assert_eq!(m.nc.len(), 2, "two captures: {:?}", m.nc);
    assert!(m.nc[0].starts_with("NC\t0\t0\tneutron\t2\t1\t0\t1\t1\t"), "{}", m.nc[0]);
    assert!(m.nc[1].starts_with("NC\t0\t1\tproton\t6\t17\t18\t18\t18\t"), "{}", m.nc[1]);
    assert_eq!((m.capture_stats.captured, m.capture_stats.protons), (2, 1));
    for (p, want) in [("NC\t", &m.nc), ("CE\t", &m.ce), ("P\t", &m.p), ("LG\t", &m.lg), ("TV\t", &m.tv), ("PR\t", &m.pr),
                      ("PB\t", &m.pb)] {
        assert_eq!(&with_prefix(&err, p), want, "{p} lines");
    }
    // Task 13.1: the two spawns at frame 0 are frame 1's first births, and
    // each capture's γ ray is born too.
    assert!(m.pb.len() >= 4 && m.pb[0].starts_with("PB\t1\t0\tneutron\t") && m.pb[1].starts_with("PB\t1\t1\tproton\t"),
            "{:?}", m.pb);
    assert_eq!(with_prefix(&err, "HASH\t"), vec![format!("HASH\t{:016x}", m.hash)]);
    assert!(m.ce.iter().any(|l| l.contains("\tnucleonCapture\t")), "{:?}", m.ce);
}
