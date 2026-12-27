// QAS physics — Charge_Model: bond-capacitor electronegativity equilibration
// (EEQBC), a cutoff, conjugate-gradient port (realism-expansion task 5.34.1,
// design D6 and Component 9 "EEQBC", Req 21.1, 21.4–21.7, 21.14–21.16).
//
// Attribution (Apache License 2.0). The model equations and the parameter
// tables below are ported from
//   grimme-lab/multicharge, commit 4bb6c9637508bd1d21a28f72fa514fcf4e968fa0:
//     src/multicharge/model/eeqbc.f90, src/multicharge/model/type.F90,
//     src/multicharge/param/eeqbc2025.f90, src/multicharge/param.f90
//     ("This file is part of multicharge", SPDX-Identifier: Apache-2.0).
//   grimme-lab/mctc-lib, commit 71a21af5de3bf3e08d1e70bc91848fd539f90173:
//     src/mctc/data/vdwrad.f90, src/mctc/data/paulingen.f90,
//     src/mctc/ncoord/erf.f90, src/mctc/ncoord/erf/en.f90
//     ("This file is part of mctc-lib", Apache License 2.0).
// The source files carry no named copyright line; neither repository has a
// NOTICE file.
// Licensed under the Apache License, Version 2.0; see THIRD_PARTY_NOTICES.md
// at the repository root for the licence text and the list of copied tables.
// Changes from the source: rewritten in Rust; the dense (N+1)² linear solve,
// the dense capacitance-matrix derivative and the dense dq/dr are replaced by
// a cutoff pair-list formulation, a projected CG solve and one adjoint solve;
// the bond capacitance, CN and local charge are truncated with a C² taper;
// only the 16 Element_Table elements of the Z = 1–103 tables are copied.
//
// Model (Froitzheim, Müller, Hansen & Grimme, J. Chem. Phys. 162, 214109
// (2025), DOI 10.1063/5.0268978). The paper itself could not be retrieved
// (publisher and ChemRxiv pages return HTTP 403), so the equations are read
// from the reference implementation above; no comparison with the paper's
// text was possible. Atomic units inside (Eh, bohr, e); positions converted
// with 1 bohr = 52.9177210903 pm (CODATA 2018). Per atom i (element e):
//   CNᵢ    = Σⱼ ½erfc(kcn(r − rcᵢⱼ)/rcᵢⱼ^0.75)·T_R(r),   rcᵢⱼ = rcovᵢ + rcovⱼ
//   qlocᵢ  = Σⱼ (ENⱼ − ENᵢ)·½erfc(…)·T_R(r) + Q/N,       EN = Pauling/3.98
//   xᵢ     = −χᵢ + k^CN_χ,ᵢ·CNᵢ + k^q_χ,ᵢ·qlocᵢ
//   Rᵢ     = radᵢ·(1 − kcnrad·CNᵢ/avg_cnᵢ^0.75)
//   hᵢ     = ηᵢ + k^q_η,ᵢ·qlocᵢ + √(2/π)/Rᵢ
//   cᵢⱼ    = √(capᵢcapⱼ)·½erfc(kbc(r − rvdwᵢⱼ)/rvdwᵢⱼ)·T_cap(r)
//   Cᵢⱼ    = −cᵢⱼ (i ≠ j),  Cᵢᵢ = Σⱼ cᵢⱼ   (Maxwell capacitance matrix)
//   Aᵢⱼ    = −cᵢⱼ·erf(r/γᵢⱼ)/r,  γᵢⱼ = √(Rᵢ² + Rⱼ²),  Aᵢᵢ = hᵢCᵢᵢ + 1
//   A q + λ1 = C x,  Σq = Q = Σ Formal_Charge (total only, Req 21.14)
// with kcn = 2.0, kcnrad = 0.14, kbc = 0.60 (`new_eeqbc2025_model`), the Å
// values of the D3 pairwise vdW radii used numerically as bohr (the source
// multiplies mctc-lib's bohr value by autoaa; kbc is fitted with it), and no
// CN cap (the eeqbc2025 parameter set passes no cn_max, so the design's
// "capped at 8" does not apply; recorded difference). A is dimensionless
// (h in Eh/e² times C in e²/Eh), so the residual of the charge solve is in e.
//
// Cutoff (Req 21.16). cᵢⱼ is evaluated on the pair list and multiplied by
// T_cap = 1 − S((r − r_cap + w)/w), S the C² quintic smoothstep, w =
// `taper_pm` (50). r_cap = min(`r_cap_pm`, r_tail) with r_tail the distance
// at which ½erfc(kbc(r − rvdw)/rvdw) = 10⁻⁶ for the largest rvdw pair of the
// elements present (computed every call from the element set, so it changes
// only when the element set does). CNᵢ and qlocᵢ use the reference's 25 bohr
// (1323 pm) cutoff; here they are cut at R_CUT = 800 pm with the same taper
// T_R (at 750 pm a CN count is below 10⁻²⁰ for every pair). Charges, energy
// and forces are continuous in the positions.
//
// Tail of the normalized bond capacitance ½erfc(kbc(R_CUT − rvdw)/rvdw) at
// R_CUT = 800 pm per Element_Table pair (`scripts/diag/eeqbc-dataset.js
// --tail-matrix`; a−b = a·10⁻ᵇ). Every entry above 10⁻⁶ is truncated by the
// cutoff, which is every pair but H–H, H–O, H–F (r_tail 762, 761, 721 pm).
// The Na, Cl and Ca pairs are not negligible: Na–Na 5·10⁻³, Na–Cl 4·10⁻⁴,
// Cl–Cl 5·10⁻⁴, Ca–Ca 1·10⁻², Ca–F 5·10⁻⁴, Ca–O 1·10⁻³, Na–O 5·10⁻⁵ (K–K
// 1.5·10⁻² is the largest). Task 5.34.2 measures the charge error against a
// dense solve.
//            H    C    N    O    F   Na   Mg    P    S   Cl   Ar    K   Ca   Fe   Br    I
//    H     2-7  6-6  2-6  2-7  4-8  3-4  1-5  1-4  3-5  7-6  3-6  8-4  7-5  9-6  2-5  8-5
//    C          2-4  5-5  2-5  7-6  1-3  8-4  6-4  3-4  2-4  1-4  2-3  2-3  8-4  3-4  8-4
//    N               3-5  8-6  3-6  2-4  2-4  4-4  2-4  9-5  5-5  4-4  1-3  3-4  2-4  5-4
//    O                    8-6  2-6  5-5  5-4  1-4  2-4  7-5  3-5  2-4  1-3  5-4  1-4  4-4
//    F                         1-6  2-5  1-4  8-5  6-5  4-5  2-5  7-5  5-4  2-4  1-4  3-4
//    Na                             5-3  1-3  2-3  8-4  4-4  2-4  9-3  2-3  9-4  8-4  2-3
//    Mg                                  2-3  1-3  3-3  1-3  7-4  4-3  6-3  2-3  2-3  4-3
//    P                                        2-3  1-3  8-4  5-4  4-3  3-3  1-3  1-3  2-3
//    S                                             1-3  6-4  4-4  2-3  6-3  3-3  1-3  2-3
//    Cl                                                 5-4  3-4  1-3  3-3  1-3  9-4  2-3
//    Ar                                                      2-4  6-4  2-3  7-4  5-4  1-3
//    K                                                            1-2  7-3  3-3  2-3  5-3
//    Ca                                                                1-2  5-3  5-3  9-3
//    Fe                                                                     2-3  2-3  4-3
//    Br                                                                          2-3  3-3
//    I                                                                                5-3
//
// Noble gases (decision, documented in docs/physics-electrostatics.md): EEQBC
// has fitted parameters for He–Rn like every other element and needs no
// BO_Graph, so an Ar atom is an ordinary atom with its own χ, η, cap and
// width and gets the (small) charge the model assigns. Exempting it, as SQE
// must, would change the fitted model.
//
// Solve (force calls with `qeq::due`): projected CG on Σq = Q with one
// fragment (`qeq::projected_cg`, the 5.16 code), A applied on the fly from
// the per-pair Aᵢⱼ cached once per call in `scratch.qeq.v` (pairs beyond
// r_cap hold 0) and the diagonal in `scratch.qeq.diag`; no k-space part (A
// is short-ranged, so DSF or Ewald do not change the charges). Warm start
// from the previous charges `atoms[b+10]` shifted onto Σq = Q. Stops when
// ‖P(Cx − Aq)‖_∞ < `tol_ev` (e) or after `max_iter` iterations. On failure
// the previous charges are kept, `st.overflow` and `OBS_QEQ_FAIL` are
// incremented (Req 21.7).
//
// Open point E1 (resolved, docs/physics-electrostatics.md). The reference's
// `energy` output is E_bc = qᵀ(½Aq − Cx) and its gradient is the envelope
// gradient ½qᵀ∂A q − qᵀ∂(Cx) (`solve` in type.F90). E_bc is the functional
// whose stationary point on Σq = Q is the charge equation; with A
// dimensionless and Cx in e it has the dimension e², not energy, and its
// Coulomb part is the capacitance-weighted, short-ranged cᵢⱼerf(r/γ)/r with
// a unit diagonal regularizer. It is therefore not a physical energy. The
// physical energy here is the Electrostatics_Solver energy of the EEQBC
// charges, E_elec(q, r) = Σ_pairs K qᵢqⱼ vᵢⱼ(r; γᵢⱼ) (+ DSF self term / Ewald
// k-space, self and background), with vᵢⱼ the Gaussian-shielded kernel of
// `elec.rs` and the EEQBC effective widths γᵢⱼ (CN-dependent). No
// model-energy term is added to the PE.
//
// Forces. The charges do not minimize E_elec, so on a call with a converged
// solve the force carries the charge response through one adjoint solve:
//   [A 1; 1ᵀ 0][z; μ] = [g; 0],  g = ∂E_elec/∂q (kJ/mol per e)
// (projected CG on Σz = 0, warm-started from the previous z, converged when
// the residual is below `tol_ev` eV/e), and with u = Cx − Aq,
//   dE/dr = ∂E_elec/∂r|_q + zᵀ ∂u/∂r,   F = −dE/dr.
// (The design text writes F = −∂E/∂r + zᵀ∂u/∂r; the sign of the response term
// is as above, checked by finite differences.) Φ = zᵀu is assembled per pair:
//   Φ = Σ_{i<j} cᵢⱼ[(zᵢ − zⱼ)(xᵢ − xⱼ) − zᵢqᵢhᵢ − zⱼqⱼhⱼ + (zᵢqⱼ + zⱼqᵢ)Jᵢⱼ] − Σzᵢqᵢ
// with Jᵢⱼ = erf(r/γᵢⱼ)/r (the same pair expression as the reference's
// add_model_hessian). Its r-dependence is through cᵢⱼ (capacitance term),
// Jᵢⱼ(r, γ) (kernel and width terms), xᵢ and hᵢ through CNᵢ and qlocᵢ
// (coordination-number and local-charge chain rules, both pair sums); the
// E_elec width term K qᵢqⱼ ∂v/∂γ·∂γ/∂CN joins the CN chain rule. A call
// without a solve (or whose adjoint failed) keeps q fixed and has the exact
// gradient of E_elec(q, r) at fixed q (Hellmann–Feynman plus the width term).
// The pair-kernel part at fixed q and γ is the force loop's Coulomb block,
// which reads this call's `Kernel::unit` values from `eeqbc.kv`/`kf`.
//
// Fixed operation order (slot order, pair-list order) and libm
// transcendentals keep the CLI and wasm results bitwise equal (Req 21.6).
// Nothing here allocates: `EeqbcScratch` is sized at `State::new`.
use super::elec::Kernel;
use super::elec_ewald;
use super::qeq::{self, ChargeModel, EwaldParams, KJ_PER_EV};
use super::scratch::{PairGeom, MAX_PAIRS};
use super::sqe::smoothstep;
use super::types::*;

/// Bohr radius (pm), CODATA 2018 (`eeqbc.const.bohr`).
pub const BOHR_PM: f64 = 52.917_721_090_3;
/// Hartree energy (eV), CODATA 2018 (`eeqbc.const.hartree`).
pub const HARTREE_EV: f64 = 27.211_386_245_988;
/// CN scaling of the charge width (`eeqbc.const.kcnrad`).
pub const KCNRAD: f64 = 0.14;
/// erf steepness of the bond capacitance (`eeqbc.const.kbc`).
pub const KBC: f64 = 0.60;
/// Steepness of the erf CN counting function (`eeqbc.const.cn_exp`).
pub const CN_EXP: f64 = 2.0;
/// Exponent of the CN distance and width normalizations (`eeqbc.const.norm_exp`).
pub const NORM_EXP: f64 = 0.75;
/// Reference CN cutoff (bohr; `eeqbc.const.cutoff`); the port cuts at R_CUT.
pub const CN_CUTOFF_BOHR: f64 = 25.0;
/// Pauling electronegativity divisor (`eeqbc.const.en_norm`).
pub const EN_NORM: f64 = 3.98;
/// ½erfc(y) = 10⁻⁶ (the capacitance tail rule), from `tail_y`.
const TAIL: f64 = 1e-6;

const SQRT_2_OVER_PI: f64 = 0.797_884_560_802_865_4;
const TWO_OVER_SQRT_PI: f64 = 1.128_379_167_095_512_6;
const INV_SQRT_PI: f64 = 0.564_189_583_547_756_3;

// EEQBC element parameters (atomic units), `layout::EL_SYMS` order
// (H C N O F Na Mg P S Cl Ar K Ca Fe Br I = Z 1 6 7 8 9 11 12 15 16 17 18 19
// 20 26 35 53), copied verbatim from multicharge param/eeqbc2025.f90
// (`scripts/diag/eeqbc-dataset.js --rust`); each value equals the
// `eeqbc.<name>.<El>` Reference_Dataset entry (unit test below). The last
// five values (He Li Be B Ne = Z 2 3 4 5 10, the elements appended by
// subatomic task 1.4) are copied verbatim from the same pinned files
// (multicharge 4bb6c96, mctc-lib 71a21af) by the same parsing; the frozen
// Reference_Dataset has no entries for them. EEQBC does not read the pair
// table's noble flag, so an atom of these elements is an ordinary EEQBC site
// with these parameters (as Ar is).
/// Electronegativity χ (Eh/e).
pub const CHI: [f64; N_ELEMENTS] = [1.7500687479, 1.7373300176, 1.9224220861, 2.0295674708, 2.0914017724, 0.7909141712, 0.9333749946, 1.7084529806, 1.9657999323, 1.8796814465, 0.8120477849, 0.6229777212, 0.8955669337, 1.1430792497, 1.6400765990, 1.5949826440, 0.7992983109, 0.8817302909, 1.2122559922, 1.4042606312, 0.2783743672];
/// Chemical hardness η (Eh/e²).
pub const ETA: [f64; N_ELEMENTS] = [0.3572813340, -2.8456422314, -2.2316836385, -0.9048085573, -3.3402942035, 0.0461110187, -0.1623149426, -4.8040123811, -5.8989254120, -1.7918672558, 3.2077831067, 0.4598658365, -0.3196730368, -0.8983846024, -0.9039263250, -0.5377076044, 14.1713349136, -0.0335574715, -2.2617753890, -2.9993990603, 11.6677100883];
/// Gaussian charge width at CN = 0 (bohr).
pub const RAD: [f64; N_ELEMENTS] = [0.4537866920, 0.2064066867, 0.2398313485, 0.3482853216, 0.1479057386, 0.6317031456, 0.7152255265, 0.1478738486, 0.1173410276, 0.2188836429, 0.7265491450, 1.0062576628, 0.6529550574, 0.4194926962, 0.3191301456, 0.4274914591, 0.8971879958, 0.3987756594, 0.2435934990, 0.2119711703, 1.4433940527];
/// CN scaling of the electronegativity (Eh/e).
pub const KCNCHI: [f64; N_ELEMENTS] = [1.3415783494, 0.3049790613, 0.5014914830, 0.7131712513, 1.5978006993, -0.2311835622, -0.5722047540, 0.5037598487, 0.8257488249, 1.5828922925, 5.6324196990, -1.3574661808, -0.7114730764, -0.7081664947, 1.1960377617, 1.0199146044, 2.4226307746, 0.0910702713, -0.2802662922, -0.0464303067, 4.6934800245];
/// Local-charge scaling of the electronegativity (Eh/e²).
pub const KQCHI: [f64; N_ELEMENTS] = [0.7122604774, 1.2180269092, 1.0873609014, 0.8994075937, 0.1658248786, 3.1762170214, 2.3987338612, 1.2412557993, 1.6283237163, 1.5628790844, -0.9249536928, 3.0733040004, 2.7596745507, 2.2302711526, 2.0308095325, 2.1888387015, -1.7351284097, 3.0089829052, 2.1166762050, 1.5179774898, -2.5747028940];
/// Local-charge scaling of the hardness (Eh/e³).
pub const KQETA: [f64; N_ELEMENTS] = [1.8222099473, 0.9818102022, 0.1502230497, 0.4134119032, 2.5030512016, 2.1023399046, 1.1266337899, 1.6601128471, -0.0156796346, 0.6525286877, -2.8148211211, 1.8730352397, 0.4148795713, 0.9260098769, 0.8506553360, 0.8039617911, -0.2575679643, 0.4393826724, 1.1102162003, 1.2310070946, -0.4998596384];
/// Bond capacitance (e²/Eh).
pub const CAP: [f64; N_ELEMENTS] = [3.4358731613, 7.9575330990, 5.2650283958, 5.3394223720, 4.7702507597, 5.7961811482, 2.8738819069, 1.0337776163, 1.4123845734, 3.0340296817, 0.5326667425, 6.4794438076, 4.1572236543, 4.5345735628, 3.4331186365, 2.0699368746, 0.2563012350, 1.7336935111, 1.4252599447, 1.9821377790, 0.5095753028];
/// Tabulated covalent-radius values (bohr); the source uses 0.5 × these.
pub const COV_RADII_TAB: [f64; N_ELEMENTS] = [1.1980006149, 2.6763007964, 2.7655085211, 2.6466398902, 2.0647114131, 3.0473595746, 3.3597126173, 3.7124038217, 3.7950496861, 3.6218412465, 2.3368507550, 3.2678005729, 2.6934639460, 2.7967091405, 3.9489265588, 4.6758001321, 2.2610217725, 2.3787175190, 2.4632164676, 2.4613895807, 2.2964278893];
/// Average CN over the fit set.
pub const AVG_CN: [f64; N_ELEMENTS] = [0.3921100000, 1.6691400000, 1.4250300000, 0.8718100000, 0.6334000000, 0.8740600000, 0.8754800000, 1.6890600000, 1.0221600000, 0.5386400000, 0.0827800000, 1.4096300000, 1.1954700000, 1.5128400000, 0.5449300000, 0.5498700000, 0.0810600000, 0.9910100000, 0.7499500000, 1.1543700000, 0.0876700000];
/// Pauling electronegativities (mctc-lib paulingen.f90); divided by `EN_NORM`.
pub const PAULING_EN: [f64; N_ELEMENTS] = [2.20, 2.55, 3.04, 3.44, 3.98, 0.93, 1.31, 2.19, 2.58, 3.16, 3.50, 0.82, 1.00, 1.83, 2.96, 2.66, 3.00, 0.98, 1.57, 2.04, 4.50];
/// D3 pairwise van der Waals radii, Å values (mctc-lib vdwrad.f90), used
/// numerically as bohr (see the module docs).
pub const RVDW_A: [[f64; N_ELEMENTS]; N_ELEMENTS] = [
    [2.1823, 2.4492, 2.3667, 2.1768, 2.0646, 2.9898, 2.5129, 2.8304, 2.6190, 2.4757, 2.3725, 3.2147, 2.7597, 2.4926, 2.6026, 2.7806, 1.8547, 2.9086, 2.3550, 2.5141, 1.9892], // H
    [2.4492, 2.9103, 2.7063, 2.5697, 2.4770, 3.2485, 3.2000, 3.1245, 2.9879, 2.8848, 2.8040, 3.3760, 3.4729, 3.1893, 3.0108, 3.1888, 2.2527, 3.1933, 3.0214, 2.9531, 2.4091], // C
    [2.3667, 2.7063, 2.6225, 2.4846, 2.3885, 2.9357, 2.9586, 3.0465, 2.9054, 2.7952, 2.7071, 3.0746, 3.2487, 2.9658, 2.9227, 3.0990, 2.1328, 2.8784, 2.7660, 2.7776, 2.3176], // N
    [2.1768, 2.5697, 2.4846, 2.4817, 2.3511, 2.7093, 3.0822, 2.8727, 2.8805, 2.7457, 2.6386, 2.8817, 3.3200, 3.0972, 2.8694, 3.0394, 2.0625, 2.6395, 2.6648, 2.6482, 2.2571], // O
    [2.0646, 2.4770, 2.3885, 2.3511, 2.2996, 2.5781, 2.8582, 2.7664, 2.7330, 2.6881, 2.5720, 2.7552, 3.0914, 2.8778, 2.8109, 2.9789, 1.9891, 2.5086, 2.6908, 2.6233, 2.1946], // F
    [2.9898, 3.2485, 2.9357, 2.7093, 2.5781, 3.7082, 3.2570, 3.4608, 3.2096, 3.0574, 2.9517, 3.9740, 3.4972, 3.2206, 3.1958, 3.4716, 2.6397, 3.6031, 3.1219, 3.7620, 2.4839], // Na
    [2.5129, 3.2000, 2.9586, 3.0822, 2.8582, 3.2570, 3.4839, 3.2984, 3.5668, 3.3264, 3.1606, 3.6192, 3.7993, 3.4566, 3.4670, 3.6883, 2.7321, 3.1052, 3.2962, 3.1331, 2.7120], // Mg
    [2.8304, 3.1245, 3.0465, 2.8727, 2.7664, 3.4608, 3.2984, 3.5017, 3.3180, 3.1916, 3.0982, 3.6188, 3.5808, 3.2946, 3.3218, 3.5059, 2.5538, 3.3932, 3.1193, 3.1866, 2.6926], // P
    [2.6190, 2.9879, 2.9054, 2.8805, 2.7330, 3.2096, 3.5668, 3.3180, 3.3107, 3.1523, 3.0352, 3.3917, 3.8243, 3.5693, 3.2815, 3.4619, 2.4797, 3.1331, 3.0540, 3.0651, 2.6331], // S
    [2.4757, 2.8848, 2.7952, 2.7457, 2.6881, 3.0574, 3.3264, 3.1916, 3.1523, 3.1046, 2.9730, 3.2479, 3.5826, 3.3312, 3.2346, 3.4138, 2.4019, 2.9789, 3.1468, 2.9768, 2.5728], // Cl
    [2.3725, 2.8040, 2.7071, 2.6386, 2.5720, 2.9517, 3.1606, 3.0982, 3.0352, 2.9730, 2.9148, 3.1434, 3.4156, 3.1670, 3.0994, 3.2742, 2.3289, 2.8760, 2.9804, 2.9093, 2.5139], // Ar
    [3.2147, 3.3760, 3.0746, 2.8817, 2.7552, 3.9740, 3.6192, 3.6188, 3.3917, 3.2479, 3.1434, 4.2411, 3.8765, 3.5805, 3.3937, 3.7080, 2.8315, 3.8724, 3.4621, 3.8823, 2.6605], // K
    [2.7597, 3.4729, 3.2487, 3.3200, 3.0914, 3.4972, 3.7993, 3.5808, 3.8243, 3.5826, 3.4156, 3.8765, 4.1035, 3.7711, 3.7266, 3.9773, 3.0588, 3.3474, 3.6214, 3.4353, 2.9403], // Ca
    [2.4926, 3.1893, 2.9658, 3.0972, 2.8778, 3.2206, 3.4566, 3.2946, 3.5693, 3.3312, 3.1670, 3.5805, 3.7711, 3.4421, 3.4686, 3.6808, 2.7136, 3.0693, 3.2699, 3.1272, 2.7358], // Fe
    [2.6026, 3.0108, 2.9227, 2.8694, 2.8109, 3.1958, 3.4670, 3.3218, 3.2815, 3.2346, 3.0994, 3.3937, 3.7266, 3.4686, 3.3662, 3.5486, 2.5355, 3.1129, 3.2863, 3.1029, 2.6929], // Br
    [2.7806, 3.1888, 3.0990, 3.0394, 2.9789, 3.4716, 3.6883, 3.5059, 3.4619, 3.4138, 3.2742, 3.7080, 3.9773, 3.6808, 3.5486, 3.7380, 2.7209, 3.3812, 3.4958, 3.2913, 2.8582], // I
    [1.8547, 2.2527, 2.1328, 2.0625, 1.9891, 2.6397, 2.7321, 2.5538, 2.4797, 2.4019, 2.3289, 2.8315, 3.0588, 2.7136, 2.5355, 2.7209, 1.7347, 2.5732, 2.5095, 2.3917, 1.9251], // He
    [2.9086, 3.1933, 2.8784, 2.6395, 2.5086, 3.6031, 3.1052, 3.3932, 3.1331, 2.9789, 2.8760, 3.8724, 3.3474, 3.0693, 3.1129, 3.3812, 2.5732, 3.4956, 2.9802, 2.9977, 2.4190], // Li
    [2.3550, 3.0214, 2.7660, 2.6648, 2.6908, 3.1219, 3.2962, 3.1193, 3.0540, 3.1468, 2.9804, 3.4621, 3.6214, 3.2699, 3.2863, 3.4958, 2.5095, 2.9802, 3.0982, 2.9484, 2.5473], // Be
    [2.5141, 2.9531, 2.7776, 2.6482, 2.6233, 3.7620, 3.1331, 3.1866, 3.0651, 2.9768, 2.9093, 3.8823, 3.4353, 3.1272, 3.1029, 3.2913, 2.3917, 2.9977, 2.9484, 3.2160, 2.4994], // B
    [1.9892, 2.4091, 2.3176, 2.2571, 2.1946, 2.4839, 2.7120, 2.6926, 2.6331, 2.5728, 2.5139, 2.6605, 2.9403, 2.7358, 2.6929, 2.8582, 1.9251, 2.4190, 2.5473, 2.4994, 2.1374], // Ne
];

/// CN covalent radius (bohr): the source's 0.5 × tabulated value (exact).
#[inline]
pub fn rcov(el: usize) -> f64 { 0.5 * COV_RADII_TAB[el] }

/// Gaussian shielding width (pm) at CN = 0, √(radᵢ² + radⱼ²) (only for paths
/// that bypass the per-pair cache, see `qeq::pair_gamma`).
#[inline]
pub fn base_gamma_pm(ei: usize, ej: usize) -> f64 {
    (RAD[ei] * RAD[ei] + RAD[ej] * RAD[ej]).sqrt() * BOHR_PM
}

/// y* with ½erfc(y*) = `TAIL` (bisection on libm::erfc, 100 halvings).
pub fn tail_y() -> f64 {
    let (mut lo, mut hi) = (0.0f64, 10.0f64);
    for _ in 0..100 {
        let m = 0.5 * (lo + hi);
        if 0.5 * libm::erfc(m) > TAIL { lo = m; } else { hi = m; }
    }
    hi
}

/// Distance (pm) beyond which the normalized capacitance of the element
/// pair is below `TAIL`: rvdw·(1 + y*/kbc).
#[inline]
pub fn tail_distance_pm(ei: usize, ej: usize, y: f64) -> f64 {
    RVDW_A[ei][ej] * BOHR_PM * (1.0 + y / KBC)
}

/// C² taper 1 − S((r − (r_end − w))/w) on [r_end − w, r_end] and its
/// r-derivative (1/pm).
#[inline]
fn taper(r: f64, r_end: f64, w: f64) -> (f64, f64) {
    let r0 = r_end - w;
    if r <= r0 { return (1.0, 0.0); }
    if r >= r_end { return (0.0, 0.0); }
    let (s, ds) = smoothstep((r - r0) / w);
    (1.0 - s, -ds / w)
}

/// Per-element-pair constants, index a·N_ELEMENTS + b (built once in `EeqbcScratch::new`).
pub struct PairTab {
    /// rcovₐ + rcov_b (bohr), 1/rc^0.75, √(capₐcap_b), rvdw (bohr numeric).
    pub rc: [f64; N_ELEMENTS * N_ELEMENTS],
    pub inv_rcn: [f64; N_ELEMENTS * N_ELEMENTS],
    pub capij: [f64; N_ELEMENTS * N_ELEMENTS],
    pub rvdw: [f64; N_ELEMENTS * N_ELEMENTS],
    /// Per element: EN/3.98, avg_cn^0.75.
    pub en: [f64; N_ELEMENTS],
    pub avg_norm: [f64; N_ELEMENTS],
    /// ½erfc(y*) = 10⁻⁶.
    pub y_tail: f64,
}

impl PairTab {
    fn new() -> Self {
        let n = N_ELEMENTS;
        let mut t = PairTab { rc: [0.0; N_ELEMENTS * N_ELEMENTS], inv_rcn: [0.0; N_ELEMENTS * N_ELEMENTS], capij: [0.0; N_ELEMENTS * N_ELEMENTS], rvdw: [0.0; N_ELEMENTS * N_ELEMENTS],
                              en: [0.0; N_ELEMENTS], avg_norm: [0.0; N_ELEMENTS], y_tail: tail_y() };
        for a in 0..n {
            t.en[a] = PAULING_EN[a] / EN_NORM;
            t.avg_norm[a] = libm::pow(AVG_CN[a], NORM_EXP);
            for b in 0..n {
                let rc = rcov(a) + rcov(b);
                t.rc[a * n + b] = rc;
                t.inv_rcn[a * n + b] = 1.0 / libm::pow(rc, NORM_EXP);
                t.capij[a * n + b] = (CAP[a] * CAP[b]).sqrt();
                t.rvdw[a * n + b] = RVDW_A[a][b];
            }
        }
        t
    }
}

/// Preallocated EEQBC buffers (structure of arrays, D26): per pair-list
/// entry (`MAX_PAIRS`) and per slot (`MAX_ATOMS`). The charge and adjoint CG
/// vectors are `scratch.qeq.{q, r, p, ap}` (the shared projected-CG code);
/// Aᵢⱼ is `scratch.qeq.v`, Aᵢᵢ `scratch.qeq.diag`, −Cx `scratch.qeq.chi`.
pub struct EeqbcScratch {
    /// Per pair: tapered capacitance cᵢⱼ (e²/Eh) and dc/dr (per pm).
    pub c: Vec<f64>, pub dc: Vec<f64>,
    /// Per pair: tapered CN count and its r-derivative (per pm).
    pub cnw: Vec<f64>, pub dcnw: Vec<f64>,
    /// Per pair: γᵢⱼ (bohr), Jᵢⱼ = erf(r/γ)/r (1/bohr), ∂J/∂r, ∂J/∂γ (au).
    pub gam: Vec<f64>, pub jv: Vec<f64>, pub djr: Vec<f64>, pub djg: Vec<f64>,
    /// Per pair: Electrostatics_Solver `Kernel::unit` (v, f) with γ in pm,
    /// and ∂v/∂γ (1/pm²), read by the force loop and the width term.
    pub kv: Vec<f64>, pub kf: Vec<f64>, pub kg: Vec<f64>,
    /// Per slot: CN, local charge, x (Eh/e), width R (bohr), dR/dCN, h
    /// (Eh/e²), dh/dCN, Cᵢᵢ, Cx (e).
    pub cn: Vec<f64>, pub qloc: Vec<f64>, pub x: Vec<f64>, pub w: Vec<f64>, pub dw: Vec<f64>,
    pub h: Vec<f64>, pub dh: Vec<f64>, pub cdiag: Vec<f64>, pub b: Vec<f64>,
    /// Per slot: ∂E_elec/∂q (kJ/mol per e), adjoint z (kJ/mol per e; warm
    /// start of the next adjoint solve), accumulated dE/dCN and dE/dqloc.
    pub g: Vec<f64>, pub z: Vec<f64>, pub dcn: Vec<f64>, pub dql: Vec<f64>,
    /// Capacitance cutoff (pm) of the last call.
    pub r_cap: f64,
    pub tab: PairTab,
}

impl EeqbcScratch {
    pub fn new() -> Self {
        let p = || vec![0.0f64; MAX_PAIRS];
        let a = || vec![0.0f64; MAX_ATOMS];
        EeqbcScratch {
            c: p(), dc: p(), cnw: p(), dcnw: p(), gam: p(), jv: p(), djr: p(), djg: p(), kv: p(), kf: p(), kg: p(),
            cn: a(), qloc: a(), x: a(), w: a(), dw: a(), h: a(), dh: a(), cdiag: a(), b: a(),
            g: a(), z: a(), dcn: a(), dql: a(), r_cap: R_CUT, tab: PairTab::new(),
        }
    }
}

impl Default for EeqbcScratch {
    /// Empty buffers (no allocation), for `std::mem::take`.
    fn default() -> Self {
        let e = Vec::new;
        EeqbcScratch {
            c: e(), dc: e(), cnw: e(), dcnw: e(), gam: e(), jv: e(), djr: e(), djg: e(), kv: e(), kf: e(), kg: e(),
            cn: e(), qloc: e(), x: e(), w: e(), dw: e(), h: e(), dh: e(), cdiag: e(), b: e(),
            g: e(), z: e(), dcn: e(), dql: e(), r_cap: R_CUT,
            tab: PairTab { rc: [0.0; N_ELEMENTS * N_ELEMENTS], inv_rcn: [0.0; N_ELEMENTS * N_ELEMENTS], capij: [0.0; N_ELEMENTS * N_ELEMENTS], rvdw: [0.0; N_ELEMENTS * N_ELEMENTS],
                           en: [0.0; N_ELEMENTS], avg_norm: [0.0; N_ELEMENTS], y_tail: 0.0 },
        }
    }
}

/// True when the active preset runs EEQBC.
#[inline]
pub fn active(st: &State) -> bool {
    matches!(st.cfg.charge_model, ChargeModel::Eeqbc { .. })
}

/// Initial solve at scene load under an `eeqbc-*` preset (as
/// `sqe::initial_solve`), so frame 0 starts from equilibrated charges in the
/// CLI and wasm alike. Leaves forces in `atoms[6..9]`, which `baoab_substeps`
/// zeroes before use.
pub fn initial_solve(st: &mut State) {
    if !active(st) || st.n_atoms == 0 { return; }
    if st.cfg.elec == super::elec::Elec::Legacy || st.cfg.elec.is_long() { return; }
    st.qeq_due = true;
    let pe_on = st.pe_on;
    st.pe_on = false;
    super::forces::accumulate_forces(st);
    st.pe_on = pe_on;
    st.qeq_due = false;
}

/// Capacitance cutoff (pm) of the slots' element set: min(`r_cap_pm`,
/// tail distance of the largest rvdw pair present).
pub fn scene_r_cap(st: &State, r_cap_pm: f64, y_tail: f64) -> f64 {
    scene_r_cap_slots(st, &st.slots, r_cap_pm, y_tail)
}

/// One EEQBC force call (from `accumulate_forces` after the 1-2 pass, before
/// the pair loop): build CN, local charges and the capacitance matrix at
/// this geometry, solve for the charges and the adjoint when `solve` is set,
/// write the charges to `atoms[b+10]`, and add the chain-rule forces (the
/// charge response and the CN-dependent width of E_elec). Returns (virial
/// kJ/mol, cached): `cached` is true when `eeqbc.kv`/`kf` hold this call's
/// `Kernel::unit` value of every pair (same index) for the force loop. The
/// physical energy is the force loop's E_elec (open point E1), so no energy
/// is returned. Only called when `active(st)`.
pub fn update(st: &mut State, pairs: &[(u16, u16)], geom: &[PairGeom], kernel: &Kernel,
              ewald: EwaldParams, solve: bool) -> (f64, bool) {
    let ChargeModel::Eeqbc { max_iter, tol_ev, r_cap_pm, taper_pm, .. } = st.cfg.charge_model else { return (0.0, false) };
    if st.n_atoms == 0 { return (0.0, false); }
    let mut solve = solve;
    if st.formal_dirty { qeq::assign_formal(st); solve = true; }
    let mut qs = std::mem::take(&mut st.scratch.qeq);
    let mut eb = std::mem::take(&mut st.scratch.eeqbc);
    let slots = std::mem::take(&mut st.slots);
    const NE: usize = N_ELEMENTS;

    let r_cap = scene_r_cap_slots(st, &slots, r_cap_pm, eb.tab.y_tail);
    eb.r_cap = r_cap;
    let mut q_tot = 0.0f64;
    for &i in &slots { q_tot += st.formal[i] as f64; }
    let n_at = slots.len() as f64;

    // Pass 1: CN, local charge, capacitance.
    for &i in &slots { eb.cn[i] = 0.0; eb.qloc[i] = 0.0; eb.cdiag[i] = 0.0; eb.b[i] = 0.0; }
    for (k, &(i, j)) in pairs.iter().enumerate() {
        let (i, j) = (i as usize, j as usize);
        let (ei, ej) = (st.el_idx[i], st.el_idx[j]);
        let p = ei * NE + ej;
        let r = geom[k].r;
        let rb = r / BOHR_PM;
        let (tc, dtc) = taper(r, R_CUT, taper_pm);
        let (cnw, dcnw) = if tc > 0.0 {
            let a = CN_EXP * eb.tab.inv_rcn[p];
            let u = a * (rb - eb.tab.rc[p]);
            let f = 0.5 * libm::erfc(u);
            let df = -INV_SQRT_PI * a * libm::exp(-u * u); // per bohr
            (f * tc, df / BOHR_PM * tc + f * dtc)
        } else { (0.0, 0.0) };
        eb.cnw[k] = cnw; eb.dcnw[k] = dcnw;
        eb.cn[i] += cnw; eb.cn[j] += cnw;
        let den = eb.tab.en[ej] - eb.tab.en[ei];
        eb.qloc[i] += den * cnw; eb.qloc[j] -= den * cnw;
        let (tk, dtk) = taper(r, r_cap, taper_pm);
        let (c, dc) = if tk > 0.0 {
            let rv = eb.tab.rvdw[p];
            let y = KBC * (rb - rv) / rv;
            let c0 = eb.tab.capij[p] * 0.5 * libm::erfc(y);
            let dc0 = -eb.tab.capij[p] * KBC * INV_SQRT_PI / rv * libm::exp(-y * y); // per bohr
            (c0 * tk, dc0 / BOHR_PM * tk + c0 * dtk)
        } else { (0.0, 0.0) };
        eb.c[k] = c; eb.dc[k] = dc;
        eb.cdiag[i] += c; eb.cdiag[j] += c;
    }
    // Per atom: x, width, hardness.
    for &i in &slots {
        let e = st.el_idx[i];
        eb.qloc[i] += q_tot / n_at;
        eb.x[i] = -CHI[e] + KCNCHI[e] * eb.cn[i] + KQCHI[e] * eb.qloc[i];
        eb.dw[i] = -RAD[e] * KCNRAD / eb.tab.avg_norm[e];
        eb.w[i] = RAD[e] * (1.0 - KCNRAD * eb.cn[i] / eb.tab.avg_norm[e]);
        let w = eb.w[i];
        eb.h[i] = ETA[e] + KQETA[e] * eb.qloc[i] + SQRT_2_OVER_PI / w;
        eb.dh[i] = -SQRT_2_OVER_PI * eb.dw[i] / (w * w);
    }
    // Pass 2: model kernel J, A, Cx, and the Electrostatics_Solver kernel.
    let rc = kernel.rc();
    for (k, &(i, j)) in pairs.iter().enumerate() {
        let (i, j) = (i as usize, j as usize);
        let PairGeom { r, r2, .. } = geom[k];
        let gam = (eb.w[i] * eb.w[i] + eb.w[j] * eb.w[j]).sqrt();
        eb.gam[k] = gam;
        let c = eb.c[k];
        if c != 0.0 {
            let rb = r / BOHR_PM;
            let xg = rb / gam;
            let erf = libm::erf(xg);
            let ex = TWO_OVER_SQRT_PI * libm::exp(-xg * xg);
            let jv = erf / rb;
            eb.jv[k] = jv;
            eb.djr[k] = ex / (gam * rb) - erf / (rb * rb);
            eb.djg[k] = -ex / (gam * gam);
            qs.v[k] = -c * jv;
            let dx = c * (eb.x[i] - eb.x[j]);
            eb.b[i] += dx; eb.b[j] -= dx;
        } else {
            eb.jv[k] = 0.0; eb.djr[k] = 0.0; eb.djg[k] = 0.0;
            qs.v[k] = 0.0;
        }
        if r >= rc { eb.kv[k] = 0.0; eb.kf[k] = 0.0; eb.kg[k] = 0.0; continue; }
        let gpm = gam * BOHR_PM;
        let (v, f) = kernel.unit(r, r2, gpm);
        eb.kv[k] = v; eb.kf[k] = f;
        let xp = r / gpm;
        eb.kg[k] = -TWO_OVER_SQRT_PI * libm::exp(-xp * xp) / (gpm * gpm);
    }
    for &i in &slots {
        qs.diag[i] = eb.h[i] * eb.cdiag[i] + 1.0;
        qs.chi[i] = -eb.b[i];
    }

    let mut have_z = false;
    if solve {
        // One fragment: label 0 for every slot, target Σq = Q.
        for &i in &slots { qs.frag_of[i] = 0; qs.q[i] = st.atoms[i * ATOM_STRIDE + 10]; }
        qs.frag_n[0] = slots.len() as u32;
        let mut sum = 0.0;
        for &i in &slots { sum += qs.q[i]; }
        let shift = (q_tot - sum) / n_at;
        for &i in &slots { qs.q[i] += shift; }
        let (converged, iters, res) = qeq::projected_cg(&mut qs, &slots, pairs, &mut st.scratch.ewald, None, max_iter,
                                                        tol_ev, &mut st.qeq.indefinite);
        st.qeq.solves += 1;
        st.qeq.iters_last = iters;
        st.qeq.iters_max = st.qeq.iters_max.max(iters);
        st.qeq.iters_total += iters as u64;
        st.qeq.res_last = res;
        if converged {
            for &i in &slots { st.atoms[i * ATOM_STRIDE + 10] = qs.q[i]; }
            // Adjoint: g = ∂E_elec/∂q at the new charges.
            let self2 = 2.0 * kernel.self_energy(1.0);
            for &i in &slots { eb.g[i] = self2 * qs.q[i]; }
            for (k, &(i, j)) in pairs.iter().enumerate() {
                let (i, j) = (i as usize, j as usize);
                let v = K_COUL * eb.kv[k];
                eb.g[i] += v * qs.q[j];
                eb.g[j] += v * qs.q[i];
            }
            if let Some((alpha, kmax)) = ewald {
                let grid = elec_ewald::recip_tables(&st.atoms, &slots, st.width_pm, st.height_pm, st.depth_pm,
                                                    alpha, kmax, &mut st.scratch.ewald);
                if let Some(g) = grid {
                    let ew = &mut st.scratch.ewald;
                    for (m, &i) in slots.iter().enumerate() { ew.q[m] = qs.q[i]; }
                    elec_ewald::recip_potential(&g, ew);
                    for (m, &i) in slots.iter().enumerate() { eb.g[i] += ew.f[m]; }
                }
            }
            // A z + μ1 = g on Σz = 0, warm-started from the previous z.
            let mut zs = 0.0;
            for &i in &slots { qs.chi[i] = -eb.g[i]; zs += eb.z[i]; }
            for &i in &slots { qs.q[i] = eb.z[i] - zs / n_at; }
            let (zc, zit, _) = qeq::projected_cg(&mut qs, &slots, pairs, &mut st.scratch.ewald, None, max_iter,
                                                 tol_ev * KJ_PER_EV, &mut st.qeq.indefinite);
            st.qeq.adj_solves += 1;
            st.qeq.adj_iters_max = st.qeq.adj_iters_max.max(zit);
            st.qeq.adj_iters_total += zit as u64;
            if zc {
                for &i in &slots { eb.z[i] = qs.q[i]; }
                have_z = true;
            } else {
                // No response term this call (forces at fixed q), flagged.
                st.qeq.adj_fails += 1;
                st.qeq.fail_frame += 1;
                st.overflow += 1;
            }
        } else {
            // Keep the previous charges atoms[b+10] (Req 21.7).
            st.qeq.fails += 1;
            st.qeq.fail_frame += 1;
            st.overflow += 1;
        }
    }

    // Chain-rule forces. Per atom: dE/dCN and dE/dqloc (kJ/mol).
    for &i in &slots { eb.dcn[i] = 0.0; eb.dql[i] = 0.0; }
    for (k, &(i, j)) in pairs.iter().enumerate() {
        let (i, j) = (i as usize, j as usize);
        let (qi, qj) = (st.atoms[i * ATOM_STRIDE + 10], st.atoms[j * ATOM_STRIDE + 10]);
        let gam = eb.gam[k];
        // E_elec width term: K qᵢqⱼ ∂v/∂γ · ∂γ_pm/∂CN.
        let kg = eb.kg[k];
        if kg != 0.0 && qi != 0.0 && qj != 0.0 {
            let t = K_COUL * qi * qj * kg * BOHR_PM / gam;
            eb.dcn[i] += t * eb.w[i] * eb.dw[i];
            eb.dcn[j] += t * eb.w[j] * eb.dw[j];
        }
        let c = eb.c[k];
        if have_z && c != 0.0 {
            let (ei, ej) = (st.el_idx[i], st.el_idx[j]);
            let (zi, zj) = (eb.z[i], eb.z[j]);
            let cross = zi * qj + zj * qi;
            let jg = cross * eb.djg[k] / gam;
            eb.dcn[i] += c * ((zi - zj) * KCNCHI[ei] - zi * qi * eb.dh[i] + jg * eb.w[i] * eb.dw[i]);
            eb.dcn[j] += c * ((zj - zi) * KCNCHI[ej] - zj * qj * eb.dh[j] + jg * eb.w[j] * eb.dw[j]);
            eb.dql[i] += c * ((zi - zj) * KQCHI[ei] - zi * qi * KQETA[ei]);
            eb.dql[j] += c * ((zj - zi) * KQCHI[ej] - zj * qj * KQETA[ej]);
        }
    }
    let mut w_vir = 0.0;
    for (k, &(i, j)) in pairs.iter().enumerate() {
        let (i, j) = (i as usize, j as usize);
        let (ei, ej) = (st.el_idx[i], st.el_idx[j]);
        let dcnw = eb.dcnw[k];
        let mut d = 0.0; // dE/dr (kJ/mol per pm)
        if dcnw != 0.0 {
            d += (eb.dcn[i] + eb.dcn[j]) * dcnw + (eb.dql[i] - eb.dql[j]) * (eb.tab.en[ej] - eb.tab.en[ei]) * dcnw;
        }
        let c = eb.c[k];
        if have_z && c != 0.0 {
            let (qi, qj) = (st.atoms[i * ATOM_STRIDE + 10], st.atoms[j * ATOM_STRIDE + 10]);
            let (zi, zj) = (eb.z[i], eb.z[j]);
            let cross = zi * qj + zj * qi;
            let term = (zi - zj) * (eb.x[i] - eb.x[j]) - zi * qi * eb.h[i] - zj * qj * eb.h[j] + cross * eb.jv[k];
            d += eb.dc[k] * term + c * cross * eb.djr[k] / BOHR_PM;
        }
        if d == 0.0 { continue; }
        let PairGeom { dx, dy, dz, r, .. } = geom[k];
        let (nx, ny, nz) = (dx / r, dy / r, dz / r);
        st.atoms[i*ATOM_STRIDE+6] += nx*d; st.atoms[i*ATOM_STRIDE+7] += ny*d; st.atoms[i*ATOM_STRIDE+8] += nz*d;
        st.atoms[j*ATOM_STRIDE+6] -= nx*d; st.atoms[j*ATOM_STRIDE+7] -= ny*d; st.atoms[j*ATOM_STRIDE+8] -= nz*d;
        w_vir -= r * d;
    }

    st.slots = slots;
    st.scratch.qeq = qs;
    st.scratch.eeqbc = eb;
    (w_vir, true)
}

/// `scene_r_cap` for a slot list moved out of the state.
fn scene_r_cap_slots(st: &State, slots: &[usize], r_cap_pm: f64, y_tail: f64) -> f64 {
    let mut mask = 0u32;
    for &i in slots { mask |= 1 << st.el_idx[i]; }
    let mut r_tail = 0.0f64;
    for a in 0..N_ELEMENTS {
        if mask & (1 << a) == 0 { continue; }
        for b in a..N_ELEMENTS {
            if mask & (1 << b) == 0 { continue; }
            r_tail = r_tail.max(tail_distance_pm(a, b, y_tail));
        }
    }
    r_cap_pm.min(r_tail)
}

/// Header text of an `eeqbc-*` run: the capacitance cutoff of the scene and
/// the elements present (all covered). Allocates; reporting only.
pub fn run_detail(st: &State) -> String {
    let ChargeModel::Eeqbc { r_cap_pm, taper_pm, .. } = st.cfg.charge_model else { return String::new() };
    let r_cap = scene_r_cap(st, r_cap_pm, st.scratch.eeqbc.tab.y_tail);
    let mut mask = 0u32;
    for &i in &st.slots { mask |= 1 << st.el_idx[i]; }
    let els: Vec<&str> = (0..N_ELEMENTS).filter(|&k| mask & (1 << k) != 0).map(|k| crate::layout::EL_SYMS[k]).collect();
    format!("r_cap_pm={r_cap:.1} taper_pm={taper_pm} elements={}", els.join(","))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::{accumulate_forces, find_config, step_frame_inner, Elec, KernelConfig};

    const BOX: f64 = 4000.0;

    fn leak(cfg: KernelConfig) -> &'static KernelConfig { Box::leak(Box::new(cfg)) }

    /// `eeqbc-dsf` (or `base`) with a tight tolerance, for finite differences
    /// and dense comparisons (the preset's 10⁻⁹ leaves FD noise of ~10⁻⁵).
    fn tight(base: &str, elec: Option<Elec>, r_cap_pm: f64) -> &'static KernelConfig {
        let b = *find_config(base).unwrap();
        let ChargeModel::Eeqbc { interval, taper_pm, .. } = b.charge_model else { panic!() };
        leak(KernelConfig {
            name: "eeqbc-test-tight", elec: elec.unwrap_or(b.elec),
            charge_model: ChargeModel::Eeqbc { interval, max_iter: 1000, tol_ev: 1e-12, r_cap_pm, taper_pm }, ..b
        })
    }

    /// State with `atoms` = (element index, position relative to the box
    /// centre, fixed charge) in a 4000 pm box under `cfg`; formal charges from
    /// the fixed charges (D9), then the initial solve.
    fn mol_state(cfg: &'static KernelConfig, atoms: &[(usize, [f64; 3], f64)]) -> State {
        let mut st = State::new();
        st.cfg = cfg;
        st.el_table[..crate::scenes::EL_TABLE.len()].copy_from_slice(&crate::scenes::EL_TABLE);
        st.load_pair_table(&crate::scenes::PAIR_TABLE);
        st.width_pm = BOX; st.height_pm = BOX; st.depth_pm = BOX;
        st.bath_temp = 0.0;
        for (slot, &(el, p, q)) in atoms.iter().enumerate() {
            let b = slot * ATOM_STRIDE;
            let eb = el * EL_STRIDE;
            st.atoms[b..b + 14].copy_from_slice(&[p[0] + BOX / 2.0, p[1] + BOX / 2.0, p[2] + BOX / 2.0, 0.0, 0.0, 0.0,
                0.0, 0.0, 0.0, crate::layout::el_mass(el), q, st.el_table[eb], st.el_table[eb + 1], 0.0]);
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

    /// T42 water geometry (r_e 95.78 pm, θ_e 104.48°, `h2o.r_oh`,
    /// `h2o.theta_hoh`), O first, at `at`, rotated by `phi` about z.
    fn water(at: [f64; 3], phi: f64) -> Vec<(usize, [f64; 3], f64)> {
        let th = 104.48f64.to_radians() / 2.0;
        let r = 95.78;
        let (c, s) = (phi.cos(), phi.sin());
        let h = |sx: f64| { let (x, z) = (sx * r * th.sin(), r * th.cos()); [at[0] + c * x, at[1] + s * x, at[2] + z] };
        vec![(3, at, 0.0), (0, h(1.0), 0.0), (0, h(-1.0), 0.0)]
    }

    fn charges(st: &State) -> Vec<f64> { st.slots.iter().map(|&i| st.atoms[i * ATOM_STRIDE + 10]).collect() }

    // ── Independent dense reference (no cutoff, no taper) ────────────────────

    /// Charges of the untruncated EEQBC model for an isolated cluster
    /// (all pairs, CN and local charge without cutoff), by Gaussian
    /// elimination of the (N+1)×(N+1) system [A 1; 1ᵀ 0][q; λ] = [Cx; Q],
    /// written from the equations of the module docs, independent of `update`.
    fn dense_charges(mol: &[(usize, [f64; 3], f64)], q_tot: f64) -> Vec<f64> {
        let n = mol.len();
        let dist = |a: usize, b: usize| -> f64 {
            (0..3).map(|c| (mol[a].1[c] - mol[b].1[c]).powi(2)).sum::<f64>().sqrt() / BOHR_PM
        };
        let (mut cn, mut ql) = (vec![0.0; n], vec![q_tot / n as f64; n]);
        for i in 0..n {
            for j in 0..n {
                if i == j { continue; }
                let (ei, ej) = (mol[i].0, mol[j].0);
                let rc = rcov(ei) + rcov(ej);
                let f = 0.5 * (1.0 + libm::erf(-CN_EXP * (dist(i, j) - rc) / rc.powf(NORM_EXP)));
                cn[i] += f;
                ql[i] += (PAULING_EN[ej] - PAULING_EN[ei]) / EN_NORM * f;
            }
        }
        let x: Vec<f64> = (0..n).map(|i| { let e = mol[i].0; -CHI[e] + KCNCHI[e] * cn[i] + KQCHI[e] * ql[i] }).collect();
        let w: Vec<f64> = (0..n).map(|i| { let e = mol[i].0; RAD[e] * (1.0 - KCNRAD * cn[i] / AVG_CN[e].powf(NORM_EXP)) }).collect();
        let m = n + 1;
        let mut a = vec![vec![0.0; m + 1]; m];
        for i in 0..n {
            let ei = mol[i].0;
            let mut cii = 0.0;
            for j in 0..n {
                if i == j { continue; }
                let ej = mol[j].0;
                let (r, rv) = (dist(i, j), RVDW_A[ei][ej]);
                let c = (CAP[ei] * CAP[ej]).sqrt() * 0.5 * (1.0 + libm::erf(-KBC * (r - rv) / rv));
                cii += c;
                a[i][j] = -c * libm::erf(r / (w[i] * w[i] + w[j] * w[j]).sqrt()) / r;
                a[i][m] += c * (x[i] - x[j]);
            }
            let hard = ETA[ei] + KQETA[ei] * ql[i] + SQRT_2_OVER_PI / w[i];
            a[i][i] = hard * cii + 1.0;
            a[i][n] = 1.0;
            a[n][i] = 1.0;
        }
        a[n][m] = q_tot;
        for c in 0..m {
            let p = (c..m).max_by(|&u, &v| a[u][c].abs().total_cmp(&a[v][c].abs())).unwrap();
            a.swap(c, p);
            for r in 0..m {
                if r == c { continue; }
                let k = a[r][c] / a[c][c];
                for cc in c..=m { a[r][cc] -= k * a[c][cc]; }
            }
        }
        (0..n).map(|i| a[i][m] / a[i][i]).collect()
    }

    // ── Reference_Dataset (Property 22 stand-in) ─────────────────────────────

    /// The elements with Reference_Dataset entries (the first 16 indices).
    const SYMS: [&str; N_ELEMENTS_V1] = ["H","C","N","O","F","Na","Mg","P","S","Cl","Ar","K","Ca","Fe","Br","I"];
    const DATASET: &str = include_str!("../../../reference/realism.v1.json");
    /// `value` of the dataset entry with this id (the file is 2-space JSON).
    fn dataset_value(id: &str) -> Option<f64> {
        let at = DATASET.find(&format!("\"id\": \"{id}\""))?;
        let rest = &DATASET[at..];
        let end = rest.find("\n    }").unwrap_or(rest.len());
        let v = rest[..end].find("\"value\": ")? + "\"value\": ".len();
        let num: String = rest[v..].chars()
            .take_while(|c| c.is_ascii_digit() || matches!(c, '.' | '-' | 'e' | 'E' | '+')).collect();
        num.parse().ok()
    }

    #[test]
    fn tables_equal_reference_dataset() {
        let tabs: [(&str, &[f64; N_ELEMENTS]); 10] = [("chi", &CHI), ("eta", &ETA), ("rad", &RAD), ("kcnchi", &KCNCHI),
            ("kqchi", &KQCHI), ("kqeta", &KQETA), ("cap", &CAP), ("cov_radii", &COV_RADII_TAB), ("avg_cn", &AVG_CN),
            ("en", &PAULING_EN)];
        for (name, t) in tabs {
            for (e, sym) in SYMS.iter().enumerate() {
                let id = format!("eeqbc.{name}.{sym}");
                assert_eq!(dataset_value(&id), Some(t[e]), "{id}");
            }
        }
        for a in 0..N_ELEMENTS {
            for b in 0..N_ELEMENTS { assert_eq!(RVDW_A[a][b], RVDW_A[b][a]); }
        }
        for a in 0..N_ELEMENTS_V1 {
            for b in 0..N_ELEMENTS_V1 {
                let (x, y) = if a <= b { (a, b) } else { (b, a) };
                let id = format!("eeqbc.rvdw.{}-{}", SYMS[x], SYMS[y]);
                assert_eq!(dataset_value(&id), Some(RVDW_A[a][b]), "{id}");
            }
        }
        for (id, v) in [("kcnrad", KCNRAD), ("kbc", KBC), ("cutoff", CN_CUTOFF_BOHR), ("cn_exp", CN_EXP),
                        ("norm_exp", NORM_EXP), ("en_norm", EN_NORM), ("bohr", BOHR_PM), ("hartree", HARTREE_EV)] {
            assert_eq!(dataset_value(&format!("eeqbc.const.{id}")), Some(v), "eeqbc.const.{id}");
        }
    }

    #[test]
    fn tail_rule_and_taper() {
        let y = tail_y();
        assert!((0.5 * libm::erfc(y) - 1e-6).abs() < 1e-15 && (y - 3.361179).abs() < 1e-5, "y* {y}");
        // r_tail of H–H, H–O below R_CUT; O–O, Na–Cl above (cut at 800 pm).
        assert!((tail_distance_pm(0, 0, y) - 762.4).abs() < 0.1);
        assert!(tail_distance_pm(0, 3, y) < R_CUT && tail_distance_pm(3, 3, y) > R_CUT && tail_distance_pm(5, 9, y) > R_CUT);
        let r = |e: usize| 0.5 * libm::erfc(KBC * (R_CUT - RVDW_A[e / 16][e % 16] * BOHR_PM) / (RVDW_A[e / 16][e % 16] * BOHR_PM));
        assert!(r(5 * 16 + 9) > 1e-4 && r(5 * 16 + 5) > 1e-3 && r(12 * 16 + 12) > 1e-2, "Na/Cl/Ca tails");
        // The taper is C²: value and slope continuous at both ends.
        for (a, b) in [(750.0 - 1e-9, 750.0 + 1e-9), (800.0 - 1e-9, 800.0 + 1e-9)] {
            let (ta, da) = taper(a, 800.0, 50.0);
            let (tb, db) = taper(b, 800.0, 50.0);
            assert!((ta - tb).abs() < 1e-12 && (da - db).abs() < 1e-9, "{a}: {ta} {tb} {da} {db}");
        }
    }

    #[test]
    fn total_charge_is_conserved() {
        // Req 21.14, 21.15 (Property 8 examples): Σq = Σ formal within 1e-9 e
        // for clusters with net charge, under DSF and Ewald, after frames.
        let mut s = 0x9e37_79b9_7f4a_7c15u64;
        let mut rnd = || { s ^= s << 13; s ^= s >> 7; s ^= s << 17; (s >> 11) as f64 / (1u64 << 53) as f64 };
        for cfg in ["eeqbc-dsf", "eeqbc-ewald"] {
            for trial in 0..6 {
                let mut atoms = Vec::new();
                for k in 0..(4 + trial) {
                    atoms.extend(water([rnd() * 900.0 - 450.0, rnd() * 900.0 - 450.0, rnd() * 900.0 - 450.0], rnd() * 6.0));
                    if k % 2 == 0 { atoms.push((5, [rnd() * 900.0 - 450.0, rnd() * 900.0 - 450.0, 600.0 + 80.0 * k as f64], 1.0)); }
                }
                atoms.push((9, [700.0, 700.0, -600.0], -1.0));
                let mut st = mol_state(find_config(cfg).unwrap(), &atoms);
                let want: f64 = st.slots.iter().map(|&i| st.formal[i] as f64).sum();
                assert!(want != 0.0, "net charge");
                for f in 0..4 {
                    let q: f64 = charges(&st).iter().sum();
                    assert!((q - want).abs() < 1e-9, "{cfg} trial {trial} frame {f}: Σq {q} vs {want}");
                    step_frame_inner(&mut st);
                }
                assert_eq!((st.qeq.fails, st.qeq.adj_fails), (0, 0), "{cfg} trial {trial}");
            }
        }
    }

    #[test]
    fn cutoff_solve_matches_dense_solve() {
        // H₂O, gas-phase NaCl (236.08 pm, `bond.Cl-Na.r`) and an NaCl pair
        // with two waters, all within 750 pm (no taper active): the CG charges
        // of the pair-list model equal the untruncated dense solve.
        let cfg = tight("eeqbc-dsf", Some(Elec::Bare), R_CUT);
        let nacl = vec![(5, [0.0; 3], 1.0), (9, [236.08, 0.0, 0.0], -1.0)];
        let mut hydrated = nacl.clone();
        hydrated.extend(water([-150.0, 220.0, 0.0], 0.4));
        hydrated.extend(water([300.0, -180.0, 50.0], 2.0));
        for (name, mol) in [("H2O", water([0.0; 3], 0.0)), ("NaCl", nacl), ("NaCl+2H2O", hydrated)] {
            let st = mol_state(cfg, &mol);
            assert_eq!((st.qeq.fails, st.qeq.solves), (0, 1), "{name}");
            let want = dense_charges(&mol, 0.0);
            let got = charges(&st);
            let err = got.iter().zip(&want).map(|(a, b)| (a - b).abs()).fold(0.0, f64::max);
            println!("dense vs cutoff {name}: max|Δq| = {err:.2e}  q = {got:.4?}");
            assert!(err < 1e-8, "{name}: {got:?} vs {want:?}");
        }
    }

    #[test]
    fn isolated_water_charges() {
        // Req 21.12 (q_H = −q_O/2) and the sign; the band check against the
        // Reference_Dataset is reported (task 5.34.3 gates it).
        let st = mol_state(find_config("eeqbc-dsf").unwrap(), &water([0.0; 3], 0.0));
        assert_eq!(sqe_model(&st), "eeqbc");
        let q = charges(&st);
        println!("isolated H2O under eeqbc-dsf: q_O {:.4} q_H {:.4} {:.4}", q[0], q[1], q[2]);
        assert!(q[0] < -0.2 && q[1] > 0.1, "{q:?}");
        assert!((q[1] + q[0] / 2.0).abs() < 1e-9 && (q[2] + q[0] / 2.0).abs() < 1e-9, "{q:?}");
        assert!(q.iter().sum::<f64>().abs() < 1e-12);
    }

    fn sqe_model(st: &State) -> &'static str { super::super::sqe::model_used(st) }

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

    /// The Charge_Model part of −∇E against central differences, with a solve
    /// at every evaluation (`solve`, the charge response through the adjoint)
    /// or at fixed charges. The part is the difference to `baseline` with zero
    /// charges at the same positions (same bonded and LJ terms).
    fn fd_check(st: &mut State, solve: bool, tol: f64) -> f64 {
        let atoms: Vec<(usize, [f64; 3], f64)> = st.slots.iter().map(|&i| (st.el_idx[i],
            [0, 1, 2].map(|c| st.atoms[i * ATOM_STRIDE + c] - BOX / 2.0), 0.0)).collect();
        // `baseline-pre-hb`: the `baseline` before the task 5.31 fold, whose
        // bonded terms equal the `eeqbc-*` presets' (`baseline` now damps
        // intermolecular H···O in the overcoordination sum).
        let mut base = mol_state(find_config("baseline-pre-hb").unwrap(), &atoms);
        let q0 = charges(st);
        let (_, f) = eval(st, solve);
        let (_, fb) = eval(&mut base, false);
        let h = 1e-3;
        let slots = st.slots.clone();
        let mut k = 0;
        let mut fmax = 0.0f64;
        for &i in &slots {
            for c in 0..3 {
                let x0 = st.atoms[i * ATOM_STRIDE + c];
                let mut e = [0.0; 2];
                for (n, x) in [x0 + h, x0 - h].into_iter().enumerate() {
                    st.atoms[i * ATOM_STRIDE + c] = x;
                    base.atoms[i * ATOM_STRIDE + c] = x;
                    if !solve { for (s, &qq) in slots.iter().zip(&q0) { st.atoms[s * ATOM_STRIDE + 10] = qq; } }
                    e[n] = eval(st, solve).0 - eval(&mut base, false).0;
                }
                st.atoms[i * ATOM_STRIDE + c] = x0;
                base.atoms[i * ATOM_STRIDE + c] = x0;
                let fd = -(e[0] - e[1]) / (2.0 * h);
                let df = f[k] - fb[k];
                fmax = fmax.max(df.abs());
                assert!((df - fd).abs() <= tol * df.abs().max(1.0), "slot {i} axis {c}: F {df} vs FD {fd} (solve {solve})");
                k += 1;
            }
        }
        if !solve { for (s, &qq) in slots.iter().zip(&q0) { st.atoms[s * ATOM_STRIDE + 10] = qq; } }
        assert_eq!(st.qeq.adj_fails, 0);
        fmax
    }

    #[test]
    fn forces_match_energy_derivative() {
        // Property 12 examples: water dimer, and Na⁺ + Cl⁻ with two waters,
        // under DSF and Ewald; with the response (solve at every evaluation)
        // and at fixed charges (the width term only).
        let mut dimer = water([0.0; 3], 0.0);
        dimer.extend(water([290.0, 30.0, -20.0], 1.9));
        let mut ions = vec![(5, [0.0; 3], 1.0), (9, [330.0, 40.0, 0.0], -1.0)];
        ions.extend(water([-120.0, 200.0, 30.0], 0.4));
        ions.extend(water([430.0, -220.0, 60.0], 2.0));
        for base in ["eeqbc-dsf", "eeqbc-ewald"] {
            for (name, mol) in [("dimer", &dimer), ("NaCl+2H2O", &ions)] {
                let mut st = mol_state(tight(base, None, R_CUT), mol);
                let f1 = fd_check(&mut st, true, 1e-6);
                let f0 = fd_check(&mut st, false, 1e-6);
                println!("FD {base} {name}: max|F_cm| response {f1:.3}, fixed q {f0:.3} kJ/mol/pm");
            }
        }
    }

    #[test]
    fn continuous_across_capacitance_cutoff() {
        // Req 21.16: a water dimer pulled through a capacitance cutoff of
        // 500 pm (test preset; taper 450–500 pm) and through R_CUT = 800 pm
        // (preset cutoff, CN and pair-list end): FD forces hold inside the
        // taper, and charges and energy are continuous across the end.
        let cases: [(f64, &[f64]); 2] = [(500.0, &[460.0, 480.0, 495.0, 505.0]), (R_CUT, &[770.0, 790.0, 799.0])];
        for (r_cap, oo) in cases {
            let cfg = tight("eeqbc-dsf", None, r_cap);
            for &d in oo {
                let mut mol = water([0.0; 3], 0.0);
                mol.extend(water([d, 0.0, 0.0], 3.0));
                let mut st = mol_state(cfg, &mol);
                fd_check(&mut st, true, 1e-6);
            }
            let at = |d: f64| {
                let mut mol = water([0.0; 3], 0.0);
                mol.extend(water([d, 0.0, 0.0], 3.0));
                let mut st = mol_state(cfg, &mol);
                let (e, _) = eval(&mut st, true);
                (e, charges(&st))
            };
            let (ea, qa) = at(r_cap - 1e-6);
            let (eb, qb) = at(r_cap + 1e-6);
            let dq = qa.iter().zip(&qb).map(|(a, b)| (a - b).abs()).fold(0.0, f64::max);
            assert!(dq < 1e-9 && (ea - eb).abs() < 1e-6, "r_cap {r_cap}: Δq {dq:e}, ΔE {}", ea - eb);
        }
    }

    fn loaded(cfg: &str, scene: &str) -> State {
        let mut st = State::new();
        st.set_config(cfg).unwrap();
        assert!(crate::scenes::load_scene_by_id(&mut st, scene), "scene {scene}");
        st
    }

    #[test]
    fn cg_converges_on_condensed_scenes() {
        // Req 21.6, 21.7: the charge and adjoint solves converge within
        // `max_iter` on the condensed and ionic scenes, Σq = Q every frame.
        for (cfg, scene) in [("eeqbc-dsf", "water_liquid"), ("eeqbc-dsf", "neutralization_3d"), ("eeqbc-dsf", "nacl_dissolve_3d"),
                             ("eeqbc-dsf", "caf2_control"), ("eeqbc-dsf", "caf2_precipitate"), ("eeqbc-ewald", "nacl_dissolve_3d"),
                             ("eeqbc-ewald", "water_liquid")] {
            let mut st = loaded(cfg, scene);
            assert_eq!(sqe_model(&st), "eeqbc");
            let ChargeModel::Eeqbc { max_iter, .. } = st.cfg.charge_model else { panic!() };
            let want: f64 = st.slots.iter().map(|&i| st.formal[i] as f64).sum();
            for f in 0..8 {
                step_frame_inner(&mut st);
                let q: f64 = charges(&st).iter().sum();
                assert!((q - want).abs() < 1e-9, "{cfg} {scene} frame {f}: Σq {q} vs {want}");
            }
            let s = st.qeq;
            assert_eq!((s.fails, s.adj_fails), (0, 0), "{cfg} {scene}");
            assert!(s.iters_max < max_iter as u32 && s.adj_iters_max < max_iter as u32, "{cfg} {scene}: {s:?}");
        }
    }

    #[test]
    fn failure_keeps_previous_charges() {
        let fail = leak(KernelConfig {
            name: "eeqbc-test-fail",
            charge_model: ChargeModel::Eeqbc { interval: 6, max_iter: 2, tol_ev: 0.0, r_cap_pm: R_CUT, taper_pm: 50.0 },
            ..*find_config("eeqbc-dsf").unwrap()
        });
        let mut st = loaded("eeqbc-dsf", "water_cluster");
        step_frame_inner(&mut st);
        st.cfg = fail;
        let ov = st.overflow;
        st.qeq_due = true;
        let before = charges(&st);
        accumulate_forces(&mut st);
        assert_eq!(charges(&st), before);
        assert_eq!((st.overflow, st.qeq.fail_frame, st.qeq.iters_last), (ov + 1, 1, 2));
    }

    #[test]
    fn invariant_under_rigid_motion_and_noble_gas_is_ordinary() {
        // Req 21.4 example; Ar is an ordinary atom with a small charge.
        let cfg = tight("eeqbc-dsf", Some(Elec::Bare), R_CUT);
        let mut mol = water([0.0; 3], 0.0);
        mol.push((10, [0.0, 330.0, 40.0], 0.0));
        let a = charges(&mol_state(cfg, &mol));
        let (c, s) = (0.6f64.cos(), 0.6f64.sin());
        let rot: Vec<_> = mol.iter().map(|&(e, p, q)| (e, [c * p[0] - s * p[1] + 123.0, s * p[0] + c * p[1] - 77.0, p[2] + 31.0], q)).collect();
        let b = charges(&mol_state(cfg, &rot));
        for (x, y) in a.iter().zip(&b) { assert!((x - y).abs() < 1e-9, "{x} vs {y}"); }
        println!("Ar next to water: q_Ar = {:.5}", a[3]);
        assert!(a[3] != 0.0 && a[3].abs() < 0.1);
    }
}
