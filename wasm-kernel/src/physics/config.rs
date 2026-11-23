// QAS physics — named kernel configurations (KernelConfig_Presets).
//
// Every Protected_Item and candidate physics change is a field here, so a
// baseline-versus-candidate comparison is a `--config <name>` flag (CLI) or a
// `wasm_set_config(name)` call (browser) instead of a rebuild (design D1, D2).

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
};

/// The `baseline` configuration: `water-fix-3` folded in (task 24.8; accepted
/// by the `d3` and `bond_table` Fidelity_Reports, docs/fidelity/
/// `d3-water-fix-3-20261123.md`, `bond_table-water-fix-3-20261123.md`):
/// conservative Morse with the G22+G23 taper, G27 linear overcoordination,
/// the O–O single/double blend, the H–O–H bonus `WF3_HOH`, and the H–O row at
/// D_e 487.09 kJ/mol (`WF3_PAIRS`). Equal to `water-fix-3` except the name.
const BASELINE: KernelConfig = KernelConfig {
    name: "baseline",
    conservative_bo: true,
    morse_taper: true,
    overcoord_linear: true,
    oo_single: OO_SINGLE,
    hoh_bonus: WF3_HOH,
    pair_overrides: WF3_PAIRS,
    ..PRE_WF3
};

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
];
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
    fn baseline_is_water_fix_3_after_fold() {
        let b = *find_config("baseline").unwrap();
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
        assert_eq!(x, (5 * 16 + 9) * 7 + 1);
        assert!(override_index(&po("Xx", "H", PairField::De, 0.0)).is_none());
    }
    #[test]
    fn preset_names_are_unique_and_listed() {
        for (i, a) in PRESETS.iter().enumerate() {
            assert!(PRESETS[i + 1..].iter().all(|b| b.name != a.name), "duplicate {}", a.name);
        }
        let msg = unknown_config_msg("x");
        assert!(msg.contains("baseline") && msg.contains("legacy-40a8639"));
    }
}
