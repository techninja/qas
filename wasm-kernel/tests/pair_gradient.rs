//! Property 9: Conservative pair force is the negative gradient of the pair
//! energy (Req 5.2).
//!
//! For any element pair (a ≤ b) of `PAIR_TABLE` with De, r0, α > 0, any
//! charges q_a, q_b ∈ [−1, 1] and any 1 pm ≤ r < 2.4·r0 (the Pair_Cutoff),
//! F(r) = morse_force_conservative + lj_force + coulomb_force equals the central
//! difference −(E(r+h) − E(r−h))/(2h) of
//! E(r) = morse_energy(r, …, bond_order_sigma(r, r0)) + lj_energy + coulomb_energy.
//!
//! Step and tolerance. h = 1e-3 pm.
//! * Truncation error is h²/6·|E'''|. The largest E''' in range is Coulomb at
//!   r = 1 pm: about 2K/(a·r³) ≈ 700 kJ/mol/pm³, giving ≈ 1.2e-4 against a
//!   force of ≈ 350, i.e. relative ≈ 3e-7. The Morse and BO_σ terms give
//!   < 1e-7 kJ/mol/pm absolute (De ≤ ~600, α ≈ 0.02/pm, 1/r0 ≈ 0.01/pm).
//! * Roundoff is ≈ ε·|E|/h ≈ 2.2e-16 · 5e3 / 1e-3 ≈ 1e-9 kJ/mol/pm.
//! The check is |F − FD| ≤ 1e-4·(|F_morse| + |F_lj| + |F_coul|) + 1e-6
//! kJ/mol/pm for the summed force (1e-4·|F| + 1e-6 for Morse alone). 1e-4
//! relative is the design's tolerance, taken against the term magnitudes
//! because each term's FD error scales with that term: where Morse, LJ, and
//! Coulomb cancel (saved case N–Na, r = 1.313 pm: net F ≈ 0.045, Coulomb FD
//! error 1.7e-5) a bound on |F| alone fails on a correct gradient. The 1e-6
//! absolute floor covers F ≈ 0 (near r0 and the Morse/LJ balance points) and
//! is still ~1000× above the error budget.
//!
//! The FD stencil must not straddle a kink. Kinks inside (0, 2.4·r0) are the
//! Morse clamp r_c = r0 + MORSE_U_MIN/α, r0 itself (BO_σ is C¹ but not C²
//! there), and the LJ floor 0.7σ and cutoff 3.5σ. Samples within 10h of any of
//! them are rejected. The kinks themselves are checked by
//! `force_is_continuous_at_r0_and_clamp` and `cutoff_step_is_reported`.
//!
//! `morse-taper` (task 24.4, G23) has no cutoff exception: its Morse term
//! `morse_force_taper` / `morse_energy_taper` is checked on 1 pm ≤ r < 3·r0,
//! across the taper start 2·r0 and the cutoff 2.4·r0 (V, F → 0 there), and
//! `taper_cutoff_has_no_step` checks V and F are 0 on both sides of it.
//!
//! **Validates: Requirements 5.2**
//!
//! Run: `cargo test --release --features cli --test pair_gradient`
use proptest::prelude::*;
use wasm_kernel::physics::pair::{
    coulomb_energy, coulomb_force, lj_energy, lj_force, lj_mix, morse_energy,
    morse_energy_taper, morse_force_conservative, morse_force_taper, ElParams, BO_CUT_FRAC,
    LJ_CUT_FRAC, LJ_INNER_FRAC, MORSE_U_MIN, TAPER_END_FRAC, TAPER_START_FRAC,
};
const TS: f64 = TAPER_START_FRAC;
const TE: f64 = TAPER_END_FRAC;
use wasm_kernel::physics::{bond_order_sigma, NbSet, EL_STRIDE, N_ELEMENTS, PAIR_STRIDE};
use wasm_kernel::scenes::{EL_TABLE, PAIR_TABLE};

const H: f64 = 1e-3;
const REL: f64 = 1e-4;
const ABS: f64 = 1e-6;
const MARGIN: f64 = 10.0 * H;

#[derive(Debug, Clone, Copy)]
struct Pair { a: usize, b: usize, de: f64, r0: f64, al_pm: f64 }

/// PAIR_TABLE rows are (De, r0, α[1/Å], noble, r_pi, p_bo3, p_bo4); the kernel
/// uses α/100 per pm (`forces.rs`).
fn pairs() -> Vec<Pair> {
    let mut v = Vec::new();
    for a in 0..N_ELEMENTS {
        for b in a..N_ELEMENTS {
            let k = (a * N_ELEMENTS + b) * PAIR_STRIDE;
            let (de, r0, al) = (PAIR_TABLE[k], PAIR_TABLE[k + 1], PAIR_TABLE[k + 2]);
            if de > 0.0 && r0 > 0.0 && al > 0.0 {
                v.push(Pair { a, b, de, r0, al_pm: al / 100.0 });
            }
        }
    }
    v
}

fn lj(p: &Pair) -> (f64, f64) {
    let el = |k: usize| ElParams {
        sigma: EL_TABLE[k * EL_STRIDE + 1],
        epsilon: EL_TABLE[k * EL_STRIDE],
        x1: EL_TABLE[k * EL_STRIDE + 6],
        d1: EL_TABLE[k * EL_STRIDE + 7],
    };
    lj_mix(NbSet::LegacyLB, &el(p.a), &el(p.b))
}

fn r_clamp(p: &Pair) -> f64 { p.r0 + MORSE_U_MIN / p.al_pm }

fn v_morse(p: &Pair, r: f64) -> f64 {
    morse_energy(r, p.de, p.r0, p.al_pm, bond_order_sigma(r, p.r0))
}

/// The force terms (Morse, LJ, Coulomb) at r; their sum is the pair force.
fn force_terms(p: &Pair, qa: f64, qb: f64, r: f64) -> [f64; 3] {
    let (sig, eps) = lj(p);
    [morse_force_conservative(r, p.de, p.r0, p.al_pm), lj_force(r, sig, eps), coulomb_force(r * r, qa, qb)]
}
/// FD tolerance for a sum of terms: REL times the summed term magnitudes, plus
/// ABS. Scaling by Σ|Fᵢ| (not |ΣFᵢ|) keeps the check valid where the terms
/// cancel: each term's FD error is relative to its own size, so a net force
/// far below the terms (e.g. N–Na at r ≈ 1.3 pm, net 0.045 against a Coulomb
/// FD error of 1.7e-5) must not shrink the bound. A term with a wrong
/// gradient still fails unless its error is below 1e-4 of the term sizes.
fn tol(terms: &[f64; 3]) -> f64 { REL * terms.iter().map(|x| x.abs()).sum::<f64>() + ABS }

fn energy(p: &Pair, qa: f64, qb: f64, r: f64) -> f64 {
    let (sig, eps) = lj(p);
    v_morse(p, r) + lj_energy(r, sig, eps) + coulomb_energy(r * r, qa, qb)
}

fn near_kink(p: &Pair, r: f64) -> bool {
    let (sig, _) = lj(p);
    [r_clamp(p), p.r0, LJ_INNER_FRAC * sig, LJ_CUT_FRAC * sig].iter().any(|k| (r - k).abs() < MARGIN)
}

fn force_terms_taper(p: &Pair, qa: f64, qb: f64, r: f64) -> [f64; 3] {
    let (sig, eps) = lj(p);
    [morse_force_taper(r, p.de, p.r0, p.al_pm, TS, TE), lj_force(r, sig, eps), coulomb_force(r * r, qa, qb)]
}
fn energy_taper(p: &Pair, qa: f64, qb: f64, r: f64) -> f64 {
    let (sig, eps) = lj(p);
    morse_energy_taper(r, p.de, p.r0, p.al_pm, TS, TE) + lj_energy(r, sig, eps) + coulomb_energy(r * r, qa, qb)
}
proptest! {
    #![proptest_config(ProptestConfig { cases: 2000, .. ProptestConfig::default() })]
    // Feature: physics-platform-buildout, Property 9: Conservative pair force is the negative gradient of the pair energy (morse-taper, no cutoff exception)
    #[test]
    fn taper_force_is_neg_gradient_through_cutoff(
        p in prop::sample::select(pairs()),
        t in 0.0f64..1.0,
        qa in -1.0f64..1.0,
        qb in -1.0f64..1.0,
    ) {
        let r = 1.0 + t * (3.0 * p.r0 - 1.0);
        prop_assume!(!near_kink(&p, r));
        let terms = force_terms_taper(&p, qa, qb, r);
        let f: f64 = terms.iter().sum();
        let fd = -(energy_taper(&p, qa, qb, r + H) - energy_taper(&p, qa, qb, r - H)) / (2.0 * H);
        prop_assert!((f - fd).abs() <= tol(&terms),
            "pair {:?} q=({qa},{qb}) r={r}: F={f} FD={fd} diff={}", p, (f - fd).abs());
        let fm = morse_force_taper(r, p.de, p.r0, p.al_pm, TS, TE);
        let e = |x: f64| morse_energy_taper(x, p.de, p.r0, p.al_pm, TS, TE);
        let fdm = -(e(r + H) - e(r - H)) / (2.0 * H);
        prop_assert!((fm - fdm).abs() <= REL * fm.abs() + ABS, "morse pair {:?} r={r}: F={fm} FD={fdm}", p);
    }

    // Feature: physics-platform-buildout, Property 9: Conservative pair force is the negative gradient of the pair energy
    #[test]
    fn conservative_force_is_neg_gradient(
        p in prop::sample::select(pairs()),
        t in 0.0f64..1.0,
        qa in -1.0f64..1.0,
        qb in -1.0f64..1.0,
    ) {
        let r = 1.0 + t * (2.4 * p.r0 - MARGIN - 1.0);
        prop_assume!(!near_kink(&p, r));
        let terms = force_terms(&p, qa, qb, r);
        let f: f64 = terms.iter().sum();
        let fd = -(energy(&p, qa, qb, r + H) - energy(&p, qa, qb, r - H)) / (2.0 * H);
        prop_assert!((f - fd).abs() <= tol(&terms),
            "pair {:?} q=({qa},{qb}) r={r}: F={f} FD={fd} diff={}", p, (f - fd).abs());
    }

    // Morse alone, so a Coulomb/LJ term cannot mask a Morse error.
    #[test]
    fn morse_conservative_alone_is_neg_gradient(p in prop::sample::select(pairs()), t in 0.0f64..1.0) {
        let r = 1.0 + t * (2.4 * p.r0 - MARGIN - 1.0);
        prop_assume!((r - r_clamp(&p)).abs() >= MARGIN && (r - p.r0).abs() >= MARGIN);
        let f = morse_force_conservative(r, p.de, p.r0, p.al_pm);
        let fd = -(v_morse(&p, r + H) - v_morse(&p, r - H)) / (2.0 * H);
        prop_assert!((f - fd).abs() <= REL * f.abs() + ABS, "pair {:?} r={r}: F={f} FD={fd}", p);
    }
}

/// At r0 and at the clamp point the force is continuous: the one-sided limits
/// agree to O(δ·|F'|), and each side matches a one-sided difference of V.
#[test]
fn force_is_continuous_at_r0_and_clamp() {
    let d = 1e-6;
    let mut worst = (0.0f64, 0.0f64);
    for p in pairs() {
        let f = |r: f64| morse_force_conservative(r, p.de, p.r0, p.al_pm);
        // Bound on |F'| near both kinks: Morse 2α²De·|−2e^{−2u} + e^{−u}| ≤ 2α²De·(2e^{2.3} + e^{1.15})
        // < 40α²De, plus the BO_σ curvature term 2De·|BO_σ''| ≤ 14De/r0².
        let lip = 40.0 * p.al_pm * p.al_pm * p.de + 14.0 * p.de / (p.r0 * p.r0);
        let tol = 2.0 * d * lip;
        for (name, k) in [("r0", p.r0), ("clamp", r_clamp(&p))] {
            let jump = (f(k + d) - f(k - d)).abs();
            assert!(jump <= tol, "pair {}-{} {name}={k}: F({k}-)={} F({k}+)={} jump={jump}",
                p.a, p.b, f(k - d), f(k + d));
            // One-sided differences of V (step 1e-3, first-order error ~ h·|F'|/2).
            let hs = 1e-3;
            let left = -(v_morse(&p, k) - v_morse(&p, k - hs)) / hs;
            let right = -(v_morse(&p, k + hs) - v_morse(&p, k)) / hs;
            let fk = f(k);
            let tol_os = 0.5 * hs * lip + 1e-6;
            assert!((left - fk).abs() <= tol_os && (right - fk).abs() <= tol_os,
                "pair {}-{} {name}: F={fk} left={left} right={right}", p.a, p.b);
            if name == "r0" { worst.0 = worst.0.max(jump); } else { worst.1 = worst.1.max(jump); }
        }
    }
    println!("max |F(k+δ) − F(k−δ)|, δ=1e-6: r0 {:.3e}, clamp {:.3e} kJ/mol/pm", worst.0, worst.1);
}

/// At the Pair_Cutoff 2.4·r0, BO_σ steps from e^{−3.5·1.4²} ≈ 1.05e-3 to 0, so
/// V and F both jump. Property 9 excludes r ≥ 2.4·r0; this measures the step
/// and checks it equals the analytic value so a change to it is visible.
#[test]
fn cutoff_step_is_reported() {
    let bo_c = (-3.5f64 * 1.4 * 1.4).exp();
    let (mut max_de, mut max_df) = (0.0f64, 0.0f64);
    for p in pairs() {
        let rc = 2.4 * p.r0;
        let below = rc * (1.0 - 1e-12);
        let eu = (-p.al_pm * (rc - p.r0)).exp();
        let de_jump = v_morse(&p, rc) - v_morse(&p, below);
        let df_jump = morse_force_conservative(rc, p.de, p.r0, p.al_pm)
            - morse_force_conservative(below, p.de, p.r0, p.al_pm);
        // V jumps by +2De·BO_c·e^{-u}; F loses its BO part −2αDe·BO_c·e^{-u}
        // and the dBO term 2De·e^{-u}·(−2·3.5·1.4/r0)·BO_c, so F jumps up.
        let de_exp = 2.0 * p.de * bo_c * eu;
        let df_exp = 2.0 * p.de * bo_c * eu * (p.al_pm + 7.0 * 1.4 / p.r0);
        assert!((de_jump - de_exp).abs() <= 1e-6 * de_exp, "pair {}-{}: ΔV={de_jump} expected {de_exp}", p.a, p.b);
        assert!((df_jump - df_exp).abs() <= 1e-6 * df_exp, "pair {}-{}: ΔF={df_jump} expected {df_exp}", p.a, p.b);
        max_de = max_de.max(de_jump);
        max_df = max_df.max(df_jump);
    }
    println!("cutoff step over {} pairs: max ΔV {:.3e} kJ/mol, max ΔF {:.3e} kJ/mol/pm", pairs().len(), max_de, max_df);
}
/// `morse-taper`: V and F are exactly 0 at and beyond 2.4·r0 and continuous
/// into it from below, so crossing the cutoff costs no energy (no G23 step).
#[test]
fn taper_cutoff_has_no_step() {
    let mut worst = (0.0f64, 0.0f64);
    for p in pairs() {
        let rc = BO_CUT_FRAC * p.r0;
        assert_eq!(morse_energy_taper(rc, p.de, p.r0, p.al_pm, TS, TE), 0.0);
        assert_eq!(morse_force_taper(rc, p.de, p.r0, p.al_pm, TS, TE), 0.0);
        let below = rc * (1.0 - 1e-9);
        let (e, f) = (morse_energy_taper(below, p.de, p.r0, p.al_pm, TS, TE), morse_force_taper(below, p.de, p.r0, p.al_pm, TS, TE));
        assert!(e.abs() < 1e-12 && f.abs() < 1e-12, "pair {}-{}: V={e} F={f} just below rc", p.a, p.b);
        worst = (worst.0.max(e.abs()), worst.1.max(f.abs()));
    }
    println!("taper at rc(1 − 1e-9) over {} pairs: max |V| {:.3e}, max |F| {:.3e}", pairs().len(), worst.0, worst.1);
}
