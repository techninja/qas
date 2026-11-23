//! Property 40: Matrix expansion covers every combination exactly once.
//!
//! **Validates: Requirements 22.1, 22.9, 22.10, 22.13, 22.15**
#![cfg(feature = "cli")]

#[path = "../src/bin/qas_sim/matrix/spec.rs"]
#[allow(dead_code)]
mod spec;

use proptest::prelude::*;
use spec::*;
use std::collections::HashSet;

/// Largest block the generator keeps, so a case stays fast.
const MAX_BLOCK_CELLS: u64 = 2_000;

fn catalog() -> Catalog {
    Catalog {
        scenes: vec![
            SceneInfo { id: "knallgas".into(), seed: Some(10), bath: 298.0, gamma: 0.05, morse: 1.0 },
            SceneInfo { id: "water".into(), seed: Some(77), bath: 310.0, gamma: 0.2, morse: 1.5 },
            SceneInfo { id: "fixed".into(), seed: None, bath: 300.0, gamma: 0.1, morse: 2.0 },
        ],
        presets: vec!["baseline".into(), "legacy-40a8639".into(), "stiff".into()],
    }
}

/// Mostly length 1 so products stay small; sometimes 2..=5.
fn len() -> impl Strategy<Value = usize> {
    prop_oneof![2 => Just(1usize), 1 => 2usize..=5]
}

fn names(pool: &'static [&'static str]) -> impl Strategy<Value = Vec<String>> {
    len().prop_flat_map(move |n| prop::collection::vec(prop::sample::select(pool), n))
        .prop_map(|v| v.into_iter().map(String::from).collect())
}

fn floats(lo: f64, n: usize) -> impl Strategy<Value = Vec<f64>> {
    prop::collection::vec(lo..1000.0f64, n)
}

/// A value list for `axis`; `spark_off` allows `off` in a spark list.
fn axis_values(axis: Axis, spark_off: bool) -> BoxedStrategy<AxisValues> {
    match axis {
        Axis::Scene => names(&["knallgas", "water", "fixed"]).prop_map(AxisValues::Scene).boxed(),
        Axis::Preset => names(&["baseline", "legacy-40a8639", "stiff"]).prop_map(AxisValues::Preset).boxed(),
        Axis::Seed => len().prop_flat_map(|n| prop::collection::vec(
            prop_oneof![(0u64..1000).prop_map(SeedVal::Abs), (0u64..50).prop_map(SeedVal::Offset)], n))
            .prop_map(AxisValues::Seed).boxed(),
        Axis::Bath => len().prop_flat_map(|n| floats(0.0, n)).prop_map(AxisValues::Bath).boxed(),
        Axis::Gamma => len().prop_flat_map(|n| floats(0.0, n)).prop_map(AxisValues::Gamma).boxed(),
        Axis::Morse => len().prop_flat_map(|n| floats(0.01, n)).prop_map(AxisValues::Morse).boxed(),
        Axis::Photon => len().prop_flat_map(|n| floats(0.01, n)).prop_map(AxisValues::Photon).boxed(),
        Axis::Spark => {
            let item = if spark_off {
                prop_oneof![Just(SparkVal::Off), (0u64..500).prop_map(SparkVal::At)].boxed()
            } else {
                (0u64..500).prop_map(SparkVal::At).boxed()
            };
            len().prop_flat_map(move |n| prop::collection::vec(item.clone(), n))
                .prop_map(AxisValues::Spark).boxed()
        }
        Axis::Frames => len().prop_flat_map(|n| prop::collection::vec(1u64..5000, n))
            .prop_map(AxisValues::Frames).boxed(),
    }
}

/// A valid block: `scene` and `frames` plus a random subset of the other
/// axes, given in shuffled order.
fn block(id: String) -> impl Strategy<Value = MatrixBlock> {
    let optional = [Axis::Preset, Axis::Seed, Axis::Bath, Axis::Gamma, Axis::Morse, Axis::Spark, Axis::Photon];
    prop::collection::vec(any::<bool>(), optional.len()).prop_flat_map(move |pick| {
        let mut axes = vec![Axis::Scene, Axis::Frames];
        axes.extend(optional.iter().zip(&pick).filter(|(_, &p)| p).map(|(a, _)| *a));
        let spark_off = !axes.contains(&Axis::Photon);
        let lists: Vec<_> = axes.iter().map(|&a| axis_values(a, spark_off)).collect();
        let id = id.clone();
        lists.prop_shuffle().prop_map(move |axes| MatrixBlock::new(id.clone(), axes))
    })
}

fn matrix_spec() -> impl Strategy<Value = MatrixSpec> {
    (1usize..=4).prop_flat_map(|n| {
        let blocks: Vec<_> = (0..n).map(|i| block(format!("b{i}"))).collect();
        blocks.prop_map(|blocks| MatrixSpec { name: "prop".into(), blocks })
    })
}

/// The value list length of `axis` in `b`, 1 when the axis is missing.
fn axis_len(b: &MatrixBlock, axis: Axis) -> usize {
    b.get(axis).map_or(1, |v| v.len())
}

/// The cell's effective values match the lists at its coordinates, or the
/// Req 22.5 defaults for missing axes.
fn check_values(c: &Cell, b: &MatrixBlock, cat: &Catalog) -> Result<(), TestCaseError> {
    let i = |a: Axis| c.coords[1 + a as usize];
    let info = cat.scene(&c.scene).expect("scene in catalog");
    for a in Axis::ALL {
        if b.get(a).is_none() { prop_assert_eq!(i(a), 0, "missing axis {} has index 0", a.name()); }
    }
    match b.get(Axis::Scene) { Some(AxisValues::Scene(v)) => prop_assert_eq!(&c.scene, &v[i(Axis::Scene)]), _ => unreachable!() }
    match b.get(Axis::Frames) { Some(AxisValues::Frames(v)) => prop_assert_eq!(c.frames, v[i(Axis::Frames)]), _ => unreachable!() }
    match b.get(Axis::Preset) {
        Some(AxisValues::Preset(v)) => prop_assert_eq!(&c.preset, &v[i(Axis::Preset)]),
        _ => prop_assert_eq!(c.preset.as_str(), DEFAULT_PRESET),
    }
    let seed = match b.get(Axis::Seed) {
        Some(AxisValues::Seed(v)) => match v[i(Axis::Seed)] {
            SeedVal::Abs(s) => Some(s),
            SeedVal::Offset(k) => info.seed.map(|s| s + k),
        },
        _ => info.seed,
    };
    prop_assert_eq!(c.seed, seed);
    let float = |a: Axis, default: f64| match b.get(a) {
        Some(AxisValues::Bath(v) | AxisValues::Gamma(v) | AxisValues::Morse(v) | AxisValues::Photon(v)) => v[i(a)],
        _ => default,
    };
    prop_assert_eq!(c.bath.to_bits(), float(Axis::Bath, info.bath).to_bits());
    prop_assert_eq!(c.gamma.to_bits(), float(Axis::Gamma, info.gamma).to_bits());
    prop_assert_eq!(c.morse.to_bits(), float(Axis::Morse, info.morse).to_bits());
    prop_assert_eq!(c.photon.map(f64::to_bits), b.get(Axis::Photon).map(|_| float(Axis::Photon, 0.0).to_bits()));
    let spark = match b.get(Axis::Spark) {
        Some(AxisValues::Spark(v)) => match v[i(Axis::Spark)] { SparkVal::Off => None, SparkVal::At(f) => Some(f) },
        _ => None,
    };
    prop_assert_eq!(c.spark, spark);
    Ok(())
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(200))]

    #[test]
    fn expansion_covers_every_combination_once(s in matrix_spec(), cap_frac in 0.0f64..1.0) {
        prop_assume!(s.blocks.iter().all(|b| b.cell_count() <= MAX_BLOCK_CELLS));
        let cat = catalog();
        prop_assert!(validate(&s, &cat).is_ok(), "{:?}", validate(&s, &cat));
        let cells = expand(&s, &cat);

        // Req 22.13: count is the sum over blocks of the products.
        let expected: u64 = s.blocks.iter()
            .map(|b| b.axes.iter().map(|v| v.len() as u64).product::<u64>())
            .sum();
        prop_assert_eq!(cells.len() as u64, expected);
        prop_assert_eq!(s.cell_count(), expected);

        // Req 22.15: strictly ascending Cell_Coordinates (hence no repeats).
        for (n, w) in cells.windows(2).enumerate() {
            prop_assert!(w[0].coords < w[1].coords, "cells {} and {} out of order", n, n + 1);
        }

        // Req 22.1 / 22.13: per block, every in-range index tuple appears once.
        for (bi, b) in s.blocks.iter().enumerate() {
            let in_block: Vec<&Cell> = cells.iter().filter(|c| c.block == bi).collect();
            prop_assert_eq!(in_block.len() as u64, b.cell_count());
            let mut seen = HashSet::new();
            for c in &in_block {
                prop_assert_eq!(c.coords[0], bi);
                prop_assert_eq!(&c.block_id, &b.id);
                for a in Axis::ALL {
                    prop_assert!(c.coords[1 + a as usize] < axis_len(b, a), "axis {} index in range", a.name());
                }
                prop_assert!(seen.insert(c.coords), "combination {:?} repeated", c.coords);
                check_values(c, b, &cat)?;
            }
        }
        for (n, c) in cells.iter().enumerate() { prop_assert_eq!(c.cell, n); }

        // Req 22.9 / 22.10: any cap below the cell count is exceeded.
        let cap = (cap_frac * expected as f64) as u64;
        prop_assert!(cap < expected && s.cell_count() > cap);
    }
}
