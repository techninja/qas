//! Element-set expansion (subatomic-expansion task 1.4, D4/D23, Req 1.6, 4.1).
//!
//! He, Li, Be, B, Ne are appended at indices 16–20; the 16 original indices,
//! their pair cells and their element rows keep their values; every pair
//! with an appended element is non-bonding (noble flag); and the 16-element
//! table formats accepted before the expansion (legacy JSON scenes,
//! fixtures, the browser's element table) load the same cells as before.
//!
//! Run: `cargo test --release --features cli --test element_set`
use wasm_kernel::layout::{el_mass, parse_smiles, EL_SYMS};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{copy_el_table, load_scene_def, Geometry, Ignition, SceneDef, A, EL_TABLE, PAIR_TABLE, PAIR_TABLE_V1};

const OLD: [&str; 16] = ["H","C","N","O","F","Na","Mg","P","S","Cl","Ar","K","Ca","Fe","Br","I"];

#[test]
fn indices_only_append() {
    assert_eq!(N_ELEMENTS, 21);
    assert_eq!(EL_SYMS.len(), N_ELEMENTS);
    assert_eq!(&EL_SYMS[..N_ELEMENTS_V1], &OLD);
    assert_eq!(&EL_SYMS[N_ELEMENTS_V1..], &["He", "Li", "Be", "B", "Ne"]);
    assert_eq!(EL_TABLE.len(), N_ELEMENTS * EL_STRIDE);
    let masses: Vec<f64> = (16..21).map(el_mass).collect();
    assert_eq!(masses, [4.0026, 6.94, 9.0122, 10.81, 20.180]);
    // SMILES: the appended symbols parse to their own index; two-letter
    // symbols that existed before are unchanged.
    let els = |s: &str| parse_smiles(s).atoms;
    assert_eq!(els("[He]"), [16]);
    assert_eq!(els("[Li]"), [17]);
    assert_eq!(els("[Be]"), [18]);
    assert_eq!(els("B"), [19]);
    assert_eq!(els("[Ne]"), [20]);
    assert_eq!(els("BrCCl[Na]O[Ar]"), [14, 1, 9, 5, 3, 10]);
}

#[test]
fn widened_pair_table_keeps_every_original_cell() {
    let k = |a: usize, b: usize| (a * N_ELEMENTS + b) * PAIR_STRIDE;
    for a in 0..N_ELEMENTS {
        for b in 0..N_ELEMENTS {
            let row = &PAIR_TABLE[k(a, b)..k(a, b) + PAIR_STRIDE];
            if a < 16 && b < 16 {
                let s = (a * 16 + b) * PAIR_STRIDE;
                assert_eq!(row, &PAIR_TABLE_V1[s..s + PAIR_STRIDE], "{}-{}", EL_SYMS[a], EL_SYMS[b]);
            } else {
                assert_eq!(row, &PAIR_NONBONDING, "{}-{}", EL_SYMS[a], EL_SYMS[b]);
            }
        }
    }
    let st = State::new();
    for a in 16..N_ELEMENTS {
        for b in 0..N_ELEMENTS { assert!(pair_params(&st, a, b).3, "new pair {a}-{b} noble in State::new"); }
    }
}

/// `load_pair_table` as it was before the expansion, on a 16-wide table.
fn old_load(prev: &[f64], src: &[f64]) -> Vec<f64> {
    let mut t = prev.to_vec();
    let n = src.len().min(t.len());
    t[..n].copy_from_slice(&src[..n]);
    t
}

#[test]
fn sixteen_element_pair_tables_load_the_same_cells() {
    // Any length: the native layout's 16×16 block equals the old load, and
    // the appended pairs are non-bonding. Starting from a table that is not
    // the default checks that cells past a short input keep their value.
    let prev16: Vec<f64> = (0..PAIR_TABLE_LEN_V1).map(|i| 1000.0 + i as f64).collect();
    let src16: Vec<f64> = (0..2 * PAIR_TABLE_LEN_V1).map(|i| -(i as f64) - 0.5).collect();
    for len in [0, 1, 7, 100, 1024, 1791, PAIR_TABLE_LEN_V1, PAIR_TABLE_LEN_V1 + 1, 3000, PAIR_TABLE_LEN + 1] {
        let mut st = State::new();
        // A preset without `pair_overrides`, so the loaded cells are visible as-is.
        st.set_config("baseline-pre-wf3").unwrap();
        st.load_pair_table(&prev16);
        st.load_pair_table(&src16[..len]);
        let want = old_load(&prev16, &src16[..len]);
        for a in 0..N_ELEMENTS {
            for b in 0..N_ELEMENTS {
                for c in 0..PAIR_STRIDE {
                    let got = st.pair_table[(a * N_ELEMENTS + b) * PAIR_STRIDE + c];
                    let exp = if a < 16 && b < 16 { want[(a * 16 + b) * PAIR_STRIDE + c] } else { PAIR_NONBONDING[c] };
                    assert_eq!(got.to_bits(), exp.to_bits(), "len {len} cell {a}-{b}.{c}");
                }
            }
        }
        assert_eq!(st.pair_base, st.pair_table, "len {len}");
    }
    // The 16-element catalog table and the native one load identically.
    let (mut a, mut b) = (State::new(), State::new());
    a.set_config("baseline-pre-wf3").unwrap();
    b.set_config("baseline-pre-wf3").unwrap();
    a.load_pair_table(&PAIR_TABLE_V1);
    b.load_pair_table(&PAIR_TABLE);
    assert_eq!(a.pair_table, b.pair_table);
    assert_eq!(a.pair_table, PAIR_TABLE.to_vec());
}

#[test]
fn sixteen_element_el_tables_fill_the_appended_rows() {
    let tail = &EL_TABLE[16 * EL_STRIDE..];
    // Pre-G1 stride 6 (legacy JSON scenes and fixtures): widened, UFF from EL_TABLE.
    let legacy: Vec<f64> = (0..16 * EL_STRIDE_LEGACY).map(|i| i as f64 + 0.25).collect();
    let mut t = vec![-1.0; N_ELEMENTS * EL_STRIDE];
    copy_el_table(&mut t, &legacy);
    for e in 0..16 {
        assert_eq!(&t[e * 8..e * 8 + 6], &legacy[e * 6..e * 6 + 6]);
        assert_eq!(&t[e * 8 + 6..e * 8 + 8], &EL_TABLE[e * 8 + 6..e * 8 + 8]);
    }
    assert_eq!(&t[16 * EL_STRIDE..], tail);
    // The browser's 16 × 8 table: copied, then the appended rows from EL_TABLE.
    let browser: Vec<f64> = (0..16 * EL_STRIDE).map(|i| i as f64 * 0.5).collect();
    let mut t = vec![-1.0; N_ELEMENTS * EL_STRIDE];
    copy_el_table(&mut t, &browser);
    assert_eq!(&t[..16 * EL_STRIDE], &browser[..]);
    assert_eq!(&t[16 * EL_STRIDE..], tail);
    // A short table keeps the cells it does not reach, as before.
    let mut t = vec![-1.0; N_ELEMENTS * EL_STRIDE];
    copy_el_table(&mut t, &browser[..20]);
    assert_eq!(&t[..20], &browser[..20]);
    assert!(t[20..16 * EL_STRIDE].iter().all(|&x| x == -1.0));
    // The native layout is copied as-is.
    let native: Vec<f64> = (0..N_ELEMENTS * EL_STRIDE).map(|i| i as f64).collect();
    copy_el_table(&mut t, &native);
    assert_eq!(t, native);
}

/// One atom of each appended element 150 pm from an O atom of a water
/// molecule and from each other.
fn mixed_scene() -> &'static SceneDef {
    let mut atoms = vec![
        A { x: 1000.0, y: 1000.0, z: 0.0, mass: 15.999, charge: 0.0, el: 3 },
        A { x: 1095.0, y: 1000.0, z: 0.0, mass: 1.008, charge: 0.0, el: 0 },
        A { x: 976.0, y: 1092.0, z: 0.0, mass: 1.008, charge: 0.0, el: 0 },
    ];
    for (k, el) in (16..21).enumerate() {
        let phi = k as f64 * 1.2566;
        atoms.push(A { x: 1000.0 + 150.0 * phi.cos(), y: 1000.0 - 150.0 * phi.sin() - 60.0,
                       z: 40.0 * k as f64, mass: el_mass(el), charge: 0.0, el });
    }
    Box::leak(Box::new(SceneDef {
        id: "element_set_test", bath_temp: 298.0, gamma: 0.3, morse_scale: 1.0,
        width_pm: 2000.0, height_pm: 2000.0, depth_pm: 600.0, pad_pm: 75.0, k_iso: 0.0, subatomic: false,
        ignition: Ignition::None,
        geometry: Geometry::Explicit { atoms: Box::leak(atoms.into_boxed_slice()), bonds: &[], angles: &[] },
    }))
}

/// Step `frames` frames: every position, velocity, force and charge stays
/// finite and no bond (latched or reported) involves an appended element.
fn step_checked(st: &mut State, frames: usize, what: &str) {
    for f in 0..frames {
        step_frame_inner(st);
        for &i in &st.slots {
            assert!(st.atoms[i * ATOM_STRIDE..i * ATOM_STRIDE + 11].iter().all(|x| x.is_finite()),
                    "{what}: slot {i} frame {f}");
        }
        for b in 0..st.n_bonds {
            let (i, j) = (st.bonds[b * BOND_STRIDE] as usize, st.bonds[b * BOND_STRIDE + 1] as usize);
            assert!(st.el_idx[i] < 16 && st.el_idx[j] < 16, "{what}: bond with an appended element");
        }
    }
}

#[test]
fn appended_elements_never_bond_and_stay_finite() {
    // Under `baseline` for 200 frames.
    let mut st = State::new();
    st.set_config("baseline").unwrap();
    load_scene_def(&mut st, mixed_scene());
    step_checked(&mut st, 200, "baseline");
}

#[test]
fn appended_elements_stay_finite_under_every_preset() {
    // Every KernelConfig_Preset, including each Charge_Model (QEq, SQE with
    // its noble coverage, EEQBC), for 60 frames. A preset whose
    // Electrostatics_Solver rejects the box is skipped, as the load would be.
    let mut ran = 0;
    for cfg in PRESETS.iter() {
        let mut st = State::new();
        st.set_config(cfg.name).unwrap();
        load_scene_def(&mut st, mixed_scene());
        if st.elec_box_check().is_err() { continue; }
        step_checked(&mut st, 60, cfg.name);
        ran += 1;
    }
    eprintln!("{ran} of {} presets ran", PRESETS.len());
    assert!(ran >= PRESETS.len() / 2, "{ran} of {} presets ran", PRESETS.len());
}
