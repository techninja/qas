// QAS physics — the frame-boundary add-atom path (subatomic-expansion task
// 3.21; design Component 5 "Nucleons").
//
// `place` is the body `wasm_add_atom` (the worker's `addAtom` Command) has
// always run: it writes one atom into a free slot, sets its element columns
// from `st.el_table`, rebuilds the slot list and gives it its Natural_Mode
// Atom_Composition. The kernel uses the same path for an atom it makes
// itself: a stopped proton or α becomes an H⁺ or He²⁺ atom at the frame
// boundary (`particle_stop::settle`).
//
// Slots. A new atom takes the lowest inactive slot (`free_slot`), on every
// path, so the CLI, the Wasm_Build and the Sim_Worker, which apply the same
// commands at the same boundaries, agree on it. `wasm_add_atom` keeps its
// old behaviour when all `MAX_ATOMS` slots are taken (it overwrites slot 0);
// the kernel path does not add an atom then.
//
// Birth record. `State::born` holds, per slot, the id of the
// Radiation_Particle the atom was made from, or `NOT_BORN`: `place` clears
// it (a page atom, a reused slot), `particle_stop::settle` sets it and
// `wasm_remove_atom` clears it. The Sim_Worker gives such an atom its page id
// from it (`get_born_atoms`, `simCoreState.js`), since the page never sent
// one.
//
// Nothing here allocates: `slots` has `MAX_ATOMS` capacity from `State::new`.
use super::composition;
use super::types::*;

/// `State::born` of a slot whose atom was not made from a particle.
pub const NOT_BORN: u32 = u32::MAX;

/// One atom to place (the `wasm_add_atom` arguments).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct NewAtom {
    /// Position (pm) and velocity (pm/fs).
    pub pos: [f64; 3],
    pub vel: [f64; 3],
    /// Stored mass (u) and partial charge (e).
    pub mass: f64,
    pub charge: f64,
    /// Kernel element index.
    pub el: usize,
    /// Local temperature (K) of the O step.
    pub t_eff: f64,
}

/// The lowest inactive slot, or None when all `MAX_ATOMS` are taken.
pub fn free_slot(st: &State) -> Option<usize> { (0..MAX_ATOMS).find(|&k| !st.active[k]) }

/// Write `a` into `slot` and make it active (the `wasm_add_atom` body): the
/// columns, the element's LJ and reax rows, the slot list, the
/// Formal_Charge refresh flag, and the Natural_Mode composition with e from
/// an integer partial charge. Clears the slot's birth record.
pub fn place(st: &mut State, slot: usize, a: &NewAtom) {
    let b = slot * ATOM_STRIDE;
    let el_base = a.el * EL_STRIDE;
    st.atoms[b] = a.pos[0]; st.atoms[b + 1] = a.pos[1]; st.atoms[b + 2] = a.pos[2];
    st.atoms[b + 3] = a.vel[0]; st.atoms[b + 4] = a.vel[1]; st.atoms[b + 5] = a.vel[2];
    st.atoms[b + 6] = 0.0; st.atoms[b + 7] = 0.0; st.atoms[b + 8] = 0.0;
    st.atoms[b + 9] = a.mass;
    st.atoms[b + 10] = a.charge;
    st.atoms[b + 11] = st.el_table[el_base];
    st.atoms[b + 12] = st.el_table[el_base + 1];
    st.atoms[b + 13] = a.t_eff;
    st.reax[slot * REAX_STRIDE] = st.el_table[el_base + 2];
    st.reax[slot * REAX_STRIDE + 1] = st.el_table[el_base + 3];
    st.reax[slot * REAX_STRIDE + 2] = st.el_table[el_base + 4];
    st.el_idx[slot] = a.el;
    st.active[slot] = true;
    st.cooldowns[slot] = 0;
    st.rebuild_slots();
    st.formal_dirty = true;
    // Natural_Mode Atom_Composition (subatomic task 1.6); e follows an
    // integer partial charge, as for a legacy JSON scene.
    let q = composition::ion_charge(a.charge);
    composition::init_natural(st, slot, q);
    st.born[slot] = NOT_BORN;
}

/// `(slot, particle id)` of every active atom made from a Radiation_Particle,
/// in slot order (`get_born_atoms`, the CLI `BORN` lines). For the exports,
/// not the step loop.
pub fn born_rows(st: &State) -> Vec<f64> {
    st.slots.iter().filter(|&&s| st.born[s] != NOT_BORN).flat_map(|&s| [s as f64, st.born[s] as f64]).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn place_takes_the_lowest_free_slot_and_clears_the_birth_record() {
        let mut st = State::new();
        let h = NewAtom { pos: [10.0, 20.0, 0.0], vel: [0.5, 0.0, 0.0], mass: 1.008, charge: 0.0, el: 0, t_eff: 298.0 };
        for k in 0..3 { let s = free_slot(&st).unwrap(); assert_eq!(s, k); place(&mut st, s, &h); }
        st.born[1] = 7;
        assert_eq!(born_rows(&st), [1.0, 7.0]);
        st.active[1] = false;
        st.rebuild_slots();
        assert_eq!((free_slot(&st), born_rows(&st).len()), (Some(1), 0));
        place(&mut st, 1, &NewAtom { charge: 1.0, ..h });
        assert_eq!((st.born[1], st.n_atoms, st.comp.z[1], st.comp.ne[1]), (NOT_BORN, 3, 1, 0), "H⁺, natural");
        for k in 0..MAX_ATOMS { st.active[k] = true; }
        assert_eq!(free_slot(&st), None);
    }
}
