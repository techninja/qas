//! Command-line flag parsing for `qas_sim`.
//!
//! Positionals: `<scene-id|scene.json> <frames>`. Flags may appear anywhere.
//! Unknown `--` flags are ignored, as before the split.

use wasm_kernel::physics::{config_names, find_config, unknown_config_msg, KernelConfig, LepsBlock, SpinOrbit, DEFAULT_CONFIG};
use wasm_kernel::physics::composition_api::Op;
use wasm_kernel::physics::particles::{Kind, Spawn};
use wasm_kernel::physics::beam::{self, Beam, Spectrum};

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
    /// `--comp`: after the run, one `COMP\tslot\tz\tn\tne\tnet\tflags` stderr
    /// line per active atom: its Snapshot v2 composition record, with the
    /// Subatomic_Layer on or off (subatomic-expansion task 1.15, parity).
    pub comp:         bool,
    /// `--ledger`: one `LG\tframe\t<18 columns>` stderr line per frame while
    /// the Subatomic_Layer is on: the energy ledger row (subatomic task 3.1).
    pub ledger:       bool,
    /// `--particles`: one `P\tframe\tid\tkind\tx\ty\tz\tke` stderr line per
    /// live Radiation_Particle after each frame while the Subatomic_Layer is
    /// on, and a `[particles]` summary line after the run (subatomic task 3.5).
    pub particles:    bool,
    /// `--trans`: one `TR\tframe\ti\tj\tbo` stderr line per Transition_Pair.
    pub trans:        bool,
    /// `--obs`: append `T_K P_bar ke_kj pe_kj etot_kj n_trans` to every frame row.
    pub obs:          bool,
    /// `--bath <K>`: override bath_temp after scene load (ignored if unparsable).
    pub bath:         Option<f64>,
    /// `--commands <file>`: JSON list of timestamped user commands (`commands.rs`).
    pub commands:     Option<String>,
    /// `--tickle <frame>:<slot>:<op>` (repeatable; subatomic-expansion
    /// Req 3.7): a Composition_API op (`+e -e +p -p +n -n`) on kernel slot
    /// `slot`, queued after `frame` frames like a Commands_File `tickle`.
    pub tickle:       Vec<(u64, usize, Op)>,
    /// `--particle <frame>:<kind>:<x>,<y>,<z>:<dx>,<dy>,<dz>:<keV>`
    /// (repeatable; subatomic task 3.5): spawn a Radiation_Particle after
    /// `frame` frames, like a Commands_File `particle` entry.
    pub particle:     Vec<(u64, Spawn)>,
    /// `--beam <frame>:<n|p>:<thermal|ambe|keV>:<x>,<y>,<z>:<dx>,<dy>,<dz>:<count>`
    /// (repeatable; subatomic task 3.32, Req 33.3): a burst of `count`
    /// neutrons or protons after `frame` frames, like a Commands_File
    /// `emitNucleon` entry (a number is a mono energy in keV; a zero
    /// direction is isotropic).
    pub beam:         Vec<(u64, Beam)>,
    /// `--scene-beam <frame>:<on|off>` (repeatable; subatomic task 15.5,
    /// Req 52.2): the Scene_Beam_Switch after `frame` frames, like a
    /// Commands_File `sceneBeam` entry (after every other entry of that frame).
    pub scene_beam:   Vec<(u64, bool)>,
    /// `--seed <u64>`: override the scene layout seed.
    pub seed:         Option<u64>,
    /// `--dump-init`: print the frame-0 state as JSON and exit.
    pub dump_init:    bool,
    /// `--list-scenes`: print the Scene_Catalog ids as JSON and exit.
    pub list_scenes:  bool,
    /// `--list-configs`: print the KernelConfig_Preset names as JSON.
    pub list_configs: bool,
    /// `--config <name>`: KernelConfig_Preset name, validated against `PRESETS`.
    pub config:       Option<String>,
    /// `--align`: enable Plane_Alignment (off by default, Req 15.6).
    pub align:        bool,
    /// `--subatomic`: turn the Subatomic_Layer on after scene load
    /// (subatomic-expansion D1); without it the scene's and preset's flags decide.
    pub subatomic:    bool,
    /// `--decay-scale <s>`: the Decay_Clock factor (finite, ≥ 0; 0 turns
    /// decays off) after scene load (subatomic-expansion task 3.2, Req 8.9,
    /// 9.1). Without it every load starts at 1, real half-lives. With it the
    /// run also prints a `[decay]` summary line.
    pub decay_scale:  Option<f64>,
    /// `--decay-scale <frame>:<s>` (repeatable; subatomic task 3.23): the
    /// Decay_Clock factor set after `frame` frames, like a Commands_File
    /// `decayScale` entry (after the file's, `--tickle`, `--particle` and
    /// `--beam` entries of that frame). It also prints the `[decay]` line.
    pub decay_at:     Vec<(u64, f64)>,
    /// `--cross-section-scale <k>`: the Cross_Section_Scale (finite, ≥ 0; 0
    /// turns capture off) after scene load (subatomic task 3.23, Req 31.4).
    /// Without it every load starts at 1, the tabulated cross sections. With
    /// it the run also prints a `[capture]` summary line.
    pub xs_scale:     Option<f64>,
    /// `--range-scale <r>`: the Range_Scale (finite, ≥ 0; 0 turns the
    /// charged particles' slowing and scattering off) after scene load
    /// (subatomic task 3.27, Req 34.2). Without it every load starts at
    /// 7.25·10⁷. With `--tracks` the `[tracks]` line shows it.
    pub range_scale:  Option<f64>,
    /// `--tracks`: per-frame `TV` (track vertex) and `PR` (Photon_Ray)
    /// stderr lines and a `[tracks]` summary (subatomic task 3.27).
    pub tracks:       bool,
    /// `--births`: per-frame `PB` (Particle_Birth) stderr lines and the
    /// `births=… birth_overflow=…` fields of the `[tracks]` summary
    /// (subatomic task 13.1).
    pub births:       bool,
    /// `--photolysis`: per-frame `PH` (Photolysis_Record hit) stderr lines
    /// and a `[photolysis]` summary, with the layer on or off (subatomic
    /// task 15.8).
    pub photolysis:   bool,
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
    /// `--bench`: print only `bench mean_ms=… p95_ms=…` and the
    /// `bench_phases …` line (`bench.rs`) to stdout.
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
    /// `--path-profile <reaction>`: print the reaction-path energy profile of
    /// the active `--config` and exit (no scene or frames needed).
    pub path_profile: Option<String>,
    /// `--sato-o k0,kang,cos`: diagnostics only. With `--path-profile`,
    /// replaces `KernelConfig.sato_o` of the active `--config` (Sato sweeps,
    /// task 3.3). Other modes ignore it.
    pub sato_o:       Option<(f64, f64, f64)>,
    /// `--so-quench-bo q`: diagnostics only. With `--path-profile` and a
    /// preset with the spin–orbit term, replaces its Quench_Bond_Order
    /// (task 3.18 sweep). Other modes and presets ignore it.
    pub so_quench_bo: Option<f64>,
    /// `--leps-scale λ`: diagnostics only. With `--path-profile` and a
    /// `leps-smooth` preset, replaces its LEPS scale `KernelConfig.leps_smooth`
    /// (task 5.30 sweep). Other modes and presets ignore it.
    pub leps_scale:   Option<f64>,
    /// `--leps-block <mode>`: diagnostics only (task 5.35). Replaces the old
    /// 3D-LEPS block of the active `--config` by a `LepsBlock::Diag` split
    /// (`off`, `grad`, `nc`, `nc-ab`, `nc-bc`, `all`) in every mode.
    pub leps_block:   Option<String>,
    /// `--leps-cons A-B-C=K,...`: diagnostics only (task 5.35 sweep). Replaces
    /// the old 3D-LEPS block of the active `--config` by the `leps-cons` term
    /// with this K table (kJ/mol, element symbols) in every mode.
    pub leps_cons:    Option<String>,
    /// `--relax`: FIRE-relax the scene at 0 K under the active `--config`,
    /// print the geometry, charges, dipoles, and E_tot (`relax.rs`) and exit
    /// (no frames needed).
    pub relax:        bool,
    /// `--box-scale <s>`: with `--relax`, multiply the box and every atom
    /// coordinate by s (> 0) after scene load (`set_volume_scale(s, s, s)`),
    /// so a box-scale scan gives E(V) at fixed fractional coordinates
    /// (T43 lattice constant). Other modes ignore it.
    pub box_scale:    Option<f64>,
    /// `--relax-steps <n>`: with `--relax`, the FIRE step cap (default
    /// `relax::MAX_STEPS`). Other modes ignore it.
    pub relax_steps:  Option<usize>,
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
        let base = self.config.as_deref().and_then(resolve_config).unwrap_or(DEFAULT_CONFIG);
        let base = match self.leps_cons.as_deref().and_then(leps_cons_table) {
            Some(t) => {
                let name: &'static str = Box::leak(format!("{}+leps-cons={}", base.name, self.leps_cons.as_deref().unwrap_or("")).into_boxed_str());
                let table: &'static [(usize, usize, usize, f64)] = Box::leak(t.into_boxed_slice());
                return Box::leak(Box::new(KernelConfig { name, leps_block: LepsBlock::Cons { table }, ..*base }));
            }
            None => base,
        };
        match self.leps_block.as_deref().and_then(leps_block_mode) {
            Some(m) => {
                let name: &'static str = Box::leak(format!("{}+leps-block={}", base.name, self.leps_block.as_deref().unwrap_or("")).into_boxed_str());
                Box::leak(Box::new(KernelConfig { name, leps_block: m, ..*base }))
            }
            None => base,
        }
    }

    /// The config for `--path-profile`: `kernel_config()` with `--sato-o`
    /// applied, named `<preset>+sato-o=<k0>,<kang>,<cos>` when given.
    pub fn path_config(&self) -> &'static KernelConfig {
        let base = self.kernel_config();
        let base = match self.sato_o {
            None => base,
            Some(s) => {
                let name: &'static str = Box::leak(format!("{}+sato-o={},{},{}", base.name, s.0, s.1, s.2).into_boxed_str());
                Box::leak(Box::new(KernelConfig { name, sato_o: s, ..*base }))
            }
        };
        let base = match (self.so_quench_bo, base.spin_orbit) {
            (Some(q), SpinOrbit::Quench { plateau_bo, .. }) => {
                let name: &'static str = Box::leak(format!("{}+so-quench-bo={q}", base.name).into_boxed_str());
                Box::leak(Box::new(KernelConfig { name, spin_orbit: SpinOrbit::Quench { plateau_bo, quench_bo: q }, ..*base }))
            }
            _ => base,
        };
        match self.leps_scale {
            Some(l) if base.leps_smooth > 0.0 => {
                let name: &'static str = Box::leak(format!("{}+leps-scale={l}", base.name).into_boxed_str());
                Box::leak(Box::new(KernelConfig { name, leps_smooth: l, ..*base }))
            }
            _ => base,
        }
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

/// Split a diagnostic preset name `<preset>+leps-block=<mode>` (task 5.40)
/// into the registered preset and the `--leps-block` mode. Pure; `None` for
/// any other name.
pub fn split_diag_preset(name: &str) -> Option<(&'static KernelConfig, LepsBlock)> {
    let (base, mode) = crate::matrix::spec::split_diag_name(name)?;
    Some((find_config(base)?, leps_block_mode(mode)?))
}

/// True when `name` is a registered preset or a diagnostic
/// `<preset>+leps-block=<mode>` name.
pub fn is_config_name(name: &str) -> bool {
    find_config(name).is_some() || split_diag_preset(name).is_some()
}

/// The KernelConfig of a registered preset name, or of a diagnostic
/// `<preset>+leps-block=<mode>` name (the same config `--config <preset>
/// --leps-block <mode>` builds). Lets the Validation_Suite run every test,
/// Matrix_Sweep cells included, under the task 5.35 `--leps-block`
/// diagnostics (task 5.40). Diagnostics only: no new KernelConfig_Preset.
pub fn resolve_config(name: &str) -> Option<&'static KernelConfig> {
    if let Some(c) = find_config(name) { return Some(c); }
    let (base, m) = split_diag_preset(name)?;
    let name: &'static str = Box::leak(name.to_string().into_boxed_str());
    Some(Box::leak(Box::new(KernelConfig { name, leps_block: m, ..*base })))
}

/// `--leps-block` mode names (task 5.35 diagnosis of the old 3D-LEPS block).
pub fn leps_block_mode(v: &str) -> Option<LepsBlock> {
    let d = |grad, nc_ab, nc_bc| Some(LepsBlock::Diag { grad, nc_ab, nc_bc });
    match v {
        "off"   => d(false, false, false),
        "grad"  => d(true, false, false),
        "nc"    => d(false, true, true),
        "nc-ab" => d(false, true, false),
        "nc-bc" => d(false, false, true),
        "all"   => d(true, true, true),
        _ => None,
    }
}

/// `--leps-cons` table: `A-B-C=K` entries (element symbols, K in kJ/mol).
pub fn leps_cons_table(v: &str) -> Option<Vec<(usize, usize, usize, f64)>> {
    let el = |s: &str| wasm_kernel::layout::EL_SYMS.iter().position(|&e| e == s);
    v.split(',').map(|item| {
        let (tri, k) = item.split_once('=')?;
        let k: f64 = k.trim().parse().ok().filter(|k: &f64| k.is_finite())?;
        let e: Vec<_> = tri.trim().split('-').map(el).collect::<Option<_>>()?;
        if e.len() != 3 { return None; }
        Some((e[0], e[1], e[2], k))
    }).collect()
}

/// `<frame>:<slot>:<op>` of `--tickle`: unsigned frame and slot, op `+e`,
/// `-e`, `+p`, `-p`, `+n` or `-n`.
pub fn parse_tickle(v: &str) -> Option<(u64, usize, Op)> {
    let mut parts = v.splitn(3, ':');
    let frame = parts.next()?.parse().ok()?;
    let slot = parts.next()?.parse().ok()?;
    Some((frame, slot, Op::parse(parts.next()?)?))
}

/// `<frame>:<kind>:<x>,<y>,<z>:<dx>,<dy>,<dz>:<keV>` of `--particle`: an
/// unsigned frame, a kind name (`photon`, `electron`, `positron`, `alpha`,
/// `neutron`, `proton`) and finite numbers. The kernel decides the rest (a
/// zero direction, an energy ≤ 0, the layer off, a full buffer).
pub fn parse_particle(v: &str) -> Option<(u64, Spawn)> {
    let mut parts = v.splitn(5, ':');
    let frame = parts.next()?.parse().ok()?;
    let kind = Kind::parse(parts.next()?)?;
    let num = |s: &str| s.parse::<f64>().ok().filter(|x| x.is_finite());
    let vec3 = |s: &str| -> Option<[f64; 3]> {
        let v: Vec<f64> = s.split(',').map(num).collect::<Option<_>>()?;
        <[f64; 3]>::try_from(v).ok()
    };
    let (pos, dir, ke_kev) = (vec3(parts.next()?)?, vec3(parts.next()?)?, num(parts.next()?)?);
    Some((frame, Spawn { kind, pos, dir, ke_kev }))
}

/// `<frame>:<kind>:<spectrum|keV>:<x>,<y>,<z>:<dx>,<dy>,<dz>:<count>` of
/// `--beam` (task 3.32): an unsigned frame, `n`, `p` or a kind name,
/// `thermal`, `ambe` or a finite number (a mono energy in keV), finite
/// numbers and an unsigned 32-bit count. The kernel refuses a kind other
/// than a nucleon and a mono energy ≤ 0.
pub fn parse_beam(v: &str) -> Option<(u64, Beam)> {
    let p: Vec<&str> = v.split(':').collect();
    let [frame, kind, spec, pos, dir, count] = p.as_slice() else { return None };
    let num = |s: &str| s.parse::<f64>().ok().filter(|x| x.is_finite());
    let vec3 = |s: &str| -> Option<[f64; 3]> {
        <[f64; 3]>::try_from(s.split(',').map(num).collect::<Option<Vec<f64>>>()?).ok()
    };
    let (spectrum, ke_kev) = match Spectrum::parse(spec) {
        Some(s) => (s, 0.0),
        None => (Spectrum::Mono, num(spec)?),
    };
    Some((frame.parse().ok()?, Beam { kind: beam::parse_kind(kind)?, pos: vec3(pos)?, dir: vec3(dir)?,
                                       spectrum, ke_kev, count: count.parse().ok()? }))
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
            "--comp"         => a.comp = true,
            "--ledger"       => a.ledger = true,
            "--particles"    => a.particles = true,
            "--tracks"       => a.tracks = true,
            "--births"       => a.births = true,
            "--photolysis"   => a.photolysis = true,
            "--trans"        => a.trans = true,
            "--obs"          => a.obs = true,
            "--align"        => a.align = true,
            "--subatomic"    => a.subatomic = true,
            "--dump-init"    => a.dump_init = true,
            "--list-scenes"  => a.list_scenes = true,
            "--list-configs" => a.list_configs = true,
            "--state-hash"   => a.state_hash = true,
            "--no-timing"    => a.no_timing = true,
            "--bench"        => a.bench = true,
            "--dry-run"      => a.dry_run = true,
            "--relax"        => a.relax = true,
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
            "--relax-steps" => a.relax_steps = Some(int_flag(&mut it, "--relax-steps", 1usize)?),
            "--detail" => a.detail.extend(value_of(&mut it, "--detail")?.split(',')
                .map(|d| d.trim().to_string()).filter(|d| !d.is_empty())),
            "--gamma"  => a.gamma  = Some(float_flag(&mut it, "--gamma", "a finite number >= 0", |x| x >= 0.0)?),
            "--decay-scale" => {
                let v = value_of(&mut it, "--decay-scale")?;
                let bad = || ArgError::Msg(format!(
                    "--decay-scale must be a finite number >= 0 or <frame>:<finite number >= 0>, got '{v}'"));
                let num = |s: &str| s.parse::<f64>().ok().filter(|x| x.is_finite() && *x >= 0.0);
                match v.split_once(':') {
                    Some((f, s)) => a.decay_at.push((f.parse().map_err(|_| bad())?, num(s).ok_or_else(bad)?)),
                    None => a.decay_scale = Some(num(v).ok_or_else(bad)?),
                }
            }
            "--cross-section-scale" => a.xs_scale = Some(float_flag(&mut it, "--cross-section-scale",
                                                                    "a finite number >= 0", |x| x >= 0.0)?),
            "--range-scale" => a.range_scale = Some(float_flag(&mut it, "--range-scale", "a finite number >= 0",
                                                               |x| x >= 0.0)?),
            "--morse"  => a.morse  = Some(float_flag(&mut it, "--morse", "a finite number > 0", |x| x > 0.0)?),
            "--photon" => a.photon = Some(float_flag(&mut it, "--photon", "a finite number > 0", |x| x > 0.0)?),
            "--box-scale" => a.box_scale = Some(float_flag(&mut it, "--box-scale", "a finite number > 0", |x| x > 0.0)?),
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
            "--commands" => a.commands = Some(value_of(&mut it, "--commands")?.to_string()),
            "--tickle" => {
                let v = value_of(&mut it, "--tickle")?;
                a.tickle.push(parse_tickle(v).ok_or_else(|| ArgError::Msg(format!(
                    "--tickle must be <frame>:<slot>:<op> with op one of +e, -e, +p, -p, +n, -n, got '{v}'")))?);
            }
            "--particle" => {
                let v = value_of(&mut it, "--particle")?;
                a.particle.push(parse_particle(v).ok_or_else(|| ArgError::Msg(format!(
                    "--particle must be <frame>:<kind>:<x>,<y>,<z>:<dx>,<dy>,<dz>:<keV> with kind one of photon, \
                     electron, positron, alpha, neutron, proton and finite numbers, got '{v}'")))?);
            }
            "--beam" => {
                let v = value_of(&mut it, "--beam")?;
                a.beam.push(parse_beam(v).ok_or_else(|| ArgError::Msg(format!(
                    "--beam must be <frame>:<n|p>:<thermal|ambe|keV>:<x>,<y>,<z>:<dx>,<dy>,<dz>:<count> with \
                     finite numbers and an unsigned count, got '{v}'")))?);
            }
            "--scene-beam" => {
                let v = value_of(&mut it, "--scene-beam")?;
                let on = |s: &str| match s { "on" => Some(true), "off" => Some(false), _ => None };
                let sw = v.split_once(':').and_then(|(f, s)| Some((f.parse().ok()?, on(s)?)));
                a.scene_beam.push(sw.ok_or_else(|| ArgError::Msg(format!(
                    "--scene-beam must be <frame>:<on|off>, got '{v}'")))?);
            }
            "--pair-profile" => a.pair_profile = Some(value_of(&mut it, "--pair-profile")?.to_string()),
            "--path-profile" => a.path_profile = Some(value_of(&mut it, "--path-profile")?.to_string()),
            "--sato-o" => {
                let v = value_of(&mut it, "--sato-o")?;
                let xs: Vec<f64> = v.split(',').filter_map(|x| x.trim().parse().ok()).filter(|x: &f64| x.is_finite()).collect();
                if xs.len() != 3 || v.split(',').count() != 3 {
                    return Err(ArgError::Msg(format!("--sato-o must be three finite numbers k0,kang,cos, got '{v}'")));
                }
                a.sato_o = Some((xs[0], xs[1], xs[2]));
            }
            "--leps-cons" => {
                let v = value_of(&mut it, "--leps-cons")?;
                if leps_cons_table(v).is_none() {
                    return Err(ArgError::Msg(format!("--leps-cons must be A-B-C=K,... with element symbols and finite K, got '{v}'")));
                }
                a.leps_cons = Some(v.to_string());
            }
            "--leps-block" => {
                let v = value_of(&mut it, "--leps-block")?;
                if leps_block_mode(v).is_none() {
                    return Err(ArgError::Msg(format!("--leps-block must be off, grad, nc, nc-ab, nc-bc or all, got '{v}'")));
                }
                a.leps_block = Some(v.to_string());
            }
            "--leps-scale" => a.leps_scale = Some(float_flag(&mut it, "--leps-scale", "a finite number > 0", |x| x > 0.0)?),
            "--so-quench-bo" => a.so_quench_bo = Some(float_flag(&mut it, "--so-quench-bo", "a finite number > 0", |x| x > 0.0)?),
            "--config" => {
                let v = it.next().ok_or_else(|| ArgError::Msg(format!(
                    "--config requires a value; valid configs: {}", config_names())))?;
                if !is_config_name(v) { return Err(ArgError::Msg(unknown_config_msg(v))); }
                a.config = Some(v.to_string());
            }
            t if t.starts_with("--") => {}
            t => positionals.push(t),
        }
    }
    if a.list_scenes || a.list_configs || a.pair_profile.is_some() || a.path_profile.is_some() { return Ok(a); }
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
        None if a.dump_init || a.relax => {}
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
    fn subatomic_is_off_unless_flag_given() {
        assert!(!parse(&["knallgas", "10"]).unwrap().subatomic);
        assert!(parse(&["knallgas", "10", "--subatomic"]).unwrap().subatomic);
        assert!(parse(&["--subatomic", "knallgas", "10"]).unwrap().subatomic);
    }
    /// subatomic-expansion task 1.15: `--comp` is an output flag, off by default.
    #[test]
    fn comp_is_off_unless_flag_given() {
        assert!(!parse(&["atom_builder", "10"]).unwrap().comp);
        assert!(parse(&["atom_builder", "10", "--comp"]).unwrap().comp);
        assert!(parse(&["--comp", "atom_builder", "10"]).unwrap().comp);
    }
    /// subatomic-expansion task 3.1: `--ledger` is an output flag, off by default.
    #[test]
    fn ledger_is_off_unless_flag_given() {
        assert!(!parse(&["atom_builder", "10"]).unwrap().ledger);
        assert!(parse(&["atom_builder", "10", "--ledger"]).unwrap().ledger);
        assert!(parse(&["--ledger", "atom_builder", "10", "--comp"]).unwrap().ledger);
    }
    /// subatomic-expansion task 3.2: `--decay-scale <s>` takes a finite s ≥ 0.
    #[test]
    fn decay_scale_parses_a_finite_non_negative_factor() {
        assert_eq!(parse(&["atom_builder", "10"]).unwrap().decay_scale, None);
        assert_eq!(parse(&["atom_builder", "10", "--decay-scale", "1e22"]).unwrap().decay_scale, Some(1e22));
        assert_eq!(parse(&["--decay-scale", "0", "atom_builder", "10"]).unwrap().decay_scale, Some(0.0));
        for v in ["-1", "inf", "NaN", "x"] {
            let e = parse(&["atom_builder", "10", "--decay-scale", v]).unwrap_err();
            assert!(matches!(&e, ArgError::Msg(m) if m.starts_with("--decay-scale must be")), "{v}: {e:?}");
        }
    }
    /// subatomic-expansion task 3.23: `--decay-scale <frame>:<s>` is
    /// repeatable and keeps option order; `--cross-section-scale <k>` takes
    /// a finite k ≥ 0.
    #[test]
    fn timed_decay_scale_and_cross_section_scale_parse() {
        let a = parse(&["atom_builder", "10", "--decay-scale", "4:1e22", "--decay-scale", "2", "--decay-scale", "0:0"])
            .unwrap();
        assert_eq!((a.decay_scale, a.decay_at.clone()), (Some(2.0), vec![(4, 1e22), (0, 0.0)]));
        for v in ["-1:1", "x:1", "4:-1", "4:inf", "4:"] {
            let e = parse(&["atom_builder", "10", "--decay-scale", v]).unwrap_err();
            assert!(matches!(&e, ArgError::Msg(m) if m.starts_with("--decay-scale must be")), "{v}: {e:?}");
        }
        assert_eq!(parse(&["atom_builder", "10"]).unwrap().xs_scale, None);
        assert_eq!(parse(&["atom_builder", "10", "--cross-section-scale", "5e6"]).unwrap().xs_scale, Some(5e6));
        assert_eq!(parse(&["--cross-section-scale", "0", "atom_builder", "10"]).unwrap().xs_scale, Some(0.0));
        for v in ["-1", "inf", "x"] {
            let e = parse(&["atom_builder", "10", "--cross-section-scale", v]).unwrap_err();
            assert!(matches!(&e, ArgError::Msg(m) if m.starts_with("--cross-section-scale must be")), "{v}: {e:?}");
        }
    }
    /// subatomic-expansion task 3.27: `--tracks` is an output flag and
    /// `--range-scale <r>` takes a finite r ≥ 0.
    #[test]
    fn track_options_parse() {
        let a = parse(&["atom_builder", "10"]).unwrap();
        assert_eq!((a.tracks, a.births, a.photolysis, a.range_scale), (false, false, false, None));
        let a = parse(&["atom_builder", "10", "--tracks", "--range-scale", "0", "--births", "--photolysis"]).unwrap();
        assert_eq!((a.tracks, a.births, a.photolysis, a.range_scale), (true, true, true, Some(0.0)));
        assert_eq!(parse(&["--range-scale", "1e5", "atom_builder", "10"]).unwrap().range_scale, Some(1e5));
        for v in ["-1", "nan", "x"] {
            let e = parse(&["atom_builder", "10", "--range-scale", v]).unwrap_err();
            assert!(matches!(&e, ArgError::Msg(m) if m.starts_with("--range-scale must be")), "{v}: {e:?}");
        }
    }
    /// subatomic-expansion task 3.5: `--particles` is an output flag and
    /// `--particle <frame>:<kind>:<x,y,z>:<dx,dy,dz>:<keV>` is repeatable,
    /// keeps option order and rejects a malformed value.
    #[test]
    fn particle_options_parse() {
        let a = parse(&["atom_builder", "10"]).unwrap();
        assert!(!a.particles && a.particle.is_empty());
        let a = parse(&["atom_builder", "10", "--particles", "--particle", "3:alpha:100,-2.5,0:1,0,0:5000",
                        "--particle", "0:neutron:1e3,600,10:0,1,-1:2.53e-5"]).unwrap();
        assert!(a.particles);
        assert_eq!(a.particle, vec![
            (3, Spawn { kind: Kind::Alpha, pos: [100.0, -2.5, 0.0], dir: [1.0, 0.0, 0.0], ke_kev: 5000.0 }),
            (0, Spawn { kind: Kind::Neutron, pos: [1e3, 600.0, 10.0], dir: [0.0, 1.0, -1.0], ke_kev: 2.53e-5 }),
        ]);
        // The kernel, not the parser, refuses a zero direction or an energy ≤ 0.
        assert!(parse_particle("1:photon:0,0,0:0,0,0:-1").is_some());
        for v in ["", "1", "1:alpha", "1:alpha:1,2,3:1,0,0", "1:muon:1,2,3:1,0,0:5", "x:alpha:1,2,3:1,0,0:5",
                  "1:alpha:1,2:1,0,0:5", "1:alpha:1,2,3,4:1,0,0:5", "1:alpha:1,2,3:1,0,0:inf", "1:alpha:1,NaN,3:1,0,0:5",
                  "1:alpha:1,2,3:1,0,0:5:6"] {
            assert_eq!(parse_particle(v), None, "{v}");
            let e = parse(&["atom_builder", "10", "--particle", v]).unwrap_err();
            assert!(matches!(&e, ArgError::Msg(m) if m.starts_with("--particle must be")), "{v}: {e:?}");
        }
    }
    /// subatomic-expansion task 3.32: `--beam <frame>:<n|p>:<spectrum|keV>:
    /// <x,y,z>:<dx,dy,dz>:<count>` is repeatable, keeps option order, takes a
    /// spectrum name or a mono energy, and rejects a malformed value.
    #[test]
    fn beam_options_parse() {
        let a = parse(&["atom_builder", "10", "--beam", "4:n:thermal:100,200,0:0,0,0:3",
                        "--beam", "0:proton:2e4:700,780,0:1,0,0:1", "--beam", "2:neutron:ambe:1,2,3:0,1,0:0"]).unwrap();
        let b = |kind, pos, dir, spectrum, ke_kev, count| Beam { kind, pos, dir, spectrum, ke_kev, count };
        assert_eq!(a.beam, vec![
            (4, b(Kind::Neutron, [100.0, 200.0, 0.0], [0.0; 3], Spectrum::Thermal, 0.0, 3)),
            (0, b(Kind::Proton, [700.0, 780.0, 0.0], [1.0, 0.0, 0.0], Spectrum::Mono, 2e4, 1)),
            (2, b(Kind::Neutron, [1.0, 2.0, 3.0], [0.0, 1.0, 0.0], Spectrum::AmBe, 0.0, 0)),
        ]);
        assert!(parse(&["atom_builder", "10"]).unwrap().beam.is_empty());
        // The kernel, not the parser, refuses an α beam or a mono energy ≤ 0.
        assert!(parse_beam("1:alpha:-5:0,0,0:0,0,0:1").is_some());
        for v in ["", "1:n:thermal:0,0,0:0,0,0", "1:x:thermal:0,0,0:0,0,0:1", "1:n:fast:0,0,0:0,0,0:1",
                  "1:n:thermal:0,0:0,0,0:1", "1:n:thermal:0,0,0:0,NaN,0:1", "1:n:inf:0,0,0:0,0,0:1",
                  "1:n:thermal:0,0,0:0,0,0:-1", "1:n:thermal:0,0,0:0,0,0:1:2", "x:n:thermal:0,0,0:0,0,0:1"] {
            assert_eq!(parse_beam(v), None, "{v}");
            let e = parse(&["atom_builder", "10", "--beam", v]).unwrap_err();
            assert!(matches!(&e, ArgError::Msg(m) if m.starts_with("--beam must be")), "{v}: {e:?}");
        }
    }
    /// subatomic-expansion task 15.5: `--scene-beam <frame>:<on|off>` is
    /// repeatable, keeps option order, and rejects a malformed value.
    #[test]
    fn scene_beam_options_parse() {
        let a = parse(&["neutron_activation", "10", "--scene-beam", "4:off", "--scene-beam", "0:on"]).unwrap();
        assert_eq!(a.scene_beam, vec![(4, false), (0, true)]);
        assert!(parse(&["atom_builder", "10"]).unwrap().scene_beam.is_empty());
        for v in ["", "4", "4:", "4:true", "4:Off", "-1:off", "x:on", "4:off:1"] {
            let e = parse(&["atom_builder", "10", "--scene-beam", v]).unwrap_err();
            assert!(matches!(&e, ArgError::Msg(m) if m.starts_with("--scene-beam must be")), "{v}: {e:?}");
        }
    }
    /// subatomic-expansion task 1.9 (Req 3.7): `--tickle <frame>:<slot>:<op>`
    /// is repeatable, keeps option order, and rejects a malformed value.
    #[test]
    fn tickle_parses_frame_slot_op() {
        let a = parse(&["isotope_ch4", "20", "--tickle", "5:3:+p", "--subatomic", "--tickle", "0:0:-e"]).unwrap();
        assert_eq!(a.tickle, vec![(5, 3, Op::AddP), (0, 0, Op::RemoveE)]);
        assert!(parse(&["knallgas", "10"]).unwrap().tickle.is_empty());
        for (v, want) in [("1:2:+e", Op::AddE), ("1:2:-e", Op::RemoveE), ("1:2:+p", Op::AddP),
                          ("1:2:-p", Op::RemoveP), ("1:2:+n", Op::AddN), ("1:2:-n", Op::RemoveN)] {
            assert_eq!(parse_tickle(v), Some((1, 2, want)), "{v}");
        }
        for v in ["", "5", "5:3", "5:3:", "5:3:p", "5:-1:+p", "-5:3:+p", "x:3:+p", "5:3:+p:1", "5:3: +p"] {
            assert_eq!(parse_tickle(v), None, "{v}");
            let e = parse(&["knallgas", "10", "--tickle", v]).unwrap_err();
            assert!(matches!(&e, ArgError::Msg(m) if m.starts_with("--tickle must be")), "{v}: {e:?}");
        }
        assert!(matches!(parse(&["knallgas", "10", "--tickle"]), Err(ArgError::Msg(_))));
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
        assert!(parse(&["--list-configs"]).unwrap().list_configs);
        let p = parse(&["--pair-profile", "H,O", "--config", "legacy-40a8639"]).unwrap();
        assert_eq!((p.pair_profile.as_deref(), p.config.as_deref()), (Some("H,O"), Some("legacy-40a8639")));
        assert!(matches!(parse(&["--pair-profile"]), Err(ArgError::Msg(_))));
        let q = parse(&["--path-profile", "oh_h2", "--config", "baseline"]).unwrap();
        assert_eq!((q.path_profile.as_deref(), q.config.as_deref()), (Some("oh_h2"), Some("baseline")));
        assert!(matches!(parse(&["--path-profile"]), Err(ArgError::Msg(_))));
        assert!(std::ptr::eq(q.path_config(), q.kernel_config()));
        let s = parse(&["--path-profile", "oh_h2", "--sato-o", "0.3,0.5,-0.1"]).unwrap();
        assert_eq!(s.sato_o, Some((0.3, 0.5, -0.1)));
        let c = s.path_config();
        assert_eq!((c.name, c.sato_o), ("baseline+sato-o=0.3,0.5,-0.1", (0.3, 0.5, -0.1)));
        assert_eq!(KernelConfig { name: "baseline", sato_o: DEFAULT_CONFIG.sato_o, ..*c }, *DEFAULT_CONFIG);
        for bad in ["0.3,0.5", "0.3,x,1", "1,2,3,4", "nan,0,0"] {
            assert!(matches!(parse(&["--path-profile", "oh_h2", "--sato-o", bad]), Err(ArgError::Msg(_))), "{bad}");
        }
        // `--leps-scale` replaces λ of a `leps-smooth` preset only.
        let l = parse(&["--path-profile", "h_h2", "--config", "leps-smooth", "--leps-scale", "0.1"]).unwrap();
        let c = l.path_config();
        assert_eq!((c.name, c.leps_smooth), ("leps-smooth+leps-scale=0.1", 0.1));
        assert!(std::ptr::eq(parse(&["--path-profile", "h_h2", "--leps-scale", "0.1"]).unwrap().path_config(), DEFAULT_CONFIG));
        assert!(matches!(parse(&["--path-profile", "h_h2", "--leps-scale", "0"]), Err(ArgError::Msg(_))));
        // `--leps-block` / `--leps-cons` (task 5.35) replace the old LEPS
        // block of the active preset in every mode.
        let b = parse(&["knallgas", "10", "--leps-block", "nc-bc"]).unwrap();
        let c = b.kernel_config();
        assert_eq!((c.name, c.leps_block), ("baseline+leps-block=nc-bc", LepsBlock::Diag { grad: false, nc_ab: false, nc_bc: true }));
        assert_eq!(KernelConfig { name: "baseline", leps_block: LepsBlock::Legacy, ..*c }, *DEFAULT_CONFIG);
        assert!(matches!(parse(&["knallgas", "10", "--leps-block", "half"]), Err(ArgError::Msg(_))));
        // Diagnostic preset names (`--config`, Matrix_Sweep preset axis).
        for m in crate::matrix::spec::LEPS_BLOCK_MODES {
            let n = format!("baseline+leps-block={m}");
            assert_eq!(resolve_config(&n).map(|c| (c.name, c.leps_block)), Some((n.as_str(), leps_block_mode(m).unwrap())), "{m}");
        }
        assert!(is_config_name("leps-cons") && !is_config_name("nope+leps-block=off"));
        let t = parse(&["--path-profile", "cl_h2", "--leps-cons", "Cl-H-H=-110,H-Cl-Cl=-100"]).unwrap();
        assert_eq!(t.path_config().leps_block, LepsBlock::Cons { table: &[(9, 0, 0, -110.0), (0, 9, 9, -100.0)] });
        for bad in ["Cl-H=-1", "Xx-H-H=1", "H-H-H=nan", "H-H-H"] {
            assert!(matches!(parse(&["--path-profile", "cl_h2", "--leps-cons", bad]), Err(ArgError::Msg(_))), "{bad}");
        }
        // `--so-quench-bo` replaces q of a spin–orbit preset only.
        let q = parse(&["--path-profile", "cl_h2", "--config", "so-quench", "--so-quench-bo", "0.3"]).unwrap();
        let c = q.path_config();
        assert_eq!((c.name, c.spin_orbit), ("so-quench+so-quench-bo=0.3", SpinOrbit::Quench { plateau_bo: 0.10, quench_bo: 0.3 }));
        let b = parse(&["--path-profile", "cl_h2", "--so-quench-bo", "0.3"]).unwrap();
        assert!(std::ptr::eq(b.path_config(), DEFAULT_CONFIG));
        assert!(matches!(parse(&["--path-profile", "cl_h2", "--so-quench-bo", "-1"]), Err(ArgError::Msg(_))));
        let r = parse(&["mol_h2o", "--relax", "--config", "sqe-dsf"]).unwrap();
        assert!(r.relax && r.frames.is_none() && r.scene.as_deref() == Some("mol_h2o"));
        assert_eq!(parse(&["--relax"]), Err(ArgError::Usage));
        assert_eq!(r.box_scale, None);
        assert_eq!(parse(&["nacl_crystal", "--relax", "--box-scale", "0.98"]).unwrap().box_scale, Some(0.98));
        for bad in ["0", "-1", "nan", "x"] {
            assert!(matches!(parse(&["nacl_crystal", "--relax", "--box-scale", bad]), Err(ArgError::Msg(_))), "{bad}");
        }
        assert_eq!((r.relax_steps, parse(&["nacl_crystal", "--relax", "--relax-steps", "2000"]).unwrap().relax_steps), (None, Some(2000)));
        assert!(matches!(parse(&["nacl_crystal", "--relax", "--relax-steps", "0"]), Err(ArgError::Msg(_))));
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
