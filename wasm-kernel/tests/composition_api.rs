//! Composition_API (subatomic-expansion task 1.9; design Component 2, D5;
//! Req 3.1–3.8).
//!
//! * Each of the six ops changes its count by one and the derived element,
//!   charge and mass follow; nucleon ops log dE from the Nuclide_Table masses
//!   (−S for an add, +S for a remove), electron ops their Ionization_Table
//!   energy (task 3.17; `tests/ionization_table.rs` has the cases).
//! * Add then remove (and remove then add) restores the whole
//!   Atom_Composition, the mass bit for bit (Natural_Mode stored masses,
//!   explicit nuclides and isomers) and External_Work within 1e-9 kJ/mol.
//! * Every invalid op returns its error code and changes nothing.
//! * A mass change keeps m·v and books ΔKE as External_Work.
//! * The queue applies ops at the frame boundary in queue order; the event
//!   buffer counts overflow; a layer-off run is unchanged by tickles.
//! * Two tiers (task 11.3): ¹²⁷I + p → ¹²⁸Xe, ¹²⁷I + n → ¹²⁸I and ¹²⁸I − n →
//!   ¹²⁷I are accepted with Full_Tier masses and dE where the Detailed_Tier has
//!   no entry.
//! * Unbound nuclides (task 3.19; task 11.4 refused them): an op onto a
//!   listed resonance or a target outside the listed N range is queued, Z
//!   above 118 is `zAboveMax`, and the hint names the target, the nearest
//!   bound isotope and what it sheds, after the slot's queued ops; the
//!   boundary that applies the op breaks the nucleus up.
//!
//! Run: `cargo test --release --features cli --test composition_api`
use wasm_kernel::layout::el_mass;
use wasm_kernel::physics::composition::*;
use wasm_kernel::physics::composition_api::{self as api, tickle, tickle_code, CompStats, CE_DE, COMP_EVENT_STRIDE,
                                            MAX_COMP_EVENTS, MAX_PENDING_OPS, M_N_U, M_P_U, U_C2_KJ_MOL};
use wasm_kernel::physics::nuclides::{self, full, BoundHint};
use wasm_kernel::physics::qeq::KJ_PER_EV;
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{find_scene, load_scene_def, Geometry, Ignition, SceneDef, A, B};

const EL_H: usize = 0;
const EL_I: usize = 15;
const EL_O: usize = 3;
const EL_NA: usize = 5;
const EL_MG: usize = 6;
const EL_CL: usize = 9;
const EL_AR: usize = 10;
const EL_HE: usize = 16;

fn leak_scene(atoms: Vec<A>, bonds: Vec<B>) -> &'static SceneDef {
    Box::leak(Box::new(SceneDef {
        id: "composition_api_test", bath_temp: 298.0, gamma: 0.3, morse_scale: 1.0,
        width_pm: 2400.0, height_pm: 2400.0, depth_pm: 2400.0, pad_pm: 75.0, k_iso: 0.0, subatomic: false,
        ignition: Ignition::None,
        geometry: Geometry::Explicit { atoms: Box::leak(atoms.into_boxed_slice()), bonds: Box::leak(bonds.into_boxed_slice()), angles: &[] },
    }))
}
/// Lone atoms 900 pm apart: H, Na⁺, Cl⁻, O, Ar, and a D stored at 2.0 u.
fn lone_atoms() -> &'static SceneDef {
    let at = |x: f64, y: f64, mass: f64, charge: f64, el: usize| A { x, y, z: 0.0, mass, charge, el };
    leak_scene(vec![
        at(300.0, 300.0, 1.008, 0.0, EL_H), at(1200.0, 300.0, 22.98977, 1.0, EL_NA),
        at(2100.0, 300.0, 35.45, -1.0, EL_CL), at(300.0, 1500.0, 15.999, 0.0, EL_O),
        at(1200.0, 1500.0, 39.948, 0.0, EL_AR), at(2100.0, 1500.0, 2.0, 0.0, EL_H),
    ], vec![])
}
fn baseline() -> &'static KernelConfig { find_config("baseline").unwrap() }
/// `def` under `baseline`, the layer on, every atom given a distinct velocity.
fn layer_on(def: &SceneDef) -> Box<State> {
    let mut st = Box::new(State::new());
    st.cfg = baseline();
    load_scene_def(&mut st, def);
    api::set_layer(&mut st, true);
    for (k, &i) in st.slots.clone().iter().enumerate() {
        let b = i * ATOM_STRIDE;
        let f = k as f64;
        (st.atoms[b + 3], st.atoms[b + 4], st.atoms[b + 5]) = (0.7 + 0.13 * f, -0.4 + 0.07 * f, 0.25 - 0.05 * f);
    }
    st
}
fn catalog(id: &str) -> Box<State> { layer_on(find_scene(id).unwrap()) }
fn bits(v: &[f64]) -> Vec<u64> { v.iter().map(|x| x.to_bits()).collect() }
/// Everything an op may write, as bits.
#[allow(clippy::type_complexity)]
fn snapshot(st: &State) -> (Vec<u64>, Vec<u64>, Vec<usize>, Vec<i8>, Composition, u64, usize, Vec<u64>, CompStats,
                            Vec<api::PendingOp>, usize) {
    (bits(&st.atoms), bits(&st.reax), st.el_idx.clone(), st.formal.clone(), st.comp.clone(), st.ext_work.to_bits(),
     st.n_comp, bits(&st.comp_events), st.comp_stats, st.pending_ops.to_vec(), st.n_morse_seed)
}
fn mass(st: &State, slot: usize) -> f64 { st.atoms[slot * ATOM_STRIDE + 9] }
fn momentum(st: &State, slot: usize) -> [f64; 3] {
    let b = slot * ATOM_STRIDE;
    [3, 4, 5].map(|d| st.atoms[b + 9] * st.atoms[b + d])
}
fn table_mass(z: u8, n: u16) -> f64 { nuclides::mass_u(nuclides::find(z, n).unwrap()) }
fn apply(st: &mut State, slot: usize, op: Op) -> CompEvent { apply_op(st, slot, op, Cause::User).unwrap() }
fn comp_of(st: &State, slot: usize) -> (u8, u16, u8) { (st.comp.z[slot], neutrons(st, slot), st.comp.ne[slot]) }

#[test]
fn each_op_changes_its_count_and_the_identity_follows() {
    let mut st = layer_on(lone_atoms());
    let s: Vec<usize> = st.slots.clone();
    let (h, na, cl, d) = (s[0], s[1], s[2], s[5]);
    let q = |st: &State, i: usize| st.atoms[i * ATOM_STRIDE + 10];

    // Electrons: Na⁺ + e → Na, Cl⁻ − e → Cl. Natural_Mode keeps the stored mass.
    let ev = apply(&mut st, na, Op::AddE);
    assert_eq!((ev.before, ev.after, ev.cause, ev.slot, ev.frame), ((11, 12, 10), (11, 12, 11), Cause::User, na, 0));
    assert_eq!(ev.de_kj, -5.13907696 * KJ_PER_EV, "recombination releases IE(Na⁰) (task 3.17)");
    assert_eq!((net_charge(&st, na), q(&st, na), mass(&st, na), st.comp.n[na]), (0, 0.0, 22.98977, N_NATURAL));
    let ev = apply(&mut st, cl, Op::RemoveE);
    assert_eq!((ev.after, net_charge(&st, cl), q(&st, cl), mass(&st, cl)), ((17, 18, 17), 0, 0.0, 35.45));

    // Neutrons: ¹H + n → ²H with N made explicit and the Nuclide_Table mass;
    // dE = −S_n(²H) = −2224.566 keV.
    let ev = apply(&mut st, h, Op::AddN);
    assert_eq!((ev.before, ev.after, st.comp.n[h]), ((1, 0, 1), (1, 1, 1), 1));
    assert_eq!((mass(&st, h), nuclide_label(&st, h), st.el_idx[h]), (table_mass(1, 1), "2H".to_string(), EL_H));
    let kev = |kj: f64| kj / U_C2_KJ_MOL * 931_494.102_42;
    assert!((kev(ev.de_kj) + 2224.566).abs() < 0.01, "S_n(2H) {} keV", kev(ev.de_kj));

    // Protons: ²H + p → ³He⁺ (He row, net +1); dE = −S_p(³He) = −5493.5 keV.
    let ev = apply(&mut st, h, Op::AddP);
    assert_eq!((ev.after, st.el_idx[h], net_charge(&st, h), q(&st, h)), ((2, 1, 1), EL_HE, 1, 1.0));
    assert_eq!(mass(&st, h), table_mass(2, 1) - M_E_U);
    assert!((kev(ev.de_kj) + 5493.5).abs() < 0.5, "S_p(3He) {} keV", kev(ev.de_kj));
    let want = (table_mass(2, 1) - M_E_U - table_mass(1, 1) - M_P_U) * U_C2_KJ_MOL;
    assert_eq!(ev.de_kj, want);
    // Na + p → ²⁴Mg⁺ (e stays 11): the Mg row.
    let ev = apply(&mut st, na, Op::AddP);
    assert_eq!((ev.after, st.el_idx[na], net_charge(&st, na)), ((12, 12, 11), EL_MG, 1));
    assert_eq!(mass(&st, na), table_mass(12, 12) - M_E_U);

    // Removes: ³He⁺ − p → ²H (explicit, it left Natural_Mode at ¹H), − n → ¹H
    // back in Natural_Mode at the stored 1.008 u; the removes log +S.
    let ev = apply(&mut st, h, Op::RemoveP);
    assert_eq!((ev.after, st.comp.n[h], mass(&st, h), st.el_idx[h]), ((1, 1, 1), 1, table_mass(1, 1), EL_H));
    assert!((kev(ev.de_kj) - 5493.5).abs() < 0.5);
    let ev = apply(&mut st, h, Op::RemoveN);
    assert_eq!((ev.after, st.comp.n[h], mass(&st, h), nuclide_label(&st, h)), ((1, 0, 1), N_NATURAL, 1.008, "1H".to_string()));
    assert!((kev(ev.de_kj) - 2224.566).abs() < 0.01);
    assert_eq!(ev.de_kj, (table_mass(1, 0) - table_mass(1, 1) + M_N_U) * U_C2_KJ_MOL);

    // The D stored at 2.0 u: + p makes N explicit (N = 1) and takes ³He's mass.
    apply(&mut st, d, Op::AddP);
    assert_eq!((st.comp.n[d], mass(&st, d)), (1, table_mass(2, 1) - M_E_U));
    assert_eq!(st.n_comp, 8);
    let log = api::events(&st);
    assert_eq!(log.len(), 8 * COMP_EVENT_STRIDE);
    assert_eq!(&log[..COMP_EVENT_STRIDE - 1], &[0.0, na as f64, 11.0, 12.0, 10.0, 11.0, 12.0, 11.0, 0.0]);
    assert_eq!(log[CE_DE], -5.13907696 * KJ_PER_EV);
    assert_eq!(log[COMP_EVENT_STRIDE + CE_DE], 3.612725 * KJ_PER_EV, "Cl⁻ − e costs EA(Cl)");
}

/// Task 11.3 (Req 26.9, 26.10, 3.5, 4.1): a nucleon op that lands on a bound
/// Full_Tier nuclide is accepted. Its mass, stability and dE come from the
/// Full_Tier where the Detailed_Tier has no entry (¹²⁶I; ¹²⁸Xe and ¹²⁸I until
/// task 3.33 gave them entries, whose masses equal the Full_Tier's bit for bit)
/// and from the Detailed_Tier where it has one (¹²⁷I); xenon, past the Element_Table rows,
/// takes the Unsupported_Fallback and its marker.
#[test]
fn ops_land_on_every_bound_full_tier_nuclide() {
    let at = |x: f64| A { x, y: 1200.0, z: 0.0, mass: el_mass(EL_I), charge: 0.0, el: EL_I };
    let mut st = layer_on(leak_scene(vec![at(300.0), at(1200.0), at(2100.0)], vec![]));
    let s: Vec<usize> = st.slots.clone();
    let (xe, i128, i127) = (s[0], s[1], s[2]);
    let full_mass = |z, n| full::mass_u(nuclides::find(z, n).unwrap());
    let kev = |kj: f64| kj / U_C2_KJ_MOL * 931_494.102_42;
    let row = |st: &State, i: usize| snapshot_row(st, i);
    assert_eq!(s.iter().map(|&i| nuclide_label(&st, i)).collect::<Vec<_>>(), ["127I", "127I", "127I"]);

    // ¹²⁷I + p → ¹²⁸Xe⁺ (stable): the Ne-hosted fallback, marked, Full_Tier mass.
    let ev = apply(&mut st, xe, Op::AddP);
    assert_eq!((ev.before, ev.after), ((53, 74, 53), (54, 74, 53)));
    assert_eq!((nuclide_label(&st, xe), st.el_idx[xe], st.comp.unsupported[xe]), ("128Xe".to_string(), UNSUPPORTED_EL, true));
    // A Detailed_Tier entry since task 3.33, with the Full_Tier mass bit for bit.
    assert!(nuclides::detailed(st.comp.nuclide[xe]).is_some_and(|e| e.mass_u == full_mass(54, 74)));
    assert_eq!(mass(&st, xe), full_mass(54, 74) - M_E_U);
    assert_eq!(row(&st, xe), [54.0, 74.0, 53.0, 1.0, SNAP_UNSUPPORTED as f64], "stable, explicit N");
    assert_eq!(ev.de_kj, (full_mass(54, 74) - M_E_U - table_mass(53, 74) - M_P_U) * U_C2_KJ_MOL);
    assert!((kev(ev.de_kj) + 8166.30).abs() < 0.05, "−S_p(¹²⁸Xe) {} keV", kev(ev.de_kj));

    // ¹²⁷I + n → ¹²⁸I: radioactive, t½ 24.99 min, still iodine.
    let ev = apply(&mut st, i128, Op::AddN);
    assert_eq!((ev.after, nuclide_label(&st, i128), st.el_idx[i128]), ((53, 75, 53), "128I".to_string(), EL_I));
    assert_eq!((mass(&st, i128), full::half_life_s(st.comp.nuclide[i128])), (full_mass(53, 75), 1499.4));
    assert_eq!(row(&st, i128), [53.0, 75.0, 53.0, 0.0, SNAP_RADIOACTIVE as f64]);
    assert_eq!(ev.de_kj, (full_mass(53, 75) - table_mass(53, 74) - M_N_U) * U_C2_KJ_MOL);
    assert!((kev(ev.de_kj) + 6826.13).abs() < 0.01, "−S_n(¹²⁸I) {} keV", kev(ev.de_kj));

    // ¹²⁸I − n → ¹²⁷I with N explicit: the Detailed_Tier entry's mass, +S_n.
    (st.comp.z[i127], st.comp.n[i127], st.comp.ne[i127]) = (53, 75, 53);
    derive(&mut st, i127);
    assert_eq!(mass(&st, i127), full_mass(53, 75));
    let ev = apply(&mut st, i127, Op::RemoveN);
    assert_eq!((ev.before, ev.after, st.comp.n[i127], mass(&st, i127)), ((53, 75, 53), (53, 74, 53), 74, table_mass(53, 74)));
    assert!(nuclides::detailed(st.comp.nuclide[i127]).is_some_and(|e| e.mass_u == mass(&st, i127)));
    assert_eq!(row(&st, i127), [53.0, 74.0, 53.0, 0.0, 0.0]);
    assert!((kev(ev.de_kj) - 6826.13).abs() < 0.01);
    // ¹²⁷I − n → ¹²⁶I (12.93 d): Full_Tier only, its mass and the RADIOACTIVE bit.
    let ev = apply(&mut st, i127, Op::RemoveN);
    assert_eq!((ev.after, nuclide_label(&st, i127)), ((53, 73, 53), "126I".to_string()));
    assert!(nuclides::detailed(st.comp.nuclide[i127]).is_none());
    assert_eq!((mass(&st, i127), row(&st, i127)), (full_mass(53, 73), [53.0, 73.0, 53.0, 0.0, SNAP_RADIOACTIVE as f64]));
    apply(&mut st, i127, Op::AddN);

    // The queue accepts the same ops, and the round trips restore natural iodine.
    assert_eq!((tickle(&mut st, xe, Op::AddN), tickle(&mut st, i128, Op::AddN)), (Ok(()), Ok(())), "¹²⁹Xe, ¹²⁹I");
    step_frame_inner(&mut st);
    assert_eq!((nuclide_label(&st, xe), nuclide_label(&st, i128)), ("129Xe".to_string(), "129I".to_string()));
    for (slot, ops) in [(xe, [Op::RemoveN, Op::RemoveP]), (i128, [Op::RemoveN, Op::RemoveN])] {
        for op in ops { apply(&mut st, slot, op); }
        assert_eq!((st.comp.n[slot], mass(&st, slot), st.el_idx[slot], st.comp.unsupported[slot]),
                   (N_NATURAL, el_mass(EL_I), EL_I, false), "slot {slot} is natural iodine again");
    }
}

/// Req 3.8 (Property 4's round trip, by example over every slot and op of
/// four scenes): the whole composition and the mass come back bit for bit,
/// External_Work within 1e-9 kJ/mol, the velocity to rounding.
#[test]
fn add_then_remove_restores_the_composition_and_the_work() {
    let mut isomer = layer_on(lone_atoms());
    let na = isomer.slots[1];
    (isomer.comp.z[na], isomer.comp.n[na], isomer.comp.ne[na]) = (11, 13, 10);
    isomer.comp.nuclide[na] = nuclides::find_state(11, 13, 1).unwrap();
    derive(&mut isomer, na);
    let mut cases = 0;
    for mut st in [catalog("isotope_ch4"), catalog("water_cluster"), catalog("nacl_dissolve_3d"), isomer] {
        for &s in &st.slots.clone() {
            for op in Op::ALL {
                let (c0, m0, w0) = (st.comp.clone(), mass(&st, s), st.ext_work);
                let (p0, q0) = (momentum(&st, s), st.atoms[s * ATOM_STRIDE + 10]);
                let b = s * ATOM_STRIDE;
                let v0: Vec<f64> = st.atoms[b + 3..b + 6].to_vec();
                let Ok(e1) = apply_op(&mut st, s, op, Cause::User) else { continue };
                let e2 = apply_op(&mut st, s, op.inverse(), Cause::User).unwrap_or_else(|e| panic!("slot {s} {op:?}: {e:?}"));
                cases += 1;
                assert_eq!((e1.before, e1.after), (e2.after, e2.before));
                assert!(st.comp == c0, "slot {s} {op:?}: composition not restored");
                assert_eq!(mass(&st, s).to_bits(), m0.to_bits(), "slot {s} {op:?}: mass");
                assert!((st.ext_work - w0).abs() <= 1e-9, "slot {s} {op:?}: work {}", st.ext_work - w0);
                assert!((st.atoms[b + 10] - q0).abs() <= 1e-12, "slot {s} {op:?}: charge");
                for d in 0..3 {
                    assert!((st.atoms[b + 3 + d] - v0[d]).abs() <= 1e-14 * v0[d].abs().max(1.0), "slot {s} {op:?}: v");
                    assert!((momentum(&st, s)[d] - p0[d]).abs() <= 1e-13 * p0[d].abs().max(1.0));
                }
                assert!(e1.de_kj.is_finite(), "slot {s} {op:?}: dE {}", e1.de_kj);
                if matches!(op, Op::AddE | Op::RemoveE) {
                    assert_eq!(e1.de_kj + e2.de_kj, 0.0, "slot {s} {op:?}: electron dE sums to zero exactly");
                } else {
                    assert!((e1.de_kj + e2.de_kj).abs() <= 1e-6 * e1.de_kj.abs(), "slot {s} {op:?}: dE");
                }
            }
        }
    }
    assert!(cases > 200, "{cases} round trips");
    // The isomer comes back as ²⁴ᵐNa, not the ground state.
    let mut st = layer_on(lone_atoms());
    let na = st.slots[1];
    (st.comp.z[na], st.comp.n[na]) = (11, 13);
    st.comp.nuclide[na] = nuclides::find_state(11, 13, 1).unwrap();
    derive(&mut st, na);
    apply(&mut st, na, Op::AddP);
    apply(&mut st, na, Op::RemoveP);
    assert_eq!(nuclide_label(&st, na), "24mNa");
}

/// Req 3.6: each invalid op returns its code and leaves every column, the
/// composition, External_Work, the event log and the queue unchanged; the
/// queue entry point returns the same codes and queues nothing.
#[test]
fn invalid_ops_change_nothing_and_name_the_reason() {
    let mut st = layer_on(lone_atoms());
    let s: Vec<usize> = st.slots.clone();
    let (h, na, t, ar) = (s[0], s[1], s[3], s[4]);
    let free = (0..MAX_ATOMS).find(|&k| !st.active[k]).unwrap();
    // Bare proton H⁺ (e = 0), an e = 255 ion, ³H, and ²⁹⁵Og (Z = max_z, the
    // heaviest listed Og).
    (st.comp.ne[na], st.comp.z[ar], st.comp.n[ar], st.comp.ne[ar]) = (255, 118, 177, 118);
    (st.comp.z[t], st.comp.n[t], st.comp.ne[t]) = (1, 2, 1);
    derive(&mut st, na);
    derive(&mut st, ar);
    derive(&mut st, t);
    let mut bare = layer_on(lone_atoms());
    let (hp, ar0, cl) = (bare.slots[0], bare.slots[4], s[2]);
    apply(&mut bare, hp, Op::RemoveE);
    bare.n_comp = 0;
    // (on the bare-proton state, slot, op, the error)
    let cases = [
        (false, MAX_ATOMS, Op::AddE, CompError::BadSlot),
        (false, free, Op::AddE, CompError::BadSlot),
        (false, h, Op::RemoveP, CompError::ZBelowOne),
        (false, ar, Op::AddP, CompError::ZAboveMax),
        (false, h, Op::RemoveN, CompError::NNegative),
        (true, hp, Op::RemoveE, CompError::NeNegative),
        (false, na, Op::AddE, CompError::NeOverflow),
        // Task 3.17: Ar⁻ has no bound state, and no atom holds a second extra electron (Cl²⁻).
        (true, ar0, Op::AddE, CompError::UnboundAnion),
        (false, cl, Op::AddE, CompError::UnboundAnion),
    ];
    for (on_bare, slot, op, want) in cases {
        let st: &mut State = if on_bare { &mut bare } else { &mut st };
        let before = snapshot(st);
        assert_eq!(apply_op(st, slot, op, Cause::User), Err(want), "slot {slot} {op:?}");
        assert!(snapshot(st) == before, "slot {slot} {op:?}: changed the state");
        assert_eq!(tickle(st, slot, op), Err(want), "tickle slot {slot} {op:?}");
        assert!(snapshot(st) == before, "tickle slot {slot} {op:?}: changed the state");
        assert_eq!(tickle_code(st, slot, op as u8), want.code());
    }
    assert_eq!(nuclides::max_z(), 118);
    assert!(nuclides::find(1, 3).is_some_and(full::is_unbound));
    // Task 3.19: ²He and ²⁹⁶Og (outside the listed N range of their Z) and
    // ⁴H (a listed resonance), which tasks 11.3–11.4 refused, are accepted;
    // Unbound_Breakup takes them apart (tests/breakup.rs).
    for (slot, op) in [(h, Op::AddP), (ar, Op::AddN), (t, Op::AddN)] {
        assert!(api::target(comp_of(&st, slot), op).is_ok(), "slot {slot} {op:?}");
    }
    // Codes of the queue entry point: bad op code, layer off, queue full (counted).
    let before = snapshot(&st);
    assert_eq!(tickle_code(&mut st, h, 6), CompError::BadOp.code());
    api::set_layer(&mut st, false);
    assert_eq!(tickle(&mut st, h, Op::AddE), Err(CompError::LayerOff));
    api::set_layer(&mut st, true);
    assert!(snapshot(&st) == before);
    for k in 0..MAX_PENDING_OPS {
        assert_eq!(tickle(&mut st, h, if k % 2 == 0 { Op::AddE } else { Op::RemoveE }), Ok(()));
    }
    assert_eq!(tickle(&mut st, h, Op::AddE), Err(CompError::QueueFull));
    assert_eq!((st.n_pending, st.comp_stats.queue_full), (MAX_PENDING_OPS, 1));
}

/// Task 3.19 (task 11.4 gave it for the rejection, Req 27.3): the hint of an
/// op onto a Particle_Unbound_Nuclide names the target after the slot's
/// queued ops, the listed and bound N ranges, the nearest bound N and what
/// the nucleus sheds; any other op has none, and reading it changes nothing.
/// The op is queued, and its boundary breaks the nucleus up.
#[test]
fn unbound_hints_name_the_target_the_breakup_takes_apart() {
    let at = |x: f64, el: usize| A { x, y: 1200.0, z: 0.0, mass: el_mass(el), charge: 0.0, el };
    let mut st = layer_on(leak_scene(vec![at(300.0, EL_H), at(1200.0, EL_I), at(2100.0, EL_I)], vec![]));
    let s: Vec<usize> = st.slots.clone();
    let (h, i, i2) = (s[0], s[1], s[2]);
    let hint = |listed, bound, nearest, sheds| BoundHint { listed, bound, nearest, sheds };
    // ¹²⁷I with N set to 94 (¹⁴⁷I, the heaviest listed) and to 53 (¹⁰⁶I, the lightest).
    (st.comp.z[i], st.comp.n[i], st.comp.ne[i]) = (53, 94, 53);
    (st.comp.z[i2], st.comp.n[i2], st.comp.ne[i2]) = (53, 53, 53);
    derive(&mut st, i);
    derive(&mut st, i2);
    let before = snapshot(&st);
    assert_eq!(api::unbound_hint(&st, h, Op::RemoveN), None, "¹H − n is nNegative");
    assert_eq!(api::unbound_hint(&st, h, Op::AddN), None, "²H is bound");
    assert_eq!(api::unbound_hint(&st, h, Op::AddE), None, "an electron op");
    let he2 = api::unbound_hint(&st, h, Op::AddP).unwrap();
    assert_eq!(he2, (2, 0, hint((1, 8), (1, 6), 1, -1)), "²He: outside the listed range, ³He nearest");
    let (_, _, i148) = api::unbound_hint(&st, i, Op::AddN).unwrap();
    assert_eq!((i148.listed, i148.nearest, i148.sheds), ((53, 94), 94, 1));
    let (_, _, i105) = api::unbound_hint(&st, i2, Op::RemoveN).unwrap();
    assert_eq!(i105.sheds, -1);
    assert_eq!(api::unbound_hint(&st, MAX_ATOMS, Op::AddN), None, "bad slot");
    assert!(snapshot(&st) == before, "reading a hint changes nothing");
    assert_eq!((tickle(&mut st, i, Op::AddN), tickle(&mut st, i2, Op::RemoveN)), (Ok(()), Ok(())));
    // After two queued +n the slot projects to ³H, so a third names ⁴H.
    for _ in 0..2 { tickle(&mut st, h, Op::AddN).unwrap(); }
    assert_eq!(api::unbound_hint(&st, h, Op::AddN), Some((1, 3, hint((0, 6), (0, 2), 2, 1))), "⁴H sheds a neutron, ³H nearest");
    assert_eq!(tickle(&mut st, h, Op::AddN), Ok(()));
    // The boundary applies the ops, then breaks up ⁴H, ¹⁴⁸I and ¹⁰⁵I (to ¹⁰⁴Te).
    step_frame_inner(&mut st);
    assert_eq!((comp_of(&st, h), comp_of(&st, i), comp_of(&st, i2)), ((1, 2, 1), (53, 94, 53), (52, 52, 53)));
    let modes: Vec<(f64, f64)> = decay::events(&st).chunks_exact(decay::DECAY_EVENT_STRIDE)
        .map(|r| (r[decay::DE_SLOT], r[decay::DE_MODE])).collect();
    assert_eq!(modes, vec![(h as f64, 5.0), (i as f64, 5.0), (i2 as f64, 9.0)], "n, n, p");
}

/// Req 3.4: m·v is unchanged by a mass change and ΔKE is External_Work,
/// which the Observables carry after the frame.
#[test]
fn momentum_is_kept_and_the_kinetic_energy_change_is_external_work() {
    let mut st = layer_on(lone_atoms());
    let h = st.slots[0];
    let (p0, ke0, w0) = (momentum(&st, h), total_ke(&st), st.ext_work);
    apply(&mut st, h, Op::AddN);
    let p1 = momentum(&st, h);
    for d in 0..3 { assert!((p1[d] - p0[d]).abs() <= 1e-14 * p0[d].abs().max(1e-3), "p {p1:?} vs {p0:?}"); }
    let dke = total_ke(&st) - ke0;
    assert!(dke < 0.0, "a heavier atom with the same momentum is slower: ΔKE {dke}");
    assert!((st.ext_work - w0 - dke).abs() <= 1e-12, "W {} ΔKE {dke}", st.ext_work - w0);
    // A Natural_Mode electron op changes no mass and books no work; an
    // explicit-N one changes the mass by m_e and books its ΔKE.
    let (na, w1) = (st.slots[1], st.ext_work);
    apply(&mut st, na, Op::AddE);
    assert_eq!(st.ext_work, w1);
    let (m, ke) = (mass(&st, h), total_ke(&st));
    apply(&mut st, h, Op::RemoveE);
    assert_eq!(mass(&st, h), m - M_E_U);
    assert!(st.ext_work != w1 && (st.ext_work - w1 - (total_ke(&st) - ke)).abs() <= 1e-12);
    // The queued op books its work at the frame boundary, and that frame's
    // Observables carry it: with v₁ the velocity after the op, the velocity
    // before it was v₁·m₁/m₀, so W = ½m₁|v₁|²(1 − m₁/m₀).
    let mut b = layer_on(lone_atoms());
    let hb = b.slots[0];
    tickle(&mut b, hb, Op::AddN).unwrap();
    assert_eq!(b.ext_work, 0.0);
    step_frame_inner(&mut b);
    let (m0, m1) = (1.008, mass(&b, hb));
    let v2: f64 = (3..6).map(|d| b.atoms[hb * ATOM_STRIDE + d].powi(2)).sum();
    let w = 0.5 * m1 * v2 * (1.0 - m1 / m0);
    assert!(w < 0.0 && (b.ext_work - w).abs() <= 1e-12 * w.abs().max(1.0), "W {} want {w}", b.ext_work);
    assert_eq!(b.obs[OBS_EXT_WORK], b.ext_work);
}

/// Req 3.7, D5: queued ops apply at the next frame boundary, in queue order,
/// each event carrying the frame it was queued at; later ops are validated
/// against the composition the earlier queued ops make.
#[test]
fn the_queue_applies_ops_at_the_frame_boundary_in_queue_order() {
    let mut st = catalog("isotope_ch4");
    let s: Vec<usize> = st.slots.clone();
    for _ in 0..3 { step_frame_inner(&mut st); }
    let comp0 = st.comp.clone();
    assert_eq!(tickle(&mut st, s[3], Op::AddP), Ok(()));
    assert_eq!(tickle(&mut st, s[1], Op::AddN), Ok(()));
    assert_eq!(tickle(&mut st, s[1], Op::AddN), Ok(()), "²H → ³H after the queued op");
    assert_eq!(tickle(&mut st, s[1], Op::AddN), Ok(()), "⁴H (task 3.19: queued, then broken up)");
    assert_eq!(tickle(&mut st, s[2], Op::RemoveE), Ok(()));
    assert_eq!(tickle(&mut st, s[2], Op::RemoveE), Err(CompError::NeNegative), "the queued op took the electron");
    assert!(st.comp == comp0 && st.n_pending == 5 && st.n_comp == 0, "nothing applies before the boundary");
    step_frame_inner(&mut st);
    assert_eq!((st.n_pending, st.n_comp, st.comp_stats), (0, 6, CompStats::default()));
    let rows: Vec<(f64, f64, f64, f64, f64)> = api::events(&st).chunks_exact(COMP_EVENT_STRIDE)
        .map(|e| (e[0], e[1], e[5], e[6], e[8])).collect();
    let (f, user, decay) = (3.0, Cause::User as u8 as f64, Cause::Decay as u8 as f64);
    assert_eq!(rows, vec![(f, s[3] as f64, 2.0, 1.0, user), (f, s[1] as f64, 1.0, 1.0, user),
                          (f, s[1] as f64, 1.0, 2.0, user), (f, s[1] as f64, 1.0, 3.0, user),
                          (f, s[2] as f64, 1.0, 0.0, user), (f, s[1] as f64, 1.0, 2.0, decay)],
               "the ops in queue order, then ⁴H → ³H + n");
    assert_eq!((comp_of(&st, s[3]), comp_of(&st, s[1]), comp_of(&st, s[2])), ((2, 1, 1), (1, 2, 1), (1, 0, 0)));
    step_frame_inner(&mut st);
    assert_eq!(st.n_comp, 0, "the log holds one frame");
    // An op that is no longer valid when drained is dropped and counted;
    // removing the atom drops its queued ops.
    let mut st = catalog("isotope_ch4");
    tickle(&mut st, s[1], Op::RemoveE).unwrap();
    st.comp.ne[s[1]] = 0;
    derive(&mut st, s[1]);
    let before = st.comp.clone();
    step_frame_inner(&mut st);
    assert_eq!((st.n_comp, st.n_pending, st.comp_stats.stale), (0, 0, 1));
    assert!(st.comp == before);
    // s[5] is the Ar: Ar⁻ is an Unbound_Anion (task 3.17), so its queued op is − e.
    tickle(&mut st, s[5], Op::RemoveE).unwrap();
    tickle(&mut st, s[4], Op::AddE).unwrap();
    api::forget_slot(&mut st, s[5]);
    assert_eq!((st.n_pending, st.pending_ops[0].slot as usize), (1, s[4]));
    // Same ops, same run, bit for bit.
    let run = || {
        let mut st = catalog("water_cluster");
        let s = st.slots.clone();
        for k in 0..12 {
            if k == 2 { tickle(&mut st, s[0], Op::AddN).unwrap(); tickle(&mut st, s[1], Op::RemoveE).unwrap(); }
            if k == 7 { tickle(&mut st, s[0], Op::RemoveN).unwrap(); }
            step_frame_inner(&mut st);
        }
        (bits(&st.atoms), st.comp.clone(), st.ext_work.to_bits())
    };
    let (a, b) = (run(), run());
    assert!(a == b);
}

#[test]
fn event_overflow_is_counted_and_the_ops_still_apply() {
    let mut st = layer_on(lone_atoms());
    let na = st.slots[1];
    for k in 0..MAX_COMP_EVENTS + 3 { apply(&mut st, na, if k % 2 == 0 { Op::AddE } else { Op::RemoveE }); }
    assert_eq!((st.n_comp, st.comp_stats.overflow), (MAX_COMP_EVENTS, 3));
    assert_eq!(st.comp.ne[na], 11, "131 ops applied, the last an add");
    step_frame_inner(&mut st);
    assert_eq!((st.n_comp, st.comp_stats.overflow), (0, 3));
}

/// Layer off: every tickle is rejected, nothing is queued or logged, and the
/// run is the one without tickles, bit for bit. Turning the layer off drops
/// the queue.
#[test]
fn a_layer_off_run_is_unchanged_by_tickles() {
    let run = |tickles: bool| {
        let mut st = Box::new(State::new());
        st.cfg = baseline();
        load_scene_def(&mut st, find_scene("isotope_ch4").unwrap());
        assert!(!st.subatomic);
        let s = st.slots.clone();
        for k in 0..30 {
            if tickles && (k == 3 || k == 10) {
                for (&slot, op) in s.iter().zip(Op::ALL) {
                    assert_eq!(tickle(&mut st, slot, op), Err(CompError::LayerOff));
                }
            }
            step_frame_inner(&mut st);
            assert_eq!((st.n_pending, st.n_comp, st.comp_stats), (0, 0, CompStats::default()));
        }
        (bits(&st.atoms), bits(&st.obs), st.comp.clone(), st.el_idx.clone())
    };
    assert!(run(true) == run(false));
    let mut st = catalog("isotope_ch4");
    let s = st.slots[1];
    tickle(&mut st, s, Op::AddN).unwrap();
    api::set_layer(&mut st, false);
    assert_eq!((st.n_pending, st.subatomic), (0, false));
    let comp = st.comp.clone();
    step_frame_inner(&mut st);
    assert!(st.comp == comp);
}
