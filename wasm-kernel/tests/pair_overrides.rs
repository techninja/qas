// BOND_TABLE correction presets (Req 21.5, task 19.3): a preset's
// `pair_overrides` replace pair-table cells at load and on `set_config`, and
// presets without overrides leave the table untouched.
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{load_scene_by_id, PAIR_TABLE};

const NA: usize = 5;
const CL: usize = 9;
const H: usize = 0;
const O: usize = 3;

fn cell(st: &State, a: usize, b: usize) -> (f64, f64, f64) {
    let (de, r0, al, ..) = pair_params(st, a, b);
    (de, r0, al)
}

#[test]
fn set_config_applies_and_restores_overrides() {
    let mut st = State::new();
    st.load_pair_table(&PAIR_TABLE);
    let orig = cell(&st, NA, CL);
    st.set_config("bt-cl-na").unwrap();
    assert_eq!(cell(&st, CL, NA), (orig.0, 236.08, 0.8969));
    // A table loaded under the preset is overridden too (wasm_set_pair_table path).
    st.load_pair_table(&PAIR_TABLE);
    assert_eq!(cell(&st, NA, CL), (orig.0, 236.08, 0.8969));
    st.set_config("bt-h-h").unwrap();
    assert_eq!(cell(&st, NA, CL), orig);
    assert_eq!(cell(&st, 0, 0).0, 458.39);
    // The frozen golden preset keeps the pre-correction Cl–Na entry.
    st.set_config("legacy-40a8639").unwrap();
    assert_eq!(cell(&st, NA, CL), (412.0, 200.0, 1.1));
    assert_eq!(cell(&st, 0, 0).0, PAIR_TABLE[0]);
    st.set_config("baseline-pre-wf3").unwrap();
    assert_eq!(st.pair_table, PAIR_TABLE.to_vec());
    // `baseline` carries the folded `water-fix-3` H–O row (task 24.8) and
    // nothing else.
    st.set_config("baseline").unwrap();
    assert_eq!(cell(&st, H, O), (487.09, PAIR_TABLE[(H * N_ELEMENTS + O) * 7 + 1], 2.2520));
    // Overrides write the canonical (lower element first) cell only.
    let mut want = PAIR_TABLE.to_vec();
    want[(H * N_ELEMENTS + O) * 7] = 487.09;
    want[(H * N_ELEMENTS + O) * 7 + 2] = 2.2520;
    assert_eq!(st.pair_table, want);
}

#[test]
fn seeded_bonds_follow_overrides_but_keep_custom_values() {
    let mut st = State::new();
    st.set_config("bt-h-h").unwrap();
    st.load_pair_table(&PAIR_TABLE);
    let (de, r0, al) = (PAIR_TABLE[0], PAIR_TABLE[1], PAIR_TABLE[2]);
    assert_eq!(st.effective_bond(0, 0, de, r0, al), (458.39, r0, al));
    assert_eq!(st.effective_bond(0, 0, 1.8 * de, r0, al).0, 1.8 * 458.39);
    assert_eq!(st.effective_bond(0, 0, 300.0, 80.0, 2.5), (300.0, 80.0, 2.5));
    st.set_config("baseline-pre-wf3").unwrap();
    assert_eq!(st.effective_bond(0, 0, de, r0, al), (de, r0, al));
}

#[test]
fn scene_load_under_preset_uses_corrected_table_without_morse_seeds() {
    let mut a = State::new();
    assert!(load_scene_by_id(&mut a, "knallgas"));
    let mut b = State::new();
    b.set_config("bt-h-h").unwrap();
    assert!(load_scene_by_id(&mut b, "knallgas"));
    assert_eq!(cell(&b, 0, 0).0, 458.39);
    assert_eq!(b.cfg.name, "bt-h-h");
    // Seeded H–H bonds follow the corrected table instead of becoming
    // per-atom Morse overrides with the old values.
    assert_eq!(a.n_morse_seed, b.n_morse_seed);
    assert_eq!(a.n_bonds, b.n_bonds);
    assert!(a.n_bonds > 0, "knallgas seeds H–H bonds");
}
