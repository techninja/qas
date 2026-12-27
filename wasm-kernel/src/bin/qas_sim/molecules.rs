//! Final-state summaries for a Matrix_Row: reported-bond counts by pair type,
//! molecule formulas, and the `atoms` / `bond_list` detail items.
//!
//! Molecules follow the graph rule of `src/sim/moleculeDetector.js`: every
//! active atom is a vertex, every reported bond an edge, and each connected
//! component (a lone atom included) is one molecule. Formulas use the order of
//! `classifyCluster` in `src/data/moleculeClassifier.js`: C first, then H,
//! then the other symbols alphabetically, with a count suffix above 1.
#![allow(dead_code)]

use crate::matrix::row::{AtomRec, BondRec, Counts, MolRec, TrajFrame};
use crate::output::EL_SYMS;
use crate::single::pair_key;
use std::collections::BTreeMap;
use wasm_kernel::physics::*;

/// Symbol of slot `i`: its kernel element row's, or for an Unsupported_Element
/// (on the Ne host row, design D4) the element of its composition Z, so the
/// molecules line, the worker Product_Counts and the parity mirror name it
/// alike (subatomic-expansion task 11.7, Req 28.6). Only a Composition_API op
/// or an unsupported loader label makes one; no catalog scene has one.
fn sym(st: &State, i: usize) -> &'static str {
    if st.comp.unsupported[i] { return composition::symbol(st.comp.z[i]); }
    EL_SYMS.get(st.el_idx[i]).copied().unwrap_or("?")
}

/// Slot pairs `(i, j)` of the reported bonds, in bond-buffer order.
pub fn reported_bonds(st: &State) -> Vec<(usize, usize)> {
    (0..st.n_bonds)
        .filter(|&b| st.bonds[b*BOND_STRIDE+5] >= 0.5 && st.bonds[b*BOND_STRIDE+6] >= 0.5)
        .map(|b| (st.bonds[b*BOND_STRIDE] as usize, st.bonds[b*BOND_STRIDE+1] as usize))
        .collect()
}

/// Reported bonds by `"A-B"` (symbols in alphabetical order).
pub fn bond_counts(st: &State) -> Counts {
    let mut m = Counts::new();
    for (i, j) in reported_bonds(st) {
        *m.entry(pair_key(st.el_idx[i], st.el_idx[j])).or_insert(0) += 1;
    }
    m
}

/// Formula of one molecule from its symbol counts (`moleculeClassifier.js` order).
pub fn hill_formula(counts: &BTreeMap<&str, u32>) -> String {
    let mut syms: Vec<&str> = counts.keys().copied().collect();
    let rank = |s: &str| match s { "C" => 0, "H" => 1, _ => 2 };
    syms.sort_by(|a, b| rank(a).cmp(&rank(b)).then(a.cmp(b)));
    syms.iter().map(|s| match counts[s] { 1 => s.to_string(), n => format!("{s}{n}") }).collect()
}

/// Formula → count over the connected components of the reported-bond graph.
pub fn formulas(st: &State) -> Counts {
    formulas_of(&st.slots, |i| sym(st, i), &reported_bonds(st))
}

/// `formulas` on an explicit graph: `atoms` are vertex ids, `edges` pairs of them.
/// Edges naming an id outside `atoms` are ignored.
pub fn formulas_of<'a>(atoms: &[usize], el: impl Fn(usize) -> &'a str, edges: &[(usize, usize)]) -> Counts {
    let pos: BTreeMap<usize, usize> = atoms.iter().enumerate().map(|(k, &a)| (a, k)).collect();
    let mut adj = vec![Vec::new(); atoms.len()];
    for &(i, j) in edges {
        if let (Some(&a), Some(&b)) = (pos.get(&i), pos.get(&j)) { adj[a].push(b); adj[b].push(a); }
    }
    let mut seen = vec![false; atoms.len()];
    let mut out = Counts::new();
    for start in 0..atoms.len() {
        if seen[start] { continue; }
        seen[start] = true;
        let mut queue = std::collections::VecDeque::from([start]);
        let mut counts: BTreeMap<&str, u32> = BTreeMap::new();
        while let Some(k) = queue.pop_front() {
            *counts.entry(el(atoms[k])).or_insert(0) += 1;
            for &n in &adj[k] {
                if !seen[n] { seen[n] = true; queue.push_back(n); }
            }
        }
        *out.entry(hill_formula(&counts)).or_insert(0) += 1;
    }
    out
}

/// Active atoms with element and position (`detail: atoms`).
pub fn atom_list(st: &State) -> Vec<AtomRec> {
    st.slots.iter().map(|&i| AtomRec {
        i, el: sym(st, i).to_string(),
        x: st.atoms[i*ATOM_STRIDE], y: st.atoms[i*ATOM_STRIDE+1], z: st.atoms[i*ATOM_STRIDE+2],
    }).collect()
}

/// One `detail: traj` frame: positions, velocities, and the current per-atom
/// charge (`atoms[i·ATOM_STRIDE + 10]`) of the active slots in slot order.
/// Composition stays `None` until the kernel has composition buffers.
pub fn traj_frame(st: &State, frame: u64) -> TrajFrame {
    let n = st.slots.len();
    let mut f = TrajFrame { frame, i: Vec::with_capacity(n), el: Vec::with_capacity(n),
        pos: Vec::with_capacity(3 * n), vel: Vec::with_capacity(3 * n), q: Vec::with_capacity(n), comp: None };
    for &i in &st.slots {
        let a = &st.atoms[i*ATOM_STRIDE..(i+1)*ATOM_STRIDE];
        f.i.push(i);
        f.el.push(sym(st, i).to_string());
        f.pos.extend_from_slice(&a[0..3]);
        f.vel.extend_from_slice(&a[3..6]);
        f.q.push(a[10]);
    }
    f
}

/// e·pm per debye: 1 D = 10⁻²¹/c C·m = 3.33564·10⁻³⁰ C·m over
/// 1.602176634·10⁻¹⁹ C · 10⁻¹² m (the constant of `metricsDipole.js`).
pub const E_PM_PER_DEBYE: f64 = 20.819434;

/// Per-molecule net charge and Dipole_Moment (Req 24.1) of the final state.
///
/// Molecules are the connected components of the reported-bond graph (as
/// `formulas`), in order of their lowest slot. Each molecule is unwrapped
/// along its bonds by minimum-image steps from that lowest slot, then
/// μ = Σ qᵢ (rᵢ − r̄) with r̄ the geometric centre of the unwrapped molecule
/// (origin-independent for a neutral molecule and box-independent for an
/// ion, as `metricsDipole.js`), q = `atoms[i·ATOM_STRIDE + 10]` (e), and
/// `dipole_d` = |μ| / `E_PM_PER_DEBYE`. Reporting only: allocates.
pub fn dipoles(st: &State) -> Vec<MolRec> {
    let mut slots = st.slots.clone();
    slots.sort_unstable();
    let pos: BTreeMap<usize, usize> = slots.iter().enumerate().map(|(k, &a)| (a, k)).collect();
    let mut adj = vec![Vec::new(); slots.len()];
    for (i, j) in reported_bonds(st) {
        if let (Some(&a), Some(&b)) = (pos.get(&i), pos.get(&j)) { adj[a].push(b); adj[b].push(a); }
    }
    let p = |i: usize| [st.atoms[i*ATOM_STRIDE], st.atoms[i*ATOM_STRIDE+1], st.atoms[i*ATOM_STRIDE+2]];
    let mut seen = vec![false; slots.len()];
    let mut out = Vec::new();
    for start in 0..slots.len() {
        if seen[start] { continue; }
        seen[start] = true;
        let mut un: Vec<(usize, [f64; 3])> = vec![(slots[start], p(slots[start]))];
        let mut queue = std::collections::VecDeque::from([(start, 0usize)]);
        while let Some((k, uk)) = queue.pop_front() {
            for &n in &adj[k] {
                if seen[n] { continue; }
                seen[n] = true;
                let (a, b) = (p(slots[k]), p(slots[n]));
                let (dx, dy, dz) = mic(b[0] - a[0], b[1] - a[1], b[2] - a[2], st.width_pm, st.height_pm, st.depth_pm);
                let base = un[uk].1;
                un.push((slots[n], [base[0] + dx, base[1] + dy, base[2] + dz]));
                queue.push_back((n, un.len() - 1));
            }
        }
        let inv = 1.0 / un.len() as f64;
        let mut c = [0.0; 3];
        for (_, r) in &un { for d in 0..3 { c[d] += r[d] * inv; } }
        let (mut mu, mut q) = ([0.0f64; 3], 0.0f64);
        let mut counts: BTreeMap<&str, u32> = BTreeMap::new();
        for &(i, r) in &un {
            let qi = st.atoms[i*ATOM_STRIDE+10];
            q += qi;
            for d in 0..3 { mu[d] += qi * (r[d] - c[d]); }
            *counts.entry(sym(st, i)).or_insert(0) += 1;
        }
        let mut atoms: Vec<usize> = un.iter().map(|&(i, _)| i).collect();
        atoms.sort_unstable();
        let norm = (mu[0] * mu[0] + mu[1] * mu[1] + mu[2] * mu[2]).sqrt();
        out.push(MolRec { formula: hill_formula(&counts), atoms, q, dipole_d: norm / E_PM_PER_DEBYE });
    }
    out
}

/// Reported bonds with their pair type (`detail: bond_list`).
pub fn bond_list(st: &State) -> Vec<BondRec> {
    reported_bonds(st).into_iter()
        .map(|(i, j)| BondRec { i, j, pair: pair_key(st.el_idx[i], st.el_idx[j]) })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use wasm_kernel::scenes::load_scene_by_id_seeded;

    #[test]
    fn hill_order_matches_classifier() {
        let f = |v: &[(&'static str, u32)]| hill_formula(&v.iter().copied().collect());
        assert_eq!(f(&[("O", 1), ("H", 2)]), "H2O");
        assert_eq!(f(&[("O", 2), ("C", 1)]), "CO2");
        assert_eq!(f(&[("H", 4), ("C", 1)]), "CH4");
        assert_eq!(f(&[("Cl", 1), ("H", 1)]), "HCl");
        assert_eq!(f(&[("Na", 1), ("Cl", 1)]), "ClNa");
        assert_eq!(f(&[("Ar", 1)]), "Ar");
    }

    #[test]
    fn components_include_lone_atoms() {
        // 0-1-2 water (H, O, H), 3-4 H2, 5 lone Ar, 6 lone H; edge to unknown id 9 ignored.
        let el = ["H", "O", "H", "H", "H", "Ar", "H"];
        let atoms: Vec<usize> = (0..7).collect();
        let m = formulas_of(&atoms, |i| el[i], &[(1, 0), (1, 2), (3, 4), (6, 9)]);
        let want: Counts = [("H2O", 1), ("H2", 1), ("Ar", 1), ("H", 1)]
            .iter().map(|&(k, v)| (k.to_string(), v)).collect();
        assert_eq!(m, want);
    }

    #[test]
    fn dipole_of_loaded_water_matches_point_charges_and_survives_wrapping() {
        let mut st = State::new();
        assert!(load_scene_by_id_seeded(&mut st, "mol_h2o", None));
        // q_H = 0.33 e at 96 pm, θ = 104.5°: |μ| = 2·0.33·96·cos 52.25° e·pm.
        let want = 2.0 * 0.33 * 96.0 * 52.25f64.to_radians().cos() / E_PM_PER_DEBYE;
        let m = dipoles(&st);
        assert_eq!(m.len(), 1);
        assert_eq!((m[0].formula.as_str(), m[0].atoms.clone()), ("H2O", vec![0, 1, 2]));
        assert!((m[0].dipole_d - want).abs() < 1e-5 && m[0].q.abs() < 1e-12, "{m:?} vs {want}");
        // Shift by 1990 pm in x and wrap: O at 3990, one H wraps to ≈ 66 pm.
        // The molecule now straddles the boundary; |μ| is unchanged.
        for &i in &st.slots.clone() {
            st.atoms[i * ATOM_STRIDE] = (st.atoms[i * ATOM_STRIDE] + 1990.0).rem_euclid(st.width_pm);
        }
        assert!(st.atoms[ATOM_STRIDE] < 100.0);
        let w = dipoles(&st);
        assert!((w[0].dipole_d - m[0].dipole_d).abs() < 1e-9, "{w:?} vs {m:?}");
    }

    #[test]
    fn an_unsupported_element_is_named_by_its_z() {
        use wasm_kernel::physics::composition_api::{tickle, Op};
        let mut st = State::new();
        assert!(load_scene_by_id_seeded(&mut st, "atom_builder", None));
        let names = |st: &State| st.slots.iter().map(|&i| sym(st, i)).collect::<Vec<_>>();
        assert_eq!(names(&st), ["H", "H", "H", "H", "H", "Na", "Cl"], "rows as before");
        // ²³Na + p + p → ²⁵Al: no Element_Table row, so the Ne host row (D4).
        let na = st.slots[5];
        for _ in 0..2 { tickle(&mut st, na, Op::AddP).unwrap(); }
        step_frame_inner(&mut st);
        assert!(st.comp.unsupported[na] && st.el_idx[na] == composition::UNSUPPORTED_EL);
        assert_eq!(names(&st)[5], "Al");
        assert!(formulas(&st).keys().any(|f| f.contains("Al")), "{:?}", formulas(&st));
        assert!(!formulas(&st).keys().any(|f| f.contains("Ne")));
        assert_eq!(atom_list(&st)[5].el, "Al");
        assert_eq!(traj_frame(&st, 1).el[5], "Al");
    }
    #[test]
    fn knallgas_formulas_and_bonds_agree() {
        let mut st = State::new();
        load_scene_by_id_seeded(&mut st, "knallgas", None);
        for _ in 0..5 { step_frame_inner(&mut st); }
        let atoms: u32 = formulas(&st).iter().map(|(f, n)| {
            let digits: u32 = f.split(|c: char| c.is_ascii_alphabetic()).filter(|s| !s.is_empty())
                .map(|s| s.parse::<u32>().unwrap() - 1).sum();
            let letters = f.chars().filter(|c| c.is_ascii_uppercase()).count() as u32;
            (digits + letters) * n
        }).sum();
        assert_eq!(atoms as usize, st.n_atoms);
        let bonds = bond_counts(&st);
        assert_eq!(bonds.values().sum::<u32>() as usize, count_bonds(&st));
        assert!(bonds.keys().all(|k| { let (a, b) = k.split_once('-').unwrap(); a <= b }));
        assert_eq!(bond_list(&st).len(), count_bonds(&st));
        assert_eq!(atom_list(&st).len(), st.n_atoms);
    }

    #[test]
    fn row_from_a_real_run_round_trips() {
        use crate::matrix::row::{row_to_csv, row_to_jsonl, write_csv_header, Row};
        use crate::matrix::spec::{expand, Catalog, MatrixSpec};
        let cat = Catalog::kernel();
        let spec = MatrixSpec::from_args("t", &["scene=knallgas", "frames=20", "spark=5"]).unwrap();
        let cell = expand(&spec, &cat).remove(0);
        let mut p = crate::single::RunParams::from_args(
            &crate::args::parse(&["knallgas", "20", "--spark-at", "5", "--no-timing"]).unwrap());
        p.output.no_timing = true;
        let mut probe = crate::single::CellProbe::default();
        crate::single::run_single(&p, &mut Vec::new(), &mut Vec::new(), &mut probe).unwrap();
        // run_single does not return its final State; the frame-0 state is
        // enough to fill the maps for a serialization check.
        let st = crate::single::build_state(&p).unwrap().0;
        let row = Row::from_probe(&cell, &probe.view(), bond_counts(&st), formulas(&st));
        assert_eq!(row.ke_ratio_final, probe.ke_ratio.last().copied());
        assert_eq!(row.state_hash, Some(probe.state_hash));
        assert_eq!((row.frame_ms_mean, row.frame_ms_p95), (None, None));
        assert!(row.spark_fired && !row.products.is_empty());
        let mut buf = Vec::new();
        let cols = write_csv_header(&mut buf, std::slice::from_ref(&row)).unwrap();
        let header = String::from_utf8(buf).unwrap();
        assert_eq!(Row::from_csv(&header, &row_to_csv(&row, &cols)).unwrap(), row);
        assert_eq!(Row::from_jsonl(&row_to_jsonl(&row)).unwrap(), row);
    }
}
