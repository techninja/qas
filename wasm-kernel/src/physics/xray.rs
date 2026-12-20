// QAS physics — characteristic and bremsstrahlung X-rays
// (subatomic-expansion task 7.4; design Component 8, D5, D9, OD7;
// Requirements 16.1–16.3).
//
// Characteristic radiation. `vacancy_energy_kev` chooses one sourced Kα1 or
// Kβ1 line from the Xray_Table when a photoelectric or electron-impact event
// can pay for it. `hold_vacancy` stores that energy in one preallocated cell
// per atom and books it in the electronic (`Ionization`) ledger column. The
// frame-boundary `step` fills the vacancy, emits a real photon
// Radiation_Particle, and transfers the held energy to `ParticleKe`. A full
// Particle_System books the photon as escaped. A second vacancy cannot be
// held until the first is filled: this is OD7's single K-shell model.
//
// Bremsstrahlung. Task 7.2's opted-in electron deposition reports the part
// of each nearby-atom stopping loss that went to the implicit medium.
// Reports from one electron are combined into one fixed-capacity record per
// frame. `step` samples one continuum energy in (0, loss] on the keyed Xray
// stream and reclassifies that part of the stopping loss from `Medium` into
// a photon. Thus the electron's already-computed deceleration, conservation
// ledger, tracks, and deterministic transport stay consistent. The uniform
// continuum and the 85:15 Kα/Kβ choice are illustrative; line energies are
// the sourced table values.
//
// The engine runs only in `subatomic_frame`. Its interaction hooks are on
// explicit Photon_Source/Electron_Gun particles, preserving prior scene
// starts and kernel-born radiation. All buffers are allocated by
// `State::new`; the frame path allocates nothing.
use super::decay::KJ_PER_KEV;
use super::ledger::Col;
use super::particles::{self, Kind, MAX_PARTICLES, TAG_CHARGED_DEPOSIT};
use super::rng::{self, Stream};
use super::types::{State, ATOM_STRIDE, MAX_ATOMS};

include!("../tables/xray.inc");

/// Illustrative probability of selecting Kα rather than Kβ.
pub const K_ALPHA_FRACTION: f64 = 0.85;

const SUB_CHARACTERISTIC: u32 = 0;
const SUB_BREMS: u32 = 1;
const K_LINE: u32 = 0;
const K_CHAR_DIRECTION: u32 = 1;
const K_BREMS_ENERGY: u32 = 0;
const K_BREMS_DIRECTION: u32 = 1;

/// Xray_Engine counters since the state was created or a scene was loaded.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct XrayStats {
    /// Inner-shell vacancies accepted by the single-vacancy model.
    pub vacancies: u64,
    /// Characteristic photons emitted as particles.
    pub characteristic: u64,
    /// Bremsstrahlung photons emitted as particles.
    pub bremsstrahlung: u64,
    /// X-ray photons that the Particle_System cap could not hold.
    pub unspawned: u64,
}

/// Fixed-capacity state of the Xray_Engine.
#[derive(Clone, Debug, PartialEq)]
pub struct Xray {
    /// Held characteristic energy (keV) per atom; zero means no K vacancy.
    vacancy_kev: Vec<f64>,
    /// One aggregated deceleration record per external electron this frame.
    brems_id: Vec<u32>,
    brems_slot: Vec<u16>,
    brems_loss_kev: Vec<f64>,
    n_brems: usize,
    pub stats: XrayStats,
}

impl Default for Xray {
    fn default() -> Self {
        Self::new()
    }
}

impl Xray {
    pub fn new() -> Self {
        Self {
            vacancy_kev: vec![0.0; MAX_ATOMS],
            brems_id: vec![0; MAX_PARTICLES],
            brems_slot: vec![0; MAX_PARTICLES],
            brems_loss_kev: vec![0.0; MAX_PARTICLES],
            n_brems: 0,
            stats: XrayStats::default(),
        }
    }
}

/// The sourced `[Kα1, Kβ1]` energies of `z`, in keV.
pub fn line_energies_kev(z: u8) -> Option<[f64; 2]> {
    XRAY_LINES
        .iter()
        .find(|line| line.0 == z)
        .map(|line| [line.1 * 1e-3, line.2 * 1e-3])
}

/// Select a characteristic line from a uniform draw in [0, 1).
pub fn characteristic_energy_kev(z: u8, u: f64) -> Option<f64> {
    if !(0.0..1.0).contains(&u) {
        return None;
    }
    let line = line_energies_kev(z)?;
    Some(if u < K_ALPHA_FRACTION {
        line[0]
    } else {
        line[1]
    })
}

/// Sample the illustrative continuum in (0, `endpoint_kev`].
pub fn continuum_energy_kev(endpoint_kev: f64, u: f64) -> Option<f64> {
    if !(endpoint_kev > 0.0 && endpoint_kev.is_finite() && (0.0..1.0).contains(&u)) {
        return None;
    }
    Some(endpoint_kev * (1.0 - u))
}

/// Select the K line an interaction can hold without changing state.
/// `available_kev` is the interaction energy left after ordinary ionization.
pub(crate) fn vacancy_energy_kev(st: &State, slot: usize, available_kev: f64) -> Option<f64> {
    if !st.subatomic || slot >= MAX_ATOMS || !st.active[slot] || st.xray.vacancy_kev[slot] != 0.0 {
        return None;
    }
    let energy = characteristic_energy_kev(
        st.comp.z[slot],
        rng::uniform(
            st.rng_seed,
            Stream::Xray,
            st.frame_count,
            SUB_CHARACTERISTIC,
            slot as u32,
            K_LINE,
        ),
    )?;
    (energy < available_kev).then_some(energy)
}

/// Hold one selected K vacancy. Its caller has removed `energy_kev` from the
/// interaction's outgoing kinetic-energy budget. False leaves state intact.
pub fn hold_vacancy(st: &mut State, slot: usize, energy_kev: f64) -> bool {
    if !st.subatomic
        || slot >= MAX_ATOMS
        || !st.active[slot]
        || st.xray.vacancy_kev[slot] != 0.0
        || !(energy_kev > 0.0 && energy_kev.is_finite())
    {
        return false;
    }
    st.xray.vacancy_kev[slot] = energy_kev;
    st.xray.stats.vacancies += 1;
    st.ledger.add(Col::Ionization, energy_kev * KJ_PER_KEV);
    true
}

/// Clear one reused/removed atom's held vacancy into the implicit medium.
pub fn quench_slot(st: &mut State, slot: usize) {
    if slot >= MAX_ATOMS {
        return;
    }
    let energy = st.xray.vacancy_kev[slot];
    if energy > 0.0 && energy.is_finite() {
        st.ledger
            .transfer(Col::Ionization, Col::Medium, energy * KJ_PER_KEV);
    }
    st.xray.vacancy_kev[slot] = 0.0;
}

/// Start one Xray_Engine frame. Vacancies persist until `step`; deceleration
/// reports are per-frame and begin empty.
pub fn begin_frame(st: &mut State) {
    st.xray.n_brems = 0;
}

/// Record nearby-atom stopping of one opted-in free electron. Multiple
/// segments from the same particle id become one continuum emission.
pub(crate) fn note_deceleration(st: &mut State, particle: usize, slot: usize, loss_kev: f64) {
    if particle >= st.particles.n
        || slot >= MAX_ATOMS
        || !st.active[slot]
        || st.particles.kind[particle] != Kind::Electron as u8
        || st.particles.tag[particle] & TAG_CHARGED_DEPOSIT == 0
        || !(loss_kev > 0.0 && loss_kev.is_finite())
    {
        return;
    }
    let id = st.particles.id[particle];
    for k in 0..st.xray.n_brems {
        if st.xray.brems_id[k] == id {
            st.xray.brems_loss_kev[k] += loss_kev;
            return;
        }
    }
    if st.xray.n_brems >= MAX_PARTICLES {
        return;
    }
    let k = st.xray.n_brems;
    st.xray.brems_id[k] = id;
    st.xray.brems_slot[k] = slot as u16;
    st.xray.brems_loss_kev[k] = loss_kev;
    st.xray.n_brems += 1;
}

fn atom_position(st: &State, slot: usize) -> [f64; 3] {
    let b = slot * ATOM_STRIDE;
    [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]]
}

fn emit(st: &mut State, pos: [f64; 3], dir: [f64; 3], energy_kev: f64, source: Col) -> bool {
    match particles::spawn(st, Kind::Photon, pos, dir, energy_kev) {
        Ok(_) => {
            st.ledger
                .transfer(source, Col::ParticleKe, energy_kev * KJ_PER_KEV);
            true
        }
        Err(_) => {
            st.ledger
                .transfer(source, Col::Escaped, energy_kev * KJ_PER_KEV);
            st.xray.stats.unspawned += 1;
            false
        }
    }
}

/// Fill held K vacancies and emit one bremsstrahlung continuum photon per
/// electron that decelerated near matter in this frame.
pub fn step(st: &mut State) {
    if !st.subatomic {
        return;
    }
    for k in 0..st.slots.len() {
        let slot = st.slots[k];
        let energy = st.xray.vacancy_kev[slot];
        if !(energy > 0.0 && energy.is_finite()) {
            continue;
        }
        st.xray.vacancy_kev[slot] = 0.0;
        let dir = rng::isotropic(
            st.rng_seed,
            Stream::Xray,
            st.frame_count,
            SUB_CHARACTERISTIC,
            slot as u32,
            K_CHAR_DIRECTION,
        );
        let pos = atom_position(st, slot);
        if emit(st, pos, dir, energy, Col::Ionization) {
            st.xray.stats.characteristic += 1;
        }
    }
    let n = st.xray.n_brems;
    for k in 0..n {
        let (id, slot, loss) = (
            st.xray.brems_id[k],
            st.xray.brems_slot[k] as usize,
            st.xray.brems_loss_kev[k],
        );
        if !st.active[slot] {
            continue;
        }
        let u = rng::uniform(
            st.rng_seed,
            Stream::Xray,
            st.frame_count,
            SUB_BREMS,
            id,
            K_BREMS_ENERGY,
        );
        let Some(energy) = continuum_energy_kev(loss, u) else {
            continue;
        };
        let dir = rng::isotropic(
            st.rng_seed,
            Stream::Xray,
            st.frame_count,
            SUB_BREMS,
            id,
            K_BREMS_DIRECTION,
        );
        let pos = atom_position(st, slot);
        if emit(st, pos, dir, energy, Col::Medium) {
            st.xray.stats.bremsstrahlung += 1;
        }
    }
    st.xray.n_brems = 0;
}

/// Drop all pending X-ray state when the Subatomic_Layer is switched off.
pub fn clear(st: &mut State) {
    st.xray.vacancy_kev.fill(0.0);
    st.xray.n_brems = 0;
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::particles::{self as pt, Spawn};
    use crate::scenes::load_scene_by_id_seeded;

    fn loaded(id: &str) -> Box<State> {
        let mut st = Box::new(State::new());
        assert!(load_scene_by_id_seeded(&mut st, id, Some(17)));
        st.subatomic = true;
        st
    }

    fn slot_of(st: &State, z: u8) -> usize {
        st.slots
            .iter()
            .copied()
            .find(|&slot| st.comp.z[slot] == z)
            .unwrap()
    }

    #[test]
    fn table_lines_and_continuum_use_kev_and_bounded_draws() {
        let close = |a: f64, b: f64| assert!((a - b).abs() < 1e-12, "{a} != {b}");
        let na = line_energies_kev(11).unwrap();
        close(na[0], 1.04098);
        close(na[1], 1.0711);
        let cu = line_energies_kev(29).unwrap();
        close(cu[0], 8.04778);
        close(cu[1], 8.90529);
        assert_eq!(line_energies_kev(1), None);
        close(characteristic_energy_kev(26, 0.0).unwrap(), 6.40384);
        close(characteristic_energy_kev(26, 0.9).unwrap(), 7.05798);
        assert_eq!(continuum_energy_kev(100.0, 0.0), Some(100.0));
        assert_eq!(continuum_energy_kev(100.0, 0.75), Some(25.0));
        assert_eq!(continuum_energy_kev(0.0, 0.5), None);
    }

    #[test]
    fn one_k_vacancy_emits_one_table_photon_and_conserves_the_ledger() {
        let mut st = loaded("atom_builder");
        let slot = slot_of(&st, 11);
        let energy = line_energies_kev(11).unwrap()[0];
        let sum0 = st.ledger.sum(0.0, 0.0, 0.0);
        assert!(hold_vacancy(&mut st, slot, energy));
        assert!(
            !hold_vacancy(&mut st, slot, energy),
            "OD7 permits one vacancy"
        );
        let held = st.ledger.sum(0.0, 0.0, 0.0);
        assert!((held - sum0 - energy * KJ_PER_KEV).abs() < 1e-12);
        step(&mut st);
        assert_eq!(
            (st.particles.n, st.particles.kind[0]),
            (1, Kind::Photon as u8)
        );
        assert_eq!(st.particles.ke[0].to_bits(), energy.to_bits());
        assert_eq!(
            (st.xray.stats.vacancies, st.xray.stats.characteristic),
            (1, 1)
        );
        assert!((st.ledger.sum(0.0, 0.0, 0.0) - held).abs() < 1e-12);

        while st.particles.n < MAX_PARTICLES {
            particles::spawn(
                &mut st,
                Kind::Photon,
                [10.0, 10.0, 0.0],
                [1.0, 0.0, 0.0],
                1.0,
            )
            .unwrap();
        }
        assert!(hold_vacancy(&mut st, slot, energy));
        let dropped = st.particles.stats.dropped;
        step(&mut st);
        assert_eq!(st.particles.n, MAX_PARTICLES);
        assert_eq!(st.particles.stats.dropped, dropped + 1);
        assert_eq!(st.xray.stats.unspawned, 1);
    }

    #[test]
    fn an_external_photoelectric_hit_fills_a_table_vacancy() {
        let mut st = loaded("atom_builder");
        let slot = slot_of(&st, 11);
        let pos = atom_position(&st, slot);
        let start = [pos[0] - 50.0, pos[1] - 10.0, pos[2]];
        pt::inject(
            &mut st,
            &Spawn {
                kind: Kind::Photon,
                pos: start,
                dir: [1.0, 0.0, 0.0],
                ke_kev: 10.0,
            },
        )
        .unwrap();
        super::super::interact::rebuild_cells(&mut st);
        assert_eq!(
            super::super::interact::segment(&mut st, 0, start, [1.0, 0.0, 0.0], 25.0, 75.0, true,),
            super::super::interact::Hit::Absorbed,
        );
        assert_eq!(st.xray.stats.vacancies, 1);
        step(&mut st);
        assert_eq!(st.xray.stats.characteristic, 1);
        let lines = line_energies_kev(11).unwrap();
        assert!(
            (0..st.particles.n).any(|i| {
                st.particles.kind[i] == Kind::Photon as u8
                    && lines
                        .iter()
                        .any(|&line| st.particles.ke[i].to_bits() == line.to_bits())
            }),
            "no Na characteristic photon"
        );
    }

    #[test]
    fn keyed_bremsstrahlung_aggregates_one_electron_and_moves_medium_energy() {
        let mut st = loaded("argon_liquid");
        let slot = slot_of(&st, 18);
        let pos = atom_position(&st, slot);
        let id = pt::inject(
            &mut st,
            &Spawn {
                kind: Kind::Electron,
                pos,
                dir: [1.0, 0.0, 0.0],
                ke_kev: 100.0,
            },
        )
        .unwrap();
        begin_frame(&mut st);
        note_deceleration(&mut st, 0, slot, 3.0);
        note_deceleration(&mut st, 0, slot, 2.0);
        st.ledger.add(Col::Medium, 5.0 * KJ_PER_KEV);
        let sum0 = st.ledger.sum(0.0, 0.0, 0.0);
        step(&mut st);
        assert_eq!(st.xray.stats.bremsstrahlung, 1);
        assert_eq!(st.particles.n, 2);
        let energy = st.particles.ke[1];
        let want = continuum_energy_kev(
            5.0,
            rng::uniform(
                st.rng_seed,
                Stream::Xray,
                st.frame_count,
                SUB_BREMS,
                id,
                K_BREMS_ENERGY,
            ),
        )
        .unwrap();
        assert_eq!(energy.to_bits(), want.to_bits());
        assert!(energy > 0.0 && energy <= 5.0);
        assert!((st.ledger.sum(0.0, 0.0, 0.0) - sum0).abs() < 1e-9);
    }
}
