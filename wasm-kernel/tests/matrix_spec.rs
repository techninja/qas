//! Property 45: Matrix_Spec round trip and validation.
//!
//! **Validates: Requirements 22.2, 22.3, 22.4, 22.6, 22.22**
//!
//! - `from_json(to_json(spec)) == spec` for any valid spec (Req 22.4, 22.22).
//! - `parse_axis_arg(v.to_arg()) == v` for any printable value list, and
//!   ranges `a..b` / `+a..+b` expand inclusively (Req 22.2, 22.3).
//! - One injected Req 22.6 defect makes `from_json(..).and_then(validate)`
//!   fail with an error naming the defective axis and block.
//!
//! Run: `cargo test --release --features cli --test matrix_spec`
#![cfg(feature = "cli")]

#[path = "../src/bin/qas_sim/matrix/spec.rs"]
mod spec;

use proptest::prelude::*;
use spec::*;

// ── Catalog ───────────────────────────────────────────────────────────────────

const SCENES: &[&str] = &["knallgas", "water_cluster", "fixed_geom"];
const PRESETS: &[&str] = &["baseline", "legacy-40a8639", "conservative-bo"];

fn cat() -> Catalog {
    Catalog {
        scenes: vec![
            SceneInfo { id: SCENES[0].into(), seed: Some(10), bath: 298.0, gamma: 0.05, morse: 1.0 },
            SceneInfo { id: SCENES[1].into(), seed: Some(7), bath: 300.0, gamma: 0.1, morse: 1.0 },
            SceneInfo { id: SCENES[2].into(), seed: None, bath: 300.0, gamma: 0.1, morse: 2.0 },
        ],
        presets: PRESETS.iter().map(|s| s.to_string()).collect(),
    }
}

// ── Generators ────────────────────────────────────────────────────────────────

/// Any finite f64, plus integers and plain decimals.
fn finite() -> impl Strategy<Value = f64> {
    prop_oneof![
        any::<f64>().prop_filter("finite", |x| x.is_finite()),
        (0u32..100_000).prop_map(f64::from),
        -1.0e4..1.0e4f64,
    ]
}
fn nonneg() -> impl Strategy<Value = f64> { finite().prop_map(f64::abs) }
fn positive() -> impl Strategy<Value = f64> { nonneg().prop_filter("> 0", |x| *x > 0.0) }

fn list<T: std::fmt::Debug>(s: impl Strategy<Value = T>) -> impl Strategy<Value = Vec<T>> {
    prop::collection::vec(s, 1..4)
}
fn pick(names: &'static [&'static str]) -> impl Strategy<Value = String> {
    prop::sample::select(names).prop_map(str::to_string)
}
fn seed_val() -> impl Strategy<Value = SeedVal> {
    prop_oneof![any::<u64>().prop_map(SeedVal::Abs), (0u64..1 << 32).prop_map(SeedVal::Offset)]
}
fn spark_val(allow_off: bool) -> BoxedStrategy<SparkVal> {
    let at = any::<u64>().prop_map(SparkVal::At);
    if allow_off { prop_oneof![Just(SparkVal::Off), at].boxed() } else { at.boxed() }
}

/// A valid value list for `axis`. `spark_off` controls whether a spark list
/// may contain `off` (it must not when the block has a photon axis).
fn valid_values(axis: Axis, spark_off: bool) -> BoxedStrategy<AxisValues> {
    match axis {
        Axis::Scene => list(pick(SCENES)).prop_map(AxisValues::Scene).boxed(),
        Axis::Preset => list(pick(PRESETS)).prop_map(AxisValues::Preset).boxed(),
        Axis::Seed => list(seed_val()).prop_map(AxisValues::Seed).boxed(),
        Axis::Bath => list(nonneg()).prop_map(AxisValues::Bath).boxed(),
        Axis::Gamma => list(nonneg()).prop_map(AxisValues::Gamma).boxed(),
        Axis::Morse => list(positive()).prop_map(AxisValues::Morse).boxed(),
        Axis::Spark => list(spark_val(spark_off)).prop_map(AxisValues::Spark).boxed(),
        Axis::Photon => list(positive()).prop_map(AxisValues::Photon).boxed(),
        Axis::Frames => list(1u64..u64::MAX).prop_map(AxisValues::Frames).boxed(),
    }
}

/// A valid block: `scene` and `frames` always present, optional axes chosen
/// at random, all axes in random order.
fn valid_block(id: String) -> impl Strategy<Value = MatrixBlock> {
    let optional = [Axis::Preset, Axis::Seed, Axis::Bath, Axis::Gamma, Axis::Morse,
                    Axis::Spark, Axis::Photon];
    (prop::sample::subsequence(optional.to_vec(), 0..=optional.len()), any::<bool>())
        .prop_flat_map(|(opt, spark_off)| {
            let spark_off = spark_off && !opt.contains(&Axis::Photon);
            let mut axes = vec![Axis::Scene, Axis::Frames];
            axes.extend(opt);
            let vals: Vec<_> = axes.iter().map(|&a| valid_values(a, spark_off)).collect();
            vals.prop_shuffle()
        })
        .prop_flat_map(move |axes| {
            let detail = (prop::sample::subsequence(DETAIL_ITEMS.to_vec(), 0..=DETAIL_ITEMS.len()),
                          prop::option::of(1u64..=u64::MAX))
                .prop_map(|(d, traj)| {
                    let mut d: Vec<String> = d.into_iter().map(str::to_string).collect();
                    if let Some(n) = traj { d.push(format!("{TRAJ_PREFIX}{n}")); }
                    d
                });
            let output = prop::collection::vec("[a-z_]{1,8}", 0..3);
            let window = prop::option::of((0u64..10_000, 1u64..10_000).prop_map(|(a, n)| (a, a + n)));
            let id = id.clone();
            (Just(axes), output, detail, window).prop_map(move |(axes, output, detail, obs_window)| {
                MatrixBlock { id: id.clone(), axes, output, detail, obs_window }
            })
        })
}

fn valid_spec() -> impl Strategy<Value = MatrixSpec> {
    (".{0,12}", 1usize..4).prop_flat_map(|(name, n)| {
        let blocks: Vec<_> = (0..n).map(|i| valid_block(format!("b{i}"))).collect();
        (Just(name), blocks).prop_map(|(name, blocks)| MatrixSpec { name, blocks })
    })
}

/// Any value list `to_arg` can print and `parse_axis_arg` can read back
/// (non-empty; names without commas or spaces; any finite floats).
fn printable_values() -> impl Strategy<Value = AxisValues> {
    let name = "[A-Za-z_][A-Za-z0-9_.-]{0,10}";
    prop_oneof![
        list(name).prop_map(AxisValues::Scene),
        list(name).prop_map(AxisValues::Preset),
        list(seed_val()).prop_map(AxisValues::Seed),
        list(finite()).prop_map(AxisValues::Bath),
        list(finite()).prop_map(AxisValues::Gamma),
        list(finite()).prop_map(AxisValues::Morse),
        list(spark_val(true)).prop_map(AxisValues::Spark),
        list(finite()).prop_map(AxisValues::Photon),
        list(any::<u64>()).prop_map(AxisValues::Frames),
    ]
}

// ── Defect injection ──────────────────────────────────────────────────────────

/// One Req 22.6 defect, applied to one block of a valid spec.
#[derive(Clone, Debug)]
enum Defect {
    UnknownAxis(String),
    /// Replace the axis's list with JSON array text that fails to parse.
    BadValue(Axis, &'static str),
    /// Replace the axis's list with a parsed but out-of-range value list.
    OutOfRange(AxisValues),
    UnknownScene,
    UnknownPreset,
    Repeated(Axis),
    Missing(Axis),
    PhotonWithSparkOff,
}

fn bad_value() -> impl Strategy<Value = (Axis, &'static str)> {
    prop::sample::select(vec![
        (Axis::Scene, r#"[""]"#),
        (Axis::Scene, "[3]"),
        (Axis::Preset, r#"[""]"#),
        (Axis::Seed, r#"["-3"]"#),
        (Axis::Seed, "[1.5]"),
        (Axis::Seed, r#"["+x"]"#),
        (Axis::Seed, r#"["+1..4"]"#),
        (Axis::Bath, r#"["abc"]"#),
        (Axis::Bath, r#"["nan"]"#),
        (Axis::Gamma, r#"["inf"]"#),
        (Axis::Gamma, "[true]"),
        (Axis::Morse, r#"["1..x"]"#),
        (Axis::Morse, r#"["5..2"]"#),
        (Axis::Spark, r#"["on"]"#),
        (Axis::Spark, "[-1]"),
        (Axis::Photon, r#"["12kJ"]"#),
        (Axis::Frames, "[1.5]"),
        (Axis::Frames, r#"["ten"]"#),
        (Axis::Frames, "300"),
    ])
}

fn defect() -> impl Strategy<Value = Defect> {
    prop_oneof![
        "[a-z]{1,8}".prop_filter("not an axis", |s| Axis::from_name(s).is_none())
            .prop_map(Defect::UnknownAxis),
        bad_value().prop_map(|(a, t)| Defect::BadValue(a, t)),
        prop_oneof![
            Just(AxisValues::Frames(vec![0])),
            Just(AxisValues::Morse(vec![0.0])),
            Just(AxisValues::Photon(vec![-2.5])),
            Just(AxisValues::Bath(vec![-1.0])),
            Just(AxisValues::Gamma(vec![-0.01])),
        ].prop_map(Defect::OutOfRange),
        Just(Defect::UnknownScene),
        Just(Defect::UnknownPreset),
        prop::sample::select(Axis::ALL.to_vec()).prop_map(Defect::Repeated),
        prop::sample::select(vec![Axis::Scene, Axis::Frames]).prop_map(Defect::Missing),
        Just(Defect::PhotonWithSparkOff),
    ]
}

fn remove_axis(b: &mut MatrixBlock, axis: Axis) {
    b.axes.retain(|v| v.axis() != axis);
}

/// Apply `d` to block `bi`; returns the JSON text and the axis name the error
/// must carry.
fn inject(mut spec: MatrixSpec, bi: usize, d: &Defect) -> (String, String) {
    let id = spec.blocks[bi].id.clone();
    let b = &mut spec.blocks[bi];
    // Raw JSON `"<axis>":<array>` inserted at the start of the block's axes.
    let mut raw: Option<String> = None;
    let axis = match d {
        Defect::UnknownAxis(name) => {
            raw = Some(format!("\"{name}\":[1]"));
            name.clone()
        }
        Defect::BadValue(a, text) => {
            remove_axis(b, *a);
            raw = Some(format!("\"{}\":{text}", a.name()));
            a.name().to_string()
        }
        Defect::OutOfRange(v) => {
            remove_axis(b, v.axis());
            b.axes.push(v.clone());
            v.axis().name().to_string()
        }
        Defect::UnknownScene => {
            remove_axis(b, Axis::Scene);
            b.axes.insert(0, AxisValues::Scene(vec![SCENES[0].into(), "no_such_scene".into()]));
            "scene".into()
        }
        Defect::UnknownPreset => {
            remove_axis(b, Axis::Preset);
            b.axes.push(AxisValues::Preset(vec!["baseline".into(), "no-such-preset".into()]));
            "preset".into()
        }
        Defect::Repeated(a) => {
            let v = match b.get(*a) {
                Some(v) => v.clone(),
                None => {
                    // Not in the block: add it twice (spark without `off`
                    // so a photon axis stays valid).
                    let v = match a {
                        Axis::Preset => AxisValues::Preset(vec!["baseline".into()]),
                        Axis::Seed => AxisValues::Seed(vec![SeedVal::Offset(1)]),
                        Axis::Bath => AxisValues::Bath(vec![300.0]),
                        Axis::Gamma => AxisValues::Gamma(vec![0.1]),
                        Axis::Morse => AxisValues::Morse(vec![1.5]),
                        Axis::Spark => AxisValues::Spark(vec![SparkVal::At(10)]),
                        Axis::Photon => AxisValues::Photon(vec![500.0]),
                        Axis::Scene | Axis::Frames => unreachable!("always present"),
                    };
                    b.axes.push(v.clone());
                    v
                }
            };
            b.axes.push(v);
            a.name().to_string()
        }
        Defect::Missing(a) => {
            remove_axis(b, *a);
            a.name().to_string()
        }
        Defect::PhotonWithSparkOff => {
            remove_axis(b, Axis::Spark);
            if b.get(Axis::Photon).is_none() { b.axes.push(AxisValues::Photon(vec![450.0])); }
            b.axes.push(AxisValues::Spark(vec![SparkVal::At(5), SparkVal::Off]));
            "photon".into()
        }
    };
    let mut json = spec.to_json();
    if let Some(entry) = raw {
        let key = format!("{{\"id\":\"{id}\",\"axes\":{{");
        let at = json.find(&key).expect("block key present") + key.len();
        let sep = if json[at..].starts_with('}') { "" } else { "," };
        json.insert_str(at, &format!("{entry}{sep}"));
    }
    (json, axis)
}

// ── Properties ────────────────────────────────────────────────────────────────

proptest! {
    #![proptest_config(ProptestConfig::with_cases(512))]

    /// Req 22.4, 22.22: printing a valid spec as JSON and parsing it gives an
    /// equal spec, and the printed text is stable.
    #[test]
    fn json_round_trip(spec in valid_spec()) {
        let c = cat();
        prop_assert_eq!(validate(&spec, &c), Ok(()));
        let text = spec.to_json();
        let back = MatrixSpec::from_json(&text);
        prop_assert_eq!(back.as_ref(), Ok(&spec), "json: {}", text);
        prop_assert_eq!(back.unwrap().to_json(), text);
    }

    /// Req 22.2, 22.3: a printed axis argument parses back to the same list.
    #[test]
    fn axis_arg_round_trip(v in printable_values()) {
        let arg = v.to_arg();
        prop_assert_eq!(parse_axis_arg(&arg), Ok(v), "arg: {}", arg);
    }

    /// Req 22.3: `a..b` and `+a..+b` are inclusive integer ranges, and may be
    /// mixed with single values in a comma list.
    #[test]
    fn ranges_expand_inclusively(a in 0u64..1_000_000, n in 0u64..50, k in 0u64..1_000) {
        let b = a + n;
        let ints: Vec<u64> = (a..=b).collect();
        prop_assert_eq!(parse_axis_arg(&format!("frames={a}..{b},{k}")),
            Ok(AxisValues::Frames(ints.iter().copied().chain([k]).collect())));
        prop_assert_eq!(parse_axis_arg(&format!("seed=+{a}..+{b}")),
            Ok(AxisValues::Seed(ints.iter().map(|&x| SeedVal::Offset(x)).collect())));
        prop_assert_eq!(parse_axis_arg(&format!("seed={a}..{b}")),
            Ok(AxisValues::Seed(ints.iter().map(|&x| SeedVal::Abs(x)).collect())));
        prop_assert_eq!(parse_axis_arg(&format!("spark=off,{a}..{b}")),
            Ok(AxisValues::Spark([SparkVal::Off].into_iter()
                .chain(ints.iter().map(|&x| SparkVal::At(x))).collect())));
        prop_assert_eq!(parse_axis_arg(&format!("bath={a}..{b}")),
            Ok(AxisValues::Bath(ints.iter().map(|&x| x as f64).collect())));
    }

    /// Req 22.6: one injected defect is rejected, and the error names the
    /// defective axis (and its block when the defect is inside one).
    #[test]
    fn injected_defect_names_axis(
        (spec, bi) in valid_spec().prop_flat_map(|s| { let n = s.blocks.len(); (Just(s), 0..n) }),
        d in defect(),
    ) {
        let c = cat();
        let id = spec.blocks[bi].id.clone();
        let (json, axis) = inject(spec, bi, &d);
        let res = MatrixSpec::from_json(&json).and_then(|s| validate(&s, &c));
        let err = match res {
            Err(e) => e,
            Ok(()) => return Err(TestCaseError::fail(format!("{d:?} accepted: {json}"))),
        };
        prop_assert_eq!(err.axis.as_deref(), Some(axis.as_str()), "{:?}: {}", d, err);
        prop_assert_eq!(err.block.as_deref(), Some(id.as_str()), "{:?}: {}", d, err);
        let msg = err.to_string();
        prop_assert!(msg.contains(&format!("axis '{axis}'")), "{}", msg);
        prop_assert!(msg.contains("valid: ") && !err.valid.is_empty(), "{}", msg);
    }

    /// Req 22.6 for `--matrix` arguments: unknown axis names and unparseable
    /// values are rejected by `parse_axis_arg` and named.
    #[test]
    fn bad_axis_arg_names_axis(
        name in "[a-z]{1,8}".prop_filter("not an axis", |s| Axis::from_name(s).is_none()),
        (axis, tok) in prop::sample::select(vec![
            (Axis::Scene, ""), (Axis::Preset, "baseline,"), (Axis::Seed, "-3"),
            (Axis::Seed, "1.5"), (Axis::Seed, "+x"), (Axis::Seed, "+1..4"),
            (Axis::Bath, "abc"), (Axis::Bath, "nan"), (Axis::Gamma, "inf"),
            (Axis::Morse, "1..x"), (Axis::Morse, "5..2"), (Axis::Spark, "on"),
            (Axis::Spark, "-1"), (Axis::Photon, "12kJ"), (Axis::Frames, "1.5"),
            (Axis::Frames, "ten"), (Axis::Frames, "+3"),
        ]),
    ) {
        let e = parse_axis_arg(&format!("{name}=1")).unwrap_err();
        prop_assert_eq!(e.axis.as_deref(), Some(name.as_str()));
        let arg = format!("{}={tok}", axis.name());
        let e = parse_axis_arg(&arg).unwrap_err();
        prop_assert_eq!(e.axis.as_deref(), Some(axis.name()), "{}", arg);
        let e = MatrixSpec::from_args("m", &["scene=knallgas", arg.as_str()]).unwrap_err();
        prop_assert_eq!(e.axis.as_deref(), Some(axis.name()));
        prop_assert_eq!(e.block.as_deref(), Some(CLI_BLOCK_ID));
    }
}

// ── Examples ──────────────────────────────────────────────────────────────────

#[test]
fn design_example_file_parses_and_validates() {
    let text = r#"{ "name": "targets",
      "blocks": [
        { "id": "T12", "axes": { "scene": ["knallgas"], "frames": [1500], "bath": [450] },
          "output": ["events"] },
        { "id": "seed-knallgas-T2", "axes": { "scene": ["knallgas"], "frames": [3000],
          "seed": ["+0..+5"], "spark": [10] }, "output": ["reaction"], "detail": ["output"] },
        { "id": "T16", "axes": { "scene": ["water_cluster"], "frames": [600], "bath": [298] },
          "obs_window": [200, 600] } ] }"#;
    let s = MatrixSpec::from_json(text).unwrap();
    validate(&s, &cat()).unwrap();
    assert_eq!(s.blocks.iter().map(|b| b.id.as_str()).collect::<Vec<_>>(),
               ["T12", "seed-knallgas-T2", "T16"]);
    assert_eq!(s.blocks[1].get(Axis::Seed),
               Some(&AxisValues::Seed((0..=5).map(SeedVal::Offset).collect())));
    assert_eq!(s.blocks[2].obs_window, Some((200, 600)));
    assert_eq!(MatrixSpec::from_json(&s.to_json()).unwrap(), s);
}

#[test]
fn kernel_catalog_validates_real_scene_and_preset() {
    let c = Catalog::kernel();
    let s = MatrixSpec::from_args("m", &["scene=knallgas", "preset=baseline", "frames=10",
                                         "seed=+0..+2", "spark=off,10"]).unwrap();
    validate(&s, &c).unwrap();
    let e = validate(&MatrixSpec::from_args("m", &["scene=nope", "frames=1"]).unwrap(), &c).unwrap_err();
    assert_eq!(e.axis.as_deref(), Some("scene"));
    assert!(e.to_string().contains("knallgas"), "valid scene ids listed: {e}");
}
#[test]
fn traj_detail_item_parses_and_validates() {
    assert_eq!(parse_traj_item("traj:1"), Some(Ok(1)));
    assert_eq!(parse_traj_item("traj:250"), Some(Ok(250)));
    assert_eq!(parse_traj_item("atoms"), None);
    for bad in ["traj", "traj:", "traj:0", "traj:-1", "traj:x", "traj:1.5"] {
        assert!(matches!(parse_traj_item(bad), Some(Err(_))), "{bad}");
    }
    let d = |items: &[&str]| items.iter().map(|s| s.to_string()).collect::<Vec<_>>();
    assert_eq!(traj_stride(&d(&["output", "traj:7"])), Some(7));
    assert_eq!(traj_stride(&d(&["output"])), None);
    let block = |detail: &str| format!(
        r#"{{"blocks":[{{"id":"w","axes":{{"scene":["knallgas"],"frames":[20]}},"detail":{detail}}}]}}"#);
    let ok = MatrixSpec::from_json(&block(r#"["atoms","traj:5"]"#)).unwrap();
    validate(&ok, &cat()).unwrap();
    assert_eq!(MatrixSpec::from_json(&ok.to_json()).unwrap(), ok);
    for bad in [r#"["traj:0"]"#, r#"["traj"]"#, r#"["traj:2","traj:3"]"#, r#"["trajectory"]"#] {
        let e = validate(&MatrixSpec::from_json(&block(bad)).unwrap(), &cat()).unwrap_err();
        assert_eq!((e.field.as_deref(), e.block.as_deref()), (Some("detail"), Some("w")), "{bad}: {e}");
    }
    let e = validate(&MatrixSpec::from_json(&block(r#"["nope"]"#)).unwrap(), &cat()).unwrap_err();
    assert!(e.to_string().contains("traj:<stride>"), "{e}");
}
