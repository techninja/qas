//! Scene_Catalog SMILES guard (Req 3.2, 3.4; design finding on `parse_smiles`).
//!
//! Before subatomic-expansion task 1.6, `layout::parse_smiles` skipped
//! isotope digits, read a charged bracket such as `[Na+]` as the unknown
//! symbol `Na+` (element 0, H), and read any symbol outside `EL_SYMS` as H.
//! Task 1.6 extends the bracket grammar (isotope, charge, any of the 118
//! symbols, with a composition label). That can change an existing scene
//! only if a catalog SMILES already has a bracket atom with an isotope digit,
//! a charge sign, or a symbol outside `EL_SYMS`. This test asserts that none
//! does and that no catalog atom carries a label that applies, so the
//! grammar change keeps every start-of-feature hash.
//!
//! The Subatomic_Layer scenes (`subatomic: true`, task 3.11's decay scenes)
//! are new and use labels by design (`[3H]`, `[210Bi]`, `[22Na]`); the guard
//! covers the scenes that predate the feature, and
//! `opted_in_scenes_label_their_nuclides` checks that the new labels apply.
//!
//! Run: `cargo test --release --features cli --test catalog_smiles`
use wasm_kernel::layout::{parse_smiles, EL_SYMS};
use wasm_kernel::scenes::{Geometry, SceneDef, SCENES};

/// Every SMILES string used by a layout of the scenes `keep` selects, tagged with its scene id.
fn smiles_of(keep: impl Fn(&SceneDef) -> bool) -> Vec<(&'static str, &'static str)> {
    let mut out = Vec::new();
    for s in SCENES.iter().filter(|s| keep(*s)) {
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

/// Every SMILES string of a scene that predates the feature (flag off).
fn catalog_smiles() -> Vec<(&'static str, &'static str)> { smiles_of(|s| !s.subatomic) }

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
    // Task 1.6: every bracket symbol is a kernel element, so the 118-symbol
    // reading gives the same element index as before, and no atom takes a
    // composition label.
    for (id, smi) in &all {
        for a in brackets(smi) {
            assert!(EL_SYMS.contains(&a), "{id}: bracket [{a}] in {smi:?} is not an EL_SYMS symbol");
        }
        let m = parse_smiles(smi);
        assert!(m.labels.iter().all(|l| !l.applies()), "{id}: {smi:?} has a composition label");
        assert_eq!(m.labels.len(), m.atoms.len(), "{id}");
    }
}

/// Task 3.11: every bracket atom of an opted-in scene's SMILES carries a
/// composition label that applies (an isotope here), so the load takes its
/// nuclide from the label.
#[test]
fn opted_in_scenes_label_their_nuclides() {
    let new = smiles_of(|s| s.subatomic);
    assert!(!new.is_empty(), "the decay scenes use SMILES layouts");
    for (id, smi) in &new {
        let m = parse_smiles(smi);
        assert!(m.labels.iter().all(|l| l.applies() && l.a > 0), "{id}: {smi:?} labels every atom's isotope");
    }
}
