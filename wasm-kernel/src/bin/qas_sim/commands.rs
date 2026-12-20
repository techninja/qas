//! `--commands <file>`: timestamped user commands for a single run.
//!
//! The file is a JSON array of Sim_Worker command messages with an
//! `atFrame`, in the worker's shapes:
//!
//! ```json
//! [{"atFrame": 12, "type": "bath", "t": 500, "morseScale": 1.0},
//!  {"atFrame": 30, "type": "gamma", "g": 0.1},
//!  {"atFrame": 40, "type": "config", "name": "so-quench"},
//!  {"atFrame": 50, "type": "spark"}]
//! ```
//!
//! Trap and Impulse commands (canvas-first-ui Commands_File, Req 12.6)
//! address atoms by **slot**, where the worker addresses them by atom id:
//!
//! ```json
//! [{"atFrame": 12, "type": "trap", "trapId": 0, "slot": 3, "k": 0.5, "cap": 1.5, "tx": 1200, "ty": 800},
//!  {"atFrame": 20, "type": "trap", "trapId": 1, "slots": [4, 5, 6], "k": 0.5, "cap": 1.5, "tx": 300, "ty": 900},
//!  {"atFrame": 40, "type": "trap", "trapId": 0, "slot": -1},
//!  {"atFrame": 50, "type": "impulse", "slot": 3, "dvx": 10, "dvy": 0},
//!  {"atFrame": 60, "type": "impulse", "slots": [4, 5, 6], "dvx": 0, "dvy": -2}]
//! ```
//!
//! - `trap` with `slot` ≥ 0 sets or updates single trap `trapId` (spring
//!   constant `k` in kJ/mol/pm², Force_Cap `cap` in kJ/mol/pm, target
//!   (`tx`, `ty`) in pm); with `slots` it sets a group trap on those atoms.
//!   `trapId` is below `MAX_TRAPS`; `k` and `cap` are ≥ 0.
//! - A set or update may add the optional damping coefficient `c` (u/fs,
//!   ≥ 0) and target velocity (`vtx`, `vty`) in pm/fs (Req 12.7, the
//!   Force_Hand); each absent one is 0, so an entry without them is the
//!   undamped trap and an older Commands_File replays unchanged.
//! - `trap` with `slot` < 0 clears trap `trapId` (`k`, `cap`, `tx`, `ty` are
//!   then ignored and may be omitted), as `wasm_set_trap` does for slot < 0.
//! - `impulse` adds the velocity impulse (`dvx`, `dvy`) in pm/fs to `slot`,
//!   or to each of `slots` in list order (one worker `impulse` message per
//!   atom, as the Slingshot sends them).
//!
//! A trap or impulse on an inactive or out-of-range slot is a no-op in the
//! kernel, as in the worker. A missing, non-integer, or non-finite field is
//! an error naming the entry.
//!
//! Composition_API ops (subatomic-expansion task 1.9, Req 3.7) are `tickle`
//! entries, by slot like `impulse`; `op` is `+e`, `-e`, `+p`, `-p`, `+n` or
//! `-n`:
//!
//! ```json
//! [{"atFrame": 5, "type": "tickle", "slot": 3, "op": "+n"}]
//! ```
//!
//! The `--tickle <frame>:<slot>:<op>` option adds the same entry; after the
//! file's entries of the same frame, in option order (`add_tickles`). A
//! tickle queues the op (`composition_api::tickle`, the `wasm_tickle` call)
//! and the next frame applies it at its frame boundary. A rejected tickle
//! (the Subatomic_Layer off, a bad slot, an invalid op, a full queue) changes
//! nothing and prints `[tickle] frame <f> slot <s> <op>: <reason>` to stderr.
//! An op onto a Particle_Unbound_Nuclide is queued like any other (task
//! 3.19; task 11.4 refused it as `unbound` or `noNuclide` with a hint), and
//! its Unbound_Breakup prints as `DE` lines under `--events`.
//!
//! A `subatomic` entry turns the Subatomic_Layer on or off mid-run
//! (`composition_api::set_layer`, the `wasm_set_subatomic` call behind the
//! worker `subatomic` command and the page's Developer_Drawer switch,
//! subatomic-expansion task 1.13); off drops the queued ops:
//!
//! ```json
//! [{"atFrame": 2, "type": "subatomic", "on": true}]
//! ```
//!
//! A `decayScale` entry sets the Decay_Clock factor (subatomic-expansion task
//! 3.2; `decay::set_scale`, the `wasm_set_decay_scale` call behind the worker
//! `decayScale` command; finite, ≥ 0):
//!
//! ```json
//! [{"atFrame": 0, "type": "decayScale", "scale": 1e22}]
//! ```
//!
//! The `--decay-scale <frame>:<s>` option adds the same entry, after the
//! file's, the `--tickle`, `--particle` and `--beam` entries of the same frame
//! (`add_decay_scales`, task 3.23). A `crossSectionScale` entry sets the
//! Cross_Section_Scale (task 3.23; `capture::set_scale`, the
//! `wasm_set_cross_section_scale` call behind the worker `crossSectionScale`
//! command; finite, ≥ 0):
//!
//! ```json
//! [{"atFrame": 0, "type": "crossSectionScale", "scale": 5e6}]
//! ```
//!
//! A `rangeScale` entry sets the Range_Scale (task 3.27;
//! `stopping::set_range_scale`, the `wasm_set_range_scale` call behind the
//! worker `rangeScale` command; finite, ≥ 0; 0 turns the slowing off):
//! `{"atFrame": 0, "type": "rangeScale", "scale": 0}`.
//!
//! A `particle` entry spawns one Radiation_Particle (subatomic-expansion
//! task 3.5; `particles::inject`, the `wasm_spawn_particle` call behind the
//! worker `particle` command): `kind` is `photon`, `electron`, `positron`,
//! `alpha`, `neutron` or `proton`, the position (`x`, `y`, `z`) is in pm, the
//! direction (`dx`, `dy`, `dz`) need not be a unit vector, `ke` is the
//! kinetic energy in keV:
//!
//! ```json
//! [{"atFrame": 3, "type": "particle", "kind": "alpha", "x": 900, "y": 600, "z": 0,
//!   "dx": 1, "dy": 0, "dz": 0, "ke": 5000}]
//! ```
//!
//! The `--particle <frame>:<kind>:<x>,<y>,<z>:<dx>,<dy>,<dz>:<keV>` option
//! adds the same entry, after the file's and the `--tickle` entries of the
//! same frame, in option order (`add_particles`). A refused spawn (the layer
//! off, a zero direction, an energy ≤ 0, a full buffer) prints
//! `[particle] frame <f> <kind>: <reason>` to stderr.
//!
//! An `emitNucleon` entry emits a burst of `count` neutrons or protons
//! (subatomic task 3.32; `beam::emit`, the `wasm_emit_nucleon` call behind
//! the worker `emitNucleon` command and the Neutron_Source): `kind` is
//! `neutron`, `proton`, `n` or `p`, `spectrum` is `mono` (every nucleon at
//! `ke` keV), `thermal` or `ambe` (the kernel draws the energies), a zero
//! direction is isotropic, and `ke` may be absent for the two spectra:
//!
//! ```json
//! [{"atFrame": 0, "type": "emitNucleon", "kind": "neutron", "x": 700, "y": 780, "z": 0,
//!   "dx": 0, "dy": 0, "dz": 0, "spectrum": "thermal", "count": 4}]
//! ```
//!
//! The `--beam <frame>:<n|p>:<thermal|ambe|keV>:<x>,<y>,<z>:<dx>,<dy>,<dz>:<count>`
//! option adds the same entry, after the file's, the `--tickle` and the
//! `--particle` entries of the same frame (`add_beams`). A refused burst (the
//! layer off, a kind other than a nucleon, a mono energy ≤ 0) prints `[beam]
//! frame <f> <kind>: <reason>`; a full buffer drops the rest of a burst
//! silently and counts them in the `[particles]` line's `dropped`.
//!
//! An `addAtom` entry places one atom by proton count (Z_Placement,
//! subatomic-expansion task 13.3, Req 41.5; `atom_add::place_z`, the
//! `wasm_add_atom_z` call behind the worker `addAtomZ` command, which logs
//! its placements in this spelling). `"z"` is the coordinate, as in the
//! `particle` entry, so the counts are `protons` and `neutrons`; `neutrons`
//! (−1, Natural_Mode), the velocity (0), `charge` (0) and `tEff` (298 K) are
//! optional, the position is required:
//!
//! ```json
//! [{"atFrame": 12, "type": "addAtom", "protons": 118, "neutrons": 176, "x": 900, "y": 600, "z": 0,
//!   "vx": 0, "vy": 0, "vz": 0, "charge": 0, "tEff": 298}]
//! ```
//!
//! `protons` is an unsigned 32-bit integer and `neutrons` and `charge` are
//! 32-bit integers; the kernel decides the rest. Every entry prints
//! `[add] frame=<f> slot=<s> z=<Z> n=<N> q=<q> code=<c>` to stderr: the slot
//! and code 0, or slot −1 and the refusal code (`CompError`: 3, 4, 6, 7, 8,
//! 11, 12, 13 `noFreeSlot`, 14 `badInput`), with nothing placed.
//!
//! A `sceneBeam` entry is the Scene_Beam_Switch (subatomic-expansion task
//! 15.5, Req 52.1, 52.2; `beam::set_scene_beam`, the `wasm_scene_beam` call
//! behind the worker `sceneBeam` command, which logs it in this spelling):
//! `on` false stops the loaded scene's `Ignition::Beam` from frame f + 1 on,
//! true restarts it; a scene without a beam takes it and changes nothing:
//!
//! ```json
//! [{"atFrame": 90, "type": "sceneBeam", "on": false}]
//! ```
//!
//! Every entry prints `[beam] frame=<f> on=<true|false>` to stderr. The
//! `--scene-beam <frame>:<on|off>` option adds the same entry, after the
//! file's and the other options' entries of the same frame
//! (`add_scene_beams`).
//!
//! A command with `atFrame: f` is applied after `f` frames, before frame
//! f+1 is stepped and before a `--spark-at f` ignition; commands of the same
//! frame apply in file order. This is the order of `simCore.js` (due
//! commands, then the armed spark, then `step_frame`), so the same list sent
//! to the worker steps the same sequence (Req 4.4). Commands at frames ≥ the
//! run length never apply. Each command calls the kernel function of the
//! matching `wasm_*` export.
use super::single::LoadedScene;
use serde_json::Value;
use wasm_kernel::physics::atom_add::{self, NewAtomZ};
use wasm_kernel::physics::beam::{self, Beam, Spectrum};
use wasm_kernel::physics::composition_api::{self, Op};
use wasm_kernel::physics::particles::{self, ElectronEmission, Kind, PhotonEmission, Spawn};
use wasm_kernel::physics::*;

/// One user command.
#[derive(Debug, Clone, PartialEq)]
pub enum Command {
    /// `wasm_set_bath(t, morseScale)`; `morseScale` defaults to 1 as in the worker.
    Bath { t: f64, morse: f64 },
    /// `wasm_set_gamma(g)`.
    Gamma(f64),
    /// `wasm_set_config(name)`.
    Config(&'static str),
    /// The Spark button: `wasm_fire_ignition` (the scene's own ignition).
    Spark,
    /// `wasm_set_trap(trapId, slot, k, cap, tx, ty, c, vtx, vty)` with
    /// slot ≥ 0: `set_trap_damped` (c, vtx, vty 0 when absent).
    Trap { trap_id: usize, slot: usize, k: f64, cap: f64, tx: f64, ty: f64, c: f64, vtx: f64, vty: f64 },
    /// `wasm_set_group_trap(trapId, slots, k, cap, tx, ty, c, vtx, vty)`:
    /// `set_group_trap_damped`.
    GroupTrap { trap_id: usize, slots: Vec<u32>, k: f64, cap: f64, tx: f64, ty: f64, c: f64, vtx: f64, vty: f64 },
    /// `wasm_set_trap` with slot < 0: `clear_trap(trapId)`.
    ClearTrap(usize),
    /// `wasm_add_impulse(slot, dvx, dvy)`, Δv in pm/fs.
    Impulse { slot: usize, dvx: f64, dvy: f64 },
    /// `wasm_tickle(slot, op)`: queue a Composition_API op.
    Tickle { slot: usize, op: Op },
    /// `wasm_set_subatomic(on)`: the Subatomic_Layer on or off until the next load.
    Subatomic(bool),
    /// `wasm_set_decay_scale(s)`: the Decay_Clock factor (subatomic task 3.2).
    DecayScale(f64),
    /// `wasm_set_cross_section_scale(k)`: the Cross_Section_Scale (subatomic task 3.23).
    CrossSectionScale(f64),
    /// `wasm_set_range_scale(r)`: the Range_Scale (subatomic task 3.27).
    RangeScale(f64),
    /// `wasm_spawn_particle(...)`: one Radiation_Particle (subatomic task 3.5).
    Particle(Spawn),
    /// `wasm_emit_photon(...)`: one Photon_Source lamp/laser photon (task 5.6).
    EmitPhoton(PhotonEmission),
    /// `wasm_emit_electron(...)`: one Electron_Gun beam electron (task 7.3).
    EmitElectron(ElectronEmission),
    /// `wasm_emit_nucleon(...)`: a burst of neutrons or protons (subatomic task 3.32).
    Beam(Beam),
    /// `wasm_add_atom_z(...)`: one atom by proton count (Z_Placement, subatomic task 13.3).
    AddAtom(NewAtomZ),
    /// `wasm_scene_beam(on)`: the Scene_Beam_Switch (subatomic task 15.5).
    SceneBeam(bool),
}

/// A command and the frame it applies at.
#[derive(Debug, Clone, PartialEq)]
pub struct Timed {
    pub frame: u64,
    pub cmd:   Command,
}

fn bad(i: usize, msg: &str) -> String { format!("--commands: entry {i}: {msg}") }

fn num(v: &Value, key: &str, i: usize, ok: impl Fn(f64) -> bool) -> Result<f64, String> {
    match v.get(key).and_then(Value::as_f64) {
        Some(x) if x.is_finite() && ok(x) => Ok(x),
        _ => Err(bad(i, &format!("'{key}' must be a valid number"))),
    }
}

/// An unsigned slot index that fits the kernel's `u32` member slots.
fn slot_u32(v: &Value) -> Option<u32> { v.as_u64().and_then(|s| u32::try_from(s).ok()) }

/// `slots`: a non-empty array of unsigned slot indices.
fn slot_list(e: &Value, i: usize) -> Result<Vec<u32>, String> {
    e.get("slots").and_then(Value::as_array).filter(|a| !a.is_empty())
        .and_then(|a| a.iter().map(slot_u32).collect::<Option<Vec<u32>>>())
        .ok_or_else(|| bad(i, "'slots' must be a non-empty array of unsigned integers"))
}

/// `k`, `cap` (both ≥ 0), `tx`, `ty` of a trap.
fn spring(e: &Value, i: usize) -> Result<(f64, f64, f64, f64), String> {
    Ok((num(e, "k", i, |x| x >= 0.0)?, num(e, "cap", i, |x| x >= 0.0)?,
        num(e, "tx", i, |_| true)?, num(e, "ty", i, |_| true)?))
}

/// The optional damping `c` (≥ 0), `vtx`, `vty` of a trap; each absent one is 0.
fn damping(e: &Value, i: usize) -> Result<(f64, f64, f64), String> {
    let opt = |key: &str, ok: fn(f64) -> bool| if e.get(key).is_some() { num(e, key, i, ok) } else { Ok(0.0) };
    Ok((opt("c", |x| x >= 0.0)?, opt("vtx", |_| true)?, opt("vty", |_| true)?))
}

/// Exactly one of `slot` and `slots` is present.
fn one_of_slot_slots(e: &Value, i: usize, what: &str) -> Result<bool, String> {
    match (e.get("slot").is_some(), e.get("slots").is_some()) {
        (true, false) => Ok(true),
        (false, true) => Ok(false),
        _ => Err(bad(i, &format!("{what} needs exactly one of 'slot' or 'slots'"))),
    }
}

fn trap(e: &Value, i: usize) -> Result<Command, String> {
    let trap_id = e.get("trapId").and_then(Value::as_u64).filter(|&t| t < MAX_TRAPS as u64)
        .ok_or_else(|| bad(i, &format!("'trapId' must be an integer in 0..{MAX_TRAPS}")))? as usize;
    if one_of_slot_slots(e, i, "trap")? {
        let slot = e.get("slot").and_then(Value::as_i64)
            .ok_or_else(|| bad(i, "'slot' must be an integer (< 0 clears the trap)"))?;
        if slot < 0 { return Ok(Command::ClearTrap(trap_id)); }
        let (k, cap, tx, ty) = spring(e, i)?;
        let (c, vtx, vty) = damping(e, i)?;
        Ok(Command::Trap { trap_id, slot: slot as usize, k, cap, tx, ty, c, vtx, vty })
    } else {
        let slots = slot_list(e, i)?;
        let (k, cap, tx, ty) = spring(e, i)?;
        let (c, vtx, vty) = damping(e, i)?;
        Ok(Command::GroupTrap { trap_id, slots, k, cap, tx, ty, c, vtx, vty })
    }
}

/// One `Impulse` per slot, in list order.
fn impulses(e: &Value, i: usize) -> Result<Vec<Command>, String> {
    let slots = if one_of_slot_slots(e, i, "impulse")? {
        vec![e.get("slot").and_then(slot_u32).ok_or_else(|| bad(i, "'slot' must be an unsigned integer"))?]
    } else {
        slot_list(e, i)?
    };
    let (dvx, dvy) = (num(e, "dvx", i, |_| true)?, num(e, "dvy", i, |_| true)?);
    Ok(slots.into_iter().map(|s| Command::Impulse { slot: s as usize, dvx, dvy }).collect())
}

/// A `particle` entry: its kind name and finite numbers (the kernel decides
/// the rest).
fn particle(e: &Value, i: usize) -> Result<Spawn, String> {
    let kind = e.get("kind").and_then(Value::as_str).and_then(Kind::parse)
        .ok_or_else(|| bad(i, "'kind' must be one of photon, electron, positron, alpha, neutron, proton"))?;
    let any = |_: f64| true;
    let v = |k: [&str; 3]| -> Result<[f64; 3], String> { Ok([num(e, k[0], i, any)?, num(e, k[1], i, any)?, num(e, k[2], i, any)?]) };
    Ok(Spawn { kind, pos: v(["x", "y", "z"])?, dir: v(["dx", "dy", "dz"])?, ke_kev: num(e, "ke", i, any)? })
}

/// An `emitPhoton` entry: its position, laser direction (zero is an
/// isotropic lamp) and positive vacuum wavelength in nm.
fn photon(e: &Value, i: usize) -> Result<PhotonEmission, String> {
    let any = |_: f64| true;
    let v = |k: [&str; 3]| -> Result<[f64; 3], String> { Ok([num(e, k[0], i, any)?, num(e, k[1], i, any)?, num(e, k[2], i, any)?]) };
    let wavelength_nm = if e.get("wavelength").is_some() { num(e, "wavelength", i, |x| x > 0.0)? }
                        else { num(e, "wl", i, |x| x > 0.0)? };
    Ok(PhotonEmission { pos: v(["x", "y", "z"])?, dir: v(["dx", "dy", "dz"])?, wavelength_nm })
}

/// An `emitElectron` entry: its position, non-zero beam direction and
/// positive kinetic energy in keV.
fn electron(e: &Value, i: usize) -> Result<ElectronEmission, String> {
    let any = |_: f64| true;
    let v = |k: [&str; 3]| -> Result<[f64; 3], String> {
        Ok([
            num(e, k[0], i, any)?,
            num(e, k[1], i, any)?,
            num(e, k[2], i, any)?,
        ])
    };
    Ok(ElectronEmission {
        pos: v(["x", "y", "z"])?,
        dir: v(["dx", "dy", "dz"])?,
        ke_kev: num(e, "ke", i, |x| x > 0.0)?,
    })
}

/// An `emitNucleon` entry (task 3.32): a kind name or `n` / `p`, a spectrum
/// name, finite numbers (`ke` optional, 0 when absent) and an unsigned 32-bit
/// `count` (the kernel decides the rest).
fn nucleon_beam(e: &Value, i: usize) -> Result<Beam, String> {
    let kind = e.get("kind").and_then(Value::as_str).and_then(beam::parse_kind)
        .ok_or_else(|| bad(i, "'kind' must be neutron, proton, n, p or another particle kind"))?;
    let spectrum = e.get("spectrum").and_then(Value::as_str).and_then(Spectrum::parse)
        .ok_or_else(|| bad(i, "'spectrum' must be one of mono, thermal, ambe"))?;
    let any = |_: f64| true;
    let v = |k: [&str; 3]| -> Result<[f64; 3], String> { Ok([num(e, k[0], i, any)?, num(e, k[1], i, any)?, num(e, k[2], i, any)?]) };
    let ke_kev = if e.get("ke").is_some() { num(e, "ke", i, any)? } else { 0.0 };
    let count = e.get("count").and_then(Value::as_u64).and_then(|c| u32::try_from(c).ok())
        .ok_or_else(|| bad(i, "'count' must be an unsigned 32-bit integer"))?;
    Ok(Beam { kind, pos: v(["x", "y", "z"])?, dir: v(["dx", "dy", "dz"])?, spectrum, ke_kev, count })
}

/// An `addAtom` entry (task 13.3): `protons` an unsigned 32-bit integer,
/// `neutrons` and `charge` 32-bit integers (−1 and 0 when absent), a finite
/// position, and a finite velocity and `tEff` (0 and 298 when absent).
fn add_atom(e: &Value, i: usize) -> Result<NewAtomZ, String> {
    let any = |_: f64| true;
    let opt = |k: &str, d: f64| if e.get(k).is_some() { num(e, k, i, any) } else { Ok(d) };
    let int = |k: &str, d: i32| match e.get(k) {
        None => Ok(d),
        Some(v) => v.as_i64().and_then(|x| i32::try_from(x).ok()).ok_or_else(|| bad(i, &format!("'{k}' must be a 32-bit integer"))),
    };
    let z = e.get("protons").and_then(Value::as_u64).and_then(|p| u32::try_from(p).ok())
        .ok_or_else(|| bad(i, "'protons' must be an unsigned 32-bit integer"))?;
    Ok(NewAtomZ {
        pos: [num(e, "x", i, any)?, num(e, "y", i, any)?, num(e, "z", i, any)?],
        vel: [opt("vx", 0.0)?, opt("vy", 0.0)?, opt("vz", 0.0)?],
        z,
        n: int("neutrons", -1)?,
        q: int("charge", 0)?,
        t_eff: opt("tEff", 298.0)?,
    })
}

/// Parse a command list, stable-sorted by frame (file order within a frame).
pub fn parse(json: &str) -> Result<Vec<Timed>, String> {
    let v: Value = serde_json::from_str(json).map_err(|e| format!("--commands: JSON parse error: {e}"))?;
    let list = v.as_array().ok_or("--commands: expected a JSON array")?;
    let mut out = Vec::with_capacity(list.len());
    for (i, e) in list.iter().enumerate() {
        let frame = e.get("atFrame").and_then(Value::as_u64)
            .ok_or_else(|| bad(i, "'atFrame' must be an unsigned integer"))?;
        let cmd = match e.get("type").and_then(Value::as_str) {
            Some("bath") => Command::Bath {
                t: num(e, "t", i, |x| x >= 0.0)?,
                morse: if e.get("morseScale").is_some() { num(e, "morseScale", i, |x| x > 0.0)? } else { 1.0 },
            },
            Some("gamma") => Command::Gamma(num(e, "g", i, |x| x >= 0.0)?),
            Some("config") => {
                let n = e.get("name").and_then(Value::as_str).unwrap_or("");
                Command::Config(find_config(n).ok_or_else(|| bad(i, &unknown_config_msg(n)))?.name)
            }
            Some("spark") => Command::Spark,
            Some("trap") => trap(e, i)?,
            Some("impulse") => {
                out.extend(impulses(e, i)?.into_iter().map(|cmd| Timed { frame, cmd }));
                continue;
            }
            Some("tickle") => Command::Tickle {
                slot: e.get("slot").and_then(slot_u32).ok_or_else(|| bad(i, "'slot' must be an unsigned integer"))? as usize,
                op: e.get("op").and_then(Value::as_str).and_then(Op::parse)
                    .ok_or_else(|| bad(i, "'op' must be one of +e, -e, +p, -p, +n, -n"))?,
            },
            Some("subatomic") => Command::Subatomic(
                e.get("on").and_then(Value::as_bool).ok_or_else(|| bad(i, "'on' must be true or false"))?),
            Some("decayScale") => Command::DecayScale(num(e, "scale", i, |x| x >= 0.0)?),
            Some("crossSectionScale") => Command::CrossSectionScale(num(e, "scale", i, |x| x >= 0.0)?),
            Some("rangeScale") => Command::RangeScale(num(e, "scale", i, |x| x >= 0.0)?),
            Some("particle") => Command::Particle(particle(e, i)?),
            Some("emitPhoton") => Command::EmitPhoton(photon(e, i)?),
            Some("emitElectron") => Command::EmitElectron(electron(e, i)?),
            Some("emitNucleon") => Command::Beam(nucleon_beam(e, i)?),
            Some("addAtom") => Command::AddAtom(add_atom(e, i)?),
            Some("sceneBeam") => Command::SceneBeam(
                e.get("on").and_then(Value::as_bool).ok_or_else(|| bad(i, "'on' must be true or false"))?),
            other => return Err(bad(i, &format!(
                "unknown type {other:?} (bath, gamma, config, spark, trap, impulse, tickle, subatomic, decayScale, \
                 crossSectionScale, rangeScale, particle, emitPhoton, emitElectron, emitNucleon, addAtom, sceneBeam)"))),
        };
        out.push(Timed { frame, cmd });
    }
    out.sort_by_key(|t| t.frame);
    Ok(out)
}

/// Add the `--tickle` options to a parsed command list: each after the
/// entries of its frame, in option order (a stable sort by frame).
pub fn add_tickles(cmds: &mut Vec<Timed>, tickles: &[(u64, usize, Op)]) {
    cmds.extend(tickles.iter().map(|&(frame, slot, op)| Timed { frame, cmd: Command::Tickle { slot, op } }));
    cmds.sort_by_key(|t| t.frame);
}

/// Add the `--particle` options: each after the entries of its frame, in
/// option order (a stable sort by frame).
pub fn add_particles(cmds: &mut Vec<Timed>, spawns: &[(u64, Spawn)]) {
    cmds.extend(spawns.iter().map(|&(frame, s)| Timed { frame, cmd: Command::Particle(s) }));
    cmds.sort_by_key(|t| t.frame);
}

/// Add the `--beam` options (subatomic task 3.32): each after the entries of
/// its frame (the file's, `--tickle` and `--particle`), in option order.
pub fn add_beams(cmds: &mut Vec<Timed>, beams: &[(u64, Beam)]) {
    cmds.extend(beams.iter().map(|&(frame, b)| Timed { frame, cmd: Command::Beam(b) }));
    cmds.sort_by_key(|t| t.frame);
}

/// Add the `--decay-scale <frame>:<s>` options (subatomic task 3.23): each
/// after the entries of its frame, in option order (a stable sort by frame).
pub fn add_decay_scales(cmds: &mut Vec<Timed>, scales: &[(u64, f64)]) {
    cmds.extend(scales.iter().map(|&(frame, s)| Timed { frame, cmd: Command::DecayScale(s) }));
    cmds.sort_by_key(|t| t.frame);
}

/// Add the `--scene-beam <frame>:<on|off>` options (subatomic task 15.5):
/// each after the entries of its frame, in option order (a stable sort by frame).
pub fn add_scene_beams(cmds: &mut Vec<Timed>, switches: &[(u64, bool)]) {
    cmds.extend(switches.iter().map(|&(frame, on)| Timed { frame, cmd: Command::SceneBeam(on) }));
    cmds.sort_by_key(|t| t.frame);
}

/// Read and parse a `--commands` file.
pub fn load(path: &str) -> Result<Vec<Timed>, String> {
    let s = std::fs::read_to_string(path).map_err(|e| format!("Cannot read {path}: {e}"))?;
    parse(&s)
}

/// Apply one command to the run state. Returns the stderr line of a rejected
/// tickle or particle, and of every `addAtom` (`[add]`) and `sceneBeam`
/// (`[beam] frame=… on=…`), else None.
pub fn apply(st: &mut State, scene: &LoadedScene, cmd: &Command) -> Option<String> {
    if let Command::SceneBeam(on) = cmd {
        beam::set_scene_beam(st, *on);
        return Some(format!("[beam] frame={} on={on}", st.frame_count));
    }
    if let Command::AddAtom(a) = cmd {
        let (slot, code) = atom_add::place_z(st, a).map_or_else(|e| (-1, e.code()), |s| (s as i64, 0));
        return Some(format!("[add] frame={} slot={slot} z={} n={} q={} code={code}", st.frame_count, a.z, a.n, a.q));
    }
    if let Command::Tickle { slot, op } = cmd {
        let e = composition_api::tickle(st, *slot, *op).err()?;
        return Some(format!("[tickle] frame {} slot {slot} {}: {}", st.frame_count, op.name(), e.name()));
    }
    if let Command::Particle(s) = cmd {
        let e = particles::inject(st, s).err()?;
        return Some(format!("[particle] frame {} {}: {}", st.frame_count, s.kind.name(), e.name()));
    }
    if let Command::EmitPhoton(e) = cmd {
        let why = particles::emit_photon(st, e).err()?;
        return Some(format!("[photon] frame {} {} nm: {}", st.frame_count, e.wavelength_nm, why.name()));
    }
    if let Command::EmitElectron(e) = cmd {
        let why = particles::emit_electron(st, e).err()?;
        return Some(format!(
            "[electron] frame {} {} keV: {}",
            st.frame_count,
            e.ke_kev,
            why.name()
        ));
    }
    if let Command::Beam(b) = cmd {
        let e = beam::emit(st, b).err()?;
        return Some(format!("[beam] frame {} {}: {}", st.frame_count, b.kind.name(), e.name()));
    }
    match cmd {
        Command::Bath { t, morse } => set_bath(st, *t, *morse),
        Command::Gamma(g) => set_gamma(st, *g),
        Command::Config(name) => { let _ = st.set_config(name); }
        Command::Spark => scene.fire(st, None),
        // An inactive slot or an empty group leaves the trap row unchanged.
        Command::Trap { trap_id, slot, k, cap, tx, ty, c, vtx, vty } => {
            set_trap_damped(st, *trap_id, *slot, *k, *cap, *tx, *ty, Damping { c: *c, vtx: *vtx, vty: *vty });
        }
        Command::GroupTrap { trap_id, slots, k, cap, tx, ty, c, vtx, vty } => {
            set_group_trap_damped(st, *trap_id, slots, *k, *cap, *tx, *ty, Damping { c: *c, vtx: *vtx, vty: *vty });
        }
        Command::ClearTrap(trap_id) => clear_trap(st, *trap_id),
        Command::Impulse { slot, dvx, dvy } => add_impulse(st, *slot, *dvx, *dvy),
        Command::Subatomic(on) => composition_api::set_layer(st, *on),
        Command::DecayScale(s) => {
            decay::set_scale(st, *s);
        }
        Command::CrossSectionScale(k) => {
            capture::set_scale(st, *k);
        }
        Command::RangeScale(r) => {
            stopping::set_range_scale(st, *r);
        }
        Command::Tickle { .. }
        | Command::Particle(_)
        | Command::EmitPhoton(_)
        | Command::EmitElectron(_)
        | Command::Beam(_)
        | Command::AddAtom(_)
        | Command::SceneBeam(_) => {}
    }
    None
}


#[cfg(test)]
mod tests {
    use super::*;
    use wasm_kernel::physics::traps::{TRAP_ACTIVE, TRAP_ARG0, TRAP_ARG1, TRAP_C, TRAP_KIND, TRAP_TX, TRAP_VTX, TRAP_VTY,
                                      KIND_GROUP, KIND_SINGLE};
    use wasm_kernel::scenes::{find_scene, load_scene_by_id_seeded};

    #[test]
    fn parses_worker_shapes_and_sorts_stably() {
        let c = parse(r#"[{"atFrame":5,"type":"spark"},{"atFrame":2,"type":"bath","t":500},
                          {"atFrame":2,"type":"gamma","g":0.1},{"atFrame":0,"type":"config","name":"so-quench"}]"#).unwrap();
        assert_eq!(c, vec![
            Timed { frame: 0, cmd: Command::Config("so-quench") },
            Timed { frame: 2, cmd: Command::Bath { t: 500.0, morse: 1.0 } },
            Timed { frame: 2, cmd: Command::Gamma(0.1) },
            Timed { frame: 5, cmd: Command::Spark },
        ]);
    }

    #[test]
    fn accepts_trap_and_impulse() {
        let c = parse(r#"[
            {"atFrame":40,"type":"trap","trapId":0,"slot":-1,"k":0,"cap":0,"tx":0,"ty":0},
            {"atFrame":12,"type":"trap","trapId":0,"slot":3,"k":0.5,"cap":1.5,"tx":1200,"ty":800},
            {"atFrame":12,"type":"trap","trapId":15,"slots":[4,5,6],"k":0.25,"cap":0.03,"tx":-10.5,"ty":900},
            {"atFrame":50,"type":"impulse","slot":3,"dvx":10,"dvy":0},
            {"atFrame":41,"type":"trap","trapId":15,"slot":-2},
            {"atFrame":50,"type":"impulse","slots":[6,4],"dvx":-1.5,"dvy":2},
            {"atFrame":40,"type":"trap","trapId":2,"slot":1,"k":0.16,"cap":30,"tx":5,"ty":6,"c":0.8,"vtx":-3.5,"vty":2},
            {"atFrame":40,"type":"trap","trapId":3,"slots":[1,2],"k":0.16,"cap":30,"tx":5,"ty":6,"c":3.4}]"#).unwrap();
        let undamped = |trap_id, slot, k, cap, tx, ty| Command::Trap { trap_id, slot, k, cap, tx, ty, c: 0.0, vtx: 0.0, vty: 0.0 };
        assert_eq!(c, vec![
            Timed { frame: 12, cmd: undamped(0, 3, 0.5, 1.5, 1200.0, 800.0) },
            Timed { frame: 12, cmd: Command::GroupTrap { trap_id: 15, slots: vec![4, 5, 6], k: 0.25, cap: 0.03, tx: -10.5, ty: 900.0,
                                                         c: 0.0, vtx: 0.0, vty: 0.0 } },
            Timed { frame: 40, cmd: Command::ClearTrap(0) },
            Timed { frame: 40, cmd: Command::Trap { trap_id: 2, slot: 1, k: 0.16, cap: 30.0, tx: 5.0, ty: 6.0, c: 0.8, vtx: -3.5, vty: 2.0 } },
            Timed { frame: 40, cmd: Command::GroupTrap { trap_id: 3, slots: vec![1, 2], k: 0.16, cap: 30.0, tx: 5.0, ty: 6.0,
                                                         c: 3.4, vtx: 0.0, vty: 0.0 } },
            Timed { frame: 41, cmd: Command::ClearTrap(15) },
            Timed { frame: 50, cmd: Command::Impulse { slot: 3, dvx: 10.0, dvy: 0.0 } },
            Timed { frame: 50, cmd: Command::Impulse { slot: 6, dvx: -1.5, dvy: 2.0 } },
            Timed { frame: 50, cmd: Command::Impulse { slot: 4, dvx: -1.5, dvy: 2.0 } },
        ]);
    }

    #[test]
    fn rejects_malformed_entries() {
        let trap = r#""type":"trap","trapId":0,"k":0.5,"cap":1.5,"tx":0,"ty":0"#;
        let imp = r#""type":"impulse","dvx":1,"dvy":0"#;
        let cases = [
            r#"{}"#.to_string(), r#"[{"type":"spark"}]"#.into(), r#"[{"atFrame":-1,"type":"spark"}]"#.into(),
            r#"[{"atFrame":1,"type":"bath"}]"#.into(), r#"[{"atFrame":1,"type":"gamma","g":-1}]"#.into(),
            r#"[{"atFrame":1,"type":"config","name":"bogus"}]"#.into(), r#"[{"atFrame":1,"type":"bogus"}]"#.into(),
            // trap: id, slot/slots, spring fields
            r#"[{"atFrame":1,"type":"trap","slot":0,"k":0.5,"cap":1.5,"tx":0,"ty":0}]"#.into(),
            r#"[{"atFrame":1,"type":"trap","trapId":16,"slot":0,"k":0.5,"cap":1.5,"tx":0,"ty":0}]"#.into(),
            r#"[{"atFrame":1,"type":"trap","trapId":-1,"slot":-1}]"#.into(),
            r#"[{"atFrame":1,"type":"trap","trapId":0}]"#.into(),
            format!(r#"[{{"atFrame":1,{trap}}}]"#),
            format!(r#"[{{"atFrame":1,{trap},"slot":0,"slots":[1]}}]"#),
            format!(r#"[{{"atFrame":1,{trap},"slot":1.5}}]"#),
            format!(r#"[{{"atFrame":1,{trap},"slot":"3"}}]"#),
            format!(r#"[{{"atFrame":1,{trap},"slots":[]}}]"#),
            format!(r#"[{{"atFrame":1,{trap},"slots":[1,-2]}}]"#),
            format!(r#"[{{"atFrame":1,{trap},"slots":[1,4294967296]}}]"#),
            format!(r#"[{{"atFrame":1,{trap},"slots":3}}]"#),
            r#"[{"atFrame":1,"type":"trap","trapId":0,"slot":0,"cap":1.5,"tx":0,"ty":0}]"#.into(),
            r#"[{"atFrame":1,"type":"trap","trapId":0,"slot":0,"k":0.5,"cap":-1,"tx":0,"ty":0}]"#.into(),
            r#"[{"atFrame":1,"type":"trap","trapId":0,"slot":0,"k":0.5,"cap":1.5,"tx":"x","ty":0}]"#.into(),
            r#"[{"atFrame":1,"type":"trap","trapId":0,"slots":[1],"k":0.5,"cap":1.5,"tx":0}]"#.into(),
            r#"[{"atFrame":1,"type":"trap","trapId":0,"slot":0,"k":0.5,"cap":1.5,"tx":1e999,"ty":0}]"#.into(),
            // optional damping: c ≥ 0, every given value a finite number
            format!(r#"[{{"atFrame":1,{trap},"slot":0,"c":-0.1}}]"#),
            format!(r#"[{{"atFrame":1,{trap},"slots":[0],"c":"1"}}]"#),
            format!(r#"[{{"atFrame":1,{trap},"slot":0,"c":1,"vtx":null}}]"#),
            format!(r#"[{{"atFrame":1,{trap},"slot":0,"vty":1e999}}]"#),
            // impulse: slot/slots, Δv
            format!(r#"[{{"atFrame":1,{imp}}}]"#),
            format!(r#"[{{"atFrame":1,{imp},"slot":-1}}]"#),
            format!(r#"[{{"atFrame":1,{imp},"slot":0,"slots":[1]}}]"#),
            format!(r#"[{{"atFrame":1,{imp},"slots":[0,"a"]}}]"#),
            r#"[{"atFrame":1,"type":"impulse","slot":0,"dvx":1}]"#.into(),
            r#"[{"atFrame":1,"type":"impulse","slots":[0],"dvx":null,"dvy":0}]"#.into(),
        ];
        for bad in &cases {
            let e = parse(bad).expect_err(bad);
            assert!(e.starts_with("--commands: "), "{bad}: {e}");
        }
        // A valid entry after a bad one does not hide the bad one's index.
        let e = parse(&format!(r#"[{{"atFrame":1,"type":"spark"}},{{"atFrame":1,{trap}}}]"#)).unwrap_err();
        assert!(e.contains("entry 1"), "{e}");
    }

    /// subatomic-expansion task 1.9: `tickle` entries parse by slot and op
    /// name, malformed ones name their entry, and the `--tickle` options go
    /// after the file's entries of their frame, in option order.
    #[test]
    fn parses_tickle_entries_and_merges_the_options() {
        let mut c = parse(r#"[{"atFrame":4,"type":"tickle","slot":3,"op":"+p"},{"atFrame":1,"type":"spark"},
                              {"atFrame":4,"type":"tickle","slot":0,"op":"-e","atom":7}]"#).unwrap();
        let t = |frame, slot, op| Timed { frame, cmd: Command::Tickle { slot, op } };
        assert_eq!(c, vec![Timed { frame: 1, cmd: Command::Spark }, t(4, 3, Op::AddP), t(4, 0, Op::RemoveE)]);
        add_tickles(&mut c, &[(4, 5, Op::AddN), (0, 1, Op::RemoveN), (4, 2, Op::AddE)]);
        assert_eq!(c, vec![t(0, 1, Op::RemoveN), Timed { frame: 1, cmd: Command::Spark }, t(4, 3, Op::AddP),
                           t(4, 0, Op::RemoveE), t(4, 5, Op::AddN), t(4, 2, Op::AddE)]);
        for bad in [r#"[{"atFrame":1,"type":"tickle","op":"+e"}]"#, r#"[{"atFrame":1,"type":"tickle","slot":-1,"op":"+e"}]"#,
                    r#"[{"atFrame":1,"type":"tickle","slot":1}]"#, r#"[{"atFrame":1,"type":"tickle","slot":1,"op":"e"}]"#,
                    r#"[{"atFrame":1,"type":"tickle","slot":1,"op":2}]"#] {
            let e = parse(bad).expect_err(bad);
            assert!(e.starts_with("--commands: entry 0: "), "{bad}: {e}");
        }
    }

    /// subatomic-expansion task 3.5: a `particle` entry parses its kind name
    /// and numbers, the `--particle` options go after the entries of their
    /// frame, and `apply` spawns through `particles::inject` or prints the
    /// refusal.
    #[test]
    fn particle_entries_spawn_or_name_the_refusal() {
        let mut c = parse(r#"[{"atFrame":2,"type":"particle","kind":"alpha","x":900,"y":600,"z":0,"dx":2,"dy":0,"dz":0,
                              "ke":5000},{"atFrame":0,"type":"spark"}]"#).unwrap();
        let a = Spawn { kind: Kind::Alpha, pos: [900.0, 600.0, 0.0], dir: [2.0, 0.0, 0.0], ke_kev: 5000.0 };
        let n = Spawn { kind: Kind::Neutron, ke_kev: 2.53e-5, ..a };
        assert_eq!(c, vec![Timed { frame: 0, cmd: Command::Spark }, Timed { frame: 2, cmd: Command::Particle(a) }]);
        add_particles(&mut c, &[(2, n), (1, a)]);
        assert_eq!(c.iter().map(|t| t.frame).collect::<Vec<_>>(), [0, 1, 2, 2]);
        assert_eq!(c[3].cmd, Command::Particle(n));
        for bad in [r#"[{"atFrame":1,"type":"particle","kind":"muon","x":0,"y":0,"z":0,"dx":1,"dy":0,"dz":0,"ke":1}]"#,
                    r#"[{"atFrame":1,"type":"particle","kind":"alpha","x":0,"y":0,"dx":1,"dy":0,"dz":0,"ke":1}]"#,
                    r#"[{"atFrame":1,"type":"particle","kind":"alpha","x":0,"y":0,"z":0,"dx":1,"dy":0,"dz":0}]"#] {
            assert!(parse(bad).unwrap_err().starts_with("--commands: entry 0: '"), "{bad}");
        }
        let (mut st, scene) = knallgas();
        let refused = apply(&mut st, &scene, &Command::Particle(a));
        assert_eq!(refused.as_deref(), Some("[particle] frame 0 alpha: layerOff"));
        composition_api::set_layer(&mut st, true);
        assert_eq!(apply(&mut st, &scene, &Command::Particle(a)), None);
        let zero = Spawn { dir: [0.0; 3], ..a };
        assert_eq!(apply(&mut st, &scene, &Command::Particle(zero)).as_deref(), Some("[particle] frame 0 alpha: badDirection"));
        assert_eq!((st.particles.n, st.particles.next_id, st.particles.dir[0]), (1, 1, 1.0));
    }

    #[test]
    fn emit_photon_entries_convert_wavelength_and_name_refusals() {
        let c = parse(r#"[{"atFrame":2,"type":"emitPhoton","x":300,"y":600,"z":0,
                              "dx":1,"dy":0,"dz":0,"wavelength":589}]"#).unwrap();
        let e = PhotonEmission { pos: [300.0, 600.0, 0.0], dir: [1.0, 0.0, 0.0], wavelength_nm: 589.0 };
        assert_eq!(c, vec![Timed { frame: 2, cmd: Command::EmitPhoton(e) }]);
        for bad in [r#"[{"atFrame":1,"type":"emitPhoton","x":0,"y":0,"z":0,"dx":1,"dy":0,"dz":0,"wavelength":0}]"#,
                    r#"[{"atFrame":1,"type":"emitPhoton","x":0,"y":0,"z":0,"dx":1,"dy":0,"dz":0}]"#] {
            assert!(parse(bad).is_err(), "{bad}");
        }
        let (mut st, scene) = knallgas();
        assert_eq!(apply(&mut st, &scene, &Command::EmitPhoton(e)).as_deref(), Some("[photon] frame 0 589 nm: layerOff"));
        composition_api::set_layer(&mut st, true);
        assert_eq!(apply(&mut st, &scene, &Command::EmitPhoton(e)), None);
        assert!((st.particles.ke[0] - excitation::HC_EV_NM / 589.0 * 1e-3).abs() < 1e-15);
    }

    #[test]
    fn emit_electron_entries_inject_the_chosen_beam_and_name_refusals() {
        let c = parse(
            r#"[{"atFrame":2,"type":"emitElectron","x":300,"y":600,"z":0,
                              "dx":2,"dy":0,"dz":0,"ke":100}]"#,
        )
        .unwrap();
        let e = ElectronEmission {
            pos: [300.0, 600.0, 0.0],
            dir: [2.0, 0.0, 0.0],
            ke_kev: 100.0,
        };
        assert_eq!(
            c,
            vec![Timed {
                frame: 2,
                cmd: Command::EmitElectron(e)
            }]
        );
        for bad in [
            r#"[{"atFrame":1,"type":"emitElectron","x":0,"y":0,"z":0,"dx":1,"dy":0,"dz":0,"ke":0}]"#,
            r#"[{"atFrame":1,"type":"emitElectron","x":0,"y":0,"z":0,"dx":1,"dy":0,"dz":0}]"#,
        ] {
            assert!(parse(bad).is_err(), "{bad}");
        }
        let (mut st, scene) = knallgas();
        assert_eq!(
            apply(&mut st, &scene, &Command::EmitElectron(e)).as_deref(),
            Some("[electron] frame 0 100 keV: layerOff")
        );
        composition_api::set_layer(&mut st, true);
        assert_eq!(apply(&mut st, &scene, &Command::EmitElectron(e)), None);
        assert_eq!(
            (
                st.particles.n,
                st.particles.kind[0],
                st.particles.ke[0],
                st.particles.dir[0]
            ),
            (1, Kind::Electron as u8, 100.0, 1.0)
        );
        assert_ne!(
            st.particles.tag[0], 0,
            "the gun takes the external deposition path"
        );
    }

    /// subatomic-expansion task 3.32: an `emitNucleon` entry parses the
    /// worker's logged shape (`ke` optional), the `--beam` options follow the
    /// `--particle` ones of their frame, and `apply` emits the burst through
    /// `beam::emit` or prints the refusal.
    #[test]
    fn emit_nucleon_entries_emit_or_name_the_refusal() {
        let mut c = parse(r#"[{"atFrame":2,"type":"emitNucleon","kind":"neutron","x":700,"y":780,"z":0,"dx":0,"dy":0,"dz":0,
                              "spectrum":"thermal","count":3},{"atFrame":2,"type":"emitNucleon","kind":"p","x":700,"y":780,
                              "z":0,"dx":1,"dy":0,"dz":0,"spectrum":"mono","ke":2e4,"count":1}]"#).unwrap();
        let n = Beam { kind: Kind::Neutron, pos: [700.0, 780.0, 0.0], dir: [0.0; 3], spectrum: Spectrum::Thermal, ke_kev: 0.0, count: 3 };
        let p = Beam { kind: Kind::Proton, dir: [1.0, 0.0, 0.0], spectrum: Spectrum::Mono, ke_kev: 2e4, count: 1, ..n };
        assert_eq!(c, vec![Timed { frame: 2, cmd: Command::Beam(n) }, Timed { frame: 2, cmd: Command::Beam(p) }]);
        let a = Spawn { kind: Kind::Alpha, pos: [1.0, 2.0, 0.0], dir: [1.0, 0.0, 0.0], ke_kev: 5.0 };
        add_particles(&mut c, &[(2, a)]);
        add_beams(&mut c, &[(1, p), (2, n)]);
        let kinds: Vec<_> = c.iter().map(|t| (t.frame, matches!(t.cmd, Command::Beam(_)))).collect();
        assert_eq!(kinds, [(1, true), (2, true), (2, true), (2, false), (2, true)]);
        for bad in [r#"[{"atFrame":1,"type":"emitNucleon","kind":"n","x":0,"y":0,"z":0,"dx":0,"dy":0,"dz":0,"count":1}]"#,
                    r#"[{"atFrame":1,"type":"emitNucleon","kind":"n","x":0,"y":0,"z":0,"dx":0,"dy":0,"dz":0,"spectrum":"fast","count":1}]"#,
                    r#"[{"atFrame":1,"type":"emitNucleon","kind":"n","x":0,"y":0,"z":0,"dx":0,"dy":0,"dz":0,"spectrum":"ambe"}]"#,
                    r#"[{"atFrame":1,"type":"emitNucleon","kind":"n","x":0,"y":0,"z":0,"dx":0,"dy":0,"dz":0,"spectrum":"ambe","count":-1}]"#,
                    r#"[{"atFrame":1,"type":"emitNucleon","kind":"muon","x":0,"y":0,"z":0,"dx":0,"dy":0,"dz":0,"spectrum":"ambe","count":1}]"#] {
            assert!(parse(bad).unwrap_err().starts_with("--commands: entry 0: '"), "{bad}");
        }
        let (mut st, scene) = knallgas();
        assert_eq!(apply(&mut st, &scene, &Command::Beam(n)).as_deref(), Some("[beam] frame 0 neutron: layerOff"));
        composition_api::set_layer(&mut st, true);
        assert_eq!(apply(&mut st, &scene, &Command::Beam(n)), None);
        let alpha = Beam { kind: Kind::Alpha, ..p };
        assert_eq!(apply(&mut st, &scene, &Command::Beam(alpha)).as_deref(), Some("[beam] frame 0 alpha: badKind"));
        let cold = Beam { ke_kev: 0.0, ..p };
        assert_eq!(apply(&mut st, &scene, &Command::Beam(cold)).as_deref(), Some("[beam] frame 0 proton: badEnergy"));
        assert_eq!((st.particles.n, st.particles.next_id), (3, 3));
    }

    /// subatomic-expansion task 3.2: a `decayScale` entry parses a finite
    /// scale ≥ 0 and sets the Decay_Clock factor where it stands in the list.
    #[test]
    fn decay_scale_entries_set_the_decay_clock() {
        let c = parse(r#"[{"atFrame":2,"type":"decayScale","scale":1e22},{"atFrame":0,"type":"decayScale","scale":0}]"#).unwrap();
        assert_eq!(c, vec![Timed { frame: 0, cmd: Command::DecayScale(0.0) }, Timed { frame: 2, cmd: Command::DecayScale(1e22) }]);
        for bad in [r#"[{"atFrame":1,"type":"decayScale","scale":-1}]"#, r#"[{"atFrame":1,"type":"decayScale"}]"#] {
            assert!(parse(bad).unwrap_err().starts_with("--commands: entry 0: 'scale'"), "{bad}");
        }
        let (mut st, scene) = knallgas();
        assert_eq!((apply(&mut st, &scene, &c[1].cmd), st.decay_scale), (None, 1e22));
    }

    /// subatomic-expansion task 3.23: a `crossSectionScale` entry parses a
    /// finite scale ≥ 0 and sets the Cross_Section_Scale; `--decay-scale
    /// <frame>:<s>` entries follow the file's entries of their frame.
    #[test]
    fn cross_section_scale_entries_and_timed_decay_scales() {
        let mut c = parse(r#"[{"atFrame":3,"type":"crossSectionScale","scale":5e6},{"atFrame":1,"type":"spark"}]"#).unwrap();
        assert_eq!(c[1], Timed { frame: 3, cmd: Command::CrossSectionScale(5e6) });
        for bad in [r#"[{"atFrame":1,"type":"crossSectionScale","scale":-1}]"#, r#"[{"atFrame":1,"type":"crossSectionScale"}]"#] {
            assert!(parse(bad).unwrap_err().starts_with("--commands: entry 0: 'scale'"), "{bad}");
        }
        let (mut st, scene) = knallgas();
        assert_eq!(st.xs_scale, 1.0);
        assert_eq!((apply(&mut st, &scene, &c[1].cmd), st.xs_scale), (None, 5e6));
        // Task 3.27: a `rangeScale` entry sets the Range_Scale (finite, ≥ 0).
        let r = parse(r#"[{"atFrame":2,"type":"rangeScale","scale":0}]"#).unwrap();
        assert_eq!(r[0], Timed { frame: 2, cmd: Command::RangeScale(0.0) });
        assert!(parse(r#"[{"atFrame":1,"type":"rangeScale","scale":-1}]"#).unwrap_err().starts_with("--commands: entry 0: 'scale'"));
        assert_eq!(st.range_scale, stopping::RANGE_SCALE_DEFAULT);
        assert_eq!((apply(&mut st, &scene, &r[0].cmd), st.range_scale), (None, 0.0));
        add_decay_scales(&mut c, &[(3, 1e22), (0, 0.0)]);
        assert_eq!(c.iter().map(|t| (t.frame, t.cmd.clone())).collect::<Vec<_>>(),
                   vec![(0, Command::DecayScale(0.0)), (1, Command::Spark), (3, Command::CrossSectionScale(5e6)),
                        (3, Command::DecayScale(1e22))]);
    }

    /// A tickle queues the op with the layer on; with it off it changes
    /// nothing and returns the stderr line naming the reason.
    #[test]
    fn applies_a_tickle_through_the_queue() {
        let (mut st, scene) = knallgas();
        let s = st.slots[0];
        let tick = Command::Tickle { slot: s, op: Op::AddN };
        assert_eq!(apply(&mut st, &scene, &tick), Some(format!("[tickle] frame 0 slot {s} +n: layerOff")));
        assert_eq!(st.n_pending, 0);
        composition_api::set_layer(&mut st, true);
        assert_eq!(apply(&mut st, &scene, &tick), None);
        assert_eq!(st.n_pending, 1);
        let bad = Command::Tickle { slot: MAX_ATOMS, op: Op::AddE };
        assert_eq!(apply(&mut st, &scene, &bad), Some(format!("[tickle] frame 0 slot {MAX_ATOMS} +e: badSlot")));
        step_frame_inner(&mut st);
        assert_eq!((st.n_pending, st.n_comp), (0, 1));
        // Task 3.19: an unbound or unlisted target is queued (task 11.4 refused it).
        let h = st.slots.iter().copied().find(|&k| st.comp.z[k] == 1 && st.comp.n[k] < 0).unwrap();
        let line = |st: &mut State, op| apply(st, &scene, &Command::Tickle { slot: h, op }).unwrap_or_default();
        assert_eq!(line(&mut st, Op::RemoveN), format!("[tickle] frame 1 slot {h} -n: nNegative"));
        assert_eq!(line(&mut st, Op::AddP), "", "²He is queued");
        assert_eq!(line(&mut st, Op::RemoveP), "", "and back to ¹H");
        for k in 0..3 { assert_eq!(line(&mut st, Op::AddN), "", "+n {k}: ²H, ³H, then ⁴H"); }
        assert_eq!(st.n_pending, 5);
    }

    /// subatomic-expansion task 1.13: a `subatomic` entry parses by `on`,
    /// turns the layer on or off where it stands in the list, and a run that
    /// turns it on mid-run then tickles equals the same tickle with the layer
    /// on from the load (the layer adds nothing else yet); off drops the queue.
    #[test]
    fn subatomic_entries_switch_the_layer_mid_run() {
        let s0 = knallgas().0.slots[0];
        let c = parse(&format!(r#"[{{"atFrame":3,"type":"subatomic","on":true}},{{"atFrame":1,"type":"tickle","slot":{s0},"op":"+n"}},
                          {{"atFrame":3,"type":"tickle","slot":{s0},"op":"+n"}},{{"atFrame":7,"type":"subatomic","on":false}}]"#)).unwrap();
        let tick = Command::Tickle { slot: s0, op: Op::AddN };
        assert_eq!(c, vec![Timed { frame: 1, cmd: tick.clone() }, Timed { frame: 3, cmd: Command::Subatomic(true) },
                           Timed { frame: 3, cmd: tick.clone() }, Timed { frame: 7, cmd: Command::Subatomic(false) }]);
        for bad in [r#"[{"atFrame":1,"type":"subatomic"}]"#, r#"[{"atFrame":1,"type":"subatomic","on":1}]"#,
                    r#"[{"atFrame":1,"type":"subatomic","on":"true"}]"#] {
            let e = parse(bad).expect_err(bad);
            assert!(e.starts_with("--commands: entry 0: "), "{bad}: {e}");
        }
        let run = |cmds: &[Timed], on_at_load: bool| {
            let (mut st, scene) = knallgas();
            if on_at_load { composition_api::set_layer(&mut st, true); }
            let (mut next, mut rejected) = (0, Vec::new());
            for k in 0..10 {
                while let Some(c) = cmds.get(next).filter(|c| c.frame <= k) {
                    rejected.extend(apply(&mut st, &scene, &c.cmd));
                    next += 1;
                }
                step_frame_inner(&mut st);
            }
            (bits(&st.atoms), st.comp.n[s0], st.subatomic, rejected)
        };
        let mid = run(&c, false);
        assert_eq!(mid.3, vec![format!("[tickle] frame 1 slot {s0} +n: layerOff")], "before the switch");
        assert!(!mid.2, "switched off at frame 7");
        let ref_run = run(&[Timed { frame: 3, cmd: tick.clone() }], true);
        assert_eq!((&mid.0, mid.1), (&ref_run.0, ref_run.1), "mid-run switch = layer on from the load");
        assert_ne!(mid.0, run(&[], false).0, "the tickle changed the run");
        // Off drops an op queued in the same frame.
        let (mut st, scene) = knallgas();
        apply(&mut st, &scene, &Command::Subatomic(true));
        assert_eq!(apply(&mut st, &scene, &tick), None);
        apply(&mut st, &scene, &Command::Subatomic(false));
        assert_eq!((st.subatomic, st.n_pending), (false, 0));
    }

    /// subatomic-expansion task 13.3: an `addAtom` entry parses the worker's
    /// logged shape (the counts spelled out, the defaults −1, 0, 0, 298), a
    /// malformed one names its entry, and `apply` places through
    /// `atom_add::place_z` with the layer off and prints the `[add]` line,
    /// the slot or the refusal code.
    #[test]
    fn add_atom_entries_place_by_proton_count() {
        let c = parse(r#"[{"atFrame":3,"type":"addAtom","protons":118,"neutrons":176,"x":900,"y":600,"z":0,
                          "vx":0.5,"vy":0,"vz":-1,"charge":1,"tEff":500,"id":42},
                         {"atFrame":1,"type":"addAtom","protons":54,"x":100,"y":200,"z":-5}]"#).unwrap();
        let og = NewAtomZ { pos: [900.0, 600.0, 0.0], vel: [0.5, 0.0, -1.0], z: 118, n: 176, q: 1, t_eff: 500.0 };
        let xe = NewAtomZ { pos: [100.0, 200.0, -5.0], vel: [0.0; 3], z: 54, n: -1, q: 0, t_eff: 298.0 };
        assert_eq!(c, vec![Timed { frame: 1, cmd: Command::AddAtom(xe) }, Timed { frame: 3, cmd: Command::AddAtom(og) }]);
        let base = r#""type":"addAtom","x":0,"y":0,"z":0"#;
        for bad in [format!(r#"[{{"atFrame":1,{base}}}]"#), format!(r#"[{{"atFrame":1,{base},"protons":-1}}]"#),
                    format!(r#"[{{"atFrame":1,{base},"protons":1.5}}]"#), format!(r#"[{{"atFrame":1,{base},"protons":4294967296}}]"#),
                    format!(r#"[{{"atFrame":1,{base},"protons":1,"neutrons":0.5}}]"#),
                    format!(r#"[{{"atFrame":1,{base},"protons":1,"charge":"1"}}]"#),
                    format!(r#"[{{"atFrame":1,{base},"protons":1,"charge":2147483648}}]"#),
                    format!(r#"[{{"atFrame":1,{base},"protons":1,"tEff":null}}]"#),
                    r#"[{"atFrame":1,"type":"addAtom","protons":1,"x":0,"y":0}]"#.into()] {
            assert!(parse(&bad).unwrap_err().starts_with("--commands: entry 0: '"), "{bad}");
        }
        let (mut st, scene) = knallgas();
        assert!(!st.subatomic, "knallgas loads with the layer off");
        let n = st.n_atoms;
        assert_eq!(apply(&mut st, &scene, &Command::AddAtom(og)).unwrap(), format!("[add] frame=0 slot={n} z=118 n=176 q=1 code=0"));
        assert_eq!((st.n_atoms, st.comp.z[n], st.comp.n[n], st.comp.ne[n], st.comp.unsupported[n]), (n + 1, 118, 176, 117, true));
        let refused = NewAtomZ { z: 1, n: 3, ..og };
        assert_eq!(apply(&mut st, &scene, &Command::AddAtom(refused)).unwrap(), "[add] frame=0 slot=-1 z=1 n=3 q=1 code=11");
        step_frame_inner(&mut st);
        let line = apply(&mut st, &scene, &Command::AddAtom(xe)).unwrap();
        assert_eq!(line, format!("[add] frame=1 slot={} z=54 n=-1 q=0 code=0", n + 1));
        assert_eq!(st.n_atoms, n + 2);
    }

    /// subatomic-expansion task 15.5: a `sceneBeam` entry parses a boolean
    /// `on`, a malformed one names its entry, the `--scene-beam` options go
    /// after the file's entries of their frame, and `apply` sets the
    /// Scene_Beam_Switch and prints the `[beam]` line, on a scene with or
    /// without a beam.
    #[test]
    fn scene_beam_entries_switch_the_scene_beam() {
        let mut c = parse(r#"[{"atFrame":4,"type":"sceneBeam","on":false},{"atFrame":2,"type":"spark"},
                              {"atFrame":4,"type":"sceneBeam","on":true,"seq":7}]"#).unwrap();
        add_scene_beams(&mut c, &[(4, false), (0, true)]);
        assert_eq!(c.iter().map(|t| (t.frame, t.cmd.clone())).collect::<Vec<_>>(),
                   vec![(0, Command::SceneBeam(true)), (2, Command::Spark), (4, Command::SceneBeam(false)),
                        (4, Command::SceneBeam(true)), (4, Command::SceneBeam(false))]);
        for bad in [r#"[{"atFrame":1,"type":"sceneBeam"}]"#, r#"[{"atFrame":1,"type":"sceneBeam","on":0}]"#,
                    r#"[{"atFrame":1,"type":"sceneBeam","on":"false"}]"#] {
            assert!(parse(bad).unwrap_err().starts_with("--commands: entry 0: 'on'"), "{bad}");
        }
        let (mut st, scene) = knallgas();
        assert!(st.scene_beam_on && st.scene_beam.is_none());
        assert_eq!(apply(&mut st, &scene, &Command::SceneBeam(false)).as_deref(), Some("[beam] frame=0 on=false"));
        assert!(!st.scene_beam_on);
        let mut na = State::new();
        load_scene_by_id_seeded(&mut na, "neutron_activation", None);
        let scene = LoadedScene::Builtin(find_scene("neutron_activation").unwrap());
        assert!(na.scene_beam_on && na.scene_beam.is_some(), "on at the load");
        step_frame_inner(&mut na);
        assert_eq!(apply(&mut na, &scene, &Command::SceneBeam(false)).as_deref(), Some("[beam] frame=1 on=false"));
        assert_eq!(apply(&mut na, &scene, &Command::SceneBeam(true)).as_deref(), Some("[beam] frame=1 on=true"));
        assert!(na.scene_beam_on);
    }

    /// Fresh knallgas and its scene, as `build_state` loads a built-in id.
    fn knallgas() -> (State, LoadedScene) {
        let mut st = State::new();
        load_scene_by_id_seeded(&mut st, "knallgas", None);
        (st, LoadedScene::Builtin(find_scene("knallgas").unwrap()))
    }
    fn bits(v: &[f64]) -> Vec<u64> { v.iter().map(|x| x.to_bits()).collect() }

    #[test]
    fn applies_trap_group_trap_clear_and_impulse() {
        let (mut st, scene) = knallgas();
        let (s0, group) = (st.slots[0], st.slots[1..4].iter().map(|&s| s as u32).collect::<Vec<_>>());
        let row = |st: &State, t: usize, c: usize| st.traps[t * TRAP_STRIDE + c];

        let single = |trap_id, slot| Command::Trap { trap_id, slot, k: 0.5, cap: 1.5, tx: 100.0, ty: 200.0,
                                                     c: 0.0, vtx: 0.0, vty: 0.0 };
        let grouped = |trap_id, slots| Command::GroupTrap { trap_id, slots, k: 0.5, cap: 1.5, tx: 0.0, ty: 0.0,
                                                            c: 0.0, vtx: 0.0, vty: 0.0 };
        apply(&mut st, &scene, &single(2, s0));
        assert_eq!((st.n_traps, row(&st, 2, TRAP_ACTIVE), row(&st, 2, TRAP_KIND)), (3, 1.0, KIND_SINGLE));
        assert_eq!((row(&st, 2, TRAP_ARG0), row(&st, 2, TRAP_TX), row(&st, 2, TRAP_C)), (s0 as f64, 100.0, 0.0));
        apply(&mut st, &scene, &grouped(5, group.clone()));
        assert_eq!((st.n_traps, row(&st, 5, TRAP_KIND), row(&st, 5, TRAP_ARG1)), (6, KIND_GROUP, 3.0));
        let start = 5 * MAX_TRAP_MEMBERS;
        assert_eq!(st.trap_members[start..start + 3], group[..]);
        // The damping reaches the row; an update back to c = 0 drops it.
        let damped = Command::Trap { trap_id: 2, slot: s0, k: 0.5, cap: 1.5, tx: 100.0, ty: 200.0, c: 0.8, vtx: 3.0, vty: -1.0 };
        apply(&mut st, &scene, &damped);
        assert_eq!((row(&st, 2, TRAP_C), row(&st, 2, TRAP_VTX), row(&st, 2, TRAP_VTY)), (0.8, 3.0, -1.0));
        apply(&mut st, &scene, &single(2, s0));
        assert_eq!((row(&st, 2, TRAP_C), row(&st, 2, TRAP_VTX), row(&st, 2, TRAP_VTY)), (0.0, 0.0, 0.0));

        // An inactive slot changes nothing, as `set_trap` does for the worker.
        let traps = bits(&st.traps);
        let free = (0..MAX_ATOMS).find(|&s| !st.active[s]).unwrap();
        apply(&mut st, &scene, &single(7, free));
        apply(&mut st, &scene, &grouped(7, vec![free as u32]));
        assert_eq!((bits(&st.traps), st.n_traps), (traps, 6));

        // The traps act on the next frames and do External_Work.
        for _ in 0..5 { step_frame_inner(&mut st); }
        assert!(st.ext_work.is_finite() && st.ext_work != 0.0, "ext_work {}", st.ext_work);

        apply(&mut st, &scene, &Command::ClearTrap(5));
        assert_eq!((st.n_traps, row(&st, 5, TRAP_ACTIVE)), (3, 0.0));
        apply(&mut st, &scene, &Command::ClearTrap(2));
        assert_eq!(st.n_traps, 0);
        assert!(st.traps.iter().all(|&x| x == 0.0));

        let b = s0 * ATOM_STRIDE;
        let (vx, vy, w) = (st.atoms[b + 3], st.atoms[b + 4], st.ext_work);
        apply(&mut st, &scene, &Command::Impulse { slot: s0, dvx: 3.0, dvy: -2.0 });
        assert_eq!((st.atoms[b + 3], st.atoms[b + 4]), (vx + 3.0, vy - 2.0));
        assert!(st.ext_work != w);
    }

    #[test]
    fn same_commands_replay_identically_and_differ_from_none() {
        let cmds = parse(r#"[{"atFrame":2,"type":"trap","trapId":0,"slot":0,"k":0.5,"cap":1.5,"tx":500,"ty":500},
                             {"atFrame":4,"type":"trap","trapId":1,"slots":[1,2,3],"k":0.5,"cap":1.5,"tx":1500,"ty":900},
                             {"atFrame":6,"type":"impulse","slots":[4,5],"dvx":2,"dvy":-1},
                             {"atFrame":8,"type":"trap","trapId":0,"slot":-1}]"#).unwrap();
        let run = |cmds: &[Timed]| {
            let (mut st, scene) = knallgas();
            let mut next = 0;
            for k in 0..12 {
                while let Some(c) = cmds.get(next).filter(|c| c.frame <= k) {
                    apply(&mut st, &scene, &c.cmd);
                    next += 1;
                }
                step_frame_inner(&mut st);
            }
            (bits(&st.atoms), st.ext_work)
        };
        let (a, b, none) = (run(&cmds), run(&cmds), run(&[]));
        assert_eq!(a.0, b.0);
        assert_eq!(a.1.to_bits(), b.1.to_bits());
        assert_ne!(a.0, none.0);
        assert_eq!(none.1, 0.0);
        // Explicit zero damping, or a target velocity with c = 0, replays the
        // file without them bit for bit (Req 12.7); a damped trap differs.
        let with = |extra: &str| parse(&format!(
            r#"[{{"atFrame":2,"type":"trap","trapId":0,"slot":0,"k":0.5,"cap":1.5,"tx":500,"ty":500{extra}}},
                {{"atFrame":4,"type":"trap","trapId":1,"slots":[1,2,3],"k":0.5,"cap":1.5,"tx":1500,"ty":900{extra}}},
                {{"atFrame":6,"type":"impulse","slots":[4,5],"dvx":2,"dvy":-1}},
                {{"atFrame":8,"type":"trap","trapId":0,"slot":-1}}]"#)).unwrap();
        for zero in [r#","c":0,"vtx":0,"vty":0"#, r#","vtx":5,"vty":-7"#] {
            let z = run(&with(zero));
            assert_eq!((z.0, z.1.to_bits()), (a.0.clone(), a.1.to_bits()), "{zero}");
        }
        assert_ne!(run(&with(r#","c":0.8,"vtx":5"#)).0, a.0);
    }
}
