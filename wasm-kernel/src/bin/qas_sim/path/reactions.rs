//! Elementary reactions for `--path-profile` (Req 11.2).
//!
//! Each reaction is X + H–Y → X–H + Y written as A + B–C → A–B + C. The
//! reaction coordinate is ξ = r_BC − r_AB: ξ < 0 on the reactant side,
//! ξ > 0 on the product side. Spectators are atoms bonded to A or C (or to
//! another spectator) that ride along (the H of OH, the O–H of HO₂ and H₂O₂);
//! they are placed, in list order, at `bond` pm from their parent at
//! `angle_deg` from the A→B direction (+x) in the xy plane, and relaxed with
//! everything else. A spectator moves with the fragment of its root atom
//! (A or C, following `parent` links) when the scan shifts ξ.

/// One atom of a reaction: element symbol and an optional mass override
/// (D = H with 2.014 u; the kernel has no isotopes yet, and the mass does not
/// enter a static energy profile).
#[derive(Debug, Clone, Copy)]
pub struct Atom { pub sym: &'static str, pub mass: Option<f64> }
/// A spectator atom bonded to atom `parent` (an index into `atoms`: A = 0,
/// C = 2, or an earlier spectator).
#[derive(Debug, Clone, Copy)]
pub struct Spectator { pub atom: usize, pub parent: usize, pub bond: f64, pub angle_deg: f64 }
/// One elementary reaction.
#[derive(Debug, Clone, Copy)]
pub struct Reaction {
    pub id:    &'static str,
    pub label: &'static str,
    /// Atoms; indices 0, 1, 2 are A, B, C.
    pub atoms: &'static [Atom],
    pub spectators: &'static [Spectator],
}
const fn at(sym: &'static str) -> Atom { Atom { sym, mass: None } }
const D: Atom = Atom { sym: "H", mass: Some(2.014) };

pub const REACTIONS: &[Reaction] = &[
    Reaction { id: "oh_h2", label: "OH + H2 -> H2O + H",
        atoms: &[at("O"), at("H"), at("H"), at("H")],
        spectators: &[Spectator { atom: 3, parent: 0, bond: 97.0, angle_deg: 104.5 }] },
    Reaction { id: "h_h2",  label: "H + H2 -> H2 + H",   atoms: &[at("H"), at("H"), at("H")], spectators: &[] },
    Reaction { id: "cl_h2", label: "Cl + H2 -> HCl + H", atoms: &[at("Cl"), at("H"), at("H")], spectators: &[] },
    Reaction { id: "cl_d2", label: "Cl + D2 -> DCl + D", atoms: &[at("Cl"), D, D], spectators: &[] },
    Reaction { id: "h_cl2", label: "H + Cl2 -> HCl + Cl", atoms: &[at("H"), at("Cl"), at("Cl")], spectators: &[] },
    Reaction { id: "o_h2",  label: "O + H2 -> OH + H",   atoms: &[at("O"), at("H"), at("H")], spectators: &[] },
    // Task 5.30 (G44): the two H₂O₂ chain steps after the O–O break. A is the
    // O of OH (H at 104.5° as in oh_h2), B the transferred H, C the O it
    // leaves. Start geometries: H₂O₂ O–O 145 pm, ∠HOO 100° (C→O at 80° from
    // +x), planar trans; HO₂ O–O 133 pm, ∠HOO 104°. All relaxed.
    Reaction { id: "oh_h2o2", label: "OH + H2O2 -> H2O + HO2",
        atoms: &[at("O"), at("H"), at("O"), at("H"), at("O"), at("H")],
        spectators: &[Spectator { atom: 3, parent: 0, bond: 97.0, angle_deg: 104.5 },
                      Spectator { atom: 4, parent: 2, bond: 145.0, angle_deg: 80.0 },
                      Spectator { atom: 5, parent: 4, bond: 97.0, angle_deg: 0.0 }] },
    Reaction { id: "ho2_oh", label: "OH + HO2 -> H2O + O2",
        atoms: &[at("O"), at("H"), at("O"), at("H"), at("O")],
        spectators: &[Spectator { atom: 3, parent: 0, bond: 97.0, angle_deg: 104.5 },
                      Spectator { atom: 4, parent: 2, bond: 133.0, angle_deg: 76.0 }] },
    // Task 5.35: the two H₂ + F₂ chain steps of T9 (`h2_f2`), diagnostics
    // only (no Reference_Dataset entry; HTBH38/08 and NHTBH38/08 REF1 give
    // V‡ 1.42 and 2.27 kcal/mol, docs/physics-leps-cons.md).
    Reaction { id: "f_h2",  label: "F + H2 -> HF + H",   atoms: &[at("F"), at("H"), at("H")], spectators: &[] },
    Reaction { id: "h_f2",  label: "H + F2 -> HF + F",   atoms: &[at("H"), at("F"), at("F")], spectators: &[] },
];

/// Root atom (A = 0, B = 1 or C = 2) of reaction atom `k`: `k` itself for
/// A, B, C, else the root of its spectator parent.
pub fn root(rx: &Reaction, k: usize) -> usize {
    let mut k = k;
    while k >= 3 {
        k = rx.spectators.iter().find(|s| s.atom == k).map(|s| s.parent).unwrap_or(0);
    }
    k
}

/// Reaction ids, comma-separated (error messages).
pub fn ids() -> String { REACTIONS.iter().map(|r| r.id).collect::<Vec<_>>().join(",") }

/// The reaction named `id`.
pub fn find(id: &str) -> Result<&'static Reaction, String> {
    REACTIONS.iter().find(|r| r.id == id)
        .ok_or_else(|| format!("--path-profile: unknown reaction '{id}'; valid: {}", ids()))
}
