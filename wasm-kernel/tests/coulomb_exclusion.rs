//! Property 17: Coulomb with the exclusion bitset equals the bond-scan
//! reference (Req 10.9, G11).
//!
//! `accumulate_forces` decides Coulomb exclusion with `excl_test` on the
//! bitset in `st.scratch.excl`. The reference here decides it from a bond
//! list and a sorted set of excluded pairs, with no bitset:
//!   * 1-2 bonds: every non-noble active pair with BO_σ(r) > BO_ON, found by an
//!     O(N²) scan over all active slots (no cell list);
//!   * 1-3 pass: for each active slot k in index order, collect up to 8
//!     partners of k that are already excluded (in pair-list order) and exclude
//!     every two of them from each other.
//!
//! The 1-3 pass is the legacy rule as written (`baseline-pre-b`, the
//! `baseline` before the task 5.27 fold). It reads marks set earlier in the
//! same pass, so exclusion can spread past 1-3 (G17). Changing that rule
//! changes the golden output of the water scenes, so this test pins it on
//! `baseline-pre-b`; `strict_1_2_and_1_3_exclusion` checks the strict rule of
//! the `g17-excl` preset, which `baseline` uses since the fold.
//!
//! Three checks per configuration:
//!   1. the bitset and the reference agree on every charged pair in the pair list;
//!   2. Coulomb summed with the bitset equals Coulomb summed with the reference
//!      (same `pair::coulomb_force`, same pair order), within 1e-12 relative;
//!   3. the kernel's Coulomb contribution, F(charges) − F(charges = 0), matches
//!      the reference Coulomb sum. Charges enter `accumulate_forces` only
//!      through the Coulomb term, so the difference isolates it up to rounding
//!      of the other terms (tolerance 1e-12 × the largest force component).
//!
//! Run: `cargo test --release --features cli --test coulomb_exclusion`
use std::collections::BTreeSet;
use proptest::prelude::*;
use wasm_kernel::physics::{
    accumulate_forces, bond_order_sigma, mic, pair, pair_params, xorshift64, State, ATOM_STRIDE,
    BO_ON, F_MAX, MAX_ATOMS, PAIR_WORDS,
};
use wasm_kernel::scenes::load_scene_by_id_seeded;

const SCENES: &[&str] = &["nacl_water", "hf_water", "neutralization", "sodium_water", "water_cluster"];
/// Preset with the legacy 1-3 rule pinned here (the pre-5.27 `baseline`).
const LEGACY_RULE_PRESET: &str = "baseline-pre-b";

/// Load `scene` with `seed`, jitter every coordinate by ±`amp` pm, and
/// rebuild the cell list.
fn load(scene: &str, seed: u64, jseed: u64, amp: f64) -> State {
    let mut st = State::new();
    // The legacy rule and the softened Coulomb live in `baseline-pre-b` since
    // the task 5.27 fold (`baseline` = `coul-dsf`: strict exclusion + DSF).
    st.set_config(LEGACY_RULE_PRESET).unwrap();
    assert!(load_scene_by_id_seeded(&mut st, scene, Some(seed)), "scene {scene}");
    let mut rng = jseed | 1;
    for &i in &st.slots.clone() {
        for k in 0..3 {
            let u = (xorshift64(&mut rng) >> 11) as f64 / (1u64 << 53) as f64;
            st.atoms[i * ATOM_STRIDE + k] += amp * (2.0 * u - 1.0);
        }
    }
    let (w, h, d) = (st.width_pm, st.height_pm, st.depth_pm);
    st.cell_list.rebuild_from(&st.atoms, &st.slots, w, h, d, st.cfg.cells_uniform);
    st
}

fn delta(st: &State, i: usize, j: usize) -> (f64, f64, f64) {
    let a = &st.atoms;
    mic(
        a[j * ATOM_STRIDE] - a[i * ATOM_STRIDE],
        a[j * ATOM_STRIDE + 1] - a[i * ATOM_STRIDE + 1],
        a[j * ATOM_STRIDE + 2] - a[i * ATOM_STRIDE + 2],
        st.width_pm, st.height_pm, st.depth_pm,
    )
}

fn key(a: usize, b: usize) -> (usize, usize) { (a.min(b), a.max(b)) }

/// 1-2 bond list by brute-force scan, as (min, max) slot pairs.
fn bond_list(st: &State) -> Vec<(usize, usize)> {
    let mut bonds = Vec::new();
    for (a, &i) in st.slots.iter().enumerate() {
        for &j in &st.slots[a + 1..] {
            let (_, r0, _, noble, _, _, _) = pair_params(st, st.el_idx[i], st.el_idx[j]);
            if noble { continue; }
            let (dx, dy, dz) = delta(st, i, j);
            let r = (dx * dx + dy * dy + dz * dz).sqrt().max(1.0);
            if bond_order_sigma(r, r0) > BO_ON { bonds.push(key(i, j)); }
        }
    }
    bonds
}

/// Reference exclusion set for the kernel's rule (module docs).
fn reference_exclusion(st: &State, pairs: &[(u16, u16)]) -> BTreeSet<(usize, usize)> {
    let mut ex: BTreeSet<_> = bond_list(st).into_iter().collect();
    for k in 0..MAX_ATOMS {
        if !st.active[k] { continue; }
        let mut nb = Vec::new();
        for &(i, j) in pairs {
            let (i, j) = (i as usize, j as usize);
            if nb.len() >= 8 { break; }
            if (i == k || j == k) && ex.contains(&key(i, j)) { nb.push(if i == k { j } else { i }); }
        }
        for a in 0..nb.len() { for b in a + 1..nb.len() { ex.insert(key(nb[a], nb[b])); } }
    }
    ex
}

/// Textbook 1-2 ∪ 1-3 set from the bond list.
fn strict_exclusion(st: &State) -> BTreeSet<(usize, usize)> {
    let bonds = bond_list(st);
    let mut ex: BTreeSet<_> = bonds.iter().copied().collect();
    for (p, &(a, b)) in bonds.iter().enumerate() {
        for &(c, d) in &bonds[p + 1..] {
            if a == c { ex.insert(key(b, d)); }
            if a == d { ex.insert(key(b, c)); }
            if b == c { ex.insert(key(a, d)); }
            if b == d { ex.insert(key(a, c)); }
        }
    }
    ex
}

fn bit(excl: &[u64], a: usize, b: usize) -> bool {
    excl[a * PAIR_WORDS + b / 64] & (1u64 << (b & 63)) != 0
}

fn charged(st: &State, i: usize) -> bool { st.atoms[i * ATOM_STRIDE + 10] != 0.0 }

/// Coulomb forces over `pairs`, skipping a pair when `excluded(i, j)`,
/// written as in `accumulate_forces`. Indexed [slot*3 + axis].
fn coulomb_sum(st: &State, pairs: &[(u16, u16)], excluded: impl Fn(usize, usize) -> bool) -> Vec<f64> {
    let mut f = vec![0.0; st.atoms.len() / ATOM_STRIDE * 3];
    for &(i, j) in pairs {
        let (i, j) = (i as usize, j as usize);
        if !charged(st, i) || !charged(st, j) || excluded(i, j) { continue; }
        let (qi, qj) = (st.atoms[i * ATOM_STRIDE + 10], st.atoms[j * ATOM_STRIDE + 10]);
        let (dx, dy, dz) = delta(st, i, j);
        let r2 = (dx * dx + dy * dy + dz * dz).max(1.0);
        let r = r2.sqrt();
        let (nx, ny, nz) = (dx / r, dy / r, dz / r);
        let f_c = (-pair::coulomb_force(r2, qi, qj)).clamp(-F_MAX, F_MAX);
        f[i * 3] += nx * f_c; f[i * 3 + 1] += ny * f_c; f[i * 3 + 2] += nz * f_c;
        f[j * 3] -= nx * f_c; f[j * 3 + 1] -= ny * f_c; f[j * 3 + 2] -= nz * f_c;
    }
    f
}

/// Zero the force columns, run `accumulate_forces`, return forces [slot*3 + axis].
fn kernel_forces(st: &mut State) -> Vec<f64> {
    for &i in &st.slots.clone() {
        for k in 6..9 { st.atoms[i * ATOM_STRIDE + k] = 0.0; }
    }
    accumulate_forces(st);
    let n = st.atoms.len() / ATOM_STRIDE;
    (0..n * 3).map(|c| st.atoms[(c / 3) * ATOM_STRIDE + 6 + c % 3]).collect()
}

/// Runs the three checks; returns the number of charged pairs the exclusion
/// removed, so callers can check the property is not vacuous.
fn check(scene: &str, seed: u64, jseed: u64, amp: f64) -> Result<usize, TestCaseError> {
    let mut st = load(scene, seed, jseed, amp);
    let f_q = kernel_forces(&mut st);
    let pairs = st.scratch.pair_list.clone();
    let excl = st.scratch.excl.clone();
    let reference = reference_exclusion(&st, &pairs);

    // 1. Same exclusion decision on every charged pair the Coulomb loop sees.
    let mut n_excl = 0;
    for &(i, j) in &pairs {
        let (i, j) = (i as usize, j as usize);
        if !charged(&st, i) || !charged(&st, j) { continue; }
        let (b, r) = (bit(&excl, i, j), reference.contains(&key(i, j)));
        prop_assert_eq!(b, r, "{} seed {}: pair ({}, {}) bitset {} vs reference {}", scene, seed, i, j, b, r);
        prop_assert_eq!(b, bit(&excl, j, i), "{} seed {}: bitset not symmetric at ({}, {})", scene, seed, i, j);
        if b { n_excl += 1; }
    }

    // 2. Coulomb with the bitset equals Coulomb with the reference.
    let c_bits = coulomb_sum(&st, &pairs, |i, j| bit(&excl, i, j));
    let c_ref = coulomb_sum(&st, &pairs, |i, j| reference.contains(&key(i, j)));
    for (k, (a, b)) in c_bits.iter().zip(&c_ref).enumerate() {
        prop_assert!((a - b).abs() <= 1e-12 * a.abs().max(b.abs()),
            "{} seed {}: Coulomb component {}: bitset {} vs reference {}", scene, seed, k, a, b);
    }

    // 3. The kernel's own Coulomb contribution equals the reference.
    for &i in &st.slots.clone() { st.atoms[i * ATOM_STRIDE + 10] = 0.0; }
    let f_0 = kernel_forces(&mut st);
    let scale = f_q.iter().chain(&f_0).fold(1.0f64, |m, x| m.max(x.abs()));
    for k in 0..f_q.len() {
        let got = f_q[k] - f_0[k];
        prop_assert!((got - c_ref[k]).abs() <= 1e-12 * scale + 1e-12 * c_ref[k].abs(),
            "{} seed {}: kernel Coulomb component {}: {} vs reference {}", scene, seed, k, got, c_ref[k]);
    }
    Ok(n_excl)
}

#[test]
fn exclusion_removes_some_charged_pairs() {
    // Water O–H (1-2) and H–H (1-3) pairs are charged and excluded, so the
    // property compares non-trivial exclusion sets.
    let n = check("hf_water", 1, 7, 0.0).unwrap();
    assert!(n > 0, "no charged pair was excluded");
}

/// G17 (Req 23.3, 23.4): under `g17-excl` the exclusion bitset is exactly the
/// 1-2 ∪ 1-3 set of the BO_σ > BO_ON graph. Under `baseline` the 1-3 pass
/// reuses marks from earlier slots, so in hf_water (seed 1) the H atoms of one
/// water are excluded from the H atoms of the hydrogen-bonded neighbour (O–O
/// at 210 pm has BO_σ = 0.151 > BO_ON): 1-4 / 1-5 pairs.
#[test]
fn strict_1_2_and_1_3_exclusion() {
    // `baseline` has the strict rule since the task 5.27 fold of `coul-dsf`.
    for preset in ["g17-excl", "baseline"] {
        let mut st = load("hf_water", 1, 7, 0.0);
        st.set_config(preset).unwrap();
        kernel_forces(&mut st);
        let strict = strict_exclusion(&st);
        for &(i, j) in &st.scratch.pair_list {
            let (i, j) = (i as usize, j as usize);
            assert_eq!(bit(&st.scratch.excl, i, j), strict.contains(&key(i, j)), "{preset} pair ({i}, {j})");
        }
    }
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 48, .. ProptestConfig::default() })]
    /// **Validates: Requirements 10.9**
    #[test]
    fn coulomb_bitset_equals_bond_scan(
        scene in prop::sample::select(SCENES),
        seed in 0u64..1000,
        jseed in any::<u64>(),
        amp in 0.0f64..30.0,
    ) {
        check(scene, seed, jseed, amp)?;
    }
}
