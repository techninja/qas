// QAS physics — stopping charged Radiation_Particles and the atoms they
// become (subatomic-expansion task 3.21; design Component 5 "Nucleons" and
// "Continuous slowing-down"; Req 31.1, 11.1).
//
// Stop rule. A charged particle stops at or below
//
//   E_stop = STOP_KT · k_B·T_bath = 3/2 · R·T_bath   (3.852·10⁻⁵ keV at 298 K),
//
// the mean kinetic energy of an atom in the scene's bath (`stop_kev`; R the
// `R_GAS` the O step uses, so "thermal" means what the thermostat means). The
// rule is tested before the particle moves (`particles::advance`), so a
// spawned slow proton stops where it was placed, and, since task 3.27, the
// continuous slowing-down (`stopping`) ends the walk where the residual range
// above E_stop runs out, with the kinetic energy E_stop left: the medium
// thermalises the particle. A bath at 0 K gives E_stop = 0: the particle
// stops where its whole range is spent. A proton and an α always have the
// threshold (task 3.21's interim rule, which stopped them only when spawned
// thermal); an electron and a positron have it while the Range_Scale is > 0,
// so with the medium off they still never stop (tasks 3.9–3.24). Every other
// kind returns 0 and never stops here: a neutron is neutral and only capture
// (task 3.23) or free decay (`free_decay`) ends it, and a photon is resolved
// within its birth frame. A stopped electron or positron comes to rest
// (`at_rest`, below); a stopped proton or α becomes an atom (`settle`).
//
// The atom (`settle`). A stopped proton becomes an H⁺ atom, ¹H with no
// electron (Z 1, N 0, e 0), and a stopped α a He²⁺ atom, ⁴He with none
// (Z 2, N 2, e 0), through the frame-boundary add-atom path
// (`atom_add::place`, the body of `wasm_add_atom`) in the lowest free slot.
// Its composition mass, the Nuclide_Table mass less Z electrons, equals the
// particle's rest mass bit for bit (`Kind::rest_u`), and its charge is the
// particle's. It keeps the particle's position and direction, with the speed
// √(2T/m) that gives the Newtonian atom the particle's kinetic energy T
// exactly (the momentum differs by T/4mc², 7·10⁻¹² at 25 meV). It gathers
// electrons later by electron capture (task 3.9). The slot records the
// particle's id (`State::born`), from which the Sim_Worker gives the page
// atom its id. With no free slot (all `MAX_ATOMS` taken) the particle stays
// a stopped particle and tries again at the next boundary
// (`ParticleStats::no_slot`).
//
// Ledger. The rest energy does not move: Component 6 counts a live
// particle's rest mass and an atom's composition mass in the same
// `rest_mass` column, and the two are equal. The kinetic energy moves from
// `particle_ke` to the atoms' kinetic energy, which the ledger reads from the
// atoms, so the sum is unchanged to rounding. The new atom's pair and
// self-energy terms enter the potential energy at the next force call, a
// frame-boundary force-field change the ledger does not book yet (the task
// 3.1 "Known gaps"; task 3.9 books it).
//
// Nothing here allocates.
use super::atom_add::{self, NewAtom};
use super::composition;
use super::decay::KJ_PER_KEV;
use super::interact;
use super::ledger::Col;
use super::particles::{self, Kind, TAG_ANNIHILATION};
use super::rng::{self, Stream};
use super::tracks::{TV_ANNIHILATION, TV_CAPTURE};
use super::types::{State, R_GAS};

/// The stop threshold in units of k_B·T_bath (see the module comment).
pub const STOP_KT: f64 = 1.5;

/// The stop threshold (keV) of a particle of `kind`: 3/2·k_B·T_bath for a
/// proton or an α, and, while the Range_Scale is > 0 (task 3.27: the medium
/// slows them), for an electron or a positron; 0 for every other kind.
pub fn stop_kev(st: &State, kind: Kind) -> f64 {
    let thermal = STOP_KT * R_GAS * st.bath_temp.max(0.0) / KJ_PER_KEV;
    match kind {
        Kind::Proton | Kind::Alpha => thermal,
        Kind::Electron | Kind::Positron if st.range_scale > 0.0 => thermal,
        _ => 0.0,
    }
}

/// Draw k of the annihilation photons' direction (k, k + 1) on the
/// `Particle` stream, sub 0 with the positron's id (task 3.27; k 2–7 are
/// the reserved per-particle interaction keys of task 3.9).
pub const K_ANNIHILATION_DIR: u32 = 2;

/// An electron or a positron, live record `i`, at its stop threshold at
/// the point `at` (box coordinates) comes to rest (task 3.27, Req 12.6, 12.7,
/// 34.6). `skip`: its birth point on its first walk. Returns the track flags
/// of its end; the caller removes the record (`Fate::Absorbed`), which is
/// booked here.
///
/// * An electron joins the nearest cation within `interact::R_INT_PM` of `at`
///   by the electron-capture rule of task 3.9 (`interact::capture`, its
///   distance as the impact parameter; a radiative-recombination photon),
///   `TV_CAPTURE`. A δ electron is not handed back to the ion it left: on
///   the first walk the atom at the birth point is passed over. With no such
///   cation it joins the implicit chamber gas: its kinetic energy goes to
///   `medium` and its rest energy leaves the simulation as an escaped
///   particle's does (`rest_leaves`, shown in `escaped`).
/// * A positron annihilates with an electron of the gas, at rest after the
///   gas takes its residual kinetic energy (`medium`): two photons of
///   m_e c² each, back to back along a keyed isotropic direction, born at
///   `at` and tagged `TAG_ANNIHILATION` (their Photon_Rays carry
///   `PR_ANNIHILATION`). The gas electron's rest energy is supplied from
///   outside (`external`); the two rest energies leave `rest_mass` for the
///   photons' `particle_ke`, so the ledger sum is unchanged and the pair's
///   momentum is zero, as is the photons'. `TV_ANNIHILATION`. A photon the
///   full buffer drops is escaped energy.
pub fn at_rest(st: &mut State, i: usize, kind: Kind, at: [f64; 3], skip: Option<[f64; 3]>) -> u32 {
    let p = &st.particles;
    let (id, t_kj) = (p.id[i], p.ke[i] * KJ_PER_KEV);
    let u = [p.dir[3 * i], p.dir[3 * i + 1], p.dir[3 * i + 2]];
    if kind == Kind::Positron {
        st.ledger.transfer(Col::ParticleKe, Col::Medium, t_kj);
        st.particles.ke[i] = 0.0;
        let (me_kj, me_kev) = (Kind::Electron.rest_kj(), Kind::Electron.rest_kev());
        st.ledger.supply(Col::RestMass, me_kj);
        st.ledger.add(Col::RestMass, -2.0 * me_kj);
        let d = rng::isotropic(st.rng_seed, Stream::Particle, st.frame_count, 0, id, K_ANNIHILATION_DIR);
        for dir in [d, d.map(|x| -x)] {
            if particles::spawn(st, Kind::Photon, at, dir, me_kev).is_ok() {
                let n = st.particles.n;
                st.particles.tag[n - 1] = TAG_ANNIHILATION;
                st.ledger.add(Col::ParticleKe, me_kj);
            } else {
                st.ledger.add(Col::Escaped, me_kj);
            }
        }
        st.particles.stats.annihilated += 1;
        return TV_ANNIHILATION;
    }
    if let Some((slot, b)) = interact::nearest_cation(st, at, skip) {
        if interact::capture(st, i, slot, b, u) { return TV_CAPTURE; }
    }
    st.ledger.transfer(Col::ParticleKe, Col::Medium, t_kj);
    st.ledger.rest_leaves(Kind::Electron.rest_kj());
    st.particles.stats.thermalised += 1;
    0
}

/// (Z, N) of the atom a stopped particle of `kind` becomes: ¹H for a
/// proton, ⁴He for an α; None for the other kinds.
pub fn atom_of(kind: Kind) -> Option<(u8, u16)> {
    match kind {
        Kind::Proton => Some((1, 0)),
        Kind::Alpha => Some((2, 2)),
        _ => None,
    }
}

/// Make live record `i`, a stopped proton or α, an atom (see the module
/// comment). True when it became one: the caller removes the record. False,
/// changing nothing but `ParticleStats::no_slot`, when no slot is free, and
/// for a kind that makes no atom.
pub fn settle(st: &mut State, i: usize) -> bool {
    let p = &st.particles;
    let Some(kind) = Kind::from_code(p.kind[i]) else { return false };
    let Some((z, n)) = atom_of(kind) else { return false };
    let Some(el) = composition::el_of_z(z) else { return false };
    let (id, ke_kj) = (p.id[i], p.ke[i] * KJ_PER_KEV);
    let pos = [p.pos[3 * i], p.pos[3 * i + 1], p.pos[3 * i + 2]];
    let dir = [p.dir[3 * i], p.dir[3 * i + 1], p.dir[3 * i + 2]];
    let Some(slot) = atom_add::free_slot(st) else {
        st.particles.stats.no_slot += 1;
        return false;
    };
    let mass = kind.rest_u();
    let speed = libm::sqrt(2.0 * ke_kj / mass);
    let a = NewAtom { pos, vel: dir.map(|d| d * speed), mass, charge: kind.charge() as f64, el, t_eff: st.bath_temp };
    atom_add::place(st, slot, &a);
    // The explicit nuclide: `derive` gives the Nuclide_Table mass less Z
    // electrons, the particle's rest mass, and keeps the charge and element.
    st.comp.n[slot] = n as i16;
    composition::derive(st, slot);
    st.born[slot] = id;
    st.ledger.add(Col::ParticleKe, 0.0 - ke_kj);
    st.particles.stats.settled += 1;
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::particles::{inject, Spawn};
    use crate::physics::types::ATOM_STRIDE;

    #[test]
    fn the_threshold_is_three_halves_kt_for_the_charged_kinds() {
        let mut st = State::new();
        st.bath_temp = 298.0;
        let e = stop_kev(&st, Kind::Proton);
        assert!((e - 3.852e-5).abs() < 1e-8, "{e}");
        assert_eq!(stop_kev(&st, Kind::Alpha), e);
        // Task 3.27: an electron or a positron stops at the same threshold while the medium slows it.
        assert_eq!([stop_kev(&st, Kind::Electron), stop_kev(&st, Kind::Positron)], [e, e]);
        for k in [Kind::Photon, Kind::Neutron] { assert_eq!(stop_kev(&st, k), 0.0); }
        st.range_scale = 0.0;
        for k in [Kind::Photon, Kind::Electron, Kind::Positron, Kind::Neutron] { assert_eq!(stop_kev(&st, k), 0.0); }
        assert_eq!(stop_kev(&st, Kind::Proton), e);
        st.bath_temp = 0.0;
        assert_eq!(stop_kev(&st, Kind::Proton), 0.0, "a 0 K bath stops nothing");
        assert_eq!([atom_of(Kind::Proton), atom_of(Kind::Alpha), atom_of(Kind::Neutron)], [Some((1, 0)), Some((2, 2)), None]);
    }

    #[test]
    fn a_stopped_proton_and_alpha_become_bare_atoms_of_their_rest_mass() {
        let mut st = Box::new(State::new());
        st.subatomic = true;
        for (k, kind) in [Kind::Proton, Kind::Alpha].into_iter().enumerate() {
            let s = Spawn { kind, pos: [100.0 + k as f64, 200.0, 5.0], dir: [0.0, 1.0, 0.0], ke_kev: 2e-5 };
            let id = inject(&mut st, &s).unwrap();
            assert!(settle(&mut st, 0));
            st.particles.n = 0;
            let b = k * ATOM_STRIDE;
            assert_eq!((st.comp.z[k], st.comp.n[k], st.comp.ne[k], st.born[k]), (atom_of(kind).unwrap().0, atom_of(kind).unwrap().1 as i16, 0, id));
            assert_eq!(st.atoms[b + 9].to_bits(), kind.rest_u().to_bits(), "{kind:?}: the composition mass is the rest mass");
            assert_eq!(st.atoms[b + 10], kind.charge() as f64);
            let ke = 0.5 * st.atoms[b + 9] * st.atoms[b + 4] * st.atoms[b + 4];
            assert!((ke - 2e-5 * KJ_PER_KEV).abs() < 1e-14, "{ke}");
        }
        assert_eq!((st.n_atoms, st.particles.stats.settled), (2, 2));
        assert_eq!(st.ledger.col(Col::ParticleKe), 0.0, "the kinetic energy left the particle column exactly");
    }
}
