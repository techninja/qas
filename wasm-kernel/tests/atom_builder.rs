//! The composition demo scene `atom_builder` (subatomic-expansion task 1.14;
//! design Component 12; Req 20.1, 1.7).
//!
//! * It is the first Scene_Catalog scene with the Subatomic_Layer flag on:
//!   it loads with the layer on under every preset, with no preset flag.
//! * Its load is the designed content: H₂, a lone H, ²H and ³H (H stored at
//!   their atomic masses, so Natural_Mode resolves the nuclide), and a
//!   Na⁺–Cl⁻ pair, with the two bonds seeded and no Morse override.
//! * The ops the demo is for work: ²H + p → ³He and ³H + p → ⁴He (drawn as
//!   He, the kernel element index 16), +e on Na⁺ and −e on Cl⁻ neutralise
//!   them, and −p on ¹H is rejected; 300 frames afterwards stay finite.
//!
//! Run: `cargo test --release --test atom_builder`
use wasm_kernel::physics::composition::*;
use wasm_kernel::physics::composition_api::{self as api, tickle, COMP_EVENT_STRIDE};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{find_scene, load_scene_by_id};

const EL_HE: usize = 16;

fn load(cfg: &str) -> State {
    let mut st = State::new();
    st.set_config(cfg).unwrap();
    assert!(load_scene_by_id(&mut st, "atom_builder"));
    st
}

#[test]
fn the_scene_opts_in_and_loads_its_designed_atoms() {
    assert!(find_scene("atom_builder").unwrap().subatomic);
    for cfg in PRESETS {
        let mut st = State::new();
        st.cfg = cfg;
        assert!(load_scene_by_id(&mut st, "atom_builder"));
        assert!(st.subatomic, "{}: the scene flag turns the layer on", cfg.name);
    }
    let st = load("baseline");
    let labels: Vec<String> = st.slots.iter().map(|&i| nuclide_label(&st, i)).collect();
    assert_eq!(labels, ["1H", "1H", "1H", "2H", "3H", "23Na", "35Cl"]);
    let ne: Vec<u8> = st.slots.iter().map(|&i| st.comp.ne[i]).collect();
    assert_eq!(ne, [1, 1, 1, 1, 1, 10, 18]);
    let net: Vec<i16> = st.slots.iter().map(|&i| net_charge(&st, i)).collect();
    assert_eq!(net, [0, 0, 0, 0, 0, 1, -1]);
    assert!(st.slots.iter().all(|&i| st.comp.n[i] == N_NATURAL), "every atom is Natural_Mode");
    let flags: Vec<u8> = st.slots.iter().map(|&i| snapshot_flags(&st, i)).collect();
    assert_eq!(flags[4] & SNAP_RADIOACTIVE, SNAP_RADIOACTIVE, "³H is radioactive");
    assert!(flags.iter().enumerate().all(|(k, f)| k == 4 || f & SNAP_RADIOACTIVE == 0));
    assert_eq!(st.n_morse_seed, 0, "the bonds are seeded at the pair-table values");
}

#[test]
fn composition_ops_build_helium_and_neutralise_the_ions() {
    for cfg in ["baseline", "legacy-40a8639"] {
        let mut st = load(cfg);
        let s = st.slots.clone();
        let ops = [(s[3], Op::AddP), (s[4], Op::AddP), (s[5], Op::AddE), (s[6], Op::RemoveE), (s[2], Op::AddN)];
        for &(slot, op) in &ops { tickle(&mut st, slot, op).unwrap(); }
        assert_eq!(tickle(&mut st, s[0], Op::RemoveP), Err(CompError::ZBelowOne));
        step_frame_inner(&mut st);
        assert_eq!(api::events(&st).len(), ops.len() * COMP_EVENT_STRIDE, "{cfg}: one event per op");
        let got: Vec<(String, usize, i16)> =
            s.iter().map(|&i| (nuclide_label(&st, i), st.el_idx[i], net_charge(&st, i))).collect();
        let want: Vec<(String, usize, i16)> = vec![
            ("1H".into(), 0, 0), ("1H".into(), 0, 0), ("2H".into(), 0, 0),
            // A proton without an electron: He⁺.
            ("3He".into(), EL_HE, 1), ("4He".into(), EL_HE, 1), ("23Na".into(), 5, 0), ("35Cl".into(), 9, 0),
        ];
        assert_eq!(got, want, "{cfg}");
        for _ in 0..300 { step_frame_inner(&mut st); }
        for &i in &st.slots {
            let b = i * ATOM_STRIDE;
            assert!(st.atoms[b..b + 11].iter().all(|x| x.is_finite()), "{cfg}: slot {i} is finite");
        }
    }
}
