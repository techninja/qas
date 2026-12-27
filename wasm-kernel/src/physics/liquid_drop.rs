// Liquid-drop mass of a (Z, N) the Nuclide_Table does not list
// (subatomic-expansion task 3.19; design Component 14, OD12; Req 27.6). An
// Illustrative_Marker quantity.
//
// The Bethe–Weizsäcker binding energy, with one fixed textbook coefficient
// set (J. W. Rohlf, Modern Physics from α to Z⁰, Wiley 1994, as tabulated
// in Wikipedia's "Semi-empirical mass formula"):
//
//   B(Z, N) = a_V·A − a_S·A^⅔ − a_C·Z(Z − 1)/A^⅓ − a_A·(N − Z)²/A + δ,
//   δ = +a_P/√A for even Z and N, −a_P/√A for odd Z and N, 0 for odd A,
//   a_V 15.75, a_S 17.8, a_C 0.711, a_A 23.7, a_P 11.18 MeV.
//
// Anchoring (decision). The formula's absolute binding is off by tens of
// MeV for the lightest nuclei (B(⁸H) = −55.8 MeV), so an absolute mass
// Z·M(¹H) + N·m_n − B/c² beside a listed neighbour's AME2020 mass would make
// silly Q-values at the edge of the table (a 62 MeV neutron from
// ⁸H → ⁷H + n). The estimate is anchored instead on the listed ground state
// of Z at the near end of its N range, N_e:
//
//   M(Z, N) = M(Z, N_e) + (N − N_e)·m_n − (B(Z, N) − B(Z, N_e))/c²,
//
// the formula's separation energies past the edge added to the edge's mass
// (⁸H → ⁷H + n then releases 16.3 MeV). It is a function of (Z, N) alone,
// so the Composition_API's dE, `composition::derive`'s mass and the
// breakup's Q read the same value. A Z outside 1…118 keeps Z + N u.
// Nothing here allocates.
use super::composition_api::M_N_U;
use super::nuclides::{self, full};

/// Rohlf's coefficients (MeV).
pub const A_V: f64 = 15.75;
pub const A_S: f64 = 17.8;
pub const A_C: f64 = 0.711;
pub const A_A: f64 = 23.7;
pub const A_P: f64 = 11.18;
/// u·c² in MeV (CODATA 2018), as `composition_api::U_C2_KJ_MOL` takes it.
pub const U_MEV: f64 = 931.494_102_42;

/// Liquid-drop binding energy B(Z, N) in MeV (0 for A = 0).
pub fn binding_mev(z: u8, n: u16) -> f64 {
    let (zf, nf) = (z as f64, n as f64);
    let a = zf + nf;
    if a < 1.0 { return 0.0; }
    let pairing = match (z % 2, n % 2) { (0, 0) => A_P, (1, 1) => -A_P, _ => 0.0 } / libm::sqrt(a);
    A_V * a - A_S * libm::cbrt(a * a) - A_C * zf * (zf - 1.0) / libm::cbrt(a) - A_A * (nf - zf) * (nf - zf) / a + pairing
}

/// Neutral-atom mass (u) of a (Z, N) with no listed ground state: the
/// anchored liquid-drop estimate (see the module comment); Z + N u for a Z
/// outside 1…118.
pub fn mass_u(z: u8, n: u16) -> f64 {
    let range = if (1..=nuclides::max_z()).contains(&z) { full::n_range(z) } else { None };
    let Some((lo, hi)) = range else { return (z as f64 + n as f64).max(1.0) };
    // The near end of the listed range (N itself inside it: the table's mass).
    let edge = n.clamp(lo as u16, hi as u16);
    let Some(k) = nuclides::find(z, edge) else { return (z as f64 + n as f64).max(1.0) };
    let dn = n as f64 - edge as f64;
    nuclides::mass_u(k) + dn * M_N_U - (binding_mev(z, n) - binding_mev(z, edge)) / U_MEV
}

/// Neutral-atom mass (u) of (Z, N): the listed ground state's
/// (`nuclides::mass_u`), else the liquid-drop estimate.
pub fn mass_or_estimate(z: u8, n: u16) -> f64 {
    nuclides::find(z, n).map_or_else(|| mass_u(z, n), nuclides::mass_u)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_formula_has_rohlfs_coefficients() {
        // ⁵⁶Fe (even-even, +a_P/√A): 495.3 MeV against AME2020's 492.26 MeV.
        let a: f64 = 56.0;
        let fe = A_V * a - A_S * a.powf(2.0 / 3.0) - A_C * 26.0 * 25.0 / a.cbrt() - A_A * 16.0 / a + A_P / a.sqrt();
        assert!((binding_mev(26, 30) - fe).abs() < 1e-9 && (fe - 495.3).abs() < 0.1, "{fe}");
        // ⁸H (odd-odd, −a_P/√A) and ⁷H (odd A, no pairing term).
        let h8 = A_V * 8.0 - A_S * 4.0 - A_A * 36.0 / 8.0 - A_P / 8f64.sqrt();
        assert!((binding_mev(1, 7) - h8).abs() < 1e-9 && (h8 - -55.8).abs() < 0.1, "⁸H: {h8}");
        let h7 = A_V * 7.0 - A_S * 49f64.cbrt() - A_A * 25.0 / 7.0;
        assert!((binding_mev(1, 6) - h7).abs() < 1e-9, "⁷H");
        assert_eq!(binding_mev(0, 0), 0.0);
    }

    #[test]
    fn the_estimate_is_anchored_at_the_edge_of_the_listed_range() {
        let m = |z: u8, n: u16| nuclides::mass_u(nuclides::find(z, n).unwrap());
        // ⁸H past ⁷H: ⁸H → ⁷H + n releases the formula's −S_n = 16.3 MeV.
        let q = (mass_u(1, 7) - m(1, 6) - M_N_U) * U_MEV;
        assert!((q - 16.3).abs() < 0.1, "⁸H → ⁷H + n: {q} MeV");
        // ¹⁴⁸I past ¹⁴⁷I: the formula calls it bound by S_n ≈ 2.1 MeV.
        let s_n = (m(53, 94) + M_N_U - mass_u(53, 95)) * U_MEV;
        assert!((s_n - (binding_mev(53, 95) - binding_mev(53, 94))).abs() < 1e-9 && s_n > 1.0, "{s_n}");
        // ²He below ³He: anchored on ³He, the proton side.
        let he2 = mass_u(2, 0);
        assert!((he2 - (m(2, 1) - M_N_U + (binding_mev(2, 1) - binding_mev(2, 0)) / U_MEV)).abs() < 1e-15);
        // At the edge the estimate is the table's mass; a listed (Z, N) reads the table.
        assert_eq!((mass_u(1, 6), mass_or_estimate(1, 6), mass_or_estimate(1, 7)), (m(1, 6), m(1, 6), mass_u(1, 7)));
        assert_eq!((mass_u(119, 180), mass_u(0, 0)), (299.0, 1.0));
        // Finite and increasing in N for every Z and any N up to 300.
        for z in 1..=118u8 {
            let mut last = 0.0;
            for n in 0..300u16 {
                let x = mass_or_estimate(z, n);
                assert!(x.is_finite() && x > last, "Z {z} N {n}: {x}");
                last = x;
            }
        }
    }
}
