// QAS physics — discrete electronic excitation, thermal excitation and
// spontaneous emission (subatomic-expansion tasks 5.2 and 5.5; design
// Component 7, D9; Req 14.1–14.4, 14.7, 15.1, 15.2, 15.4, 15.5).
//
// Levels. Hydrogen has n = 1…MAX_H_N levels computed from the Rydberg
// formula. Every other covered element has a ground level and one upper
// level per committed strong line in the Spectral_Table; those neutral-atom
// lines do not provide enough term data to model transitions between their
// upper levels, so each is a ground-state transition. Per atom, `State.level`
// stores the level code, `level_timer` its remaining lifetime in frame
// boundaries, and `level_energy` the exact energy absorbed into that level.
// The energy value keeps a photon accepted at the edge of MATCH_REL_TOL
// exactly paired with the later emission.
//
// Absorption. A photon tests atoms near each transport segment through the
// Particle_System's existing cell-list candidate walk. A neutral atom absorbs
// the first photon whose energy matches an upward level gap within the stated
// relative tolerance. The photon is removed and its energy moves from the
// ledger's particle column to its electronic (ionization) column.
//
// Emission. The lifetime is sampled once from an exponential distribution on
// the Excite Random_Stream. At expiry, a non-hydrogen level returns to the
// ground state. Hydrogen chooses one lower n uniformly, allowing cascades.
// The emitted photon direction is isotropic on the same stream. Its energy is
// the held electronic energy minus the lower level's Rydberg energy, so the
// electronic and photon energies exchange exactly. A full Particle_System
// books the photon as escaped instead of losing energy.
//
// Thermal excitation. Once per frame, the scene's hotter of the Bath_Target
// and its instantaneous kinetic temperature gives each neutral ground-state
// atom an illustrative collision probability. The event and line draws use
// separate Excite keys. Thermal excitation changes no MD value: the line
// energy is supplied to the electronic ledger column, then follows the same
// exact electronic → photon transfer as absorbed light. Hydrogen starts at
// n = 3 so its cascade can show H-alpha; a tabulated atom chooses among its
// committed strong lines by relative intensity, so either sodium choice is
// one of the D lines near 589 nm.
//
// The mean lifetime and thermal rate are illustrative because the committed
// strong-line table has wavelengths and relative intensities, not Einstein A
// coefficients or collisional cross sections. Both are expressed in frame
// boundaries so emission remains observable. All buffers are allocated by
// `State::new`; the frame path allocates nothing.
use super::decay::KJ_PER_KEV;
use super::interact;
use super::ledger::Col;
use super::particles::{self, Kind, TAG_PHOTON_INTERACT};
use super::rng::{self, Stream};
use super::types::{State, ATOM_STRIDE, MAX_ATOMS, R_GAS};

include!("../tables/spectra.inc");

/// hc in eV·nm (CODATA 2018, exact h and c with the SI electron volt).
pub const HC_EV_NM: f64 = 1239.841_984_332_002_6;
/// Highest hydrogen principal quantum number represented by the engine.
pub const MAX_H_N: u8 = 16;
/// Relative photon/level-gap tolerance used by absorption (Req 14.2).
pub const MATCH_REL_TOL: f64 = 1e-6;
/// Illustrative mean spontaneous lifetime, in frame boundaries.
pub const MEAN_LIFETIME_FRAMES: f64 = 4.0;
/// Below this scene temperature, collisional excitation is off.
pub const THERMAL_ONSET_K: f64 = 900.0;
/// Reference temperature for the illustrative linear rate.
pub const THERMAL_REFERENCE_K: f64 = 3000.0;
/// Per-ground-state-atom probability at `THERMAL_REFERENCE_K`, per frame.
pub const THERMAL_RATE_PER_FRAME: f64 = 0.002;
/// Limit on the illustrative probability in an exceptionally hot scene.
pub const THERMAL_RATE_MAX: f64 = 0.02;

// Excite-stream draw indices. Lifetime draws use 0…15 (the target level),
// then lower-level choice and the two isotropic-direction draws. Thermal
// excitation follows them: one event draw and one strong-line draw.
const K_LIFETIME_BASE: u32 = 0;
const K_LOWER_LEVEL: u32 = 16;
const K_EMIT_DIRECTION: u32 = 17;
const K_THERMAL_EVENT: u32 = 19;
const K_THERMAL_LINE: u32 = 20;

fn element(z: u8) -> Option<(usize, usize, u8)> {
    SPECTRAL_ELEMENTS
        .iter()
        .find(|r| r.0 == z)
        .map(|r| (r.1 as usize, r.2 as usize, r.3))
}

/// Number of represented levels, including the ground state.
pub fn level_count(z: u8) -> u8 {
    match element(z) {
        Some((_, _, flags)) if flags & SPECTRAL_FLAG_RYDBERG != 0 => MAX_H_N,
        Some((_, n, _)) => (n + 1) as u8,
        None => 0,
    }
}

/// Energy above the ground state of `level`, in keV.
pub fn level_energy_kev(z: u8, level: u8) -> Option<f64> {
    let (first, n_lines, flags) = element(z)?;
    if flags & SPECTRAL_FLAG_RYDBERG != 0 {
        if level >= MAX_H_N {
            return None;
        }
        let n = level as f64 + 1.0;
        let ev = HC_EV_NM * HYDROGEN_RYDBERG_M_INV * 1e-9 * (1.0 - 1.0 / (n * n));
        return Some(ev * 1e-3);
    }
    if level == 0 {
        return Some(0.0);
    }
    let line = level as usize - 1;
    if line >= n_lines {
        return None;
    }
    Some(HC_EV_NM / SPECTRAL_LINES[first + line].0 * 1e-3)
}

/// Energy of an upward transition `lower` → `upper`, in keV.
pub fn transition_energy_kev(z: u8, lower: u8, upper: u8) -> Option<f64> {
    if lower >= upper {
        return None;
    }
    let (_, _, flags) = element(z)?;
    if flags & SPECTRAL_FLAG_RYDBERG != 0 {
        if upper >= MAX_H_N {
            return None;
        }
        let (n1, n2) = (lower as f64 + 1.0, upper as f64 + 1.0);
        let ev = HC_EV_NM * HYDROGEN_RYDBERG_M_INV * 1e-9 * (1.0 / (n1 * n1) - 1.0 / (n2 * n2));
        return Some(ev * 1e-3);
    }
    if lower != 0 {
        return None;
    }
    level_energy_kev(z, upper)
}

/// Vacuum wavelength in nm of an upward or downward level pair.
pub fn transition_wavelength_nm(z: u8, lower: u8, upper: u8) -> Option<f64> {
    transition_energy_kev(z, lower, upper).map(|e| HC_EV_NM / (e * 1e3))
}

/// The upward level matching `photon_kev` from `current`, choosing the
/// smallest relative error and then the lowest level code.
pub fn matching_level(z: u8, current: u8, photon_kev: f64) -> Option<u8> {
    if !(photon_kev > 0.0 && photon_kev.is_finite()) {
        return None;
    }
    let n = level_count(z);
    if n == 0 || current >= n {
        return None;
    }
    let mut best: Option<(u8, f64)> = None;
    for upper in current + 1..n {
        let Some(gap) = transition_energy_kev(z, current, upper) else {
            continue;
        };
        let rel = (photon_kev - gap).abs() / gap;
        if rel <= MATCH_REL_TOL && best.is_none_or(|(_, e)| rel < e) {
            best = Some((upper, rel));
        }
    }
    best.map(|v| v.0)
}

fn lifetime(st: &State, slot: usize, level: u8) -> f32 {
    let u = rng::uniform(
        st.rng_seed,
        Stream::Excite,
        st.frame_count,
        0,
        slot as u32,
        K_LIFETIME_BASE + level as u32,
    );
    libm::ceil(-libm::log(1.0 - u) * MEAN_LIFETIME_FRAMES).max(1.0) as f32
}

/// True when photon transport can excite an atom. Rebuilds the shared cell
/// list when no earlier transport stage already did.
pub fn begin(st: &mut State, rebuilt: bool) -> bool {
    if st.n_atoms == 0 {
        return false;
    }
    let photons = (0..st.particles.n).any(|i| {
        st.particles.kind[i] == Kind::Photon as u8
            && st.particles.tag[i] & TAG_PHOTON_INTERACT != 0
    });
    // A charged-particle interaction or a nucleon capture can append a photon
    // during this transport pass, so an already rebuilt pass is enabled too.
    let on = photons || rebuilt;
    if on && !rebuilt {
        interact::rebuild_cells(st);
    }
    on
}

/// Try to absorb photon record `particle` into atom `slot`.
pub fn absorb(st: &mut State, particle: usize, slot: usize) -> bool {
    if particle >= st.particles.n
        || slot >= MAX_ATOMS
        || !st.active[slot]
        || st.particles.kind[particle] != Kind::Photon as u8
    {
        return false;
    }
    let z = st.comp.z[slot];
    // The committed non-hydrogen lines are neutral-atom spectra. A bare
    // nucleus or an ion therefore has no matching level in this table.
    if z == 0 || st.comp.ne[slot] != z {
        return false;
    }
    let current = st.level[slot];
    let photon_kev = st.particles.ke[particle];
    let Some(upper) = matching_level(z, current, photon_kev) else {
        return false;
    };
    st.level[slot] = upper;
    st.level_energy[slot] += photon_kev;
    st.level_timer[slot] = lifetime(st, slot, upper);
    st.ledger
        .transfer(Col::ParticleKe, Col::Ionization, photon_kev * KJ_PER_KEV);
    true
}

/// Test one photon segment against nearby atoms. `true` removes the photon.
pub fn segment(
    st: &mut State,
    particle: usize,
    p0: [f64; 3],
    u: [f64; 3],
    s_a: f64,
    s_b: f64,
    first: bool,
) -> bool {
    if particle >= st.particles.n || st.particles.kind[particle] != Kind::Photon as u8 {
        return false;
    }
    let mut hit = false;
    interact::each_candidate(st, p0, u, s_a, s_b, first, |st, slot, _, _| {
        hit = absorb(st, particle, slot);
        hit
    });
    hit
}

fn lower_level(st: &State, slot: usize, z: u8, upper: u8) -> u8 {
    if z != 1 || upper <= 1 {
        return 0;
    }
    let u = rng::uniform(
        st.rng_seed,
        Stream::Excite,
        st.frame_count,
        0,
        slot as u32,
        K_LOWER_LEVEL,
    );
    ((u * upper as f64) as u8).min(upper - 1)
}

fn emit(st: &mut State, slot: usize) {
    let (z, upper) = (st.comp.z[slot], st.level[slot]);
    let lower = lower_level(st, slot, z, upper);
    let lower_kev = level_energy_kev(z, lower).unwrap_or(0.0);
    let held_kev = st.level_energy[slot];
    let photon_kev = held_kev - lower_kev;
    if !(photon_kev > 0.0 && photon_kev.is_finite()) {
        quench_slot(st, slot);
        return;
    }
    let b = slot * ATOM_STRIDE;
    let pos = [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]];
    let dir = rng::isotropic(
        st.rng_seed,
        Stream::Excite,
        st.frame_count,
        0,
        slot as u32,
        K_EMIT_DIRECTION,
    );
    match particles::spawn(st, Kind::Photon, pos, dir, photon_kev) {
        Ok(_) => st
            .ledger
            .transfer(Col::Ionization, Col::ParticleKe, photon_kev * KJ_PER_KEV),
        Err(_) => st
            .ledger
            .transfer(Col::Ionization, Col::Escaped, photon_kev * KJ_PER_KEV),
    }
    st.level[slot] = lower;
    st.level_energy[slot] = lower_kev;
    st.level_timer[slot] = if lower == 0 {
        0.0
    } else {
        lifetime(st, slot, lower)
    };
}

/// Per-ground-state-atom collision probability for one frame. The rate is
/// deliberately illustrative (Req 15.5): zero below the onset, linear in
/// temperature above it, and capped for exceptionally hot scenes.
pub fn thermal_probability(temp_k: f64) -> f64 {
    if !temp_k.is_finite() || temp_k <= THERMAL_ONSET_K {
        return 0.0;
    }
    let rise = (temp_k - THERMAL_ONSET_K) / (THERMAL_REFERENCE_K - THERMAL_ONSET_K);
    (THERMAL_RATE_PER_FRAME * rise).min(THERMAL_RATE_MAX)
}

/// The scene temperature used by the illustrative collision rate: the hotter
/// of the Bath_Target and the instantaneous 3D kinetic temperature.
fn scene_temperature(st: &State) -> f64 {
    let kinetic = if st.n_atoms == 0 {
        0.0
    } else {
        2.0 * super::integrator::total_ke(st) / (3.0 * R_GAS * st.n_atoms as f64)
    };
    let bath = if st.bath_temp.is_finite() {
        st.bath_temp.max(0.0)
    } else {
        0.0
    };
    if kinetic.is_finite() {
        bath.max(kinetic.max(0.0))
    } else {
        bath
    }
}

/// The scenes that opt into collisional emission. Radiation recoil can make
/// an otherwise cold Phase B scene's instantaneous kinetic temperature very
/// large; that is not a flame opt-in and must not add photons or consume
/// particle ids in its recorded start run.
fn thermal_scene(st: &State) -> bool {
    matches!(
        st.scene_id,
        Some("flame_sodium" | "knallgas" | "knallgas_3d" | "knallgas_3d_ign")
    )
}

/// Pick a represented upper level from the committed strong-line weights.
/// Hydrogen starts at n = 3 (level code 2), allowing an H-alpha cascade.
fn thermal_level(z: u8, u: f64) -> Option<u8> {
    if z == 1 {
        return (MAX_H_N > 2).then_some(2);
    }
    let (first, n_lines, flags) = element(z)?;
    if flags & SPECTRAL_FLAG_RYDBERG != 0 || n_lines == 0 {
        return None;
    }
    let total: f64 = SPECTRAL_LINES[first..first + n_lines]
        .iter()
        .map(|line| line.1.max(0.0))
        .sum();
    if total <= 0.0 {
        return Some(1);
    }
    let mut target = u * total;
    for line in 0..n_lines {
        target -= SPECTRAL_LINES[first + line].1.max(0.0);
        if target <= 0.0 {
            return Some(line as u8 + 1);
        }
    }
    Some(n_lines as u8)
}

/// Try one keyed collisional excitation. Its energy is supplied rather than
/// removed from atom KE, preserving the MD trajectory required by Req 15.4.
fn thermal_excite(st: &mut State, slot: usize, temp_k: f64) -> bool {
    let z = st.comp.z[slot];
    if z == 0 || st.comp.ne[slot] != z || level_count(z) <= 1 {
        return false;
    }
    let p = thermal_probability(temp_k);
    if p == 0.0
        || rng::uniform(
            st.rng_seed,
            Stream::Excite,
            st.frame_count,
            0,
            slot as u32,
            K_THERMAL_EVENT,
        ) >= p
    {
        return false;
    }
    let line_draw = rng::uniform(
        st.rng_seed,
        Stream::Excite,
        st.frame_count,
        0,
        slot as u32,
        K_THERMAL_LINE,
    );
    let Some(upper) = thermal_level(z, line_draw) else {
        return false;
    };
    let Some(energy_kev) = level_energy_kev(z, upper) else {
        return false;
    };
    st.level[slot] = upper;
    st.level_energy[slot] = energy_kev;
    st.level_timer[slot] = lifetime(st, slot, upper);
    st.ledger.supply(Col::Ionization, energy_kev * KJ_PER_KEV);
    true
}

/// Frame-boundary thermal-excitation and spontaneous-emission pass. An absorption made earlier in
/// this boundary first loses one full frame from its sampled timer and cannot
/// emit until the next boundary.
pub fn step(st: &mut State) {
    let thermal = thermal_scene(st);
    let temp_k = if thermal { scene_temperature(st) } else { 0.0 };
    for k in 0..st.slots.len() {
        let slot = st.slots[k];
        if st.level[slot] == 0 {
            // A level born at this boundary keeps its whole sampled lifetime.
            if thermal {
                thermal_excite(st, slot, temp_k);
            }
            continue;
        }
        if st.level_timer[slot] > 0.0 {
            st.level_timer[slot] = (st.level_timer[slot] - 1.0).max(0.0);
        } else {
            emit(st, slot);
        }
    }
}

/// Drop one atom's electronic excitation. Identity changes quench the held
/// energy into the implicit medium; placement into a reused slot calls this
/// while the held energy is zero in normal scene loads.
pub fn quench_slot(st: &mut State, slot: usize) {
    if slot >= MAX_ATOMS {
        return;
    }
    let e = st.level_energy[slot];
    if e > 0.0 && e.is_finite() {
        st.ledger
            .transfer(Col::Ionization, Col::Medium, e * KJ_PER_KEV);
    }
    st.level[slot] = 0;
    st.level_timer[slot] = 0.0;
    st.level_energy[slot] = 0.0;
}

/// Clear every level without ledger booking (a Subatomic_Layer switch-off).
pub fn clear(st: &mut State) {
    st.level.fill(0);
    st.level_timer.fill(0.0);
    st.level_energy.fill(0.0);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::atom_add::{self, NewAtom};
    use crate::physics::particles::Spawn;

    fn one_hydrogen() -> State {
        let mut st = State::new();
        st.subatomic = true;
        (st.width_pm, st.height_pm, st.depth_pm) = (1000.0, 1000.0, 400.0);
        atom_add::place(
            &mut st,
            0,
            &NewAtom {
                pos: [500.0, 500.0, 0.0],
                vel: [0.0; 3],
                mass: 1.008,
                charge: 0.0,
                el: 0,
                t_eff: 298.0,
            },
        );
        st
    }

    #[test]
    fn levels_read_rydberg_and_committed_lines() {
        assert_eq!(
            (level_count(1), level_count(11), level_count(82)),
            (16, 3, 0)
        );
        assert_eq!(level_energy_kev(1, 0), Some(0.0));
        let lyman_alpha = transition_wavelength_nm(1, 0, 1).unwrap();
        assert!((lyman_alpha - 121.568_449).abs() < 1e-6, "{lyman_alpha}");
        assert_eq!(transition_wavelength_nm(11, 0, 1), Some(588.9950));
        assert_eq!(
            transition_energy_kev(11, 1, 2),
            None,
            "NIST lines are ground transitions"
        );
    }

    #[test]
    fn matching_uses_the_stated_relative_tolerance() {
        let e = transition_energy_kev(1, 0, 2).unwrap();
        assert_eq!(matching_level(1, 0, e), Some(2));
        assert_eq!(
            matching_level(1, 0, e * (1.0 + 0.5 * MATCH_REL_TOL)),
            Some(2)
        );
        assert_eq!(matching_level(1, 0, e * (1.0 + 2.0 * MATCH_REL_TOL)), None);
        assert_eq!(matching_level(1, 2, e), None);
    }

    #[test]
    fn matching_photon_is_absorbed_then_emitted_with_the_same_energy() {
        let mut st = one_hydrogen();
        st.rng_seed = 17;
        let e = transition_energy_kev(1, 0, 1).unwrap();
        particles::inject(
            &mut st,
            &Spawn {
                kind: Kind::Photon,
                pos: [300.0, 500.0, 0.0],
                dir: [1.0, 0.0, 0.0],
                ke_kev: e,
            },
        )
        .unwrap();
        crate::physics::subatomic_frame(&mut st);
        assert_eq!((st.particles.n, st.level[0]), (0, 1));
        assert_eq!(st.level_energy[0].to_bits(), e.to_bits());
        assert!(st.level_timer[0] >= 0.0);
        st.level_timer[0] = 0.0;
        step(&mut st);
        assert_eq!(
            (st.particles.n, st.particles.kind[0], st.level[0]),
            (1, Kind::Photon as u8, 0)
        );
        assert_eq!(st.particles.ke[0].to_bits(), e.to_bits());
        assert_eq!(
            (st.level_energy[0], st.ledger.col(Col::Ionization)),
            (0.0, 0.0)
        );
    }

    #[test]
    fn lifetime_and_emission_direction_are_repeatable() {
        let (mut a, mut b) = (one_hydrogen(), one_hydrogen());
        (a.rng_seed, b.rng_seed, a.frame_count, b.frame_count) = (91, 91, 12, 12);
        let e = transition_energy_kev(1, 0, 1).unwrap();
        for st in [&mut a, &mut b] {
            particles::spawn(st, Kind::Photon, [300.0, 500.0, 0.0], [1.0, 0.0, 0.0], e).unwrap();
            assert!(absorb(st, 0, 0));
            st.particles.remove(0); // transport removes an absorbed record
            st.level_timer[0] = 0.0;
            step(st);
        }
        assert_eq!(a.level_timer[0].to_bits(), b.level_timer[0].to_bits());
        assert_eq!(
            a.particles.dir[..3]
                .iter()
                .copied()
                .map(f64::to_bits)
                .collect::<Vec<_>>(),
            b.particles.dir[..3]
                .iter()
                .copied()
                .map(f64::to_bits)
                .collect::<Vec<_>>()
        );
    }

    fn one_sodium() -> State {
        let mut st = State::new();
        st.subatomic = true;
        st.rng_seed = 73;
        (st.width_pm, st.height_pm, st.depth_pm) = (1000.0, 1000.0, 400.0);
        atom_add::place(
            &mut st,
            0,
            &NewAtom {
                pos: [500.0, 500.0, 0.0],
                vel: [0.0; 3],
                mass: 22.99,
                charge: 0.0,
                el: 5,
                t_eff: 6000.0,
            },
        );
        st
    }

    #[test]
    fn thermal_excitation_is_scene_opt_in_not_radiation_heat() {
        use crate::scenes::load_scene_by_id;

        let mut st = State::new();
        for id in ["tritium_decay", "decay_chain", "neutron_activation"] {
            assert!(load_scene_by_id(&mut st, id));
            assert!(!thermal_scene(&st), "{id} must keep its Phase B start path");
        }
        for id in ["flame_sodium", "knallgas", "knallgas_3d", "knallgas_3d_ign"] {
            assert!(load_scene_by_id(&mut st, id));
            assert!(thermal_scene(&st), "{id} must opt into collisional emission");
        }
    }

    #[test]
    fn illustrative_thermal_rate_rises_with_temperature_and_is_capped() {
        let p = [
            thermal_probability(298.0),
            thermal_probability(THERMAL_ONSET_K),
            thermal_probability(1500.0),
            thermal_probability(THERMAL_REFERENCE_K),
            thermal_probability(1.0e9),
        ];
        assert_eq!(
            [p[0], p[1], p[3], p[4]],
            [0.0, 0.0, THERMAL_RATE_PER_FRAME, THERMAL_RATE_MAX]
        );
        assert!(p.windows(2).all(|w| w[0] <= w[1]), "{p:?}");
        assert_eq!(thermal_probability(f64::NAN), 0.0);
    }

    #[test]
    fn keyed_thermal_sodium_emits_a_589_nm_photon_ray() {
        let (mut a, mut b) = (one_sodium(), one_sodium());
        let frame = (0..10_000)
            .find(|&f| {
                a.frame_count = f;
                thermal_excite(&mut a, 0, 1.0e9)
            })
            .expect("the capped keyed rate excites sodium");
        b.frame_count = frame;
        assert!(thermal_excite(&mut b, 0, 1.0e9));
        assert_eq!(
            a.level[0], b.level[0],
            "same Excite key picks the same line"
        );
        assert_eq!(a.level_energy[0].to_bits(), b.level_energy[0].to_bits());
        assert_eq!(a.level_timer[0].to_bits(), b.level_timer[0].to_bits());
        let upper = a.level[0];
        let nm = transition_wavelength_nm(11, 0, upper).unwrap();
        assert!(
            (nm - 588.9950).abs() < 1e-6 || (nm - 589.5924).abs() < 1e-6,
            "{nm}"
        );
        let supplied = a.level_energy[0] * KJ_PER_KEV;
        assert_eq!(a.ledger.col(Col::Ionization).to_bits(), supplied.to_bits());
        assert_eq!(a.ledger.external(a.ext_work).to_bits(), supplied.to_bits());

        a.level_timer[0] = 0.0;
        emit(&mut a, 0);
        super::super::tracks::begin_frame(&mut a);
        particles::transport(&mut a);
        assert_eq!(
            a.tracks.n_rays, 1,
            "the emitted Radiation_Particle walks as a Photon_Ray"
        );
        let e_ev = a.tracks.rays[6];
        assert!((HC_EV_NM / e_ev - nm).abs() < 1e-9, "ray wavelength");
    }

    #[test]
    fn knallgas_flash_emits_without_changing_its_md_trajectory() {
        use crate::scenes::{find_scene, load_scene_def};

        let def = find_scene("knallgas_3d").unwrap();
        let (mut off, mut on) = (State::new(), State::new());
        load_scene_def(&mut off, def);
        load_scene_def(&mut on, def);
        on.subatomic = true;
        for frame in 0..180 {
            if frame == def.ignition_spec().0 {
                def.fire_ignition(&mut off, None);
                def.fire_ignition(&mut on, None);
            }
            super::super::integrator::step_frame_inner(&mut off);
            super::super::integrator::step_frame_inner(&mut on);
            assert!(
                off.atoms
                    .iter()
                    .zip(&on.atoms)
                    .all(|(x, y)| x.to_bits() == y.to_bits()),
                "atom trajectory differs at frame {frame}"
            );
            assert_eq!(off.el_idx, on.el_idx, "identity differs at frame {frame}");
        }
        assert!(
            on.tracks.stats.births > 0,
            "the hot flash emitted no photons"
        );
        assert_eq!(off.tracks.stats.births, 0);
    }
}
