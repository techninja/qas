//! Property 19: Transition list is exact (Req 9.5).
//!
//! After every frame, `st.transitions[..n_transitions]` must hold exactly the
//! unreported pairs with OFF ≤ BO ≤ ON, each once, as (i, j, BO) with i < j,
//! where BO matches an independent brute-force evaluation bit for bit. When
//! more than MAX_TRANSITIONS pairs qualify, the buffer holds MAX_TRANSITIONS
//! distinct qualifying pairs.
//!
//! Run: `cargo test --release --features cli --test reporter_transitions`
use std::collections::{BTreeMap, BTreeSet};
use proptest::prelude::*;
use wasm_kernel::physics::report::{is_reported, compute_bond_list};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{load_scene_def_seeded, load_scene_by_id, SCENES};

/// BO of every non-noble active pair (i < j), computed independently of the
/// cell list with the same formula the reporter uses.
fn brute_bo(st: &State) -> BTreeMap<(usize, usize), f64> {
    let mut out = BTreeMap::new();
    for (k, &i) in st.slots.iter().enumerate() {
        for &j in &st.slots[k + 1..] {
            let (de, r0, alpha, noble, r_pi, p_bo3, p_bo4) = pair_params(st, st.el_idx[i], st.el_idx[j]);
            let _ = (de, alpha);
            if noble { continue; }
            let dx = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
            let dy = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
            let dz = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
            let (dx, dy, dz) = mic(dx, dy, dz, st.width_pm, st.height_pm, st.depth_pm);
            let r = (dx*dx + dy*dy + dz*dz).sqrt().max(1.0);
            out.insert((i, j), bond_order_total(r, r0, r_pi, p_bo3, p_bo4));
        }
    }
    out
}

/// Expected Transition_Pairs: unreported pairs with OFF ≤ BO ≤ ON.
fn expected(st: &State) -> BTreeMap<(usize, usize), f64> {
    let (on, off) = (st.cfg.report_on, st.cfg.report_off);
    brute_bo(st).into_iter()
        .filter(|&((i, j), bo)| bo >= off && bo <= on && !is_reported(st, i, j))
        .collect()
}

/// Checks the buffer against `expected`. Returns the number of transitions.
fn check_transitions(st: &State) -> Result<usize, String> {
    let exp = expected(st);
    let n = st.n_transitions;
    if n > MAX_TRANSITIONS { return Err(format!("n_transitions {n} > cap")); }
    let mut seen = BTreeSet::new();
    for t in 0..n {
        let b = t * TRANSITION_STRIDE;
        let (i, j, bo) = (st.transitions[b] as usize, st.transitions[b+1] as usize, st.transitions[b+2]);
        if i >= j { return Err(format!("entry {t}: i={i} !< j={j}")); }
        if !seen.insert((i, j)) { return Err(format!("duplicate pair ({i},{j})")); }
        match exp.get(&(i, j)) {
            None => return Err(format!("unexpected pair ({i},{j}) bo={bo} reported={}", is_reported(st, i, j))),
            Some(&e) if e.to_bits() != bo.to_bits() => return Err(format!("({i},{j}) bo {bo} != {e}")),
            _ => {}
        }
    }
    let want = exp.len().min(MAX_TRANSITIONS);
    if n != want {
        let missing: Vec<_> = exp.keys().filter(|k| !seen.contains(k)).take(5).collect();
        return Err(format!("n_transitions {n} != expected {want}; missing e.g. {missing:?}"));
    }
    Ok(n)
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 24, ..ProptestConfig::default() })]

    /// **Validates: Requirements 9.5**
    #[test]
    fn prop19_transition_list_is_exact(scene in 0..SCENES.len(), seed in 0u64..1000, frames in 1usize..16) {
        let mut st = State::new();
        load_scene_def_seeded(&mut st, &SCENES[scene], Some(seed));
        for f in 0..frames {
            step_frame_inner(&mut st);
            if let Err(e) = check_transitions(&st) {
                prop_assert!(false, "scene {} seed {seed} frame {f}: {e}", SCENES[scene].id);
            }
        }
    }
}

/// The band is exercised in real scenes (the property is not vacuous).
#[test]
fn real_scenes_produce_transitions() {
    let mut total = 0;
    for def in SCENES {
        let mut st = State::new();
        load_scene_def_seeded(&mut st, def, None);
        for _ in 0..20 {
            step_frame_inner(&mut st);
            total += check_transitions(&st).unwrap_or_else(|e| panic!("{}: {e}", def.id));
        }
    }
    assert!(total > 0, "no Transition_Pairs in any scene");
}

/// More than MAX_TRANSITIONS qualifying pairs: the buffer is capped and holds
/// distinct qualifying pairs only.
#[test]
fn transition_buffer_caps_at_max() {
    let mut st = State::new();
    assert!(load_scene_by_id(&mut st, "knallgas"));
    let el = st.el_idx[st.slots[0]];
    let (_, r0, _, noble, r_pi, p_bo3, p_bo4) = pair_params(&st, el, el);
    assert!(!noble);
    // Distance with BO midway in the band (BO decreases with r).
    let target = 0.5 * (st.cfg.report_on + st.cfg.report_off);
    let (mut lo, mut hi) = (r0, 3.0 * r0);
    for _ in 0..200 {
        let mid = 0.5 * (lo + hi);
        if bond_order_total(mid, r0, r_pi, p_bo3, p_bo4) > target { lo = mid; } else { hi = mid; }
    }
    let d = 0.5 * (lo + hi);
    // 128 regular tetrahedra (edge d) on a 8×4×4 grid, 1000 pm apart: 768 band pairs.
    for k in 0..MAX_ATOMS { st.active[k] = false; }
    st.reported.iter_mut().for_each(|w| *w = 0);
    st.n_bonds = 0;
    st.width_pm = 8000.0; st.height_pm = 4000.0; st.depth_pm = 4000.0;
    let s = d / (2.0f64).sqrt();
    let verts = [[0.0, 0.0, 0.0], [s, s, 0.0], [s, 0.0, s], [0.0, s, s]];
    let mut slot = 0;
    for cx in 0..8 { for cy in 0..4 { for cz in 0..4 {
        let base = [500.0 + 1000.0 * cx as f64, 500.0 + 1000.0 * cy as f64, -1500.0 + 1000.0 * cz as f64];
        for v in &verts {
            for a in 0..3 { st.atoms[slot*ATOM_STRIDE + a] = base[a] + v[a]; }
            st.el_idx[slot] = el;
            st.active[slot] = true;
            slot += 1;
        }
    }}}
    st.rebuild_slots();
    let (w, h, dp) = (st.width_pm, st.height_pm, st.depth_pm);
    st.cell_list.rebuild_from(&st.atoms, &st.slots, w, h, dp, st.cfg.cells_uniform);
    compute_bond_list(&mut st);
    assert_eq!(st.n_bonds, 0);
    assert_eq!(expected(&st).len(), 768);
    assert_eq!(check_transitions(&st), Ok(MAX_TRANSITIONS));
}
