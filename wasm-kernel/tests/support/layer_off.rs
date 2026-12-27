//! In-process `qas_sim` single runs with the Subatomic_Layer explicitly off
//! (subatomic-expansion task 1.3, Property 1). Used by
//! `tests/subatomic_inactive.rs` through `#[path = "support/layer_off.rs"] mod ...;`.
//!
//! A run builds the `State` the way `bin/qas_sim/single.rs::build_state` does
//! (preset, scene and seed, the load-time electrostatics check, then the
//! `--bath` and `--gamma` overrides). It asserts that the scene and preset
//! left the layer off, switches it off explicitly (the
//! `wasm_set_subatomic(false)` path), and steps with `step_frame_inner` as
//! `run_single_state` does: the plain `--spark` frames first, then
//! `refresh_obs`, then the frames. Every `LAYER_OFF_CHECKS` entry must pass
//! after the load and after every frame.
#![allow(dead_code)] // the including test uses a subset

use wasm_kernel::layout::EL_SYMS;
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{find_scene, load_scene_by_id_seeded};

// ── Argv ─────────────────────────────────────────────────────────────────────

/// The parts of a `qas_sim` single-run argv that change the run.
#[derive(Debug, Clone, Default)]
pub struct RunArgs {
    pub scene: String,
    pub frames: u64,
    pub preset: Option<String>,
    pub seed: Option<u64>,
    /// Plain `--spark` (no `--spark-at`): the scene's ignition frame count
    /// unprinted, then the ignition, then `frames` printed frames.
    pub legacy_spark: bool,
    pub bath: Option<f64>,
    pub gamma: Option<f64>,
}

/// Flags that change only what `qas_sim` prints.
const OUTPUT_FLAGS: &[&str] = &["--state-hash", "--no-timing", "--molecules", "--atoms", "--reaction"];

fn value<'a>(it: &mut impl Iterator<Item = &'a String>, flag: &str) -> Result<&'a String, String> {
    it.next().ok_or_else(|| format!("{flag} needs a value"))
}

fn number<T: std::str::FromStr>(s: &str, flag: &str) -> Result<T, String> {
    s.parse().map_err(|_| format!("{flag} {s}: not a number"))
}

impl RunArgs {
    /// Parse `<scene> <frames> [flags]`. A flag outside the known set is an
    /// error, so a manifest entry this replay cannot reproduce fails loudly
    /// instead of being replayed as something else.
    pub fn parse(argv: &[String]) -> Result<RunArgs, String> {
        let mut it = argv.iter();
        let scene = it.next().ok_or("argv has no scene")?.clone();
        let frames = number(it.next().ok_or("argv has no frame count")?, "frames")?;
        let mut a = RunArgs { scene, frames, ..RunArgs::default() };
        while let Some(flag) = it.next() {
            match flag.as_str() {
                "--config" => a.preset = Some(value(&mut it, flag)?.clone()),
                "--seed" => a.seed = Some(number(value(&mut it, flag)?, flag)?),
                "--bath" => a.bath = Some(number(value(&mut it, flag)?, flag)?),
                "--gamma" => a.gamma = Some(number(value(&mut it, flag)?, flag)?),
                "--spark" => a.legacy_spark = true,
                f if OUTPUT_FLAGS.contains(&f) => {}
                f => return Err(format!("flag {f} is not replayed in-process")),
            }
        }
        Ok(a)
    }

    /// The preset named by `--config`, or `default` without one.
    pub fn config(&self, default: &str) -> Result<&'static KernelConfig, String> {
        let name = self.preset.as_deref().unwrap_or(default);
        find_config(name).ok_or_else(|| format!("unknown preset {name}"))
    }
}

// ── The inactive layer ───────────────────────────────────────────────────────

/// One check that the Subatomic_Layer left no trace (Req 1.5). It runs after
/// the load and after every frame and returns an error text on a trace.
pub struct LayerCheck {
    pub name: &'static str,
    pub check: fn(&State) -> Result<(), String>,
}

fn flag_stays_off(st: &State) -> Result<(), String> {
    if st.subatomic { Err("State.subatomic is on".to_string()) } else { Ok(()) }
}

/// Every check, in order.
///
/// EXTENSION POINT (subatomic-expansion Phases A–D): each task that adds a
/// buffer or counter to `State` for the layer adds an entry asserting that it
/// keeps its load value while the flag is off, for example:
/// * task 1.6 (done, `composition_is_natural`): every slot's
///   Atom_Composition is the Natural_Mode one derived from `el_idx` and no
///   slot is marked unsupported;
/// * task 1.9 (done, `no_composition_ops`): the pending-ops queue is empty,
///   no Composition_Event exists and the Composition_API counters are 0;
/// * task 3.1 (done, `ledger_is_reset`): the Energy ledger keeps its reset
///   value and publishes no row;
/// * task 3.2 (done, `decay_is_idle`): the Decay_Log is empty, the decay
///   counters are 0 and no slot carries a composition charge shift;
/// * task 3.5 (done, `no_particles`): the Particle_System holds no particle,
///   has spawned none and keeps its load counters;
/// * task 3.21 (done, `no_born_atoms`): no atom slot records a
///   Radiation_Particle it was made from, and no free decay happened (the
///   decay counters of `decay_is_idle` include `free`);
/// * task 3.19 (done, in `decay_is_idle`): no Unbound_Breakup step, since
///   its counters `breakup` and `breakup_capped` are decay counters and the
///   composition stays the Natural_Mode load;
/// * task 3.9 (done, `no_interactions`): no Particle_Interaction or
///   Unbound_Anion detachment, and no PE jump booked (`ledger_is_reset`);
/// * tasks 3.23 and 3.24 (done, `no_captures`): no neutron or proton capture,
///   no below-barrier encounter and no breakup step;
/// * task 3.27 (done, `no_tracks`): no track vertex or Photon_Ray;
/// * task 13.1 (done, `no_births`): no Particle_Birth recorded or dropped;
/// * task 5.2: every atom is in its ground level;
/// * task 7.4: no X-ray photon was emitted.
pub const LAYER_OFF_CHECKS: &[LayerCheck] = &[
    LayerCheck { name: "flag stays off", check: flag_stays_off },
    LayerCheck { name: "composition stays the Natural_Mode load", check: composition_is_natural },
    LayerCheck { name: "no Composition op queued or applied", check: no_composition_ops },
    LayerCheck { name: "the Energy ledger keeps its reset value", check: ledger_is_reset },
    LayerCheck { name: "no decay and no composition charge shift", check: decay_is_idle },
    LayerCheck { name: "no Radiation_Particle", check: no_particles },
    LayerCheck { name: "no atom made from a particle", check: no_born_atoms },
    LayerCheck { name: "no Particle_Interaction", check: no_interactions },
    LayerCheck { name: "no nucleon capture", check: no_captures },
    LayerCheck { name: "no track vertex or Photon_Ray", check: no_tracks },
    LayerCheck { name: "no Particle_Birth", check: no_births },
];

/// Task 13.1: no Particle_Birth in this frame's record or since the load,
/// none dropped, and the record never sealed (no layer boundary ran).
fn no_births(st: &State) -> Result<(), String> {
    let t = &st.tracks;
    let got = (t.n_births, t.births_sealed, t.stats.births, t.stats.birth_overflow);
    if got != (0, false, 0, 0) || !wasm_kernel::physics::tracks::births(st).is_empty() {
        return Err(format!("(n_births, births_sealed, births, birth_overflow) {got:?}"));
    }
    Ok(())
}

/// Task 3.27: no track vertex and no Photon_Ray in this frame or since the
/// load, no stopped electron or positron counted, and the Range_Scale at its
/// load value.
fn no_tracks(st: &State) -> Result<(), String> {
    use wasm_kernel::physics::tracks::TrackStats;
    let t = &st.tracks;
    let p = st.particles.stats;
    let got = (t.n_verts, t.n_rays, t.stats, p.thermalised, p.annihilated, st.range_scale);
    if got != (0, 0, TrackStats::default(), 0, 0, wasm_kernel::physics::stopping::RANGE_SCALE_DEFAULT) {
        return Err(format!("(n_verts, n_rays, stats, thermalised, annihilated, range_scale) {got:?}"));
    }
    Ok(())
}

/// Task 3.23: no Capture_Event, every capture counter 0, no last event, no
/// breakup step recorded, and the Cross_Section_Scale at its load value.
fn no_captures(st: &State) -> Result<(), String> {
    use wasm_kernel::physics::capture::CaptureStats;
    let c = &st.capture;
    let marked = st.breakup_marks.frame.iter().filter(|&&f| f != 0).count();
    let got = (c.n_log, c.stats, c.last.iter().all(|&x| x == 0.0), marked, st.xs_scale);
    if got != (0, CaptureStats::default(), true, 0, 1.0) {
        return Err(format!("(n_log, stats, last empty, breakup marks, xs_scale) {got:?}"));
    }
    Ok(())
}

/// Task 3.9: no Interaction_Event, every interaction counter 0 and no atom
/// stamped by the Impulse_Channel cap (the PE-jump booking is part of the
/// ledger, which `ledger_is_reset` checks).
fn no_interactions(st: &State) -> Result<(), String> {
    use wasm_kernel::physics::interact::InteractStats;
    let x = &st.interact;
    let stamped = x.stamp.iter().chain(&x.comp_stamp).filter(|&&s| s != 0).count();
    let got = (x.n_log, x.stats, stamped, x.edits, x.n_changed, x.in_frame);
    if got != (0, InteractStats::default(), 0, 0, 0, false) {
        return Err(format!("(n_log, stats, stamped, edits, n_changed, in_frame) {got:?}"));
    }
    Ok(())
}

/// Task 3.21: no slot records a Radiation_Particle id (`State::born`).
fn no_born_atoms(st: &State) -> Result<(), String> {
    use wasm_kernel::physics::atom_add::NOT_BORN;
    match st.born.iter().position(|&b| b != NOT_BORN) {
        Some(s) => Err(format!("slot {s} was born from particle {}", st.born[s])),
        None => Ok(()),
    }
}

/// Task 3.5: no live particle, no id taken and every Particle_System counter 0.
fn no_particles(st: &State) -> Result<(), String> {
    use wasm_kernel::physics::particles::ParticleStats;
    let p = &st.particles;
    let got = (p.n, p.next_id, p.stats);
    if got != (0, 0, ParticleStats::default()) { return Err(format!("(n, next_id, stats) {got:?}")); }
    Ok(())
}

/// Task 3.2: the Decay_Log is empty, every Decay_Engine counter is 0, the
/// Decay_Clock keeps its load value, the β cache is untouched and no slot
/// carries a composition charge shift (so `charge_shift` never runs).
fn decay_is_idle(st: &State) -> Result<(), String> {
    use wasm_kernel::physics::decay::DecayStats;
    let got = (st.n_decay, st.decay_stats, st.decay_scale, st.beta_cache.n, st.comp.n_shifted);
    if got != (0, DecayStats::default(), 1.0, 0, 0) {
        return Err(format!("(n_decay, decay_stats, decay_scale, beta_cache.n, n_shifted) {got:?}"));
    }
    Ok(())
}

/// Task 3.1: nothing is booked, no thermostat energy is tracked and no row
/// is written (`State::ledger` equals `Ledger::default()`).
fn ledger_is_reset(st: &State) -> Result<(), String> {
    use wasm_kernel::physics::ledger::{self, Ledger};
    if st.ledger != Ledger::default() { return Err(format!("{:?}", st.ledger)); }
    if ledger::row(st).is_some() { return Err("a ledger row is published".to_string()); }
    Ok(())
}

/// Task 1.9: the pending-ops queue is empty, no Composition_Event exists and
/// every Composition_API counter is 0.
fn no_composition_ops(st: &State) -> Result<(), String> {
    use wasm_kernel::physics::composition_api::CompStats;
    let got = (st.n_pending, st.n_comp, st.comp_stats);
    if got != (0, 0, CompStats::default()) {
        return Err(format!("(n_pending, n_comp, comp_stats) {got:?}"));
    }
    Ok(())
}

/// Task 1.6: every active slot holds a Natural_Mode Atom_Composition of its
/// element and stored mass (`composition::init_natural`) and no slot is
/// unsupported. `run_layer_off` also checks that the whole composition keeps
/// its load value after every frame.
fn composition_is_natural(st: &State) -> Result<(), String> {
    use wasm_kernel::physics::composition::{natural_nuclide, N_NATURAL, Z_OF_EL};
    let c = &st.comp;
    for &i in &st.slots {
        let z = Z_OF_EL[st.el_idx[i]];
        let nuc = natural_nuclide(z, st.atoms[i * ATOM_STRIDE + 9]);
        let want = (z, N_NATURAL, nuc, false, z as i16 - c.ne[i] as i16);
        let got = (c.z[i], c.n[i], c.nuclide[i], c.unsupported[i], c.net[i]);
        if got != want {
            return Err(format!("slot {i}: (z, n, nuclide, unsupported, net) {got:?}, want {want:?}"));
        }
    }
    Ok(())
}

pub fn check_layer_off(st: &State) -> Result<(), String> {
    for c in LAYER_OFF_CHECKS {
        (c.check)(st).map_err(|e| format!("{}: {e}", c.name))?;
    }
    Ok(())
}

// ── One run ──────────────────────────────────────────────────────────────────

/// FNV-1a 64 over the active slots' positions, velocities, then element ids:
/// the `qas_sim --state-hash` value (`src/bin/qas_sim/single.rs::state_hash`).
pub fn state_hash(st: &State) -> u64 {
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

/// The `State` of `a` under `cfg` before its first frame, with the layer
/// explicitly off. Err for an unknown scene, a scene that loads with the
/// layer on, or the scene-load rejection `build_state` prints.
pub fn build_layer_off(a: &RunArgs, cfg: &'static KernelConfig) -> Result<Box<State>, String> {
    let st = load_args(a, cfg, Some(false))?;
    check_layer_off(&st).map_err(|e| format!("after the load: {e}"))?;
    Ok(st)
}

/// `build_layer_off` without the layer-off checks, for the Property 2
/// probes, which run every catalog scene with the layer on and off: the
/// layer is set to `on` after the load, whatever the scene's own flag (an
/// opted-in scene such as task 1.14's `atom_builder` loads with it on).
pub fn build_with_layer(a: &RunArgs, cfg: &'static KernelConfig, on: bool) -> Result<Box<State>, String> {
    let mut st = load_args(a, cfg, None)?;
    st.subatomic = on;
    Ok(st)
}

/// Load `a` under `cfg` and apply its overrides in the `single.rs::build_state` order.
/// `Some(false)`: the scene must load with the layer off, and it is switched
/// off explicitly (`wasm_set_subatomic(false)`); `None` keeps the load's flag.
fn load_args(a: &RunArgs, cfg: &'static KernelConfig, layer: Option<bool>) -> Result<Box<State>, String> {
    let mut st = Box::new(State::new());
    st.cfg = cfg;
    st.align = false;
    if !load_scene_by_id_seeded(&mut st, &a.scene, a.seed) {
        return Err(format!("unknown scene {}", a.scene));
    }
    if layer.is_some() && st.subatomic {
        return Err(format!("{} under {} loads with the Subatomic_Layer on", a.scene, cfg.name));
    }
    if let Some(on) = layer { st.subatomic = on; } // explicitly off: `wasm_set_subatomic(false)`
    st.elec_box_check().map_err(|e| format!("scene '{}' with config '{}': {e}", a.scene, cfg.name))?;
    if let Some(t) = a.bath {
        let g = st.gamma;
        st.bath_temp = t;
        set_gamma(&mut st, g);
        for &i in &st.slots.clone() {
            st.atoms[i * ATOM_STRIDE + 13] = t;
        }
    }
    if let Some(g) = a.gamma {
        set_gamma(&mut st, g);
    }
    Ok(st)
}

/// What the run hands to `on_frame` after every printed frame.
pub struct Frame<'a> {
    pub st: &'a State,
    /// `step_frame_inner`'s return value (the `events` column).
    pub n_events: u32,
    /// `R_GAS · bath · n_atoms`, fixed when the printed frames start.
    pub ke_target: f64,
}

/// Run `a` under `cfg` with the layer off, checking it after every frame,
/// and call `on_frame` after every printed frame. Returns the final state.
pub fn run_layer_off(
    a: &RunArgs,
    cfg: &'static KernelConfig,
    on_frame: &mut dyn FnMut(Frame) -> Result<(), String>,
) -> Result<Box<State>, String> {
    let mut st = build_layer_off(a, cfg)?;
    let comp0 = st.comp.clone();
    let step = |st: &mut State| -> Result<u32, String> {
        let n = step_frame_inner(st);
        check_layer_off(st).map_err(|e| format!("frame {}: {e}", st.frame_count))?;
        if st.comp != comp0 {
            return Err(format!("frame {}: the Atom_Composition left its load value", st.frame_count));
        }
        Ok(n)
    };
    if a.legacy_spark {
        let def = find_scene(&a.scene).ok_or_else(|| format!("unknown scene {}", a.scene))?;
        for _ in 0..def.ignition_spec().0 {
            step(&mut st)?;
        }
        def.fire_ignition(&mut st, None);
    }
    let ke_target = R_GAS * st.bath_temp * st.n_atoms as f64;
    // The CLI computes frame-0 Observables before the first printed frame.
    refresh_obs(&mut st);
    for _ in 0..a.frames {
        let n_events = step(&mut st)?;
        on_frame(Frame { st: &st, n_events, ke_target })?;
    }
    Ok(st)
}

// ── Golden_Test text the kernel state determines ─────────────────────────────

/// `--atoms` lines of the current frame (`bin/qas_sim/output.rs::print_atoms`):
/// the Golden_Test `final_atoms` file after the last frame.
pub fn atom_lines(st: &State) -> String {
    let mut s = String::new();
    for &i in &st.slots {
        let b = i * ATOM_STRIDE;
        let sym = EL_SYMS.get(st.el_idx[i]).unwrap_or(&"?");
        let bonded = (0..st.n_bonds).any(|k| {
            let e = k * BOND_STRIDE;
            st.bonds[e + 6] > 0.5 && st.bonds[e + 5] > 0.5 && (st.bonds[e] as usize == i || st.bonds[e + 1] as usize == i)
        });
        s.push_str(&format!(
            "A\t{}\t{}\t{}\t{:.1}\t{:.1}\t{:.1}\t{:.3}\t{:.3}\t{}\t{}\n",
            st.frame_count,
            i,
            sym,
            st.atoms[b],
            st.atoms[b + 1],
            st.atoms[b + 2],
            st.atoms[b + 3],
            st.atoms[b + 4],
            st.cooldowns[i],
            bonded as u8
        ));
    }
    s
}

/// The Golden_Test stdout columns of one frame row that the kernel state
/// determines (`print_frame_row`): every column except `spike` (index 7),
/// which the CLI's spike detector computes.
pub fn frame_row_columns(f: &Frame) -> Vec<String> {
    let (st, ke_target) = (f.st, f.ke_target);
    let ke = total_ke(st);
    let ratio = if ke_target > 0.0 { ke / ke_target } else { 0.0 };
    let mut log = String::new();
    for e in 0..st.n_events {
        let b = e * EVENT_STRIDE;
        if !log.is_empty() {
            log.push(';');
        }
        let kind = if st.events[b + 2] == 1 { "FORMED" } else { "BROKEN" };
        log.push_str(&format!("{kind}({},{})", st.events[b] as usize, st.events[b + 1] as usize));
    }
    if log.is_empty() {
        log.push('-');
    }
    vec![
        st.frame_count.to_string(),
        format!("{ke:.3}"),
        format!("{ke_target:.3}"),
        format!("{ratio:.3}"),
        count_bonds(st).to_string(),
        format!("{:.1}", mean_z(st)),
        format!("{:.1}", max_z(st)),
        f.n_events.to_string(),
        log,
    ]
}

/// The Golden_Test stdout row without its `spike` column.
pub fn strip_spike(row: &str) -> Vec<String> {
    row.split('\t').enumerate().filter(|(k, _)| *k != 7).map(|(_, c)| c.to_string()).collect()
}
