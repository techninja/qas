// Atom_Composition (subatomic-expansion Req 2, 4; design Component 2, D2–D4;
// task 1.6).
//
// Every atom slot carries its protons Z, neutrons N and electrons e in
// `State.comp`, a structure of arrays sized to `MAX_ATOMS` and allocated by
// `State::new` with the other per-slot buffers. A scene load therefore
// allocates it, whether the Subatomic_Layer is on or off, and the step loop
// never does.
//
// Load (metadata only). Every loader fills the composition of each atom it
// places from the atom's element index, stored mass and net charge
// (`init_natural`): Z from the element, N = `N_NATURAL`, e = Z − net, and the
// nuclide resolved from the stored mass (`natural_nuclide`), so H stored at
// mass 2.0 is ²H. No atom column, element index, charge or table changes, so
// an existing scene loads exactly the state it loaded before this feature.
//
// Nuclides (task 11.3, D13). `Composition::nuclide` is a Full_Tier row
// (`nuclides::find_state`), so any listed nucleus has one; its mass and
// stability come from its Detailed_Tier entry when it has one
// (`nuclides::mass_u`, `is_stable`). Natural_Mode resolves against the
// Detailed_Tier first (`natural_nuclide`), so every catalog atom keeps the
// nuclide it had with the Detailed_Tier alone.
// The catalog loader takes the net charge from the Formal_Charge fragments
// (design D9, `qeq::assign_formal`) with an integer partial charge kept on
// its own atom (`load_nets`); the legacy JSON loader and `wasm_add_atom`,
// which run no Formal_Charge pass, take it from an integer partial charge
// alone (`ion_charge`).
//
// SMILES labels. A bracket atom with an isotope, a charge or a symbol without
// an Element_Table row (`[13C]`, `[2H]`, `[Na+]`, `[O-2]`, `[Pb]`) sets its
// composition from the label and goes through `derive` at load
// (`apply_label`). No catalog SMILES has such a bracket
// (`tests/catalog_smiles.rs`).
//
// Derive. `derive(st, slot)` makes the element index, the LJ columns
// `atoms[b+11]` (ε) and `atoms[b+12]` (σ), the reax columns, the mass and the
// net charge follow the composition, reading the same `st.el_table` cells a
// load reads, so a derived atom equals one loaded with that element and mass.
// It allocates nothing. It does not touch velocities: the momentum-keeping
// rescale of a mass change belongs to the Composition_API operation
// (`composition_api::apply_op`, task 1.9) and the decay recoil to the
// Decay_Engine.
//
// Composition_API. The six operations, their error codes, the
// Composition_Event log and the pending-op queue are in
// `physics::composition_api`; `apply_op` and its types are re-exported here
// (`composition::apply_op`, design Component 2).
//
// Layer off. Nothing in the step loop reads `st.comp`, `derive` runs only at
// load for a labelled SMILES atom, and `state_hash` does not read the
// composition. The Snapshot v2 reads it, layer on or off, through the
// read-only `snapshot_rows` (`get_composition`, task 1.11) outside the step.
pub use super::composition_api::{apply_op, Cause, CompError, CompEvent, Op, Origin};
use super::nuclides::{self, full};
use super::types::*;

/// `Composition::n` of a Natural_Mode atom: the stored mass stands and the
/// neutron count is that of its nuclide (Req 2.3).
pub const N_NATURAL: i16 = -1;
/// `Composition::nuclide` of an atom whose (Z, N) is in neither tier of the
/// Nuclide_Table.
pub const NO_NUCLIDE: u16 = u16::MAX;
/// Electron rest mass in u (CODATA 2018: 5.485 799 090 65(16)×10⁻⁴ u,
/// https://physics.nist.gov/cgi-bin/cuu/Value?meu).
pub const M_E_U: f64 = 5.485_799_090_65e-4;
/// Element index of every Unsupported_Element (D4): Ne. Its element row is
/// noble with maximum valence 0 and every pair with it is `PAIR_NONBONDING`,
/// so the atom interacts through LJ (and Coulomb when charged) only, under
/// both non-bonded sets, with no Morse bond and no bond order.
pub const UNSUPPORTED_EL: usize = 20;
/// Z of each kernel element index (`layout::EL_SYMS` order).
pub const Z_OF_EL: [u8; N_ELEMENTS] = [
    1, 6, 7, 8, 9, 11, 12, 15, 16, 17, 18, 19, 20, 26, 35, 53, 2, 3, 4, 5, 10,
];
/// Element symbols by Z (IUPAC), index 0 the free neutron.
pub const SYMBOLS: [&str; 119] = [
    "n", "H", "He", "Li", "Be", "B", "C", "N", "O", "F", "Ne", "Na", "Mg", "Al", "Si", "P", "S",
    "Cl", "Ar", "K", "Ca", "Sc", "Ti", "V", "Cr", "Mn", "Fe", "Co", "Ni", "Cu", "Zn", "Ga", "Ge",
    "As", "Se", "Br", "Kr", "Rb", "Sr", "Y", "Zr", "Nb", "Mo", "Tc", "Ru", "Rh", "Pd", "Ag", "Cd",
    "In", "Sn", "Sb", "Te", "I", "Xe", "Cs", "Ba", "La", "Ce", "Pr", "Nd", "Pm", "Sm", "Eu", "Gd",
    "Tb", "Dy", "Ho", "Er", "Tm", "Yb", "Lu", "Hf", "Ta", "W", "Re", "Os", "Ir", "Pt", "Au", "Hg",
    "Tl", "Pb", "Bi", "Po", "At", "Rn", "Fr", "Ra", "Ac", "Th", "Pa", "U", "Np", "Pu", "Am", "Cm",
    "Bk", "Cf", "Es", "Fm", "Md", "No", "Lr", "Rf", "Db", "Sg", "Bh", "Hs", "Mt", "Ds", "Rg", "Cn",
    "Nh", "Fl", "Mc", "Lv", "Ts", "Og",
];

/// The per-slot Atom_Composition (design D2), `MAX_ATOMS` entries each.
#[derive(Clone, Debug, PartialEq)]
pub struct Composition {
    /// Protons.
    pub z: Vec<u8>,
    /// Neutrons, or `N_NATURAL`.
    pub n: Vec<i16>,
    /// Electrons.
    pub ne: Vec<u8>,
    /// Full_Tier row of the slot's state (ground state or isomer;
    /// `nuclides::find_state`, task 11.3), or `NO_NUCLIDE`.
    /// `nuclides::detailed` gives its Detailed_Tier entry when it has one.
    pub nuclide: Vec<u16>,
    /// Unsupported_Element marker (Req 4.2): Z has no Element_Table row.
    pub unsupported: Vec<bool>,
    /// Net charge Z − e already carried by the partial-charge model
    /// (`atoms[b+10]` and `formal`). `derive` shifts both by the difference
    /// to Z − e, so a derive with an unchanged e changes no charge.
    pub net: Vec<i16>,
    /// The state the slot left with its first Composition_API nucleon op
    /// (`composition_api::apply_op`), restored when a later nucleon op brings
    /// it back to that (Z, N) (Req 3.8). `Origin::default()` (z = 0): none.
    /// Every loader clears it (`init_natural`, `apply_label`); a decay that
    /// changes (Z, N) clears it (task 3.2).
    pub origin: Vec<Origin>,
    /// Net charge the slot gained through composition changes since its
    /// element was set (task 3.2): `derive` adds each change of Z − e and
    /// resets it to 0 when the element changes; every loader sets 0. A
    /// fixed-charge preset counts its Coulomb energy across the 1-2/1-3
    /// pairs that otherwise exclude Coulomb (`charge_shift`), so an ion made
    /// by an op or a decay acts as an ion on its bonded partners too.
    pub shift: Vec<i16>,
    /// Slots with `shift ≠ 0`; while 0 the force loop skips `charge_shift`.
    pub n_shifted: usize,
}

impl Composition {
    pub fn new() -> Self {
        Composition {
            z: vec![0; MAX_ATOMS],
            n: vec![N_NATURAL; MAX_ATOMS],
            ne: vec![0; MAX_ATOMS],
            nuclide: vec![NO_NUCLIDE; MAX_ATOMS],
            unsupported: vec![false; MAX_ATOMS],
            net: vec![0; MAX_ATOMS],
            origin: vec![Origin::default(); MAX_ATOMS],
            shift: vec![0; MAX_ATOMS],
            n_shifted: 0,
        }
    }

    /// Set `shift[slot]`, keeping `n_shifted`.
    pub fn set_shift(&mut self, slot: usize, v: i16) {
        let (was, is) = (self.shift[slot] != 0, v != 0);
        if is && !was {
            self.n_shifted += 1;
        }
        if was && !is {
            self.n_shifted -= 1;
        }
        self.shift[slot] = v;
    }
}

impl Default for Composition {
    fn default() -> Self {
        Self::new()
    }
}

// ── Element and nuclide lookups ───────────────────────────────────────────────

/// Kernel element index of Z, or None when Z has no Element_Table row.
pub fn el_of_z(z: u8) -> Option<usize> {
    Z_OF_EL.iter().position(|&x| x == z)
}

/// Element symbol of Z (`"?"` beyond 118).
pub fn symbol(z: u8) -> &'static str {
    SYMBOLS.get(z as usize).copied().unwrap_or("?")
}

/// Z of an element symbol (1–118), case-sensitive.
pub fn z_of_symbol(sym: &str) -> Option<u8> {
    (1..SYMBOLS.len())
        .find(|&z| SYMBOLS[z] == sym)
        .map(|z| z as u8)
}

/// The Natural_Mode nuclide of Z without a stored mass (Full_Tier row): the
/// most abundant isotope (NUBASE2020), else the longest-lived bound ground
/// state (²⁰⁹Po for Po, which has no primordial isotope), else None (Z 0 or
/// above 118). For every Element_Table element this is the Detailed_Tier's
/// most abundant entry, as before task 11.3; natural Pb is ²⁰⁸Pb, which the
/// Detailed_Tier (²⁰⁶Pb only) does not hold.
pub fn natural_index(z: u8) -> Option<u16> {
    if z == 0 {
        return None;
    }
    nuclides::most_abundant(z).or_else(|| nuclides::longest_lived(z))
}

/// Mass number on the line of β-stability, A = Z·(1.98 + 0.0155·A^(2/3))
/// solved by fixed-point iteration from A = 2Z (the liquid-drop valley; an
/// Illustrative_Marker quantity). Used only for a Z with no tabulated nuclide
/// and no Element_Table row, which since the Full_Tier (task 11.3) means Z 0
/// or Z above 118; ≥ max(Z, 1).
pub fn stability_a(z: u8) -> u16 {
    let zf = z as f64;
    let mut a = 2.0 * zf;
    for _ in 0..8 {
        let c = libm::cbrt(a);
        a = zf * (1.98 + 0.0155 * c * c);
    }
    (libm::round(a) as u16).max(z as u16).max(1)
}

/// Natural_Mode mass of Z in u: the Element_Table standard atomic weight
/// (`layout::el_mass`) for an element with a row, else the neutral-atom mass
/// of `natural_index(z)` (every Z from 1 to 118 has one), else `stability_a(z)`.
pub fn standard_mass(z: u8) -> f64 {
    if let Some(el) = el_of_z(z) {
        return crate::layout::el_mass(el);
    }
    match natural_index(z) {
        Some(k) => nuclides::mass_u(k),
        None => stability_a(z) as f64,
    }
}

/// Nuclide (Full_Tier row) of a Natural_Mode atom of Z with stored mass
/// `mass`, Detailed_Tier first (D13):
/// 1. the ground state with A = round(mass) when it has a Detailed_Tier entry
///    (²H for an H stored at 2.0, ³H at 3.016);
/// 2. else `natural_index(z)`, the natural isotope: ⁷⁹Br for Br at 79.904,
///    whose A = 80 is the Full_Tier-only ⁸⁰Br, and ⁶⁴Zn for Zn at 65.38;
/// 3. else `NO_NUCLIDE`.
/// The stored-mass match reads the Detailed_Tier only, because a stored mass
/// is a standard atomic weight or one of the curated isotopes; matched in the
/// Full_Tier, a weight would land on a radioactive neighbour (⁸⁰Br, ⁶⁵Zn).
pub fn natural_nuclide(z: u8, mass: f64) -> u16 {
    if z == 0 {
        return NO_NUCLIDE;
    }
    let a = libm::round(mass);
    if a >= z as f64 && a < u16::MAX as f64 {
        let k = nuclides::find(z, a as u16 - z as u16).filter(|&k| nuclides::detailed(k).is_some());
        if let Some(k) = k {
            return k;
        }
    }
    natural_index(z).unwrap_or(NO_NUCLIDE)
}

// ── Per-slot reads ────────────────────────────────────────────────────────────

/// Neutron count of `slot`: the explicit N, or the Natural_Mode nuclide's
/// (round(mass) − Z when the nuclide is not tabulated).
pub fn neutrons(st: &State, slot: usize) -> u16 {
    let c = &st.comp;
    if c.n[slot] >= 0 {
        return c.n[slot] as u16;
    }
    match c.nuclide[slot] {
        NO_NUCLIDE => {
            let a = libm::round(st.atoms[slot * ATOM_STRIDE + 9]);
            let z = c.z[slot] as f64;
            if a.is_finite() && a > z {
                (a - z).min(u16::MAX as f64) as u16
            } else {
                0
            }
        }
        k => full::n(k) as u16,
    }
}

/// Net integer charge Z − e of `slot` (Req 2.2).
pub fn net_charge(st: &State, slot: usize) -> i16 {
    st.comp.z[slot] as i16 - st.comp.ne[slot] as i16
}

/// Nuclide symbol of `slot`: mass number, `m` for an isomer, element symbol
/// of Z for any Z (`2H`, `14C`, `24mNa`, `208Pb`, `128Xe`).
pub fn nuclide_label(st: &State, slot: usize) -> String {
    let z = st.comp.z[slot];
    let a = z as u32 + neutrons(st, slot) as u32;
    let isomer = st.comp.nuclide[slot] != NO_NUCLIDE && full::isomer(st.comp.nuclide[slot]) > 0;
    format!("{a}{}{}", if isomer { "m" } else { "" }, symbol(z))
}

// ── Snapshot rows (Req 2.7, 5.1; task 1.11) ───────────────────────────────────

/// f64 per atom in `get_composition` and in the Snapshot v2 composition
/// block: `[z, n, ne, net, flags]` (`src/sim/simProtocolLayout.js`
/// `COMP_STRIDE`). `n` is resolved (`neutrons`), `net` is Z − e.
pub const SNAP_COMP_STRIDE: usize = 5;
/// `flags` bit: Unsupported_Element marker (Req 4.2).
pub const SNAP_UNSUPPORTED: u8 = 1;
/// `flags` bit: Natural_Mode (`N_NATURAL`); `n` is the nuclide's N.
pub const SNAP_NATURAL: u8 = 2;
/// `flags` bit: the slot's nuclide is tabulated and not stable
/// (`nuclides::is_stable`, either tier).
pub const SNAP_RADIOACTIVE: u8 = 4;
/// `flags` bit: the slot's nuclide is an isomer (`24mNa`).
pub const SNAP_ISOMER: u8 = 8;
/// `flags` bit: (Z, N) is in neither tier of the Nuclide_Table (`NO_NUCLIDE`).
pub const SNAP_UNTABULATED: u8 = 16;
/// `flags` bit: the nuclide's mass or half-life is estimated from
/// systematics (AME2020 / NUBASE2020 `#`; task 11.3), shown with an
/// Illustrative_Marker.
pub const SNAP_ESTIMATED: u8 = 32;

/// The Snapshot `flags` of `slot` (`SNAP_*` bits).
pub fn snapshot_flags(st: &State, slot: usize) -> u8 {
    let c = &st.comp;
    let mut f = if c.unsupported[slot] {
        SNAP_UNSUPPORTED
    } else {
        0
    };
    if c.n[slot] < 0 {
        f |= SNAP_NATURAL;
    }
    match c.nuclide[slot] {
        NO_NUCLIDE => f |= SNAP_UNTABULATED,
        k => {
            if !nuclides::is_stable(k) {
                f |= SNAP_RADIOACTIVE;
            }
            if full::isomer(k) > 0 {
                f |= SNAP_ISOMER;
            }
            if full::is_estimated(k) {
                f |= SNAP_ESTIMATED;
            }
        }
    }
    f
}

/// The Snapshot row `[z, n, ne, net, flags]` of `slot`.
pub fn snapshot_row(st: &State, slot: usize) -> [f64; SNAP_COMP_STRIDE] {
    let c = &st.comp;
    [
        c.z[slot] as f64,
        neutrons(st, slot) as f64,
        c.ne[slot] as f64,
        net_charge(st, slot) as f64,
        snapshot_flags(st, slot) as f64,
    ]
}

/// `snapshot_row` of every active slot in slot order (the order of
/// `get_atom_props`), `SNAP_COMP_STRIDE` f64 each. Read-only.
pub fn snapshot_rows(st: &State) -> Vec<f64> {
    let mut out = Vec::with_capacity(st.slots.len() * SNAP_COMP_STRIDE);
    for &i in &st.slots {
        out.extend_from_slice(&snapshot_row(st, i));
    }
    out
}

// ── Electron configuration (Req 2.5) ──────────────────────────────────────────

/// Subshells (n, l) in Madelung filling order (n + l, then n), through 7p.
pub const SUBSHELLS: [(u8, u8); 19] = [
    (1, 0),
    (2, 0),
    (2, 1),
    (3, 0),
    (3, 1),
    (4, 0),
    (3, 2),
    (4, 1),
    (5, 0),
    (4, 2),
    (5, 1),
    (6, 0),
    (4, 3),
    (5, 2),
    (6, 1),
    (7, 0),
    (5, 3),
    (6, 2),
    (7, 1),
];

/// Occupancy of each `SUBSHELLS` entry for `ne` electrons, filled in order
/// to 2(2l + 1) each (the Aufbau rule without its exceptions, an
/// Illustrative_Marker quantity: exact for the neutral ground state of all 21
/// Element_Table elements, since the first exceptions are Cr and Cu; a
/// transition-metal cation loses its ns electrons first in reality).
/// Electrons beyond 118 are not placed.
pub fn subshell_occupancy(ne: u8) -> [u8; 19] {
    let mut occ = [0u8; 19];
    let mut left = ne;
    for (k, &(_, l)) in SUBSHELLS.iter().enumerate() {
        let take = left.min(2 * (2 * l + 1));
        occ[k] = take;
        left -= take;
    }
    occ
}

/// Electrons per principal shell n = 1 … 7 for `ne` electrons
/// (`subshell_occupancy` summed by n). The Inspector and the
/// Excitation_Engine both read this one function.
pub fn shell_occupancy(ne: u8) -> [u8; 7] {
    let mut shells = [0u8; 7];
    for (k, &o) in subshell_occupancy(ne).iter().enumerate() {
        shells[SUBSHELLS[k].0 as usize - 1] += o;
    }
    shells
}

// ── Load ──────────────────────────────────────────────────────────────────────

/// round(q) when the partial charge `q` is an integer (within 1e-6): an ion
/// such as Na⁺ +1 or Ca²⁺ +2, or a neutral atom at 0. None for a fractional
/// molecular partial charge such as water's −0.66 / +0.33.
pub fn integer_charge(q: f64) -> Option<i16> {
    let r = libm::round(q);
    (q.is_finite() && (q - r).abs() <= 1e-6).then(|| r.clamp(-255.0, 255.0) as i16)
}

/// Integer net charge of an atom with partial charge `q` when no
/// Formal_Charge pass ran: `integer_charge(q)`, else 0.
pub fn ion_charge(q: f64) -> i16 {
    integer_charge(q).unwrap_or(0)
}

/// Net charge per slot of a catalog load, right after its Formal_Charge
/// pass (D9, `qeq::assign_formal`, whose BO_Graph fragment labels are still
/// in `scratch.qeq`). An atom with an integer partial charge carries it
/// (`integer_charge`); the rest of its fragment's Formal_Charge total goes
/// to the fragment's heaviest atom with a fractional partial charge (lowest
/// slot on ties), else to the fragment's heaviest atom. So every fragment
/// keeps its D9 total: water 0, the O of hydronium +1 and of hydroxide −1,
/// and each Na⁺ and Cl⁻ of a bonded rock-salt sheet ±1 (where D9 alone puts
/// the sheet's total 0 on one Cl).
pub fn load_nets(st: &State) -> Vec<i16> {
    let qs = &st.scratch.qeq;
    let mut net = vec![0i16; MAX_ATOMS];
    let mut rem = vec![0i32; MAX_ATOMS];
    let mut host = vec![u16::MAX; MAX_ATOMS];
    for &i in &st.slots {
        let l = qs.frag_of[i] as usize;
        rem[l] += st.formal[i] as i32;
        match integer_charge(st.atoms[i * ATOM_STRIDE + 10]) {
            Some(q) => {
                net[i] = q;
                rem[l] -= q as i32;
            }
            None => {
                let h = host[l];
                if h == u16::MAX
                    || st.atoms[i * ATOM_STRIDE + 9] > st.atoms[h as usize * ATOM_STRIDE + 9]
                {
                    host[l] = i as u16;
                }
            }
        }
    }
    for &i in &st.slots {
        let l = qs.frag_of[i] as usize;
        let h = if host[l] != u16::MAX {
            host[l] as usize
        } else {
            qs.frag_heavy[l] as usize
        };
        if rem[l] != 0 && h == i {
            net[i] = (net[i] as i32 + rem[l]).clamp(-255, 255) as i16;
        }
    }
    net
}

/// Natural_Mode composition of `slot` from its element index, stored mass and
/// net charge `net` (e = Z − net, clamped to 0 … 255). Metadata only.
pub fn init_natural(st: &mut State, slot: usize, net: i16) {
    if slot >= MAX_ATOMS {
        return;
    }
    super::excitation::quench_slot(st, slot);
    let z = Z_OF_EL.get(st.el_idx[slot]).copied().unwrap_or(0);
    let ne = (z as i16 - net).clamp(0, u8::MAX as i16) as u8;
    let mass = st.atoms[slot * ATOM_STRIDE + 9];
    let c = &mut st.comp;
    c.z[slot] = z;
    c.n[slot] = N_NATURAL;
    c.ne[slot] = ne;
    c.nuclide[slot] = natural_nuclide(z, mass);
    c.unsupported[slot] = false;
    c.net[slot] = z as i16 - ne as i16;
    c.origin[slot] = Origin::default();
    c.set_shift(slot, 0);
}

/// `init_natural` for every active slot, the net charge from an integer
/// partial charge (`ion_charge`): the legacy JSON scene loader.
pub fn init_from_charges(st: &mut State) {
    for k in 0..st.slots.len() {
        let i = st.slots[k];
        let q = ion_charge(st.atoms[i * ATOM_STRIDE + 10]);
        init_natural(st, i, q);
    }
}

/// Apply the SMILES bracket label of the atom just placed in `slot`
/// (`layout::Label`): Z from the symbol, N = A − Z from the isotope digits
/// (Natural_Mode without them, or when A < Z), e = Z − the bracket charge.
/// The scene's partial charge already carries the bracket charge
/// (`place_molecule`), so the label changes no charge; `derive` sets the
/// mass, the element and the fallback columns. Returns false, changing
/// nothing, when the label defines no more than the element.
pub fn apply_label(st: &mut State, slot: usize, l: &crate::layout::Label) -> bool {
    if slot >= MAX_ATOMS || !l.applies() {
        return false;
    }
    let z = l.z;
    let n = if l.a >= z as u16 {
        (l.a - z as u16).min(i16::MAX as u16) as i16
    } else {
        N_NATURAL
    };
    let ne = (z as i16 - l.charge.unwrap_or(0) as i16).clamp(0, u8::MAX as i16) as u8;
    let c = &mut st.comp;
    (c.z[slot], c.n[slot], c.ne[slot]) = (z, n, ne);
    c.net[slot] = z as i16 - ne as i16;
    c.origin[slot] = Origin::default();
    c.set_shift(slot, 0);
    derive(st, slot);
    true
}

/// Compositions of a catalog load right after its Formal_Charge pass (D9):
/// `placed[k]` is the slot of atom k and `labels[k]` its SMILES label (empty
/// for explicit geometry). An unlabelled atom gets `init_natural` with its
/// `load_nets` net charge. A labelled atom without a bracket charge takes
/// e = Z − that net charge and is derived again when that changes e (the
/// electron mass of an explicit nuclide); one with a bracket charge keeps it.
/// Writes `st.comp` only (and, for a labelled atom, what `derive` writes).
pub fn load_compositions(st: &mut State, placed: &[usize], labels: &[crate::layout::Label]) {
    let nets = load_nets(st);
    for (k, &i) in placed.iter().enumerate() {
        let f = nets[i];
        match labels.get(k) {
            Some(l) if l.applies() => {
                if l.charge.is_some() {
                    continue;
                }
                let z = st.comp.z[i];
                let ne = (z as i16 - f).clamp(0, u8::MAX as i16) as u8;
                if ne != st.comp.ne[i] {
                    st.comp.ne[i] = ne;
                    st.comp.net[i] = z as i16 - ne as i16;
                    derive(st, i);
                }
            }
            _ => init_natural(st, i, f),
        }
    }
}

// ── Derive ────────────────────────────────────────────────────────────────────

/// The MD mass (u) and Full_Tier row `derive` gives `slot` for the
/// composition (z, n, ne), from its current element, mass and nuclide (the
/// mass rule of `derive` below, which calls it). Pure: the
/// Particle_Interactions (task 3.9) solve their kinematics with the mass an
/// electron op will give the atom before they apply it.
pub fn mass_of(st: &State, slot: usize, z: u8, n: i16, ne: u8) -> (f64, u16) {
    let b = slot * ATOM_STRIDE;
    let (old_el, was_unsupported) = (st.el_idx[slot], st.comp.unsupported[slot]);
    let (el, unsupported) = match el_of_z(z) {
        Some(e) => (e, false),
        None => (UNSUPPORTED_EL, true),
    };
    if n < 0 {
        let keep = !unsupported && !was_unsupported && el == old_el;
        let m = if keep {
            st.atoms[b + 9]
        } else {
            standard_mass(z)
        };
        (m, natural_nuclide(z, m))
    } else {
        let nu = n as u16;
        let cur = st.comp.nuclide[slot];
        let same = cur != NO_NUCLIDE && full::z(cur) == z && full::n(cur) as u16 == nu;
        let k = if same {
            cur
        } else {
            nuclides::find(z, nu).unwrap_or(NO_NUCLIDE)
        };
        let neutral = if k == NO_NUCLIDE {
            super::liquid_drop::mass_u(z, nu)
        } else {
            nuclides::mass_u(k)
        };
        (neutral + (ne as f64 - z as f64) * M_E_U, k)
    }
}

/// Make `slot`'s derived identity follow its composition (Req 2.2, 2.4,
/// 4.1, 4.4), before the next force evaluation and without allocation:
/// * element: `el_of_z(z)`; a Z without a row is an Unsupported_Element,
///   element `UNSUPPORTED_EL` with the marker set (D4);
/// * LJ columns `atoms[b+11]`, `atoms[b+12]` and the three reax columns from
///   that element's `st.el_table` row (`atoms[b+13]` is the local
///   temperature, not an LJ column, and is left alone);
/// * mass: Natural_Mode keeps the stored mass while the element is
///   unchanged and supported, else `standard_mass(z)`; an explicit N takes
///   the Nuclide_Table neutral-atom mass (`nuclides::mass_u`: the
///   Detailed_Tier entry's, else the Full_Tier row's; the slot's isomer when
///   it already holds one of this (Z, N)) plus (e − Z)·m_e, or, when (Z, N)
///   is in neither tier, the liquid-drop estimate (`liquid_drop::mass_u`,
///   Illustrative; task 3.19, which breaks such a nucleus up at the next
///   boundary; Z + N u before it);
/// * net charge Z − e: the partial charge `atoms[b+10]` and the Formal_Charge
///   shift by its change since the last derive (`Composition::net`), so the
///   existing partial-charge model keeps running on top of it (D3), and
///   `Composition::shift` adds it (task 3.2; reset to 0 by an element
///   change, whose new bonded terms are taken as built for its charge);
/// * an element change drops the slot's per-pair Morse seeds, which belong to
///   the old element's bonds.
pub fn derive(st: &mut State, slot: usize) {
    if slot >= MAX_ATOMS {
        return;
    }
    // A changed composition invalidates the neutral-atom spectral level;
    // release any held excitation to the medium before deriving the identity.
    super::excitation::quench_slot(st, slot);
    let (z, n, ne) = (st.comp.z[slot], st.comp.n[slot], st.comp.ne[slot]);
    let b = slot * ATOM_STRIDE;
    let (old_el, was_unsupported) = (st.el_idx[slot], st.comp.unsupported[slot]);
    let (el, unsupported) = match el_of_z(z) {
        Some(e) => (e, false),
        None => (UNSUPPORTED_EL, true),
    };
    let (mass, nuclide) = mass_of(st, slot, z, n, ne);
    // Inside the Subatomic_Layer's frame boundary, note the change (task 3.9:
    // the PE-jump stages and the Unbound_Anion check read it).
    super::interact::note_change(st, slot);
    st.el_idx[slot] = el;
    let eb = el * EL_STRIDE;
    st.atoms[b + 9] = mass;
    st.atoms[b + 11] = st.el_table[eb];
    st.atoms[b + 12] = st.el_table[eb + 1];
    for k in 0..REAX_STRIDE {
        st.reax[slot * REAX_STRIDE + k] = st.el_table[eb + 2 + k];
    }
    let net = z as i16 - ne as i16;
    let d = net - st.comp.net[slot];
    if d != 0 {
        st.atoms[b + 10] += d as f64;
        st.formal[slot] = (st.formal[slot] as i16 + d).clamp(i8::MIN as i16, i8::MAX as i16) as i8;
    }
    let el_changed = el != old_el || unsupported != was_unsupported;
    let c = &mut st.comp;
    c.net[slot] = net;
    c.nuclide[slot] = nuclide;
    c.unsupported[slot] = unsupported;
    let shift = if el_changed {
        0
    } else {
        c.shift[slot].saturating_add(d)
    };
    c.set_shift(slot, shift);
    if el_changed {
        forget_morse_seeds(st, slot);
    }
}

/// Remove every per-pair Morse seed involving `slot`, compacting the list in place.
fn forget_morse_seeds(st: &mut State, slot: usize) {
    let mut w = 0;
    for k in 0..st.n_morse_seed {
        let r = k * MORSE_SEED_STRIDE;
        let (i, j) = (st.morse_seed[r] as usize, st.morse_seed[r + 1] as usize);
        if i == slot || j == slot {
            continue;
        }
        if w != k {
            st.morse_seed
                .copy_within(r..r + MORSE_SEED_STRIDE, w * MORSE_SEED_STRIDE);
        }
        w += 1;
    }
    st.n_morse_seed = w;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn symbol_tables_agree_with_the_element_set() {
        assert_eq!(SYMBOLS.len(), 119);
        for (e, &z) in Z_OF_EL.iter().enumerate() {
            assert_eq!(
                SYMBOLS[z as usize],
                crate::layout::EL_SYMS[e],
                "element index {e}"
            );
            assert_eq!(el_of_z(z), Some(e));
        }
        for z in 1..=118u8 {
            assert_eq!(z_of_symbol(symbol(z)), Some(z), "Z {z}");
        }
        assert_eq!(
            [symbol(26), symbol(53), symbol(82), symbol(84), symbol(118)],
            ["Fe", "I", "Pb", "Po", "Og"]
        );
        assert_eq!(
            (z_of_symbol("Xx"), z_of_symbol("n"), symbol(200)),
            (None, None, "?")
        );
        assert_eq!(SYMBOLS[Z_OF_EL[UNSUPPORTED_EL] as usize], "Ne");
    }

    #[test]
    fn natural_nuclides_follow_the_stored_mass() {
        let name = |k: u16| {
            (
                symbol(full::z(k)),
                full::z(k) as u16 + full::n(k) as u16,
                full::isomer(k),
            )
        };
        assert_eq!(name(natural_nuclide(1, 1.008)), ("H", 1, 0));
        assert_eq!(name(natural_nuclide(1, 1.0)), ("H", 1, 0));
        assert_eq!(name(natural_nuclide(1, 2.0)), ("H", 2, 0));
        assert_eq!(
            name(natural_nuclide(1, 4.0)),
            ("H", 1, 0),
            "⁴H is listed but has no Detailed_Tier entry"
        );
        assert_eq!(name(natural_nuclide(17, 35.45)), ("Cl", 35, 0));
        // Detailed_Tier first: A = 80 is the Full_Tier-only ⁸⁰Br (17.68 min).
        assert!(nuclides::find(35, 45).is_some_and(|k| nuclides::detailed(k).is_none()));
        assert_eq!(name(natural_nuclide(35, 79.904)), ("Br", 79, 0));
        assert_eq!(name(natural_nuclide(26, 55.845)), ("Fe", 56, 0));
        assert_eq!(name(natural_nuclide(53, 126.904)), ("I", 127, 0));
        // Elements beyond the Detailed_Tier take the natural isotope from the
        // Full_Tier, whatever the stored mass.
        assert_eq!(
            name(natural_nuclide(84, 1.0)),
            ("Po", 209, 0),
            "longest-lived Po"
        );
        assert_eq!(name(natural_nuclide(30, 65.38)), ("Zn", 64, 0), "not ⁶⁵Zn");
        assert_eq!(name(natural_nuclide(54, 131.293)), ("Xe", 132, 0));
        assert_eq!(natural_index(82).map(name), Some(("Pb", 208, 0)));
        assert_eq!(natural_index(118).map(name), Some(("Og", 295, 0)));
        assert_eq!(
            (
                natural_nuclide(0, 1.0),
                natural_index(0),
                natural_index(119)
            ),
            (NO_NUCLIDE, None, None)
        );
    }

    #[test]
    fn natural_isotopes_of_the_element_table_are_detailed_tier_entries() {
        // Every Element_Table element resolves as it did with the Detailed_Tier
        // alone: its most abundant Detailed_Tier entry (task 1.6's rule).
        use nuclides::NUCLIDES;
        for &z in Z_OF_EL.iter() {
            let mut best: Option<usize> = None;
            for (d, e) in NUCLIDES.iter().enumerate() {
                if e.z != z || e.isomer != 0 || e.abundance <= 0.0 {
                    continue;
                }
                if best.map_or(true, |b| e.abundance > NUCLIDES[b].abundance) {
                    best = Some(d);
                }
            }
            let want = nuclides::full_row(best.unwrap() as u16);
            assert_eq!(natural_index(z), Some(want), "Z {z}");
            assert_eq!(
                natural_nuclide(z, standard_mass(z)),
                want,
                "Z {z} at its standard weight"
            );
        }
    }

    #[test]
    fn stability_line_is_near_the_standard_weights() {
        // Pb 207.2, Sn 118.71, Zn 65.38, Al 26.98 (standard atomic weights): within 5 %.
        for (z, w) in [(82u8, 207.2), (50, 118.71), (30, 65.38), (13, 26.98)] {
            let a = stability_a(z) as f64;
            assert!((a - w).abs() / w < 0.05, "Z {z}: A {a} vs {w}");
        }
        assert_eq!(stability_a(0), 1);
        assert!((1..=255u8).all(|z| stability_a(z) >= z as u16));
    }

    #[test]
    fn electron_shells_fill_in_madelung_order() {
        assert_eq!(shell_occupancy(1), [1, 0, 0, 0, 0, 0, 0]);
        assert_eq!(shell_occupancy(10), [2, 8, 0, 0, 0, 0, 0]);
        assert_eq!(shell_occupancy(11), [2, 8, 1, 0, 0, 0, 0]);
        assert_eq!(shell_occupancy(26), [2, 8, 14, 2, 0, 0, 0]);
        assert_eq!(shell_occupancy(35), [2, 8, 18, 7, 0, 0, 0]);
        assert_eq!(shell_occupancy(53), [2, 8, 18, 18, 7, 0, 0]);
        assert_eq!(shell_occupancy(82), [2, 8, 18, 32, 18, 4, 0]);
        for ne in 0..=255u8 {
            let total: u32 = subshell_occupancy(ne).iter().map(|&x| x as u32).sum();
            assert_eq!(total, (ne as u32).min(118), "ne {ne}");
        }
    }

    #[test]
    fn ion_charge_reads_integer_charges_only() {
        assert_eq!(
            [ion_charge(1.0), ion_charge(-2.0), ion_charge(0.0)],
            [1, -2, 0]
        );
        assert_eq!(
            [ion_charge(0.33), ion_charge(-0.66), ion_charge(f64::NAN)],
            [0, 0, 0]
        );
    }
}
