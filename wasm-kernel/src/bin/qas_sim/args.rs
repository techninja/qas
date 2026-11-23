//! Command-line flag parsing for `qas_sim`.
//!
//! Positionals: `<scene-id|scene.json> <frames>`. Flags may appear anywhere.
//! Unknown `--` flags are ignored, as before the split.

use wasm_kernel::physics::{config_names, find_config, unknown_config_msg, KernelConfig, DEFAULT_CONFIG};

/// Parsed command line.
#[derive(Debug, Default, Clone, PartialEq)]
pub struct Args {
    pub scene:        Option<String>,
    pub frames:       Option<u64>,
    pub sweep:        bool,
    pub sweep_spark:  bool,
    pub sweep_morse:  bool,
    pub sweep_photon: bool,
    pub csv:          bool,
    pub spark:        bool,
    pub atoms:        bool,
    pub bo:           bool,
    pub reaction:     bool,
    pub bonds:        bool,
    /// `--molecules`: print `  molecules  <formula>:<count> ...` to stderr after the run.
    pub molecules:    bool,
    /// `--events`: one `EV\tframe\ti\tj\tFORMED|BROKEN` stderr line per bond event.
    pub events:       bool,
    /// `--trans`: one `TR\tframe\ti\tj\tbo` stderr line per Transition_Pair.
    pub trans:        bool,
    /// `--obs`: append `T_K P_bar ke_kj pe_kj etot_kj n_trans` to every frame row.
    pub obs:          bool,
    /// `--bath <K>`: override bath_temp after scene load (ignored if unparsable).
    pub bath:         Option<f64>,
    /// `--seed <u64>`: override the scene layout seed.
    pub seed:         Option<u64>,
    /// `--dump-init`: print the frame-0 state as JSON and exit.
    pub dump_init:    bool,
    /// `--list-scenes`: print the Scene_Catalog ids as JSON and exit.
    pub list_scenes:  bool,
    /// `--config <name>`: KernelConfig_Preset name, validated against `PRESETS`.
    pub config:       Option<String>,
    /// `--align`: enable Plane_Alignment (off by default, Req 15.6).
    pub align:        bool,
    /// `--gamma <f>`: override γ (fs⁻¹, ≥ 0) after scene load.
    pub gamma:        Option<f64>,
    /// `--morse <f>`: override the Morse scale (> 0) after scene load.
    pub morse:        Option<f64>,
    /// `--spark-at <frame>`: fire the scene ignition after this many frames
    /// of the run (implies `--spark`).
    pub spark_at:     Option<u64>,
    /// `--photon <kJ/mol>`: ignition uses photolysis with this energy (> 0).
    pub photon:       Option<f64>,
    /// `--state-hash`: write `HASH\t<16 hex>` to stderr after the run.
    pub state_hash:   bool,
    /// `--no-timing`: record no wall-clock frame times.
    pub no_timing:    bool,
    /// `--bench`: print only `bench mean_ms=… p95_ms=…` to stdout.
    pub bench:        bool,
    /// `--matrix <axis>=<values> [<axis>=<values> ...]`, repeatable.
    pub matrix:       Vec<String>,
    /// `--matrix-file <path>`: JSON Matrix_Spec.
    pub matrix_file:  Option<String>,
    /// `--matrix-out <prefix>`: write `<prefix>.csv` and `<prefix>.jsonl`.
    pub matrix_out:   Option<String>,
    /// `--max-cells <n>`: Cell_Cap override.
    pub max_cells:    Option<u64>,
    /// `--dry-run`: list the Matrix_Cells and exit.
    pub dry_run:      bool,
    /// `--threads <n>`: worker threads for a Matrix_Sweep (n >= 1).
    pub threads:      Option<usize>,
    /// `--detail <list>`: detail items for the `cli` block.
    pub detail:       Vec<String>,
    /// `--pair-profile A,B`: print the two-atom pair energy curve of the
    /// active `--config` and exit (no scene or frames needed).
    pub pair_profile: Option<String>,
}

/// Why parsing stopped.
#[derive(Debug, Clone, PartialEq)]
pub enum ArgError {
    /// Scene or frame count missing: print usage.
    Usage,
    /// A specific error message.
    Msg(String),
}

impl Args {
    /// Column separator for tabular output.
    pub fn sep(&self) -> &'static str { if self.csv { "," } else { "\t" } }

    /// The selected KernelConfig_Preset (`baseline` when `--config` is absent).
    pub fn kernel_config(&self) -> &'static KernelConfig {
        self.config.as_deref().and_then(find_config).unwrap_or(DEFAULT_CONFIG)
    }

    /// True when any Legacy_Sweep flag is set.
    pub fn any_sweep(&self) -> bool {
        self.sweep || self.sweep_spark || self.sweep_morse || self.sweep_photon
    }

    /// The Legacy_Sweeps options given, as written on the command line.
    pub fn sweep_flags(&self) -> Vec<&'static str> {
        [(self.sweep, "--sweep"), (self.sweep_spark, "--sweep-spark"),
         (self.sweep_morse, "--sweep-morse"), (self.sweep_photon, "--sweep-photon")]
            .into_iter().filter(|(on, _)| *on).map(|(_, f)| f).collect()
    }

    /// True when a Matrix_Sweep was requested (`--matrix` or `--matrix-file`).
    pub fn is_matrix(&self) -> bool { !self.matrix.is_empty() || self.matrix_file.is_some() }

    /// The output flags set on the command line, as Matrix_Block output names.
    pub fn output_names(&self) -> Vec<String> {
        [(self.csv, "csv"), (self.atoms, "atoms"), (self.bo, "bo"), (self.reaction, "reaction"),
         (self.bonds, "bonds"), (self.molecules, "molecules"), (self.events, "events"), (self.trans, "trans"),
         (self.state_hash, "state_hash"), (self.obs, "obs")]
            .into_iter().filter(|(on, _)| *on).map(|(_, n)| n.to_string()).collect()
    }
}

fn value_of<'a>(it: &mut impl Iterator<Item = &'a str>, flag: &str) -> Result<&'a str, ArgError> {
    it.next().ok_or_else(|| ArgError::Msg(format!("{flag} requires a value")))
}

fn int_flag<'a, T: std::str::FromStr + PartialOrd + Default>(
    it: &mut impl Iterator<Item = &'a str>, flag: &str, min: T) -> Result<T, ArgError> {
    let v = value_of(it, flag)?;
    match v.parse::<T>() {
        Ok(n) if n >= min => Ok(n),
        _ => Err(ArgError::Msg(format!("{flag} must be an integer >= 1, got '{v}'"))),
    }
}

/// Parse the value after `flag` as a finite f64 accepted by `ok`.
fn float_flag<'a>(it: &mut impl Iterator<Item = &'a str>, flag: &str, what: &str,
                  ok: impl Fn(f64) -> bool) -> Result<f64, ArgError> {
    let v = it.next().ok_or_else(|| ArgError::Msg(format!("{flag} requires a value")))?;
    match v.parse::<f64>() {
        Ok(x) if x.is_finite() && ok(x) => Ok(x),
        _ => Err(ArgError::Msg(format!("{flag} must be {what}, got '{v}'"))),
    }
}

/// Parse arguments, excluding the program name.
pub fn parse<S: AsRef<str>>(argv: &[S]) -> Result<Args, ArgError> {
    let mut a = Args::default();
    let mut positionals: Vec<&str> = Vec::new();
    let mut it = argv.iter().map(|s| s.as_ref()).peekable();
    while let Some(tok) = it.next() {
        match tok {
            "--sweep"        => a.sweep = true,
            "--sweep-spark"  => a.sweep_spark = true,
            "--sweep-morse"  => a.sweep_morse = true,
            "--sweep-photon" => a.sweep_photon = true,
            "--csv"          => a.csv = true,
            "--spark"        => a.spark = true,
            "--atoms"        => a.atoms = true,
            "--bo"           => a.bo = true,
            "--reaction"     => a.reaction = true,
            "--bonds"        => a.bonds = true,
            "--molecules"    => a.molecules = true,
            "--events"       => a.events = true,
            "--trans"        => a.trans = true,
            "--obs"          => a.obs = true,
            "--align"        => a.align = true,
            "--dump-init"    => a.dump_init = true,
            "--list-scenes"  => a.list_scenes = true,
            "--state-hash"   => a.state_hash = true,
            "--no-timing"    => a.no_timing = true,
            "--bench"        => a.bench = true,
            "--dry-run"      => a.dry_run = true,
            "--matrix" => {
                a.matrix.push(value_of(&mut it, "--matrix")?.to_string());
                // Further `axis=values` tokens belong to the same option.
                while let Some(t) = it.next_if(|t| !t.starts_with("--") && t.contains('=')) {
                    a.matrix.push(t.to_string());
                }
            }
            "--matrix-file" => a.matrix_file = Some(value_of(&mut it, "--matrix-file")?.to_string()),
            "--matrix-out"  => a.matrix_out = Some(value_of(&mut it, "--matrix-out")?.to_string()),
            "--max-cells"   => a.max_cells = Some(int_flag(&mut it, "--max-cells", 1u64)?),
            "--threads"     => a.threads = Some(int_flag(&mut it, "--threads", 1usize)?),
            "--detail" => a.detail.extend(value_of(&mut it, "--detail")?.split(',')
                .map(|d| d.trim().to_string()).filter(|d| !d.is_empty())),
            "--gamma"  => a.gamma  = Some(float_flag(&mut it, "--gamma", "a finite number >= 0", |x| x >= 0.0)?),
            "--morse"  => a.morse  = Some(float_flag(&mut it, "--morse", "a finite number > 0", |x| x > 0.0)?),
            "--photon" => a.photon = Some(float_flag(&mut it, "--photon", "a finite number > 0", |x| x > 0.0)?),
            "--spark-at" => {
                let v = it.next().ok_or_else(|| ArgError::Msg("--spark-at requires a value".into()))?;
                a.spark_at = Some(v.parse().map_err(|_| {
                    ArgError::Msg(format!("--spark-at must be an unsigned 64-bit integer, got '{v}'"))
                })?);
                a.spark = true;
            }
            "--bath" => a.bath = it.next().and_then(|v| v.parse().ok()),
            "--seed" => {
                let v = it.next().ok_or_else(|| ArgError::Msg("--seed requires a value".into()))?;
                a.seed = Some(v.parse().map_err(|_| {
                    ArgError::Msg(format!("--seed must be an unsigned 64-bit integer, got '{v}'"))
                })?);
            }
            "--pair-profile" => a.pair_profile = Some(value_of(&mut it, "--pair-profile")?.to_string()),
            "--config" => {
                let v = it.next().ok_or_else(|| ArgError::Msg(format!(
                    "--config requires a value; valid configs: {}", config_names())))?;
                if find_config(v).is_none() { return Err(ArgError::Msg(unknown_config_msg(v))); }
                a.config = Some(v.to_string());
            }
            t if t.starts_with("--") => {}
            t => positionals.push(t),
        }
    }
    if a.list_scenes || a.pair_profile.is_some() { return Ok(a); }
    if a.is_matrix() {
        if !positionals.is_empty() {
            return Err(ArgError::Msg(format!(
                "matrix: unexpected argument '{}'; scene and frames are matrix axes", positionals[0])));
        }
        return Ok(a);
    }

    a.scene = positionals.first().map(|s| s.to_string());
    if a.scene.is_none() { return Err(ArgError::Usage); }
    match positionals.get(1) {
        Some(f) => {
            a.frames = Some(f.parse().map_err(|_| {
                ArgError::Msg("frames must be a positive integer".into())
            })?);
        }
        None if a.dump_init => {}
        None => return Err(ArgError::Usage),
    }
    Ok(a)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_positionals_and_flags() {
        let a = parse(&["knallgas", "3000", "--spark", "--reaction", "--bath", "350"]).unwrap();
        assert_eq!(a.scene.as_deref(), Some("knallgas"));
        assert_eq!(a.frames, Some(3000));
        assert!(a.spark && a.reaction && !a.bonds && !a.molecules);
        let m = parse(&["knallgas", "10", "--molecules"]).unwrap();
        assert!(m.molecules);
        assert_eq!(m.output_names(), ["molecules"]);
        assert_eq!(a.bath, Some(350.0));
        assert_eq!(a.seed, None);
        assert_eq!(a.sep(), "\t");
    }

    #[test]
    fn seed_parses_and_rejects_bad_values() {
        assert_eq!(parse(&["knallgas", "10", "--seed", "18446744073709551615"]).unwrap().seed,
                   Some(u64::MAX));
        assert!(matches!(parse(&["knallgas", "10", "--seed", "-1"]), Err(ArgError::Msg(_))));
        assert!(matches!(parse(&["knallgas", "10", "--seed"]), Err(ArgError::Msg(_))));
    }

    #[test]
    fn align_is_off_unless_flag_given() {
        assert!(!parse(&["water_cluster", "10"]).unwrap().align);
        assert!(parse(&["water_cluster", "10", "--align"]).unwrap().align);
    }
    #[test]
    fn usage_when_positionals_missing() {
        assert_eq!(parse::<&str>(&[]), Err(ArgError::Usage));
        assert_eq!(parse(&["knallgas"]), Err(ArgError::Usage));
        assert!(matches!(parse(&["knallgas", "x"]), Err(ArgError::Msg(_))));
    }

    #[test]
    fn list_scenes_and_dump_init_need_fewer_positionals() {
        assert!(parse(&["--list-scenes"]).unwrap().list_scenes);
        let p = parse(&["--pair-profile", "H,O", "--config", "legacy-40a8639"]).unwrap();
        assert_eq!((p.pair_profile.as_deref(), p.config.as_deref()), (Some("H,O"), Some("legacy-40a8639")));
        assert!(matches!(parse(&["--pair-profile"]), Err(ArgError::Msg(_))));
        let a = parse(&["knallgas", "--dump-init", "--seed", "7"]).unwrap();
        assert!(a.dump_init);
        assert_eq!(a.frames, None);
        assert_eq!(a.seed, Some(7));
    }

    #[test]
    fn config_selects_preset_and_rejects_unknown_with_valid_list() {
        assert_eq!(parse(&["knallgas", "10"]).unwrap().kernel_config().name, "baseline");
        let a = parse(&["knallgas", "10", "--config", "legacy-40a8639"]).unwrap();
        assert_eq!(a.config.as_deref(), Some("legacy-40a8639"));
        assert_eq!(a.kernel_config().name, "legacy-40a8639");
        match parse(&["knallgas", "10", "--config", "bogus"]) {
            Err(ArgError::Msg(m)) => assert!(m.contains("bogus") && m.contains("baseline")
                                             && m.contains("legacy-40a8639"), "{m}"),
            other => panic!("expected Msg, got {other:?}"),
        }
        match parse(&["knallgas", "10", "--config"]) {
            Err(ArgError::Msg(m)) => assert!(m.contains("baseline"), "{m}"),
            other => panic!("expected Msg, got {other:?}"),
        }
    }

    #[test]
    fn single_run_parameter_flags() {
        let a = parse(&["knallgas", "50", "--morse", "1.5", "--spark-at", "12", "--photon", "300",
                        "--gamma", "0", "--state-hash", "--no-timing"]).unwrap();
        assert_eq!((a.morse, a.spark_at, a.photon, a.gamma), (Some(1.5), Some(12), Some(300.0), Some(0.0)));
        assert!(a.spark && a.state_hash && a.no_timing);
        let d = parse(&["knallgas", "50"]).unwrap();
        assert_eq!((d.morse, d.spark_at, d.photon, d.gamma), (None, None, None, None));
        assert!(!d.spark && !d.state_hash && !d.no_timing);
        for bad in [["--morse", "0"], ["--morse", "nan"], ["--photon", "-1"], ["--gamma", "-0.1"],
                    ["--spark-at", "x"], ["--gamma", "inf"]] {
            assert!(matches!(parse(&["knallgas", "5", bad[0], bad[1]]), Err(ArgError::Msg(_))), "{bad:?}");
        }
        assert!(matches!(parse(&["knallgas", "5", "--morse"]), Err(ArgError::Msg(_))));
    }

    #[test]
    fn matrix_options() {
        let a = parse(&["--matrix", "scene=knallgas", "seed=+0,+1", "--matrix", "frames=40",
                        "--matrix-out", "/tmp/x", "--max-cells", "3", "--dry-run", "--threads", "2",
                        "--detail", "output,atoms", "--bonds"]).unwrap();
        assert_eq!(a.matrix, ["scene=knallgas", "seed=+0,+1", "frames=40"]);
        assert_eq!((a.matrix_out.as_deref(), a.max_cells, a.threads), (Some("/tmp/x"), Some(3), Some(2)));
        assert!(a.dry_run && a.is_matrix() && a.scene.is_none());
        assert_eq!(a.detail, ["output", "atoms"]);
        assert_eq!(a.output_names(), ["bonds"]);
        assert!(parse(&["--matrix-file", "m.json"]).unwrap().is_matrix());
        assert!(matches!(parse(&["--matrix", "frames=1", "--threads", "0"]), Err(ArgError::Msg(_))));
        assert!(matches!(parse(&["--matrix", "frames=1", "--max-cells", "x"]), Err(ArgError::Msg(_))));
        assert!(matches!(parse(&["--matrix", "frames=1", "knallgas"]), Err(ArgError::Msg(_))));
        let s = parse(&["--matrix", "scene=knallgas", "--sweep", "--sweep-morse"]).unwrap();
        assert_eq!(s.sweep_flags(), ["--sweep", "--sweep-morse"]);
    }

    #[test]
    fn unknown_flags_ignored_and_bad_bath_ignored() {
        let a = parse(&["knallgas", "5", "--whatever", "--bath", "hot", "--csv"]).unwrap();
        assert_eq!(a.bath, None);
        assert!(a.csv);
        assert_eq!(a.sep(), ",");
    }
}
