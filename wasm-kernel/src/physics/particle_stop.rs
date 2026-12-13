// QAS physics — stopping charged Radiation_Particles and the atoms they
// become (subatomic-expansion task 3.21; design Component 5 "Nucleons" and
// "Continuous slowing-down"; Req 31.1, 11.1).
//
// Stop rule (interim, until task 3.27). No charged particle slows yet: the
// stopping-power table and the per-segment energy loss are task 3.27's. Until
// then a proton or an α stops only if it already has a thermal kinetic
// energy, at or below
//
//   E_stop = STOP_KT · k_B·T_bath = 3/2 · R·T_bath   (3.852·10⁻⁵ keV at 298 K),
//
// the mean kinetic energy of an atom in the scene's bath (`stop_kev`; R the
// `R_GAS` the O step uses, so "thermal" means what the thermostat means). A
// bath at 0 K stops nothing. In the interim the rule is tested once per
// frame, before the particle moves (`particles::advance`), so a spawned slow
// proton stops where it was placed. Task 3.27 drops its slowing in by
// testing the same threshold after each 25 pm segment's loss and ending the
// walk there; the threshold function and the conversion below stay. Every
// other kind returns 0 and never stops here: a neutron is neutral and only
// capture (task 3.23) or free decay (`free_decay`) ends it, an electron's and
// a positron's stop (electron capture, annihilation) are tasks 3.9 and 3.27,
// and a photon is resolved within its birth frame.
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
use super::ledger::Col;
use super::particles::Kind;
use super::types::{State, R_GAS};

/// The stop threshold in units of k_B·T_bath (see the module comment).
pub const STOP_KT: f64 = 1.5;

/// The interim stop threshold (keV) of a particle of `kind`: 3/2·k_B·T_bath
/// for a proton or an α, 0 for every other kind.
pub fn stop_kev(st: &State, kind: Kind) -> f64 {
    match kind {
        Kind::Proton | Kind::Alpha => STOP_KT * R_GAS * st.bath_temp.max(0.0) / KJ_PER_KEV,
        _ => 0.0,
    }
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
    fn the_threshold_is_three_halves_kt_for_protons_and_alphas_only() {
        let mut st = State::new();
        st.bath_temp = 298.0;
        let e = stop_kev(&st, Kind::Proton);
        assert!((e - 3.852e-5).abs() < 1e-8, "{e}");
        assert_eq!(stop_kev(&st, Kind::Alpha), e);
        for k in [Kind::Photon, Kind::Electron, Kind::Positron, Kind::Neutron] { assert_eq!(stop_kev(&st, k), 0.0); }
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
