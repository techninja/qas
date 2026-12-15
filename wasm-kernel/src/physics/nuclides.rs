// Nuclide_Table (subatomic-expansion Req 7, 26; design D8, D13, Components
// 2 and 14; tasks 1.4, 11.3).
//
// Two tiers (D13). The Full_Tier (`full`, `physics::nuclides_full`) holds
// every NUBASE2020 ground state and long-lived isomer (4378 rows) with mass,
// half-life, abundance, modes and flags; the Detailed_Tier (`NUCLIDES` and
// the tables below, 60 entries) adds the ENSDF fed levels, γ cascades and β
// spectra of the curated scene set. A Nuclide is named by its Full_Tier row
// index everywhere (`Composition::nuclide`, `find`, `find_state`), and
// `detailed(k)` follows the row's link to its Detailed_Tier entry. Every value
// of a Nuclide with a Detailed_Tier entry comes from that entry (`mass_u`,
// `is_stable`; Req 26.9). The masses agree bit for bit and the stability
// flags agree (`check.js` and this module's tests).
//
// The tables are generated: `scripts/tables/subatomic/build.js` writes
// `reference/nuclides.subatomic.v1.json` (the single source, with per-entry
// citations and uncertainties) and `src/tables/nuclides.inc` from AME2020,
// NUBASE2020 and ENSDF (IAEA LiveChart), and the Full_Tier files from
// `reference/nuclides.full.v1.json`; `scripts/tables/subatomic/check.js`
// fails when an include differs from its JSON. Nothing in the step loop
// reads these tables except through a Composition_API op at the frame
// boundary; the Decay_Engine (task 3.2) will.
//
// Detailed layout: `NUCLIDES` sorted by (Z, A, isomer), except that the
// entries added after the first 57 (task 3.33: ¹²⁸Te, ¹²⁸I, ¹²⁸Xe) follow
// them in their own order, so no earlier index moved; each radioactive entry owns
// `n_modes` consecutive `DECAY_MODES`, each mode `n_levels` consecutive
// `DECAY_LEVELS` (the daughter levels it feeds, branch = fraction of the
// mode), and each level `n_gammas` consecutive `GAMMAS_KEV` (its dominant γ
// cascade) and, for β⁻/β⁺, one `BETA_CDF` row. Energies in keV, masses in u
// (neutral atom), half-lives in s.

/// `half_life_s` of a stable Nuclide.
pub const STABLE: f64 = f64::INFINITY;
/// `DecayLevel::cdf` of a level with no β spectrum (EC, α, IT).
pub const NO_CDF: u16 = u16::MAX;
/// Samples of a β spectrum CDF: T = k·T_max/64, k = 0 … 64.
pub const BETA_CDF_POINTS: usize = 65;

/// Radioactive decay mode (Req 8.2).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DecayKind { BetaMinus, BetaPlus, ElectronCapture, Alpha, Isomeric }

/// One Nuclide: a (Z, N) ground state or isomer.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Nuclide {
    pub sym: &'static str,
    pub z: u8,
    pub n: u16,
    /// 0 = ground state, 1 = first isomer (`e_exc_kev` above it).
    pub isomer: u8,
    pub e_exc_kev: f64,
    /// Neutral-atom mass (u) and its uncertainty.
    pub mass_u: f64,
    pub mass_unc_u: f64,
    /// `STABLE` for a stable Nuclide (uncertainty 0 then).
    pub half_life_s: f64,
    pub half_life_unc_s: f64,
    /// Isotopic abundance (fraction); 0 when not primordial.
    pub abundance: f64,
    pub first_mode: u16,
    pub n_modes: u8,
}

/// One decay mode of a Nuclide.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct DecayMode {
    pub kind: DecayKind,
    /// Index of the daughter in `NUCLIDES`.
    pub daughter: u16,
    /// Fraction of all decays of the parent.
    pub branch: f64,
    pub q_kev: f64,
    pub q_unc_kev: f64,
    pub first_level: u16,
    pub n_levels: u8,
}

/// One daughter level fed by a decay mode.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct DecayLevel {
    pub e_kev: f64,
    /// Fraction of the mode's decays that feed this level.
    pub branch: f64,
    /// β endpoint (Q − E_level), α kinetic energy, or 0 (EC, IT).
    pub particle_kev: f64,
    pub first_gamma: u16,
    pub n_gammas: u8,
    /// Row of `BETA_CDF`, or `NO_CDF`.
    pub cdf: u16,
}

include!("../tables/nuclides.inc");

impl Nuclide {
    /// Mass number Z + N.
    pub fn a(&self) -> u16 { self.z as u16 + self.n }
    /// Stable by its half-life (NUBASE2020 `stbl`), not its mode count: ¹²⁸Te
    /// (2.25 Yy, 2β⁻ only) is radioactive with no Detailed_Tier mode (task
    /// 3.33). Every other entry has modes exactly when it has a half-life.
    pub fn is_stable(&self) -> bool { self.half_life_s == STABLE }
    pub fn modes(&self) -> &'static [DecayMode] {
        let s: &'static [DecayMode] = &DECAY_MODES;
        &s[self.first_mode as usize..self.first_mode as usize + self.n_modes as usize]
    }
}

impl DecayMode {
    pub fn levels(&self) -> &'static [DecayLevel] {
        let s: &'static [DecayLevel] = &DECAY_LEVELS;
        &s[self.first_level as usize..self.first_level as usize + self.n_levels as usize]
    }
}

impl DecayLevel {
    pub fn gammas_kev(&self) -> &'static [f64] {
        let s: &'static [f64] = &GAMMAS_KEV;
        &s[self.first_gamma as usize..self.first_gamma as usize + self.n_gammas as usize]
    }
    pub fn cdf(&self) -> Option<&'static [f64; BETA_CDF_POINTS]> {
        if self.cdf == NO_CDF { None } else { Some(&BETA_CDF[self.cdf as usize]) }
    }
}

pub use super::nuclides_full as full;
/// Full_Tier row of the (Z, N) ground state, if listed (`full::find`, a
/// binary search over the rows of Z).
pub use super::nuclides_full::find;
/// Full_Tier row of the (Z, N) state `isomer` (0 = ground), if listed.
pub use super::nuclides_full::find_state;
/// Full_Tier row of the most abundant isotope of Z (NUBASE2020), if Z has a
/// primordial isotope; for every Element_Table element it has a
/// Detailed_Tier entry.
pub use super::nuclides_full::most_abundant;
/// Full_Tier row of the longest-lived bound ground state of Z.
pub use super::nuclides_full::longest_lived;

/// The Detailed_Tier entry of Full_Tier row k, if it has one (D13).
pub fn detailed(k: u16) -> Option<&'static Nuclide> {
    if full::flags(k) & full::FULL_FLAG_DETAILED == 0 { return None; }
    let links = &full::FULL_TO_DETAILED;
    links.binary_search_by_key(&k, |l| l.0).ok().map(|i| &NUCLIDES[links[i].1 as usize])
}

/// Full_Tier row of Detailed_Tier entry `d` (`NUCLIDES[d]`), for example a
/// Detailed `DecayMode::daughter`. The links are in Full_Tier row order
/// (`detailed` binary-searches them); the entries appended in task 3.33 sit
/// among them by their rows, so this scans the 60 links. It runs for a
/// Detailed decay's daughter and at load, never per pair.
pub fn full_row(d: u16) -> u16 {
    full::FULL_TO_DETAILED.iter().find(|l| l.1 == d).map_or(u16::MAX, |l| l.0)
}

/// Neutral-atom mass (u) of Full_Tier row k: the Detailed_Tier entry's when it
/// has one, else the Full_Tier's (an isomer includes its excitation).
pub fn mass_u(k: u16) -> f64 { detailed(k).map_or_else(|| full::mass_u(k), |e| e.mass_u) }

/// Row k is stable: by its Detailed_Tier entry when it has one, else by the
/// Full_Tier flag (NUBASE2020 `stbl`; ²⁰⁸Pb is stable though it lists an α
/// `?` mode).
pub fn is_stable(k: u16) -> bool { detailed(k).map_or_else(|| full::is_stable(k), |e| e.is_stable()) }

/// (Z, N) has a listed ground state that is not a Particle_Unbound_Nuclide
/// (Req 26.10): a nucleus that holds together for a frame. Any other (Z, N)
/// with 1 ≤ Z ≤ 118 falls apart by Unbound_Breakup (task 3.19).
pub fn is_bound(z: u8, n: u16) -> bool { find(z, n).is_some_and(|k| !full::is_unbound(k)) }

/// Largest Z in the table, 118 (Req 4.3: every Z up to it is representable).
pub fn max_z() -> u8 { full::FULL_MAX_Z }

/// What a teaching reason names for a Particle_Unbound_Nuclide (task 11.4,
/// Req 27.3; design Component 14), read from the Full_Tier so the page needs
/// no table of its own. Until task 3.19 a nucleon op could not land on one;
/// from then on Unbound_Breakup takes it apart, and the hint explains that.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct BoundHint {
    /// The listed ground-state N range of Z (`full::n_range`); a (Z, N)
    /// outside it counts as unbound (Req 27.1).
    pub listed: (u8, u8),
    /// The smallest and largest N of a bound ground state of Z. Past them lie
    /// the proton and the neutron drip line.
    pub bound: (u8, u8),
    /// N of the bound ground state of Z nearest N. Of two at the same
    /// distance, the one towards stability: fewer neutrons when the nucleus
    /// sheds neutrons, more when it sheds protons.
    pub nearest: u8,
    /// What it sheds: +k neutrons or −k protons. For a listed resonance, its
    /// first direct n or p mode (⁴H +1, ⁵H +2, ⁶Be −2); otherwise the side of
    /// the listed range N lies on (+1 above its middle, −1 below).
    pub sheds: i8,
}

/// Nucleons a direct-emission mode kind emits: +k neutrons (n … 4n), −k
/// protons (p … 3p), None for any other kind.
fn direct_emission(code: u8) -> Option<i8> {
    match code {
        full::FULL_KIND_N..=full::FULL_KIND_FOUR_N => Some((code - full::FULL_KIND_N + 1) as i8),
        full::FULL_KIND_P..=full::FULL_KIND_THREE_P => Some(-((code - full::FULL_KIND_P + 1) as i8)),
        _ => None,
    }
}

/// The first direct nucleon emission mode of Full_Tier row `k` (+k
/// neutrons, −k protons), or None. Every listed Particle_Unbound_Nuclide
/// has one (tested); Unbound_Breakup sheds by its sign (task 3.19).
pub fn direct_emission_of(k: u16) -> Option<i8> {
    let first = full::first_mode(k);
    (first..first + full::n_modes(k) as u16).find_map(|m| direct_emission(full::kind(m)))
}

/// The `BoundHint` of (Z, N), or None above Z 118. Scans the rows of Z only
/// (at most 85); called for the Inspector's teaching reason, never in the
/// step loop.
pub fn bound_hint(z: u8, n: u16) -> Option<BoundHint> {
    let listed = full::n_range(z)?;
    let direct = find(z, n).and_then(direct_emission_of);
    let side = if 2 * n as u32 > listed.0 as u32 + listed.1 as u32 { 1 } else { -1 };
    let sheds = direct.unwrap_or(side);
    let dist = |m: u8| (m as i32 - n as i32).abs();
    let (mut bound, mut nearest): (Option<(u8, u8)>, Option<u8>) = (None, None);
    for k in full::rows_of(z).map(|k| k as u16) {
        if full::isomer(k) != 0 || full::is_unbound(k) { continue; }
        let m = full::n(k);
        // The rows ascend in N, so a later row at the same distance has more neutrons.
        bound = Some(bound.map_or((m, m), |(lo, _)| (lo, m)));
        if nearest.map_or(true, |b| dist(m) < dist(b) || (dist(m) == dist(b) && sheds < 0)) { nearest = Some(m); }
    }
    Some(BoundHint { listed, bound: bound?, nearest: nearest?, sheds })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The Detailed_Tier entry of the (Z, N) state `isomer`.
    fn entry(z: u8, n: u16, isomer: u8) -> &'static Nuclide { detailed(find_state(z, n, isomer).unwrap()).unwrap() }

    #[test]
    fn tritium_row_is_the_sourced_one() {
        let t = entry(1, 2, 0);
        assert_eq!((t.sym, t.a(), t.mass_u, t.mass_unc_u), ("H", 3, 3.01604928132, 8e-11));
        assert_eq!(t.half_life_s, 12.32 * (365.24219878 * 86400.0));
        let [m] = t.modes() else { panic!("one mode") };
        assert_eq!((m.kind, m.branch, m.q_kev, m.q_unc_kev), (DecayKind::BetaMinus, 1.0, 18.59202, 0.00006));
        let d = &NUCLIDES[m.daughter as usize];
        assert_eq!((d.sym, d.z, d.n, d.half_life_s), ("He", 2, 1, STABLE));
        let [l] = m.levels() else { panic!("one level") };
        assert_eq!((l.e_kev, l.particle_kev, l.gammas_kev().len()), (0.0, 18.59202, 0));
        let c = l.cdf().unwrap();
        assert_eq!((c[0], c[BETA_CDF_POINTS - 1]), (0.0, 1.0));
        assert!(c.windows(2).all(|w| w[0] <= w[1]));
    }

    #[test]
    fn natural_isotopes_and_isomers() {
        let ab = |z| { let e = detailed(most_abundant(z).unwrap()).unwrap(); (e.sym, e.a()) };
        assert_eq!([ab(1), ab(2), ab(3), ab(6), ab(11), ab(19), ab(26)],
                   [("H", 1), ("He", 4), ("Li", 7), ("C", 12), ("Na", 23), ("K", 39), ("Fe", 56)]);
        let m = entry(11, 13, 1);
        assert_eq!((m.e_exc_kev, m.modes().len()), (472.2074, 2));
        assert!(m.modes().iter().any(|x| x.kind == DecayKind::Isomeric
            && NUCLIDES[x.daughter as usize].isomer == 0 && x.levels()[0].gammas_kev() == [472.2023]));
        assert!(find(6, 5).is_some_and(|k| detailed(k).is_none()), "¹¹C is in the Full_Tier only");
        assert_eq!(max_z(), 118);
    }

    #[test]
    fn the_tiers_link_one_to_one_and_agree() {
        // D13: every Detailed_Tier entry has a Full_Tier row, with the same
        // identity, mass (bit for bit) and stability. The links ascend in the
        // Full_Tier row (`detailed` binary-searches them); the first 57
        // entries were also in Detailed order, and the 3 of task 3.33 follow.
        assert_eq!(full::FULL_TO_DETAILED.len(), NUCLIDES.len());
        assert!(full::FULL_TO_DETAILED.windows(2).all(|w| w[0].0 < w[1].0));
        let mut linked = 0;
        for (d, e) in NUCLIDES.iter().enumerate() {
            let k = full_row(d as u16);
            assert_eq!(full::FULL_TO_DETAILED.iter().filter(|l| l.1 as usize == d).count(), 1);
            assert_eq!((full::z(k), full::n(k) as u16, full::isomer(k)), (e.z, e.n, e.isomer), "{}{}", e.a(), e.sym);
            assert!(std::ptr::eq(detailed(k).unwrap(), e));
            assert_eq!((full::mass_u(k).to_bits(), full::is_stable(k)), (e.mass_u.to_bits(), e.is_stable()), "{}{}", e.a(), e.sym);
            assert_eq!((mass_u(k), is_stable(k)), (e.mass_u, e.is_stable()));
        }
        for k in 0..full::FULL_N_NUCLIDES as u16 { linked += detailed(k).is_some() as usize; }
        assert_eq!(linked, NUCLIDES.len());
        // Task 3.33's entries: ¹²⁸I radioactive with its ENSDF modes, ¹²⁸Xe
        // stable, ¹²⁸Te radioactive (2.25 Yy) with no modelled mode; ¹²⁶I
        // stays Full_Tier only; ⁴H listed but unbound.
        let (i128, xe128, te128) = (find(53, 75).unwrap(), find(54, 74).unwrap(), find(52, 76).unwrap());
        assert_eq!((mass_u(i128), is_stable(i128), mass_u(xe128), is_stable(xe128)), (127.905809355, false, 127.90353075341, true));
        let (i, t) = (detailed(i128).unwrap(), detailed(te128).unwrap());
        assert!((i.half_life_s - 24.99 * 60.0).abs() < 1e-9, "{}", i.half_life_s);
        assert_eq!((i.modes().len(), NUCLIDES[i.modes()[0].daughter as usize].sym), (3, "Xe"));
        assert_eq!((t.is_stable(), is_stable(te128), t.modes().len()), (false, false, 0));
        assert_eq!((NUCLIDES[57].sym, NUCLIDES[58].sym, NUCLIDES[59].sym, full_row(58)), ("Te", "I", "Xe", i128));
        assert!(detailed(find(53, 73).unwrap()).is_none(), "¹²⁶I is in the Full_Tier only");
        assert_eq!((is_bound(53, 75), is_bound(54, 74), is_bound(1, 3), is_bound(2, 0), is_bound(53, 95)),
                   (true, true, false, false, false));
    }

    #[test]
    fn bound_hints_name_the_drip_line_the_nearest_bound_isotope_and_what_is_shed() {
        let h = |z, n| bound_hint(z, n).unwrap();
        let hint = |listed, bound, nearest, sheds| BoundHint { listed, bound, nearest, sheds };
        // ⁴H: past the neutron drip line (³H), sheds one neutron; ⁵H two.
        assert_eq!(h(1, 3), hint((0, 6), (0, 2), 2, 1));
        assert_eq!(h(1, 4).sheds, 2);
        // ⁵He lies between ⁴He and ⁶He: the tie goes to ⁴He, towards stability.
        assert_eq!(h(2, 3), hint((1, 8), (1, 6), 2, 1));
        // ²He is outside the listed range on the proton side; ³He is nearest.
        assert_eq!(h(2, 0), hint((1, 8), (1, 6), 1, -1));
        // ⁹B sheds a proton; of ⁸B and ¹⁰B the tie goes to ¹⁰B.
        assert_eq!((h(5, 4).sheds, h(5, 4).nearest), (-1, 5));
        // ⁸C sheds two protons; ⁹C is the lightest bound carbon.
        assert_eq!((h(6, 2).sheds, h(6, 2).nearest, h(6, 2).bound.0), (-2, 3, 3));
        // ¹⁴⁸I and ¹⁰⁵I lie outside the listed ¹⁰⁶I–¹⁴⁷I.
        assert_eq!(h(53, 95), hint((53, 94), h(53, 95).bound, 94, 1));
        assert_eq!((h(53, 52).sheds, h(53, 52).listed), (-1, (53, 94)));
        assert!(h(53, 52).nearest >= 53 && is_bound(53, h(53, 52).nearest as u16));
        assert_eq!(h(118, 178).nearest, 177, "²⁹⁶Og: ²⁹⁵Og is the heaviest listed");
        assert_eq!(bound_hint(119, 175), None);
        // Every listed resonance sheds by its own direct mode, and every Z has
        // a bound ground state nearest any N.
        for k in 0..full::FULL_N_NUCLIDES as u16 {
            if full::isomer(k) != 0 || !full::is_unbound(k) { continue; }
            let (z, n) = (full::z(k), full::n(k) as u16);
            let b = h(z, n);
            let first = full::first_mode(k);
            assert!((first..first + full::n_modes(k) as u16).any(|m| direct_emission(full::kind(m)) == Some(b.sheds)), "Z {z} N {n}");
            assert!(is_bound(z, b.nearest as u16) && (b.bound.0..=b.bound.1).contains(&b.nearest), "Z {z} N {n}");
        }
        for z in 1..=118 { assert!(bound_hint(z, 0).is_some_and(|b| is_bound(z, b.nearest as u16)), "Z {z}"); }
    }

    #[test]
    fn index_ranges_stay_inside_the_tables() {
        for e in NUCLIDES.iter() {
            for m in e.modes() {
                assert!((m.daughter as usize) < NUCLIDES.len());
                for l in m.levels() {
                    let _ = l.gammas_kev();
                    assert_eq!(l.cdf().is_some(), matches!(m.kind, DecayKind::BetaMinus | DecayKind::BetaPlus));
                }
            }
        }
    }
}
