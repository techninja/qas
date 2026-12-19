//! Printing for `qas_sim` single runs, plus the `--dump-init` and
//! `--list-scenes` / `--list-configs` JSON outputs. Legacy_Sweeps print their own rows.

use super::{bond_counts_by_type, SpikeDetector};
use serde_json::{json, Value};
use std::io::{self, Write};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::SCENES;

/// Element symbols by kernel element index (the kernel's `layout::EL_SYMS`).
pub use wasm_kernel::layout::EL_SYMS;

pub fn print_usage() {
    eprintln!("Usage: qas_sim <scene-id|scene.json> <frames> [--sweep] [--csv] [--spark] [--atoms] [--bo] [--bonds] [--molecules] [--align] [--subatomic] [--tickle <frame>:<slot>:<op>] [--comp] [--ledger] [--particle <frame>:<kind>:<x,y,z>:<dx,dy,dz>:<keV>] [--beam <frame>:<n|p>:<thermal|ambe|keV>:<x,y,z>:<dx,dy,dz>:<count>] [--scene-beam <frame>:<on|off>] [--particles] [--decay-scale [<frame>:]<s>] [--cross-section-scale <k>] [--range-scale <r>] [--tracks] [--births] [--photolysis]");
    eprintln!("Built-in scenes: {}", SCENES.iter().map(|s| s.id).collect::<Vec<_>>().join(", "));
}

// ── --list-scenes ─────────────────────────────────────────────────────────────

/// Scene_Catalog ids as a JSON array, in catalog order.
pub fn list_scenes_json() -> String {
    let ids: Vec<&str> = SCENES.iter().map(|s| s.id).collect();
    serde_json::to_string(&ids).expect("string list serializes")
}

/// KernelConfig_Preset names as a JSON array, in `PRESETS` order.
pub fn list_configs_json() -> String {
    let names: Vec<&str> = wasm_kernel::physics::config::PRESETS.iter().map(|c| c.name).collect();
    serde_json::to_string(&names).expect("string list serializes")
}

// ── --dump-init ───────────────────────────────────────────────────────────────

/// Frame-0 state of active slots as JSON. Floats use serde_json's shortest
/// round-trip formatting, so parsing the output gives back the exact f64 bits.
pub fn dump_init_value(st: &State, scene: &str, seed: Option<u64>) -> Value {
    let slots: Vec<usize> = st.slots.clone();
    let positions: Vec<[f64; 3]> = slots.iter().map(|&i| {
        let b = i * ATOM_STRIDE;
        [st.atoms[b], st.atoms[b+1], st.atoms[b+2]]
    }).collect();
    let velocities: Vec<[f64; 3]> = slots.iter().map(|&i| {
        let b = i * ATOM_STRIDE;
        [st.atoms[b+3], st.atoms[b+4], st.atoms[b+5]]
    }).collect();
    let elements: Vec<usize> = slots.iter().map(|&i| st.el_idx[i]).collect();
    json!({
        "scene": scene,
        "seed": seed,
        "n_atoms": slots.len(),
        "slots": slots,
        "positions": positions,
        "velocities": velocities,
        "elements": elements,
    })
}

pub fn dump_init_json(st: &State, scene: &str, seed: Option<u64>) -> String {
    dump_init_value(st, scene, seed).to_string()
}

// ── Single-run frame output ───────────────────────────────────────────────────

pub fn print_frame_header(w: &mut dyn Write, sep: &str, obs: bool) -> io::Result<()> {
    write!(w, "frame{sep}ke_kj{sep}ke_target{sep}ke_ratio{sep}bonds{sep}z_mean_pm{sep}z_max_pm{sep}spike{sep}events{sep}bond_log")?;
    if obs { write!(w, "{sep}T_K{sep}P_bar{sep}ke_kj{sep}pe_kj{sep}etot_kj{sep}n_trans")?; }
    writeln!(w)
}
/// `--obs` columns appended to a frame row: T_K, P_bar (`NaN` without a
/// periodic depth), ke_kj, pe_kj, etot_kj, n_trans, read from `st.obs`.
pub fn obs_cols(sep: &str, st: &State) -> String {
    let o = &st.obs;
    format!("{sep}{:.2}{sep}{:.3}{sep}{:.3}{sep}{:.3}{sep}{:.3}{sep}{}",
            o[OBS_T], o[OBS_P], o[OBS_KE], o[OBS_PE], o[OBS_ETOT], o[OBS_NTRANS] as u64)
}

/// This frame's Bond_Reporter events as `(i, j, formed)`, in emission order.
/// The `events` column, `--events` lines, and Matrix_Row `formed`/`broken`
/// counts all read this one source.
pub fn frame_events(st: &State) -> impl Iterator<Item = (usize, usize, bool)> + '_ {
    (0..st.n_events).map(move |e| {
        let b = e * EVENT_STRIDE;
        (st.events[b] as usize, st.events[b+1] as usize, st.events[b+2] == 1)
    })
}
fn kind_name(formed: bool) -> &'static str { if formed { "FORMED" } else { "BROKEN" } }
/// `FORMED(i,j);BROKEN(i,j)` for this frame's bond events, or `-`.
pub fn event_log(st: &State) -> String {
    let mut ev_log = String::new();
    for (si, sj, formed) in frame_events(st) {
        if !ev_log.is_empty() { ev_log.push(';'); }
        ev_log.push_str(&format!("{}({si},{sj})", kind_name(formed)));
    }
    if ev_log.is_empty() { ev_log.push('-'); }
    ev_log
}
/// `--events`: `EV\tframe\ti\tj\tFORMED|BROKEN` per bond event (stderr),
/// then `CE\tframe\tslot\tz0\tn0\tne0\tz1\tn1\tne1\tcause\tdE_kj` per
/// Composition_Event (subatomic task 1.9), then a `DE` line per Decay_Event
/// (task 3.2, `decay_line`; a decay also writes its CE line, cause
/// `decay`), an `IX` line per Interaction_Event (task 3.9) and an `NC` line
/// per Capture_Event (task 3.23, `capture_line`). A CE or DE line's frame is the event's
/// own: the frame counter at the boundary the op applied at, which is the
/// `atFrame` of its tickle (EV lines print the counter after the step).
/// `dE_kj` is the shortest exponent form that reads back to the same f64
/// (`{:e}`; an electron op's Ionization_Table energy since task 3.17, `NaN`
/// before), so the parity scripts compare it
/// bit for bit with `wasm_comp_events` (task 1.14). With the
/// Subatomic_Layer off there is no Composition_Event, so the output is the
/// start-of-feature one.
pub fn print_events(w: &mut dyn Write, st: &State) -> io::Result<()> {
    for (i, j, formed) in frame_events(st) {
        writeln!(w, "EV\t{}\t{}\t{}\t{}", st.frame_count, i, j, kind_name(formed))?;
    }
    use wasm_kernel::physics::composition_api::{self as api, Cause};
    for e in api::events(st).chunks_exact(api::COMP_EVENT_STRIDE) {
        let cause = Cause::from_code(e[api::CE_CAUSE] as u8).map_or("?", |c| c.name());
        let int = |k: usize| e[k] as u64;
        writeln!(w, "CE\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{:e}", int(api::CE_FRAME), int(api::CE_SLOT),
                 int(api::CE_Z0), int(api::CE_N0), int(api::CE_NE0), int(api::CE_Z1), int(api::CE_N1),
                 int(api::CE_NE1), cause, e[api::CE_DE])?;
    }
    for e in wasm_kernel::physics::decay::events(st).chunks_exact(wasm_kernel::physics::decay::DECAY_EVENT_STRIDE) {
        writeln!(w, "{}", decay_line(e))?;
    }
    for e in wasm_kernel::physics::interact::events(st).chunks_exact(wasm_kernel::physics::interact::IX_STRIDE) {
        writeln!(w, "{}", interact_line(e))?;
    }
    for e in wasm_kernel::physics::capture::events(st).chunks_exact(wasm_kernel::physics::capture::CX_STRIDE) {
        writeln!(w, "{}", capture_line(e))?;
    }
    Ok(())
}
/// The `--events` line of one Capture_Event row (subatomic task 3.23,
/// after the frame's IX lines):
/// `NC\tframe\tparticle\tkind\tslot\tz0\tn0\tz1\tn1\tb_pm\te_rel_ev\tsigma_b\tp\ts_kev\te_star_kev\tn_gamma\tfirst_photon\te1_kev\te2_kev\te3_kev\trecoil_kev\tmedium_kev\tflags`,
/// the `wasm_capture_log` row with the kind by name and the reals in the
/// shortest form that reads back to the same f64 (`{:e}`), so the parity
/// scripts compare it bit for bit. A capture also writes its CE line (cause
/// `nucleonCapture`), and the bonds its recoil breaks print as EV lines.
pub fn capture_line(e: &[f64]) -> String {
    use wasm_kernel::physics::capture::*;
    let int = |k: usize| e[k] as i64;
    let kind = wasm_kernel::physics::particles::Kind::from_code(e[CX_KIND] as u8).map_or("?", |k| k.name());
    let mut s = format!("NC\t{}\t{}\t{kind}", int(CX_FRAME), int(CX_PARTICLE));
    for k in [CX_SLOT, CX_Z0, CX_N0, CX_Z1, CX_N1] { s += &format!("\t{}", int(k)); }
    for k in CX_B_PM..=CX_E_STAR_KEV { s += &format!("\t{:e}", e[k]); }
    s += &format!("\t{}\t{}", int(CX_N_GAMMA), int(CX_FIRST_PHOTON));
    for k in CX_E_GAMMA..=CX_MEDIUM_KEV { s += &format!("\t{:e}", e[k]); }
    s + &format!("\t{}", int(CX_FLAGS))
}
/// The `--cross-section-scale` summary after the run (task 3.23, Req 31.7):
/// the Cross_Section_Scale next to the capture counters
/// (`capture::CaptureStats`; `protons` and `below_barrier` from task 3.24).
pub fn capture_summary(st: &State) -> String {
    let c = st.capture.stats;
    format!("[capture] xs_scale={:e} captured={} encounters={} other_channel={} limit={} breakups={} capped={} \
             unspawned={} log_overflow={} protons={} below_barrier={}", st.xs_scale, c.captured, c.encounters,
            c.other_channel, c.limit, c.breakups, c.capped, c.unspawned, c.overflow, c.protons, c.below_barrier)
}
/// The `--events` line of one Interaction_Event row (subatomic task 3.9,
/// after the frame's DE lines):
/// `IX\tframe\ttype\tparticle\tkind\tslot\tz\tq0\tb_pm\tdeposit_kev\tbind_kev\tsecondary\tsecondary_kev\trecoil_kev\tmedium_kev\tflags`,
/// the `wasm_interact_log` row with the type by name (`ionization`,
/// `capture`, `detachment`, `guard`) and the reals in the shortest form that
/// reads back to the same f64 (`{:e}`), so the parity scripts compare it
/// bit for bit.
pub fn interact_line(e: &[f64]) -> String {
    use wasm_kernel::physics::interact::*;
    let int = |k: usize| e[k] as i64;
    let ty = Ix::from_code(e[IX_TYPE] as u8).map_or("?", Ix::name);
    format!("IX\t{}\t{ty}\t{}\t{}\t{}\t{}\t{}\t{:e}\t{:e}\t{:e}\t{}\t{:e}\t{:e}\t{:e}\t{}", int(IX_FRAME), int(IX_PARTICLE),
            int(IX_KIND), int(IX_SLOT), int(IX_Z), int(IX_Q0), e[IX_B_PM], e[IX_DEPOSIT_KEV], e[IX_BIND_KEV],
            int(IX_SECONDARY), e[IX_SECONDARY_KEV], e[IX_RECOIL_KEV], e[IX_MEDIUM_KEV], int(IX_FLAGS))
}
/// The `--events` line of one Decay_Event row (subatomic task 3.2, Req 8.9):
/// `DE\tframe\tsub\tslot\tz0\tn0\tz1\tn1\tparent\tdaughter\tmode\tq_kev\tlevel_kev\tflags\tn_particles\tfirst_particle\tnu_kev\trecoil_kev\tmedium_kev\tparent_particle`
/// (the energies after first_particle since task 3.6; parent_particle since
/// task 3.21: −1 for an atom's decay, the neutron's id for a free neutron's,
/// whose slot is −1),
/// the `wasm_decay_log` row with the mode by name (`alpha`, `beta-`, `beta+`,
/// `EC`, `gamma`, `n`, `p`, …) and the energies in the shortest form that
/// reads back to the same f64 (`{:e}`), so the parity scripts compare it bit
/// for bit. Parent and daughter are Full_Tier rows (65535: neither tier).
pub fn decay_line(e: &[f64]) -> String {
    use wasm_kernel::physics::decay::*;
    let int = |k: usize| e[k] as i64;
    let mode = wasm_kernel::physics::decay_modes::Mode::from_code(e[DE_MODE] as u8).map_or("?", |m| m.name());
    format!("DE\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{mode}\t{:e}\t{:e}\t{}\t{}\t{}\t{:e}\t{:e}\t{:e}\t{}", int(DE_FRAME),
            int(DE_SUB), int(DE_SLOT), int(DE_Z0), int(DE_N0), int(DE_Z1), int(DE_N1), int(DE_PARENT),
            int(DE_DAUGHTER), e[DE_Q_KEV], e[DE_LEVEL_KEV], int(DE_FLAGS), int(DE_N_PARTICLES),
            int(DE_FIRST_PARTICLE), e[DE_NU_KEV], e[DE_RECOIL_KEV], e[DE_MEDIUM_KEV], int(DE_PARENT_PARTICLE))
}
/// `--ledger` (subatomic task 3.1): `LG\tframe\t<18 columns>` (stderr) after
/// each frame while the Subatomic_Layer is on, the energy ledger row
/// (`ledger::LEDGER_NAMES` order; the `wasm_ledger` and worker `ledger` row).
/// The frame is the counter after the step, as on the EV lines. Each value
/// is printed in the shortest exponent form that reads back to the same
/// f64 (`{:e}`), so the parity scripts compare the rows bit for bit. With
/// the layer off nothing is printed, so stdout and every other stderr line
/// are unchanged by the flag.
pub fn print_ledger(w: &mut dyn Write, st: &State) -> io::Result<()> {
    let Some(row) = wasm_kernel::physics::ledger::row(st) else { return Ok(()) };
    write!(w, "LG\t{}", st.frame_count)?;
    for v in row { write!(w, "\t{v:e}")?; }
    writeln!(w)
}
/// `--particles` (subatomic task 3.5): `P\tframe\tid\tkind\tx\ty\tz\tke`
/// (stderr) per live Radiation_Particle after each frame, in ascending id:
/// the `get_particles` row (`particles::PARTICLE_STRIDE`) with the kind by
/// name and the position (pm) and kinetic energy (keV) in the shortest form
/// that reads back to the same f64 (`{:e}`), so the parity scripts compare
/// the buffer bit for bit. The frame is the counter after the step. With no
/// particle (always, while the layer is off) nothing is printed.
pub fn print_particles(w: &mut dyn Write, st: &State) -> io::Result<()> {
    use wasm_kernel::physics::particles::Kind;
    for i in 0..st.particles.n {
        let r = st.particles.record(i);
        let kind = Kind::from_code(r[1] as u8).map_or("?", Kind::name);
        writeln!(w, "P\t{}\t{}\t{kind}\t{:e}\t{:e}\t{:e}\t{:e}", st.frame_count, r[0] as u64, r[2], r[3], r[4], r[5])?;
    }
    Ok(())
}
/// `--tracks` (subatomic task 3.27, Req 34.1, 35.1): after each frame a
/// `TV\tframe\tid\tx\ty\tz\tke\tflags` line per track vertex and a
/// `PR\tframe\tx0\ty0\tz0\tx1\ty1\tz1\te_ev\tflags` line per Photon_Ray
/// (stderr), the `get_track_verts` and `get_photon_rays` rows in buffer
/// order with the reals in the shortest form that reads back to the same
/// f64 (`{:e}`), so the parity scripts compare them bit for bit. The frame
/// is the counter after the step. With no charged particle and no photon
/// (always, while the layer is off) nothing is printed.
pub fn print_tracks(w: &mut dyn Write, st: &State) -> io::Result<()> {
    use wasm_kernel::physics::tracks::{rays, verts, RAY_STRIDE, TRACK_STRIDE};
    for v in verts(st).chunks_exact(TRACK_STRIDE) {
        writeln!(w, "TV\t{}\t{}\t{:e}\t{:e}\t{:e}\t{:e}\t{}", st.frame_count, v[0] as u64, v[1], v[2], v[3], v[4],
                 v[5] as u64)?;
    }
    for r in rays(st).chunks_exact(RAY_STRIDE) {
        writeln!(w, "PR\t{}\t{:e}\t{:e}\t{:e}\t{:e}\t{:e}\t{:e}\t{:e}\t{}", st.frame_count, r[0], r[1], r[2], r[3], r[4],
                 r[5], r[6], r[7] as u64)?;
    }
    Ok(())
}
/// `--births` (subatomic task 13.1, Req 44.3, 44.5): after each frame a
/// `PB\tframe\tid\tkind\tke\tx\ty\tz` line per Particle_Birth (stderr), the
/// `get_particle_births` rows in spawn order with the kind by name and the
/// reals in the shortest form that reads back to the same f64 (`{:e}`), so
/// the parity scripts compare them bit for bit. A spawn between two frames
/// is on the next frame's lines. The frame is the counter after the step.
/// While the layer is off nothing is printed.
pub fn print_births(w: &mut dyn Write, st: &State) -> io::Result<()> {
    use wasm_kernel::physics::particles::Kind;
    use wasm_kernel::physics::tracks::{births, BIRTH_STRIDE};
    for b in births(st).chunks_exact(BIRTH_STRIDE) {
        let kind = Kind::from_code(b[1] as u8).map_or("?", Kind::name);
        writeln!(w, "PB\t{}\t{}\t{kind}\t{:e}\t{:e}\t{:e}\t{:e}", st.frame_count, b[0] as u64, b[2], b[3], b[4], b[5])?;
    }
    Ok(())
}
/// `--photolysis` (subatomic task 15.8, Req 56.1): after each frame a
/// `PH\tframe\ti\tj\te_kj\tsource\tfired` line per Photolysis_Record hit
/// (stderr), the `get_photolysis_hits` rows in kick order: the two slots,
/// the photon energy in kJ/mol in the shortest form that reads back to the
/// same f64 (`{:e}`), the source by name (`photolysis` or `photon`) and the
/// frame count at the kick. A kick between two frames (the `--spark-at`
/// ignition, a Commands_File `spark`) is on the next frame's lines. The
/// frame is the counter after the step. Printed with the layer on or off.
pub fn print_photolysis(w: &mut dyn Write, st: &State) -> io::Result<()> {
    use wasm_kernel::physics::tracks::{photolysis, photolysis_source_name, PHOTOLYSIS_STRIDE};
    for h in photolysis(st).chunks_exact(PHOTOLYSIS_STRIDE) {
        writeln!(w, "PH\t{}\t{}\t{}\t{:e}\t{}\t{}", st.frame_count, h[0] as u64, h[1] as u64, h[2],
                 photolysis_source_name(h[3] as u8), h[4] as u64)?;
    }
    Ok(())
}
/// The `--photolysis` summary after the run (task 15.8): the hits recorded
/// and dropped since the load.
pub fn photolysis_summary(st: &State) -> String {
    let s = st.tracks.photolysis_stats;
    format!("[photolysis] hits={} overflow={}", s.hits, s.overflow)
}
/// The `--tracks` summary after the run (task 3.27): the Range_Scale, the
/// vertices and rays recorded and dropped since the load, and the stopped
/// electrons that joined the medium and positrons that annihilated. With
/// `births` (`--births`, task 13.1) it is printed even without `--tracks`
/// and ends with the Particle_Births recorded and dropped since the load.
pub fn track_summary(st: &State, births: bool) -> String {
    let (t, p) = (st.tracks.stats, st.particles.stats);
    let line = format!("[tracks] range_scale={:e} verts={} rays={} track_overflow={} ray_overflow={} thermalised={} \
                        annihilated={}", st.range_scale, t.verts, t.rays, t.vert_overflow, t.ray_overflow,
                       p.thermalised, p.annihilated);
    if births { format!("{line} births={} birth_overflow={}", t.births, t.birth_overflow) } else { line }
}
/// The `--particles` summary after the run: the Particle_System counters,
/// with the stopped particles that became atoms and the boundaries at which
/// one found no free slot (task 3.21).
pub fn particle_summary(st: &State) -> String {
    let s = st.particles.stats;
    format!("[particles] spawned={} dropped={} escaped={} live={} segments={} wraps={} settled={} no_slot={}",
            s.spawned, s.dropped, s.escaped, st.particles.n, s.segments, s.wraps, s.settled, s.no_slot)
}
/// The `--particles` summary of the Particle_Interactions after the run
/// (task 3.9, `interact::InteractStats`), and the probes of the PE-jump
/// booking (`pe_jump`).
pub fn interact_summary(st: &State) -> String {
    let s = st.interact.stats;
    format!("[interact] encounters={} ionized={} captured={} detached={} capped={} unspawned={} nonfinite={} \
             log_overflow={} pe_probes={}", s.encounters, s.ionized, s.captured, s.detached, s.capped, s.unspawned,
            s.nonfinite, s.overflow, st.ledger.jump.probes)
}
/// `--particles` after the run (task 3.21): `BORN\tslot\tparticle_id` per
/// live atom the kernel made from a stopped proton or α
/// (`atom_add::born_rows`, the `get_born_atoms` rows), in slot order.
pub fn print_born(w: &mut dyn Write, st: &State) -> io::Result<()> {
    for r in wasm_kernel::physics::atom_add::born_rows(st).chunks_exact(2) {
        writeln!(w, "BORN\t{}\t{}", r[0] as u64, r[1] as u64)?;
    }
    Ok(())
}
/// `--trans`: `TR\tframe\ti\tj\tbo` per Transition_Pair (stderr, Req 9.5).
pub fn print_transitions(w: &mut dyn Write, st: &State) -> io::Result<()> {
    for t in 0..st.n_transitions {
        let b = t * TRANSITION_STRIDE;
        writeln!(w, "TR\t{}\t{}\t{}\t{:.4}", st.frame_count,
                 st.transitions[b] as usize, st.transitions[b+1] as usize, st.transitions[b+2])?;
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn print_frame_row(w: &mut dyn Write, sep: &str, frame: u64, ke: f64, ke_target: f64, ratio: f64,
                       bonds: usize, z: f64, z_max: f64, spike: bool, n_ev: impl std::fmt::Display,
                       ev_log: &str, extra: &str) -> io::Result<()> {
    writeln!(w, "{}{sep}{:.3}{sep}{:.3}{sep}{:.3}{sep}{}{sep}{:.1}{sep}{:.1}{sep}{}{sep}{}{sep}{}{}",
        frame, ke, ke_target, ratio, bonds, z, z_max,
        if spike { "SPIKE" } else { "-" }, n_ev, ev_log, extra)
}

/// `--atoms`: position + velocity + cooldown for every active atom (stderr).
/// While the Subatomic_Layer is on, each line also carries the
/// Atom_Composition columns (`composition_cols`). With the layer off the
/// line is the start-of-feature one, byte for byte (the Golden_Test
/// `final_atoms` files compare it).
pub fn print_atoms(w: &mut dyn Write, st: &State) -> io::Result<()> {
    for &i in &st.slots {
        let sym = EL_SYMS.get(st.el_idx[i]).unwrap_or(&"?");
        let bonded = (0..st.n_bonds).any(|b| {
            st.bonds[b*BOND_STRIDE+6] > 0.5 && st.bonds[b*BOND_STRIDE+5] > 0.5 &&
            (st.bonds[b*BOND_STRIDE] as usize == i || st.bonds[b*BOND_STRIDE+1] as usize == i)
        });
        let comp = if st.subatomic { composition_cols(st, i) } else { String::new() };
        writeln!(w, "A\t{}\t{}\t{}\t{:.1}\t{:.1}\t{:.1}\t{:.3}\t{:.3}\t{}\t{}{}",
            st.frame_count, i, sym,
            st.atoms[i*ATOM_STRIDE], st.atoms[i*ATOM_STRIDE+1], st.atoms[i*ATOM_STRIDE+2],
            st.atoms[i*ATOM_STRIDE+3], st.atoms[i*ATOM_STRIDE+4],
            st.cooldowns[i], bonded as u8, comp)?;
    }
    Ok(())
}

/// The `--atoms` Atom_Composition columns of `slot` (Req 2.6): tab, then
/// `z  n  ne  q  nuclide  unsupported`: protons, neutrons (the Natural_Mode
/// nuclide's when N is natural), electrons, net charge Z − e, the nuclide
/// symbol (`2H`, `24mNa`, `206Pb`), and the Unsupported_Element marker (0/1).
/// The element symbol column before them names the element row in use, so
/// an Unsupported_Element shows `Ne` there (design D4).
pub fn composition_cols(st: &State, slot: usize) -> String {
    use wasm_kernel::physics::composition as comp;
    format!("\t{}\t{}\t{}\t{}\t{}\t{}", st.comp.z[slot], comp::neutrons(st, slot), st.comp.ne[slot],
            comp::net_charge(st, slot), comp::nuclide_label(st, slot), st.comp.unsupported[slot] as u8)
}

/// `--comp` (subatomic-expansion task 1.15, Req 5.6 parity): after the last
/// frame, one `COMP\tslot\tz\tn\tne\tnet\tflags` line per active atom in slot
/// order. The values are the Snapshot v2 composition record
/// (`composition::snapshot_row`, the rows `get_composition` returns), printed
/// with f64 `Display`, which reads back to the same bits, and whether the
/// Subatomic_Layer is on or off, so the parity scripts can compare the final
/// composition, flags included, after a mid-run switch-off.
pub fn print_comp(w: &mut dyn Write, st: &State) -> io::Result<()> {
    use wasm_kernel::physics::composition::snapshot_row;
    for &i in &st.slots {
        let r = snapshot_row(st, i);
        writeln!(w, "COMP\t{i}\t{}\t{}\t{}\t{}\t{}", r[0], r[1], r[2], r[3], r[4])?;
    }
    Ok(())
}

/// `--bo`: bond order for all non-noble pairs with BO ≥ 0.01 (stderr).
pub fn print_bo(w: &mut dyn Write, st: &State) -> io::Result<()> {
    let slots = st.slots.clone();
    let n = slots.len();
    for si in 0..n {
        for sj in (si+1)..n {
            let i = slots[si]; let j = slots[sj];
            let ei = st.el_idx[i]; let ej = st.el_idx[j];
            let (_, r0, _, noble, r_pi, p_bo3, p_bo4) = pair_params(st, ei, ej);
            if noble { continue; }
            let dx = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
            let dy = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
            let dz = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
            let r  = (dx*dx+dy*dy+dz*dz).sqrt();
            let bo = bond_order_total(r, r0, r_pi, p_bo3, p_bo4);
            if bo < 0.01 { continue; }
            let sym_i = EL_SYMS.get(ei).unwrap_or(&"?");
            let sym_j = EL_SYMS.get(ej).unwrap_or(&"?");
            let latched = (0..st.n_bonds).any(|b| {
                st.bonds[b*BOND_STRIDE+6] > 0.5 && st.bonds[b*BOND_STRIDE+5] > 0.5 && {
                    let bi = st.bonds[b*BOND_STRIDE  ] as usize;
                    let bj = st.bonds[b*BOND_STRIDE+1] as usize;
                    (bi==i && bj==j) || (bi==j && bj==i)
                }
            });
            writeln!(w, "BO\t{}\t{}{}-{}{}\t{:.1}\t{:.4}\t{}/{}\t{}",
                st.frame_count,
                sym_i, i, sym_j, j,
                r, bo,
                st.cooldowns[i], st.cooldowns[j],
                latched as u8)?;
        }
    }
    Ok(())
}

/// End-of-run summary block (stderr).
pub fn print_summary(w: &mut dyn Write, st: &State, detector: &SpikeDetector, initial_bonds: usize,
                     final_bonds: usize, final_ke_ratio: f64) -> io::Result<()> {
    writeln!(w, "\n── Summary ──────────────────────────────────────────")?;
    writeln!(w, "  gamma        = {:.3} fs⁻¹  (τ = {:.1} fs)", st.gamma, 1.0/st.gamma)?;
    writeln!(w, "  verdict      = {}", detector.verdict(final_bonds, final_ke_ratio))?;
    match detector.spike_frame {
        None => writeln!(w, "  spikes       = none")?,
        Some(f) => {
            writeln!(w, "  first spike  = frame {} (ke_ratio={:.1}×, bonds={})",
                f, detector.spike_ke_ratio, detector.spike_bonds)?;
            writeln!(w, "  recovered    = {}", detector.recovered())?;
        }
    }
    writeln!(w, "  final bonds  = {} / {}", final_bonds, initial_bonds)?;
    writeln!(w, "  final KE     = {:.2}×", final_ke_ratio)
}

/// `--reaction`: knallgas bond-type counts and verdict (stderr).
pub fn print_reaction_summary(w: &mut dyn Write, st: &State) -> io::Result<()> {
    let (oh, oo, hh) = bond_counts_by_type(st);
    writeln!(w, "  bond types   = OH:{} OO:{} HH:{}", oh, oo, hh)?;
    // Knallgas target: 4×H₂ + 2×O₂ → 4×H₂O = 8 O-H bonds, 0 O-O, 0 H-H
    let complete = oh == 8 && oo == 0 && hh == 0;
    let partial  = oh >= 4 && oo == 0;
    writeln!(w, "  reaction     = {}",
        if complete { "COMPLETE (4×H₂O)" }
        else if partial { "PARTIAL" }
        else { "INCOMPLETE" }
    )
}

/// `--molecules`: `  molecules  H2O:4 O2:1` (stderr). Formulas and counts are
/// `molecules::formulas` on the final state, the same map as Matrix_Row
/// `products`, in that map's (formula) order; `-` when there are no atoms.
pub fn molecules_line(st: &State) -> String {
    let m = super::molecules::formulas(st);
    let parts: Vec<String> = m.iter().map(|(f, n)| format!("{f}:{n}")).collect();
    format!("  molecules  {}", if parts.is_empty() { "-".to_string() } else { parts.join(" ") })
}
/// `--molecules`: the formula line, then one line per molecule (Req 24.1)
/// `  dipole  <formula> atoms=<i,j,..> q=<net e> dipole_D=<|μ| D>` from
/// `molecules::dipoles` (the Matrix_Row `molecules` detail values).
pub fn print_molecules(w: &mut dyn Write, st: &State) -> io::Result<()> {
    writeln!(w, "{}", molecules_line(st))?;
    for m in super::molecules::dipoles(st) {
        writeln!(w, "{}", dipole_line(&m))?;
    }
    Ok(())
}
/// One `  dipole  ...` line of `--molecules`.
pub fn dipole_line(m: &super::matrix::row::MolRec) -> String {
    let atoms: Vec<String> = m.atoms.iter().map(|i| i.to_string()).collect();
    format!("  dipole  {} atoms={} q={:.6} dipole_D={:.6}", m.formula, atoms.join(","), m.q, m.dipole_d)
}

/// `--bonds`: all latched bonds by sorted symbol pair (stderr).
pub fn print_bond_summary(w: &mut dyn Write, st: &State) -> io::Result<()> {
    let mut counts: std::collections::BTreeMap<String, usize> = std::collections::BTreeMap::new();
    for b in 0..st.n_bonds {
        if st.bonds[b*BOND_STRIDE+6] < 0.5 || st.bonds[b*BOND_STRIDE+5] < 0.5 { continue; }
        let ei = st.el_idx[st.bonds[b*BOND_STRIDE  ] as usize];
        let ej = st.el_idx[st.bonds[b*BOND_STRIDE+1] as usize];
        let sa = EL_SYMS.get(ei).unwrap_or(&"?");
        let sb = EL_SYMS.get(ej).unwrap_or(&"?");
        let key = if sa <= sb { format!("{}{}", sa, sb) } else { format!("{}{}", sb, sa) };
        *counts.entry(key).or_insert(0) += 1;
    }
    let summary: Vec<String> = counts.iter().map(|(k,v)| format!("{}:{}", k, v)).collect();
    writeln!(w, "  bonds  {}", summary.join(" "))
}

#[cfg(test)]
mod tests {
    use super::*;
    use wasm_kernel::scenes::{find_scene, layout_seed, load_scene_by_id_seeded};

    fn dump(id: &str, seed: Option<u64>) -> Value {
        let mut st = State::new();
        assert!(load_scene_by_id_seeded(&mut st, id, seed));
        let eff = seed.or_else(|| layout_seed(find_scene(id).unwrap()));
        serde_json::from_str(&dump_init_json(&st, id, eff)).unwrap()
    }

    #[test]
    fn list_scenes_matches_catalog() {
        let v: Vec<String> = serde_json::from_str(&list_scenes_json()).unwrap();
        assert_eq!(v, SCENES.iter().map(|s| s.id.to_string()).collect::<Vec<_>>());
    }
    #[test]
    fn list_configs_matches_presets() {
        let v: Vec<String> = serde_json::from_str(&list_configs_json()).unwrap();
        let want: Vec<String> = wasm_kernel::physics::config::PRESETS.iter().map(|c| c.name.to_string()).collect();
        assert_eq!(v, want);
    }

    #[test]
    fn dump_init_round_trips_exact_bits() {
        let mut st = State::new();
        load_scene_by_id_seeded(&mut st, "knallgas", None);
        let v = dump("knallgas", None);
        assert_eq!(v["seed"], 11);
        let pos = v["positions"].as_array().unwrap();
        assert_eq!(pos.len(), st.slots.len());
        for (k, &i) in st.slots.iter().enumerate() {
            for d in 0..3 {
                let got = pos[k][d].as_f64().unwrap();
                assert_eq!(got.to_bits(), st.atoms[i*ATOM_STRIDE+d].to_bits());
            }
            assert_eq!(v["elements"][k].as_u64().unwrap() as usize, st.el_idx[i]);
        }
    }

    #[test]
    fn seed_override_changes_grid_layout_only() {
        assert_eq!(dump("knallgas", None)["positions"], dump("knallgas", Some(11))["positions"]);
        assert_ne!(dump("knallgas", None)["positions"], dump("knallgas", Some(12))["positions"]);
        // Explicit geometry ignores the seed.
        assert_eq!(dump("hf_water", None)["positions"], dump("hf_water", Some(99))["positions"]);
    }
}
