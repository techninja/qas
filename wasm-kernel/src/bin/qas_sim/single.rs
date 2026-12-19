//! The `qas_sim` single run as a function of its parameters.
//!
//! `run_single` builds a fresh `State` from a `RunParams`, runs it, and writes
//! everything a single run prints to the given sinks. It touches no global
//! mutable state, so a Matrix_Cell can call it on any Rayon thread with
//! `Vec<u8>` sinks and get the same bytes as the command line (Req 22.16).

use super::{commands, load_legacy_scene, molecules, output, LegacyScene, SpikeDetector};
use std::collections::BTreeMap;
use std::io::{self, Write};
use std::time::Instant;
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{find_scene, load_scene_by_id_seeded, SceneDef};

/// What a single run prints besides the frame table.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct OutputFlags {
    pub csv:        bool,
    pub atoms:      bool,
    pub bo:         bool,
    pub reaction:   bool,
    pub bonds:      bool,
    /// `--molecules`: final-state formula line (stderr).
    pub molecules:  bool,
    /// `--events`: `EV` stderr lines.
    pub events:     bool,
    /// `--comp`: final `COMP` stderr lines (`output::print_comp`).
    pub comp:       bool,
    /// `--ledger`: per-frame `LG` stderr lines while the Subatomic_Layer is
    /// on (`output::print_ledger`, subatomic task 3.1).
    pub ledger:     bool,
    /// `--particles`: per-frame `P` stderr lines of the live
    /// Radiation_Particles and a `[particles]` summary (subatomic task 3.5).
    pub particles:  bool,
    /// `--tracks`: per-frame `TV` and `PR` stderr lines of the track
    /// vertices and Photon_Rays and a `[tracks]` summary (subatomic task 3.27).
    pub tracks:     bool,
    /// `--births`: per-frame `PB` stderr lines of the Particle_Births and
    /// their counts on the `[tracks]` summary (subatomic task 13.1).
    pub births:     bool,
    /// `--photolysis`: per-frame `PH` stderr lines of the Photolysis_Record
    /// and a `[photolysis]` summary, the layer on or off (subatomic task 15.8).
    pub photolysis: bool,
    /// `--trans`: `TR` stderr lines.
    pub trans:      bool,
    pub state_hash: bool,
    /// `--obs`: Observables columns on every frame row.
    pub obs:        bool,
    pub no_timing:  bool,
}

impl OutputFlags {
    pub fn sep(&self) -> &'static str { if self.csv { "," } else { "\t" } }
}

/// Every input of one single run. `None` means "the scene's value".
#[derive(Debug, Clone)]
pub struct RunParams {
    /// Built-in scene id or legacy JSON scene path.
    pub scene:  String,
    pub preset: &'static KernelConfig,
    /// Plane_Alignment (`--align`); off unless requested (Req 15.6).
    pub align:  bool,
    /// `--subatomic`: the Subatomic_Layer on after the scene load; `false`
    /// keeps the load's `scene.subatomic || cfg.subatomic`.
    pub subatomic: bool,
    /// `--decay-scale`: the Decay_Clock factor after the load (subatomic task
    /// 3.2); `None` keeps the load's factor (1, or the scene's own from
    /// `scenes::SCENE_LAYERS`, task 3.11) and prints no `[decay]` line unless
    /// the scene has its own.
    pub decay_scale: Option<f64>,
    /// `--decay-scale <frame>:<s>` (task 3.23): applied as `decayScale`
    /// commands (`commands::add_decay_scales`); any prints the `[decay]` line.
    pub decay_at: Vec<(u64, f64)>,
    /// `--cross-section-scale`: the Cross_Section_Scale after the load (task
    /// 3.23); `None` keeps the load's 1 and prints no `[capture]` line.
    pub xs_scale: Option<f64>,
    /// `--range-scale`: the Range_Scale after the load (task 3.27); `None`
    /// keeps the load's 7.25·10⁷, or the scene's own (task 3.11).
    pub range_scale: Option<f64>,
    pub seed:   Option<u64>,
    pub bath:   Option<f64>,
    pub gamma:  Option<f64>,
    pub morse:  Option<f64>,
    /// Fire the scene ignition after this many frames of the run (`--spark-at`).
    /// Frames ≥ `frames` never fire.
    pub spark:  Option<u64>,
    /// Plain `--spark` without `--spark-at`: the original behaviour, which runs
    /// the scene's ignition frame count unprinted before the `frames` printed
    /// frames. Ignored when `spark` is set.
    pub legacy_spark: bool,
    /// Ignition uses photolysis (mode 0) with this energy per target pair.
    /// Only takes effect when an ignition fires.
    pub photon: Option<f64>,
    /// `--commands`: timestamped user commands, sorted by frame; each
    /// applies after `frame` frames, before a `spark` at the same frame.
    pub commands: Vec<commands::Timed>,
    pub frames: u64,
    pub output: OutputFlags,
}

impl RunParams {
    pub fn from_args(a: &super::args::Args) -> Self {
        RunParams {
            scene:  a.scene.clone().unwrap_or_default(),
            preset: a.kernel_config(),
            align:  a.align,
            subatomic: a.subatomic,
            decay_scale: a.decay_scale,
            decay_at: a.decay_at.clone(),
            xs_scale: a.xs_scale,
            range_scale: a.range_scale,
            seed:   a.seed,
            bath:   a.bath,
            gamma:  a.gamma,
            morse:  a.morse,
            spark:  a.spark_at,
            legacy_spark: a.spark && a.spark_at.is_none(),
            photon: a.photon,
            commands: Vec::new(),
            frames: a.frames.unwrap_or(0),
            output: OutputFlags {
                csv: a.csv, atoms: a.atoms, bo: a.bo, reaction: a.reaction, bonds: a.bonds, molecules: a.molecules,
                events: a.events, comp: a.comp, ledger: a.ledger, particles: a.particles, tracks: a.tracks,
                births: a.births, photolysis: a.photolysis, trans: a.trans,
                state_hash: a.state_hash, obs: a.obs, no_timing: a.no_timing,
            },
        }
    }
}

/// Per-frame values a Matrix_Row needs, collected without changing output.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct CellProbe {
    /// KE / KE_target per printed frame.
    pub ke_ratio: Vec<f64>,
    /// Wall-clock milliseconds per `step_frame`; empty under `--no-timing`.
    pub frame_ms: Vec<f64>,
    /// Bond events over the run by pair type `"A-B"` (symbols in alphabetical order).
    pub formed:   BTreeMap<String, u32>,
    pub broken:   BTreeMap<String, u32>,
    /// Whether an ignition fired during the run.
    pub spark_fired: bool,
    /// `state_hash` of the final state.
    pub state_hash:  u64,
    /// Observables per printed frame (`st.obs` after each step).
    pub t_k:      Vec<f64>,
    pub p_bar:    Vec<f64>,
    pub etot:     Vec<f64>,
    /// E_tot at frame 0 of the printed run (before its first step).
    pub etot0:    Option<f64>,
    /// `st.obs` overflow counter after the last frame.
    pub overflow: u64,
    /// Input: capture `traj` every this many printed frames (0 = off).
    pub traj_stride: u64,
    /// `detail: traj` frames: frame 0, then every `traj_stride` printed
    /// frames. Collected here in the CLI, outside the kernel step.
    pub traj: Vec<super::matrix::row::TrajFrame>,
    /// Charge_Model the scene ran under a Charge_Model preset (`sqe::model_used`:
    /// "qeq", "sqe", "qeq-fallback"); None without one.
    pub charge_model_used: Option<String>,
}

impl CellProbe {
    /// Borrowed view for `matrix::row::Row::from_probe`.
    #[allow(dead_code)]
    pub fn view(&self) -> super::matrix::row::ProbeView<'_> {
        super::matrix::row::ProbeView {
            ke_ratio: &self.ke_ratio, frame_ms: &self.frame_ms,
            formed: &self.formed, broken: &self.broken,
            spark_fired: self.spark_fired, state_hash: self.state_hash,
            t_k: &self.t_k, p_bar: &self.p_bar, etot: &self.etot, etot0: self.etot0,
            overflow: self.overflow, charge_model_used: self.charge_model_used.as_deref(),
        }
    }
}

/// The scene a run was loaded from.
pub enum LoadedScene {
    Builtin(&'static SceneDef),
    Legacy(LegacyScene),
}

/// Ignition event: (default frame, mode, el_a, el_b, energy_kj).
type IgnitionSpec = (u64, u8, usize, usize, f64);

impl LoadedScene {
    /// The scene's ignition, with the same defaults as the original `--spark`
    /// path: frame 10, discharge, any element, 0 kJ/mol.
    pub fn ignition(&self) -> IgnitionSpec {
        let sym = |s: &Option<String>| s.as_deref()
            .and_then(|s| output::EL_SYMS.iter().position(|&e| e == s)).unwrap_or(255);
        match self {
            LoadedScene::Legacy(sc) => {
                let mode = match sc.ignition.mode.as_deref().unwrap_or("discharge") {
                    "photon" => 0, "collision" => 2, _ => 1,
                };
                (sc.spark_frame().unwrap_or(10), mode, sym(&sc.ignition.el_a), sym(&sc.ignition.el_b),
                 sc.ignition.energy_kj.unwrap_or(0.0))
            }
            LoadedScene::Builtin(def) => def.ignition_spec(),
        }
    }
    /// Fire the ignition now. Built-in scenes go through
    /// `SceneDef::fire_ignition` (the `wasm_fire_ignition` path, so Photolysis
    /// and ThermalPulse fire as in the browser); legacy scenes call
    /// `inject_energy` with `ignition()` and the `--photon` override.
    pub fn fire(&self, st: &mut State, photon: Option<f64>) {
        match self {
            LoadedScene::Builtin(def) => def.fire_ignition(st, photon),
            LoadedScene::Legacy(_) => {
                let (_, mut mode, a, b, mut e) = self.ignition();
                if let Some(p) = photon { mode = 0; e = p; }
                inject_energy(st, mode, a, b, e);
            }
        }
    }
}

/// Fresh `State` for `p`: scene, preset, seed, then the bath, γ, and Morse
/// overrides in that order (γ's thermostat terms depend on the bath).
pub fn build_state(p: &RunParams) -> Result<(State, LoadedScene), String> {
    let mut st = State::new();
    st.cfg = p.preset; // scene loaders keep the active config
    st.align = p.align;
    let scene = if let Some(def) = find_scene(&p.scene) {
        load_scene_by_id_seeded(&mut st, &p.scene, p.seed);
        LoadedScene::Builtin(def)
    } else {
        let json = std::fs::read_to_string(&p.scene)
            .map_err(|e| format!("Cannot read {}: {e}", p.scene))?;
        let sc: LegacyScene = serde_json::from_str(&json)
            .map_err(|e| format!("JSON parse error: {e}"))?;
        load_legacy_scene(&mut st, &sc);
        LoadedScene::Legacy(sc)
    };
    if p.subatomic { st.subatomic = true; }
    if let Some(s) = p.decay_scale { decay::set_scale(&mut st, s); }
    if let Some(k) = p.xs_scale { capture::set_scale(&mut st, k); }
    if let Some(r) = p.range_scale { stopping::set_range_scale(&mut st, r); }
    // Design error table: an Ewald box that needs more than the preset's
    // kmax is a scene load error; no run starts.
    st.elec_box_check().map_err(|e| format!("scene '{}' with config '{}': {e}", p.scene, st.cfg.name))?;
    if let Some(t) = p.bath {
        let g = st.gamma;
        st.bath_temp = t;
        set_gamma(&mut st, g);
        for &i in &st.slots.clone() { st.atoms[i*ATOM_STRIDE+13] = t; }
    }
    if let Some(g) = p.gamma { set_gamma(&mut st, g); }
    if let Some(m) = p.morse { st.morse_scale = m; }
    Ok((st, scene))
}

/// FNV-1a 64 over the little-endian bytes of the active slots' positions
/// (x, y, z), then velocities (vx, vy, vz), then element ids (as u64).
pub fn state_hash(st: &State) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    let mut eat = |bytes: [u8; 8]| for b in bytes { h ^= b as u64; h = h.wrapping_mul(0x0000_0100_0000_01b3); };
    for off in [0usize, 3] {
        for &i in &st.slots {
            for d in 0..3 { eat(st.atoms[i*ATOM_STRIDE + off + d].to_le_bytes()); }
        }
    }
    for &i in &st.slots { eat((st.el_idx[i] as u64).to_le_bytes()); }
    h
}

/// `"A-B"` with the element symbols in alphabetical order.
pub fn pair_key(ei: usize, ej: usize) -> String {
    let a = output::EL_SYMS.get(ei).copied().unwrap_or("?");
    let b = output::EL_SYMS.get(ej).copied().unwrap_or("?");
    if a <= b { format!("{a}-{b}") } else { format!("{b}-{a}") }
}

fn io_err(e: io::Error) -> String { format!("write failed: {e}") }

/// Run one simulation and write its stdout and stderr to `out` and `err`.
pub fn run_single(p: &RunParams, out: &mut dyn Write, err: &mut dyn Write,
                  probe: &mut CellProbe) -> Result<(), String> {
    run_single_state(p, out, err, probe, &mut |_| {}).map(|_| ())
}

/// `run_single` that calls `on_init` with the state right after
/// `build_state` (frame 0) and returns the final state. Prints the same bytes.
pub fn run_single_state(p: &RunParams, out: &mut dyn Write, err: &mut dyn Write,
                        probe: &mut CellProbe, on_init: &mut dyn FnMut(&State))
                        -> Result<State, String> {
    let (mut st, scene) = build_state(p)?;
    on_init(&st);
    if st.cfg.charge_model != ChargeModel::None {
        probe.charge_model_used = Some(sqe::model_used(&st).to_string());
    }
    // `sqe-*` run header (design Component 9): the model used and, for a
    // scene outside HSTF, the missing elements and load-time edge pairs.
    if matches!(st.cfg.charge_model, ChargeModel::Sqe { .. }) {
        writeln!(err, "[charge_model] preset={} model={} {}", st.cfg.name, sqe::model_used(&st), sqe::fallback_detail(&st))
            .map_err(io_err)?;
    }
    // `eeqbc-*` run header: the scene's capacitance cutoff and elements.
    if matches!(st.cfg.charge_model, ChargeModel::Eeqbc { .. }) {
        writeln!(err, "[charge_model] preset={} model={} {}", st.cfg.name, sqe::model_used(&st), eeqbc::run_detail(&st))
            .map_err(io_err)?;
    }
    let default_frame = scene.ignition().0;

    if p.legacy_spark && p.spark.is_none() {
        for _ in 0..default_frame { step_frame_inner(&mut st); }
        scene.fire(&mut st, p.photon);
        probe.spark_fired = true;
        writeln!(err, "[ignition] fired at frame {default_frame}").map_err(io_err)?;
    }

    let sep = p.output.sep();
    let ke_target = R_GAS * st.bath_temp * st.n_atoms as f64;
    let initial_bonds = count_bonds(&st);
    let mut detector = SpikeDetector::new(ke_target, initial_bonds);

    output::print_frame_header(out, sep, p.output.obs).map_err(io_err)?;
    // Frame-0 Observables; recomputing forces here does not change later frames.
    refresh_obs(&mut st);
    probe.etot0 = Some(st.obs[OBS_ETOT]);
    if probe.traj_stride > 0 { probe.traj.push(molecules::traj_frame(&st, 0)); }

    let mut next_cmd = 0;
    for k in 0..p.frames {
        while let Some(c) = p.commands.get(next_cmd).filter(|c| c.frame <= k) {
            if let Some(m) = commands::apply(&mut st, &scene, &c.cmd) { writeln!(err, "{m}").map_err(io_err)?; }
            next_cmd += 1;
        }
        if p.spark == Some(k) {
            scene.fire(&mut st, p.photon);
            probe.spark_fired = true;
            writeln!(err, "[ignition] fired at frame {k}").map_err(io_err)?;
        }
        let t0 = (!p.output.no_timing).then(Instant::now);
        let n_ev = step_frame_inner(&mut st);
        if let Some(t0) = t0 { probe.frame_ms.push(t0.elapsed().as_secs_f64() * 1e3); }

        let ke    = total_ke(&st);
        let ratio = if ke_target > 0.0 { ke / ke_target } else { 0.0 };
        let bonds = count_bonds(&st);
        let z     = mean_z(&st);
        let z_max = max_z(&st);
        let spike = detector.feed(st.frame_count, ke, bonds);
        let ev_log = output::event_log(&st);
        probe.ke_ratio.push(ratio);
        probe.t_k.push(st.obs[OBS_T]);
        probe.p_bar.push(st.obs[OBS_P]);
        probe.etot.push(st.obs[OBS_ETOT]);
        if probe.traj_stride > 0 && (k + 1) % probe.traj_stride == 0 {
            probe.traj.push(molecules::traj_frame(&st, k + 1));
        }
        // Same reporter events as the `events` column and `--events` lines.
        for (i, j, formed) in output::frame_events(&st) {
            let key = pair_key(st.el_idx[i], st.el_idx[j]);
            let map = if formed { &mut probe.formed } else { &mut probe.broken };
            *map.entry(key).or_insert(0) += 1;
        }

        output::print_frame_row(out, sep, st.frame_count, ke, ke_target, ratio, bonds, z, z_max,
                                spike, n_ev, &ev_log,
                                &if p.output.obs { output::obs_cols(sep, &st) } else { String::new() })
            .map_err(io_err)?;
        if p.output.atoms { output::print_atoms(err, &st).map_err(io_err)?; }
        if p.output.bo    { output::print_bo(err, &st).map_err(io_err)?; }
        if p.output.events { output::print_events(err, &st).map_err(io_err)?; }
        if p.output.ledger { output::print_ledger(err, &st).map_err(io_err)?; }
        if p.output.particles { output::print_particles(err, &st).map_err(io_err)?; }
        if p.output.tracks { output::print_tracks(err, &st).map_err(io_err)?; }
        if p.output.births { output::print_births(err, &st).map_err(io_err)?; }
        if p.output.photolysis { output::print_photolysis(err, &st).map_err(io_err)?; }
        if p.output.trans  { output::print_transitions(err, &st).map_err(io_err)?; }
    }

    let final_bonds    = count_bonds(&st);
    let final_ke_ratio = total_ke(&st) / ke_target;
    output::print_summary(err, &st, &detector, initial_bonds, final_bonds, final_ke_ratio)
        .map_err(io_err)?;
    if p.output.reaction { output::print_reaction_summary(err, &st).map_err(io_err)?; }
    if p.output.bonds    { output::print_bond_summary(err, &st).map_err(io_err)?; }
    if p.output.molecules { output::print_molecules(err, &st).map_err(io_err)?; }
    if p.output.comp      { output::print_comp(err, &st).map_err(io_err)?; }
    // `--decay-scale` (task 3.2, Req 9.4): the Decay_Clock factor next to the
    // run's decay count; also for a scene that sets its own factor at load
    // (task 3.11, `scenes::SCENE_LAYERS`). Otherwise nothing is printed.
    let own_clock = wasm_kernel::scenes::scene_layer(&p.scene).is_some();
    if p.decay_scale.is_some() || !p.decay_at.is_empty() || own_clock {
        let d = st.decay_stats;
        writeln!(err, "[decay] decay_scale={:e} decays={} log_overflow={} void_ec={}", st.decay_scale, d.steps,
                 d.overflow, d.void_ec).map_err(io_err)?;
    }
    // `--cross-section-scale` (task 3.23, Req 31.7): the Cross_Section_Scale
    // next to the run's capture counts; also for a scene that sets its own
    // (task 3.33, `SCENE_LAYERS`). Otherwise nothing is printed.
    let own_xs = wasm_kernel::scenes::scene_layer(&p.scene).is_some_and(|l| l.xs_scale.is_some());
    if p.xs_scale.is_some() || own_xs { writeln!(err, "{}", output::capture_summary(&st)).map_err(io_err)?; }
    // `--tracks` (task 3.27): the track counters and the Range_Scale; with
    // `--births` (task 13.1) the Particle_Birth counts too.
    if p.output.tracks || p.output.births {
        writeln!(err, "{}", output::track_summary(&st, p.output.births)).map_err(io_err)?;
    }
    // `--photolysis` (task 15.8): the Photolysis_Record's counters.
    if p.output.photolysis { writeln!(err, "{}", output::photolysis_summary(&st)).map_err(io_err)?; }
    // `--particles` (task 3.5): the Particle_System counters after the run.
    if p.output.particles {
        writeln!(err, "{}", output::particle_summary(&st)).map_err(io_err)?;
        writeln!(err, "{}", output::interact_summary(&st)).map_err(io_err)?;
        output::print_born(err, &st).map_err(io_err)?;
    }

    if matches!(st.cfg.charge_model, ChargeModel::Sqe { .. }) {
        let q = st.qeq;
        writeln!(err, "[charge_model] solves={} fails={} iters_mean={:.2} iters_max={} edges_last={} uncovered_edges={}",
                 q.solves, q.fails, q.iters_total as f64 / q.solves.max(1) as f64, q.iters_max, q.edges_last,
                 q.uncovered_edges).map_err(io_err)?;
    }
    if matches!(st.cfg.charge_model, ChargeModel::Eeqbc { .. }) {
        let q = st.qeq;
        let qmax = st.slots.iter().map(|&i| st.atoms[i * ATOM_STRIDE + 10].abs()).fold(0.0f64, f64::max);
        writeln!(err, "[charge_model] solves={} fails={} iters_mean={:.2} iters_max={} adj_solves={} adj_fails={} \
                       adj_iters_mean={:.2} adj_iters_max={} max_abs_q_final={:.4}",
                 q.solves, q.fails, q.iters_total as f64 / q.solves.max(1) as f64, q.iters_max, q.adj_solves, q.adj_fails,
                 q.adj_iters_total as f64 / q.adj_solves.max(1) as f64, q.adj_iters_max, qmax).map_err(io_err)?;
    }
    probe.state_hash = state_hash(&st);
    probe.overflow = st.overflow;
    if st.overflow > 0 {
        writeln!(err, "[warn] buffer overflow: {} entries dropped (events, transitions, or pairs)", st.overflow)
            .map_err(io_err)?;
    }
    if p.output.state_hash {
        writeln!(err, "HASH\t{:016x}", probe.state_hash).map_err(io_err)?;
    }
    Ok(st)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn params(scene: &str, frames: u64) -> RunParams {
        let argv = [scene, &frames.to_string()];
        RunParams::from_args(&super::super::args::parse(&argv).unwrap())
    }

    fn run(p: &RunParams) -> (String, String, CellProbe) {
        let (mut o, mut e, mut probe) = (Vec::new(), Vec::new(), CellProbe::default());
        run_single(p, &mut o, &mut e, &mut probe).unwrap();
        (String::from_utf8(o).unwrap(), String::from_utf8(e).unwrap(), probe)
    }

    /// Task 5.31 (G39, G27): `hb-intermol` damps intermolecular H···O out of
    /// the overcoordination sum, which G27's linear onset uses to stop H₃O.
    /// On the T24 `knallgas` runs (spark at frame 10, catalog seed +0..+11),
    /// the H₃O + H₃O₂ count summed over the snapshots of the T24 window end
    /// (frames 2510..=3010, every 50) is within one persistent molecule of
    /// `baseline-pre-hb` (the `baseline` before the 5.31 fold) and below a
    /// third of `diag-g36-no-oclin` (no G27 term, the sink G27 closed).
    /// Recorded: 29 / 34 / 152.
    #[test]
    fn hb_intermol_does_not_bring_back_the_knallgas_h3o_sink() {
        let def = wasm_kernel::scenes::SCENES.iter().find(|d| d.id == "knallgas").unwrap();
        let s0 = wasm_kernel::scenes::layout_seed(def).unwrap_or(0);
        // (H₃O + H₃O₂ over the snapshots, H₂O at frame 3010) of one run.
        let sink = |cfg: &str, k: u64| -> (u32, u32) {
            let seed = s0.wrapping_add(k).to_string();
            let argv = ["knallgas", "2510", "--spark-at", "10", "--seed", &seed, "--config", cfg];
            let mut p = RunParams::from_args(&super::super::args::parse(&argv).unwrap());
            p.output.no_timing = true;
            let (mut o, mut e, mut probe) = (Vec::new(), Vec::new(), CellProbe::default());
            let mut st = run_single_state(&p, &mut o, &mut e, &mut probe, &mut |_| {}).unwrap();
            let count = |st: &State| {
                let f = molecules::formulas(st);
                ["H3O", "H3O2"].iter().map(|k| f.get(*k).copied().unwrap_or(0)).sum::<u32>()
            };
            let mut n = count(&st);
            for _ in 0..10 {
                for _ in 0..50 { step_frame_inner(&mut st); }
                n += count(&st);
            }
            (n, molecules::formulas(&st).get("H2O").copied().unwrap_or(0))
        };
        let mut tot = [0u32; 3];
        for k in 0..12 {
            let r = ["baseline-pre-hb", "hb-intermol", "diag-g36-no-oclin"].map(|c| sink(c, k));
            eprintln!("knallgas seed +{k}: H3O+H3O2 snapshots pre-hb {} hb-intermol {} no-oclin {}; \
                       H2O {} / {} / {}", r[0].0, r[1].0, r[2].0, r[0].1, r[1].1, r[2].1);
            for c in 0..3 { tot[c] += r[c].0; }
        }
        eprintln!("totals: pre-hb {} hb-intermol {} no-oclin {}", tot[0], tot[1], tot[2]);
        // One H₃O that lives through the window counts 11, and which seeds
        // grow one is chaotic, so the margin is one such molecule; the sink
        // itself (no G27 term) is several times larger.
        assert!(tot[1] <= tot[0] + 11, "H3O sink under hb-intermol: {} vs baseline-pre-hb {}", tot[1], tot[0]);
        assert!(3 * tot[1] < tot[2], "hb-intermol {} near the no-oclin sink {}", tot[1], tot[2]);
        assert!(tot[2] > tot[0] + 11, "reference: no-oclin {} should show the sink (baseline-pre-hb {})", tot[2], tot[0]);
    }

    #[test]
    fn repeat_runs_and_threads_give_identical_bytes() {
        let mut p = params("knallgas", 30);
        p.output.no_timing = true;
        p.output.atoms = true;
        let a = run(&p);
        let b = std::thread::spawn({ let p = p.clone(); move || run(&p) }).join().unwrap();
        assert_eq!(a, b);
        assert!(a.2.frame_ms.is_empty());
        assert_eq!(a.2.ke_ratio.len(), 30);
        assert_eq!(a.0.lines().count(), 31);
    }

    #[test]
    fn probe_matches_printed_ratio_and_events() {
        let mut p = params("knallgas", 40);
        p.spark = Some(5);
        let (out, _, probe) = run(&p);
        assert!(probe.spark_fired);
        assert_eq!(probe.frame_ms.len(), 40);
        let (mut formed, mut broken) = (0u32, 0u32);
        for (row, r) in out.lines().skip(1).zip(&probe.ke_ratio) {
            let cols: Vec<&str> = row.split('\t').collect();
            assert_eq!(cols[3], format!("{r:.3}"));
            formed += cols[9].matches("FORMED").count() as u32;
            broken += cols[9].matches("BROKEN").count() as u32;
        }
        assert_eq!(probe.formed.values().sum::<u32>(), formed);
        assert_eq!(probe.broken.values().sum::<u32>(), broken);
        assert!(probe.formed.keys().chain(probe.broken.keys()).all(|k| {
            let (a, b) = k.split_once('-').unwrap(); a <= b
        }));
    }

    #[test]
    fn events_and_trans_lines_match_reporter() {
        let mut p = params("knallgas", 40);
        p.spark = Some(5);
        p.output.no_timing = true;
        let (out0, err0, probe0) = run(&p);
        p.output.events = true;
        p.output.trans = true;
        let (out, err, probe) = run(&p);
        assert_eq!((out0, probe0), (out, probe.clone()), "stdout and probe unchanged by the flags");
        let ev: Vec<Vec<&str>> = err.lines().filter(|l| l.starts_with("EV\t"))
            .map(|l| l.split('\t').collect()).collect();
        assert!(!err0.contains("EV\t") && !err0.contains("TR\t"));
        let formed = ev.iter().filter(|c| c[4] == "FORMED").count() as u32;
        let broken = ev.iter().filter(|c| c[4] == "BROKEN").count() as u32;
        assert_eq!(formed, probe.formed.values().sum::<u32>());
        assert_eq!(broken, probe.broken.values().sum::<u32>());
        let cfg = p.preset;
        let mut n_tr = 0;
        for l in err.lines().filter(|l| l.starts_with("TR\t")) {
            let c: Vec<&str> = l.split('\t').collect();
            assert_eq!(c.len(), 5, "{l}");
            let bo: f64 = c[4].parse().unwrap();
            assert!(bo >= cfg.report_off - 5e-5 && bo <= cfg.report_on + 5e-5, "{l}");
            n_tr += 1;
        }
        assert!(n_tr > 0, "knallgas has in-between pairs after ignition");
    }

    #[test]
    fn obs_appends_columns_and_fills_probe() {
        let mut p = params("water_cluster", 20);
        p.output.no_timing = true;
        let (out0, _, probe0) = run(&p);
        p.output.obs = true;
        let (out, _, probe) = run(&p);
        assert_eq!(probe0, probe, "probe does not depend on --obs");
        let extra = ["T_K", "P_bar", "ke_kj", "pe_kj", "etot_kj", "n_trans"];
        for (a, b) in out0.lines().zip(out.lines()) {
            let (a, b): (Vec<&str>, Vec<&str>) = (a.split('\t').collect(), b.split('\t').collect());
            assert_eq!(&b[..a.len()], &a[..], "existing columns unchanged");
            assert_eq!(b.len(), a.len() + extra.len());
        }
        assert_eq!(&out.lines().next().unwrap().split('\t').collect::<Vec<_>>()[10..], &extra);
        assert_eq!(probe.t_k.len(), 20);
        assert!(probe.t_k.iter().all(|t| *t > 0.0) && probe.p_bar.iter().all(|x| x.is_finite()));
        assert!(probe.etot0.unwrap().is_finite() && probe.overflow == 0);
    }
    #[test]
    fn spark_at_past_end_never_fires_and_state_hash_line() {
        let mut p = params("knallgas", 10);
        p.spark = Some(10);
        p.output.state_hash = true;
        let (_, err, probe) = run(&p);
        assert!(!probe.spark_fired);
        assert!(!err.contains("[ignition]"));
        let last = err.lines().last().unwrap();
        assert_eq!(last, format!("HASH\t{:016x}", probe.state_hash));
        // Without the flag nothing is printed, but the probe still has the hash.
        p.output.state_hash = false;
        let (_, err2, probe2) = run(&p);
        assert!(!err2.contains("HASH"));
        assert_eq!(probe2.state_hash, probe.state_hash);
    }

    #[test]
    fn morse_and_photon_change_the_state() {
        let base = params("knallgas", 20);
        let h0 = run(&base).2.state_hash;
        let mut m = base.clone(); m.morse = Some(2.0);
        assert_ne!(run(&m).2.state_hash, h0);
        let mut s = base.clone(); s.spark = Some(3);
        let mut ph = s.clone(); ph.photon = Some(50.0);
        assert_ne!(run(&s).2.state_hash, run(&ph).2.state_hash);
        // Photon alone fires nothing.
        let mut only = base.clone(); only.photon = Some(50.0);
        assert_eq!(run(&only).2.state_hash, h0);
    }

    /// subatomic-expansion task 1.1: `--subatomic` turns the Subatomic_Layer
    /// on after the load, and with `subatomic_frame` still empty the run
    /// prints the same bytes and ends in the same state hash as without it.
    /// Since task 1.6 the `--atoms` lines carry the Atom_Composition columns
    /// while the layer is on: each `A` line is the layer-off line plus them.
    #[test]
    fn subatomic_flag_sets_the_layer_and_keeps_the_run() {
        for (scene, frames, spark) in [("knallgas", 40, Some(5)), ("knallgas_3d_ign", 30, Some(10))] {
            let mut p = params(scene, frames);
            p.spark = spark;
            p.output.no_timing = true;
            p.output.atoms = true;
            p.output.state_hash = true;
            let on_of = |p: &RunParams| {
                let (mut o, mut e, mut probe, mut on) = (Vec::new(), Vec::new(), CellProbe::default(), None);
                let st = run_single_state(p, &mut o, &mut e, &mut probe, &mut |st| on = Some(st.subatomic)).unwrap();
                assert_eq!(on, Some(st.subatomic), "{scene}: the flag stays as loaded");
                (on.unwrap(), o, e, probe)
            };
            let off = on_of(&p);
            assert!(!p.subatomic && !off.0, "{scene}: off without --subatomic");
            let argv = [scene, &frames.to_string(), "--subatomic"];
            assert!(RunParams::from_args(&super::super::args::parse(&argv).unwrap()).subatomic);
            p.subatomic = true;
            let on = on_of(&p);
            assert!(on.0, "{scene}: --subatomic sets State.subatomic");
            assert_eq!((&off.1, &off.3), (&on.1, &on.3), "{scene}: same stdout and probe");
            let (e_off, e_on) = (String::from_utf8(off.2).unwrap(), String::from_utf8(on.2).unwrap());
            assert_eq!(e_off.lines().count(), e_on.lines().count(), "{scene}: same stderr lines");
            let mut n_atoms = 0;
            for (a, b) in e_off.lines().zip(e_on.lines()) {
                if !a.starts_with("A\t") { assert_eq!(a, b, "{scene}"); continue; }
                let extra = b.strip_prefix(a).unwrap_or_else(|| panic!("{scene}: {b:?} does not extend {a:?}"));
                assert_eq!((a.split('\t').count(), extra.split('\t').count()), (11, 7), "{scene}: {b:?}");
                n_atoms += 1;
            }
            assert!(n_atoms > 0, "{scene}: no A lines");
        }
    }

    /// subatomic-expansion task 1.6 (Req 2.6): with the layer on, `--atoms`
    /// prints `z n ne q nuclide unsupported` after the start-of-feature
    /// columns; the isotope_ch4 deuterium (stored mass 2.0) reads as ²H.
    #[test]
    fn atoms_print_the_composition_while_the_layer_is_on() {
        let mut p = params("isotope_ch4", 1);
        p.output.no_timing = true;
        p.output.atoms = true;
        let a_lines = |p: &RunParams| -> Vec<Vec<String>> {
            let (_, err, _) = run(p);
            err.lines().filter(|l| l.starts_with("A\t")).map(|l| l.split('\t').map(String::from).collect()).collect()
        };
        assert!(a_lines(&p).iter().all(|c| c.len() == 11), "layer off: the start-of-feature columns only");
        p.subatomic = true;
        let rows = a_lines(&p);
        let comp: Vec<(&str, Vec<&str>)> = rows.iter().map(|c| (c[3].as_str(), c[11..].iter().map(|s| s.as_str()).collect())).collect();
        assert_eq!(comp, vec![
            ("C", vec!["6", "6", "6", "0", "12C", "0"]),
            ("H", vec!["1", "0", "1", "0", "1H", "0"]),
            ("H", vec!["1", "0", "1", "0", "1H", "0"]),
            ("H", vec!["1", "1", "1", "0", "2H", "0"]),
            ("H", vec!["1", "1", "1", "0", "2H", "0"]),
            ("Ar", vec!["18", "22", "18", "0", "40Ar", "0"]),
        ]);
    }

    /// subatomic-expansion task 3.1: `--ledger` prints one `LG` line per frame
    /// while the layer is on, each value reading back to the kernel row's
    /// bits, and changes nothing else; with the layer off it prints nothing.
    #[test]
    fn ledger_prints_its_row_only_while_the_layer_is_on() {
        for (scene, on) in [("atom_builder", true), ("water_cluster", false)] {
            let mut p = params(scene, 6);
            p.output.no_timing = true;
            p.output.state_hash = true;
            let (o0, e0, _) = run(&p);
            p.output.ledger = true;
            let (mut o, mut e, mut probe) = (Vec::new(), Vec::new(), CellProbe::default());
            let st = run_single_state(&p, &mut o, &mut e, &mut probe, &mut |_| {}).unwrap();
            let (o1, e1) = (String::from_utf8(o).unwrap(), String::from_utf8(e).unwrap());
            assert_eq!(o0, o1, "{scene}: stdout");
            let lg: Vec<&str> = e1.lines().filter(|l| l.starts_with("LG\t")).collect();
            let rest: Vec<&str> = e1.lines().filter(|l| !l.starts_with("LG\t")).collect();
            assert_eq!(rest, e0.lines().collect::<Vec<_>>(), "{scene}: the other stderr lines");
            assert_eq!(lg.len(), if on { 6 } else { 0 }, "{scene}");
            if let Some(last) = lg.last() {
                let c: Vec<&str> = last.split('\t').collect();
                assert_eq!((c[1], c.len()), ("6", 2 + ledger::LEDGER_LEN));
                let row = ledger::row(&st).unwrap();
                let got: Vec<u64> = c[2..].iter().map(|s| s.parse::<f64>().unwrap().to_bits()).collect();
                assert_eq!(got, row.iter().map(|v| v.to_bits()).collect::<Vec<_>>());
            }
        }
    }

    /// subatomic-expansion task 3.5: a `--particle` thermal neutron on
    /// atom_builder prints one `P` line per frame under `--particles`, each
    /// value reading back to the kernel record's bits, and the `[particles]`
    /// summary; the atoms, stdout and the hash are those of the plain run. On
    /// a layer-off scene the spawn is refused and nothing else changes.
    #[test]
    fn particles_print_the_buffer_and_change_no_trajectory() {
        use wasm_kernel::physics::particles::{Kind, Spawn};
        let n = Spawn { kind: Kind::Neutron, pos: [100.0, 600.0, 0.0], dir: [1.0, 0.0, 0.0], ke_kev: 2.53e-5 };
        for (scene, on) in [("atom_builder", true), ("water_cluster", false)] {
            let mut p = params(scene, 5);
            p.output.no_timing = true;
            p.output.state_hash = true;
            p.output.atoms = true;
            let (o0, e0, _) = run(&p);
            p.output.particles = true;
            p.commands = vec![commands::Timed { frame: 1, cmd: commands::Command::Particle(n) }];
            let (mut o, mut e, mut probe) = (Vec::new(), Vec::new(), CellProbe::default());
            let st = run_single_state(&p, &mut o, &mut e, &mut probe, &mut |_| {}).unwrap();
            let (o1, e1) = (String::from_utf8(o).unwrap(), String::from_utf8(e).unwrap());
            assert_eq!(o0, o1, "{scene}: stdout");
            let new = |l: &&str| l.starts_with("P\t") || l.starts_with("[particle") || l.starts_with("[interact");
            let rest: Vec<&str> = e1.lines().filter(|l| !new(l)).collect();
            assert_eq!(rest, e0.lines().collect::<Vec<_>>(), "{scene}: the atoms, the hash, the other lines");
            let lines: Vec<&str> = e1.lines().filter(|l| l.starts_with("P\t")).collect();
            if !on {
                assert!(lines.is_empty() && e1.contains("[particle] frame 1 neutron: layerOff\n"), "{e1}");
                continue;
            }
            assert_eq!(lines.len(), 4, "frames 2..=5: {e1}");
            assert!(lines[0].starts_with("P\t2\t0\tneutron\t"), "{}", lines[0]);
            let c: Vec<&str> = lines[3].split('\t').collect();
            let got: Vec<u64> = c[2..].iter().enumerate()
                .map(|(k, s)| if k == 1 { 4 } else { s.parse::<f64>().unwrap().to_bits() }).collect();
            let want: Vec<u64> = st.particles.record(0).iter().enumerate()
                .map(|(k, v)| if k == 1 { 4 } else { v.to_bits() }).collect();
            assert_eq!(got, want);
            assert!(e1.contains("[particles] spawned=1 dropped=0 escaped=0 live=1 segments=4 wraps=0 settled=0 no_slot=0\n"),
                    "{e1}");
            // Task 3.9: a neutron meets no atom (only charged particles interact).
            assert!(e1.contains("[interact] encounters=0 ionized=0 captured=0 detached=0 capped=0 unspawned=0 nonfinite=0 \
                                 log_overflow=0 pe_probes=0\n"), "{e1}");
        }
    }

    /// subatomic-expansion task 3.27: `--tracks` prints the frame's `TV` and
    /// `PR` lines, each value reading back to the kernel's buffers bit for
    /// bit, and the `[tracks]` summary; without the flag the run prints
    /// nothing new. A 20 keV positron at frame 1 stops and annihilates: its
    /// last vertex is flagged end + annihilation + the positron's kind bits
    /// (10 + 2·256 = 522, task 3.28) and its two photons'
    /// rays annihilation + escaped (9). `--range-scale 0` keeps every charged
    /// particle at its energy. A layer-off scene prints no TV or PR line.
    #[test]
    fn tracks_print_the_vertices_and_rays() {
        use wasm_kernel::physics::particles::{Kind, Spawn};
        use wasm_kernel::physics::tracks::{rays, verts};
        let e = Spawn { kind: Kind::Positron, pos: [300.0, 900.0, 0.0], dir: [0.3, -1.0, 0.2], ke_kev: 20.0 };
        for scene in ["atom_builder", "water_cluster"] {
            let mut p = params(scene, 2);
            p.output.no_timing = true;
            p.output.state_hash = true;
            p.commands = vec![commands::Timed { frame: 1, cmd: commands::Command::Particle(e) }];
            let (_, e0, _) = run(&p);
            assert!(!e0.contains("TV\t") && !e0.contains("PR\t") && !e0.contains("[tracks]"), "{e0}");
            p.output.tracks = true;
            let (mut o, mut err, mut probe) = (Vec::new(), Vec::new(), CellProbe::default());
            let st = run_single_state(&p, &mut o, &mut err, &mut probe, &mut |_| {}).unwrap();
            let e1 = String::from_utf8(err).unwrap();
            let rest: Vec<&str> = e1.lines().filter(|l| !l.starts_with("TV\t") && !l.starts_with("PR\t") && !l.starts_with("[tracks]")).collect();
            assert_eq!(rest, e0.lines().collect::<Vec<_>>(), "{scene}: the other lines");
            let field = |l: &str| l.split('\t').skip(2).map(|s| s.parse::<f64>().unwrap().to_bits()).collect::<Vec<u64>>();
            let tv: Vec<u64> = e1.lines().filter(|l| l.starts_with("TV\t2\t")).flat_map(field).collect();
            let pr: Vec<u64> = e1.lines().filter(|l| l.starts_with("PR\t2\t")).flat_map(field).collect();
            assert_eq!(tv, verts(&st).iter().map(|x| x.to_bits()).collect::<Vec<_>>());
            assert_eq!(pr, rays(&st).iter().map(|x| x.to_bits()).collect::<Vec<_>>());
            if scene == "water_cluster" { assert!(tv.is_empty() && pr.is_empty()); continue; }
            let last = e1.lines().filter(|l| l.starts_with("TV\t")).last().unwrap();
            assert!(last.ends_with("\t522"), "{last}");
            assert_eq!(e1.lines().filter(|l| l.starts_with("PR\t2\t") && l.ends_with("\t9")).count(), 2, "{e1}");
            assert!(e1.contains("[tracks] range_scale=7.25e7 verts=") && e1.contains(" annihilated=1\n"), "{e1}");
            p.range_scale = Some(0.0);
            let (_, e2, _) = run(&p);
            let last = e2.lines().filter(|l| l.starts_with("TV\t")).last().unwrap();
            let ke: f64 = last.split('\t').nth(6).unwrap().parse().unwrap();
            assert!(ke > 19.9 && last.ends_with("\t514"), "the medium off: about 20 keV to its diagonal, {last}");
        }
    }

    /// subatomic-expansion task 13.1: `--births` prints a `PB` line per
    /// Particle_Birth, each value reading back to the kernel's record bit for
    /// bit, and the births on the `[tracks]` line, which it prints without
    /// `--tracks` too; without the flag nothing changes. The 20 keV positron
    /// spawned between frames 1 and 2 is on frame 2's lines, before the two
    /// 511 keV photons of its annihilation. A layer-off scene prints none.
    #[test]
    fn births_print_the_particle_births() {
        use wasm_kernel::physics::particles::{Kind, Spawn};
        use wasm_kernel::physics::tracks::births;
        let e = Spawn { kind: Kind::Positron, pos: [300.0, 900.0, 0.0], dir: [0.3, -1.0, 0.2], ke_kev: 20.0 };
        for scene in ["atom_builder", "water_cluster"] {
            let mut p = params(scene, 2);
            p.output.no_timing = true;
            p.output.state_hash = true;
            p.commands = vec![commands::Timed { frame: 1, cmd: commands::Command::Particle(e) }];
            let (_, e0, _) = run(&p);
            assert!(!e0.contains("PB\t") && !e0.contains("[tracks]"), "{e0}");
            p.output.births = true;
            let (mut o, mut err, mut probe) = (Vec::new(), Vec::new(), CellProbe::default());
            let st = run_single_state(&p, &mut o, &mut err, &mut probe, &mut |_| {}).unwrap();
            let e1 = String::from_utf8(err).unwrap();
            let rest: Vec<&str> = e1.lines().filter(|l| !l.starts_with("PB\t") && !l.starts_with("[tracks]")).collect();
            assert_eq!(rest, e0.lines().collect::<Vec<_>>(), "{scene}: the other lines");
            let pb: Vec<&str> = e1.lines().filter(|l| l.starts_with("PB\t")).collect();
            let field = |l: &&str| l.split('\t').skip(2).enumerate().map(|(k, s)| match k {
                1 => (Kind::parse(s).unwrap() as u8 as f64).to_bits(),
                _ => s.parse::<f64>().unwrap().to_bits(),
            }).collect::<Vec<u64>>();
            let got: Vec<u64> = pb.iter().filter(|l| l.starts_with("PB\t2\t")).flat_map(field).collect();
            assert_eq!(got, births(&st).iter().map(|x| x.to_bits()).collect::<Vec<_>>());
            if scene == "water_cluster" {
                assert!(pb.is_empty() && e1.contains(" annihilated=0 births=0 birth_overflow=0\n"), "{e1}");
                continue;
            }
            assert_eq!(pb.len(), 3, "{e1}");
            assert_eq!(pb[0], "PB\t2\t0\tpositron\t2e1\t3e2\t9e2\t0e0");
            for (k, l) in pb[1..].iter().enumerate() {
                let ke: f64 = l.split('\t').nth(4).unwrap().parse().unwrap();
                assert!(l.starts_with(&format!("PB\t2\t{}\tphoton\t", k + 1)) && (ke - 511.0).abs() < 1.0, "{l}");
            }
            assert!(e1.contains(" annihilated=1 births=3 birth_overflow=0\n"), "{e1}");
            p.output.tracks = true;
            let (_, e2, _) = run(&p);
            assert!(e2.contains(" births=3 birth_overflow=0\n") && e2.contains("TV\t2\t"), "{e2}");
        }
    }

    /// subatomic-expansion task 15.8: `--photolysis` prints a `PH` line per
    /// Photolysis_Record hit, each value reading back to the kernel's record
    /// bit for bit, and the `[photolysis]` line; without the flag nothing
    /// changes. ozone's photolysis fired by `--spark-at 10` (the layer off)
    /// kicks 8 O–O pairs, on frame 11's lines with the firing frame 10; a
    /// Commands_File `spark` before frame 4 of knallgas_3d is the photon-mode
    /// Spark, on frame 4's lines only.
    #[test]
    fn photolysis_prints_the_photolysis_hits() {
        use wasm_kernel::physics::tracks::photolysis;
        for (scene, frames, at, source, n) in [("ozone", 12, 10u64, "photolysis", Some(8)), ("knallgas_3d", 5, 3, "photon", None)] {
            let mut p = params(scene, frames);
            (p.output.no_timing, p.output.state_hash) = (true, true);
            if scene == "ozone" { p.spark = Some(at); } else { p.commands = vec![commands::Timed { frame: at, cmd: commands::Command::Spark }]; }
            let (o0, e0, _) = run(&p);
            assert!(!e0.contains("PH\t") && !e0.contains("[photolysis]"), "{e0}");
            p.output.photolysis = true;
            let (mut o, mut err, mut probe) = (Vec::new(), Vec::new(), CellProbe::default());
            let st = run_single_state(&p, &mut o, &mut err, &mut probe, &mut |_| {}).unwrap();
            let e1 = String::from_utf8(err).unwrap();
            assert_eq!(String::from_utf8(o).unwrap(), o0, "{scene}: stdout");
            let rest: Vec<&str> = e1.lines().filter(|l| !l.starts_with("PH\t") && !l.starts_with("[photolysis]")).collect();
            assert_eq!(rest, e0.lines().collect::<Vec<_>>(), "{scene}: the other lines");
            let ph: Vec<&str> = e1.lines().filter(|l| l.starts_with("PH\t")).collect();
            assert!(!ph.is_empty() && n.map_or(true, |n| ph.len() == n), "{scene}: {} PH lines", ph.len());
            assert!(ph.iter().all(|l| l.starts_with(&format!("PH\t{}\t", at + 1)) && l.ends_with(&format!("\t{source}\t{at}"))), "{e1}");
            assert!(e1.contains(&format!("[photolysis] hits={} overflow=0\n", ph.len())), "{e1}");
            // The last frame's record is empty; the firing frame's reads back bit for bit.
            assert!(photolysis(&st).is_empty());
            let mut q = p.clone();
            q.frames = at + 1;
            let (mut o, mut err, mut probe) = (Vec::new(), Vec::new(), CellProbe::default());
            let st = run_single_state(&q, &mut o, &mut err, &mut probe, &mut |_| {}).unwrap();
            let code = |s: &str| if s == "photolysis" { 1.0f64 } else { 2.0 };
            let got: Vec<u64> = ph.iter().flat_map(|l| l.split('\t').skip(2).enumerate()
                .map(|(k, s)| if k == 3 { code(s).to_bits() } else { s.parse::<f64>().unwrap().to_bits() }).collect::<Vec<_>>()).collect();
            assert_eq!(got, photolysis(&st).iter().map(|x| x.to_bits()).collect::<Vec<_>>(), "{scene}");
        }
    }

    /// subatomic-expansion task 3.2 (Req 8.9, 9.4): `--decay-scale 1e22` makes
    /// atom_builder's ³H decay at the first frame whose keyed draw is below
    /// p; `--events` prints its `DE` line (and its `CE` line, cause decay),
    /// and the run ends with the `[decay]` line. A layer-off scene runs as
    /// without the flag, plus the `[decay]` line with no decay.
    #[test]
    fn decay_scale_prints_the_decay_events_and_the_factor() {
        use wasm_kernel::physics::rng::{uniform, Stream};
        let mut p = params("atom_builder", 120);
        p.output.no_timing = true;
        p.output.events = true;
        let (_, err0, _) = run(&p);
        assert!(!err0.contains("[decay]") && !err0.contains("DE\t"), "no flag, no decay output");
        p.decay_scale = Some(1e22);
        let (_, err, _) = run(&p);
        let t = wasm_kernel::physics::nuclides::find(1, 2).unwrap();
        let pr = decay::frame_probability(decay::lambda(t), 1e22);
        let f = (0..120u64).find(|&f| uniform(0, Stream::Decay, f, 0, 4, 0) < pr).expect("³H decays within 120 frames");
        let de: Vec<&str> = err.lines().filter(|l| l.starts_with("DE\t")).collect();
        let he3 = wasm_kernel::physics::nuclides::find(2, 1).unwrap();
        // Task 3.6: one electron (id 0), then the antineutrino, recoil and
        // medium energies; task 3.21: parent_particle −1, an atom's decay.
        let head = format!("DE\t{f}\t0\t4\t1\t2\t2\t1\t{t}\t{he3}\tbeta-\t1.859202e1\t0e0\t0\t1\t0\t");
        assert!(de.len() == 1 && de[0].starts_with(&head), "{err}");
        let tail: Vec<f64> = de[0][head.len()..].split('\t').map(|x| x.parse().unwrap()).collect();
        assert!(tail.len() == 4 && tail[0] > 0.0 && tail[0] < 18.59202 && tail[1] > 0.0 && tail[2] == 0.0
                && tail[3] == -1.0, "{tail:?}");
        let ce: Vec<&str> = err.lines().filter(|l| l.starts_with("CE\t")).collect();
        assert_eq!(ce.len(), 1);
        assert!(ce[0].starts_with(&format!("CE\t{f}\t4\t1\t2\t1\t2\t1\t1\tdecay\t-")), "{}", ce[0]);
        assert!(err.contains("[decay] decay_scale=1e22 decays=1 log_overflow=0 void_ec=0\n"), "{err}");
        let mut p = params("water_cluster", 10);
        p.output.no_timing = true;
        p.output.state_hash = true;
        let (o0, e0, _) = run(&p);
        p.decay_scale = Some(1e30);
        let (o1, e1, _) = run(&p);
        assert_eq!(o0, o1);
        let rest: String = e1.lines().filter(|l| !l.starts_with("[decay]")).map(|l| format!("{l}\n")).collect();
        assert_eq!(rest, e0, "a layer-off run is unchanged");
        assert!(e1.contains("[decay] decay_scale=1e30 decays=0 log_overflow=0 void_ec=0\n"));
    }

    /// subatomic-expansion task 3.11 (Req 9.4): a scene with its own
    /// Decay_Clock (`scenes::SCENE_LAYERS`) prints the `[decay]` line with
    /// that factor and its count without the flag, and `--decay-scale`
    /// still replaces the factor after the load.
    #[test]
    fn a_scene_clock_prints_its_factor_and_the_flag_overrides_it() {
        let mut p = params("tritium_decay", 60);
        p.output.no_timing = true;
        let (_, err, _) = run(&p);
        let line = err.lines().find(|l| l.starts_with("[decay]")).expect("the scene clock's [decay] line");
        assert!(line.starts_with("[decay] decay_scale=4.32e20 decays="), "{line}");
        p.decay_scale = Some(0.0);
        let (_, err0, _) = run(&p);
        assert!(err0.contains("[decay] decay_scale=0e0 decays=0 log_overflow=0 void_ec=0\n"), "{err0}");
    }

    /// subatomic-expansion task 3.23: `--cross-section-scale` with a thermal
    /// neutron aimed at atom_builder's lone ¹H prints its `NC` line after the
    /// frame's `CE` line (cause `nucleonCapture`, dE = −S_n) and the
    /// `[capture]` line with the scale; without the flag neither appears and
    /// the neutron flies on. A layer-off run with the flag is the plain run
    /// but for the `[capture]` line.
    #[test]
    fn cross_section_scale_prints_the_capture_and_the_scale() {
        let n = wasm_kernel::physics::particles::Spawn { kind: wasm_kernel::physics::particles::Kind::Neutron,
                                                       pos: [999.8, 377.2, -0.4], dir: [1.0, 0.0, 0.0], ke_kev: 2.53e-5 };
        let mut p = params("atom_builder", 3);
        p.output.no_timing = true;
        p.output.events = true;
        p.commands = vec![commands::Timed { frame: 0, cmd: commands::Command::Particle(n) }];
        let (_, err0, _) = run(&p);
        assert!(!err0.contains("[capture]") && !err0.contains("NC\t") && !err0.contains("nucleonCapture"), "{err0}");
        p.xs_scale = Some(1e12);
        let (_, err, _) = run(&p);
        let nc: Vec<&str> = err.lines().filter(|l| l.starts_with("NC\t")).collect();
        assert!(nc.len() == 1 && nc[0].starts_with("NC\t0\t0\tneutron\t2\t1\t0\t1\t1\t"), "{err}");
        let cols: Vec<&str> = nc[0].split('\t').collect();
        assert_eq!(cols.len(), 1 + wasm_kernel::physics::capture::CX_STRIDE);
        let s_n: f64 = cols[13].parse().unwrap();
        assert!((s_n - 2224.566).abs() < 2e-3, "S_n {s_n}");
        assert!(err.contains("\tnucleonCapture\t-2.14638"), "{err}");
        assert!(err.contains("[capture] xs_scale=1e12 captured=1 encounters=1 other_channel=0 limit=0 breakups=0 capped=1 \
                              unspawned=0 log_overflow=0 protons=0 below_barrier=0\n"), "{err}");
        let mut p = params("water_cluster", 10);
        p.output.no_timing = true;
        p.output.state_hash = true;
        let (o0, e0, _) = run(&p);
        p.xs_scale = Some(5e6);
        p.decay_at = vec![(2, 1e22)];
        commands::add_decay_scales(&mut p.commands, &p.decay_at.clone()); // as `main` does
        let (o1, e1, _) = run(&p);
        assert_eq!(o0, o1);
        let rest: String = e1.lines().filter(|l| !l.starts_with("[capture]") && !l.starts_with("[decay]"))
            .map(|l| format!("{l}\n")).collect();
        assert_eq!(rest, e0, "a layer-off run is unchanged");
        assert!(e1.contains("[capture] xs_scale=5e6 captured=0") && e1.contains("[decay] decay_scale=1e22 decays=0"), "{e1}");
    }

    /// subatomic-expansion task 1.9 (Req 3.7): `--tickle 5:3:+p` on the
    /// isotope_ch4 deuterium queues after 5 frames, applies at that frame's
    /// boundary (`CE` line with frame 5 under `--events`, the `--atoms` line
    /// of frame 6 reads ³He) and changes the run. With the layer off it
    /// prints why, and stdout and the state hash are the plain run's.
    #[test]
    fn tickle_applies_at_the_stated_frame_and_is_rejected_with_the_layer_off() {
        let mut p = params("isotope_ch4", 8);
        p.output.no_timing = true;
        p.output.events = true;
        p.output.atoms = true;
        let (out0, err0, probe0) = run(&p);
        p.commands = Vec::new();
        commands::add_tickles(&mut p.commands, &[(5, 3, wasm_kernel::physics::composition_api::Op::AddP)]);
        let (out, err, probe) = run(&p);
        assert_eq!((&out, probe.state_hash), (&out0, probe0.state_hash), "layer off: same run");
        assert_eq!(err.lines().filter(|l| l.starts_with("[tickle]")).collect::<Vec<_>>(),
                   ["[tickle] frame 5 slot 3 +p: layerOff"]);
        assert_eq!(err.replace("[tickle] frame 5 slot 3 +p: layerOff\n", ""), err0);
        p.subatomic = true;
        let (_, err, probe) = run(&p);
        assert_ne!(probe.state_hash, probe0.state_hash, "layer on: the op changes the run");
        let ce: Vec<&str> = err.lines().filter(|l| l.starts_with("CE\t")).collect();
        assert_eq!(ce.len(), 1, "{err}");
        assert!(ce[0].starts_with("CE\t5\t3\t1\t1\t1\t2\t1\t1\tuser\t-5.30"), "{}", ce[0]);
        let he = err.lines().find(|l| l.starts_with("A\t6\t3\t")).unwrap();
        assert!(he.starts_with("A\t6\t3\tHe\t") && he.ends_with("\t2\t1\t1\t1\t3He\t0"), "{he}");
        let d = err.lines().find(|l| l.starts_with("A\t5\t3\t")).unwrap();
        assert!(d.ends_with("\t1\t1\t1\t0\t2H\t0"), "frame 5 is still ²H: {d}");
    }

    /// subatomic-expansion task 1.15: `--comp` prints the final Snapshot v2
    /// composition record of every active atom (`composition::snapshot_rows`,
    /// flags included) with the layer on or off, after the molecules line and
    /// before the hash, and changes nothing else.
    #[test]
    fn comp_prints_the_final_snapshot_composition() {
        use commands::{Command, Timed};
        use wasm_kernel::physics::composition::snapshot_rows;
        use wasm_kernel::physics::composition_api::Op;
        let mut p = params("isotope_ch4", 8);
        p.output.no_timing = true;
        p.output.state_hash = true;
        let (out0, err0, probe0) = run(&p);
        p.output.comp = true;
        let comp_lines = |err: &str| -> Vec<String> {
            err.lines().filter(|l| l.starts_with("COMP\t")).map(String::from).collect()
        };
        let (out, err, probe) = run(&p);
        assert_eq!((&out, probe.state_hash), (&out0, probe0.state_hash), "same stdout and hash");
        let rest: String = err.lines().filter(|l| !l.starts_with("COMP\t")).map(|l| format!("{l}\n")).collect();
        assert_eq!(rest, err0, "only the COMP lines are added");
        assert!(err.lines().last().unwrap().starts_with("HASH\t"), "COMP lines come before the hash");
        // Layer off: every atom is Natural_Mode (flag 2); slots 3 and 4 are the ²H atoms.
        assert_eq!(comp_lines(&err), ["COMP\t0\t6\t6\t6\t0\t2", "COMP\t1\t1\t0\t1\t0\t2", "COMP\t2\t1\t0\t1\t0\t2",
                                      "COMP\t3\t1\t1\t1\t0\t2", "COMP\t4\t1\t1\t1\t0\t2", "COMP\t5\t18\t22\t18\t0\t2"]);
        // ²H + p → ³He⁺ at frame 5, then the layer off at frame 7: the line still prints, from the final state.
        p.subatomic = true;
        p.commands = vec![Timed { frame: 5, cmd: Command::Tickle { slot: 3, op: Op::AddP } },
                          Timed { frame: 7, cmd: Command::Subatomic(false) }];
        let (mut o, mut e, mut probe) = (Vec::new(), Vec::new(), CellProbe::default());
        let st = run_single_state(&p, &mut o, &mut e, &mut probe, &mut |_| {}).unwrap();
        assert!(!st.subatomic);
        let lines = comp_lines(&String::from_utf8(e).unwrap());
        assert_eq!(lines[3], "COMP\t3\t2\t1\t1\t1\t0", "³He⁺, explicit N, stable");
        let rows = snapshot_rows(&st);
        let want: Vec<String> = st.slots.iter().zip(rows.chunks_exact(5))
            .map(|(i, r)| format!("COMP\t{i}\t{}\t{}\t{}\t{}\t{}", r[0], r[1], r[2], r[3], r[4])).collect();
        assert_eq!(lines, want, "the get_composition rows");
    }

    #[test]
    fn state_hash_is_fnv1a_over_slots() {
        let mut st = State::new();
        assert_eq!(state_hash(&st), 0xcbf2_9ce4_8422_2325);
        load_scene_by_id_seeded(&mut st, "knallgas", None);
        let h = state_hash(&st);
        st.atoms[st.slots[0]*ATOM_STRIDE + 4] += 1e-12;
        assert_ne!(state_hash(&st), h);
    }

    #[test]
    fn missing_scene_is_an_error() {
        let p = params("no/such/scene.json", 5);
        let r = run_single(&p, &mut Vec::new(), &mut Vec::new(), &mut CellProbe::default());
        assert!(r.unwrap_err().contains("Cannot read"));
    }
}
