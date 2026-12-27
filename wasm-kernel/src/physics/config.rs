// QAS physics — named kernel configurations (KernelConfig_Presets).
//
// Every Protected_Item and candidate physics change is a field here, so a
// baseline-versus-candidate comparison is a `--config <name>` flag (CLI) or a
// `wasm_set_config(name)` call (browser) instead of a rebuild (design D1, D2).

pub use super::elec::Elec;
pub use super::qeq::ChargeModel;

/// Non-bonded (Lennard-Jones) parameter set (G1).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NbSet {
    /// Lorentz–Berthelot mixing of the element-table σ/ε (current behaviour).
    LegacyLB,
    /// UFF geometric mixing of `uffX1`/`uffD1`.
    UffGeometric,
}

/// Hard-core overlap backstop rule in `apply_boundary` (G8).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Backstop {
    /// `r_min = 0.325·(σ_i + σ_j)` (current behaviour).
    SigmaFrac0325,
    /// `r_min = 0.5·r0_ij` for pairs with a pair-table entry.
    R0Half,
}

/// Spin–orbit term (Req 39, design Component 22, `spin_orbit.rs`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum SpinOrbit {
    /// No spin–orbit term; `spin_orbit.rs` is not called (Req 39.12).
    None,
    /// E_SO = −Σ ε·S(x) with S = 1 for x ≤ `plateau_bo` and 0 for
    /// x ≥ `quench_bo` (C² between), plus the pair-table D_e rebase.
    Quench { plateau_bo: f64, quench_bo: f64 },
}
/// Column of a pair-table row that a [`PairOverride`] replaces.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PairField {
    De = 0,
    R0 = 1,
    Alpha = 2,
}
/// One pair-table entry replaced by a preset (BOND_TABLE correction trials,
/// Req 21.5). Elements are symbols (`"Cl"`, `"Na"`), order-free.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PairOverride {
    pub a: &'static str,
    pub b: &'static str,
    pub field: PairField,
    pub value: f64,
}
/// `PairOverride` constructor for preset literals.
pub const fn po(a: &'static str, b: &'static str, field: PairField, value: f64) -> PairOverride {
    PairOverride { a, b, field, value }
}
/// Pair-table index (row offset + column) of an override, or None if an
/// element symbol is unknown.
pub fn override_index(o: &PairOverride) -> Option<usize> {
    let ia = crate::layout::EL_SYMS.iter().position(|&s| s == o.a)?;
    let ib = crate::layout::EL_SYMS.iter().position(|&s| s == o.b)?;
    let (a, b) = if ia <= ib { (ia, ib) } else { (ib, ia) };
    Some((a * super::types::N_ELEMENTS + b) * super::types::PAIR_STRIDE + o.field as usize)
}
/// One named Physics_Kernel configuration.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct KernelConfig {
    pub name: &'static str,
    /// Bond_Reporter hysteresis: a pair enters the bond list at BO ≥ `report_on`
    /// and leaves it at BO < `report_off`.
    pub report_on: f64,
    pub report_off: f64,
    pub nb_set: NbSet,
    pub backstop: Backstop,
    /// Conservative Morse force (D3, Req 5.7).
    pub conservative_bo: bool,
    /// Morse Pauli wall for max-valency-0 atoms (D3a, Req 10.3).
    pub noble_wall: bool,
    /// Plane_Alignment (G6).
    pub align: bool,
    pub k_align: f64,
    /// Smooth LJ weighting `clamp(1 − bo, 0, 1)` (G4).
    pub lj_smooth: bool,
    /// Overcoordination restoring force inside r0 (G7, D4).
    pub overcoord_inner: bool,
    /// G22+G23 `morse-taper`: conservative Morse with the Pauli term weighted
    /// by BO² and a C² taper of BO_σ to 0 at 2.4·r0 (`pair::morse_force_taper`).
    /// Takes precedence over `conservative_bo` for the Morse term; the
    /// overcoordination sum and its gradient use the same tapered BO_σ.
    pub morse_taper: bool,
    /// `morse_taper` window (start, end) as fractions of r0 (`pair::taper_switch`).
    pub taper: (f64, f64),
    /// 24.5: H–H taper window (fractions of r0) when end > start, else `taper`.
    pub taper_hh: (f64, f64),
    /// G26 `valence-pi`: the overcoordination sum Δ = ΣBO − valence counts
    /// BO_σ + BO_π (with dBO_π/dr in its gradient) instead of BO_σ only.
    pub valence_pi: bool,
    /// G27 `overcoord-linear`: overcoordination energy ko·Δ²/(Δ + δ)
    /// (`pair::overcoord_linear_energy`) instead of ko·Δ²/(1 + cs·Δ).
    pub overcoord_linear: bool,
    /// `overcoord_linear` onset width δ (`pair::overcoord_linear_energy`) for
    /// every element except H, and δ for H.
    pub over_lin_delta: f64,
    pub over_lin_delta_h: f64,
    /// 24.5 `oo-blend`: O–O single-bond Morse (De kJ/mol, r0 pm, α 1/Å) blended
    /// with the table O=O by each O's free valence with switch window w
    /// (`manybody::oo_blend`, `pair::oo_free_valence`). De = 0 is off.
    pub oo_single: (f64, f64, f64, f64),
    /// 24.5 `hoh-bonus`: H–O–H valence-angle bonus (E_s kJ/mol, k₂, cos θ₀)
    /// (`manybody::hoh_bonus`). E_s = 0 is off.
    pub hoh_bonus: (f64, f64, f64),
    /// Pair-table entries this preset replaces. Applied over the loaded
    /// table at scene load, `wasm_set_pair_table`, and `set_config`.
    pub pair_overrides: &'static [PairOverride],
    /// 3D-LEPS Sato parameters (k_s0, k_ang, cos θ_s) of O as the middle
    /// atom B of A + B–C (`sato`): k_s = max(k_s0 − k_ang·(cos θ − cos θ_s)², 0).
    pub sato_o: (f64, f64, f64),
    /// Spin–orbit stabilization of open-shell atoms and OH (`so-quench`, Req 39).
    pub spin_orbit: SpinOrbit,
    /// G15 `g15-lj` (Req 23.1): apply the LJ force as −dE_LJ/dr
    /// (`f_pair = −f_morse − f_lj`, `pe += lj_w·lj_energy`) instead of the
    /// legacy inverted sign (`forces.rs`).
    pub lj_sign_fix: bool,
    /// G17 `g17-excl` (Req 23.3): build the 1-2 bits in a separate
    /// `scratch.excl12` bitset and let the 1-3 pass read only `excl12`, with
    /// no neighbour cap, so the exclusion set is exactly the 1-2 and 1-3 pairs
    /// of the BO_σ > BO_ON graph, independent of atom order (`forces.rs`).
    pub excl_strict: bool,
    /// G18 `g18-cells` (Req 23.5): cut each periodic axis into
    /// n = max(1, floor(L/R_CUT)) uniform cells of width L/n ≥ R_CUT instead
    /// of R_CUT-wide cells with a narrower last one (`CellList::rebuild_from`).
    /// Identical cell assignment for boxes whose sides are multiples of 800 pm.
    pub cells_uniform: bool,
    /// G19 `g19-bo-dyn` (Req 23.6): `apply_boundary` skips the hard-core
    /// backstop for, and `apply_plasma_break` draws once per, pair with
    /// non-noble BO_σ > BO_ON (the 1-2 bits that the last `accumulate_forces`
    /// call wrote to `scratch.excl12`) instead of the reported bond list, so
    /// Bond_Reporter thresholds do not change trajectories (`integrator.rs`).
    pub bo_dynamics: bool,
    /// Electrostatics_Solver method (Req 22, G16, `elec.rs`). `Legacy` is the
    /// softened 1/r³ term; any other method replaces it in the Coulomb block
    /// of `accumulate_forces` (D8) with the scene's fixed charges and the
    /// 1-2/1-3 exclusion of the active bitset.
    pub elec: Elec,
    /// Charge_Model (Req 21, `qeq.rs`). `None` keeps the scene's fixed
    /// charges; `Qeq` writes equilibrated charges to `atoms[b+10]` and makes
    /// the solver use the Gaussian-shielded kernel on every pair-list pair,
    /// bonded ones included (D8). Needs a non-`Legacy`, pair-list `elec`.
    pub charge_model: ChargeModel,
    /// G38 `leps-smooth` (task 5.30, B-LEPS): replace the 3D-LEPS block with
    /// the smooth two-arm LEPS correction of `leps.rs` (gated by smooth
    /// functions of the free valence of the end atoms and the middle atom,
    /// no binary free-atom or BO_ON test), and weight the pair-list LJ and
    /// Coulomb terms by a smooth 1-2/1-3 exclusion factor instead of the
    /// binary exclusion bit, with every weight derivative in the force, so
    /// the kernel force is −∇PE across BO_ON (`forces.rs`, `leps.rs`).
    /// The value is the scale λ of the LEPS correction (E = λ·W·ΔV);
    /// 0 is off (legacy 3D-LEPS block and binary exclusion).
    pub leps_smooth: f64,
    /// G39 `hb-intermol` (task 5.31, B-HB): in the overcoordination sum Δ,
    /// an H···O pair whose atoms are in different BO_Graph fragments (the
    /// union-find components of this call's `excl12` edges, BO_σ > BO_ON)
    /// and each have a 1-2 bond (no lone H or O atom)
    /// counts g(B) = w·B instead of its σ bond order B (`pair::hb_damp`),
    /// w a C² smootherstep from 0 at B = lo to 1 at B = BO_ON, with dg/dB in
    /// the gradient. `Some(lo)` is on; `None` (every other preset) is off.
    pub hb_intermol: Option<f64>,
    /// Task 5.37 `hb-scoped`: with `hb_intermol` on, the overcoordination
    /// force of a pair with B + B_π < 1e-4 is kept only for the damped
    /// intermolecular H–O pairs (`pair::hb_damp`); every other such pair is
    /// skipped as before task 5.31. `false` (every other preset) keeps the
    /// 5.31 rule (no pair with B + B_π > 0 skipped while `hb_intermol` is on).
    /// No effect without `hb_intermol`.
    pub hb_scoped: bool,
    /// G42 `val-pi` (task 5.32, B-VAL): every `accumulate_forces` call also
    /// applies UFF cosine angle terms at the C, N and O centres of the
    /// BO_Graph (1-2 edges BO_σ > BO_ON of that call) for every neighbour
    /// pair no seeded angle covers, so fragments formed during a run get
    /// angle terms (`angles::generate`). Off (every other preset): only the
    /// seeded `st.angles` are applied.
    pub gen_angles: bool,
    /// G45 per-element θ₀ (element index, degrees): an angle term whose θ₀
    /// is the generic `layout::uff_angle` default 109.5° gets its centre
    /// element's θ₀ instead (seeded terms in the force loop, generated terms
    /// at generation). Empty (every other preset) is off.
    pub theta0: &'static [(usize, f64)],
    /// G43 N≡N row (De kJ/mol, r0 pm, α 1/Å, window w): the N–N pair energy
    /// is V_S + F·(V_T − V_S) (`manybody::nn_blend`), V_S the table N–N
    /// (hydrazine single bond) the pair loop applies, V_T this triple-bond
    /// Morse, F the product of the two N free valences
    /// (`pair::oo_free_valence` with window w). Scene Morse seeds of N–N
    /// pairs are not used under it. De = 0 (every other preset) is off.
    pub nn_triple: (f64, f64, f64, f64),
    /// G38 task 5.35 `leps-cons`: what replaces the old 3D-LEPS block
    /// (`leps_cons.rs`). `Legacy` (every preset but `leps-cons`) runs the
    /// unchanged block. No effect under `leps_smooth > 0`.
    pub leps_block: LepsBlock,
    /// Subatomic_Layer (subatomic-expansion D1, Req 1.1): a scene loaded
    /// under this preset runs `subatomic::subatomic_frame` every frame
    /// (`State.subatomic = scene.subatomic || cfg.subatomic`). `false` in
    /// every existing preset; a new preset is `{ name, subatomic: true, ..BASELINE }`.
    pub subatomic: bool,
}

/// Replacement of the old 3D-LEPS block (task 5.35, `leps_cons.rs`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum LepsBlock {
    /// The unchanged block of `forces.rs` (binary free-atom gate, BO_ON test
    /// on B–C, 1.8/2.5·r0 cutoff, force not −∇ of its energy).
    Legacy,
    /// Diagnostics only (`qas_sim --leps-block`, no preset): the old block's
    /// gate and triples, its force split into the exact −∇E of its energy
    /// E = V_LEPS − V_Morse(B–C) (`grad`) and the rest, F_old + ∇E
    /// (`nc_ab` on the A–B and C–A pairs, `nc_bc` on B–C). The PE is E when
    /// `grad` is on, else 0. All three on reproduce the old force.
    Diag { grad: bool, nc_ab: bool, nc_bc: bool },
    /// The conservative entrance channel of `leps-cons` (`leps_cons::cons`):
    /// E = K·W·B_AB·B_BC per triple A–B–C, K (kJ/mol) from this table of
    /// (element A, element B, element C, K), read in either A/C order.
    Cons { table: &'static [(usize, usize, usize, f64)] },
}

/// The O Sato parameters of the 3D-LEPS term before `leps-oh` (the literal
/// that was in the `forces.rs` `sato` closure).
pub const SATO_O_LEGACY: (f64, f64, f64) = (0.18, 0.25, -0.2505);

/// 3D-LEPS Sato parameters (k_s0, k_ang, cos θ_s) of element index `el` as
/// the middle atom of A + B–C. Elements without an entry (Cl and heavier)
/// return k_s0 = 0, which skips the term. Only O reads `cfg`.
pub fn sato(cfg: &KernelConfig, el: usize) -> (f64, f64, f64) {
    match el {
        0 => (0.15, 0.08, -1.0000), // H
        1 => (0.18, 0.25, -0.3333), // C
        2 => (0.18, 0.25, -0.2870), // N
        3 => cfg.sato_o,            // O
        4 => (0.15, 0.08, -1.0000), // F — back-attack, same geometry as H
        _ => (0.00, 0.00,  0.0000),
    }
}

/// The `baseline` before task 24.8 (preset `baseline-pre-wf3`): commit
/// `40a8639` behaviour except the Bond_Reporter thresholds, which are
/// 0.55/0.25 (Req 9.4; trialled as `report-055-025`, task 10.5) and the G4
/// smooth LJ weighting, folded in after the Baseline_Tests passed under
/// `lj-smooth` (Req 6.2, task 13.10). `legacy-40a8639` keeps 0.40/0.10 and
/// the old LJ weighting.
///
/// The trial presets below (`report-055-025` … `water-fix-2-t3`) are built on
/// this config, so each keeps the meaning it was evaluated with; they do not
/// follow the `water-fix-3` fold.
const PRE_WF3: KernelConfig = KernelConfig {
    name: "baseline-pre-wf3",
    report_on: 0.55,
    report_off: 0.25,
    nb_set: NbSet::LegacyLB,
    backstop: Backstop::SigmaFrac0325,
    conservative_bo: false,
    noble_wall: false,
    align: false,
    k_align: super::align::K_ALIGN_DEFAULT,
    lj_smooth: true,
    overcoord_inner: false,
    morse_taper: false,
    taper: (super::pair::TAPER_START_FRAC, super::pair::TAPER_END_FRAC),
    taper_hh: (0.0, 0.0),
    valence_pi: false,
    overcoord_linear: false,
    over_lin_delta: super::pair::OVER_LIN_DELTA,
    over_lin_delta_h: super::pair::OVER_LIN_DELTA,
    oo_single: (0.0, 0.0, 0.0, 1.0),
    hoh_bonus: (0.0, 0.0, super::manybody::HOH_COS0),
    pair_overrides: &[],
    sato_o: SATO_O_LEGACY,
    spin_orbit: SpinOrbit::None,
    lj_sign_fix: false,
    excl_strict: false,
    cells_uniform: false,
    bo_dynamics: false,
    elec: Elec::Legacy,
    charge_model: ChargeModel::None,
    leps_smooth: 0.0,
    hb_intermol: None,
    hb_scoped: false,
    gen_angles: false,
    theta0: &[],
    nn_triple: (0.0, 0.0, 0.0, 1.0),
    leps_block: LepsBlock::Legacy,
    subatomic: false,
};

/// The `baseline` before the task 5.27 Phase B fold (preset `baseline-pre-b`):
/// `water-fix-3` folded in (task 24.8; accepted by the `d3` and `bond_table`
/// Fidelity_Reports, docs/fidelity/ `d3-water-fix-3-20261123.md`,
/// `bond_table-water-fix-3-20261123.md`): conservative Morse with the G22+G23
/// taper, G27 linear overcoordination, the O–O single/double blend, the H–O–H
/// bonus `WF3_HOH`, and the H–O row at D_e 487.09 kJ/mol (`WF3_PAIRS`), with
/// the legacy softened Coulomb term.
///
/// Every realism-expansion trial preset (`leps-oh` … `polar-1`) is built on
/// this config, so each keeps the meaning it was evaluated with; they do not
/// follow the 5.27 fold.
const PRE_B: KernelConfig = KernelConfig {
    name: "baseline-pre-b",
    conservative_bo: true,
    morse_taper: true,
    overcoord_linear: true,
    oo_single: OO_SINGLE,
    hoh_bonus: WF3_HOH,
    pair_overrides: WF3_PAIRS,
    ..PRE_WF3
};

/// The `baseline` between the task 5.27 and 5.31 folds (preset
/// `baseline-pre-hb`): `coul-dsf` folded in (task 5.27, G16; the
/// `polarity` Fidelity_Report accepts it, docs/fidelity/
/// `polarity-coul-dsf-20261127.md`, Fidelity_Score 0.2043 → 0.1931, the lowest
/// of the foldable accepted Phase B presets): `baseline-pre-b` with the damped
/// shifted force (α = 0.0025 pm⁻¹, R_c = 800 pm) over the scene's fixed
/// charges instead of the softened 1/r³ Coulomb, and the strict 1-2/1-3
/// exclusion of `g17-excl`. Equal to `coul-dsf` except the name.
/// `pair_overrides` is spelled out (it equals `PRE_B`'s) because
/// `scripts/validate/fidelityTable.js` reads the overrides from the preset
/// literal and does not follow `..PRE_B`.
///
/// Since the task 5.31 fold this config is the preset `baseline-pre-hb`; the
/// trial presets built on it before that fold (`leps-smooth`, `hb-intermol`,
/// `hb-intermol-lj`) keep it as their base.
const PRE_HB: KernelConfig = KernelConfig { name: "baseline-pre-hb", elec: COUL_DSF, excl_strict: true,
                                            pair_overrides: WF3_PAIRS, ..PRE_B };

/// The `baseline` between the task 5.31 and 5.32 folds (preset
/// `baseline-pre-val`): `hb-intermol` folded in (task 5.31, G39;
/// the `hb` Fidelity_Report accepts it, docs/fidelity/`hb-20261128.md`,
/// Fidelity_Score 0.0821 → 0.0488, the lower of the two accepted B-HB
/// presets): `baseline-pre-hb` with intermolecular H···O contacts damped out
/// of the overcoordination sum (`hb_intermol`, lower edge `HB_INTERMOL_LO`).
/// Equal to `hb-intermol` except the name. `pair_overrides` spelled out for
/// `scripts/validate/fidelityTable.js` (see `PRE_HB`).
/// Since the task 5.32 fold this config is the preset `baseline-pre-val`, the
/// base of `val-pi`.
const PRE_VAL: KernelConfig = KernelConfig { name: "baseline-pre-val", hb_intermol: Some(HB_INTERMOL_LO),
                                             pair_overrides: WF3_PAIRS, ..PRE_HB };

/// The `baseline` configuration: `val-pi` folded in (task 5.32, G41–G43,
/// G45; the `val` Fidelity_Report accepts it, docs/fidelity/`val-20261129.md`,
/// Fidelity_Score 0.2121 → 0.0757): `baseline-pre-val` with BO_π in the
/// overcoordination sum (O–O π weighted by the O–O blend), angle terms for
/// BO_Graph fragments formed during a run, the UFF N_3 θ₀ and the
/// bond-order-dependent N–N well. Equal to `val-pi` except the name.
/// `pair_overrides` spelled out for `scripts/validate/fidelityTable.js` (see `PRE_HB`).
const BASELINE: KernelConfig = KernelConfig { name: "baseline", valence_pi: true, gen_angles: true, theta0: VAL_THETA0,
                                              nn_triple: NN_TRIPLE, pair_overrides: WF3_PAIRS, ..PRE_VAL };

/// The frozen golden reference. Spelled out in full so it never follows
/// changes to `BASELINE`.
const LEGACY_40A8639: KernelConfig = KernelConfig {
    name: "legacy-40a8639",
    report_on: 0.40,
    report_off: 0.10,
    nb_set: NbSet::LegacyLB,
    backstop: Backstop::SigmaFrac0325,
    conservative_bo: false,
    noble_wall: false,
    align: false,
    k_align: super::align::K_ALIGN_DEFAULT,
    lj_smooth: false,
    overcoord_inner: false,
    morse_taper: false,
    taper: (super::pair::TAPER_START_FRAC, super::pair::TAPER_END_FRAC),
    taper_hh: (0.0, 0.0),
    valence_pi: false,
    overcoord_linear: false,
    over_lin_delta: super::pair::OVER_LIN_DELTA,
    over_lin_delta_h: super::pair::OVER_LIN_DELTA,
    oo_single: (0.0, 0.0, 0.0, 1.0),
    hoh_bonus: (0.0, 0.0, super::manybody::HOH_COS0),
    pair_overrides: LEGACY_PAIRS,
    sato_o: SATO_O_LEGACY,
    spin_orbit: SpinOrbit::None,
    lj_sign_fix: false,
    excl_strict: false,
    cells_uniform: false,
    bo_dynamics: false,
    elec: Elec::Legacy,
    charge_model: ChargeModel::None,
    leps_smooth: 0.0,
    hb_intermol: None,
    hb_scoped: false,
    gen_angles: false,
    theta0: &[],
    nn_triple: (0.0, 0.0, 0.0, 1.0),
    leps_block: LepsBlock::Legacy,
    subatomic: false,
};
/// Pair-table cells of commit `40a8639` replaced by the accepted BOND_TABLE
/// corrections (task 19.3), so `legacy-40a8639` keeps the old values.
const LEGACY_PAIRS: &[PairOverride] = &[
    po("O", "P", PairField::Alpha, 1.95),
    po("O", "S", PairField::De, 265.0), po("O", "S", PairField::Alpha, 2.1),
    po("F", "F", PairField::Alpha, 2.793),
    po("Cl", "Na", PairField::R0, 200.0), po("Cl", "Na", PairField::Alpha, 1.1),
    po("Cl", "K", PairField::Alpha, 0.98),
    po("Cl", "Mg", PairField::Alpha, 1.05),
    po("Br", "Br", PairField::Alpha, 1.82),
    po("I", "I", PairField::Alpha, 1.65),
    po("Fe", "O", PairField::Alpha, 1.8),
    po("Mg", "O", PairField::De, 358.0), po("Mg", "O", PairField::Alpha, 1.75),
];

/// All presets. `PRESETS[0]` is the default for a new `State`.
///
/// `legacy-40a8639` is frozen: the golden tests run against it so that they
/// keep testing the pre-change behaviour after `baseline` moves. Its parameters
/// are frozen; its numeric output was re-recorded on 2026-11-22 when the
/// transcendentals moved to `libm::` for native/wasm bit parity, so it no
/// longer equals commit 40a8639 byte for byte.
pub const PRESETS: &[KernelConfig] = &[
    BASELINE,
    LEGACY_40A8639,
    // `baseline` before the 24.8 `water-fix-3` fold; base of the trials below.
    PRE_WF3,
    // G2 trial: the 0.55/0.25 reporter thresholds from UPGRADE_TODO.md (Req 9.8).
    KernelConfig { name: "report-055-025", report_on: 0.55, report_off: 0.25, ..PRE_WF3 },
    // G4 trial: smooth LJ weight clamp(1 − BO, 0, 1) (Req 10.4, 10.5).
    // Folded into `baseline` in task 13.10, so it equals `baseline-pre-wf3`.
    KernelConfig { name: "lj-smooth", lj_smooth: true, ..PRE_WF3 },
    // G7 trial: overcoordination restoring force inside r0 (Req 10.6, D4).
    KernelConfig { name: "overcoord-inner", overcoord_inner: true, ..PRE_WF3 },
    // G8 trial: hard-core backstop at 0.5·r0_ij (Req 10.7).
    KernelConfig { name: "backstop-r0half", backstop: Backstop::R0Half, ..PRE_WF3 },
    // D3 trial: Conservative_Pair_Force −dV/dr including dBO_σ/dr (Req 5.2, 5.7).
    KernelConfig { name: "conservative-bo", conservative_bo: true, ..PRE_WF3 },
    // D3a trial: Morse Pauli wall for max-valency-0 pairs (Req 10.3, 10.11).
    KernelConfig { name: "noble-wall", noble_wall: true, ..PRE_WF3 },
    // G1 trial: UFF x1/D1 with geometric mixing (Req 20.1), with the G8
    // 0.5·r0 backstop so the larger UFF distances spare bonded pairs (Req 20.5).
    KernelConfig { name: "uff-geometric", nb_set: NbSet::UffGeometric, backstop: Backstop::R0Half, ..PRE_WF3 },
    // BOND_TABLE correction trials (Req 21.4, 21.5, task 19.3): one preset per
    // audited pair, carrying every corrected field of that pair. De and r0 are
    // the like-kind references; α = ω_ref/√(2De/μ) at the preset's De, so ω
    // hits ω_e (H–H keeps α: ω is within 0.1% after the De fix).
    // `scripts/validate/fidelityTable.js` parses these literals.
    // Accepted and applied to BOND_TABLE / pair_table.inc (UPGRADE_TODO.md,
    // "BOND_TABLE corrections"): all but `bt-h-h`, so those presets now equal
    // `baseline-pre-wf3` (except `bt-cl-ca`: pair_table.inc has no Cl–Ca row, so the
    // preset still writes De/α into the default row) and `legacy-40a8639`
    // restores the old cells.
    KernelConfig { name: "bt-h-h", pair_overrides: &[po("H", "H", PairField::De, 458.39)], ..PRE_WF3 },
    KernelConfig { name: "bt-o-p", pair_overrides: &[po("O", "P", PairField::Alpha, 2.9152)], ..PRE_WF3 },
    KernelConfig { name: "bt-o-s", pair_overrides: &[po("O", "S", PairField::De, 524.6), po("O", "S", PairField::Alpha, 2.1833)], ..PRE_WF3 },
    KernelConfig { name: "bt-f-f", pair_overrides: &[po("F", "F", PairField::Alpha, 3.0224)], ..PRE_WF3 },
    KernelConfig { name: "bt-cl-na", pair_overrides: &[po("Cl", "Na", PairField::R0, 236.08), po("Cl", "Na", PairField::Alpha, 0.8969)], ..PRE_WF3 },
    KernelConfig { name: "bt-cl-k", pair_overrides: &[po("Cl", "K", PairField::Alpha, 0.7756)], ..PRE_WF3 },
    KernelConfig { name: "bt-cl-mg", pair_overrides: &[po("Cl", "Mg", PairField::Alpha, 1.2925)], ..PRE_WF3 },
    KernelConfig { name: "bt-cl-ca", pair_overrides: &[po("Cl", "Ca", PairField::De, 402.18), po("Cl", "Ca", PairField::Alpha, 1.0587)], ..PRE_WF3 },
    KernelConfig { name: "bt-br-br", pair_overrides: &[po("Br", "Br", PairField::Alpha, 1.9715)], ..PRE_WF3 },
    KernelConfig { name: "bt-i-i", pair_overrides: &[po("I", "I", PairField::Alpha, 1.852)], ..PRE_WF3 },
    KernelConfig { name: "bt-fe-o", pair_overrides: &[po("Fe", "O", PairField::Alpha, 2.094)], ..PRE_WF3 },
    KernelConfig { name: "bt-mg-o", pair_overrides: &[po("Mg", "O", PairField::De, 260.39), po("Mg", "O", PairField::Alpha, 2.0128)], ..PRE_WF3 },
    // T24 fix trials (task 24.4, docs/physics-gaps.md G22–G27), off by default.
    // G22+G23: conservative Morse, BO²-weighted Pauli term, C² BO_σ taper.
    KernelConfig { name: "morse-taper", conservative_bo: true, morse_taper: true, ..PRE_WF3 },
    // G26: π bond order counts toward O valence (O₃/O₄ chain sink).
    KernelConfig { name: "valence-pi", valence_pi: true, ..PRE_WF3 },
    // G22+G23+G27: `morse-taper` with the G7 overcoordination inner term (H₃O sink).
    KernelConfig { name: "taper-overcoord", conservative_bo: true, morse_taper: true, overcoord_inner: true, ..PRE_WF3 },
    // G22+G23+G26: `morse-taper` with `valence-pi`.
    KernelConfig { name: "taper-valence-pi", conservative_bo: true, morse_taper: true, valence_pi: true, ..PRE_WF3 },
    // G27: linear-onset overcoordination, alone and on `morse-taper`.
    KernelConfig { name: "overcoord-linear", overcoord_linear: true, ..PRE_WF3 },
    KernelConfig { name: "taper-oc-linear", conservative_bo: true, morse_taper: true, overcoord_linear: true, ..PRE_WF3 },
    // All T24 kernel fixes: G22+G23 taper, G27 linear overcoordination, G26 valence-pi.
    KernelConfig { name: "water-fix", conservative_bo: true, morse_taper: true, overcoord_linear: true, valence_pi: true, ..PRE_WF3 },
    // Second round (task 24.5, docs/physics-gaps.md "T24 second fix round"):
    // `taper-oc-linear` plus the O–O single/double blend and the H–O–H
    // valence-angle bonus (`manybody.rs`); no `valence_pi` (the blend removes
    // the O-chain sink, G26, without breaking H₂O₂).
    WATER_FIX_2,
    // `water-fix-2` with a weak H overcoordination onset (δ_H = 1), a short
    // H–H taper (1.5–1.8·r0) and a stiffer bonus opened to 110°: passes every
    // T1–T11 gate (T3 through H–H 1-3 contacts) but loses T24 (H₃/H₄/H₃O₂ sinks).
    KernelConfig { name: "water-fix-2-t3", conservative_bo: true, morse_taper: true, overcoord_linear: true,
                   over_lin_delta_h: 1.0, taper_hh: (1.5, 1.8),
                   oo_single: OO_SINGLE, hoh_bonus: (HOH_E_S, 3.67, COS_110), ..PRE_WF3 },
    // `water-fix-2` with the H–O well at the reference D_e (T3 energy gate) and
    // the H–O–H bonus re-derived for that well (`WF3_HOH`). Folded into
    // `baseline` in task 24.8, so it equals `baseline` except the name.
    KernelConfig { name: "water-fix-3", pair_overrides: WF3_PAIRS, hoh_bonus: WF3_HOH, ..WATER_FIX_2 },
    // Task 3.3 `leps-oh` candidate: the O Sato parameters for the OH + H₂
    // barrier (T27). The `scripts/diag/sato-sweep.js` sweep (21 sets,
    // k_s0 0–0.5) left every `oh_h2` and `o_h2` Path_Profile row bit-identical
    // (oh_h2 28.00 vs 20.50 ±1.87 kJ/mol): the LEPS free-atom gate is off at
    // the transition state (docs/physics-gaps.md G38). Placeholder with
    // today's values, so it equals `baseline` except the name; kept for the
    // task 3.4 sweep and the task 3.5 fold decision.
    KernelConfig { name: "leps-oh", sato_o: SATO_O_LEGACY, ..PRE_B },
    // Task 3.18 `so-quench` candidate (Req 39, design D24 / Component 22):
    // `baseline` plus E_SO = −Σ ε·S of the open-shell atoms (SO_EPS) and OH,
    // and the pair-table D_e rebase Δ = ε_A + ε_B − ε_AB (`spin_orbit.rs`).
    // Plateau p = 0.10; q = 0.25 from the task 3.18 Path_Profile sweep
    // (table at SO_QUENCH_Q).
    KernelConfig { name: "so-quench", spin_orbit: SO_QUENCH, ..PRE_B },
    // Task 3.15 G36 diagnosis (DIAGNOSTIC ONLY, never fold candidates):
    // `baseline` (= water-fix-3) with one water-fix-3 component switched off
    // (`scripts/diag/g36-matrix.json`, docs/physics-gaps.md G36).
    // `-no-taper`: conservative Morse without the BO² Pauli weight / BO_σ taper.
    KernelConfig { name: "diag-g36-no-taper", morse_taper: false, ..PRE_B },
    // `-no-cons`: neither taper nor conservative Morse (pre-wf3 Morse force).
    KernelConfig { name: "diag-g36-no-cons", conservative_bo: false, morse_taper: false, ..PRE_B },
    KernelConfig { name: "diag-g36-no-oclin", overcoord_linear: false, ..PRE_B },
    KernelConfig { name: "diag-g36-no-ooblend", oo_single: PRE_WF3.oo_single, ..PRE_B },
    KernelConfig { name: "diag-g36-no-hoh", hoh_bonus: PRE_WF3.hoh_bonus, ..PRE_B },
    KernelConfig { name: "diag-g36-no-hode", pair_overrides: PRE_WF3.pair_overrides, ..PRE_B },
    // Task 5.1 G15 `g15-lj` candidate (Req 2.1, 23.1): `baseline` with the LJ
    // force applied as −dE_LJ/dr, repulsive below the LJ minimum and
    // attractive above it, and the matching energy +lj_w·E_LJ.
    KernelConfig { name: "g15-lj", lj_sign_fix: true, ..PRE_B },
    // Task 5.3 G17 `g17-excl` candidate (Req 2.1, 23.3): `baseline` with the
    // strict 1-2 ∪ 1-3 exclusion set (1-3 pass reads only the 1-2 bits, no
    // cap of 8 neighbours).
    KernelConfig { name: "g17-excl", excl_strict: true, ..PRE_B },
    // Task 5.5 G18 `g18-cells` candidate (Req 2.1, 23.5): `baseline` with
    // uniform cells of width L/floor(L/R_CUT), so no narrow last cell hides
    // pairs across the periodic seam. Same trajectories as `baseline` in
    // boxes whose sides are multiples of 800 pm.
    KernelConfig { name: "g18-cells", cells_uniform: true, ..PRE_B },
    // Task 5.7 G19 `g19-bo-dyn` candidate (Req 2.1, 23.6): `baseline` with the
    // backstop skip and the plasma-break draws read from the BO_σ > BO_ON
    // pair set (`scratch.excl12`) instead of the reported bonds.
    KernelConfig { name: "g19-bo-dyn", bo_dynamics: true, ..PRE_B },
    // Task 5.11 G16 `coul-dsf` candidate (Req 2.1, 22.1): `baseline` with the
    // softened 1/r³ Coulomb replaced by the damped shifted force (α = 0.25/Å,
    // R_c = 800 pm on the pair list) over the scene's fixed charges, with the
    // strict 1-2/1-3 exclusion of `g17-excl` (design D8, Component 8).
    KernelConfig { name: "coul-dsf", elec: COUL_DSF, excl_strict: true, ..PRE_B },
    // `coul-dsf` with R_c = min(∞, L_min/2) and an all-pairs minimum-image
    // loop (harpoon / T52), for N ≤ elec::DSF_LONG_MAX_ATOMS (128); above it
    // `set_config` rejects the preset and the kernel falls back to R_CUT.
    KernelConfig { name: "dsf-long", elec: DSF_LONG, excl_strict: true, ..PRE_B },
    // Task 5.12 G16 `coul-ewald` candidate (Req 22.1, 22.4): `baseline` with
    // the softened Coulomb replaced by Ewald summation (real-space erfc on the
    // pair list, reciprocal sum, self and background terms; `elec_ewald.rs`)
    // over the scene's fixed charges, with the strict 1-2/1-3 exclusion of
    // `g17-excl` (excluded pairs get the −erf(αr)/r correction). A box that
    // needs more than `kmax` k vectors per axis is rejected at scene load.
    KernelConfig { name: "coul-ewald", elec: COUL_EWALD, excl_strict: true, ..PRE_B },
    // Task 5.16 Charge_Model candidates (Req 2.1, 21.1): `baseline` with QEq
    // charges (Open Babel χ, J, R; one integer charge per BO_Graph fragment)
    // solved once per frame, and the Electrostatics_Solver kernel with
    // Gaussian shielding on every pair-list pair, bonded ones included (D8),
    // so `excl_strict` is not needed. `qeq-dsf-sub1` solves before every
    // substep's force evaluation (energy-conservation comparison).
    KernelConfig { name: "qeq-dsf", elec: COUL_DSF, charge_model: QEQ_FRAME, ..PRE_B },
    KernelConfig { name: "qeq-ewald", elec: COUL_EWALD, charge_model: QEQ_FRAME, ..PRE_B },
    KernelConfig { name: "qeq-dsf-sub1", elec: COUL_DSF, charge_model: QEQ_SUB1, ..PRE_B },
    // Task 5.33.1 Charge_Model candidates (Req 2.1, 21.1, design D6,
    // Component 9): `baseline` with split-charge equilibration (HSTF
    // parameters, Cordero-based Gaussian widths) on the covalent BO_Graph
    // edges (BO_σ > `bo_sqe_on`), solved once per frame, and the same
    // Electrostatics_Solver kernels as `qeq-*`. Scenes with an element or
    // load-time edge pair outside HSTF run the reference QEq model under
    // these presets (reported per scene). `sqe-dsf-sub1` solves before every
    // substep's force evaluation (energy-conservation comparison).
    KernelConfig { name: "sqe-dsf", elec: COUL_DSF, charge_model: SQE_FRAME, ..PRE_B },
    KernelConfig { name: "sqe-ewald", elec: COUL_EWALD, charge_model: SQE_FRAME, ..PRE_B },
    KernelConfig { name: "sqe-dsf-sub1", elec: COUL_DSF, charge_model: SQE_SUB1, ..PRE_B },
    // Task 5.34.1 Charge_Model candidates (Req 2.1, 21.1, 21.14–21.16, design
    // D6, Component 9 "EEQBC"): `baseline` with bond-capacitor charges
    // (multicharge eeqbc2025 parameters, every element covered, total charge
    // conserved), solved once per frame, and the same Electrostatics_Solver
    // kernels as `sqe-*` with the EEQBC Gaussian widths. Their physical
    // energy is the electrostatic energy of the EEQBC charges (open point E1).
    KernelConfig { name: "eeqbc-dsf", elec: COUL_DSF, charge_model: EEQBC_FRAME, ..PRE_B },
    KernelConfig { name: "eeqbc-ewald", elec: COUL_EWALD, charge_model: EEQBC_FRAME, ..PRE_B },
    // Task 5.27 G1 re-evaluation after G15 (Req 23.9): the `uff-geometric`
    // nonbonded set (UFF geometric-mean LJ, 0.5·r0 backstop) on `g15-lj`
    // (`baseline` with the LJ force sign fixed), instead of on the
    // `baseline-pre-wf3` base of the original `uff-geometric` trial.
    KernelConfig { name: "uff-geometric-g15", nb_set: NbSet::UffGeometric, backstop: Backstop::R0Half, lj_sign_fix: true, ..PRE_B },
    // Task 5.27 Phase B combined candidate (design Component 9): the accepted
    // Charge_Model (`sqe-dsf`; `eeqbc-dsf` exceeds the T48 budget) with the
    // DSF α chosen by the DSF − Ewald energy-error sweep
    // (`tests/dsf_alpha_sweep.rs`, `POLAR_DSF`). None of `g15-lj`,
    // `g17-excl`, `g18-cells`, `g19-bo-dyn` was accepted at the fold (T5
    // fails, or no Realism_Gain), so none is part of it.
    KernelConfig { name: "polar-1", elec: POLAR_DSF, charge_model: SQE_FRAME, ..PRE_B },
    // `baseline` before the task 5.27 `coul-dsf` fold; base of the
    // realism-expansion trials above.
    PRE_B,
    // Task 5.30 B-LEPS candidate (G38, G44; Req 2.1, 11.2): the current
    // `baseline` (after the 5.27 fold) with the smooth LEPS gate and the
    // smooth 1-2/1-3 exclusion of the pair-list LJ and Coulomb terms
    // (`leps.rs`), so the force is −∇PE across BO_ON. `pair_overrides` is
    // spelled out for `scripts/validate/fidelityTable.js` (as `BASELINE`).
    // Fold decision: keep-baseline (docs/fidelity/leps-smooth-20261128.md):
    // T5, T9 fail and T29 drops to 0/6 because the knallgas, H₂ + F₂ and
    // H₂ + Cl₂ chemistry of `baseline` rests on the entrance-channel
    // attraction of the old 3D-LEPS block, which this preset removes.
    // Built on `baseline-pre-hb` (the `baseline` it was evaluated with).
    KernelConfig { name: "leps-smooth", leps_smooth: LEPS_SMOOTH_SCALE, pair_overrides: WF3_PAIRS, ..PRE_HB },
    // Task 5.31 B-HB candidate (G39, G40; Req 2.1): `baseline-pre-hb` (the
    // `baseline` after the 5.27 fold) with intermolecular H···O contacts
    // (different BO_Graph fragments) damped out of the overcoordination sum
    // (`pair::hb_damp`, lower edge `HB_INTERMOL_LO`), so the saturated donor
    // H and acceptor O no longer pay ko·Δ²/(Δ + δ) for a hydrogen bond.
    // `pair_overrides` spelled out for `scripts/validate/fidelityTable.js`.
    // Folded into `baseline` in task 5.31 (docs/fidelity/hb-20261128.md), so
    // it equals `baseline` except the name.
    KernelConfig { name: "hb-intermol", hb_intermol: Some(HB_INTERMOL_LO), pair_overrides: WF3_PAIRS, ..PRE_HB },
    // `hb-intermol` with the G15 LJ sign fix of `g15-lj` (not folded), so
    // the O···O LJ core repels (task 5.31 runs "after g15-lj"). Accepted
    // (0.0821 → 0.0538, docs/fidelity/hb-hb-intermol-lj-20261128.md) but not
    // folded: `hb-intermol` scores lower and the LJ sign is item G15.
    KernelConfig { name: "hb-intermol-lj", hb_intermol: Some(HB_INTERMOL_LO), lj_sign_fix: true,
                   pair_overrides: WF3_PAIRS, ..PRE_HB },
    // `baseline` before the task 5.31 `hb-intermol` fold; base of
    // `leps-smooth`, `hb-intermol` and `hb-intermol-lj`.
    PRE_HB,
    // Task 5.32 B-VAL candidate (G41, G42, G43, G45; Req 2.1): the current
    // `baseline` (after the 5.31 fold) with BO_π in the overcoordination sum
    // (`valence_pi`), angle terms generated for BO_Graph fragments formed
    // during a run (`gen_angles`), the UFF N_3 θ₀ for N centres (`theta0`)
    // and the bond-order-dependent N–N well (`nn_triple`). `pair_overrides`
    // spelled out for `scripts/validate/fidelityTable.js` (see `PRE_HB`).
    // Folded into `baseline` in task 5.32 (docs/fidelity/val-20261129.md),
    // so it equals `baseline` except the name.
    VAL_PI,
    // `baseline` before the task 5.32 `val-pi` fold; base of `val-pi`.
    PRE_VAL,
    // Task 5.37 candidate (G39): the current `baseline` (after the 5.32
    // fold) with the B + B_π < 1e-4 overcoordination force kept only for
    // the damped intermolecular H–O pairs (`hb_scoped`), so scenes with no
    // such pair get the pre-5.31 skip back. `pair_overrides` spelled out for
    // `scripts/validate/fidelityTable.js` (see `PRE_HB`).
    // Fold decision: keep-baseline (docs/fidelity/hb-20261129.md, Fidelity_Score
    // 0.0488 → 0.0501, Baseline_Tests 11/11, no budget exceeded).
    HB_SCOPED,
    // Task 5.35 B-LEPS2 candidate (G38): the current `baseline` with the old
    // 3D-LEPS block replaced by the conservative entrance channel of
    // `leps_cons.rs` (force = −∇E, no PE step, `LEPS_CONS_K`). `pair_overrides`
    // spelled out for `scripts/validate/fidelityTable.js` (see `PRE_HB`).
    LEPS_CONS,
];
/// `leps-cons` (task 5.35): see the `PRESETS` entry.
const LEPS_CONS: KernelConfig = KernelConfig { name: "leps-cons", leps_block: LepsBlock::Cons { table: LEPS_CONS_K },
                                               pair_overrides: WF3_PAIRS, ..BASELINE };
/// `leps-cons` K table (element A, B, C, K in kJ/mol; `leps_cons::cons`),
/// each K fitted alone with `qas_sim --path-profile <rx> --leps-cons
/// A-B-C=K` (task 5.35 sweep, `.check/t535/sweep/`) to the classical barrier
/// of its reaction; the full table moves no other profile (`oh_h2o2`,
/// `ho2_oh` and `o_h2` keep their `baseline` values, the bare O gate is 0):
///
/// | Triple  | Reaction  | `baseline` | K    | `leps-cons` | Reference |
/// |---------|-----------|------------|------|-------------|-----------|
/// | O–H–H   | oh_h2     | 28.00      | −25  | 20.45       | 20.50 (HTBH38/08) |
/// | H–H–H   | h_h2      | 17.19      | +64  | 39.96       | 40.17 |
/// | Cl–H–H  | cl_h2     | 81.12      | −112 | 32.95       | 32.89 (HTBH38/08) |
/// | H–Cl–Cl | h_cl2     | 39.49      | −102 | 7.09        | 7.11 (E_a) |
/// | F–H–H   | f_h2      | 19.50      | −62  | 5.91        | 5.94 (HTBH38/08 row 17) |
/// | H–F–F   | h_f2      | 27.23      | −94  | 9.49        | 9.50 (NHTBH38/08 row 9) |
const LEPS_CONS_K: &[(usize, usize, usize, f64)] = &[
    (3, 0, 0, -25.0), (0, 0, 0, 64.0), (9, 0, 0, -112.0), (0, 9, 9, -102.0), (4, 0, 0, -62.0), (0, 4, 4, -94.0),
];
/// `hb-scoped` (task 5.37): see the `PRESETS` entry.
const HB_SCOPED: KernelConfig = KernelConfig { name: "hb-scoped", hb_scoped: true, pair_overrides: WF3_PAIRS, ..BASELINE };
/// `val-pi` (task 5.32): see the `PRESETS` entry. Built on `baseline-pre-val`
/// (the `baseline` it was evaluated with).
const VAL_PI: KernelConfig = KernelConfig { name: "val-pi", valence_pi: true, gen_angles: true, theta0: VAL_THETA0,
                                            nn_triple: NN_TRIPLE, pair_overrides: WF3_PAIRS, ..PRE_VAL };
/// `val-pi` per-element θ₀ (G45): N 106.7°, the UFF N_3 (sp³ N) natural
/// angle (Rappé et al., J. Am. Chem. Soc. 114, 10024 (1992), Table 1, as
/// tabulated in the RDKit/Open Babel `UFF.prm`, `param N_3 … 106.7`). O keeps
/// its `uff_angle` 104.5° (UFF O_3 104.51°); C stays at 109.5° (C_3 109.47°).
pub const VAL_THETA0: &[(usize, f64)] = &[(2, 106.7)];
/// `val-pi` N≡N row (G43): D_e 955.33 kJ/mol = D_0(N₂) 941.224 (ATcT 0 K,
/// 2·ΔfH0(N) = 2·470.612, the `n2_h2` seed) + ω_e/2 (2358.57 cm⁻¹, harmonic
/// ZPE 14.107 kJ/mol, the `bond.H-H.D` convention); r_e 109.768 pm and ω_e
/// 2358.57 cm⁻¹ of N₂ X ¹Σg⁺ (Huber & Herzberg 1979 via the NIST Chemistry
/// WebBook, `bond.N-N-triple.*`); α = ω_e·√(μ/2D_e) = 2.6898/Å with μ =
/// 14.007/2 u (the kernel masses); free-valence window w = 0.5 (as `OO_SINGLE`).
pub const NN_TRIPLE: (f64, f64, f64, f64) = (955.33, 109.768, 2.6898, 0.5);
/// `hb-intermol` lower edge `lo` of the damping window (σ bond order):
/// an intermolecular H···O contact counts g(B) = w((B − lo)/(BO_ON − lo))·B
/// in Δ. lo → −∞ is `baseline-pre-hb` (w → 1); lo = 0 drops contacts below B ≈ 0.03.
/// Task 5.31 sweep (`tests/diag_g36.rs::hb_lo_sweep`, rigid linear dimer, scene
/// charges; and T44 `--relax`, D_e = 2E(H₂O) − E(dimer)), reference D_e 20.88
/// kJ/mol at R_OO 291.2 pm:
///
/// | lo    | rigid D_e | rigid R_OO | T44 D_e | T44 R_OO |
/// |-------|-----------|------------|---------|----------|
/// | −∞ (`baseline-pre-hb`) | 13.52 | 305.5 | 17.49 | 263.1 |
/// | −0.10 | 16.04     | 293.0      |         |          |
/// | −0.05 | 18.74     | 287.5      | 21.35   | 273.7    |
/// | 0     | 23.96     | 281.5      | 26.45ᵃ  | 273.0ᵃ   |
/// | 0.08  | 39.04     | 271.5      |         |          |
///
/// ᵃ before the `bonded12` gate and the B < 1e-4 force change (the −0.05 row
/// is the final preset: T44 21.35 kJ/mol at 273.69 pm).
/// −0.05 puts the relaxed D_e in its band (T44; 22.03 under `hb-intermol-lj`)
/// with one fitted number; R_OO and the liquid metrics are then predictions.
pub const HB_INTERMOL_LO: f64 = -0.05;
/// `polar-1` solver: DSF with α = 0.0005 pm⁻¹ (0.05 Å⁻¹), R_c = 800 pm on the
/// pair list. α minimises the larger of the `water_liquid` and `nacl_crystal`
/// snapshot spreads of E_DSF − E_Ewald (0.082 kJ/mol per atom; 0.258 at the
/// `coul-dsf` default 0.0025; α = 0 … 0.0010 lie within 4 %), task 5.27.
const POLAR_DSF: Elec = Elec::Dsf { alpha_per_pm: 0.0005, rc_pm: 800.0 };
/// `eeqbc-*` Charge_Model: once per frame (interval N_SUB = 6), at most 200
/// projected-CG iterations for the charges and for the adjoint, residual
/// below 10⁻⁹ (e for the dimensionless charge system, eV/e for the adjoint);
/// capacitance cut at min(R_CUT, scene tail distance) with a 50 pm C² taper.
const EEQBC_FRAME: ChargeModel = ChargeModel::Eeqbc { interval: super::types::N_SUB as u8, max_iter: 200, tol_ev: 1e-9,
                                                      r_cap_pm: super::types::R_CUT, taper_pm: 50.0 };
/// SQE on-threshold: BO_σ above which a BO_Graph edge carries a split charge
/// (design Component 9 SQE edge rule). Above the H···O contacts: max BO_σ
/// 0.032 in `water_liquid` (300 frames, `baseline` and `sqe-dsf`), 0.150 at
/// the closest recorded point (O···O 262.5 pm) of the G39 linear-dimer scan;
/// below the forming O–H at the `oh_h2` Path_Profile transition state
/// (r_ab 152.2 pm, BO_σ 0.301). Distributions in docs/physics-electrostatics.md
/// (`tests/diag_sqe.rs::bo_sigma_distributions`).
pub const BO_SQE_ON: f64 = 0.20;
/// SQE bond weight reaches 1 at this BO_σ (design default 0.9).
pub const BO_SQE_FULL: f64 = 0.9;
/// `sqe-*` Charge_Model: once per frame (interval N_SUB = 6), at most 100 CG
/// iterations, ‖∂E/∂p‖_∞ < 10⁻⁹ eV (design Component 9).
const SQE_FRAME: ChargeModel = ChargeModel::Sqe { interval: super::types::N_SUB as u8, max_iter: 100, tol_ev: 1e-9,
                                                  bo_sqe_on: BO_SQE_ON, bo_full: BO_SQE_FULL };
/// `sqe-dsf-sub1`: `SQE_FRAME` solved before every substep.
const SQE_SUB1: ChargeModel = ChargeModel::Sqe { interval: 1, max_iter: 100, tol_ev: 1e-9,
                                                 bo_sqe_on: BO_SQE_ON, bo_full: BO_SQE_FULL };
/// `qeq-*` Charge_Model: once per frame (interval N_SUB = 6), at most 60 CG
/// iterations, ‖P r‖_∞ < 10⁻⁹ eV (design Component 9).
const QEQ_FRAME: ChargeModel = ChargeModel::Qeq { interval: super::types::N_SUB as u8, max_iter: 60, tol_ev: 1e-9 };
/// `qeq-dsf-sub1`: `QEQ_FRAME` solved before every substep.
const QEQ_SUB1: ChargeModel = ChargeModel::Qeq { interval: 1, max_iter: 60, tol_ev: 1e-9 };
/// `coul-dsf` solver: α = 0.0025 pm⁻¹ (0.25 Å⁻¹), R_c = 800 pm (design defaults).
const COUL_DSF: Elec = Elec::Dsf { alpha_per_pm: 0.0025, rc_pm: 800.0 };
/// `dsf-long` solver: `coul-dsf`'s α with no cutoff of its own, so R_c = L_min/2.
const DSF_LONG: Elec = Elec::Dsf { alpha_per_pm: 0.0025, rc_pm: f64::INFINITY };
/// `coul-ewald` solver: α = 0.0043 pm⁻¹ (erfc(α·800 pm) ≈ 10⁻⁶) and the
/// full `elec_ewald::KMAX_CAP` table bound (design defaults); boxes up to
/// 6400 pm per side fit (k_c from e^{−k²/4α²} = 10⁻⁶).
const COUL_EWALD: Elec = Elec::Ewald { alpha_per_pm: 0.0043, kmax: super::elec_ewald::KMAX_CAP as u16 };
const WATER_FIX_2: KernelConfig = KernelConfig { name: "water-fix-2", conservative_bo: true, morse_taper: true,
    overcoord_linear: true, oo_single: OO_SINGLE, hoh_bonus: (HOH_E_S, 2.0, super::manybody::HOH_COS0), ..PRE_WF3 };
/// `water-fix-3` H–O row: D_e = 487.09 kJ/mol (`bond.H-O.D`, D_e_mean, was
/// 459) and α = ω_ref/√(2De/μ) = 2.2520/Å so ω stays at 3832 cm⁻¹
/// (`bond.H-O.omega`; keeping α = 2.203 would give 3749). r0 = 96 pm unchanged.
const WF3_PAIRS: &[PairOverride] = &[po("H", "O", PairField::De, 487.09), po("H", "O", PairField::Alpha, 2.2520)];
/// `water-fix-3` H–O–H bonus. E_s = D_e(HO–H) − D_e(pair) = 526.3 − 487.1:
/// D_e(HO–H) = D0 492 (ATcT) + ZPE(H₂O) 56.4 − ZPE(OH) 22.1 kJ/mol, so the
/// first bond keeps its real depth (E_s = 61 on the deeper well made it 548
/// and lost T24 to H₃O). k₂ = 6 gives the bonus a bend constant
/// 2·E_s·k₂·sin²θ₀ = 441 kJ/mol/rad², near water's f_α ≈ 0.70 aJ/rad²
/// (420); k₂ = 2 at E_s = 39.2 gives 147.
const WF3_HOH: (f64, f64, f64) = (39.2, 6.0, super::manybody::HOH_COS0);
/// `oo-blend` O–O single bond: De = 213 kJ/mol (HO–OH D0), r0 and α of the
/// table O=O row (121 pm, 2.659/Å) so the BO_σ the overcoordination sum and the
/// reporter read stays the one the energy uses; switch window w = 0.5.
const OO_SINGLE: (f64, f64, f64, f64) = (213.0, 121.0, 2.659, 0.5);
/// `hoh-bonus` E_s: HO–H 499 vs O–H 428 kJ/mol (D0) less the 2·459 − 917 the
/// table already holds, rounded: water atomization 918 + 61 = 979 kJ/mol.
const HOH_E_S: f64 = 61.0;
/// `so-quench` switching: plateau p = 0.10 (`so_plateau_bo`) and the
/// Quench_Bond_Order q chosen by the task 3.18 sweep (see `SO_QUENCH_Q`).
const SO_QUENCH: SpinOrbit = SpinOrbit::Quench { plateau_bo: 0.10, quench_bo: SO_QUENCH_Q };
/// Quench_Bond_Order of `so-quench`. Task 3.18 sweep (`qas_sim --path-profile
/// <rx> --config so-quench --so-quench-bo q`, p = 0.10), S of the reactant
/// centre state at the barrier maximum (cl_h2 Cl atom / oh_h2 O OH / o_h2 O
/// atom) and the minimum S at r_AB ≥ 300 pm in the entrance channel:
///
/// | q    | cl_h2 S‡ | oh_h2 S‡ | o_h2 S‡ | entrance min S | barriers full (cl/oh/o) |
/// |------|----------|----------|---------|----------------|-------------------------|
/// | 0.25 | 0        | 0        | 0       | 1, 1, 1        | 83.42 / 28.81 / 44.86   |
/// | 0.30 | 0        | 0        | 0       | 1, 1, 1        | 83.42 / 28.81 / 44.86   |
/// | 0.40 | 0        | 0.209    | 0.034   | 1, 1, 1        | 83.42 / 28.64 / 44.83   |
/// | 0.50 | 0        | 0.499    | 0.274   | 1, 1, 1        | 83.42 / 28.40 / 44.60   |
///
/// 0.25 is the smallest q with S ≤ 0.01 at every T66 barrier and S ≥ 0.99 at
/// r ≥ 300 pm (the tapered BO_σ is 0 there). Every diatomic with a centre has
/// BO_σ = 1 at its pair-profile minimum (r_e ≤ r0), within p of its reference
/// state, and keeps its `baseline` well depth (`--pair-profile`, 0.5 pm grid,
/// |Δ| ≤ 2e-6 kJ/mol = print rounding).
const SO_QUENCH_Q: f64 = 0.25;
/// `leps-smooth` LEPS scale λ (E = λ·W·ΔV, `leps.rs`), chosen by the task
/// 5.30 Path_Profile sweep (`qas_sim --path-profile <rx> --config
/// leps-smooth --leps-scale λ`, `.check/t530/sweep/`): barriers in kJ/mol and
/// the mean relative error of the three `leps` metrics (oh_h2 20.50, h_h2
/// 40.17, o_h2 53.85). λ = 1 gives 175 / 180 / 196: the tapered Morse well is
/// narrow, so the full LEPS exchange term is far too repulsive on top of the
/// overcoordination barrier.
///
/// | λ    | oh_h2 | h_h2  | o_h2  | cl_h2 | mean error |
/// |------|-------|-------|-------|-------|------------|
/// | 0 (`baseline`) | 28.00 | 17.19 | 44.16 | 81.12 | 0.3726 |
/// | 0.02 | 30.53 | 21.29 | 47.18 | 84.68 | 0.3610 |
/// | 0.03 | 31.38 | 23.41 | 49.42 | 86.07 | 0.3434 |
/// | 0.04 | 33.19 | 25.45 | 50.54 | 88.25 | 0.3490 |
/// | 0.05 | 34.11 | 27.43 | 52.82 | 89.67 | 0.3334 |
/// | 0.06 | 35.98 | 29.37 | 54.13 | 91.49 | 0.3431 |
/// | 0.10 | 41.34 | 36.77 | 62.07 | 98.22 | 0.4180 |
///
/// Every λ > 0 raises oh_h2 (the term is ≥ 0), so none passes T27.
pub const LEPS_SMOOTH_SCALE: f64 = 0.05;
/// cos 110°.
const COS_110: f64 = -0.342_020_143_325_668_7;

/// The default configuration (`baseline`).
pub const DEFAULT_CONFIG: &KernelConfig = &PRESETS[0];

/// Look up a preset by exact name.
pub fn find_config(name: &str) -> Option<&'static KernelConfig> {
    PRESETS.iter().find(|c| c.name == name)
}

/// Preset names, comma-separated, for error messages.
pub fn config_names() -> String {
    PRESETS.iter().map(|c| c.name).collect::<Vec<_>>().join(", ")
}

/// Error message for an unknown preset name.
pub fn unknown_config_msg(name: &str) -> String {
    format!("unknown config '{name}'; valid configs: {}", config_names())
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_presets_and_rejects_unknown() {
        assert_eq!(find_config("baseline").map(|c| c.name), Some("baseline"));
        assert_eq!(find_config("legacy-40a8639").map(|c| c.name), Some("legacy-40a8639"));
        assert!(find_config("nope").is_none());
        assert!(find_config("").is_none());
        assert_eq!(DEFAULT_CONFIG.name, "baseline");
    }

    #[test]
    fn legacy_differs_from_baseline_only_in_name_reporter_and_folded_fixes() {
        let b = *find_config("baseline-pre-wf3").unwrap();
        let l = *find_config("legacy-40a8639").unwrap();
        assert_eq!(KernelConfig { name: b.name, report_on: b.report_on, report_off: b.report_off,
                                  lj_smooth: b.lj_smooth, pair_overrides: b.pair_overrides, ..l }, b);
        assert!(b.pair_overrides.is_empty() && l.pair_overrides.len() == 13);
        assert_eq!((b.report_on, b.report_off), (0.55, 0.25));
        assert_eq!((l.report_on, l.report_off), (0.40, 0.10));
        assert!(b.lj_smooth && !l.lj_smooth);
        assert!(!b.overcoord_inner && b.backstop == Backstop::SigmaFrac0325);
    }

    #[test]
    fn baseline_pre_b_is_water_fix_3_after_fold() {
        // The 24.8 fold, now kept as `baseline-pre-b` (the 5.27 fold builds
        // `baseline` on it, `baseline_is_coul_dsf_folded_into_baseline_pre_b`).
        let b = *find_config("baseline-pre-b").unwrap();
        let w3 = *find_config("water-fix-3").unwrap();
        assert_eq!(KernelConfig { name: b.name, ..w3 }, b);
        assert!(b.conservative_bo && b.morse_taper && b.overcoord_linear && !b.valence_pi);
        assert_eq!(b.pair_overrides, WF3_PAIRS);
        // Only the water-fix-3 fields differ from the pre-fold baseline.
        let p = *find_config("baseline-pre-wf3").unwrap();
        assert_eq!(KernelConfig { name: b.name, conservative_bo: b.conservative_bo, morse_taper: b.morse_taper,
                                  overcoord_linear: b.overcoord_linear, oo_single: b.oo_single,
                                  hoh_bonus: b.hoh_bonus, pair_overrides: b.pair_overrides, ..p }, b);
        // The frozen golden reference does not follow the fold.
        let l = *find_config("legacy-40a8639").unwrap();
        assert!(!l.conservative_bo && !l.morse_taper && !l.overcoord_linear);
        assert_eq!((l.oo_single.0, l.hoh_bonus.0), (0.0, 0.0));
    }

    #[test]
    fn report_trial_preset_matches_baseline() {
        let b = *find_config("baseline-pre-wf3").unwrap();
        let t = *find_config("report-055-025").unwrap();
        assert_eq!(KernelConfig { name: b.name, ..t }, b);
    }

    #[test]
    fn lj_smooth_preset_matches_baseline_after_fold() {
        let b = *find_config("baseline-pre-wf3").unwrap();
        let t = *find_config("lj-smooth").unwrap();
        assert!(t.lj_smooth && b.lj_smooth);
        assert_eq!(KernelConfig { name: b.name, ..t }, b);
    }

    #[test]
    fn uff_preset_differs_from_baseline_in_nb_set_and_backstop() {
        let b = *find_config("baseline-pre-wf3").unwrap();
        let t = *find_config("uff-geometric").unwrap();
        assert_eq!(t.nb_set, NbSet::UffGeometric);
        assert_eq!(t.backstop, Backstop::R0Half);
        assert_eq!(KernelConfig { name: b.name, nb_set: b.nb_set, backstop: b.backstop, ..t }, b);
    }
    #[test]
    fn backstop_preset_differs_from_baseline_only_in_rule() {
        let b = *find_config("baseline-pre-wf3").unwrap();
        let t = *find_config("backstop-r0half").unwrap();
        assert_eq!(b.backstop, Backstop::SigmaFrac0325);
        assert_eq!(t.backstop, Backstop::R0Half);
        assert_eq!(KernelConfig { name: b.name, backstop: b.backstop, ..t }, b);
    }

    #[test]
    fn conservative_bo_preset_differs_from_baseline_only_in_flag() {
        let b = *find_config("baseline-pre-wf3").unwrap();
        let t = *find_config("conservative-bo").unwrap();
        assert!(t.conservative_bo && !b.conservative_bo);
        assert_eq!(KernelConfig { name: b.name, conservative_bo: false, ..t }, b);
    }

    #[test]
    fn morse_taper_preset_is_conservative_plus_taper_and_off_by_default() {
        let b = *find_config("baseline-pre-wf3").unwrap();
        let l = *find_config("legacy-40a8639").unwrap();
        let t = *find_config("morse-taper").unwrap();
        assert!(!b.morse_taper && !l.morse_taper);
        assert!(t.morse_taper && t.conservative_bo);
        assert_eq!(KernelConfig { name: b.name, conservative_bo: false, morse_taper: false, ..t }, b);
    }

    #[test]
    fn t24_fix_presets_differ_from_baseline_only_in_their_flags() {
        let b = *find_config("baseline-pre-wf3").unwrap();
        assert!(!b.valence_pi && !find_config("legacy-40a8639").unwrap().valence_pi);
        let v = *find_config("valence-pi").unwrap();
        assert_eq!(KernelConfig { name: b.name, valence_pi: false, ..v }, b);
        let o = *find_config("overcoord-linear").unwrap();
        assert!(!b.overcoord_linear);
        assert_eq!(KernelConfig { name: b.name, overcoord_linear: false, ..o }, b);
        for (name, oc, ol, vp) in [("taper-overcoord", true, false, false), ("taper-valence-pi", false, false, true),
                                   ("taper-oc-linear", false, true, false), ("water-fix", false, true, true)] {
            let t = *find_config(name).unwrap();
            assert!(t.morse_taper && t.conservative_bo, "{name}");
            assert_eq!(t.taper, (crate::physics::pair::TAPER_START_FRAC, crate::physics::pair::TAPER_END_FRAC));
            assert_eq!((t.overcoord_inner, t.overcoord_linear, t.valence_pi), (oc, ol, vp), "{name}");
            let reset = KernelConfig { name: b.name, conservative_bo: false, morse_taper: false,
                                       overcoord_inner: false, overcoord_linear: false, valence_pi: false, ..t };
            assert_eq!(reset, b, "{name}");
        }
    }

    #[test]
    fn water_fix_2_presets_add_only_their_terms() {
        for name in ["baseline-pre-wf3", "legacy-40a8639"] {
            let c = *find_config(name).unwrap();
            assert_eq!((c.oo_single.0, c.hoh_bonus.0, c.taper_hh), (0.0, 0.0, (0.0, 0.0)), "{name}");
            assert_eq!((c.over_lin_delta, c.over_lin_delta_h), (crate::physics::pair::OVER_LIN_DELTA, crate::physics::pair::OVER_LIN_DELTA));
        }
        let t = *find_config("taper-oc-linear").unwrap();
        let w = *find_config("water-fix-2").unwrap();
        assert!(w.oo_single.0 > 0.0 && w.hoh_bonus.0 > 0.0 && !w.valence_pi);
        assert_eq!(KernelConfig { name: t.name, oo_single: t.oo_single, hoh_bonus: t.hoh_bonus, ..w }, t);
        let w3 = *find_config("water-fix-2-t3").unwrap();
        assert_eq!(w3.oo_single, w.oo_single);
        assert_eq!(KernelConfig { name: w.name, over_lin_delta_h: w.over_lin_delta_h, taper_hh: w.taper_hh,
                                  hoh_bonus: w.hoh_bonus, ..w3 }, w);
    }

    #[test]
    fn water_fix_3_is_water_fix_2_plus_h_o_overrides() {
        let w2 = *find_config("water-fix-2").unwrap();
        let w3 = *find_config("water-fix-3").unwrap();
        assert!(w2.pair_overrides.is_empty());
        assert_eq!(KernelConfig { name: w2.name, pair_overrides: w2.pair_overrides, hoh_bonus: w2.hoh_bonus, ..w3 }, w2);
        assert_eq!(w3.hoh_bonus, (39.2, 6.0, crate::physics::manybody::HOH_COS0));
        assert_eq!(w3.pair_overrides, &[po("H", "O", PairField::De, 487.09), po("H", "O", PairField::Alpha, 2.2520)]);
        assert!(w3.pair_overrides.iter().all(|o| override_index(o).is_some()));
    }

    #[test]
    fn noble_wall_preset_differs_from_baseline_only_in_flag() {
        let b = *find_config("baseline-pre-wf3").unwrap();
        let t = *find_config("noble-wall").unwrap();
        assert!(t.noble_wall && !b.noble_wall);
        assert_eq!(KernelConfig { name: b.name, noble_wall: false, ..t }, b);
    }

    #[test]
    fn bond_table_presets_differ_from_baseline_only_in_overrides() {
        let b = *find_config("baseline-pre-wf3").unwrap();
        assert!(b.pair_overrides.is_empty());
        let bt: Vec<_> = PRESETS.iter().filter(|c| c.name.starts_with("bt-")).collect();
        assert_eq!(bt.len(), 12);
        for c in bt {
            assert!(!c.pair_overrides.is_empty(), "{}", c.name);
            assert!(c.pair_overrides.iter().all(|o| override_index(o).is_some()), "{}", c.name);
            assert_eq!(KernelConfig { name: b.name, pair_overrides: b.pair_overrides, ..*c }, b);
        }
    }
    #[test]
    fn override_index_is_order_free() {
        let x = override_index(&po("Cl", "Na", PairField::R0, 0.0)).unwrap();
        assert_eq!(x, override_index(&po("Na", "Cl", PairField::R0, 0.0)).unwrap());
        // Na = 5, Cl = 9 in EL_SYMS.
        assert_eq!(x, (5 * crate::physics::N_ELEMENTS + 9) * 7 + 1);
        assert!(override_index(&po("Xx", "H", PairField::De, 0.0)).is_none());
    }
    #[test]
    fn sato_lookup_reads_sato_o_for_oxygen_only() {
        // Every existing preset keeps the pre-`leps-oh` O literal.
        for c in PRESETS.iter().filter(|c| c.name != "leps-oh") {
            assert_eq!(c.sato_o, SATO_O_LEGACY, "{}", c.name);
            assert_eq!(sato(c, 3), (0.18, 0.25, -0.2505), "{}", c.name);
        }
        let t = KernelConfig { sato_o: (0.3, 0.5, -0.1), ..*DEFAULT_CONFIG };
        assert_eq!(sato(&t, 3), (0.3, 0.5, -0.1));
        // H, C, N, F and the unparameterised elements do not follow sato_o.
        for el in [0, 1, 2, 4, 5, 9, 15] { assert_eq!(sato(&t, el), sato(DEFAULT_CONFIG, el), "el {el}"); }
        assert_eq!(sato(&t, 0), (0.15, 0.08, -1.0));
        assert_eq!(sato(&t, 9).0, 0.0);
        // `leps-oh` is built on `baseline` and differs only in name and sato_o.
        let l = *find_config("leps-oh").unwrap();
        assert_eq!(KernelConfig { name: "baseline-pre-b", sato_o: SATO_O_LEGACY, ..l }, PRE_B);
        assert_eq!(sato(&l, 3), l.sato_o);
    }
    #[test]
    fn g36_diag_presets_switch_off_one_water_fix_3_component() {
        let b = *find_config("baseline-pre-b").unwrap();
        let p = *find_config("baseline-pre-wf3").unwrap();
        let get = |n: &str| *find_config(n).unwrap();
        let t = get("diag-g36-no-taper");
        assert!(!t.morse_taper && t.conservative_bo);
        assert_eq!(KernelConfig { name: b.name, morse_taper: true, ..t }, b);
        let c = get("diag-g36-no-cons");
        assert_eq!(KernelConfig { name: b.name, morse_taper: true, conservative_bo: true, ..c }, b);
        let o = get("diag-g36-no-oclin");
        assert_eq!(KernelConfig { name: b.name, overcoord_linear: true, ..o }, b);
        let ob = get("diag-g36-no-ooblend");
        assert_eq!(ob.oo_single, p.oo_single);
        assert_eq!(KernelConfig { name: b.name, oo_single: b.oo_single, ..ob }, b);
        let h = get("diag-g36-no-hoh");
        assert_eq!(h.hoh_bonus.0, 0.0);
        assert_eq!(KernelConfig { name: b.name, hoh_bonus: b.hoh_bonus, ..h }, b);
        let d = get("diag-g36-no-hode");
        assert!(d.pair_overrides.is_empty());
        assert_eq!(KernelConfig { name: b.name, pair_overrides: b.pair_overrides, ..d }, b);
    }
    #[test]
    fn baseline_is_coul_dsf_folded_into_baseline_pre_b() {
        // Task 5.27 fold: `baseline` = `coul-dsf` except the name, and the
        // pre-fold `baseline` stays selectable as `baseline-pre-b`.
        // That `baseline` is `baseline-pre-hb` since the task 5.31 fold.
        let c = *find_config("coul-dsf").unwrap();
        assert_eq!(KernelConfig { name: "baseline-pre-hb", ..c }, PRE_HB);
        assert_eq!(find_config("baseline-pre-b").copied(), Some(PRE_B));
        assert_eq!(KernelConfig { name: "baseline-pre-b", elec: Elec::Legacy, excl_strict: false, ..PRE_HB }, PRE_B);
        // `baseline-pre-b` is `water-fix-3` except the name (the 24.8 fold).
        assert_eq!(KernelConfig { name: "baseline-pre-b", ..*find_config("water-fix-3").unwrap() }, PRE_B);
    }
    #[test]
    fn preset_names_are_unique_and_listed() {
        for (i, a) in PRESETS.iter().enumerate() {
            assert!(PRESETS[i + 1..].iter().all(|b| b.name != a.name), "duplicate {}", a.name);
        }
        let msg = unknown_config_msg("x");
        assert!(msg.contains("baseline") && msg.contains("legacy-40a8639"));
    }
    #[test]
    fn so_quench_is_baseline_plus_spin_orbit_only() {
        for c in PRESETS.iter().filter(|c| c.name != "so-quench") {
            assert_eq!(c.spin_orbit, SpinOrbit::None, "{}", c.name);
        }
        let t = *find_config("so-quench").unwrap();
        assert_eq!(t.spin_orbit, SpinOrbit::Quench { plateau_bo: 0.10, quench_bo: 0.25 });
        assert_eq!(KernelConfig { name: "baseline-pre-b", spin_orbit: SpinOrbit::None, ..t }, PRE_B);
    }
    #[test]
    fn g15_lj_is_baseline_plus_lj_sign_fix_only() {
        for c in PRESETS.iter().filter(|c| !["g15-lj", "uff-geometric-g15", "hb-intermol-lj"].contains(&c.name)) {
            assert!(!c.lj_sign_fix, "{}", c.name);
        }
        let t = *find_config("g15-lj").unwrap();
        assert!(t.lj_sign_fix);
        assert_eq!(KernelConfig { name: "baseline-pre-b", lj_sign_fix: false, ..t }, PRE_B);
    }
    #[test]
    fn uff_geometric_g15_is_g15_lj_plus_the_uff_geometric_set_only() {
        let u = *find_config("uff-geometric").unwrap();
        let t = *find_config("uff-geometric-g15").unwrap();
        assert_eq!((t.nb_set, t.backstop), (u.nb_set, u.backstop));
        assert_eq!(KernelConfig { name: "g15-lj", nb_set: NbSet::LegacyLB, backstop: Backstop::SigmaFrac0325, ..t },
                   *find_config("g15-lj").unwrap());
    }
    #[test]
    fn g17_excl_is_baseline_plus_excl_strict_only() {
        for c in PRESETS.iter().filter(|c| !["g17-excl", "coul-dsf", "dsf-long", "coul-ewald", "baseline", "leps-smooth", "hb-intermol", "hb-intermol-lj", "baseline-pre-hb", "val-pi", "baseline-pre-val", "hb-scoped", "leps-cons"].contains(&c.name)) {
            assert!(!c.excl_strict, "{}", c.name);
        }
        let t = *find_config("g17-excl").unwrap();
        assert!(t.excl_strict);
        assert_eq!(KernelConfig { name: "baseline-pre-b", excl_strict: false, ..t }, PRE_B);
    }
    #[test]
    fn g18_cells_is_baseline_plus_cells_uniform_only() {
        for c in PRESETS.iter().filter(|c| c.name != "g18-cells") {
            assert!(!c.cells_uniform, "{}", c.name);
        }
        let t = *find_config("g18-cells").unwrap();
        assert!(t.cells_uniform);
        assert_eq!(KernelConfig { name: "baseline-pre-b", cells_uniform: false, ..t }, PRE_B);
    }
    #[test]
    fn g19_bo_dyn_is_baseline_plus_bo_dynamics_only() {
        for c in PRESETS.iter().filter(|c| c.name != "g19-bo-dyn") {
            assert!(!c.bo_dynamics, "{}", c.name);
        }
        let t = *find_config("g19-bo-dyn").unwrap();
        assert!(t.bo_dynamics);
        assert_eq!(KernelConfig { name: "baseline-pre-b", bo_dynamics: false, ..t }, PRE_B);
    }
    #[test]
    fn coul_dsf_presets_are_baseline_plus_elec_and_strict_exclusion_only() {
        for c in PRESETS.iter().filter(|c| !["coul-dsf", "dsf-long", "coul-ewald", "qeq-dsf", "qeq-ewald", "qeq-dsf-sub1",
                                              "sqe-dsf", "sqe-ewald", "sqe-dsf-sub1", "eeqbc-dsf", "eeqbc-ewald",
                                              "polar-1", "baseline", "leps-smooth", "hb-intermol", "hb-intermol-lj",
                                              "baseline-pre-hb", "val-pi", "baseline-pre-val", "hb-scoped", "leps-cons"].contains(&c.name)) {
            assert_eq!(c.elec, Elec::Legacy, "{}", c.name);
        }
        // Ewald (task 5.12) is selected by `coul-ewald`, `qeq-ewald`, `sqe-ewald` and `eeqbc-ewald` only.
        let ewald: Vec<_> = PRESETS.iter().filter(|c| matches!(c.elec, Elec::Ewald { .. })).map(|c| c.name).collect();
        assert_eq!(ewald, ["coul-ewald", "qeq-ewald", "sqe-ewald", "eeqbc-ewald"]);
        let t = *find_config("coul-dsf").unwrap();
        assert_eq!(t.elec, Elec::Dsf { alpha_per_pm: 0.0025, rc_pm: 800.0 });
        assert!(t.excl_strict && !t.elec.is_long());
        assert_eq!(KernelConfig { name: "baseline-pre-b", elec: Elec::Legacy, excl_strict: false, ..t }, PRE_B);
        let l = *find_config("dsf-long").unwrap();
        assert_eq!(l.elec, Elec::Dsf { alpha_per_pm: 0.0025, rc_pm: f64::INFINITY });
        assert!(l.excl_strict && l.elec.is_long());
        assert_eq!(KernelConfig { name: "baseline-pre-b", elec: Elec::Legacy, excl_strict: false, ..l }, PRE_B);
        assert_eq!(find_config("legacy-40a8639").unwrap().elec, Elec::Legacy);
    }
    #[test]
    fn coul_ewald_is_baseline_plus_elec_and_strict_exclusion_only() {
        let t = *find_config("coul-ewald").unwrap();
        assert_eq!(t.elec, Elec::Ewald { alpha_per_pm: 0.0043, kmax: 32 });
        assert!(32 <= super::super::elec_ewald::KMAX_CAP);
        assert!(t.excl_strict && !t.elec.is_long());
        assert_eq!(KernelConfig { name: "baseline-pre-b", elec: Elec::Legacy, excl_strict: false, ..t }, PRE_B);
    }
    #[test]
    fn qeq_presets_are_baseline_plus_elec_and_charge_model_only() {
        let qeq: Vec<_> = PRESETS.iter().filter(|c| matches!(c.charge_model, ChargeModel::Qeq { .. })).map(|c| c.name).collect();
        assert_eq!(qeq, ["qeq-dsf", "qeq-ewald", "qeq-dsf-sub1"]);
        let frame = ChargeModel::Qeq { interval: 6, max_iter: 60, tol_ev: 1e-9 };
        for (name, elec, cm) in [
            ("qeq-dsf", Elec::Dsf { alpha_per_pm: 0.0025, rc_pm: 800.0 }, frame),
            ("qeq-ewald", Elec::Ewald { alpha_per_pm: 0.0043, kmax: 32 }, frame),
            ("qeq-dsf-sub1", Elec::Dsf { alpha_per_pm: 0.0025, rc_pm: 800.0 },
             ChargeModel::Qeq { interval: 1, max_iter: 60, tol_ev: 1e-9 }),
        ] {
            let t = *find_config(name).unwrap();
            assert_eq!((t.elec, t.charge_model), (elec, cm), "{name}");
            // The QEq matrix uses the pair list only, so no all-pairs DSF.
            assert!(t.elec != Elec::Legacy && !t.elec.is_long(), "{name}");
            assert_eq!(KernelConfig { name: "baseline-pre-b", elec: Elec::Legacy, charge_model: ChargeModel::None, ..t },
                       PRE_B, "{name}");
        }
        assert_eq!(find_config("legacy-40a8639").unwrap().charge_model, ChargeModel::None);
    }
    #[test]
    fn sqe_presets_are_baseline_plus_elec_and_charge_model_only() {
        // Each `sqe-*` preset differs from `baseline` only in `elec` and
        // `charge_model`, with its solver settings fixed (Req 21.6).
        let sqe: Vec<_> = PRESETS.iter().filter(|c| matches!(c.charge_model, ChargeModel::Sqe { .. })).map(|c| c.name).collect();
        assert_eq!(sqe, ["sqe-dsf", "sqe-ewald", "sqe-dsf-sub1", "polar-1"]);
        let cm = |interval| ChargeModel::Sqe { interval, max_iter: 100, tol_ev: 1e-9, bo_sqe_on: 0.20, bo_full: 0.9 };
        for (name, elec, model) in [
            ("sqe-dsf", Elec::Dsf { alpha_per_pm: 0.0025, rc_pm: 800.0 }, cm(6)),
            ("sqe-ewald", Elec::Ewald { alpha_per_pm: 0.0043, kmax: 32 }, cm(6)),
            ("sqe-dsf-sub1", Elec::Dsf { alpha_per_pm: 0.0025, rc_pm: 800.0 }, cm(1)),
        ] {
            let t = *find_config(name).unwrap();
            assert_eq!((t.elec, t.charge_model), (elec, model), "{name}");
            assert!(!t.elec.is_long(), "{name}");
            assert_eq!(KernelConfig { name: "baseline-pre-b", elec: Elec::Legacy, charge_model: ChargeModel::None, ..t },
                       PRE_B, "{name}");
        }
        // The reference presets are unchanged and every other preset has no
        // Charge_Model.
        for c in PRESETS.iter().filter(|c| !c.name.starts_with("qeq-") && !c.name.starts_with("sqe-")
                                           && !c.name.starts_with("eeqbc-") && c.name != "polar-1") {
            assert_eq!(c.charge_model, ChargeModel::None, "{}", c.name);
        }
    }
    #[test]
    fn polar_1_is_sqe_dsf_with_the_swept_dsf_alpha_only() {
        let s = *find_config("sqe-dsf").unwrap();
        let p = *find_config("polar-1").unwrap();
        assert_eq!(p.elec, Elec::Dsf { alpha_per_pm: 0.0005, rc_pm: 800.0 });
        assert_eq!(KernelConfig { name: "sqe-dsf", elec: s.elec, ..p }, s);
    }
    #[test]
    fn eeqbc_presets_are_baseline_plus_elec_and_charge_model_only() {
        // Task 5.34.1: each `eeqbc-*` preset differs from `baseline` only in
        // `elec` (the `sqe-*` DSF / Ewald defaults) and `charge_model`, with
        // its solver settings and capacitance cutoff fixed (Req 21.6, 21.16).
        let eeqbc: Vec<_> = PRESETS.iter().filter(|c| matches!(c.charge_model, ChargeModel::Eeqbc { .. })).map(|c| c.name).collect();
        assert_eq!(eeqbc, ["eeqbc-dsf", "eeqbc-ewald"]);
        let cm = ChargeModel::Eeqbc { interval: 6, max_iter: 200, tol_ev: 1e-9, r_cap_pm: 800.0, taper_pm: 50.0 };
        for (name, sqe_twin) in [("eeqbc-dsf", "sqe-dsf"), ("eeqbc-ewald", "sqe-ewald")] {
            let t = *find_config(name).unwrap();
            assert_eq!(t.charge_model, cm, "{name}");
            assert_eq!(t.elec, find_config(sqe_twin).unwrap().elec, "{name}");
            let ChargeModel::Eeqbc { r_cap_pm, .. } = t.charge_model else { unreachable!() };
            assert!(r_cap_pm <= super::super::types::R_CUT && !t.elec.is_long(), "{name}");
            assert_eq!(KernelConfig { name: "baseline-pre-b", elec: Elec::Legacy, charge_model: ChargeModel::None, ..t },
                       PRE_B, "{name}");
        }
        // Appended after every earlier preset; only the task 5.27 presets follow.
        let k = PRESETS.iter().position(|c| c.name == "eeqbc-ewald").unwrap();
        let after: Vec<_> = PRESETS[k + 1..].iter().map(|c| c.name).collect();
        assert!(after.iter().all(|n| ["uff-geometric-g15", "polar-1", "baseline-pre-b", "leps-smooth", "hb-intermol", "hb-intermol-lj",
                                       "baseline-pre-hb", "val-pi", "baseline-pre-val", "hb-scoped", "leps-cons"].contains(n)), "{after:?}");
    }
    #[test]
    fn leps_smooth_is_baseline_plus_leps_smooth_only() {
        // Task 5.30: built on the current (post-5.27) `baseline`, differing
        // only in the name and `leps_smooth`; no other preset sets the flag.
        for c in PRESETS.iter().filter(|c| c.name != "leps-smooth") {
            assert_eq!(c.leps_smooth, 0.0, "{}", c.name);
        }
        let t = *find_config("leps-smooth").unwrap();
        assert_eq!(t.leps_smooth, LEPS_SMOOTH_SCALE);
        assert!(t.leps_smooth > 0.0 && t.leps_smooth <= 1.0);
        assert_eq!(KernelConfig { name: "baseline-pre-hb", leps_smooth: 0.0, ..t }, PRE_HB);
        // It keeps the baseline LEPS Sato set, solver and exclusion.
        assert_eq!(t.sato_o, SATO_O_LEGACY);
        assert_eq!(t.elec, Elec::Dsf { alpha_per_pm: 0.0025, rc_pm: 800.0 });
        assert!(t.excl_strict && t.charge_model == ChargeModel::None && t.spin_orbit == SpinOrbit::None);
        assert_eq!(t.pair_overrides, WF3_PAIRS);
        // The trial is appended after every earlier preset (manifest order);
        // only the task 5.31 presets follow it.
        let k = PRESETS.iter().position(|c| c.name == "leps-smooth").unwrap();
        let after: Vec<_> = PRESETS[k + 1..].iter().map(|c| c.name).collect();
        assert_eq!(after, ["hb-intermol", "hb-intermol-lj", "baseline-pre-hb", "val-pi", "baseline-pre-val", "hb-scoped", "leps-cons"]);
    }
    #[test]
    fn val_pi_is_baseline_pre_val_plus_valence_angles_theta0_and_nn_triple_only() {
        // Task 5.32: built on `baseline-pre-val` (the post-5.31 `baseline`);
        // differs only in the name, `valence_pi`, `gen_angles`, `theta0` and
        // `nn_triple`.
        let t = *find_config("val-pi").unwrap();
        assert!(t.valence_pi && t.gen_angles);
        assert_eq!(t.theta0, &[(2, 106.7)]);
        assert_eq!(t.nn_triple, (955.33, 109.768, 2.6898, 0.5));
        assert_eq!(KernelConfig { name: "baseline-pre-val", valence_pi: false, gen_angles: false, theta0: &[],
                                  nn_triple: (0.0, 0.0, 0.0, 1.0), ..t }, PRE_VAL);
        assert_eq!(t.pair_overrides, WF3_PAIRS);
        // No other preset (but the folded `baseline`) generates angles,
        // overrides θ₀ or blends N–N.
        for c in PRESETS.iter().filter(|c| !["val-pi", "baseline", "hb-scoped", "leps-cons"].contains(&c.name)) {
            assert!(!c.gen_angles && c.theta0.is_empty() && c.nn_triple.0 == 0.0, "{}", c.name);
        }
        // Appended after every earlier preset (manifest order); only the
        // pre-fold `baseline-pre-val`, the task 5.37 `hb-scoped` and the task 5.35
        // `leps-cons` follow it.
        let names: Vec<_> = PRESETS.iter().rev().take(4).map(|c| c.name).collect();
        assert_eq!(names, ["leps-cons", "hb-scoped", "baseline-pre-val", "val-pi"]);
        // α = ω_e·√(μ/2De) reproduces ω_e = 2358.57 cm⁻¹ at the kernel N mass.
        let mu = 14.007 / 2.0 * 1.660_539_066_60e-27;
        let de = NN_TRIPLE.0 * 1e3 / 6.022_140_76e23;
        let omega = NN_TRIPLE.2 * 1e10 * (2.0 * de / mu).sqrt() / (2.0 * std::f64::consts::PI * 2.997_924_58e10);
        assert!((omega - 2358.57).abs() < 0.1, "ω {omega}");
    }
    #[test]
    fn hb_intermol_presets_are_baseline_pre_hb_plus_hb_intermol_and_lj_sign_only() {
        // Task 5.31: built on `baseline-pre-hb` (the post-5.27 `baseline`);
        // `hb-intermol` differs only in the name and `hb_intermol`,
        // `hb-intermol-lj` also in `lj_sign_fix` (the `g15-lj` change).
        // Only these and the folded `baseline` set the field.
        for c in PRESETS.iter().filter(|c| !c.name.starts_with("hb-intermol") && !["baseline", "val-pi", "baseline-pre-val", "hb-scoped", "leps-cons"].contains(&c.name)) {
            assert_eq!(c.hb_intermol, None, "{}", c.name);
        }
        let t = *find_config("hb-intermol").unwrap();
        assert_eq!(t.hb_intermol, Some(HB_INTERMOL_LO));
        assert!(HB_INTERMOL_LO < super::super::types::BO_ON);
        assert_eq!(KernelConfig { name: "baseline-pre-hb", hb_intermol: None, ..t }, PRE_HB);
        let l = *find_config("hb-intermol-lj").unwrap();
        assert!(l.lj_sign_fix && !t.lj_sign_fix);
        assert_eq!(KernelConfig { name: "hb-intermol", lj_sign_fix: false, ..l }, t);
        // Both keep the baseline solver, exclusion and pair overrides.
        for c in [t, l] {
            assert_eq!(c.elec, Elec::Dsf { alpha_per_pm: 0.0025, rc_pm: 800.0 });
            assert!(c.excl_strict && c.morse_taper && c.overcoord_linear && c.leps_smooth == 0.0);
            assert_eq!(c.pair_overrides, WF3_PAIRS);
        }
    }
    #[test]
    fn baseline_is_hb_intermol_folded_into_baseline_pre_hb() {
        // Task 5.31 fold: `baseline` = `hb-intermol` except the name, and the
        // pre-fold `baseline` stays selectable as `baseline-pre-hb`.
        // That `baseline` is `baseline-pre-val` since the task 5.32 fold.
        let t = *find_config("hb-intermol").unwrap();
        assert_eq!(KernelConfig { name: "baseline-pre-val", ..t }, PRE_VAL);
        assert_eq!(find_config("baseline-pre-hb").copied(), Some(PRE_HB));
        assert_eq!(KernelConfig { name: "baseline-pre-hb", hb_intermol: None, ..PRE_VAL }, PRE_HB);
        assert_eq!(PRE_VAL.pair_overrides, WF3_PAIRS);
    }
    #[test]
    fn baseline_is_val_pi_folded_into_baseline_pre_val() {
        // Task 5.32 fold: `baseline` = `val-pi` except the name, and the
        // pre-fold `baseline` stays selectable as `baseline-pre-val`.
        let v = *find_config("val-pi").unwrap();
        assert_eq!(KernelConfig { name: "baseline", ..v }, *DEFAULT_CONFIG);
        assert_eq!(find_config("baseline-pre-val").copied(), Some(PRE_VAL));
        assert_eq!(KernelConfig { name: "baseline-pre-val", valence_pi: false, gen_angles: false, theta0: &[],
                                  nn_triple: (0.0, 0.0, 0.0, 1.0), ..*DEFAULT_CONFIG }, PRE_VAL);
        assert_eq!(DEFAULT_CONFIG.pair_overrides, WF3_PAIRS);
        // The frozen golden reference does not follow the fold.
        let l = *find_config("legacy-40a8639").unwrap();
        assert!(!l.valence_pi && !l.gen_angles && l.theta0.is_empty() && l.nn_triple.0 == 0.0);
    }
    #[test]
    fn hb_scoped_is_baseline_plus_hb_scoped_only() {
        // Task 5.37: built on the current `baseline`, differing only in the
        // name and `hb_scoped`; no other preset sets the flag, and only the
        // task 5.35 `leps-cons` follows it (manifest order).
        let t = *find_config("hb-scoped").unwrap();
        assert!(t.hb_scoped && t.hb_intermol == Some(HB_INTERMOL_LO));
        assert_eq!(KernelConfig { name: "baseline", hb_scoped: false, ..t }, BASELINE);
        assert_eq!(t.pair_overrides, WF3_PAIRS);
        for c in PRESETS.iter().filter(|c| c.name != "hb-scoped") {
            assert!(!c.hb_scoped, "{}", c.name);
        }
        let k = PRESETS.iter().position(|c| c.name == "hb-scoped").unwrap();
        assert_eq!(PRESETS[k + 1..].iter().map(|c| c.name).collect::<Vec<_>>(), ["leps-cons"]);
    }
    #[test]
    fn leps_cons_is_baseline_plus_leps_block_only() {
        // Task 5.35: built on the current `baseline`, differing only in the
        // name and `leps_block`; every other preset runs the legacy block,
        // and it is the last preset (manifest order).
        let t = *find_config("leps-cons").unwrap();
        assert_eq!(t.leps_block, LepsBlock::Cons { table: LEPS_CONS_K });
        assert_eq!(KernelConfig { name: "baseline", leps_block: LepsBlock::Legacy, ..t }, BASELINE);
        assert_eq!(t.pair_overrides, WF3_PAIRS);
        assert_eq!(t.leps_smooth, 0.0);
        for c in PRESETS.iter().filter(|c| c.name != "leps-cons") {
            assert_eq!(c.leps_block, LepsBlock::Legacy, "{}", c.name);
        }
        assert_eq!(PRESETS.last().map(|c| c.name), Some("leps-cons"));
        // One entry per (B, {A, C}) and element indices H 0, O 3, F 4, Cl 9.
        for (i, x) in LEPS_CONS_K.iter().enumerate() {
            assert!(x.3.is_finite() && x.3 != 0.0);
            for y in &LEPS_CONS_K[i + 1..] {
                assert!(!(x.1 == y.1 && ((x.0, x.2) == (y.0, y.2) || (x.0, x.2) == (y.2, y.0))), "{x:?} {y:?}");
            }
        }
        let el = |s: &str| crate::layout::EL_SYMS.iter().position(|&e| e == s).unwrap();
        assert_eq!((el("H"), el("O"), el("F"), el("Cl")), (0, 3, 4, 9));
    }
}
