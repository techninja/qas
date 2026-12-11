// Spin_Orbit_Stabilizations per element (Req 39.6, design Component 22).
//
// `SO_EPS[e]` is indexed like `EL_TABLE` / `EL_SYMS` (H C N O F Na Mg P S Cl
// Ar K Ca Fe Br I He Li Be B Ne). `so_atom_kj` is ε of the free atom: the J-averaged energy
// of the ground term above its lowest fine-structure level,
// ε = Σ(2J+1)E_J/Σ(2J+1) − E_lowest, from NIST ASD level energies (cm⁻¹ ×
// 0.011962657). `so_oh_kj` is ε of the OH X ²Π radical, |A|/2 with
// A = −139.21 cm⁻¹ (Huber–Herzberg); it is set only for O. Elements with an
// S ground term (H, N, Na, K) or a closed shell have ε = 0.
//
// Every non-zero value equals the `so.<El>.eps` / `so.OH.eps` entry of
// `reference/realism.v1.json` (unit test below). The table stays separate from
// `EL_TABLE`, so `EL_STRIDE` and every preset are unchanged; task 7.2 moves
// both columns into `reference/elements.v1.json`. The `so-quench` term
// (`spin_orbit.rs`, task 3.18) reads this table.

use super::types::N_ELEMENTS;

/// Spin–orbit stabilizations of one element, in kJ/mol.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SoEps {
    /// ε of the free atom (0 when the ground term has no first-order splitting).
    pub so_atom_kj: f64,
    /// ε of the element's hydroxyl-like radical; non-zero only for O (OH X ²Π).
    pub so_oh_kj: f64,
}

const fn eps(so_atom_kj: f64, so_oh_kj: f64) -> SoEps {
    SoEps { so_atom_kj, so_oh_kj }
}

/// Per-element ε table, `EL_SYMS` order.
pub const SO_EPS: [SoEps; N_ELEMENTS] = [
    eps(0.0, 0.0),     // H  ²S
    eps(0.3540, 0.0),  // C  ³P₀: 16.4167, 43.4135 cm⁻¹ → 29.5908 cm⁻¹
    eps(0.0, 0.0),     // N  ⁴S
    eps(0.9328, 0.8327), // O ³P₂: 158.265, 226.977 cm⁻¹ → 77.9747; OH ²Π₃/₂ 69.605 cm⁻¹
    eps(1.6115, 0.0),  // F  ²P₃/₂: 404.141 cm⁻¹ → 134.7137 cm⁻¹
    eps(0.0, 0.0),     // Na ²S
    eps(0.0, 0.0),     // Mg ¹S
    eps(0.0, 0.0),     // P  ⁴S
    eps(2.3417, 0.0),  // S  ³P₂: 396.0565, 573.5957 cm⁻¹ → 195.7517 cm⁻¹
    eps(3.5184, 0.0),  // Cl ²P₃/₂: 882.3515 cm⁻¹ → 294.1172 cm⁻¹
    eps(0.0, 0.0),     // Ar ¹S
    eps(0.0, 0.0),     // K  ²S
    eps(0.0, 0.0),     // Ca ¹S
    eps(0.0, 0.0),     // Fe ⁵D₄: not a Spin_Orbit_Centre in this spec (no T66 reaction)
    eps(14.6951, 0.0), // Br ²P₃/₂: 3685.24 cm⁻¹ → 1228.4133 cm⁻¹
    eps(30.3173, 0.0), // I  ²P₃/₂: 7602.9762 cm⁻¹ → 2534.3254 cm⁻¹
    // Appended elements (subatomic task 1.4). He ¹S, Li ²S, Be ¹S, Ne ¹S have
    // ε = 0 exactly. B (²P₁/₂ ground term) is left 0: its pairs are
    // non-bonding (D23), so no D_e is rebased and its switch S stays 1, and
    // the `so-quench` item is parked (subatomic D12). A sourced ε_B comes with
    // a bonding B row.
    eps(0.0, 0.0),     // He ¹S
    eps(0.0, 0.0),     // Li ²S
    eps(0.0, 0.0),     // Be ¹S
    eps(0.0, 0.0),     // B  ²P₁/₂ (not a Spin_Orbit_Centre, see above)
    eps(0.0, 0.0),     // Ne ¹S
];

#[cfg(test)]
mod tests {
    use super::*;

    /// The elements with Reference_Dataset entries (the first 16 indices).
    const SYMS: [&str; super::super::types::N_ELEMENTS_V1] =
        ["H","C","N","O","F","Na","Mg","P","S","Cl","Ar","K","Ca","Fe","Br","I"];
    const DATASET: &str = include_str!("../../../reference/realism.v1.json");

    /// `value` of the dataset entry with this id (the file is 2-space JSON).
    fn dataset_value(id: &str) -> Option<f64> {
        let at = DATASET.find(&format!("\"id\": \"{id}\""))?;
        let rest = &DATASET[at..];
        let end = rest.find("\n    }").unwrap_or(rest.len());
        let v = rest[..end].find("\"value\": ")? + "\"value\": ".len();
        let num: String = rest[v..].chars()
            .take_while(|c| c.is_ascii_digit() || matches!(c, '.' | '-' | 'e' | 'E' | '+'))
            .collect();
        num.parse().ok()
    }

    #[test]
    fn so_eps_matches_reference_dataset() {
        for (e, sym) in SYMS.iter().enumerate() {
            let want = dataset_value(&format!("so.{sym}.eps")).unwrap_or(0.0);
            assert_eq!(SO_EPS[e].so_atom_kj, want, "so_atom_kj {sym}");
            let want_oh = if *sym == "O" { dataset_value("so.OH.eps").expect("so.OH.eps") } else { 0.0 };
            assert_eq!(SO_EPS[e].so_oh_kj, want_oh, "so_oh_kj {sym}");
        }
        for sym in ["Cl", "O", "F", "S", "C", "Br", "I"] {
            assert!(dataset_value(&format!("so.{sym}.eps")).is_some(), "so.{sym}.eps missing");
        }
        // The appended elements are not Spin_Orbit_Centres.
        for e in SYMS.len()..N_ELEMENTS { assert_eq!(SO_EPS[e], eps(0.0, 0.0), "element {e}"); }
    }

    #[test]
    fn so_eps_design_values_and_ref2_consistency() {
        assert_eq!(SO_EPS[9].so_atom_kj, 3.5184);
        assert_eq!(SO_EPS[3].so_atom_kj, 0.9328);
        assert_eq!(SO_EPS[3].so_oh_kj, 0.8327);
        // REF2 − REF1 barrier differences (HTBH38/08, 0.01 kcal/mol rounding) equal ε of the reactant centre.
        for (r, e) in [("cl_h2", 3.5184), ("oh_h2", 0.8327), ("o_h2", 0.9328)] {
            let d = dataset_value(&format!("rxn.{r}.barrier_so")).unwrap()
                - dataset_value(&format!("rxn.{r}.barrier")).unwrap();
            assert!((d - e).abs() < 0.05, "{r}: REF2 − REF1 = {d}, ε = {e}");
        }
    }
}
