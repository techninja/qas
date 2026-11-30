//! Scene_Catalog SMILES guard (Req 3.2, 3.4; design finding on `parse_smiles`).
//!
//! `layout::parse_smiles` skips isotope digits and reads a charged bracket
//! such as `[Na+]` as the unknown symbol `Na+`, which maps to element 0 (H).
//! Extending the bracket grammar (Req 27.6) can therefore change an existing
//! scene only if a catalog SMILES already has a bracket atom with an isotope
//! digit or a charge sign. This test asserts that none does, so the grammar
//! change keeps every start-of-feature hash.
//!
//! Run: `cargo test --release --features cli --test catalog_smiles`
use wasm_kernel::layout::parse_smiles;
use wasm_kernel::scenes::{Geometry, SCENES};

/// Every SMILES string used by a Scene_Catalog layout, tagged with its scene id.
fn catalog_smiles() -> Vec<(&'static str, &'static str)> {
    let mut out = Vec::new();
    for s in SCENES {
        let mut push = |smiles: &'static str| out.push((s.id, smiles));
        match &s.geometry {
            Geometry::Explicit { .. } => {}
            Geometry::Fill { components, .. } => components.iter().for_each(|c| push(c.smiles)),
            Geometry::Grid { species, .. } | Geometry::Bcc { species, .. }
            | Geometry::RockSalt { ions: species, .. } => {
                species.iter().for_each(|sp| push(sp.smiles))
            }
            Geometry::FillPlusFree { components, extra, .. } => {
                components.iter().for_each(|c| push(c.smiles));
                extra.iter().for_each(|sp| push(sp.smiles));
            }
            Geometry::Slab { ions, solvent, .. } => {
                ions.iter().chain(solvent.iter()).for_each(|sp| push(sp.smiles))
            }
        }
    }
    out
}

/// Bracket atoms (`[...]` contents) of a SMILES string.
fn brackets(smiles: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut rest = smiles;
    while let Some(open) = rest.find('[') {
        let tail = &rest[open + 1..];
        let close = tail.find(']').unwrap_or_else(|| panic!("unclosed bracket in {smiles:?}"));
        out.push(&tail[..close]);
        rest = &tail[close + 1..];
    }
    out
}

/// True when a bracket atom carries an isotope digit or a charge sign.
fn has_isotope_or_charge(atom: &str) -> bool {
    atom.chars().any(|c| c.is_ascii_digit() || c == '+' || c == '-')
}

#[test]
fn bracket_scanner_flags_isotopes_and_charges() {
    assert_eq!(brackets("[H]O[H]"), ["H", "H"]);
    assert!(brackets("O=O").is_empty());
    for bad in ["2H", "Na+", "Cl-", "13C", "Fe+2", "O--"] {
        assert!(has_isotope_or_charge(bad), "{bad}");
    }
    for ok in ["H", "Ar", "Na", "Cl"] {
        assert!(!has_isotope_or_charge(ok), "{ok}");
    }
}

#[test]
fn catalog_smiles_have_no_isotope_or_charge_brackets() {
    let all = catalog_smiles();
    assert!(!all.is_empty(), "no catalog SMILES found");
    let bad: Vec<String> = all
        .iter()
        .flat_map(|&(id, smi)| {
            brackets(smi)
                .into_iter()
                .filter(|a| has_isotope_or_charge(a))
                .map(move |a| format!("{id}: [{a}] in {smi:?}"))
        })
        .collect();
    assert!(bad.is_empty(), "catalog SMILES with isotope or charge brackets:\n{}", bad.join("\n"));
    // No catalog SMILES has a `#` (read as a triple bond since task 5.32,
    // skipped before), so the grammar change keeps every start-of-feature hash.
    let hashes: Vec<_> = all.iter().filter(|(_, s)| s.contains('#')).collect();
    assert!(hashes.is_empty(), "catalog SMILES with #: {hashes:?}");
    // Every catalog SMILES parses to at least one atom.
    for (id, smi) in &all {
        assert!(!parse_smiles(smi).atoms.is_empty(), "{id}: {smi:?} parses to no atoms");
    }
}
