//! Atom_Composition model (subatomic-expansion task 1.6; design Component 2,
//! D2–D4; Req 2.1–2.6, 4.1, 4.2, 4.4).
//!
//! * Every catalog scene loads a Natural_Mode composition (Z from the
//!   element, e from the Formal_Charge, the nuclide from the stored mass) and
//!   the same atoms, tables and charges whether the layer is on or off.
//! * `derive` gives the columns of a direct load of the derived element and
//!   mass, and the run that follows is the same bit for bit.
//! * Natural_Mode keeps the stored mass; an explicit N takes the
//!   Nuclide_Table mass plus (e − Z)·m_e; the net charge is Z − e.
//! * A Z without an Element_Table row is inert, marked and finite, and a
//!   later supported Z gets its element row back.
//! * SMILES isotope, charge and symbol brackets load their composition.
//! * Layer off: stepping leaves the composition at its load value; the
//!   `--atoms` columns appear only with the layer on.
//! * The Snapshot rows (`snapshot_rows`, the `get_composition` export, task
//!   1.11) carry Z, the resolved N, e, Z − e and the flag bits.
//! * Two tiers (task 11.3): every catalog atom resolves to the Detailed_Tier
//!   entry it had before the Full_Tier existed; an explicit N or an
//!   Unsupported_Element takes its Full_Tier row and mass (natural Pb ²⁰⁸Pb,
//!   Po ²⁰⁹Po, ¹⁵C 15.0106 u), and only a (Z, N) in neither tier is
//!   untabulated.
//!
//! Run: `cargo test --release --features cli --test composition_model`
use std::process::Command;
use wasm_kernel::layout::{el_mass, Component};
use wasm_kernel::physics::composition::*;
use wasm_kernel::physics::nuclides::{self, full, NUCLIDES};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{find_scene, load_scene_def, Geometry, Ignition, SceneDef, A, B, SCENES};

/// Neutral-atom mass of the (Z, N) ground state (Detailed_Tier first).
fn table_mass(z: u8, n: u16) -> f64 { nuclides::mass_u(nuclides::find(z, n).unwrap()) }

/// Task 1.6's Natural_Mode rule over the Detailed_Tier alone, the resolution
/// before task 11.3 added the Full_Tier, as a Full_Tier row: the ground state
/// with A = round(mass), else the most abundant entry, else the longest-lived.
fn detailed_only(z: u8, mass: f64) -> u16 {
    let ground = |d: &usize| NUCLIDES[*d].z == z && NUCLIDES[*d].isomer == 0;
    let by_a = (0..NUCLIDES.len()).filter(ground).find(|&d| NUCLIDES[d].a() as f64 == mass.round());
    let abundant = (0..NUCLIDES.len()).filter(ground).filter(|&d| NUCLIDES[d].abundance > 0.0)
        .reduce(|b, d| if NUCLIDES[d].abundance > NUCLIDES[b].abundance { d } else { b });
    let longest = (0..NUCLIDES.len()).filter(ground)
        .reduce(|b, d| if NUCLIDES[d].half_life_s > NUCLIDES[b].half_life_s { d } else { b });
    by_a.or(abundant).or(longest).map_or(NO_NUCLIDE, |d| nuclides::full_row(d as u16))
}

const EL_O: usize = 3;
const EL_NA: usize = 5;
const EL_AR: usize = 10;

fn leak_scene(atoms: Vec<A>, bonds: Vec<B>) -> &'static SceneDef {
    Box::leak(Box::new(SceneDef {
        id: "composition_model_test", bath_temp: 298.0, gamma: 0.3, morse_scale: 1.0,
        width_pm: 2400.0, height_pm: 2400.0, depth_pm: 2400.0, pad_pm: 75.0, k_iso: 0.0, subatomic: false,
        ignition: Ignition::None,
        geometry: Geometry::Explicit { atoms: Box::leak(atoms.into_boxed_slice()), bonds: Box::leak(bonds.into_boxed_slice()), angles: &[] },
    }))
}

/// Atom `el` (mass `mass`, charge `q`) 600 pm from a water molecule, plus an Ar.
fn probe_scene(el: usize, mass: f64, q: f64) -> &'static SceneDef {
    leak_scene(vec![
        A { x: 600.0, y: 1200.0, z: 0.0, mass, charge: q, el },
        A { x: 1200.0, y: 1200.0, z: 0.0, mass: 15.999, charge: -0.66, el: EL_O },
        A { x: 1295.0, y: 1200.0, z: 0.0, mass: 1.008, charge: 0.33, el: 0 },
        A { x: 1176.0, y: 1292.0, z: 0.0, mass: 1.008, charge: 0.33, el: 0 },
        A { x: 1800.0, y: 1200.0, z: 300.0, mass: 39.948, charge: 0.0, el: EL_AR },
    ], vec![])
}

fn opted_in(cfg: &str) -> &'static KernelConfig {
    Box::leak(Box::new(KernelConfig { name: "composition-test", subatomic: true, ..*find_config(cfg).unwrap() }))
}

fn load(cfg: &'static KernelConfig, def: &SceneDef) -> Box<State> {
    let mut st = Box::new(State::new());
    st.cfg = cfg;
    load_scene_def(&mut st, def);
    st
}

fn baseline() -> &'static KernelConfig { find_config("baseline").unwrap() }

fn bits(v: &[f64]) -> Vec<u64> { v.iter().map(|x| x.to_bits()).collect() }

/// Everything a load or a derive writes, as bits.
fn snapshot(st: &State) -> (Vec<u64>, Vec<u64>, Vec<usize>, Vec<i8>, Composition, Vec<u64>, usize) {
    (bits(&st.atoms), bits(&st.reax), st.el_idx.clone(), st.formal.clone(), st.comp.clone(),
     bits(&st.morse_seed[..st.n_morse_seed * MORSE_SEED_STRIDE]), st.n_morse_seed)
}

fn set_comp(st: &mut State, slot: usize, z: u8, n: i16, ne: u8) {
    st.comp.z[slot] = z;
    st.comp.n[slot] = n;
    st.comp.ne[slot] = ne;
}

fn row(st: &State, el: usize) -> Vec<u64> { bits(&st.el_table[el * EL_STRIDE..el * EL_STRIDE + 5]) }

fn cols(st: &State, slot: usize) -> Vec<u64> {
    let b = slot * ATOM_STRIDE;
    let mut v = bits(&st.atoms[b + 11..b + 13]);
    v.extend(bits(&st.reax[slot * REAX_STRIDE..slot * REAX_STRIDE + 3]));
    v
}

/// The decay scenes of task 3.11, the activation scene of task 3.33, the
/// superheavy chain of task 13.7, the sodium flame of task 5.10 and the X-ray
/// tube of task 7.6 label their isotopes in SMILES (`[3H]`, `[210Bi]`,
/// `[22Na]`, `[127I]`, `[294Og]`, `[23Na]`, `[63Cu]`;
/// `catalog_smiles.rs::opted_in_scenes_label_their_nuclides`), so their atoms
/// load with an explicit N instead of Natural_Mode.
const LABELLED: &[&str] = &[
    "tritium_decay",
    "decay_chain",
    "neutron_activation",
    "superheavy_chain",
    "flame_sodium",
    "xray_tube",
];

/// A labelled atom: explicit N, the label's nuclide, the fallback marker by Z.
fn assert_labelled(st: &State, id: &str, i: usize) {
    let c = &st.comp;
    let (z, k) = (c.z[i], c.nuclide[i]);
    assert!(c.n[i] != N_NATURAL && k != NO_NUCLIDE && full::z(k) == z, "{id} slot {i}: a labelled nuclide");
    assert_eq!(c.unsupported[i], el_of_z(z).is_none(), "{id} slot {i}: the Unsupported_Fallback marker");
    assert_eq!(c.net[i], net_charge(st, i), "{id} slot {i}");
}

#[test]
fn catalog_scenes_load_natural_compositions_either_way() {
    let on_cfg = opted_in("baseline");
    for def in SCENES {
        let off = load(baseline(), def);
        let on = load(on_cfg, def);
        // `off` is the scene's own flag: off except for an opted-in scene (task 1.14).
        assert!(off.subatomic == def.subatomic && on.subatomic, "{}", def.id);
        assert!(snapshot(&off) == snapshot(&on), "{}: the load depends on the layer", def.id);
        // Per BO_Graph fragment of the load (`qeq::assign_formal`), Σ (Z − e)
        // equals the D9 Formal_Charge total.
        let mut excess = vec![0i32; MAX_ATOMS];
        for &i in &off.slots {
            let c = &off.comp;
            if LABELLED.contains(&def.id) {
                assert_labelled(&off, def.id, i);
                excess[off.scratch.qeq.frag_of[i] as usize] += net_charge(&off, i) as i32 - off.formal[i] as i32;
                continue;
            }
            let z = Z_OF_EL[off.el_idx[i]];
            assert_eq!((c.z[i], c.n[i], c.unsupported[i]), (z, N_NATURAL, false), "{} slot {i}", def.id);
            assert_eq!(c.net[i], net_charge(&off, i), "{} slot {i}", def.id);
            if let Some(q) = integer_charge(off.atoms[i * ATOM_STRIDE + 10]) {
                assert_eq!(net_charge(&off, i), q, "{} slot {i}: an integer partial charge is the net charge", def.id);
            }
            let k = c.nuclide[i];
            assert!(k != NO_NUCLIDE && full::z(k) == z, "{} slot {i}: nuclide", def.id);
            // Task 11.3 (Req 26.9, design R7): every catalog atom resolves to the
            // Detailed_Tier entry it had before the Full_Tier existed.
            assert_eq!(k, detailed_only(z, off.atoms[i * ATOM_STRIDE + 9]), "{} slot {i}: resolution moved", def.id);
            assert!(nuclides::detailed(k).is_some(), "{} slot {i}: a Detailed_Tier entry", def.id);
            excess[off.scratch.qeq.frag_of[i] as usize] += net_charge(&off, i) as i32 - off.formal[i] as i32;
        }
        assert!(excess.iter().all(|&x| x == 0), "{}: a fragment's net charge differs from its Formal_Charge total", def.id);
    }
    // Isotopes stored as masses map to their N; ions take e from the Formal_Charge.
    let st = load(baseline(), find_scene("isotope_ch4").unwrap());
    let labels: Vec<String> = st.slots.iter().map(|&i| nuclide_label(&st, i)).collect();
    assert_eq!(labels, ["12C", "1H", "1H", "2H", "2H", "40Ar"]);
    assert_eq!(st.slots.iter().map(|&i| neutrons(&st, i)).collect::<Vec<_>>(), [6, 0, 0, 1, 1, 22]);
    let st = load(baseline(), find_scene("nacl_dissolve_3d").unwrap());
    let ions = |el: usize| st.slots.iter().filter(|&&i| st.el_idx[i] == el).map(|&i| (st.comp.ne[i], net_charge(&st, i))).collect::<Vec<_>>();
    assert!(!ions(EL_NA).is_empty() && ions(EL_NA).iter().all(|&x| x == (10, 1)), "Na⁺");
    assert!(ions(9).iter().all(|&x| x == (18, -1)), "Cl⁻");
    assert!(ions(EL_O).iter().all(|&x| x == (8, 0)), "water O");
}

#[test]
fn derive_reproduces_a_direct_load() {
    // (Z, N, e) → the element index, mass and charge a scene would load it with.
    let mut cases: Vec<(u8, i16, u8, usize, f64, f64)> =
        (0..N_ELEMENTS).map(|e| (Z_OF_EL[e], N_NATURAL, Z_OF_EL[e], e, el_mass(e), 0.0)).collect();
    let (c13, d) = (table_mass(6, 7), table_mass(1, 1));
    cases.push((6, 7, 6, 1, c13, 0.0));
    cases.push((1, 1, 0, 0, d - M_E_U, 1.0));
    cases.push((11, N_NATURAL, 10, EL_NA, el_mass(EL_NA), 1.0));
    cases.push((17, N_NATURAL, 18, 9, el_mass(9), -1.0));
    for (z, n, ne, el, mass, q) in cases {
        let mut derived = load(baseline(), probe_scene(EL_AR, el_mass(EL_AR), 0.0));
        set_comp(&mut derived, 0, z, n, ne);
        derive(&mut derived, 0);
        let mut direct = load(baseline(), probe_scene(el, mass, q));
        if n >= 0 {
            // A direct load is Natural_Mode; give it the same explicit N.
            set_comp(&mut direct, 0, z, n, ne);
            derive(&mut direct, 0);
        }
        let what = format!("(Z {z}, N {n}, e {ne})");
        assert!(snapshot(&derived) == snapshot(&direct), "{what}: derive differs from a direct load");
        derived.subatomic = true;
        direct.subatomic = true;
        for f in 0..40 {
            step_frame_inner(&mut derived);
            step_frame_inner(&mut direct);
            assert!(bits(&derived.atoms) == bits(&direct.atoms), "{what}: frame {f}");
        }
    }
}

#[test]
fn natural_mode_keeps_the_stored_mass() {
    let mut st = load(baseline(), find_scene("isotope_ch4").unwrap());
    let dslot = st.slots[3];
    let b = dslot * ATOM_STRIDE;
    assert_eq!(st.atoms[b + 9], 2.0);
    let before = snapshot(&st);
    derive(&mut st, dslot);
    assert!(snapshot(&st) == before, "a derive with an unchanged composition changes nothing");
    st.comp.ne[dslot] = 0; // ionise the deuterium
    derive(&mut st, dslot);
    assert_eq!((st.atoms[b + 9], st.atoms[b + 10], st.formal[dslot]), (2.0, 1.0, 1));
    assert_eq!((st.el_idx[dslot], net_charge(&st, dslot), neutrons(&st, dslot)), (0, 1, 1));
    st.comp.ne[dslot] = 1;
    derive(&mut st, dslot);
    assert!(snapshot(&st) == before, "adding the electron back restores every column");
    // Water O stored at 16.0 (hf_water): remove two electrons, the mass stays.
    let mut st = load(baseline(), find_scene("hf_water").unwrap());
    let o = st.slots[2];
    assert_eq!(st.el_idx[o], EL_O);
    st.comp.ne[o] -= 2;
    derive(&mut st, o);
    assert_eq!((st.atoms[o * ATOM_STRIDE + 9], st.atoms[o * ATOM_STRIDE + 10]), (16.0, -0.66 + 2.0));
}

#[test]
fn explicit_n_takes_the_nuclide_mass() {
    let mass = table_mass;
    let mut st = load(baseline(), find_scene("nacl_water").unwrap());
    let (na, h) = (st.slots[0], st.slots[3]);
    let m = |st: &State, s: usize| st.atoms[s * ATOM_STRIDE + 9];
    set_comp(&mut st, h, 1, 1, 1);
    derive(&mut st, h);
    assert_eq!((m(&st, h), nuclide_label(&st, h)), (mass(1, 1), "2H".to_string()));
    st.comp.ne[h] = 0;
    derive(&mut st, h);
    assert_eq!(m(&st, h), mass(1, 1) + (0.0 - 1.0) * M_E_U);
    set_comp(&mut st, h, 1, 2, 1);
    derive(&mut st, h);
    assert_eq!((m(&st, h), nuclide_label(&st, h)), (mass(1, 2), "3H".to_string()));
    // ¹⁵C has a Full_Tier row only (task 11.3): its AME2020 mass.
    set_comp(&mut st, h, 6, 9, 6);
    derive(&mut st, h);
    let c15 = nuclides::find(6, 9).unwrap();
    assert!(nuclides::detailed(c15).is_none());
    assert_eq!((st.el_idx[h], m(&st, h), st.comp.nuclide[h]), (1, full::mass_u(c15), c15));
    assert_eq!(m(&st, h), 15.010599256);
    // (Z, N) in neither tier (C is listed to ²³C): the liquid-drop estimate
    // anchored on ²³C (task 3.19; the mass number in u before it).
    set_comp(&mut st, h, 6, 20, 6);
    derive(&mut st, h);
    let ld = wasm_kernel::physics::liquid_drop::mass_u(6, 20);
    assert_eq!((st.el_idx[h], m(&st, h), st.comp.nuclide[h]), (1, ld, NO_NUCLIDE));
    assert!((ld - 26.11).abs() < 0.01, "²⁶C ≈ 26.11 u: {ld}");
    // An isomer the slot already holds is kept; another N leaves it.
    let iso = nuclides::find_state(11, 13, 1).unwrap();
    set_comp(&mut st, na, 11, 13, 11);
    st.comp.nuclide[na] = iso;
    derive(&mut st, na);
    assert_eq!((st.comp.nuclide[na], m(&st, na), nuclide_label(&st, na)), (iso, nuclides::mass_u(iso), "24mNa".to_string()));
    st.comp.n[na] = 12;
    derive(&mut st, na);
    assert_eq!((m(&st, na), nuclide_label(&st, na)), (mass(11, 12), "23Na".to_string()));
}

#[test]
fn net_charge_is_z_minus_e() {
    let mut st = load(baseline(), probe_scene(EL_AR, el_mass(EL_AR), 0.0));
    let b = 0;
    for (z, ne) in [(11u8, 10u8), (17, 18), (8, 10), (26, 23), (1, 0), (82, 80), (18, 18)] {
        set_comp(&mut st, 0, z, N_NATURAL, ne);
        derive(&mut st, 0);
        let q = z as i16 - ne as i16;
        assert_eq!((net_charge(&st, 0), st.comp.net[0]), (q, q), "Z {z} e {ne}");
        assert_eq!((st.atoms[b + 10], st.formal[0]), (q as f64, q as i8), "Z {z} e {ne}: partial charge follows");
        let again = snapshot(&st);
        derive(&mut st, 0);
        assert!(snapshot(&st) == again, "Z {z} e {ne}: derive is idempotent");
    }
    assert_eq!((st.atoms[b + 10], st.formal[0], st.el_idx[0]), (0.0, 0, EL_AR));
}

#[test]
fn unsupported_z_is_inert_marked_finite_and_restorable() {
    for z in [13u8, 14, 30, 50, 54, 79, 82, 83, 84, 92, 118] {
        let mut st = load(baseline(), probe_scene(EL_AR, el_mass(EL_AR), 0.0));
        set_comp(&mut st, 0, z, N_NATURAL, z);
        derive(&mut st, 0);
        assert!(st.comp.unsupported[0] && st.el_idx[0] == UNSUPPORTED_EL, "Z {z}");
        assert_eq!(cols(&st, 0), row(&st, UNSUPPORTED_EL), "Z {z}: the Ne row");
        let m = st.atoms[9];
        assert!(m.is_finite() && m >= z as f64 && m == standard_mass(z), "Z {z}: mass {m}");
        // Task 11.3: every Z resolves to its Full_Tier natural isotope.
        let k = natural_index(z).unwrap();
        assert_eq!((st.comp.nuclide[0], m), (k, full::mass_u(k)), "Z {z}");
        assert!((0..N_ELEMENTS).all(|e| pair_params(&st, UNSUPPORTED_EL, e).3), "Z {z}: every pair noble");
        st.subatomic = true;
        for f in 0..100 {
            step_frame_inner(&mut st);
            for &i in &st.slots {
                assert!(st.atoms[i * ATOM_STRIDE..i * ATOM_STRIDE + 11].iter().all(|x| x.is_finite()), "Z {z} frame {f}");
            }
        }
        assert!((0..st.n_bonds).all(|k| st.bonds[k * BOND_STRIDE] as usize != 0 && st.bonds[k * BOND_STRIDE + 1] as usize != 0));
        // Req 4.4: a supported Z gets its element row and standard weight back.
        set_comp(&mut st, 0, 11, N_NATURAL, 11);
        derive(&mut st, 0);
        assert!(!st.comp.unsupported[0] && st.el_idx[0] == EL_NA, "Z {z} → Na");
        assert_eq!((cols(&st, 0), st.atoms[9]), (row(&st, EL_NA), el_mass(EL_NA)), "Z {z} → Na");
    }
    // Natural masses from the Full_Tier (task 11.3): ²⁰⁸Pb, the most abundant
    // (the Detailed_Tier holds ²⁰⁶Pb only), ²⁰⁹Po, the longest-lived (no
    // primordial Po), and ⁶⁴Zn, where Zn had the β-stability A before.
    assert_eq!((standard_mass(82), standard_mass(84)), (table_mass(82, 126), table_mass(84, 125)));
    assert_eq!(standard_mass(30), table_mass(30, 34));
    assert_ne!(standard_mass(30), stability_a(30) as f64);
}

#[test]
fn an_element_change_drops_the_slots_morse_seeds() {
    // O–H with a non-table well depth is a per-pair seed; Ar is unbonded.
    let atoms = vec![
        A { x: 1200.0, y: 1200.0, z: 0.0, mass: 15.999, charge: 0.0, el: EL_O },
        A { x: 1296.0, y: 1200.0, z: 0.0, mass: 1.008, charge: 0.0, el: 0 },
        A { x: 1800.0, y: 1200.0, z: 0.0, mass: 39.948, charge: 0.0, el: EL_AR },
    ];
    let bonds = vec![B { i: 0, j: 1, de: 300.0, r0: 96.0, alpha: 2.203 }];
    let mut st = load(baseline(), leak_scene(atoms, bonds));
    assert_eq!(st.n_morse_seed, 1);
    st.comp.ne[0] -= 1; // same element: the seed stays
    derive(&mut st, 0);
    assert_eq!(st.n_morse_seed, 1);
    set_comp(&mut st, 0, 9, N_NATURAL, 9); // O → F
    derive(&mut st, 0);
    assert_eq!(st.n_morse_seed, 0);
}

#[test]
fn smiles_labels_load_their_composition() {
    static COMPONENTS: &[Component] = &[
        Component { smiles: "[13C]", count: 1, charges: &[], bond_de: &[] },
        Component { smiles: "[2H]O[2H]", count: 1, charges: &[], bond_de: &[] },
        Component { smiles: "[Na+]", count: 1, charges: &[], bond_de: &[] },
        Component { smiles: "[Cl-]", count: 1, charges: &[], bond_de: &[] },
        Component { smiles: "[Pb]", count: 1, charges: &[], bond_de: &[] },
        Component { smiles: "[210Po]", count: 1, charges: &[], bond_de: &[] },
    ];
    let def: &'static SceneDef = Box::leak(Box::new(SceneDef {
        id: "composition_smiles_test", bath_temp: 298.0, gamma: 0.3, morse_scale: 1.0,
        width_pm: 3000.0, height_pm: 3000.0, depth_pm: 3000.0, pad_pm: 75.0, k_iso: 0.0, subatomic: true,
        ignition: Ignition::None,
        geometry: Geometry::Fill { components: COMPONENTS, min_sep_pm: 400.0, seed: 5 },
    }));
    let mut st = load(baseline(), def);
    let mass = table_mass;
    let got: Vec<(String, usize, u8, i16, u8, bool, f64, f64)> = st.slots.iter().map(|&i| {
        let b = i * ATOM_STRIDE;
        (nuclide_label(&st, i), st.el_idx[i], st.comp.z[i], st.comp.n[i], st.comp.ne[i], st.comp.unsupported[i],
         st.atoms[b + 9], st.atoms[b + 10])
    }).collect();
    let want: Vec<(String, usize, u8, i16, u8, bool, f64, f64)> = vec![
        ("13C".into(), 1, 6, 7, 6, false, mass(6, 7), 0.0),
        ("2H".into(), 0, 1, 1, 1, false, mass(1, 1), 0.0),
        ("16O".into(), EL_O, 8, N_NATURAL, 8, false, el_mass(EL_O), 0.0),
        ("2H".into(), 0, 1, 1, 1, false, mass(1, 1), 0.0),
        ("23Na".into(), EL_NA, 11, N_NATURAL, 10, false, el_mass(EL_NA), 1.0),
        ("35Cl".into(), 9, 17, N_NATURAL, 18, false, el_mass(9), -1.0),
        // Natural Pb is ²⁰⁸Pb from the Full_Tier (task 11.3; it was ²⁰⁶Pb).
        ("208Pb".into(), UNSUPPORTED_EL, 82, N_NATURAL, 82, true, mass(82, 126), 0.0),
        ("210Po".into(), UNSUPPORTED_EL, 84, 126, 84, true, mass(84, 126), 0.0),
    ];
    assert_eq!(got, want);
    for &i in &st.slots[6..] { assert_eq!(cols(&st, i), row(&st, UNSUPPORTED_EL), "slot {i}"); }
    for _ in 0..50 { step_frame_inner(&mut st); }
    assert!(st.slots.iter().all(|&i| st.atoms[i * ATOM_STRIDE..i * ATOM_STRIDE + 11].iter().all(|x| x.is_finite())));
}

#[test]
fn stepping_leaves_the_composition_at_its_load_value() {
    for (id, cfg) in [("knallgas", "baseline"), ("nacl_water", "sqe-dsf"), ("nacl_dissolve_3d", "baseline"), ("isotope_ch4", "legacy-40a8639")] {
        for on in [false, true] {
            let mut st = load(find_config(cfg).unwrap(), find_scene(id).unwrap());
            st.subatomic = on;
            let c0 = st.comp.clone();
            for f in 0..30 {
                step_frame_inner(&mut st);
                assert!(st.comp == c0, "{id} ({cfg}, layer {on}): composition changed at frame {f}");
            }
        }
    }
}

#[test]
fn legacy_json_scenes_and_the_atoms_columns() {
    let bin = env!("CARGO_BIN_EXE_qas_sim");
    let fixture = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/legacy_water.json");
    let run = |extra: &[&str]| -> Vec<Vec<String>> {
        let out = Command::new(bin).args([fixture, "1", "--atoms", "--no-timing"]).args(extra).output().unwrap();
        assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
        String::from_utf8(out.stderr).unwrap().lines().filter(|l| l.starts_with("A\t"))
            .map(|l| l.split('\t').map(String::from).collect()).collect()
    };
    let off = run(&[]);
    assert!(off.len() == 24 && off.iter().all(|c| c.len() == 11), "layer off: the start-of-feature columns");
    let on = run(&["--subatomic"]);
    for (a, b) in off.iter().zip(&on) {
        assert_eq!(&b[..11], &a[..], "the start-of-feature columns are unchanged");
        // Partial charges −0.66 / +0.33 are not ions: neutral atoms.
        let want = if a[3] == "O" { ["8", "8", "8", "0", "16O", "0"] } else { ["1", "0", "1", "0", "1H", "0"] };
        assert_eq!(&b[11..], &want, "{a:?}");
    }
}

#[test]
fn snapshot_rows_carry_the_composition() {
    // Task 1.11 (Req 2.7, 5.1): `get_composition` and the Snapshot v2 block
    // carry `[z, n, ne, net, flags]` per active slot in slot order.
    let st = load(baseline(), find_scene("isotope_ch4").unwrap());
    let nat = SNAP_NATURAL as f64;
    let rows = snapshot_rows(&st);
    assert_eq!(rows.len(), st.slots.len() * SNAP_COMP_STRIDE);
    let want = [[6., 6., 6.], [1., 0., 1.], [1., 0., 1.], [1., 1., 1.], [1., 1., 1.], [18., 22., 18.]];
    for (k, w) in want.iter().enumerate() {
        assert_eq!(rows[k * 5..k * 5 + 5], [w[0], w[1], w[2], 0.0, nat], "isotope_ch4 slot index {k}");
    }
    let st = load(baseline(), find_scene("nacl_dissolve_3d").unwrap());
    let rows = snapshot_rows(&st);
    for (k, &i) in st.slots.iter().enumerate() {
        let r = &rows[k * 5..k * 5 + 5];
        assert_eq!(r, snapshot_row(&st, i));
        let comp = [st.comp.z[i] as f64, neutrons(&st, i) as f64, st.comp.ne[i] as f64, net_charge(&st, i) as f64];
        assert_eq!(r[..4], comp, "slot {i}");
        if st.el_idx[i] == EL_NA { assert_eq!(r, [11., 12., 10., 1., nat], "Na⁺"); }
        if st.el_idx[i] == 9 { assert_eq!(r, [17., 18., 18., -1., nat], "³⁵Cl⁻"); }
    }
    // Flags: explicit N, radioactive, isomer, untabulated, unsupported.
    let mut st = load(baseline(), probe_scene(EL_AR, el_mass(EL_AR), 0.0));
    let mut row = |z: u8, n: i16, ne: u8, nuclide: Option<u16>| {
        set_comp(&mut st, 0, z, n, ne);
        if let Some(k) = nuclide { st.comp.nuclide[0] = k; }
        derive(&mut st, 0);
        snapshot_row(&st, 0)
    };
    let f = |bits: u8| bits as f64;
    assert_eq!(row(1, 1, 0, None), [1., 1., 0., 1., 0.], "D⁺, explicit and stable");
    assert_eq!(row(1, 2, 1, None), [1., 2., 1., 0., f(SNAP_RADIOACTIVE)], "³H");
    assert_eq!(row(6, 9, 6, None), [6., 9., 6., 0., f(SNAP_RADIOACTIVE)], "¹⁵C, Full_Tier only");
    assert_eq!(row(6, 20, 6, None), [6., 20., 6., 0., f(SNAP_UNTABULATED)], "²⁶C, in neither tier");
    let iso = nuclides::find_state(11, 13, 1);
    assert_eq!(row(11, 13, 11, iso), [11., 13., 11., 0., f(SNAP_RADIOACTIVE | SNAP_ISOMER)], "²⁴ᵐNa");
    assert_eq!(row(82, 124, 80, None), [82., 124., 80., 2., f(SNAP_UNSUPPORTED)], "²⁰⁶Pb²⁺");
    assert_eq!(row(53, 75, 53, None), [53., 75., 53., 0., f(SNAP_RADIOACTIVE)], "¹²⁸I");
    assert_eq!(row(54, 74, 53, None), [54., 74., 53., 1., f(SNAP_UNSUPPORTED)], "¹²⁸Xe⁺, stable");
    let og = f(SNAP_UNSUPPORTED | SNAP_RADIOACTIVE | SNAP_ESTIMATED);
    assert_eq!(row(118, 177, 118, None), [118., 177., 118., 0., og], "²⁹⁵Og, estimated mass");
    let po = f(SNAP_UNSUPPORTED | SNAP_NATURAL | SNAP_RADIOACTIVE);
    assert_eq!(row(84, N_NATURAL, 84, None), [84., 125., 84., 0., po], "natural Po is ²⁰⁹Po (task 11.3; it was ²¹⁰Po)");
    assert_eq!(SNAP_ESTIMATED, 32);
}
