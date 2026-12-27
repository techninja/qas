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
// Z_Placement (task 13.3, Req 41; design Component 23, D25). `place_z` adds
// one atom from a proton count Z, an optional neutron count N (`N_NATURAL`
// for Natural_Mode), a net integer charge q, a position, a velocity and a
// local temperature: `wasm_add_atom_z`, the Commands_File `addAtom` entry
// and, through the Wasm_Build, the worker `addAtomZ`. `check_z` validates
// first and nothing is written on an error, in this order:
//   14 badInput      a non-finite position, velocity or local temperature,
//                    or N below −1;
//   3 zBelowOne, 4 zAboveMax   Z outside 1–118;
//   8 noNuclide      an explicit N outside the listed ground-state range of Z;
//   11 unbound       a listed Particle_Unbound_Nuclide (refused in both
//                    layer states: with the layer off it could not break up);
//   6 neNegative, 7 neOverflow  e = Z − q below 0 or above 255;
//   12 unboundAnion  q = −1 for an element whose anion is unbound, or q ≤ −2;
//   13 noFreeSlot    every slot is taken (`wasm_add_atom` overwrites slot 0).
// It then takes the lowest free slot and runs `place` with the element of Z
// (`UNSUPPORTED_EL` for a Z without an Element_Table row), the charge q and a
// mass. A Z with a row and N omitted is placed at its Element_Table weight
// with the `init_natural` composition `place` gives, exactly what
// `wasm_add_atom` does with that element (Req 41.6). Every other placement
// takes the SMILES label path of task 1.6, `apply_label` and `derive`, at the
// mass `derive` gives (the nuclide's for an explicit N, `standard_mass(Z)` for
// Natural_Mode), whether the Subatomic_Layer is on or off; it writes only the
// new slot. `angles_dirty` is not set, as `wasm_add_atom` does not set it: a
// new atom has no bonds.
//
// Nothing here allocates: `slots` has `MAX_ATOMS` capacity from `State::new`.
use super::composition::{self, CompError, M_E_U, N_NATURAL, UNSUPPORTED_EL};
use super::nuclides::{self, full};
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
    super::xray::quench_slot(st, slot);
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

/// One atom to place by proton count (the `wasm_add_atom_z` arguments, task
/// 13.3). The counts are kept as given so that `check_z` sees an out-of-range
/// value before any narrowing.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct NewAtomZ {
    /// Position (pm) and velocity (pm/fs).
    pub pos: [f64; 3],
    pub vel: [f64; 3],
    /// Protons Z.
    pub z: u32,
    /// Neutrons N, or `N_NATURAL` (−1) for Natural_Mode.
    pub n: i32,
    /// Net integer charge q = Z − e.
    pub q: i32,
    /// Local temperature (K) of the O step.
    pub t_eff: f64,
}

/// The slot `place_z` would fill and the Full_Tier row of an explicit N, or
/// why it refuses `a` (the order of the module notes). Reads only.
pub fn check_z(st: &State, a: &NewAtomZ) -> Result<(usize, Option<u16>), CompError> {
    let finite = a.pos.iter().chain(a.vel.iter()).all(|v| v.is_finite()) && a.t_eff.is_finite();
    if !finite || a.n < N_NATURAL as i32 { return Err(CompError::BadInput); }
    if a.z < 1 { return Err(CompError::ZBelowOne); }
    if a.z > nuclides::max_z() as u32 { return Err(CompError::ZAboveMax); }
    let z = a.z as u8;
    let row = if a.n < 0 { None } else {
        let k = u16::try_from(a.n).ok().and_then(|n| nuclides::find(z, n)).ok_or(CompError::NoNuclide)?;
        if full::is_unbound(k) { return Err(CompError::Unbound); }
        Some(k)
    };
    let e = a.z as i64 - a.q as i64;
    if e < 0 { return Err(CompError::NeNegative); }
    if e > u8::MAX as i64 { return Err(CompError::NeOverflow); }
    if a.q < 0 && super::ionization::makes_unbound_anion(z, (a.q + 1) as i16) {
        return Err(CompError::UnboundAnion);
    }
    Ok((free_slot(st).ok_or(CompError::NoFreeSlot)?, row))
}

/// Place `a` by proton count (Z_Placement, the module notes): Ok(slot), or
/// the reason with nothing changed.
pub fn place_z(st: &mut State, a: &NewAtomZ) -> Result<usize, CompError> {
    let (slot, row) = check_z(st, a)?;
    let (z, q) = (a.z as u8, a.q as i16);
    let ne = (z as i16 - q) as u8;
    let kernel_el = composition::el_of_z(z);
    // The mass `derive` gives (`composition::mass_of`), so `derive` rewrites it unchanged.
    let mass = match (kernel_el, row) {
        (Some(el), None) => crate::layout::el_mass(el),
        (None, None) => composition::standard_mass(z),
        (_, Some(k)) => nuclides::mass_u(k) + (ne as f64 - z as f64) * M_E_U,
    };
    let el = kernel_el.unwrap_or(UNSUPPORTED_EL);
    place(st, slot, &NewAtom { pos: a.pos, vel: a.vel, mass, charge: q as f64, el, t_eff: a.t_eff });
    if kernel_el.is_none() || row.is_some() {
        let mass_number = if a.n < 0 { 0 } else { z as u16 + a.n as u16 };
        composition::apply_label(st, slot, &crate::layout::Label { z, a: mass_number, charge: Some(q as i8) });
    }
    Ok(slot)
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

    const AT: NewAtomZ = NewAtomZ { pos: [900.0, 600.0, 0.0], vel: [0.25, -0.5, 0.0], z: 118, n: 176, q: 0, t_eff: 298.0 };
    fn bits(v: &[f64]) -> Vec<u64> { v.iter().map(|x| x.to_bits()).collect() }

    #[test]
    fn a_kernel_element_with_n_omitted_is_the_wasm_add_atom_atom() {
        // Req 41.6 by construction: the same `place` call `wasm_add_atom` makes.
        for (z, q) in [(11u32, 1i32), (26, 0), (1, 0), (17, -1), (2, 0)] {
            let (mut by_z, mut by_el) = (State::new(), State::new());
            let s = place_z(&mut by_z, &NewAtomZ { z, n: -1, q, ..AT }).unwrap();
            let el = composition::el_of_z(z as u8).unwrap();
            let a = NewAtom { pos: AT.pos, vel: AT.vel, mass: crate::layout::el_mass(el), charge: q as f64, el, t_eff: AT.t_eff };
            let slot = free_slot(&by_el).unwrap();
            place(&mut by_el, slot, &a);
            assert_eq!((s, bits(&by_z.atoms), bits(&by_z.reax)), (0, bits(&by_el.atoms), bits(&by_el.reax)), "Z {z}");
            assert_eq!((by_z.el_idx[0], &by_z.comp, by_z.slots.clone()), (el, &by_el.comp, by_el.slots.clone()), "Z {z}");
            assert_eq!(composition::snapshot_row(&by_z, 0).map(f64::to_bits), composition::snapshot_row(&by_el, 0).map(f64::to_bits));
        }
    }

    #[test]
    fn any_z_is_placed_by_the_label_rule_with_the_layer_on_or_off() {
        let k294 = nuclides::find(118, 176).unwrap();
        for on in [false, true] {
            let mut st = State::new();
            st.subatomic = on;
            assert_eq!(place_z(&mut st, &AT), Ok(0), "²⁹⁴Og");
            let c = &st.comp;
            assert_eq!((st.el_idx[0], c.z[0], c.n[0], c.ne[0], c.net[0], c.nuclide[0], c.unsupported[0]),
                       (UNSUPPORTED_EL, 118, 176, 118, 0, k294, true));
            assert_eq!(st.atoms[9], nuclides::mass_u(k294));
            let row = composition::snapshot_row(&st, 0);
            assert_eq!((row[1], row[4] as u8 & composition::SNAP_UNSUPPORTED), (176.0, composition::SNAP_UNSUPPORTED));
            // ²H⁺: a kernel element with an explicit N, one electron short.
            assert_eq!(place_z(&mut st, &NewAtomZ { z: 1, n: 1, q: 1, ..AT }), Ok(1));
            let d = nuclides::find(1, 1).unwrap();
            assert_eq!((st.el_idx[1], st.comp.n[1], st.comp.ne[1], st.atoms[ATOM_STRIDE + 10]), (0, 1, 0, 1.0));
            assert_eq!(st.atoms[ATOM_STRIDE + 9], nuclides::mass_u(d) - M_E_U);
            // Natural xenon: no row, Natural_Mode, the natural nuclide at `standard_mass`.
            assert_eq!(place_z(&mut st, &NewAtomZ { z: 54, n: -1, q: 1, ..AT }), Ok(2));
            let b = 2 * ATOM_STRIDE;
            assert_eq!((st.comp.n[2], st.comp.ne[2], st.comp.nuclide[2], st.atoms[b + 10]),
                       (N_NATURAL, 53, composition::natural_index(54).unwrap(), 1.0));
            assert_eq!((st.atoms[b + 9], st.atoms[b + 13], st.n_atoms), (composition::standard_mass(54), 298.0, 3));
            assert!(st.formal_dirty && st.subatomic == on && st.born[2] == NOT_BORN);
        }
    }

    #[test]
    fn every_refusal_names_its_reason_and_changes_nothing() {
        use CompError::*;
        let mut st = State::new();
        place_z(&mut st, &NewAtomZ { z: 8, n: -1, ..AT }).unwrap();
        let cases = [
            (NewAtomZ { pos: [f64::NAN, 0.0, 0.0], z: 0, ..AT }, BadInput),
            (NewAtomZ { vel: [0.0, f64::INFINITY, 0.0], ..AT }, BadInput),
            (NewAtomZ { t_eff: f64::NAN, ..AT }, BadInput),
            (NewAtomZ { n: -2, ..AT }, BadInput),
            (NewAtomZ { z: 0, ..AT }, ZBelowOne),
            (NewAtomZ { z: 119, q: 500, ..AT }, ZAboveMax),
            (NewAtomZ { z: u32::MAX, ..AT }, ZAboveMax),
            (NewAtomZ { z: 1, n: 10, ..AT }, NoNuclide),
            (NewAtomZ { z: 118, n: 300, ..AT }, NoNuclide),
            (NewAtomZ { z: 118, n: 65_712, ..AT }, NoNuclide),
            (NewAtomZ { z: 1, n: 3, ..AT }, Unbound),
            (NewAtomZ { z: 1, n: 0, q: 2, ..AT }, NeNegative),
            (NewAtomZ { z: 118, q: -200, ..AT }, NeOverflow),
            (NewAtomZ { z: 7, n: -1, q: -1, ..AT }, UnboundAnion),
            (NewAtomZ { z: 18, n: -1, q: -1, ..AT }, UnboundAnion),
            (NewAtomZ { z: 17, n: -1, q: -2, ..AT }, UnboundAnion),
            (NewAtomZ { z: 17, n: -1, q: i32::MIN, ..AT }, NeOverflow),
        ];
        let (atoms, comp, n) = (bits(&st.atoms), st.comp.clone(), st.n_atoms);
        for (a, want) in cases {
            assert_eq!(place_z(&mut st, &a), Err(want), "{a:?}");
            assert!(bits(&st.atoms) == atoms && st.comp == comp && st.n_atoms == n, "{a:?} wrote");
        }
        assert_eq!([Unbound, NoFreeSlot, BadInput].map(CompError::code), [11, 13, 14]);
        assert_eq!(place_z(&mut st, &NewAtomZ { z: 17, n: -1, q: -1, ..AT }), Ok(1), "Cl⁻ is bound");
        for k in 0..MAX_ATOMS { st.active[k] = true; }
        assert_eq!(place_z(&mut st, &AT), Err(NoFreeSlot));
    }
}
