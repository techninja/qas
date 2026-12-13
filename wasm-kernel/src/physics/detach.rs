// QAS physics — Unbound_Anion electrons leave (subatomic-expansion task 3.9;
// design Component 17's unbound-anion rule, Components 4, 14; the task 3.6
// and 3.19 notes).
//
// Which atoms. Component 17 calls an anion unbound when the +e that would
// make it is refused (`ionization::makes_unbound_anion`): charge −2 or
// lower, or charge −1 of an element Ning and Lu list as unbound. The
// Composition_API never makes one by +e, but other changes do: β⁺ leaves
// ²²Na's eleven electrons on ²²Ne (Ne⁻), α leaves ²¹⁰Po's 84 on ²⁰⁶Pb
// (Pb²⁻), ⁵Li → ⁴He + p leaves three on He (He⁻), and a user −p on a neutral
// atom leaves Z electrons on Z − 1. After the drain and the Decay_Engine,
// `step` looks at the atoms changed at this boundary (`interact::changed`,
// each once, however many Composition_Events the frame logged) and, while
// such an atom is an Unbound_Anion, takes its extra electron through
// `apply_op(.., RemoveE, Cause::Detachment)`. A loader's anion (a crystal's
// O²⁻) never changes at a boundary and stays.
//
// The electron. The Ionization_Table gives it 0 eV of binding (`ie(z, q)`
// for such a stage), so it leaves with nothing to spare: at rest in the
// atom's frame. It becomes an electron Radiation_Particle at the atom,
// moving with the atom's velocity: the atom keeps its velocity, so the
// electron takes ½(M_before − M_after)|v|² = ½m_e|v|² of its kinetic energy
// (the MD masses `composition::mass_of` gives) and m_e·v of its momentum. The
// ledger books that energy into `particle_ke`; the CE dE is 0; the rest
// energy stays in `rest_mass` (`Cause::electron_to_particle`). An atom at
// rest, or a full buffer, sends the electron to `escaped` with its rest
// energy (`Ledger::rest_leaves`). Such a slow electron is then captured by
// the first cation it passes within `interact::R_INT_PM` (`interact`): a
// kernel-born He²⁺ or H⁺ gathers electrons this way. The PE the new charge
// adds at fixed positions is booked into `ionization` by `pe_jump`. No
// random draw; nothing here allocates.
use super::composition;
use super::composition_api::{self as api, Cause, Op};
use super::decay::KJ_PER_KEV;
use super::interact::{self, Ix, IX_STRIDE, IXF_UNSPAWNED};
use super::ionization::{self, EA_UNBOUND};
use super::ledger::Col;
use super::particles::{self, Kind};
use super::types::*;

/// True when `slot` holds an Unbound_Anion (see the module comment).
pub fn unbound_anion(st: &State, slot: usize) -> bool {
    if slot >= MAX_ATOMS || !st.active[slot] { return false; }
    let (z, ne) = (st.comp.z[slot], st.comp.ne[slot]);
    let q = z as i16 - ne as i16;
    ne > 0 && (q <= -2 || (q == -1 && ionization::ea(z).1 == EA_UNBOUND))
}

/// An atom changed at this boundary is an Unbound_Anion.
pub fn pending(st: &State) -> bool { interact::changed(st).iter().any(|&s| unbound_anion(st, s as usize)) }

/// Frame-pipeline step 8, after the Decay_Engine (see the module comment).
pub fn step(st: &mut State) {
    let n = st.interact.n_changed;
    for k in 0..n {
        let slot = st.interact.changed[k] as usize;
        while unbound_anion(st, slot) {
            if !shed(st, slot) { break; }
        }
    }
}

/// Take one electron from the Unbound_Anion `slot`; false if the op failed.
fn shed(st: &mut State, slot: usize) -> bool {
    let (z, n, ne) = (st.comp.z[slot], st.comp.n[slot], st.comp.ne[slot]);
    let b = slot * ATOM_STRIDE;
    let m_old = st.atoms[b + 9];
    let v = [st.atoms[b + 3], st.atoms[b + 4], st.atoms[b + 5]];
    let (m_new, _) = composition::mass_of(st, slot, z, n, ne - 1);
    let v2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
    let ke_e = 0.5 * (m_old - m_new) * v2;
    let q0 = z as i16 - ne as i16;
    if api::apply_op(st, slot, Op::RemoveE, Cause::Detachment).is_err() { return false; }
    let at = [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]];
    let t_kev = ke_e / KJ_PER_KEV;
    let spawned = if t_kev > 0.0 && t_kev.is_finite() { particles::spawn(st, Kind::Electron, at, v, t_kev).ok() } else { None };
    let (id, flags) = match spawned {
        Some(id) => {
            st.ledger.add(Col::ParticleKe, t_kev * KJ_PER_KEV);
            (id as f64, 0)
        }
        None => {
            st.ledger.add(Col::Escaped, ke_e.max(0.0));
            st.ledger.rest_leaves(Kind::Electron.rest_kj());
            st.interact.stats.unspawned += 1;
            (-1.0, IXF_UNSPAWNED)
        }
    };
    st.interact.stats.detached += 1;
    let row: [f64; IX_STRIDE] = [st.frame_count as f64, Ix::Detachment as u8 as f64, -1.0, -1.0, slot as f64, z as f64,
                                 q0 as f64, 0.0, 0.0, 0.0, id, t_kev.max(0.0), 0.0, 0.0, flags as f64];
    interact::log(st, &row);
    true
}
