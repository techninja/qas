//! Property 14: Morse split equals the combined force, and the Noble_Wall is
//! preset-gated (Req 10.1, 10.2, 10.3, 10.11, design decision D3a).
//!
//! Two levels:
//!   1. The pure terms: for every pair-table entry, distance and BO_σ ∈ [0,1],
//!      `morse_split` returns (pauli ≥ 0, covalent ≤ 0) whose sum equals
//!      `morse_force`, with pauli = 2αDe·s·e^{-2u} and covalent = 0 at BO_σ = 0.
//!   2. The kernel: a two-atom Ar–X scene (Ar has max valency 0) with LJ and
//!      Coulomb switched off. Under `baseline` the pair force is 0; under
//!      `noble-wall` it is the Pauli half of the split (clamped to F_MAX),
//!      repulsive, equal and opposite. A non-noble X–Y pair gets bit-identical
//!      forces under both presets.
//!
//! Run: `cargo test --release --features cli --test pair_morse_split`
use proptest::prelude::*;
use wasm_kernel::physics::{
    accumulate_forces, find_config, pair, pair_params, KernelConfig, State, ATOM_STRIDE,
    EL_STRIDE, F_MAX, N_ELEMENTS, N_ELEMENTS_V1, PAIR_STRIDE,
};
use wasm_kernel::scenes::{load_scene_def, Geometry, Ignition, SceneDef, A, EL_TABLE, PAIR_TABLE};

const EL_AR: usize = 10;
/// Domain centre; z has no periodicity (depth 0).
const C: f64 = 1000.0;

type V3 = [f64; 3];

fn cfg(name: &str) -> &'static KernelConfig {
    find_config(name).unwrap_or_else(|| panic!("preset {name}"))
}

fn max_valency(el: usize) -> f64 { EL_TABLE[el * EL_STRIDE + 5] }

/// Two atoms: slot 0 element `ea` at the centre, slot 1 element `eb` at
/// centre + dir·r. Charges are 0 so Coulomb does not enter.
fn build(ea: usize, eb: usize, dir: V3, r: f64, cfg: &'static KernelConfig) -> State {
    let atoms = vec![
        A { x: C, y: C, z: 0.0, mass: 20.0, charge: 0.0, el: ea },
        A { x: C + dir[0] * r, y: C + dir[1] * r, z: dir[2] * r, mass: 20.0, charge: 0.0, el: eb },
    ];
    let def: &'static SceneDef = Box::leak(Box::new(SceneDef {
        id: "morse_split_test", bath_temp: 0.0, gamma: 0.0, morse_scale: 1.0,
        width_pm: 2.0 * C, height_pm: 2.0 * C, depth_pm: 0.0, pad_pm: 0.0, k_iso: 0.0, subatomic: false,
        ignition: Ignition::None,
        geometry: Geometry::Explicit { atoms: Box::leak(atoms.into_boxed_slice()), bonds: &[], angles: &[] },
    }));
    let mut st = State::new();
    st.cfg = cfg;
    load_scene_def(&mut st, def);
    st.cfg = cfg;
    st
}

/// Switch LJ off by zeroing ε on every active slot (mixed ε is then 0).
fn no_lj(st: &mut State) {
    for &i in &st.slots.clone() { st.atoms[i * ATOM_STRIDE + 11] = 0.0; }
}

fn pos(st: &State, i: usize) -> V3 {
    let b = i * ATOM_STRIDE;
    [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]]
}

/// Forces on every active slot after one `accumulate_forces` pass.
fn forces(st: &mut State) -> Vec<V3> {
    for &i in &st.slots.clone() {
        for k in 6..9 { st.atoms[i * ATOM_STRIDE + k] = 0.0; }
    }
    accumulate_forces(st);
    st.slots.iter().map(|&i| {
        let b = i * ATOM_STRIDE;
        [st.atoms[b + 6], st.atoms[b + 7], st.atoms[b + 8]]
    }).collect()
}

/// Unit vector from spherical angles.
fn dir_strategy() -> impl Strategy<Value = V3> {
    (-std::f64::consts::PI..std::f64::consts::PI, -1.0f64..1.0).prop_map(|(phi, z)| {
        let s = (1.0 - z * z).sqrt();
        [s * phi.cos(), s * phi.sin(), z]
    })
}

/// Any element other than Ar with max valency > 0.
fn bonding_el() -> impl Strategy<Value = usize> {
    (0..N_ELEMENTS).prop_filter("max valency > 0", |&e| max_valency(e) > 0.0)
}

#[test]
fn noble_gases_are_the_only_max_valency_zero_elements() {
    // Ar, and He and Ne appended at 16 and 20 (subatomic task 1.4, D23).
    let zero: Vec<usize> = (0..N_ELEMENTS).filter(|&e| max_valency(e) == 0.0).collect();
    assert_eq!(zero, vec![EL_AR, 16, 20]);
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 512, .. ProptestConfig::default() })]

    /// Pure: pauli + covalent = morse_force; pauli ≥ 0, covalent ≤ 0;
    /// pauli = 2αDe·s·e^{-2u} (u clamped at MORSE_U_MIN); covalent = 0 at BO_σ = 0.
    /// **Validates: Requirements 10.1, 10.2**
    #[test]
    fn split_sums_to_combined_force(
        pair_idx in 0usize..(N_ELEMENTS * N_ELEMENTS),
        r_frac in 0.2f64..4.0,
        bo in 0.0f64..=1.0,
        scale in 0.1f64..2.0,
    ) {
        let b = pair_idx * PAIR_STRIDE;
        let (de, r0, al) = (PAIR_TABLE[b], PAIR_TABLE[b + 1], PAIR_TABLE[b + 2]);
        prop_assume!(de > 0.0 && r0 > 0.0 && al > 0.0);
        let al_pm = al / 100.0;
        let r = r_frac * r0;
        let (pauli, cov) = pair::morse_split(r, de, r0, al_pm, bo, scale);
        let total = pair::morse_force(r, de, r0, al_pm, bo, scale);
        let mag = pauli.abs() + cov.abs();
        prop_assert!((pauli + cov - total).abs() <= 1e-12 * mag + 1e-300,
            "pauli {} + covalent {} = {} ≠ morse_force {}", pauli, cov, pauli + cov, total);
        prop_assert!(pauli >= 0.0, "pauli {} not repulsive", pauli);
        prop_assert!(cov <= 0.0, "covalent {} not attractive", cov);
        let eu = (-(al_pm * (r - r0)).max(pair::MORSE_U_MIN)).exp();
        let pauli_ref = 2.0 * al_pm * de * scale * eu * eu;
        prop_assert!((pauli - pauli_ref).abs() <= 1e-12 * pauli_ref, "pauli {} vs 2αDe·e^-2u {}", pauli, pauli_ref);
        prop_assert_eq!(pair::morse_split(r, de, r0, al_pm, 0.0, scale).1, 0.0);
    }

    /// Kernel: an Ar–X pair gets 0 Morse force under `baseline-pre-wf3` and the
    /// clamped Pauli term (repulsive, equal and opposite) under `noble-wall`.
    /// X ranges over the 16 elements with Ar rows in the pair table; a pair
    /// with an appended element has D_e = 0 (D23), so it has no wall.
    /// **Validates: Requirements 10.3, 10.11**
    #[test]
    fn noble_wall_is_preset_gated(
        x in 0usize..N_ELEMENTS_V1,
        ar_first in any::<bool>(),
        dir in dir_strategy(),
        r in 40.0f64..400.0,
    ) {
        let (ea, eb) = if ar_first { (EL_AR, x) } else { (x, EL_AR) };
        let mut off = build(ea, eb, dir, r, cfg("baseline-pre-wf3"));
        let mut on = build(ea, eb, dir, r, cfg("noble-wall"));
        no_lj(&mut off);
        no_lj(&mut on);
        let (de, r0, al, noble, _, _, _) = pair_params(&on, ea, eb);
        prop_assert!(noble, "Ar–{} pair not flagged noble in the pair table", x);
        prop_assert_eq!((de, r0, al), (310.0, 135.0, 1.8));

        let foff = forces(&mut off);
        for f in &foff {
            prop_assert_eq!(*f, [0.0; 3], "baseline Ar–{} force not 0", x);
        }

        let fon = forces(&mut on);
        let (p0, p1) = (pos(&on, on.slots[0]), pos(&on, on.slots[1]));
        let d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
        let rr = (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt();
        let u = [d[0] / rr, d[1] / rr, d[2] / rr];
        let pauli = pair::morse_split(rr, de, r0, al / 100.0, 0.0, on.morse_scale).0.clamp(-F_MAX, F_MAX);
        prop_assert!(pauli > 0.0, "Pauli term {} not repulsive at r = {}", pauli, rr);
        for k in 0..3 {
            prop_assert_eq!(fon[0][k] + fon[1][k], 0.0, "not equal and opposite: {:?}", fon);
            // Slot 1 is pushed along +u, slot 0 along −u.
            let want = pauli * u[k];
            prop_assert!((fon[1][k] - want).abs() <= 1e-12 * pauli + 1e-12,
                "axis {}: F = {} vs Pauli·u = {}", k, fon[1][k], want);
        }
        let push = (fon[1][0] - fon[0][0]) * u[0] + (fon[1][1] - fon[0][1]) * u[1]
            + (fon[1][2] - fon[0][2]) * u[2];
        prop_assert!(push > 0.0, "Ar–{} not pushed apart: {}", x, push);
    }

    /// Kernel: a pair without a max-valency-0 element is bit-identical under
    /// `baseline-pre-wf3` and `noble-wall` (LJ left on, the base `noble-wall` is built on).
    /// **Validates: Requirements 10.11**
    #[test]
    fn non_noble_pairs_unchanged_by_noble_wall(
        ea in bonding_el(),
        eb in bonding_el(),
        dir in dir_strategy(),
        r in 40.0f64..400.0,
    ) {
        let mut off = build(ea, eb, dir, r, cfg("baseline-pre-wf3"));
        let mut on = build(ea, eb, dir, r, cfg("noble-wall"));
        off.pe_on = true;
        on.pe_on = true;
        let (foff, fon) = (forces(&mut off), forces(&mut on));
        for a in 0..2 {
            for k in 0..3 {
                prop_assert_eq!(foff[a][k].to_bits(), fon[a][k].to_bits(),
                    "slot {} axis {}: baseline {} vs noble-wall {}", a, k, foff[a][k], fon[a][k]);
            }
        }
        prop_assert_eq!(off.pe.to_bits(), on.pe.to_bits());
        prop_assert_eq!(off.virial.to_bits(), on.virial.to_bits());
    }
}
