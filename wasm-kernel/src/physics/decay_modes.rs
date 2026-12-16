// Decay channels of a Nuclide (subatomic-expansion task 3.2; design
// Component 4 and its checkpoint 2 revision, OD9; Req 8.2, 8.3, 8.10, 8.11).
//
// A channel is one way a Nuclide decays: one step (α, β⁻, β⁺, EC, γ, a direct
// nucleon or light-cluster emission) or two (a β step followed by the
// emission it feeds, at the same frame boundary), with a weight. The
// Decay_Engine picks one by its weight (`decay::step`, draw k = 1).
//
// Detailed_Tier Nuclide (`nuclides::detailed`): one channel per
// `DECAY_MODES` entry, weight its branch; the engine then picks the fed
// level by the level branches (draw k = 2). Every value comes from the
// Detailed_Tier (D13).
//
// Full_Tier-only Nuclide: ground state to ground state (Req 8.11), Q-values
// from the AME2020 masses (`full::q_kev`), every emitted energy an
// Illustrative_Marker quantity (`DF_ILLUSTRATIVE`). From the NUBASE2020
// items, whose intensities are % of all decays:
// * Unknown intensities (`?`): weight 0 when the entry has a measured item;
//   when every item is `?`, each item is one channel of weight 1
//   (`DF_EQUAL_WEIGHTS`), with no carving below.
// * A β item includes its β-delayed items (`B-n`, `B+p`, …): the β-only
//   channel is the β item minus them, and each delayed item is a two-step
//   channel. Its total Q (parent → final + emitted, atomic masses) is split
//   in two equal halves between the β step and the emission: the
//   intermediate is excited to E* = S_x + Q/2 (Illustrative).
// * `B+` is β⁺ and electron capture together. With a `TOTAL` flag its `e+`
//   and `EC` items are the split (²²Na-style); otherwise the β⁺/EC split is
//   the allowed-approximation ratio of `beta_spectrum::ec_share`
//   (`DF_SPLIT`), as is the β step of a β⁺-delayed item. β⁺ takes
//   Q_EC − 2m_ec²; a β⁺ step with no energy left is all capture.
// * Unmodelled kinds (OD9): spontaneous fission (`SF`, `B-SF`, `B+SF`),
//   double β (`2B-`, `2B+`) and cluster emission are dropped, and so is an
//   item with no Q (a daughter outside the table) or Q ≤ 0
//   (`DF_RENORMALISED`). The engine keeps λ from the full half-life and
//   picks among the rest by weight / Σ weight, which renormalises them.
// The other emissions NUBASE2020 lists (3n, 4n, 3p, d, t, ³He, β-delayed
// α, d, t, pα) are modelled like n, 2n, p and 2p: OD9 names only fission,
// cluster emission and double β as unmodelled.
//
// `modelled_weight` (task 13.5) builds the same channels with no β cache
// (`NoRows`), for a read that cannot take `&mut State`: a Nuclide is a
// Decaying_Nuclide when it is radioactive and this weight is above 0.
//
// Nothing here allocates: `Channels` is a fixed array on the stack.
use super::beta_spectrum::{self as beta, BetaCache, TWO_ME_KEV};
use super::nuclides::{self, full, DecayKind};

/// Channels a Nuclide can have (the Full_Tier's largest needs 12).
pub const MAX_CHANNELS: usize = 16;

/// `DecayEvent::flags` / `Channels::flags` bits.
/// The Nuclide has no Detailed_Tier entry: ground state to ground state,
/// emitted energies Illustrative (Req 8.11).
pub const DF_ILLUSTRATIVE: u8 = 1;
/// An unmodelled mode was dropped and the rest renormalised (Req 8.10, OD9).
pub const DF_RENORMALISED: u8 = 2;
/// Every NUBASE2020 intensity was `?`: equal weights (Illustrative).
pub const DF_EQUAL_WEIGHTS: u8 = 4;
/// The second step of a β-delayed decay.
pub const DF_DELAYED: u8 = 8;
/// β⁺ or EC split by the allowed-approximation ratio, not by NUBASE2020.
pub const DF_SPLIT: u8 = 16;
/// An electron capture left an inner-shell vacancy; its X-ray or Auger
/// emission is the Phase D Xray_Engine's (task 3.6).
pub const DF_VACANCY: u8 = 32;
/// The daughter's recoil exceeded `decay_products::recoil_cap` and the
/// excess went to the ledger's `medium` column (task 3.6).
pub const DF_RECOIL_MEDIUM: u8 = 64;
/// A product left as escaped energy without a Radiation_Particle: a d, t or
/// ³He nucleus (no particle kind), or a particle the full buffer dropped (task 3.6).
pub const DF_UNSPAWNED: u8 = 128;

/// A decay mode of one step (the Decay_Event `mode` code is the discriminant).
#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode {
    Alpha = 0, BetaMinus = 1, BetaPlus = 2, EC = 3, Gamma = 4,
    Neutron = 5, TwoNeutron = 6, ThreeNeutron = 7, FourNeutron = 8,
    Proton = 9, TwoProton = 10, ThreeProton = 11,
    Deuteron = 12, Triton = 13, Helion = 14, ProtonAlpha = 15,
}

impl Mode {
    pub const ALL: [Mode; 16] = [Mode::Alpha, Mode::BetaMinus, Mode::BetaPlus, Mode::EC, Mode::Gamma,
        Mode::Neutron, Mode::TwoNeutron, Mode::ThreeNeutron, Mode::FourNeutron, Mode::Proton, Mode::TwoProton,
        Mode::ThreeProton, Mode::Deuteron, Mode::Triton, Mode::Helion, Mode::ProtonAlpha];
    pub fn from_code(c: u8) -> Option<Mode> { Mode::ALL.get(c as usize).copied() }
    /// The CLI `DE` line and worker spelling.
    pub fn name(self) -> &'static str {
        ["alpha", "beta-", "beta+", "EC", "gamma", "n", "2n", "3n", "4n", "p", "2p", "3p", "d", "t", "3He",
         "p+alpha"][self as usize]
    }
    /// (ΔZ, ΔN, Δe) of the atom: an emitted nucleus leaves bare, the atom
    /// keeps its electrons except the one EC captures (Req 10.1, 10.2).
    pub fn delta(self) -> (i32, i32, i32) {
        [(-2, -2, 0), (1, -1, 0), (-1, 1, 0), (-1, 1, -1), (0, 0, 0), (0, -1, 0), (0, -2, 0), (0, -3, 0),
         (0, -4, 0), (-1, 0, 0), (-2, 0, 0), (-3, 0, 0), (-1, -1, 0), (-1, -2, 0), (-2, -1, 0),
         (-3, -2, 0)][self as usize]
    }
    /// The step needs an electron to capture.
    pub fn captures(self) -> bool { self == Mode::EC }
    fn of_detailed(k: DecayKind) -> Mode {
        match k {
            DecayKind::BetaMinus => Mode::BetaMinus, DecayKind::BetaPlus => Mode::BetaPlus,
            DecayKind::ElectronCapture => Mode::EC, DecayKind::Alpha => Mode::Alpha, DecayKind::Isomeric => Mode::Gamma,
        }
    }
}

/// One step: its mode, Q-value (keV, the kinetic energy it releases) and,
/// for a β step, its β-cache row (`NO_ROW` for none or a Detailed_Tier level).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Step { pub mode: Mode, pub q_kev: f64, pub beta_row: u16 }

/// One channel; `item` is the Full_Tier mode index, or the `DECAY_MODES`
/// index of a Detailed_Tier mode (`detailed` set on `Channels`).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Channel { pub weight: f64, pub steps: [Step; 2], pub n_steps: u8, pub item: u16, pub flags: u8 }

const NO_STEP: Step = Step { mode: Mode::Gamma, q_kev: 0.0, beta_row: beta::NO_ROW };
const NO_CHANNEL: Channel = Channel { weight: 0.0, steps: [NO_STEP; 2], n_steps: 0, item: 0, flags: 0 };

/// The channels of one Nuclide.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Channels {
    pub list: [Channel; MAX_CHANNELS],
    pub n: usize,
    /// `DF_*` bits that hold for every channel.
    pub flags: u8,
    /// The channels are Detailed_Tier modes.
    pub detailed: bool,
}

impl Channels {
    fn push(&mut self, c: Channel) { if self.n < MAX_CHANNELS && c.weight > 0.0 { self.list[self.n] = c; self.n += 1; } }
    pub fn total(&self) -> f64 { self.list[..self.n].iter().map(|c| c.weight).sum() }
    /// The channel a uniform draw `u` in [0, 1) picks by weight, if any.
    pub fn pick(&self, u: f64) -> Option<&Channel> {
        let total = self.total();
        if !(total > 0.0) { return None; }
        let x = u * total;
        let mut acc = 0.0;
        for c in &self.list[..self.n] {
            acc += c.weight;
            if x < acc { return Some(c); }
        }
        self.list[..self.n].last()
    }
}

/// The emission mode of a direct or β-delayed Full_Tier kind.
fn emission(code: u8) -> Option<Mode> {
    use super::nuclides_full::*;
    Some(match code {
        FULL_KIND_ALPHA | FULL_KIND_BETA_MINUS_ALPHA | FULL_KIND_BETA_PLUS_ALPHA => Mode::Alpha,
        FULL_KIND_IT => Mode::Gamma,
        FULL_KIND_N | FULL_KIND_BETA_MINUS_N => Mode::Neutron,
        FULL_KIND_TWO_N | FULL_KIND_BETA_MINUS_TWO_N => Mode::TwoNeutron,
        FULL_KIND_THREE_N | FULL_KIND_BETA_MINUS_THREE_N => Mode::ThreeNeutron,
        FULL_KIND_FOUR_N | FULL_KIND_BETA_MINUS_FOUR_N => Mode::FourNeutron,
        FULL_KIND_P | FULL_KIND_BETA_MINUS_P | FULL_KIND_BETA_PLUS_P => Mode::Proton,
        FULL_KIND_TWO_P | FULL_KIND_BETA_PLUS_TWO_P => Mode::TwoProton,
        FULL_KIND_THREE_P | FULL_KIND_BETA_PLUS_THREE_P => Mode::ThreeProton,
        FULL_KIND_D | FULL_KIND_BETA_MINUS_D => Mode::Deuteron,
        FULL_KIND_T | FULL_KIND_BETA_MINUS_T => Mode::Triton,
        FULL_KIND_HE3 => Mode::Helion,
        FULL_KIND_BETA_PLUS_P_ALPHA => Mode::ProtonAlpha,
        _ => return None,
    })
}

/// Fission, double β and cluster emission (OD9).
pub fn unmodelled(code: u8) -> bool {
    use super::nuclides_full::*;
    matches!(code, FULL_KIND_SF | FULL_KIND_BETA_MINUS_SF | FULL_KIND_BETA_PLUS_SF | FULL_KIND_DOUBLE_BETA_MINUS
                   | FULL_KIND_DOUBLE_BETA_PLUS | FULL_KIND_CLUSTER)
}

fn delayed_minus(code: u8) -> bool { (18..=26).contains(&code) }
fn delayed_plus(code: u8) -> bool { (27..=32).contains(&code) }

/// The Z after `steps` from `z`, if every step keeps Z ≥ 1.
fn valid(z: u8, steps: &[Step]) -> bool {
    let mut z = z as i32;
    for s in steps { z += s.mode.delta().0; if z < 1 { return false; } }
    true
}

/// Where a β step gets its row and a β⁺/EC split its β⁺ phase space: the
/// `BetaCache`, or `NoRows` for `modelled_weight` (task 13.5).
trait BetaRows {
    fn beta_row(&mut self, m: u16, t0: f64, z: u8, sign: f64) -> usize;
    fn phase(&self, r: usize) -> f64;
}

impl BetaRows for BetaCache {
    fn beta_row(&mut self, m: u16, t0: f64, z: u8, sign: f64) -> usize { self.row(m, t0, z, sign) }
    fn phase(&self, r: usize) -> f64 { self.f[r] }
}

/// No rows and no β⁺ phase space: `ec_share` gives a split all to capture,
/// so the split keeps its weight, and no CDF is built.
struct NoRows;

impl BetaRows for NoRows {
    fn beta_row(&mut self, _: u16, _: f64, _: u8, _: f64) -> usize { 0 }
    fn phase(&self, _: usize) -> f64 { 0.0 }
}

/// The channels of Full_Tier row `k` (see the module comment). β steps get
/// their `cache` row, which also gives the β⁺ phase space of a split.
pub fn channels(cache: &mut BetaCache, k: u16) -> Channels { build(cache, k) }

/// The summed weight of the channels of row `k`, without a β cache
/// (subatomic task 13.5, the Decaying_Nuclide test of `decay::shortest`):
/// `channels(k).total()` up to the rounding of a β⁺/EC split, which goes
/// all to capture here and so keeps its weight. 0 for a Nuclide whose every
/// mode is unmodelled or has no positive Q, such as ²⁸²Cn (fission only).
/// Reads the tables only.
pub fn modelled_weight(k: u16) -> f64 { build(&mut NoRows, k).total() }

/// One copy of the code for both row sources (a trait object, not a
/// generic, keeps the Wasm_Build from carrying two).
fn build(cache: &mut dyn BetaRows, k: u16) -> Channels {
    let mut out = Channels { list: [NO_CHANNEL; MAX_CHANNELS], n: 0, flags: 0, detailed: false };
    if let Some(e) = nuclides::detailed(k) {
        out.detailed = true;
        for (i, m) in e.modes().iter().enumerate() {
            let s = Step { mode: Mode::of_detailed(m.kind), q_kev: m.q_kev, beta_row: beta::NO_ROW };
            out.push(Channel { weight: m.branch, steps: [s, NO_STEP], n_steps: 1, item: e.first_mode + i as u16,
                               flags: 0 });
        }
        return out;
    }
    full_channels(cache, k, &mut out);
    out
}

fn full_channels(cache: &mut dyn BetaRows, k: u16, out: &mut Channels) {
    use super::nuclides_full::{FULL_KIND_BETA_MINUS, FULL_KIND_BETA_PLUS_EC, FULL_KIND_EC, FULL_KIND_POSITRON,
                               FULL_MODE_TOTAL, FULL_MODE_UNKNOWN};
    let (first, n) = (full::first_mode(k), full::n_modes(k) as u16);
    let z = full::z(k);
    let unknown = |m: u16| full::mode_flags(m) & FULL_MODE_UNKNOWN != 0;
    let equal = n > 0 && (first..first + n).all(unknown);
    let w = |m: u16| if unknown(m) { if equal { 1.0 } else { 0.0 } } else { full::branch(m) as f64 };
    let kinds = || (first..first + n).map(|m| (m, full::kind(m)));
    let carve = |pred: fn(u8) -> bool| if equal { 0.0 } else { kinds().filter(|&(_, c)| pred(c)).map(|(m, _)| w(m)).sum::<f64>() };
    let (sub_minus, sub_plus) = (carve(delayed_minus), carve(delayed_plus));
    let total = kinds().find(|&(m, c)| c == FULL_KIND_BETA_PLUS_EC && full::mode_flags(m) & FULL_MODE_TOTAL != 0)
        .map(|(m, _)| m);
    let listed = |code: u8| kinds().find(|&(_, c)| c == code).map(|(m, _)| m);
    out.flags = DF_ILLUSTRATIVE | if equal { DF_EQUAL_WEIGHTS } else { 0 };
    // Under a TOTAL B+ the e+ and EC items share what its delayed items leave.
    let s_total = total.map_or(1.0, |t| if w(t) > 0.0 { (1.0 - sub_plus / w(t)).max(0.0) } else { 0.0 });
    let one = |mode, q, m, wt| Channel { weight: wt, steps: [Step { mode, q_kev: q, beta_row: beta::NO_ROW }, NO_STEP],
                                         n_steps: 1, item: m, flags: 0 };
    let mut dropped = false;
    for (m, code) in kinds() {
        let wm = w(m);
        if unmodelled(code) { dropped |= wm > 0.0 || unknown(m); continue; }
        let Some(q) = full::q_kev(k, m).filter(|q| *q > 0.0) else { dropped |= wm > 0.0; continue };
        let before = out.n;
        match code {
            FULL_KIND_BETA_MINUS => {
                let r = cache.beta_row(m, q, z + 1, 1.0) as u16;
                let mut c = one(Mode::BetaMinus, q, m, (wm - sub_minus).max(0.0));
                c.steps[0].beta_row = r;
                push_valid(out, z, c);
            }
            FULL_KIND_BETA_PLUS_EC if Some(m) == total => {
                // A TOTAL B+ is its e+ and EC items (their own arms below);
                // only a share it leaves implicit (no e+ or no EC item) is added here.
                let (ep, ec) = (listed(FULL_KIND_POSITRON), listed(FULL_KIND_EC));
                if ep.is_none() {
                    let rest = (wm - ec.map_or(0.0, w)).max(0.0) * s_total;
                    positron(cache, out, z, m, q, rest);
                } else if ec.is_none() {
                    let rest = (wm - ep.map_or(0.0, w)).max(0.0) * s_total;
                    push_valid(out, z, one(Mode::EC, q, m, rest));
                }
                continue;
            }
            FULL_KIND_BETA_PLUS_EC => split(cache, out, z, m, q, (wm - sub_plus).max(0.0), None),
            FULL_KIND_EC => push_valid(out, z, one(Mode::EC, q, m, wm * if total.is_some() { s_total } else { 1.0 })),
            FULL_KIND_POSITRON => positron(cache, out, z, m, q, wm * if total.is_some() { s_total } else { 1.0 }),
            c if delayed_minus(c) => {
                let Some(e) = emission(c) else { continue };
                let r = cache.beta_row(m, 0.5 * q, z + 1, 1.0) as u16;
                let steps = [Step { mode: Mode::BetaMinus, q_kev: 0.5 * q, beta_row: r },
                             Step { mode: e, q_kev: 0.5 * q, beta_row: beta::NO_ROW }];
                push_valid(out, z, Channel { weight: wm, steps, n_steps: 2, item: m, flags: 0 });
            }
            c if delayed_plus(c) => {
                let Some(e) = emission(c) else { continue };
                split(cache, out, z, m, 0.5 * q, wm, Some(Step { mode: e, q_kev: 0.5 * q, beta_row: beta::NO_ROW }));
            }
            c => {
                let Some(e) = emission(c) else { continue };
                push_valid(out, z, one(e, q, m, wm));
            }
        }
        if out.n == before && wm > 0.0 { dropped = true; }
    }
    if dropped { out.flags |= DF_RENORMALISED; }
}

/// Push `c` when its steps keep Z ≥ 1.
fn push_valid(out: &mut Channels, z: u8, c: Channel) {
    if valid(z, &c.steps[..c.n_steps as usize]) { out.push(c); }
}

/// A β⁺ channel of item `m` with Q_EC = `q_ec` (β⁺ takes Q_EC − 2m_ec²).
fn positron(cache: &mut dyn BetaRows, out: &mut Channels, z: u8, m: u16, q_ec: f64, wt: f64) {
    let t0 = q_ec - TWO_ME_KEV;
    if !(t0 > 0.0) { return; }
    let r = cache.beta_row(m, t0, z.saturating_sub(1), -1.0) as u16;
    let s = Step { mode: Mode::BetaPlus, q_kev: t0, beta_row: r };
    push_valid(out, z, Channel { weight: wt, steps: [s, NO_STEP], n_steps: 1, item: m, flags: 0 });
}

/// The β⁺ and EC channels of item `m` with Q_EC = `q_ec` and weight `wt`,
/// split by the allowed ratio, each followed by `then` when it is β-delayed.
fn split(cache: &mut dyn BetaRows, out: &mut Channels, z: u8, m: u16, q_ec: f64, wt: f64, then: Option<Step>) {
    let t0 = q_ec - TWO_ME_KEV;
    let r = cache.beta_row(m, t0, z.saturating_sub(1), -1.0);
    let ec = beta::ec_share(z, q_ec, cache.phase(r));
    let (n, second) = match then { Some(s) => (2, s), None => (1, NO_STEP) };
    let flags = DF_SPLIT;
    let bp = Step { mode: Mode::BetaPlus, q_kev: t0, beta_row: r as u16 };
    let cap = Step { mode: Mode::EC, q_kev: q_ec, beta_row: beta::NO_ROW };
    push_valid(out, z, Channel { weight: wt * (1.0 - ec), steps: [bp, second], n_steps: n, item: m, flags });
    push_valid(out, z, Channel { weight: wt * ec, steps: [cap, second], n_steps: n, item: m, flags });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::nuclides::find;

    fn chans(z: u8, n: u16) -> Channels { channels(&mut BetaCache::new(), find(z, n).unwrap()) }
    fn share(c: &Channels, mode: Mode) -> f64 {
        c.list[..c.n].iter().filter(|x| x.steps[0].mode == mode).map(|x| x.weight).sum::<f64>() / c.total()
    }

    #[test]
    fn detailed_tier_nuclides_use_their_modes() {
        let na22 = chans(11, 11);
        assert!(na22.detailed && na22.n == 2 && na22.flags == 0);
        assert_eq!((share(&na22, Mode::BetaPlus), share(&na22, Mode::EC)), (0.9057, 0.0943));
        let t = chans(1, 2);
        assert_eq!((t.n, t.list[0].steps[0].mode, t.list[0].steps[0].q_kev), (1, Mode::BetaMinus, 18.59202));
        // ¹²⁸I (task 3.33): β⁻ 93.1 %, then the ENSDF β⁺ : EC split of the 6.9 %.
        let i128 = chans(53, 75);
        assert!(i128.detailed && i128.n == 3 && i128.flags == 0);
        assert!((share(&i128, Mode::BetaMinus) - 0.931).abs() < 1e-9);
        assert!((share(&i128, Mode::EC) + share(&i128, Mode::BetaPlus) - 0.069).abs() < 1e-9);
        // ¹²⁸Te (2β⁻ only) has an entry but no mode: no channel.
        assert_eq!(chans(52, 76).n, 0);
    }

    #[test]
    fn full_tier_items_become_channels() {
        // ¹⁰⁸Ag: β⁻ 97.15 %, B+ 2.85 % split by the allowed ratio, mostly into
        // capture (¹²⁸I, the same pattern, has had Detailed_Tier modes since task 3.33).
        let ag = chans(47, 61);
        assert!(!ag.detailed && ag.flags == DF_ILLUSTRATIVE, "{:?}", ag.flags);
        assert!((share(&ag, Mode::BetaMinus) - 0.9715).abs() < 1e-6);
        let (ec, bp) = (share(&ag, Mode::EC), share(&ag, Mode::BetaPlus));
        assert!((ec + bp - 0.0285).abs() < 1e-6 && ec > bp && bp > 0.0, "EC {ec} β⁺ {bp}");
        // ⁹Li: β⁻ 100 % including β⁻n 50.5 %: two channels, the delayed one
        // with its Q (11941.9153 keV) in two halves.
        let li9 = chans(3, 6);
        let d = li9.list[..li9.n].iter().find(|c| c.n_steps == 2).unwrap();
        assert_eq!((d.steps[0].mode, d.steps[1].mode, d.steps[0].q_kev), (Mode::BetaMinus, Mode::Neutron, d.steps[1].q_kev));
        assert!((d.steps[0].q_kev + d.steps[1].q_kev - 11941.9153).abs() < 0.2, "AME2020 Q within its uncertainty");
        assert!((d.weight / li9.total() - 0.505).abs() < 1e-6, "{}", d.weight);
        // ²⁵²Cf: α 96.9 %, SF 3.1 %: fission dropped, α renormalised to 1.
        let cf = chans(98, 154);
        assert!(cf.flags & DF_RENORMALISED != 0 && share(&cf, Mode::Alpha) == 1.0);
        // ⁷⁶Ge decays only by 2β⁻: no channel.
        assert_eq!(chans(32, 44).n, 0);
        // ³¹F: every intensity unknown (B-, B-n, B-2n): equal weights.
        let f31 = chans(9, 22);
        assert!(f31.flags & DF_EQUAL_WEIGHTS != 0 && f31.n == 3, "{} {}", f31.flags, f31.n);
        assert!(f31.list[..3].iter().all(|c| c.weight == 1.0));
        // ⁸B: β⁺ 100 % all followed by α (⁸Be → 2α).
        let b8 = chans(5, 3);
        assert!(b8.list[..b8.n].iter().all(|c| c.n_steps == 2 && c.steps[1].mode == Mode::Alpha), "{b8:?}");
    }

    #[test]
    fn every_full_tier_row_has_bounded_channels() {
        let mut cache = BetaCache::new();
        let mut max = 0;
        for k in 0..full::FULL_N_NUCLIDES as u16 {
            let c = channels(&mut cache, k);
            max = max.max(c.n);
            for ch in &c.list[..c.n] {
                assert!(ch.weight.is_finite() && ch.weight > 0.0, "row {k}");
                for s in &ch.steps[..ch.n_steps as usize] { assert!(s.q_kev > 0.0 && s.q_kev.is_finite(), "row {k}"); }
            }
        }
        eprintln!("the largest Full_Tier row has {max} channels; {} β cache rows", cache.n);
        assert!(max < MAX_CHANNELS, "{max}");
    }

    #[test]
    fn the_modelled_weight_is_the_channel_total_without_a_cache() {
        // Task 13.5: positive exactly when the engine can pick a channel.
        let mut cache = BetaCache::new();
        let mut none = 0;
        for k in 0..full::FULL_N_NUCLIDES as u16 {
            let (w, total) = (modelled_weight(k), channels(&mut cache, k).total());
            assert_eq!(w > 0.0, total > 0.0, "row {k}: {w} vs {total}");
            assert!((w - total).abs() <= 1e-12 * total, "row {k}: {w} vs {total}");
            if total == 0.0 && crate::physics::decay::lambda(k) > 0.0 { none += 1; }
        }
        eprintln!("{none} Full_Tier rows with a half-life have no modelled channel");
        // ²⁸²Cn decays by spontaneous fission only; ²⁹⁴Og, ²⁹⁰Lv and ²⁸⁶Fl by α.
        assert_eq!(modelled_weight(find(112, 170).unwrap()), 0.0);
        for (z, n) in [(118, 176), (116, 174), (114, 172), (1, 2), (47, 61)] {
            assert!(modelled_weight(find(z, n).unwrap()) > 0.0, "Z {z} N {n}");
        }
    }
}
