// QAS physics — Charge_Model: split-charge equilibration (SQE) on the
// covalent BO_Graph edges (realism-expansion task 5.33.1, design D6 and
// Component 9, Req 21).
//
// Model (Verstraelen, Van Speybroeck & Waroquier, J. Chem. Phys. 131, 044127
// (2009) = thesis Paper 4, PDF pp. 112–114): Gaussian atomic charges
// ρᵢ = qᵢ(Rᵢ²π)^(−3/2) exp(−r²/Rᵢ²), pair kernel J_ij = erf(r/√(Rᵢ²+Rⱼ²))/r
// (times k_e = 1439.9645 eV·pm), and
//   E_EEM = Σᵢ (χᵢqᵢ + ½ηᵢqᵢ²) + Σ_{i<j} qᵢqⱼ·k_e·vᵢⱼ(r)
//   E_SQE = E_EEM + Σ_e [ ½κ_e p_e² + s_e·Δχ_ij (qᵢ − qⱼ) ]
// with ηᵢ already holding the Gaussian self-energy (no separate self term).
// vᵢⱼ is the Electrostatics_Solver kernel of the preset (DSF or Ewald real
// space, plus the DSF self term / Ewald k-space, self and background terms)
// with the Gaussian shielding of `elec::Kernel::pair` (D8), so the force
// loop, the PE and the solver matrix are one function.
//
// Unknowns: one split charge p_e per SQE edge e = (i, j), i < j (slot order;
// i is the source): qᵢ = formalᵢ + Σ_{e=(i,·)} p_e − Σ_{e=(·,i)} p_e. Fragment
// charge is conserved by construction (each p_e adds +p and −p inside one
// fragment), so there is no constraint and no projection.
//
// SQE edge rule (Component 9): a BO_Graph edge (the `excl12` bit of this
// call: non-noble, BO_σ > BO_ON) with BO_σ > `bo_sqe_on` whose element pair
// has an HSTF row. Uncovered pairs that become edges during a run get no
// split charge and are counted (`QeqStats::uncovered_edges`).
//
// Scene coverage (Component 9 fallback): every element needs an HSTF row
// except the noble gases (pair-table noble flag), which never form BO_Graph
// edges. A noble atom is a one-atom fragment with no unknown in the solve
// and q = formal = 0 (a noble ion is not covered); it keeps its place in the
// frame and, with q = 0, adds no Coulomb term.
//
// Bond weight s_e = S((BO_σ − bo_sqe_on)/(bo_full − bo_sqe_on)), S the C²
// quintic smoothstep; κ_e = κ⁰/s_e². Δχ enters as s_e·Δχ, so transfer and
// the correction vanish smoothly as a bond breaks.
//
// Solve (force calls with `qeq::due`): Jacobi-preconditioned CG on
// (TᵀHT + K) p = −Tᵀ(χ^eff + H·formal), χ^eff = χ + T·(s Δχ), K = diag(κ_e),
// warm-started from p = s²·p̃ of the previous solve (new edges at 0), until
// ‖∂E/∂p‖_∞ < `tol_ev`, at most `max_iter` iterations. The diagonal
// preconditioner only rescales the iteration (κ_e grows as 1/s² near
// `bo_sqe_on`); the solution is that of the unconstrained system. On failure
// the previous split charges and `atoms[b+10]` are kept, `st.overflow` and
// `OBS_QEQ_FAIL` are incremented (Req 21.7).
//
// Cost (water_liquid): the pair kernel (two erfc and two exp per pair) is
// evaluated once per force call, here, and the force loop's Coulomb term
// scales the cached `Kernel::unit` value (`sq.kv`/`sq.kf`), with the same
// bits as `Kernel::pair`. A call without a solve computes φ (one H product
// and, under Ewald, the k-space tables) only when an edge has ds/dr ≠ 0.
//
// Every force call (solve or not) refreshes p_e = s_e²·p̃_e at the current
// geometry, writes q, and adds the bond-weight chain-rule forces
//   dE/ds_e = κ⁰ s_e p̃_e² + Δχ_ij(qᵢ − qⱼ) + 2 s_e p̃_e (φᵢ − φⱼ),
//   φ = χ^eff + H q,
// along each edge (dE/dr = dE/ds · ds/dBO · dBO_σ/dr). This is the exact
// gradient of E(r, p = s²p̃) at fixed p̃; at a converged solve φᵢ − φⱼ =
// −κ_e p_e and it reduces to the envelope-theorem force ½p²∂κ/∂r +
// Δχ(qᵢ−qⱼ)∂s/∂r. The pair-kernel (Hellmann–Feynman) part is the force
// loop's Coulomb block.
//
// S1 (factor of 2 in the bonded sum, sign of Δχ): each bond once, Δχ as
// written, see `BOND_SUM_FACTOR`. Fixed operation order (slot order, edge order = sorted
// (i, j), pair-list order) and libm transcendentals keep the CLI and wasm
// results bitwise equal (Req 21.6). Nothing here allocates (`SqeScratch` is
// sized at `State::new`).
use super::elec::Kernel;
use super::elec_ewald;
use super::qeq::{self, ChargeModel, EwaldParams, QeqScratch, KJ_PER_EV};
use super::scratch::{PairGeom, MAX_PAIRS};
use super::types::*;

/// Cordero et al., "Covalent radii revisited", Dalton Trans. 2008, 2832,
/// DOI 10.1039/b801115j (pm; C is the sp³ value for every carbon), for the
/// HSTF elements in `layout::EL_SYMS` order; 0 = no HSTF row.
pub const COV_RADIUS_PM: [f64; N_ELEMENTS] = [
    31.0, 76.0, 71.0, 66.0, 57.0, // H C N O F
    0.0, 0.0, 0.0,                // Na Mg P
    105.0, 102.0,                 // S Cl
    0.0, 0.0, 0.0, 0.0,           // Ar K Ca Fe
    120.0,                        // Br
    0.0,                          // I
    0.0, 0.0, 0.0, 0.0, 0.0,      // He Li Be B Ne (no HSTF row)
];

/// HSTF atomic electronegativity χ (V) and hardness η (V/e) per element
/// index; `None` for elements outside H, C, N, O, F, S, Cl, Br.
///
/// Source: Verstraelen, Van Speybroeck & Waroquier, J. Chem. Phys. 131,
/// 044127 (2009), DOI 10.1063/1.3187034, supporting information
/// (`supinf.pdf`) table HSTF (p. 24/27): Hirshfeld-I charges, SQE model,
/// trivial atom types, full cost function.
pub const HSTF_ATOM: [Option<(f64, f64)>; N_ELEMENTS] = [
    Some((6.46, 14.13)), // H
    Some((7.30, 12.36)), // C
    Some((9.23, 11.38)), // N
    Some((9.48, 12.67)), // O
    Some((8.90, 18.35)), // F
    None, None, None,    // Na Mg P
    Some((8.75, 8.88)),  // S
    Some((7.18, 10.73)), // Cl
    None, None, None, None, // Ar K Ca Fe
    Some((7.23, 10.81)), // Br
    None,                // I
    None, None, None, None, None, // He Li Be B Ne (non-bonding, noble flag: covered at q = 0)
];

/// HSTF bond rows (a, b, κ⁰ V/e, Δχ_ab V) in the table's pair order; Δχ is
/// antisymmetric (Δχ_ba = −Δχ_ab) and 0 for same-type pairs. Same source as
/// `HSTF_ATOM`. Pairs not listed (H–H, H–F, H–Cl, H–Br, F–F, Cl–Cl, O–F, …)
/// have no row.
pub const HSTF_BOND: [(usize, usize, f64, f64); 19] = [
    (0, 1, 7.09, 0.52),   // H–C
    (0, 2, 5.49, -0.14),  // H–N
    (0, 3, 6.55, -0.54),  // H–O
    (0, 8, 4.67, 0.37),   // H–S
    (1, 1, 5.79, 0.0),    // C–C
    (1, 2, 3.73, -0.14),  // C–N
    (1, 3, 4.48, -0.70),  // C–O
    (1, 4, 9.32, -1.35),  // C–F
    (1, 8, 3.10, 0.61),   // C–S
    (1, 9, 6.08, -0.43),  // C–Cl
    (1, 14, 4.41, -0.06), // C–Br
    (2, 2, 3.66, 0.0),    // N–N
    (2, 3, 4.40, -0.74),  // N–O
    (2, 4, 8.01, 1.21),   // N–F
    (2, 8, 4.59, 0.72),   // N–S
    (2, 9, 5.44, 0.60),   // N–Cl
    (3, 3, 7.46, 0.0),    // O–O
    (3, 8, 6.53, 0.70),   // O–S
    (8, 8, 3.91, 0.0),    // S–S
];

/// Open point S1 (design Component 9): factor applied to the tabulated κ⁰
/// and Δχ. 1 = the bonded sum counts each bond once; 2 = ordered pairs.
/// The source (thesis Paper 4 and its supporting information) tabulates no
/// per-molecule charges, so the published Hirshfeld-I charges of gas-phase
/// H₂O, NH₃, CH₄ are taken from Heidar-Zadeh, Ayers, Verstraelen et al.,
/// J. Phys. Chem. A 122, 4219 (2018), Fig. 4 (HF, B3LYP, ωB97XD with 12
/// Dunning basis sets; read from the figure): q_O ≈ −0.90 (−0.83…−0.96),
/// q_N ≈ −0.95 (−0.75…−1.13, one basis near −0.45), q_C ≈ −0.55
/// (−0.45…−0.68). Bare-kernel SQE (`s1_convention_table`):
///   factor 1, +Δχ: −0.684, −0.886, +0.370   factor 1, −Δχ: −0.206, −0.588, −0.723
///   factor 2, +Δχ: −0.622, −0.696, +0.668   factor 2, −Δχ: +0.022, −0.295, −0.925
/// No combination reproduces all three. Factor 1 is closer than factor 2
/// under either sign. +Δχ (Δχ_ab applied to (q_a − q_b) for the table order
/// a–b) is kept: it is the only choice with q_O and q_N near the Hirshfeld-I
/// values and q_O inside the Req 21.12 band (−0.659 … −0.90 e); its CH₄
/// carbon has the wrong sign (+0.37 e against ≈ −0.55 e), a recorded
/// finding (docs/physics-electrostatics.md). Matches the maintainer's
/// provisional choice of 2026-11-25.
pub const BOND_SUM_FACTOR: f64 = 1.0;
/// Sign of the Δχ term for the table order (see `BOND_SUM_FACTOR`).
pub const DCHI_SIGN: f64 = 1.0;

/// Bond weights below this are treated as no edge (energy step < 1e-11 eV).
const S_MIN: f64 = 1e-12;

/// Gaussian width Rᵢ (pm) for SQE: 3·r_cov for H, 1.5·r_cov otherwise
/// (Verstraelen et al. 2009, paper p. 12); 0 for elements without a row.
#[inline]
pub fn width(el: usize) -> f64 {
    let r = COV_RADIUS_PM[el];
    if el == 0 { 3.0 * r } else { 1.5 * r }
}

/// Gaussian shielding width γᵢⱼ = √(Rᵢ² + Rⱼ²) (pm) under SQE.
#[inline]
pub fn gamma(ei: usize, ej: usize) -> f64 {
    let (ri, rj) = (width(ei), width(ej));
    (ri * ri + rj * rj).sqrt()
}

/// (κ⁰, Δχ_ij) of the element pair (ei, ej) with the S1 convention applied,
/// Δχ for the term Δχ_ij(qᵢ − qⱼ); None without an HSTF row.
#[inline]
pub fn bond(ei: usize, ej: usize) -> Option<(f64, f64)> {
    for &(a, b, k, d) in HSTF_BOND.iter() {
        if a == ei && b == ej { return Some((BOND_SUM_FACTOR * k, BOND_SUM_FACTOR * DCHI_SIGN * d)); }
        if a == ej && b == ei { return Some((BOND_SUM_FACTOR * k, -BOND_SUM_FACTOR * DCHI_SIGN * d)); }
    }
    None
}

/// C² quintic smoothstep S(t) = 6t⁵ − 15t⁴ + 10t³ on [0, 1] and dS/dt.
#[inline]
pub fn smoothstep(t: f64) -> (f64, f64) {
    if t <= 0.0 { return (0.0, 0.0); }
    if t >= 1.0 { return (1.0, 0.0); }
    let t2 = t * t;
    (t2 * t * (10.0 + t * (-15.0 + 6.0 * t)), 30.0 * t2 * (1.0 - t) * (1.0 - t))
}

/// u64 words of the element-pair bitset `SqeScratch::missing_pair`.
pub const MISSING_PAIR_WORDS: usize = (N_ELEMENTS * N_ELEMENTS + 63) / 64;
const _: () = assert!(N_ELEMENTS <= 32, "element bitsets are u32");
/// Preallocated SQE buffers (structure of arrays, D26): one entry per edge
/// (capacity `MAX_PAIRS`, an edge is a pair-list pair) plus per-slot
/// potentials and the scene-load fallback decision.
pub struct SqeScratch {
    /// Edges of the current call, sorted by (i, j): slots, key i·2¹⁶ + j.
    pub ei: Vec<u16>,
    pub ej: Vec<u16>,
    pub key: Vec<u32>,
    /// Minimum-image j − i and r (pm) of each edge.
    pub dx: Vec<f64>, pub dy: Vec<f64>, pub dz: Vec<f64>, pub r: Vec<f64>,
    /// Bond weight s_e, ds_e/dr (1/pm), κ⁰ (eV/e²), Δχ_ij (eV/e).
    pub s: Vec<f64>, pub dsdr: Vec<f64>, pub kappa0: Vec<f64>, pub dchi: Vec<f64>,
    /// κ_e = κ⁰/s² (eV/e²).
    pub kappa: Vec<f64>,
    /// Split charges p_e (e), reduced split charges p̃_e = p_e/s_e².
    pub p: Vec<f64>,
    pub pt: Vec<f64>,
    /// CG residual, direction, A·d, preconditioned residual, Jacobi diagonal.
    pub res: Vec<f64>, pub dir: Vec<f64>, pub ap: Vec<f64>, pub z: Vec<f64>, pub diag: Vec<f64>,
    /// Per pair-list entry (not per edge): `Kernel::unit` (v, f) of this
    /// call, read by the force loop's Coulomb term.
    pub kv: Vec<f64>, pub kf: Vec<f64>,
    /// Number of edges this call.
    pub n: usize,
    /// Edges and p̃ of the last call (sorted keys); `prev_n = 0` drops them.
    pub prev_key: Vec<u32>,
    pub prev_pt: Vec<f64>,
    pub prev_n: usize,
    /// Per slot: φ = χ^eff + H q (eV/e) at the current charges.
    pub phi: Vec<f64>,
    /// Scene-load fallback (Component 9): the scene runs the reference QEq
    /// model under the `sqe-*` preset. `missing_el` bit k = element index k
    /// without an HSTF row; `missing_pair` bit a·N_ELEMENTS + b (a ≤ b) = a load-time
    /// BO_Graph edge pair without one. `noble_el` bit k = noble-gas element
    /// k present in the scene (covered without a row, charge 0).
    pub fallback: bool,
    /// Element bitsets fit a u32 while `N_ELEMENTS ≤ 32`.
    pub missing_el: u32,
    pub missing_pair: [u64; MISSING_PAIR_WORDS],
    pub noble_el: u32,
}

impl SqeScratch {
    pub fn new() -> Self {
        let f = || vec![0.0f64; MAX_PAIRS];
        SqeScratch {
            ei: vec![0u16; MAX_PAIRS], ej: vec![0u16; MAX_PAIRS], key: vec![0u32; MAX_PAIRS],
            dx: f(), dy: f(), dz: f(), r: f(), s: f(), dsdr: f(), kappa0: f(), dchi: f(), kappa: f(),
            p: f(), pt: f(), res: f(), dir: f(), ap: f(), z: f(), diag: f(), kv: f(), kf: f(), n: 0,
            prev_key: vec![0u32; MAX_PAIRS], prev_pt: f(), prev_n: 0,
            phi: vec![0.0; MAX_ATOMS],
            fallback: false, missing_el: 0, missing_pair: [0; MISSING_PAIR_WORDS], noble_el: 0,
        }
    }
}

impl Default for SqeScratch {
    /// Empty buffers (no allocation), for `std::mem::take`.
    fn default() -> Self {
        SqeScratch {
            ei: Vec::new(), ej: Vec::new(), key: Vec::new(), dx: Vec::new(), dy: Vec::new(), dz: Vec::new(),
            r: Vec::new(), s: Vec::new(), dsdr: Vec::new(), kappa0: Vec::new(), dchi: Vec::new(),
            kappa: Vec::new(), p: Vec::new(), pt: Vec::new(), res: Vec::new(), dir: Vec::new(),
            ap: Vec::new(), z: Vec::new(), diag: Vec::new(), kv: Vec::new(), kf: Vec::new(), n: 0, prev_key: Vec::new(), prev_pt: Vec::new(),
            prev_n: 0, phi: Vec::new(), fallback: false, missing_el: 0, missing_pair: [0; MISSING_PAIR_WORDS], noble_el: 0,
        }
    }
}

/// Reset the fallback record (called by `qeq::assign_formal` before it scans
/// the load-time BO_Graph).
pub(crate) fn clear_coverage(sq: &mut SqeScratch) {
    sq.fallback = false;
    sq.missing_el = 0;
    sq.noble_el = 0;
    sq.missing_pair = [0; MISSING_PAIR_WORDS];
}

/// Record an element of the scene (fallback if it has no HSTF row).
///
/// A noble gas (`noble`: the pair table's noble flag of the element with
/// itself, which also marks every pair with it) needs no row: it never forms
/// a BO_Graph edge, so it is a one-atom fragment with no split charge, its
/// charge stays at its formal charge (0, checked by `note_noble_formal`),
/// and it has no unknown in the solve. It keeps its place in the coordinate
/// frame; with q = 0 it adds no Coulomb term.
#[inline]
pub(crate) fn note_element(sq: &mut SqeScratch, el: usize, noble: bool) {
    if noble { sq.noble_el |= 1 << el; return; }
    if HSTF_ATOM[el].is_none() { sq.missing_el |= 1 << el; sq.fallback = true; }
}

/// A noble-gas atom with a non-zero formal charge (a noble ion) would carry
/// a charge with no χ/η to price it, so the scene is not covered.
#[inline]
pub(crate) fn note_noble_formal(sq: &mut SqeScratch, el: usize, formal: i8) {
    if formal != 0 && sq.noble_el & (1 << el) != 0 { sq.missing_el |= 1 << el; sq.fallback = true; }
}

/// Record a load-time BO_Graph edge pair (fallback if it has no HSTF row).
#[inline]
pub(crate) fn note_edge(sq: &mut SqeScratch, ei: usize, ej: usize) {
    if bond(ei, ej).is_some() { return; }
    let (a, b) = if ei <= ej { (ei, ej) } else { (ej, ei) };
    let bit = a * N_ELEMENTS + b;
    sq.missing_pair[bit / 64] |= 1u64 << (bit % 64);
    sq.fallback = true;
}

/// True when the active preset runs SQE proper (Sqe and no scene fallback).
#[inline]
pub fn active(st: &State) -> bool {
    matches!(st.cfg.charge_model, ChargeModel::Sqe { .. }) && !st.scratch.sqe.fallback
}

/// Charge_Model actually used by the loaded scene under the active preset:
/// "none", "qeq", "sqe", "qeq-fallback" (Sqe preset, scene not covered), or
/// "eeqbc" (every element Z = 1–103 is covered, so EEQBC has no fallback).
pub fn model_used(st: &State) -> &'static str {
    match st.cfg.charge_model {
        ChargeModel::None => "none",
        ChargeModel::Qeq { .. } => "qeq",
        ChargeModel::Sqe { .. } if st.scratch.sqe.fallback => "qeq-fallback",
        ChargeModel::Sqe { .. } => "sqe",
        ChargeModel::Eeqbc { .. } => "eeqbc",
    }
}

/// Elements and load-time pairs without an HSTF row, as
/// `elements=Na,Cl pairs=H-Cl` (`-` for none), followed by ` noble=Ar` when
/// the scene has noble gases covered without a row. Allocates; reporting only.
pub fn fallback_detail(st: &State) -> String {
    let sq = &st.scratch.sqe;
    let syms = crate::layout::EL_SYMS;
    let els: Vec<&str> = (0..N_ELEMENTS).filter(|&k| sq.missing_el & (1 << k) != 0).map(|k| syms[k]).collect();
    let mut pairs = Vec::new();
    for a in 0..N_ELEMENTS {
        for b in a..N_ELEMENTS {
            let bit = a * N_ELEMENTS + b;
            if sq.missing_pair[bit / 64] & (1u64 << (bit % 64)) != 0 { pairs.push(format!("{}-{}", syms[a], syms[b])); }
        }
    }
    let j = |v: Vec<String>| if v.is_empty() { "-".to_string() } else { v.join(",") };
    let mut s = format!("elements={} pairs={}", j(els.iter().map(|s| s.to_string()).collect()), j(pairs));
    // Noble gases covered without a row (charge 0, no unknown in the solve).
    let noble: Vec<String> = (0..N_ELEMENTS).filter(|&k| sq.noble_el & (1 << k) != 0 && sq.missing_el & (1 << k) == 0)
        .map(|k| syms[k].to_string()).collect();
    if !noble.is_empty() { s.push_str(&format!(" noble={}", noble.join(","))); }
    s
}

/// Initial solve at scene load under an `sqe-*` preset, so frame 0 (the
/// CLI's frame-0 Observables) and the first frame start from equilibrated
/// charges in the CLI and wasm alike. Leaves forces in `atoms[6..9]`, which
/// `baoab_substeps` zeroes before use.
pub fn initial_solve(st: &mut State) {
    if !matches!(st.cfg.charge_model, ChargeModel::Sqe { .. }) || st.n_atoms == 0 { return; }
    if st.cfg.elec == super::elec::Elec::Legacy || st.cfg.elec.is_long() { return; }
    st.qeq_due = true;
    let pe_on = st.pe_on;
    st.pe_on = false;
    super::forces::accumulate_forces(st);
    st.pe_on = pe_on;
    st.qeq_due = false;
}

/// Edges of this call from the `excl12` bits (BO_Graph), in (i, j) order:
/// BO_σ > `on` and an HSTF row. Returns the number of uncovered edges.
fn build_edges(st: &State, sq: &mut SqeScratch, slots: &[usize], excl12: &[u64], on: f64, full: f64) -> u64 {
    let mut n = 0usize;
    let mut uncovered = 0u64;
    let span = full - on;
    for &i in slots {
        let row = &excl12[i * PAIR_WORDS..(i + 1) * PAIR_WORDS];
        for (w, &word) in row.iter().enumerate() {
            let base = w * 64;
            if base + 63 <= i { continue; }
            let mut bits = word;
            if base <= i {
                let b = i - base; // keep only j > i
                bits &= if b >= 63 { 0 } else { !((2u64 << b) - 1) };
            }
            while bits != 0 {
                let j = base + bits.trailing_zeros() as usize;
                bits &= bits - 1;
                let (ei, ej) = (st.el_idx[i], st.el_idx[j]);
                // The 1-2 pass geometry and BO_σ with the pair-table r0.
                let dx_raw = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
                let dy_raw = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
                let dz_raw = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
                let (dx, dy, dz) = mic(dx_raw, dy_raw, dz_raw, st.width_pm, st.height_pm, st.depth_pm);
                let r2 = (dx*dx + dy*dy + dz*dz).max(1.0);
                let r = r2.sqrt();
                let (_, r0, _, _, _, _, _) = pair_params(st, ei, ej);
                let bo = bond_order_sigma(r, r0);
                if bo <= on { continue; }
                let Some((k0, dchi)) = bond(ei, ej) else { uncovered += 1; continue };
                let (s, dsdt) = smoothstep((bo - on) / span);
                if s < S_MIN { continue; }
                let dbo_dr = if r <= r0 || bo == 0.0 { 0.0 } else { -2.0 * ABO * ((r - r0) / r0) / r0 * bo };
                sq.ei[n] = i as u16; sq.ej[n] = j as u16; sq.key[n] = ((i as u32) << 16) | j as u32;
                sq.dx[n] = dx; sq.dy[n] = dy; sq.dz[n] = dz; sq.r[n] = r;
                sq.s[n] = s; sq.dsdr[n] = dsdt / span * dbo_dr;
                sq.kappa0[n] = k0; sq.dchi[n] = dchi; sq.kappa[n] = k0 / (s * s);
                n += 1;
            }
        }
    }
    sq.n = n;
    uncovered
}

/// p̃ of the previous call mapped onto this call's edges (new edges 0), then
/// p = s²·p̃. Both lists are sorted by key.
fn map_previous(sq: &mut SqeScratch) {
    let mut a = 0usize;
    for e in 0..sq.n {
        let k = sq.key[e];
        while a < sq.prev_n && sq.prev_key[a] < k { a += 1; }
        sq.pt[e] = if a < sq.prev_n && sq.prev_key[a] == k { sq.prev_pt[a] } else { 0.0 };
        sq.p[e] = sq.s[e] * sq.s[e] * sq.pt[e];
    }
}

/// qs.q = formal + T·x for x = `sq.p` (`from_dir` false) and qs.p = T·`sq.dir`
/// (`from_dir` true).
fn expand(st: &State, sq: &SqeScratch, qs: &mut QeqScratch, slots: &[usize], from_dir: bool) {
    if from_dir {
        for &i in slots { qs.p[i] = 0.0; }
        for e in 0..sq.n { let x = sq.dir[e]; qs.p[sq.ei[e] as usize] += x; qs.p[sq.ej[e] as usize] -= x; }
    } else {
        for &i in slots { qs.q[i] = st.formal[i] as f64; }
        for e in 0..sq.n { let x = sq.p[e]; qs.q[sq.ei[e] as usize] += x; qs.q[sq.ej[e] as usize] -= x; }
    }
}

/// φ = χ^eff + H q for qs.q; returns ‖∂E/∂p‖_∞ and writes −∂E/∂p to
/// `sq.res` (+∞ when not finite).
fn gradient(sq: &mut SqeScratch, qs: &mut QeqScratch, slots: &[usize], pairs: &[(u16, u16)],
            ew: &mut elec_ewald::EwaldScratch, grid: Option<&elec_ewald::RecipGrid>) -> f64 {
    qeq::apply_h(qs, slots, pairs, ew, grid, false);
    for &i in slots { sq.phi[i] = qs.chi[i] + qs.ap[i]; }
    let mut m = 0.0f64;
    for e in 0..sq.n {
        let g = sq.phi[sq.ei[e] as usize] - sq.phi[sq.ej[e] as usize] + sq.kappa[e] * sq.p[e];
        sq.res[e] = -g;
        let a = g.abs();
        if !a.is_finite() { m = f64::INFINITY; } else if a > m { m = a; }
    }
    m
}

#[inline]
fn edot(a: &[f64], b: &[f64], n: usize) -> f64 {
    let mut s = 0.0;
    for e in 0..n { s += a[e] * b[e]; }
    s
}

/// One SQE force call (from `accumulate_forces` after the 1-2 pass, before
/// the pair loop): build the edges, solve when `solve` is set, write the
/// charges to `atoms[b+10]`, and add the bond-weight forces. Returns
/// (virial, energy, cached) in kJ/mol, the energy being Σ(χq + ½ηq²) +
/// Σ_e(½κ_e p_e² + s_eΔχ(qᵢ − qⱼ)) (the pair and self terms are the force
/// loop's); `cached` is true when `sq.kv`/`sq.kf` hold this call's
/// `Kernel::unit` value of every pair of `pairs` (same index), which the
/// force loop then applies with `Kernel::scale`. Only called when `active(st)`.
pub fn update(st: &mut State, pairs: &[(u16, u16)], geom: &[PairGeom], excl12: &[u64],
              kernel: &Kernel, ewald: EwaldParams, solve: bool) -> (f64, f64, bool) {
    let ChargeModel::Sqe { max_iter, tol_ev, bo_sqe_on, bo_full, .. } = st.cfg.charge_model else { return (0.0, 0.0, false) };
    if st.n_atoms == 0 { return (0.0, 0.0, false); }
    let mut solve = solve;
    if st.formal_dirty { qeq::assign_formal(st); solve = true; }
    if !active(st) { return (0.0, 0.0, false); }
    let mut qs = std::mem::take(&mut st.scratch.qeq);
    let mut sq = std::mem::take(&mut st.scratch.sqe);
    let slots = std::mem::take(&mut st.slots);

    let uncovered = build_edges(st, &mut sq, &slots, excl12, bo_sqe_on, bo_full);
    map_previous(&mut sq);

    // Per-slot χ^eff and η (+ the DSF self term of the kernel), and the pair
    // kernel values (eV per e²) at this geometry.
    let self_diag = 2.0 * kernel.self_energy(1.0) / KJ_PER_EV;
    for &i in &slots {
        let (chi, eta) = HSTF_ATOM[st.el_idx[i]].unwrap_or((0.0, 0.0));
        qs.chi[i] = chi;
        qs.diag[i] = eta + self_diag;
    }
    for e in 0..sq.n {
        let w = sq.s[e] * sq.dchi[e];
        qs.chi[sq.ei[e] as usize] += w;
        qs.chi[sq.ej[e] as usize] -= w;
    }
    // One kernel evaluation per pair and call: the charge-independent
    // `Kernel::unit` value is kept in `sq.kv`/`sq.kf` for the force loop
    // (`Kernel::scale`, bit-identical to `Kernel::pair`), and the solver value
    // is K·v/KJ_PER_EV = `kernel.pair(r, r2, 1, 1, γ).1 / KJ_PER_EV` (K·1·1 = K
    // exactly). γ per element pair from a table of the same `gamma` values.
    let mut gtab = [0.0f64; N_ELEMENTS * N_ELEMENTS];
    for a in 0..N_ELEMENTS { for b in 0..N_ELEMENTS { gtab[a * N_ELEMENTS + b] = gamma(a, b); } }
    let rc = kernel.rc();
    // Electrostatics_Solver kernel pass (timing mark only, `phase.rs`).
    let elec_span = super::phase::span(super::phase::Phase::Elec);
    for (k, &(i, j)) in pairs.iter().enumerate() {
        let PairGeom { r, r2, .. } = geom[k];
        if r >= rc { sq.kv[k] = 0.0; sq.kf[k] = 0.0; qs.v[k] = 0.0; continue; }
        let (v, f) = kernel.unit(r, r2, gtab[st.el_idx[i as usize] * N_ELEMENTS + st.el_idx[j as usize]]);
        sq.kv[k] = v; sq.kf[k] = f;
        qs.v[k] = K_COUL * v / KJ_PER_EV;
    }
    drop(elec_span);
    // φ = χ^eff + H q is read only by the bond-weight forces of edges with
    // ds/dr ≠ 0 (and by the solve), so a call without a solve and without
    // such an edge skips the H product and the k-space tables.
    let need_phi = solve || sq.dsdr[..sq.n].iter().any(|&d| d != 0.0);
    let grid = match ewald {
        Some((alpha, kmax)) if need_phi => elec_ewald::recip_tables(&st.atoms, &slots, st.width_pm, st.height_pm,
                                                                    st.depth_pm, alpha, kmax, &mut st.scratch.ewald),
        _ => None,
    };
    let grid = grid.as_ref();

    let mut write_q = true;
    if solve {
        qeq::label_fragments(&mut st.qeq, &mut qs, &slots, pairs, excl12);
        st.qeq.uncovered_edges += uncovered;
        st.qeq.edges_last = sq.n as u32;
        // Jacobi diagonal of TᵀHT + K (pair-list H_ij of the edge pair only
        // approximately: the edge kernel value at its own r).
        for e in 0..sq.n {
            let (i, j) = (sq.ei[e] as usize, sq.ej[e] as usize);
            let r = sq.r[e];
            let vij = kernel.pair(r, r * r, 1.0, 1.0, gamma(st.el_idx[i], st.el_idx[j])).1 / KJ_PER_EV;
            let d = qs.diag[i] + qs.diag[j] - 2.0 * vij + sq.kappa[e];
            sq.diag[e] = if d > 0.0 && d.is_finite() { d } else { sq.kappa[e] };
        }
        let n = sq.n;
        let mut iters = 0u32;
        expand(st, &sq, &mut qs, &slots, false);
        let mut res = gradient(&mut sq, &mut qs, &slots, pairs, &mut st.scratch.ewald, grid);
        let mut converged = res < tol_ev;
        let mut restart = true;
        let mut rz = 0.0;
        while !converged && (iters as u16) < max_iter {
            if restart {
                for e in 0..n { sq.z[e] = sq.res[e] / sq.diag[e]; sq.dir[e] = sq.z[e]; }
                rz = edot(&sq.res, &sq.z, n);
                restart = false;
            }
            // ap = (TᵀHT + K)·dir.
            expand(st, &sq, &mut qs, &slots, true);
            qeq::apply_h(&mut qs, &slots, pairs, &mut st.scratch.ewald, grid, true);
            for e in 0..n {
                sq.ap[e] = qs.ap[sq.ei[e] as usize] - qs.ap[sq.ej[e] as usize] + sq.kappa[e] * sq.dir[e];
            }
            let dad = edot(&sq.dir, &sq.ap, n);
            if !(dad > 0.0) || !dad.is_finite() { st.qeq.indefinite += 1; break; }
            let a = rz / dad;
            for e in 0..n { sq.p[e] += a * sq.dir[e]; sq.res[e] -= a * sq.ap[e]; }
            iters += 1;
            res = 0.0;
            for e in 0..n { let x = sq.res[e].abs(); if !x.is_finite() { res = f64::INFINITY; break; } if x > res { res = x; } }
            if res < tol_ev {
                // Confirm with the true gradient; restart from it if it drifted.
                expand(st, &sq, &mut qs, &slots, false);
                res = gradient(&mut sq, &mut qs, &slots, pairs, &mut st.scratch.ewald, grid);
                converged = res < tol_ev;
                restart = true;
                continue;
            }
            if !res.is_finite() { break; }
            for e in 0..n { sq.z[e] = sq.res[e] / sq.diag[e]; }
            let rz_new = edot(&sq.res, &sq.z, n);
            let beta = rz_new / rz;
            for e in 0..n { sq.dir[e] = sq.z[e] + beta * sq.dir[e]; }
            rz = rz_new;
        }
        st.qeq.solves += 1;
        st.qeq.iters_last = iters;
        st.qeq.iters_max = st.qeq.iters_max.max(iters);
        st.qeq.iters_total += iters as u64;
        st.qeq.res_last = res;
        if converged {
            for e in 0..n { sq.pt[e] = sq.p[e] / (sq.s[e] * sq.s[e]); }
        } else {
            // Keep the previous split charges and atoms[b+10] (Req 21.7).
            st.qeq.fails += 1;
            st.qeq.fail_frame += 1;
            st.overflow += 1;
            for e in 0..n { sq.p[e] = sq.s[e] * sq.s[e] * sq.pt[e]; }
            for &i in &slots { qs.q[i] = st.atoms[i * ATOM_STRIDE + 10]; }
            gradient(&mut sq, &mut qs, &slots, pairs, &mut st.scratch.ewald, grid);
            write_q = false;
        }
    } else {
        expand(st, &sq, &mut qs, &slots, false);
        if need_phi { gradient(&mut sq, &mut qs, &slots, pairs, &mut st.scratch.ewald, grid); }
    }
    if write_q {
        for &i in &slots { st.atoms[i * ATOM_STRIDE + 10] = qs.q[i]; }
    }

    // Bond-weight forces and the atomic + bond energy.
    let mut w_vir = 0.0;
    let mut e_ev = 0.0;
    for &i in &slots {
        let q = qs.q[i];
        let (chi, eta) = HSTF_ATOM[st.el_idx[i]].unwrap_or((0.0, 0.0));
        e_ev += chi * q + 0.5 * eta * q * q;
    }
    for e in 0..sq.n {
        let (i, j) = (sq.ei[e] as usize, sq.ej[e] as usize);
        let (s, pt) = (sq.s[e], sq.pt[e]);
        let dq = qs.q[i] - qs.q[j];
        e_ev += 0.5 * sq.kappa0[e] * s * s * pt * pt + s * sq.dchi[e] * dq;
        if sq.dsdr[e] == 0.0 { continue; }
        let de_ds = sq.kappa0[e] * s * pt * pt + sq.dchi[e] * dq + 2.0 * s * pt * (sq.phi[i] - sq.phi[j]);
        let f_c = de_ds * sq.dsdr[e] * KJ_PER_EV; // dE/dr, kJ/mol/pm
        let r = sq.r[e];
        let (nx, ny, nz) = (sq.dx[e] / r, sq.dy[e] / r, sq.dz[e] / r);
        st.atoms[i*ATOM_STRIDE+6] += nx*f_c; st.atoms[i*ATOM_STRIDE+7] += ny*f_c; st.atoms[i*ATOM_STRIDE+8] += nz*f_c;
        st.atoms[j*ATOM_STRIDE+6] -= nx*f_c; st.atoms[j*ATOM_STRIDE+7] -= ny*f_c; st.atoms[j*ATOM_STRIDE+8] -= nz*f_c;
        w_vir -= r * f_c;
    }

    // This call's edges and p̃ become the previous ones.
    for e in 0..sq.n { sq.prev_key[e] = sq.key[e]; sq.prev_pt[e] = sq.pt[e]; }
    sq.prev_n = sq.n;

    st.slots = slots;
    st.scratch.qeq = qs;
    st.scratch.sqe = sq;
    (w_vir, e_ev * KJ_PER_EV, true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::{accumulate_forces, find_config, step_frame_inner, Elec, KernelConfig};

    const BOX: f64 = 4000.0;

    /// One-molecule (or few-molecule) state in a 4000 pm box under `cfg`:
    /// `atoms` = (element index, position relative to the box centre).
    fn mol_state(cfg: &'static KernelConfig, atoms: &[(usize, [f64; 3])]) -> State {
        let mut st = State::new();
        st.cfg = cfg;
        st.el_table[..crate::scenes::EL_TABLE.len()].copy_from_slice(&crate::scenes::EL_TABLE);
        st.load_pair_table(&crate::scenes::PAIR_TABLE);
        st.width_pm = BOX; st.height_pm = BOX; st.depth_pm = BOX;
        st.bath_temp = 0.0;
        for (slot, &(el, p)) in atoms.iter().enumerate() {
            let b = slot * ATOM_STRIDE;
            let eb = el * EL_STRIDE;
            st.atoms[b..b + 14].copy_from_slice(&[p[0] + BOX / 2.0, p[1] + BOX / 2.0, p[2] + BOX / 2.0, 0.0, 0.0, 0.0,
                0.0, 0.0, 0.0, crate::layout::el_mass(el), 0.0, st.el_table[eb], st.el_table[eb + 1], 0.0]);
            st.reax[slot * REAX_STRIDE..slot * REAX_STRIDE + 3]
                .copy_from_slice(&[st.el_table[eb + 2], st.el_table[eb + 3], st.el_table[eb + 4]]);
            st.el_idx[slot] = el;
            st.active[slot] = true;
        }
        st.rebuild_slots();
        qeq::assign_formal(&mut st);
        initial_solve(&mut st);
        st
    }

    fn leak(cfg: KernelConfig) -> &'static KernelConfig { Box::leak(Box::new(cfg)) }

    fn bare_cfg() -> &'static KernelConfig {
        leak(KernelConfig { name: "sqe-test-bare", elec: Elec::Bare, ..*find_config("sqe-dsf").unwrap() })
    }

    /// T42 water geometry (r_e 95.78 pm, θ_e 104.48°), O first.
    fn water(at: [f64; 3], r_oh: [f64; 2]) -> Vec<(usize, [f64; 3])> {
        let th = 104.48f64.to_radians() / 2.0;
        vec![(3, at),
             (0, [at[0] + r_oh[0] * th.sin(), at[1], at[2] + r_oh[0] * th.cos()]),
             (0, [at[0] - r_oh[1] * th.sin(), at[1], at[2] + r_oh[1] * th.cos()])]
    }
    /// NH₃ (r 101.2 pm, ∠HNH 106.67°) and CH₄ (r 108.7 pm), NIST CCCBDB
    /// experimental geometries; heavy atom first.
    fn ammonia() -> Vec<(usize, [f64; 3])> {
        let (r, th) = (101.2f64, 106.67f64.to_radians());
        let s = 2.0 * (th / 2.0).sin() * r / 3f64.sqrt();
        let h = (r * r - s * s).sqrt();
        let mut v = vec![(2, [0.0; 3])];
        for k in 0..3 {
            let a = 2.0 * std::f64::consts::PI * k as f64 / 3.0;
            v.push((0, [s * a.cos(), s * a.sin(), -h]));
        }
        v
    }
    fn methane() -> Vec<(usize, [f64; 3])> {
        let a = 108.7 / 3f64.sqrt();
        let mut v = vec![(1, [0.0; 3])];
        for d in [[1.0, 1.0, 1.0], [1.0, -1.0, -1.0], [-1.0, 1.0, -1.0], [-1.0, -1.0, 1.0]] {
            v.push((0, [a * d[0], a * d[1], a * d[2]]));
        }
        v
    }

    fn charges(st: &State) -> Vec<f64> { st.slots.iter().map(|&i| st.atoms[i * ATOM_STRIDE + 10]).collect() }

    /// Dense solve of the bare-kernel SQE equations of one molecule (heavy
    /// atom 0 bonded to every H), independent of the CG code: κ⁰ and Δχ
    /// scaled by `factor`, Δχ applied with `sign` for the table order.
    fn dense_sqe(mol: &[(usize, [f64; 3])], factor: f64, sign: f64) -> Vec<f64> {
        let n = mol.len();
        let m = n - 1;
        let k_e = K_COUL / KJ_PER_EV;
        let mut h = vec![vec![0.0; n]; n];
        for i in 0..n {
            h[i][i] = HSTF_ATOM[mol[i].0].unwrap().1;
            for j in 0..n {
                if i == j { continue; }
                let d: f64 = (0..3).map(|c| (mol[i].1[c] - mol[j].1[c]).powi(2)).sum::<f64>().sqrt();
                h[i][j] = k_e * libm::erf(d / gamma(mol[i].0, mol[j].0)) / d;
            }
        }
        let mut chi: Vec<f64> = mol.iter().map(|a| HSTF_ATOM[a.0].unwrap().0).collect();
        let raw = HSTF_BOND.iter().find(|b| b.0 == 0 && b.1 == mol[0].0).unwrap();
        // Edge e = (H_e, heavy): q_H += p, term Δχ_{H,X}(q_H − q_X).
        for e in 0..m { chi[e + 1] += factor * sign * raw.3; chi[0] -= factor * sign * raw.3; }
        let t = |a: usize, e: usize| if a == e + 1 { 1.0 } else if a == 0 { -1.0 } else { 0.0 };
        let mut a = vec![vec![0.0; m + 1]; m];
        for e in 0..m {
            for f in 0..m {
                let mut s = 0.0;
                for x in 0..n { for y in 0..n { s += t(x, e) * h[x][y] * t(y, f); } }
                a[e][f] = s + if e == f { factor * raw.2 } else { 0.0 };
            }
            a[e][m] = -(0..n).map(|x| t(x, e) * chi[x]).sum::<f64>();
        }
        for c in 0..m {
            for r in 0..m {
                if r == c { continue; }
                let k = a[r][c] / a[c][c];
                for cc in c..=m { a[r][cc] -= k * a[c][cc]; }
            }
        }
        let p: Vec<f64> = (0..m).map(|e| a[e][m] / a[e][e]).collect();
        (0..n).map(|x| (0..m).map(|e| t(x, e) * p[e]).sum()).collect()
    }

    #[test]
    fn hstf_tables_and_widths() {
        // Cordero radii × (3 for H, 1.5 otherwise).
        for (el, w) in [(0, 93.0), (1, 114.0), (2, 106.5), (3, 99.0), (4, 85.5), (8, 157.5), (9, 153.0), (14, 180.0)] {
            assert_eq!(width(el), w, "el {el}");
            assert!(HSTF_ATOM[el].is_some());
        }
        assert_eq!(HSTF_ATOM.iter().filter(|a| a.is_some()).count(), 8);
        // Antisymmetric Δχ, symmetric κ⁰, no rows for the uncovered pairs.
        for &(a, b, k, d) in HSTF_BOND.iter() {
            assert_eq!(bond(a, b), Some((k, d)));
            assert_eq!(bond(b, a), Some((k, -d)));
            if a == b { assert_eq!(d, 0.0); }
            assert!(k > 0.0);
        }
        for (a, b) in [(0, 0), (0, 4), (0, 9), (0, 14), (4, 4), (9, 9), (3, 4), (5, 9), (12, 4)] {
            assert_eq!(bond(a, b), None, "{a}-{b}");
        }
        assert_eq!(smoothstep(0.0), (0.0, 0.0));
        assert_eq!(smoothstep(1.0), (1.0, 0.0));
        let (s, d) = smoothstep(0.5);
        assert!((s - 0.5).abs() < 1e-15 && (d - 1.875).abs() < 1e-12);
        let ChargeModel::Sqe { bo_sqe_on, bo_full, .. } = find_config("sqe-dsf").unwrap().charge_model else { panic!() };
        assert!(BO_ON <= bo_sqe_on && bo_sqe_on < bo_full);
    }

    /// Open point S1: isolated H₂O, NH₃, CH₄ with bare Gaussian kernels under
    /// each convention (printed; recorded in docs/physics-electrostatics.md),
    /// and the CG solver against the dense solve for the chosen one.
    #[test]
    fn s1_convention_table() {
        let mols = [("H2O", water([0.0; 3], [95.78, 95.78])), ("NH3", ammonia()), ("CH4", methane())];
        for (name, mol) in &mols {
            for factor in [1.0, 2.0] {
                for sign in [1.0, -1.0] {
                    let q = dense_sqe(mol, factor, sign);
                    println!("S1 {name} factor {factor} dchi_sign {sign:+}: q_heavy {:+.4} q_H {:+.4}", q[0], q[1]);
                }
            }
            let want = dense_sqe(mol, BOND_SUM_FACTOR, DCHI_SIGN);
            let st = mol_state(bare_cfg(), mol);
            assert_eq!(st.qeq.fails, 0, "{name}");
            for (a, b) in charges(&st).iter().zip(&want) {
                assert!((a - b).abs() < 1e-8, "{name}: CG {a} vs dense {b}");
            }
        }
        // The chosen convention reproduces the independent Python check.
        let q = dense_sqe(&mols[0].1, 1.0, 1.0);
        assert!((q[0] + 0.6838).abs() < 1e-4, "{}", q[0]);
    }

    #[test]
    fn isolated_water_charge_band() {
        // Req 21.12 band: from −0.659 e (point charges of the gas-phase
        // dipole, `h2o.q_O.band_dipole`) to the Hirshfeld-I −0.90 ± 0.07 e
        // (`h2o.q_O.hirshfeld_i`), each end widened by Reference_Tolerance.
        // q_H = −q_O/2.
        let st = mol_state(find_config("sqe-dsf").unwrap(), &water([0.0; 3], [95.78, 95.78]));
        assert_eq!(model_used(&st), "sqe");
        let q = charges(&st);
        let (hi, dip) = (-0.90f64, -0.659f64);
        let (lo, up) = (hi - 0.07 - 0.05 * hi.abs(), dip + 0.05 * dip.abs());
        assert!(q[0] >= lo && q[0] <= up, "q_O {} outside [{lo}, {up}]", q[0]);
        assert!((q[1] + q[0] / 2.0).abs() < 1e-9 && (q[2] + q[0] / 2.0).abs() < 1e-9, "{q:?}");
        assert!(q.iter().sum::<f64>().abs() < 1e-12);
    }

    /// Energy (kJ/mol) and forces of one evaluation at the current positions.
    fn eval(st: &mut State, solve: bool) -> (f64, Vec<f64>) {
        for &i in &st.slots { for c in 6..9 { st.atoms[i * ATOM_STRIDE + c] = 0.0; } }
        st.pe_on = true;
        st.qeq_due = solve;
        accumulate_forces(st);
        st.pe_on = false;
        let f = st.slots.iter().flat_map(|&i| (6..9).map(move |c| i * ATOM_STRIDE + c)).map(|k| st.atoms[k]).collect();
        (st.pe, f)
    }

    /// The Charge_Model part of −∇E against central differences, at fixed
    /// p̃ (`solve` false) or with a solve at every evaluation (envelope). The
    /// part is the difference to `baseline` with zero charges at the same
    /// positions (same bonded and LJ terms), so FD errors of those terms
    /// cancel.
    fn fd_check(st: &mut State, solve: bool, tol: f64) {
        // `baseline-pre-hb`: the `baseline` before the task 5.31 fold, whose
        // bonded terms equal the `sqe-*` presets' (`baseline` now damps
        // intermolecular H···O in the overcoordination sum).
        let mut base = st.clone_positions_into(find_config("baseline-pre-hb").unwrap());
        let (_, f) = eval(st, solve);
        let (_, fb) = eval(&mut base, false);
        let h = 1e-3;
        let slots = st.slots.clone();
        let mut k = 0;
        for &i in &slots {
            for c in 0..3 {
                let x0 = st.atoms[i * ATOM_STRIDE + c];
                let mut e = [0.0; 2];
                for (n, x) in [x0 + h, x0 - h].into_iter().enumerate() {
                    st.atoms[i * ATOM_STRIDE + c] = x;
                    base.atoms[i * ATOM_STRIDE + c] = x;
                    e[n] = eval(st, solve).0 - eval(&mut base, false).0;
                }
                st.atoms[i * ATOM_STRIDE + c] = x0;
                base.atoms[i * ATOM_STRIDE + c] = x0;
                let fd = -(e[0] - e[1]) / (2.0 * h);
                let df = f[k] - fb[k];
                assert!((df - fd).abs() <= tol * df.abs().max(1.0), "slot {i} axis {c}: F {df} vs FD {fd} (solve {solve})");
                k += 1;
            }
        }
        eval(st, false);
    }

    trait ClonePositions { fn clone_positions_into(&self, cfg: &'static KernelConfig) -> State; }
    impl ClonePositions for State {
        /// A state with the same atoms (zero charges) under `cfg`.
        fn clone_positions_into(&self, cfg: &'static KernelConfig) -> State {
            let atoms: Vec<(usize, [f64; 3])> = self.slots.iter().map(|&i| (self.el_idx[i],
                [0, 1, 2].map(|c| self.atoms[i * ATOM_STRIDE + c] - BOX / 2.0))).collect();
            mol_state(cfg, &atoms)
        }
    }

    #[test]
    fn forces_match_energy_derivative() {
        // Water dimer near the H-bond geometry, and a water with one O–H
        // stretched to BO_σ ≈ 0.25 (just above `bo_sqe_on` = 0.20, so s_e is
        // small and the κ and Δχ chain-rule terms are large).
        let cfg = find_config("sqe-dsf").unwrap();
        let mut dimer = water([0.0; 3], [95.78, 95.78]);
        dimer.extend(water([290.0, 30.0, -20.0], [97.0, 95.0]));
        let (_, r0, ..) = pair_params(&mol_state(cfg, &dimer), 0, 3);
        let r_near = r0 * (1.0 + (libm::log(1.0 / 0.25) / ABO).sqrt());
        let stretched = water([0.0; 3], [95.78, r_near]);
        for mol in [&dimer, &stretched] {
            let mut st = mol_state(cfg, mol);
            assert_eq!(st.qeq.fails, 0);
            let n_edges = st.scratch.sqe.n;
            assert_eq!(n_edges, mol.len() / 3 * 2, "covalent O–H edges only");
            fd_check(&mut st, false, 1e-6);
            fd_check(&mut st, true, 1e-6);
        }
        // The stretched edge's weight is small, its split charge ∝ s².
        let st = mol_state(cfg, &stretched);
        let sq = &st.scratch.sqe;
        let e = (0..sq.n).min_by(|&a, &b| sq.s[a].total_cmp(&sq.s[b])).unwrap();
        assert!(sq.s[e] < 0.05 && sq.s[e] > 0.0, "s {}", sq.s[e]);
        assert!(sq.p[e].abs() < 0.05 * sq.p[1 - e].abs(), "p {} vs {}", sq.p[e], sq.p[1 - e]);
    }

    #[test]
    fn no_split_charge_across_hydrogen_bond() {
        // Compressed linear dimer: the H···O contact is a BO_Graph edge
        // (BO_ON < BO_σ < bo_sqe_on) but gets no split charge, so each
        // molecule stays neutral while the BO_Graph joins the two.
        let cfg = find_config("sqe-dsf").unwrap();
        let th = 104.48f64.to_radians();
        let r = 95.78;
        // Donor: O at 0, one H on +x; acceptor O at R_OO on the axis.
        let roo = 258.0;
        let mut atoms = vec![(3, [0.0, 0.0, 0.0]), (0, [r, 0.0, 0.0]), (0, [r * th.cos(), r * th.sin(), 0.0])];
        atoms.extend([(3, [roo, 0.0, 0.0]), (0, [roo + r * 0.3, r * 0.95, 0.0]), (0, [roo + r * 0.3, -r * 0.95, 0.0])]);
        let mut st = mol_state(cfg, &atoms);
        let (_, r0, ..) = pair_params(&st, 0, 3);
        let bo = bond_order_sigma(roo - r, r0);
        let ChargeModel::Sqe { bo_sqe_on, .. } = cfg.charge_model else { panic!() };
        assert!(bo > BO_ON && bo < bo_sqe_on, "contact BO_σ {bo}");
        step_frame_inner(&mut st);
        assert_eq!(st.qeq.fails, 0);
        let fr = &st.scratch.qeq.frag_of;
        assert_eq!(fr[1], fr[3], "the contact joins the BO_Graph fragments");
        let sq = &st.scratch.sqe;
        for e in 0..sq.n {
            let (i, j) = (sq.ei[e] as usize, sq.ej[e] as usize);
            assert_eq!(i / 3, j / 3, "edge {i}-{j} crosses molecules");
        }
        let q = charges(&st);
        assert!(q[..3].iter().sum::<f64>().abs() < 1e-12 && q[3..].iter().sum::<f64>().abs() < 1e-12, "{q:?}");
        assert!(q[0] < -0.3);
    }

    fn loaded(cfg: &str, scene: &str) -> State {
        let mut st = State::new();
        st.set_config(cfg).unwrap();
        assert!(crate::scenes::load_scene_by_id(&mut st, scene), "scene {scene}");
        st
    }

    #[test]
    fn fragments_conserve_formal_charge_and_cg_converges() {
        // Req 21.2, 21.3 (Property 8 examples): every BO_Graph fragment sums
        // to its formal charge within 1e-9 e after every frame, sparks
        // included; the CG solve converges within `max_iter` (Req 21.6, R2).
        for (cfg, scene) in [("sqe-dsf", "water_liquid"), ("sqe-ewald", "neutralization_3d"), ("sqe-dsf", "neutralization_3d"),
                             ("sqe-dsf-sub1", "water_cluster"), ("sqe-dsf", "peroxide_hot_3d")] {
            let mut st = loaded(cfg, scene);
            assert_eq!(model_used(&st), "sqe", "{scene}");
            let ChargeModel::Sqe { max_iter, .. } = st.cfg.charge_model else { panic!() };
            for f in 0..12 {
                if f == 4 { let (cx, cy) = (st.width_pm * 0.5, st.height_pm * 0.5); crate::physics::spark(&mut st, cx, cy); }
                step_frame_inner(&mut st);
                let qs = &st.scratch.qeq;
                let mut sums = vec![(0.0f64, 0.0f64); MAX_ATOMS];
                for &i in &st.slots {
                    let l = qs.frag_of[i] as usize;
                    sums[l].0 += st.atoms[i * ATOM_STRIDE + 10];
                    sums[l].1 += st.formal[i] as f64;
                }
                for (l, (q, fm)) in sums.iter().enumerate() {
                    assert!((q - fm).abs() < 1e-9, "{cfg} {scene} frame {f}: fragment {l} Σq {q} vs {fm}");
                }
            }
            assert_eq!(st.qeq.fails, 0, "{cfg} {scene}");
            assert!(st.qeq.iters_max < max_iter as u32, "{cfg} {scene}: {} iterations", st.qeq.iters_max);
            assert!(st.qeq.edges_last > 0);
        }
    }

    #[test]
    fn fallback_is_reported_per_scene() {
        for (scene, el) in [("nacl_dissolve_3d", "Na"), ("caf2_control", "Na"), ("caf2_precipitate", "Ca")] {
            let mut st = loaded("sqe-dsf", scene);
            assert_eq!(model_used(&st), "qeq-fallback", "{scene}");
            assert!(fallback_detail(&st).contains(el), "{scene}: {}", fallback_detail(&st));
            step_frame_inner(&mut st);
            assert!(st.qeq.solves > 0 && st.scratch.sqe.n == 0, "{scene}: reference QEq solve");
        }
        let st = loaded("sqe-dsf", "water_liquid");
        assert_eq!((model_used(&st), fallback_detail(&st).as_str()), ("sqe", "elements=- pairs=-"));
        assert_eq!(model_used(&loaded("baseline", "water_liquid")), "none");
        assert_eq!(model_used(&loaded("qeq-dsf", "water_liquid")), "qeq");
    }

    #[test]
    fn noble_gases_are_covered_with_zero_charge() {
        // Ar has no HSTF row but never forms a BO_Graph edge: `argon_water`
        // runs SQE, every Ar keeps q = 0 and no edge touches an Ar.
        const AR: usize = 10;
        let mut st = loaded("sqe-dsf", "argon_water");
        assert!(st.slots.iter().any(|&i| st.el_idx[i] == AR));
        assert_eq!((model_used(&st), fallback_detail(&st).as_str()), ("sqe", "elements=- pairs=- noble=Ar"));
        for _ in 0..10 { step_frame_inner(&mut st); }
        assert_eq!(st.qeq.fails, 0);
        for &i in &st.slots {
            if st.el_idx[i] == AR { assert_eq!(st.atoms[i * ATOM_STRIDE + 10], 0.0, "Ar slot {i}"); }
            if st.el_idx[i] == 3 { assert!(st.atoms[i * ATOM_STRIDE + 10].abs() < 1.5, "O slot {i}"); }
        }
        let sq = &st.scratch.sqe;
        assert!(sq.n > 0);
        for e in 0..sq.n { assert!(st.el_idx[sq.ei[e] as usize] != AR && st.el_idx[sq.ej[e] as usize] != AR); }
        // The Ar atom does not change the water's charges (q_Ar = 0, so it
        // has no Coulomb term), next to it or not.
        let w = water([0.0; 3], [95.78, 95.78]);
        let mut wa = w.clone();
        wa.push((AR, [0.0, 400.0, 0.0]));
        let (a, b) = (mol_state(bare_cfg(), &w), mol_state(bare_cfg(), &wa));
        assert_eq!(model_used(&b), "sqe");
        let (qa, qb) = (charges(&a), charges(&b));
        assert_eq!(qb[3], 0.0);
        for k in 0..3 { assert!((qa[k] - qb[k]).abs() < 1e-12, "{qa:?} vs {qb:?}"); }
        // A noble ion (formal charge ≠ 0) has no χ/η to price its charge.
        let mut ion = mol_state(bare_cfg(), &wa);
        ion.atoms[3 * ATOM_STRIDE + 10] = 1.0;
        qeq::assign_formal(&mut ion);
        assert_eq!(model_used(&ion), "qeq-fallback");
        assert!(fallback_detail(&ion).starts_with("elements=Ar "), "{}", fallback_detail(&ion));
    }

    #[test]
    fn failure_keeps_previous_charges() {
        let tight = leak(KernelConfig {
            name: "sqe-test-tight",
            charge_model: ChargeModel::Sqe { interval: 6, max_iter: 2, tol_ev: 0.0, bo_sqe_on: 0.2, bo_full: 0.9 },
            ..*find_config("sqe-dsf").unwrap()
        });
        let mut st = loaded("sqe-dsf", "water_cluster");
        step_frame_inner(&mut st);
        st.cfg = tight;
        let ov = st.overflow;
        st.qeq_due = true;
        let before = charges(&st);
        accumulate_forces(&mut st);
        assert_eq!(charges(&st), before);
        assert_eq!(st.overflow, ov + 1);
        assert_eq!(st.qeq.fail_frame, 1);
        assert_eq!(st.qeq.iters_last, 2);
    }

    #[test]
    fn invariant_under_rigid_motion() {
        // Req 21.4 example: translation and rotation of an isolated water.
        let cfg = bare_cfg();
        let a = charges(&mol_state(cfg, &water([0.0; 3], [95.78, 97.0])));
        let (c, s) = (0.6f64.cos(), 0.6f64.sin());
        let rot: Vec<(usize, [f64; 3])> = water([0.0; 3], [95.78, 97.0]).into_iter()
            .map(|(e, p)| (e, [c * p[0] - s * p[1] + 123.0, s * p[0] + c * p[1] - 77.0, p[2] + 31.0])).collect();
        let b = charges(&mol_state(cfg, &rot));
        for (x, y) in a.iter().zip(&b) { assert!((x - y).abs() < 1e-9, "{x} vs {y}"); }
    }
}
