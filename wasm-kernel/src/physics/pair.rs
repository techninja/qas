// QAS physics — pure pair and angle terms (design "physics/pair.rs", Req 5, 10).
//
// No `State` access and no `F_MAX` clamp: callers clamp, so these functions can
// be checked against finite differences of their energies.
//
// Sign convention for radial forces: the returned value is −dE/dr, so a
// positive value is repulsive. `forces.rs` applies `n·f` to atom i with
// n = (r_j − r_i)/r and therefore negates repulsive terms at the call site.
//
// The arithmetic in each force function is written in exactly the operation
// order of the pre-refactor `forces.rs` (commit 40a8639): the golden test
// compares output byte for byte (golden re-recorded 2026-11-22 after the
// libm:: switch), so do not reassociate or fuse.
use super::config::NbSet;
use super::types::bond_order_sigma;

/// Lower clamp on the Morse exponent u = α(r − r0). Below it the force is held
/// constant (the energy continues linearly).
pub const MORSE_U_MIN: f64 = -1.15;
/// LJ inner flattening: for r < `LJ_INNER_FRAC`·σ the force is held constant.
pub const LJ_INNER_FRAC: f64 = 0.7;
/// LJ cutoff: force and energy are 0 for r ≥ `LJ_CUT_FRAC`·σ (unshifted).
pub const LJ_CUT_FRAC: f64 = 3.5;
/// Coulomb softening a (pm²) in 1/((r² + a)·r).
pub const COUL_SOFT: f64 = 400.0;

#[inline]
fn morse_eu(r: f64, r0: f64, al_pm: f64) -> f64 {
    let u = (al_pm * (r - r0)).max(MORSE_U_MIN);
    libm::exp(-u)
}

/// Combined Morse force 2αDe·s·e^{-u}(e^{-u} − BO_σ) (−dE/dr at fixed BO_σ).
/// Bit-identical to the pre-refactor expression; equals the sum of
/// [`morse_split`] up to rounding (Req 10.2).
#[inline]
pub fn morse_force(r: f64, de: f64, r0: f64, al_pm: f64, bo_s: f64, scale: f64) -> f64 {
    let eu = morse_eu(r, r0, al_pm);
    2.0 * al_pm * de * scale * eu * (eu - bo_s)
}

/// Morse force split into (pauli, covalent) (Req 10.1):
/// pauli = 2αDe·s·e^{-2u} (repulsive, ≥ 0), covalent = −2αDe·s·BO_σ·e^{-u}.
#[inline]
pub fn morse_split(r: f64, de: f64, r0: f64, al_pm: f64, bo_s: f64, scale: f64) -> (f64, f64) {
    let eu = morse_eu(r, r0, al_pm);
    let k = 2.0 * al_pm * de * scale;
    (k * eu * eu, -k * bo_s * eu)
}

/// Morse energy De·(e^{-2u} − 2·BO_σ·e^{-u}) at fixed BO_σ, unscaled (multiply
/// by `morse_scale` to match a scaled force). For u below `MORSE_U_MIN` it
/// continues linearly so that −dE/dr equals [`morse_force`] everywhere.
pub fn morse_energy(r: f64, de: f64, r0: f64, al_pm: f64, bo_s: f64) -> f64 {
    let u = al_pm * (r - r0);
    if u >= MORSE_U_MIN {
        let eu = libm::exp(-u);
        return de * (eu * eu - 2.0 * bo_s * eu);
    }
    let r_c = r0 + MORSE_U_MIN / al_pm;
    let eu = libm::exp(-MORSE_U_MIN);
    let e_c = de * (eu * eu - 2.0 * bo_s * eu);
    e_c + morse_force(r_c, de, r0, al_pm, bo_s, 1.0) * (r_c - r)
}

/// Conservative_Pair_Force (D3, Req 5.2): the exact −dV/dr of
/// V(r) = De·[e^{-2u} − 2·BO_σ(r)·e^{-u}] with BO_σ = [`bond_order_sigma`],
/// unscaled (multiply by `morse_scale`). It adds the term the Current_Pair_Force
/// drops, 2De·e^{-u}·dBO_σ/dr with dBO_σ/dr = −2·ABO·s/r0·BO_σ, s = (r − r0)/r0,
/// which is nonzero only for r0 < r < 2.4·r0 and is attractive there.
///
/// The matching energy is `morse_energy(r, de, r0, al_pm, bond_order_sigma(r, r0))`.
/// Below the `MORSE_U_MIN` clamp (r < r0, so BO_σ ≡ 1) both are the linear
/// continuation. V is not continuous at the Pair_Cutoff 2.4·r0, where BO_σ steps
/// from e^{-ABO·1.4²} ≈ 1.05e-3 to 0; the force there is −dV/dr on each side and
/// the step (≈ 2De·1.05e-3·e^{-u}) is a residual energy jump per crossing.
#[inline]
pub fn morse_force_conservative(r: f64, de: f64, r0: f64, al_pm: f64) -> f64 {
    let bo_s = bond_order_sigma(r, r0);
    let eu = morse_eu(r, r0, al_pm);
    let f = 2.0 * al_pm * de * eu * (eu - bo_s);
    if r <= r0 || bo_s == 0.0 { return f; }
    let s = (r - r0) / r0;
    let dbo_dr = -2.0 * super::types::ABO * s / r0 * bo_s;
    f + 2.0 * de * eu * dbo_dr
}

/// Pair_Cutoff of BO_σ as a multiple of r0 (`bond_order_sigma`).
pub const BO_CUT_FRAC: f64 = 2.4;
/// Default `morse-taper` window (G23), fractions of r0: the C² switch on BO_σ
/// starts at 2·r0 and reaches 0 at the Pair_Cutoff 2.4·r0. BO_σ(2·r0) =
/// e^{-3.5} ≈ 0.03, so this window only reshapes the last 3% of the bond order.
pub const TAPER_START_FRAC: f64 = 2.0;
pub const TAPER_END_FRAC: f64 = BO_CUT_FRAC;

/// C² switching function (smootherstep) S(r) and dS/dr: 1 for r ≤ r_s =
/// `ts`·r0, 0 for r ≥ r_c = `te`·r0, and S = 1 − 10t³ + 15t⁴ − 6t⁵ with
/// t = (r − r_s)/(r_c − r_s) between, so S, S′ and S″ are continuous at both
/// ends. Requires 1 < ts < te ≤ `BO_CUT_FRAC`.
#[inline]
pub fn taper_switch(r: f64, r0: f64, ts: f64, te: f64) -> (f64, f64) {
    let (rs, rc) = (ts * r0, te * r0);
    if r <= rs { return (1.0, 0.0); }
    if r >= rc { return (0.0, 0.0); }
    let w = rc - rs;
    let t = (r - rs) / w;
    let t2 = t * t;
    let s = 1.0 - t2 * t * (10.0 - 15.0 * t + 6.0 * t2);
    let ds = -30.0 * t2 * (1.0 - t) * (1.0 - t) / w;
    (s, ds)
}

/// Tapered σ bond order B(r) = BO_σ(r)·S(r) and dB/dr ([`taper_switch`]).
/// Equals BO_σ for r ≤ ts·r0 and goes to 0 with zero slope and curvature at
/// te·r0 (≤ the Pair_Cutoff), so there is no BO step (G23).
#[inline]
pub fn bond_order_sigma_tapered(r: f64, r0: f64, ts: f64, te: f64) -> (f64, f64) {
    if r <= r0 { return (1.0, 0.0); }
    let (s, ds) = taper_switch(r, r0, ts, te);
    if s == 0.0 { return (0.0, 0.0); }
    let bo = bond_order_sigma(r, r0);
    let dbo = -2.0 * super::types::ABO * ((r - r0) / r0) / r0 * bo;
    (bo * s, dbo * s + bo * ds)
}

/// `morse-taper` pair energy (G22 + G23), unscaled:
/// V(r) = De·(x² − 2x) with x = B(r)·e^{-u}, B = [`bond_order_sigma_tapered`].
/// For r ≤ r0 (B ≡ 1) this is the ordinary Morse wall, linear below the
/// `MORSE_U_MIN` clamp exactly as [`morse_energy`]. For r > r0 the Pauli term
/// De·e^{-2u} is weighted by B², like the attraction is by B, so x falls
/// monotonically from 1 to 0 and V rises monotonically from −De to 0: no
/// barrier, well depth exactly De at r0, same curvature 2α²De at r0 (B′(r0) = 0),
/// and V = F = 0 at and beyond te·r0. `(ts, te)` is the taper window
/// ([`taper_switch`]); the default is (`TAPER_START_FRAC`, `TAPER_END_FRAC`).
#[inline]
pub fn morse_energy_taper(r: f64, de: f64, r0: f64, al_pm: f64, ts: f64, te: f64) -> f64 {
    if r <= r0 { return morse_energy(r, de, r0, al_pm, 1.0); }
    let (b, _) = bond_order_sigma_tapered(r, r0, ts, te);
    if b == 0.0 { return 0.0; }
    let x = b * libm::exp(-al_pm * (r - r0));
    de * (x * x - 2.0 * x)
}

/// −dV/dr of [`morse_energy_taper`], unscaled (multiply by `morse_scale`):
/// for r > r0, −2De·(x − 1)·e^{-u}·(B′ − αB) (attractive, ≤ 0); for r ≤ r0 the
/// fixed-BO Morse force at BO_σ = 1 (= [`morse_force_conservative`] there).
#[inline]
pub fn morse_force_taper(r: f64, de: f64, r0: f64, al_pm: f64, ts: f64, te: f64) -> f64 {
    if r <= r0 { return morse_force(r, de, r0, al_pm, 1.0, 1.0); }
    let (b, db) = bond_order_sigma_tapered(r, r0, ts, te);
    if b == 0.0 { return 0.0; }
    let eu = libm::exp(-al_pm * (r - r0));
    let x = b * eu;
    -2.0 * de * (x - 1.0) * eu * (db - al_pm * b)
}

/// dBO_π/dr of [`bond_order_pi`](super::types::bond_order_pi)
/// BO_π = exp(p_bo3·(r/r_π)^p_bo4): BO_π·p_bo3·p_bo4·(r/r_π)^p_bo4 / r.
/// 0 when the pair has no π term (r_π < 1). Used by `valence-pi` (G26).
#[inline]
pub fn bond_order_pi_deriv(r: f64, r_pi: f64, p_bo3: f64, p_bo4: f64) -> f64 {
    if r_pi < 1.0 { return 0.0; }
    let x = libm::pow(r / r_pi, p_bo4);
    libm::exp(p_bo3 * x) * p_bo3 * p_bo4 * x / r
}

/// C² smootherstep on [0, 1]: (S, dS/dx), S = 0 for x ≤ 0, 1 for x ≥ 1,
/// S = 10x³ − 15x⁴ + 6x⁵ between.
#[inline]
pub fn smoothstep01(x: f64) -> (f64, f64) {
    if x <= 0.0 { return (0.0, 0.0); }
    if x >= 1.0 { return (1.0, 0.0); }
    let x2 = x * x;
    (x2 * x * (10.0 - 15.0 * x + 6.0 * x2), 30.0 * x2 * (1.0 - x) * (1.0 - x))
}

/// `oo-blend` (24.5) free-valence factor of one O atom of an O–O pair:
/// f(o) = S((1 − o)/w) with o = Σ_{k≠j} B_ik the tapered σ bond order of O_i
/// to every atom except its O–O partner j, S = [`smoothstep01`] and window
/// 0 < w ≤ 1. Returns (f, df/do). f = 1 for o ≤ 1 − w (a bare O: O₂ keeps
/// its double bond), f = 0 once the O has one other full bond (H₂O₂, HO₂,
/// the middle O of O₃: single bond). w < 1 delays the switch so the new bond
/// is mostly formed before the O–O bond gives up its π energy.
#[inline]
pub fn oo_free_valence(o: f64, w: f64) -> (f64, f64) {
    let (s, ds) = smoothstep01((1.0 - o) / w);
    (s, -ds / w)
}

/// `hoh-bonus` (24.5) angular factor G(c) = exp(−k₂(c − c₀)²) of the H–O–H
/// valence-angle bonus, c = cos θ, and dG/dc. G = 1 at θ₀; the bonus
/// −E_s·B₁·B₂·G has harmonic bending constant 2·E_s·k₂·sin²θ₀ (kJ/mol/rad²).
#[inline]
pub fn hoh_angle_factor(c: f64, c0: f64, k2: f64) -> (f64, f64) {
    let d = c - c0;
    let g = libm::exp(-k2 * d * d);
    (g, -2.0 * k2 * d * g)
}

/// Energy of the H–O–H bonus for O-centred arm vectors `a`, `b` (pm) with
/// tapered σ bond orders `ba`, `bb`: −E_s·B_a·B_b·G(cos θ).
pub fn hoh_bonus_energy(a: [f64; 3], b: [f64; 3], ba: f64, bb: f64, e_s: f64, c0: f64, k2: f64) -> f64 {
    let ra = (a[0]*a[0] + a[1]*a[1] + a[2]*a[2]).sqrt();
    let rb = (b[0]*b[0] + b[1]*b[1] + b[2]*b[2]).sqrt();
    let c = (a[0]*b[0] + a[1]*b[1] + a[2]*b[2]) / (ra * rb);
    -e_s * ba * bb * hoh_angle_factor(c, c0, k2).0
}

/// Forces (−∇E) on the two H atoms of [`hoh_bonus_energy`], given the arm
/// vectors from O, their lengths, the bond orders and their r-derivatives.
/// The force on O is minus their sum.
#[inline]
#[allow(clippy::too_many_arguments)]
pub fn hoh_bonus_forces(a: [f64; 3], ra: f64, ba: f64, dba: f64,
                        b: [f64; 3], rb: f64, bb: f64, dbb: f64,
                        e_s: f64, c0: f64, k2: f64) -> ([f64; 3], [f64; 3]) {
    let u = [a[0] / ra, a[1] / ra, a[2] / ra];
    let v = [b[0] / rb, b[1] / rb, b[2] / rb];
    let c = u[0]*v[0] + u[1]*v[1] + u[2]*v[2];
    let (g, dg) = hoh_angle_factor(c, c0, k2);
    let (ka, kb) = (e_s * dba * bb * g, e_s * ba * dbb * g);
    let kc = e_s * ba * bb * dg;
    let mut fa = [0.0; 3]; let mut fb = [0.0; 3];
    for x in 0..3 {
        fa[x] = ka * u[x] + kc * (v[x] - c * u[x]) / ra;
        fb[x] = kb * v[x] + kc * (u[x] - c * v[x]) / rb;
    }
    (fa, fb)
}

/// Per-element non-bonded parameters for both non-bonded sets (G1).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ElParams {
    /// LJ σ (pm), `LegacyLB`.
    pub sigma: f64,
    /// LJ ε (kJ/mol), `LegacyLB`.
    pub epsilon: f64,
    /// UFF x1: LJ minimum distance (pm), `UffGeometric`.
    pub x1: f64,
    /// UFF D1: LJ well depth (kJ/mol), `UffGeometric`.
    pub d1: f64,
}
/// 2^{1/6}: ratio of the LJ minimum distance to σ.
pub const TWO_POW_SIXTH: f64 = 1.122_462_048_309_373;
/// Mixed LJ (σ_ij, ε_ij).
/// * `LegacyLB`: σ_ij = (σ_i + σ_j)/2, ε_ij = √(ε_i·ε_j).
/// * `UffGeometric` (Rappé et al. 1992, Eq. 21): x_ij = √(x1_i·x1_j),
///   σ_ij = x_ij / 2^{1/6}, ε_ij = √(D1_i·D1_j).
#[inline]
pub fn lj_mix(set: NbSet, a: &ElParams, b: &ElParams) -> (f64, f64) {
    match set {
        NbSet::LegacyLB => ((a.sigma + b.sigma) * 0.5, (a.epsilon * b.epsilon).sqrt()),
        NbSet::UffGeometric => ((a.x1 * b.x1).sqrt() / TWO_POW_SIXTH, (a.d1 * b.d1).sqrt()),
    }
}
/// G4 smooth LJ weight: 0 for excluded pairs, else clamp(1 − BO, 0, 1).
/// Continuous in BO, so there is no step at any BO threshold.
#[inline]
pub fn lj_weight(bo: f64, excluded: bool) -> f64 {
    if excluded { 0.0 } else { (1.0 - bo).clamp(0.0, 1.0) }
}

/// LJ force (4ε/r)(12(σ/r)^12 − 6(σ/r)^6) = −dE/dr, with r floored at
/// `LJ_INNER_FRAC`·σ and 0 at r ≥ `LJ_CUT_FRAC`·σ. Unweighted.
#[inline]
pub fn lj_force(r: f64, sig: f64, eps: f64) -> f64 {
    if r >= sig * LJ_CUT_FRAC { return 0.0; }
    let safe = r.max(sig * LJ_INNER_FRAC);
    let sr = sig / safe; let sr6 = sr.powi(6);
    (4.0 * eps / safe) * (12.0*sr6*sr6 - 6.0*sr6)
}

/// LJ energy 4ε((σ/r)^12 − (σ/r)^6), linear below `LJ_INNER_FRAC`·σ and 0 at
/// r ≥ `LJ_CUT_FRAC`·σ, consistent with [`lj_force`].
pub fn lj_energy(r: f64, sig: f64, eps: f64) -> f64 {
    if r >= sig * LJ_CUT_FRAC { return 0.0; }
    let r_in = sig * LJ_INNER_FRAC;
    let at = |x: f64| { let sr6 = (sig / x).powi(6); 4.0 * eps * (sr6 * sr6 - sr6) };
    if r >= r_in { at(r) } else { at(r_in) + lj_force(r_in, sig, eps) * (r_in - r) }
}

/// G7/D4 overcoordination inner stiffness k_over_in (kJ/mol/pm per unit Δ).
/// Comparable to the Morse stiffness scale 2αDe ≈ 17–40 kJ/mol/pm.
pub const K_OVER_IN: f64 = 50.0;

/// G7/D4 overcoordination restoring force inside r0:
/// `k·Δ·(r0 − r)/r0` for r < r0 and Δ > 0, else 0. Returned as −dE/dr at
/// fixed Δ, so positive is repulsive. Vanishes at r = r0 and at Δ = 0.
#[inline]
pub fn overcoord_inner_force(r: f64, r0: f64, delta: f64, k: f64) -> f64 {
    if r >= r0 || delta <= 0.0 { return 0.0; }
    k * delta * (r0 - r) / r0
}

/// Energy of [`overcoord_inner_force`] at fixed Δ: ½·k·Δ·(r0 − r)²/r0 for
/// r < r0 and Δ > 0, else 0.
#[inline]
pub fn overcoord_inner_energy(r: f64, r0: f64, delta: f64, k: f64) -> f64 {
    if r >= r0 || delta <= 0.0 { return 0.0; }
    0.5 * k * delta * (r0 - r) * (r0 - r) / r0
}

/// `overcoord-linear` (G27) onset width δ of [`overcoord_linear_energy`].
pub const OVER_LIN_DELTA: f64 = 0.05;

/// G27 linear-onset overcoordination energy k·Δ²/(Δ + δ) for Δ > 0, else 0
/// (δ = `dl`, `KernelConfig::over_lin_delta`, default `OVER_LIN_DELTA`). Quadratic for Δ ≪ δ (C¹ at Δ = 0) and ≈ k·Δ for
/// Δ ≫ δ, so a small partial bond to a saturated atom costs about k per unit
/// BO, which outweighs the Morse gain 2De·e^{-u} per unit BO of a stretched
/// pair. The ReaxFF form k·Δ²/(1 + c·Δ) is only quadratic there, so a
/// saturated atom still attracts (H₃, H₃O, the 1-3 H···H in water).
#[inline]
pub fn overcoord_linear_energy(d: f64, k: f64, dl: f64) -> f64 {
    if d <= 0.0 { return 0.0; }
    k * d * d / (d + dl)
}

/// dE/dΔ of [`overcoord_linear_energy`]: k·Δ(Δ + 2δ)/(Δ + δ)².
#[inline]
pub fn overcoord_linear_de(d: f64, k: f64, dl: f64) -> f64 {
    if d <= 0.0 { return 0.0; }
    let q = d + dl;
    k * d * (d + 2.0 * dl) / (q * q)
}

/// G39 `hb-intermol` (task 5.31): the share g(B) = w(x)·B of an intermolecular
/// H···O σ bond order B that enters the overcoordination sum, and dg/dB.
/// x = (B − `lo`)/(BO_ON − `lo`) clamped to [0, 1] and w the C² smootherstep
/// 10x³ − 15x⁴ + 6x⁵, so g = 0 for B ≤ `lo` and g = B with g′ = 1 at
/// B = BO_ON, where the pair becomes a BO_Graph edge and is counted in full.
/// Requires 0 ≤ `lo` < BO_ON.
#[inline]
pub fn hb_damp(b: f64, lo: f64) -> (f64, f64) {
    let span = super::types::BO_ON - lo;
    let x = (b - lo) / span;
    if x <= 0.0 { return (0.0, 0.0); }
    if x >= 1.0 { return (b, 1.0); }
    let x2 = x * x;
    let w = x2 * x * (10.0 - 15.0 * x + 6.0 * x2);
    let dw = 30.0 * x2 * (1.0 - x) * (1.0 - x) / span;
    (w * b, w + b * dw)
}

/// Softened Coulomb force K·q_i·q_j / ((r² + a)·r) = −dE/dr, r = √r².
/// Positive (repulsive) for like charges.
#[inline]
pub fn coulomb_force(r2: f64, qi: f64, qj: f64) -> f64 {
    let r = r2.sqrt();
    (super::types::K_COUL * qi * qj) / ((r2 + COUL_SOFT) * r)
}

/// Energy consistent with [`coulomb_force`]:
/// E = K·q_i·q_j/(2a) · ln((r² + a)/r²), which → 0 as r → ∞.
pub fn coulomb_energy(r2: f64, qi: f64, qj: f64) -> f64 {
    super::types::K_COUL * qi * qj / (2.0 * COUL_SOFT) * libm::log((r2 + COUL_SOFT) / r2)
}

/// UFF cosine angle parameters with the BO gate's equilibrium bond lengths.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct AngleParams {
    pub cos0: f64,
    pub sin2: f64,
    pub kth: f64,
    /// Equilibrium B–A bond length (pm).
    pub r0_ba: f64,
    /// Equilibrium B–C bond length (pm).
    pub r0_bc: f64,
}

/// BO-gated UFF cosine angle forces for A–B–C with B the centre.
/// Positions must already be minimum-imaged relative to `b`.
/// Returns forces on [A, B, C], or `None` when the gate BO_BA·BO_BC < 1e-6.
#[inline]
pub fn angle_forces(a: [f64; 3], b: [f64; 3], c: [f64; 3], p: &AngleParams) -> Option<[[f64; 3]; 3]> {
    let (jx, jy, jz) = (a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    let (kx, ky, kz) = (c[0] - b[0], c[1] - b[1], c[2] - b[2]);
    let rj = (jx*jx+jy*jy+jz*jz).sqrt().max(20.0);
    let rk = (kx*kx+ky*ky+kz*kz).sqrt().max(20.0);
    let bo_ba = bond_order_sigma(rj, p.r0_ba);
    let bo_bc = bond_order_sigma(rk, p.r0_bc);
    let gate  = bo_ba * bo_bc;
    if gate < 1e-6 { return None; }
    let ux = jx/rj; let uy = jy/rj; let uz = jz/rj;
    let vx = kx/rk; let vy = ky/rk; let vz = kz/rk;
    let cos_t = (ux*vx+uy*vy+uz*vz).max(-0.9999).min(0.9999);
    let k_eff = gate * if p.sin2 < 1e-6 { p.kth } else { p.kth / p.sin2 * (cos_t - p.cos0) };
    let fjx = -k_eff*(vx-cos_t*ux)/rj; let fjy = -k_eff*(vy-cos_t*uy)/rj; let fjz = -k_eff*(vz-cos_t*uz)/rj;
    let fkx = -k_eff*(ux-cos_t*vx)/rk; let fky = -k_eff*(uy-cos_t*vy)/rk; let fkz = -k_eff*(uz-cos_t*vz)/rk;
    Some([
        [fjx, fjy, fjz],
        [-(fjx+fkx), -(fjy+fky), -(fjz+fkz)],
        [fkx, fky, fkz],
    ])
}

/// Energy consistent with [`angle_forces`] at fixed gate: for sin²θ₀ ≥ 1e-6,
/// gate·kθ/(2 sin²θ₀)·(cos θ − cos θ₀)²; for linear centres gate·kθ·(1 + cos θ).
/// The force ignores the gate's derivative, so this is exact only at fixed gate.
/// Returns 0 when the gate is off.
pub fn angle_energy(a: [f64; 3], b: [f64; 3], c: [f64; 3], p: &AngleParams) -> f64 {
    let (jx, jy, jz) = (a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    let (kx, ky, kz) = (c[0] - b[0], c[1] - b[1], c[2] - b[2]);
    let rj = (jx*jx+jy*jy+jz*jz).sqrt().max(20.0);
    let rk = (kx*kx+ky*ky+kz*kz).sqrt().max(20.0);
    let gate = bond_order_sigma(rj, p.r0_ba) * bond_order_sigma(rk, p.r0_bc);
    if gate < 1e-6 { return 0.0; }
    let cos_t = ((jx*kx+jy*ky+jz*kz) / (rj*rk)).max(-0.9999).min(0.9999);
    if p.sin2 < 1e-6 { gate * p.kth * (1.0 + cos_t) }
    else { gate * p.kth / (2.0 * p.sin2) * (cos_t - p.cos0).powi(2) }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// −(E(r+h) − E(r−h))/(2h)
    fn neg_grad(e: impl Fn(f64) -> f64, r: f64) -> f64 {
        let h = 1e-4;
        -(e(r + h) - e(r - h)) / (2.0 * h)
    }

    fn close(a: f64, b: f64, rel: f64) -> bool {
        (a - b).abs() <= rel * a.abs().max(b.abs()).max(1e-9)
    }

    // H–H-like Morse parameters (kJ/mol, pm, α in 1/pm).
    const DE: f64 = 432.0; const R0: f64 = 74.0; const AL: f64 = 0.0194;
    const TS: f64 = TAPER_START_FRAC; const TE: f64 = TAPER_END_FRAC;

    #[test]
    fn morse_split_sums_to_combined() {
        for &r in &[30.0, 60.0, 74.0, 90.0, 140.0] {
            for &bo in &[0.0, 0.3, 1.0] {
                let (p, c) = morse_split(r, DE, R0, AL, bo, 0.8);
                let f = morse_force(r, DE, R0, AL, bo, 0.8);
                assert!(close(p + c, f, 1e-12), "r={r} bo={bo}: {} vs {f}", p + c);
                assert!(p >= 0.0 && c <= 0.0);
            }
        }
    }

    #[test]
    fn morse_force_is_neg_gradient_at_fixed_bo() {
        // 10 pm lies in the clamped (linear) region, r0 − 1.15/α ≈ 14.7 pm.
        for &r in &[10.0, 40.0, 74.0, 100.0, 150.0] {
            let bo = 0.6;
            let f = morse_force(r, DE, R0, AL, bo, 1.0);
            let g = neg_grad(|x| morse_energy(x, DE, R0, AL, bo), r);
            assert!(close(f, g, 1e-6), "r={r}: {f} vs {g}");
        }
    }

    #[test]
    fn morse_force_conservative_is_neg_gradient_with_bo() {
        let v = |x: f64| morse_energy(x, DE, R0, AL, bond_order_sigma(x, R0));
        // Clamped region, compressed, r0, stretched, and near the cutoff 2.4·r0.
        for &r in &[10.0, 40.0, 74.0 + 1e-2, 90.0, 120.0, 150.0, 175.0] {
            let f = morse_force_conservative(r, DE, R0, AL);
            let g = neg_grad(v, r);
            assert!(close(f, g, 1e-6), "r={r}: {f} vs {g}");
        }
        // Inside r0 it equals the Current_Pair_Force; stretched it is more attractive.
        assert_eq!(morse_force_conservative(60.0, DE, R0, AL), morse_force(60.0, DE, R0, AL, 1.0, 1.0));
        let bo = bond_order_sigma(100.0, R0);
        assert!(morse_force_conservative(100.0, DE, R0, AL) < morse_force(100.0, DE, R0, AL, bo, 1.0));
        assert_eq!(morse_force_conservative(2.4 * R0 + 1.0, DE, R0, AL), morse_force(2.4 * R0 + 1.0, DE, R0, AL, 0.0, 1.0));
    }

    #[test]
    fn taper_switch_is_c2_and_bounded() {
        let (rs, rc) = (TS * R0, TE * R0);
        assert_eq!(taper_switch(rs, R0, TS, TE), (1.0, 0.0));
        assert_eq!(taper_switch(rc, R0, TS, TE), (0.0, 0.0));
        let d = 1e-7;
        // S and S′ match across both ends; S′ is the derivative of S inside.
        assert!((taper_switch(rs + d, R0, TS, TE).0 - 1.0).abs() < 1e-12 && taper_switch(rs + d, R0, TS, TE).1.abs() < 1e-9);
        assert!(taper_switch(rc - d, R0, TS, TE).0.abs() < 1e-12 && taper_switch(rc - d, R0, TS, TE).1.abs() < 1e-9);
        let mut r = rs + 0.01;
        while r < rc {
            let (s, ds) = taper_switch(r, R0, TS, TE);
            assert!((0.0..=1.0).contains(&s) && ds <= 0.0, "r={r}: S={s} S'={ds}");
            let g = (taper_switch(r + 1e-5, R0, TS, TE).0 - taper_switch(r - 1e-5, R0, TS, TE).0) / 2e-5;
            assert!((ds - g).abs() < 1e-8, "r={r}: S'={ds} fd={g}");
            r += 0.37;
        }
    }

    #[test]
    fn taper_force_is_neg_gradient_up_to_cutoff() {
        let rc = BO_CUT_FRAC * R0;
        let v = |x: f64| morse_energy_taper(x, DE, R0, AL, TS, TE);
        let mut r = 2.0;
        let mut n = 0;
        while r < rc + 5.0 {
            let f = morse_force_taper(r, DE, R0, AL, TS, TE);
            let g = neg_grad(v, r);
            // Absolute floor: the C¹ kinks at r0 and the clamp give an FD error ≤ h·|ΔF′|.
            assert!((f - g).abs() <= 1e-6 * f.abs() + 1e-5, "r={r}: {f} vs {g}");
            r += 0.173; n += 1;
        }
        assert!(n > 900);
        // Dense samples across the taper start and end.
        for &r in &[2.0 * R0 - 1e-3, 2.0 * R0 + 1e-3, 2.2 * R0, rc - 1e-2, rc - 1e-3] {
            let (f, g) = (morse_force_taper(r, DE, R0, AL, TS, TE), neg_grad(v, r));
            assert!((f - g).abs() <= 1e-6 * f.abs() + 1e-7, "r={r}: {f} vs {g}");
        }
    }

    #[test]
    fn taper_energy_and_force_vanish_continuously_at_cutoff() {
        let rc = BO_CUT_FRAC * R0;
        assert_eq!(morse_energy_taper(rc, DE, R0, AL, TS, TE), 0.0);
        assert_eq!(morse_force_taper(rc, DE, R0, AL, TS, TE), 0.0);
        assert_eq!(morse_energy_taper(rc + 50.0, DE, R0, AL, TS, TE), 0.0);
        for &d in &[1e-2, 1e-3, 1e-4] {
            let (e, f) = (morse_energy_taper(rc - d, DE, R0, AL, TS, TE), morse_force_taper(rc - d, DE, R0, AL, TS, TE));
            // S ~ t³ near the end, so V, F = O(d³), O(d²).
            assert!(e.abs() < 1e3 * d * d * d && f.abs() < 1e2 * d * d, "d={d}: V={e} F={f}");
        }
        // Inside r0 it is the ordinary Morse wall.
        assert_eq!(morse_force_taper(60.0, DE, R0, AL, TS, TE), morse_force_conservative(60.0, DE, R0, AL));
        assert_eq!(morse_energy_taper(R0, DE, R0, AL, TS, TE), -DE);
    }

    /// H–H and O–H from the pair table: well depth −De at r0, and V rises
    /// monotonically (no barrier above 0) from r0 to the cutoff.
    #[test]
    fn taper_hh_oh_wells_have_no_barrier() {
        use crate::physics::types::{N_ELEMENTS, PAIR_STRIDE};
        for (name, a, b) in [("H-H", 0usize, 0usize), ("O-H", 0, 3)] {
            let k = (a * N_ELEMENTS + b) * PAIR_STRIDE;
            let t = &crate::scenes::PAIR_TABLE;
            let (de, r0, al_pm) = (t[k], t[k + 1], t[k + 2] / 100.0);
            let rc = BO_CUT_FRAC * r0;
            let (mut rmin, mut vmin, mut vmax, mut prev) = (0.0, f64::MAX, f64::MIN, f64::MIN);
            let mut r = 0.6 * r0;
            while r <= rc + 1.0 {
                let v = morse_energy_taper(r, de, r0, al_pm, TS, TE);
                if v < vmin { vmin = v; rmin = r; }
                if r >= r0 {
                    vmax = vmax.max(v);
                    assert!(v >= prev - 1e-9, "{name} r={r}: V={v} < previous {prev}");
                    prev = v;
                }
                r += 0.05;
            }
            println!("{name}: De={de} r0={r0} well {vmin:.2} kJ/mol at {rmin:.2} pm, max V on [r0, rc] {vmax:.3e}");
            assert!((vmin + de).abs() < 1e-6 * de && (rmin - r0).abs() < 0.06, "{name}: {vmin} at {rmin}");
            assert!(vmax <= 0.0, "{name}: barrier {vmax}");
        }
    }

    #[test]
    fn bond_order_pi_deriv_matches_finite_difference() {
        use crate::physics::types::bond_order_pi;
        // O–O-like π parameters (ReaxFF form: p_bo3 < 0, p_bo4 > 0).
        let (r_pi, p3, p4) = (111.0, -0.1302, 6.2);
        for &r in &[60.0, 100.0, 121.0, 140.0, 200.0] {
            let d = bond_order_pi_deriv(r, r_pi, p3, p4);
            let g = (bond_order_pi(r + 1e-4, r_pi, p3, p4) - bond_order_pi(r - 1e-4, r_pi, p3, p4)) / 2e-4;
            assert!(close(d, g, 1e-6) || (d - g).abs() < 1e-12, "r={r}: {d} vs {g}");
            assert!(d <= 0.0);
        }
        assert_eq!(bond_order_pi_deriv(100.0, 0.0, p3, p4), 0.0);
    }

    #[test]
    fn lj_force_is_neg_gradient() {
        let (sig, eps) = (300.0, 1.0);
        for &r in &[150.0, 250.0, 336.0, 500.0, 1000.0] {
            let f = lj_force(r, sig, eps);
            let g = neg_grad(|x| lj_energy(x, sig, eps), r);
            assert!(close(f, g, 1e-6), "r={r}: {f} vs {g}");
        }
        assert_eq!(lj_force(1100.0, sig, eps), 0.0);
        assert_eq!(lj_energy(1100.0, sig, eps), 0.0);
    }

    #[test]
    fn coulomb_force_is_neg_gradient() {
        for &r in &[5.0, 50.0, 200.0, 700.0] {
            for &(qi, qj) in &[(1.0, 1.0), (1.0, -1.0), (0.4, -0.8)] {
                let f = coulomb_force(r * r, qi, qj);
                let g = neg_grad(|x| coulomb_energy(x * x, qi, qj), r);
                assert!(close(f, g, 1e-6), "r={r}: {f} vs {g}");
            }
        }
        assert!(coulomb_force(10_000.0, 1.0, 1.0) > 0.0);
    }

    #[test]
    fn overcoord_inner_repulsive_and_vanishes_at_edges() {
        let k = K_OVER_IN;
        assert!(overcoord_inner_force(60.0, R0, 0.5, k) > 0.0);
        assert_eq!(overcoord_inner_force(R0, R0, 0.5, k), 0.0);
        assert_eq!(overcoord_inner_force(90.0, R0, 0.5, k), 0.0);
        assert_eq!(overcoord_inner_force(60.0, R0, 0.0, k), 0.0);
        for &r in &[30.0, 50.0, 70.0] {
            let f = overcoord_inner_force(r, R0, 0.7, k);
            let g = neg_grad(|x| overcoord_inner_energy(x, R0, 0.7, k), r);
            assert!(close(f, g, 1e-6), "r={r}: {f} vs {g}");
        }
    }

    #[test]
    fn smoothstep_and_free_valence_are_c1() {
        assert_eq!(smoothstep01(-0.1), (0.0, 0.0));
        assert_eq!(smoothstep01(1.2), (1.0, 0.0));
        for &x in &[0.1, 0.37, 0.5, 0.93] {
            let g = (smoothstep01(x + 1e-6).0 - smoothstep01(x - 1e-6).0) / 2e-6;
            assert!(close(smoothstep01(x).1, g, 1e-6), "x={x}");
        }
        // f = 1 for a bare O up to o = 1 − w, 0 from o = 1 on.
        assert_eq!(oo_free_valence(0.0, 0.5), (1.0, 0.0));
        assert_eq!(oo_free_valence(0.5, 0.5), (1.0, 0.0));
        assert_eq!(oo_free_valence(1.0, 0.5).0, 0.0);
        assert_eq!(oo_free_valence(1.7, 0.5), (0.0, 0.0));
        for &o in &[0.55, 0.7, 0.9] {
            let g = (oo_free_valence(o + 1e-6, 0.5).0 - oo_free_valence(o - 1e-6, 0.5).0) / 2e-6;
            assert!(close(oo_free_valence(o, 0.5).1, g, 1e-6), "o={o}");
            assert!(oo_free_valence(o, 0.5).1 < 0.0);
        }
    }

    #[test]
    fn hoh_bonus_forces_are_neg_gradient() {
        let (e_s, c0, k2) = (61.0, -0.25, 2.0);
        assert_eq!(hoh_angle_factor(c0, c0, k2), (1.0, 0.0));
        // Arms with fixed B (the B-derivative terms are checked separately).
        let (a, b) = ([90.0, 10.0, 5.0], [-30.0, 85.0, -12.0]);
        let len = |v: [f64; 3]| (v[0]*v[0] + v[1]*v[1] + v[2]*v[2]).sqrt();
        let (fa, fb) = hoh_bonus_forces(a, len(a), 0.8, 0.0, b, len(b), 0.6, 0.0, e_s, c0, k2);
        for k in 0..3 {
            let (mut ap, mut am) = (a, a);
            ap[k] += 1e-5; am[k] -= 1e-5;
            let g = -(hoh_bonus_energy(ap, b, 0.8, 0.6, e_s, c0, k2) - hoh_bonus_energy(am, b, 0.8, 0.6, e_s, c0, k2)) / 2e-5;
            assert!(close(fa[k], g, 1e-6), "a k={k}: {} vs {g}", fa[k]);
            let (mut bp, mut bm) = (b, b);
            bp[k] += 1e-5; bm[k] -= 1e-5;
            let g = -(hoh_bonus_energy(a, bp, 0.8, 0.6, e_s, c0, k2) - hoh_bonus_energy(a, bm, 0.8, 0.6, e_s, c0, k2)) / 2e-5;
            assert!(close(fb[k], g, 1e-6), "b k={k}: {} vs {g}", fb[k]);
        }
        // dB/dr < 0 (stretching weakens B) gives a pull toward O along the arm.
        let (fa, _) = hoh_bonus_forces(a, len(a), 0.8, -0.01, b, len(b), 0.6, 0.0, e_s, c0, k2);
        let (fa0, _) = hoh_bonus_forces(a, len(a), 0.8, 0.0, b, len(b), 0.6, 0.0, e_s, c0, k2);
        let radial: f64 = (0..3).map(|k| (fa[k] - fa0[k]) * a[k]).sum();
        assert!(radial < 0.0);
    }

    #[test]
    fn overcoord_linear_is_c1_and_derivative_matches() {
        let k = 485.7;
        const D: f64 = OVER_LIN_DELTA;
        assert_eq!(overcoord_linear_energy(0.0, k, D), 0.0);
        assert_eq!(overcoord_linear_energy(-0.3, k, D), 0.0);
        assert_eq!(overcoord_linear_de(0.0, k, D), 0.0);
        assert!(overcoord_linear_de(1e-9, k, D) < 1e-4);
        for &d in &[0.01, 0.05, 0.2, 1.0, 2.0] {
            let g = (overcoord_linear_energy(d + 1e-6, k, D) - overcoord_linear_energy(d - 1e-6, k, D)) / 2e-6;
            assert!(close(overcoord_linear_de(d, k, D), g, 1e-6), "d={d}");
        }
        // ≈ k·Δ for Δ ≫ δ: within δ·k of the line.
        assert!((overcoord_linear_energy(1.0, k, D) - k).abs() < D * k);
    }

    #[test]
    fn hb_damp_is_c1_zero_below_lo_and_full_at_bo_on() {
        use super::super::types::BO_ON;
        for &lo in &[0.0, 0.05, 0.10] {
            assert_eq!(hb_damp(lo, lo), (0.0, 0.0));
            assert_eq!(hb_damp(0.5 * lo, lo), (0.0, 0.0));
            assert_eq!(hb_damp(BO_ON, lo), (BO_ON, 1.0));
            assert_eq!(hb_damp(0.4, lo), (0.4, 1.0));
            let mut prev = 0.0;
            for k in 1..100 {
                let b = lo + (BO_ON - lo) * k as f64 / 100.0;
                let (g, dg) = hb_damp(b, lo);
                assert!(g >= prev && g <= b, "lo={lo} b={b}");
                prev = g;
                let h = 1e-7;
                let fd = (hb_damp(b + h, lo).0 - hb_damp(b - h, lo).0) / (2.0 * h);
                assert!(close(dg, fd, 1e-5), "lo={lo} b={b}: {dg} vs {fd}");
            }
            // dg/dB → 1 at BO_ON from below (C¹ join with g = B).
            assert!((hb_damp(BO_ON - 1e-6, lo).1 - 1.0).abs() < 1e-3);
        }
    }

    #[test]
    fn lj_weight_clamps_and_excludes() {
        assert_eq!(lj_weight(0.0, false), 1.0);
        assert_eq!(lj_weight(0.3, false), 0.7);
        assert_eq!(lj_weight(1.0, false), 0.0);
        assert_eq!(lj_weight(1.7, false), 0.0);
        assert_eq!(lj_weight(-0.2, false), 1.0);
        assert_eq!(lj_weight(0.3, true), 0.0);
    }

    #[test]
    fn lj_mix_legacy_lb() {
        let a = ElParams { sigma: 200.0, epsilon: 0.25, x1: 0.0, d1: 0.0 };
        let b = ElParams { sigma: 300.0, epsilon: 1.0, x1: 0.0, d1: 0.0 };
        assert_eq!(lj_mix(NbSet::LegacyLB, &a, &b), (250.0, 0.5));
    }
    #[test]
    fn lj_mix_uff_geometric() {
        let a = ElParams { sigma: 0.0, epsilon: 0.0, x1: 200.0, d1: 0.25 };
        let b = ElParams { sigma: 0.0, epsilon: 0.0, x1: 800.0, d1: 1.0 };
        let (sig, eps) = lj_mix(NbSet::UffGeometric, &a, &b);
        assert!((sig * TWO_POW_SIXTH - 400.0).abs() < 1e-9);
        assert_eq!(eps, 0.5);
        assert!((TWO_POW_SIXTH - 2f64.powf(1.0 / 6.0)).abs() < 1e-15);
    }

    #[test]
    fn angle_forces_sum_to_zero_and_gate_off() {
        let p = AngleParams { cos0: -0.333, sin2: 1.0 - 0.333 * 0.333, kth: 300.0, r0_ba: 109.0, r0_bc: 109.0 };
        let f = angle_forces([110.0, 0.0, 0.0], [0.0; 3], [-20.0, 100.0, 10.0], &p).unwrap();
        for k in 0..3 { assert!((f[0][k] + f[1][k] + f[2][k]).abs() < 1e-9); }
        assert!(angle_forces([1000.0, 0.0, 0.0], [0.0; 3], [0.0, 110.0, 0.0], &p).is_none());
    }

    #[test]
    fn angle_force_is_neg_gradient_at_fixed_gate() {
        // Bonds at r ≤ r0 keep the gate at 1, so the energy is exact there.
        let p = AngleParams { cos0: -0.333, sin2: 1.0 - 0.333 * 0.333, kth: 300.0, r0_ba: 109.0, r0_bc: 109.0 };
        let (a, c) = ([95.0, 10.0, 0.0], [-20.0, 90.0, 10.0]);
        let f = angle_forces(a, [0.0; 3], c, &p).unwrap();
        let h = 1e-5;
        for k in 0..3 {
            let (mut ap, mut am) = (a, a);
            ap[k] += h; am[k] -= h;
            let g = -(angle_energy(ap, [0.0; 3], c, &p) - angle_energy(am, [0.0; 3], c, &p)) / (2.0 * h);
            assert!(close(f[0][k], g, 1e-6), "k={k}: {} vs {g}", f[0][k]);
        }
        assert_eq!(angle_energy([1000.0, 0.0, 0.0], [0.0; 3], [0.0, 110.0, 0.0], &p), 0.0);
    }
}
