//! Property 44: Matrix_Row CSV and JSONL round trip.
//!
//! **Validates: Requirements 22.17, 22.19, 22.21**
//!
//! For arbitrary rows (strings with `,` `"` `\r` `\n`, absent and non-finite
//! optional floats, pair-type and product maps with zero counts), parsing
//! `row_to_csv` against its header and parsing `row_to_jsonl` give back the
//! same row after normalizing the documented lossy cases:
//! non-finite optional float → `None`, `error: Some("")` → `None`, and (CSV
//! only) `detail` is dropped. JSONL keeps the detail items, `traj` included.
//!
//! Run: `cargo test --release --features cli --test matrix_row`
#![cfg(feature = "cli")]
#[path = "../src/bin/qas_sim/matrix/spec.rs"]
mod spec;
#[path = "../src/bin/qas_sim/matrix/row.rs"]
mod row;
use proptest::prelude::*;
use row::*;

// ── Generators ────────────────────────────────────────────────────────────────

/// Text that exercises RFC 4180 quoting and JSON escaping.
fn text() -> impl Strategy<Value = String> { "[a-zA-Z0-9 ,\"\r\n\t;:.é_-]{0,12}" }

fn finite() -> impl Strategy<Value = f64> { prop::num::f64::ANY.prop_filter("finite", |x| x.is_finite()) }

/// Absent, finite, or non-finite (written as absent).
fn opt_f() -> impl Strategy<Value = Option<f64>> {
    prop_oneof![
        2 => Just(None),
        5 => finite().prop_map(Some),
        1 => prop_oneof![Just(f64::NAN), Just(f64::INFINITY), Just(f64::NEG_INFINITY)].prop_map(Some),
    ]
}

fn pair_map() -> impl Strategy<Value = Counts> {
    prop::collection::btree_map("[A-Z][a-z]?-[A-Z][a-z]?", 0u32..=u32::MAX, 0..4)
}

fn product_map() -> impl Strategy<Value = Counts> {
    prop::collection::btree_map("([A-Z][a-z]?[0-9]{0,2}){1,3}", 0u32..=u32::MAX, 0..4)
}

fn atoms() -> impl Strategy<Value = Vec<AtomRec>> {
    prop::collection::vec(
        (any::<usize>(), text(), finite(), finite(), finite())
            .prop_map(|(i, el, x, y, z)| AtomRec { i, el, x, y, z }),
        0..3,
    )
}

fn detail() -> impl Strategy<Value = Detail> {
    (
        prop::option::of((text(), text()).prop_map(|(stdout, stderr)| Captured { stdout, stderr })),
        prop::option::of((atoms(), atoms()).prop_map(|(init, final_)| AtomsDetail { init, final_ })),
        prop::option::of(prop::collection::vec(
            (any::<usize>(), any::<usize>(), text()).prop_map(|(i, j, pair)| BondRec { i, j, pair }),
            0..3,
        )),
        prop::option::of(traj()),
        prop::option::of(prop::collection::vec(
            (text(), prop::collection::vec(any::<usize>(), 0..4), finite(), finite())
                .prop_map(|(formula, atoms, q, dipole_d)| MolRec { formula, atoms, q, dipole_d }),
            0..3,
        )),
    )
        .prop_map(|(output, atoms, bond_list, traj, molecules)| Detail { output, atoms, bond_list, traj, molecules })
}
/// `traj` frames with `n` atoms each: per-atom lists of matching lengths and
/// an optional composition block.
fn traj() -> impl Strategy<Value = Traj> {
    let comp = |n: usize| prop::option::of((
        prop::collection::vec(any::<u8>(), n), prop::collection::vec(any::<i16>(), n),
        prop::collection::vec(any::<u8>(), n), prop::collection::vec(any::<i8>(), n),
    ).prop_map(|(z, n, ne, formal)| TrajComp { z, n, ne, formal }));
    let frame = move |n: usize| (
        any::<u64>(), prop::collection::vec(any::<usize>(), n), prop::collection::vec(text(), n),
        prop::collection::vec(finite(), 3 * n), prop::collection::vec(finite(), 3 * n),
        prop::collection::vec(finite(), n), comp(n),
    ).prop_map(|(frame, i, el, pos, vel, q, comp)| TrajFrame { frame, i, el, pos, vel, q, comp });
    (1u64..=u64::MAX, 0usize..3).prop_flat_map(move |(stride, n)| {
        prop::collection::vec(frame(n), 0..3).prop_map(move |frames| Traj { stride, frames })
    })
}

fn row() -> impl Strategy<Value = Row> {
    let ids = (text(), any::<usize>(), prop::array::uniform10(any::<usize>()), text(), text());
    let axes = (
        prop::option::of(any::<u64>()), finite(), finite(), finite(),
        prop::option::of(any::<u64>()), opt_f(), any::<u64>(),
    );
    let metrics = prop::collection::vec(opt_f(), 10);
    let maps = (pair_map(), pair_map(), pair_map(), product_map());
    let tail = (
        any::<bool>(), prop::option::of(any::<u64>()), any::<u64>(), any::<bool>(),
        prop::option::of(text()), detail(),
    );
    (ids, axes, metrics, maps, tail).prop_map(
        |((block, cell, coords, scene, preset),
          (seed, bath, gamma, morse, spark, photon, frames),
          m,
          (bonds, formed, broken, products),
          (spark_fired, state_hash, overflow, is_err, error, detail))| Row {
            block, cell, coords, scene, preset, seed, bath, gamma, morse, spark, photon, frames,
            ke_ratio_final: m[0], ke_ratio_mean: m[1], t_final_k: m[2], t_mean_k: m[3],
            p_mean_bar: m[4], etot0_kj: m[5], etot_final_kj: m[6], etot_drift_max: m[7],
            bonds, formed, broken, products,
            frame_ms_mean: m[8], frame_ms_p95: m[9],
            spark_fired, state_hash, overflow, charge_model_used: None,
            status: if is_err { Status::Error } else { Status::Ok },
            error, detail,
        },
    )
}

// ── Normalization of documented lossy cases ──────────────────────────────────

fn norm_f(x: &mut Option<f64>) { if x.is_some_and(|v| !v.is_finite()) { *x = None; } }

fn normalize(mut r: Row) -> Row {
    for x in [
        &mut r.photon, &mut r.ke_ratio_final, &mut r.ke_ratio_mean, &mut r.t_final_k,
        &mut r.t_mean_k, &mut r.p_mean_bar, &mut r.etot0_kj, &mut r.etot_final_kj,
        &mut r.etot_drift_max, &mut r.frame_ms_mean, &mut r.frame_ms_p95,
    ] {
        norm_f(x);
    }
    if r.error.as_deref() == Some("") { r.error = None; }
    r
}

// ── Property 44 ───────────────────────────────────────────────────────────────

proptest! {
    #![proptest_config(ProptestConfig::with_cases(512))]

    /// CSV: header from the union of map keys over all rows; every record
    /// parses back to its row (detail is JSONL-only).
    #[test]
    fn csv_round_trip(rows in prop::collection::vec(row(), 1..4)) {
        let mut buf = Vec::new();
        let cols = write_csv_header(&mut buf, &rows).unwrap();
        let header = String::from_utf8(buf).unwrap();
        prop_assert!(header.ends_with('\n'));
        prop_assert_eq!(parse_csv_record(&header).unwrap(), cols.header());
        for r in &rows {
            let line = row_to_csv(r, &cols);
            let back = Row::from_csv(&header, &line).map_err(TestCaseError::fail)?;
            let mut want = normalize(r.clone());
            want.detail = Detail::default();
            prop_assert_eq!(back, want, "line: {:?}", line);
        }
    }

    /// JSONL: one line per row, parses back to the row with detail items.
    #[test]
    fn jsonl_round_trip(r in row()) {
        let line = row_to_jsonl(&r);
        prop_assert!(!line.contains('\n') && !line.contains('\r'));
        let back = Row::from_jsonl(&line).map_err(TestCaseError::fail)?;
        prop_assert_eq!(back, normalize(r), "line: {}", line);
    }
}

// ── Fixed examples of the column and field rules ─────────────────────────────

fn base() -> Row {
    Row {
        block: "b".into(), cell: 0, coords: [0; N_COORDS], scene: "s".into(), preset: "p".into(),
        seed: None, bath: 298.0, gamma: 0.05, morse: 1.0, spark: None, photon: None, frames: 40,
        ke_ratio_final: None, ke_ratio_mean: None, t_final_k: None, t_mean_k: None, p_mean_bar: None,
        etot0_kj: None, etot_final_kj: None, etot_drift_max: None,
        bonds: Counts::new(), formed: Counts::new(), broken: Counts::new(), products: Counts::new(),
        frame_ms_mean: None, frame_ms_p95: None, spark_fired: false, state_hash: None,
        overflow: 0, charge_model_used: None, status: Status::Ok, error: None, detail: Detail::default(),
    }
}

#[test]
fn csv_columns_zero_and_absent_values() {
    let mut a = base();
    a.bonds.insert("O-O".into(), 0);
    a.broken.insert("H-H".into(), 2);
    a.products.insert("H2O".into(), 3);
    let mut b = base();
    b.bonds.insert("H-H".into(), 1);
    b.formed.insert("H-O".into(), 5);
    b.error = Some(String::new());
    let rows = [a.clone(), b.clone()];
    let mut buf = Vec::new();
    let cols = write_csv_header(&mut buf, &rows).unwrap();
    let header = String::from_utf8(buf).unwrap();
    assert!(header.starts_with("block,cell,i_block,"));
    assert!(header.ends_with(",error,bonds.H-H,bonds.O-O,formed.H-O,broken.H-H,products\n"), "{header}");
    // A key present with 0 is "0"; a missing key is empty.
    assert!(row_to_csv(&a, &cols).ends_with(",,0,,2,H2O:3"), "{}", row_to_csv(&a, &cols));
    // `Some("")` is written like `None`.
    assert_eq!(row_to_csv(&b, &cols), {
        let mut n = b.clone();
        n.error = None;
        row_to_csv(&n, &cols)
    });
    assert_eq!(Row::from_csv(&header, &row_to_csv(&b, &cols)).unwrap().error, None);
}

#[test]
fn csv_quotes_only_special_fields() {
    let mut r = base();
    r.block = "a,b".into();
    r.scene = "say \"hi\"".into();
    r.preset = "plain-name".into();
    r.error = Some("x\ny".into());
    r.status = Status::Error;
    r.photon = Some(1e-7);
    let cols = MapColumns::default();
    let line = row_to_csv(&r, &cols);
    assert!(line.starts_with("\"a,b\",0,"), "{line}");
    assert!(line.contains(",\"say \"\"hi\"\"\",plain-name,"), "{line}");
    assert!(line.contains(",298.0,0.05,1.0,,1e-7,40,"), "{line}");
    assert!(line.ends_with(",error,\"x\ny\","), "{line}");
}

#[test]
fn jsonl_keeps_detail_items() {
    let mut r = base();
    r.detail = Detail {
        output: Some(Captured { stdout: "a,\"b\"\n".into(), stderr: String::new() }),
        atoms: Some(AtomsDetail { init: vec![AtomRec { i: 0, el: "H".into(), x: 0.5, y: -1.0, z: 2.0 }], final_: vec![] }),
        bond_list: Some(vec![]),
        traj: Some(Traj { stride: 10, frames: vec![TrajFrame {
            frame: 0, i: vec![2], el: vec!["O".into()], pos: vec![1.0, 2.0, 3.0],
            vel: vec![-0.5, 0.0, 0.25], q: vec![-0.82], comp: None,
        }] }),
        molecules: None,
    };
    let line = row_to_jsonl(&r);
    assert!(line.contains(",\"output\":{") && line.contains(",\"atoms\":{") && line.contains(",\"bond_list\":[]"));
    assert!(line.ends_with(",\"traj\":{\"stride\":10,\"frames\":[{\"frame\":0,\"i\":[2],\"el\":[\"O\"],\
        \"pos\":[1.0,2.0,3.0],\"vel\":[-0.5,0.0,0.25],\"q\":[-0.82],\"comp\":null}]}}"), "{line}");
    assert_eq!(Row::from_jsonl(&line).unwrap(), r);
    assert!(!row_to_jsonl(&base()).contains("\"output\""));
}
