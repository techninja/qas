// Full_Tier of the Nuclide_Table (subatomic-expansion Req 26, design
// Component 14, D13; task 11.3), read as `physics::nuclides::full`.
//
// `src/tables/nuclides_full.inc` (generated with `nuclides_full.bin` by
// `scripts/tables/subatomic/build.js` from `reference/nuclides.full.v1.json`;
// `check.js` fails on any byte of difference) holds the column offsets, the
// flag bits, the mode kinds, the Detailed_Tier links and `FULL_BLOB`, an
// `include_bytes!` of the blob. Every accessor here reads one little-endian
// value of one column in place (`from_le_bytes` on the static slice): no copy,
// no allocation, and CLI and Wasm read the same bytes.
//
// Rows are sorted by (Z, N, isomer). `rows_of(z)` reads the per-Z first row,
// and `find_state` binary-searches that Z's rows (at most 85), so a lookup is
// O(log n). `n_range(z)` is the contiguous ground-state N range of Z, the
// "listed range" of Req 27.1.
//
// Every value of a Nuclide with a Detailed_Tier row comes from that row
// (D13): `nuclides::mass_u`, `nuclides::is_stable` and `nuclides::detailed`
// apply that rule over these raw columns.
include!("../tables/nuclides_full.inc");

/// u·c² in keV (CODATA 2018: 931 494.102 42 keV, as the table build uses).
pub const U_KEV: f64 = 931_494.102_42;

const NEUTRON: (u8, u8) = (0, 1);
const PROTON: (u8, u8) = (1, 1);
const DEUTERON: (u8, u8) = (1, 2);
const TRITON: (u8, u8) = (1, 3);
const HELION: (u8, u8) = (2, 3);
const ALPHA: (u8, u8) = (2, 4);
/// (Z, A) of each light atom a mode kind emits, by kind code
/// (`scripts/tables/subatomic/fullKinds.js`); electrons balance in the
/// atomic masses, and a cluster record carries its own (Z, A).
static EMITTED: [&[(u8, u8)]; 36] = [
    &[], &[], &[], &[], &[], &[ALPHA], &[], &[], // 0, B-, B+, EC, e+, A, IT, SF
    &[NEUTRON], &[NEUTRON; 2], &[NEUTRON; 3], &[NEUTRON; 4], // n, 2n, 3n, 4n
    &[PROTON], &[PROTON; 2], &[PROTON; 3], &[DEUTERON], &[TRITON], &[HELION], // p, 2p, 3p, d, 3H, 3He
    &[NEUTRON], &[NEUTRON; 2], &[NEUTRON; 3], &[NEUTRON; 4], // B-n … B-4n
    &[PROTON], &[DEUTERON], &[TRITON], &[ALPHA], &[], // B-p, B-d, B-t, B-A, B-SF
    &[PROTON], &[PROTON; 2], &[PROTON; 3], &[ALPHA], &[PROTON, ALPHA], &[], // B+p … B+pA, B+SF
    &[], &[], &[], // 2B-, 2B+, cluster
];

#[inline]
fn byte(at: usize) -> u8 { FULL_BLOB[at] }
#[inline]
fn bytes<const W: usize>(col: usize, k: usize) -> [u8; W] {
    let o = col + k * W;
    let mut b = [0u8; W];
    b.copy_from_slice(&FULL_BLOB[o..o + W]);
    b
}

/// Rows of Z (an empty range above `FULL_MAX_Z`).
pub fn rows_of(z: u8) -> core::ops::Range<usize> {
    if z > FULL_MAX_Z { return 0..0; }
    let first = |z: usize| u16::from_le_bytes(bytes::<2>(FULL_Z_FIRST_AT, z)) as usize;
    first(z as usize)..first(z as usize + 1)
}
/// The contiguous ground-state N range (n_min, n_max) of Z, or None above 118.
pub fn n_range(z: u8) -> Option<(u8, u8)> {
    (z <= FULL_MAX_Z).then(|| (byte(FULL_N_RANGE_AT + 2 * z as usize), byte(FULL_N_RANGE_AT + 2 * z as usize + 1)))
}

pub fn z(k: u16) -> u8 { byte(FULL_Z_AT + k as usize) }
pub fn n(k: u16) -> u8 { byte(FULL_N_AT + k as usize) }
/// NUBASE2020 isomer digit, 0 for the ground state.
pub fn isomer(k: u16) -> u8 { byte(FULL_ISOMER_AT + k as usize) }
pub fn flags(k: u16) -> u16 { u16::from_le_bytes(bytes(FULL_FLAGS_AT, k as usize)) }
/// Neutral-atom mass in u (an isomer includes E_exc/(u c²)), equal to the
/// JSON's f64 bit for bit.
pub fn mass_u(k: u16) -> f64 { i64::from_le_bytes(bytes(FULL_MASS_PU_AT, k as usize)) as f64 / 1e12 }
/// Half-life in s: +∞ stable, NaN none (a limit or an estimate is flagged).
pub fn half_life_s(k: u16) -> f32 { f32::from_le_bytes(bytes(FULL_HALF_LIFE_AT, k as usize)) }
/// Isotopic abundance (fraction), 0 when not primordial.
pub fn abundance(k: u16) -> f32 { f32::from_le_bytes(bytes(FULL_ABUNDANCE_AT, k as usize)) }
pub fn is_stable(k: u16) -> bool { flags(k) & FULL_FLAG_STABLE != 0 }
/// A Particle_Unbound_Nuclide (design Component 14's rule).
pub fn is_unbound(k: u16) -> bool { flags(k) & FULL_FLAG_UNBOUND != 0 }
/// The mass or the half-life is estimated from systematics (Req 26.2).
pub fn is_estimated(k: u16) -> bool { flags(k) & (FULL_FLAG_MASS_ESTIMATED | FULL_FLAG_HL_ESTIMATED) != 0 }

/// Modes of row k: indices `first_mode(k) .. first_mode(k) + n_modes(k)`.
pub fn first_mode(k: u16) -> u16 { u16::from_le_bytes(bytes(FULL_FIRST_MODE_AT, k as usize)) }
pub fn n_modes(k: u16) -> u8 { byte(FULL_N_MODES_AT + k as usize) }
/// `FULL_KIND_*` code of mode m.
pub fn kind(m: u16) -> u8 { byte(FULL_KIND_AT + m as usize) }
/// Fraction of all decays as NUBASE2020 lists it, 0 when unknown.
pub fn branch(m: u16) -> f32 { f32::from_le_bytes(bytes(FULL_BRANCH_AT, m as usize)) }
pub fn mode_flags(m: u16) -> u8 { byte(FULL_MODE_FLAGS_AT + m as usize) }
/// (Z, A) of a `cluster` mode's cluster, (0, 0) for any other kind.
pub fn cluster(m: u16) -> (u8, u8) { (byte(FULL_CLUSTER_Z_AT + m as usize), byte(FULL_CLUSTER_A_AT + m as usize)) }

/// Row of the (Z, N) state `isomer` (0 = ground), by binary search over the
/// rows of Z.
pub fn find_state(z: u8, n: u16, isomer: u8) -> Option<u16> {
    if n > u8::MAX as u16 { return None; }
    let key = (n as u8, isomer);
    let r = rows_of(z);
    let (mut lo, mut hi) = (r.start, r.end);
    while lo < hi {
        let mid = (lo + hi) / 2;
        let k = mid as u16;
        match (self::n(k), self::isomer(k)).cmp(&key) {
            core::cmp::Ordering::Less => lo = mid + 1,
            core::cmp::Ordering::Greater => hi = mid,
            core::cmp::Ordering::Equal => return Some(k),
        }
    }
    None
}
/// Row of the (Z, N) ground state.
pub fn find(z: u8, n: u16) -> Option<u16> { find_state(z, n, 0) }

/// The most abundant isotope of Z (NUBASE2020 abundance), if Z has a
/// primordial one. Scans the rows of Z only.
pub fn most_abundant(z: u8) -> Option<u16> {
    let mut best: Option<u16> = None;
    for k in rows_of(z).map(|k| k as u16) {
        if isomer(k) != 0 || abundance(k) <= 0.0 { continue; }
        if best.map_or(true, |b| abundance(k) > abundance(b)) { best = Some(k); }
    }
    best
}
/// The longest-lived bound ground state of Z (²⁰⁹Po for Po).
pub fn longest_lived(z: u8) -> Option<u16> {
    let mut best: Option<u16> = None;
    for k in rows_of(z).map(|k| k as u16) {
        if isomer(k) != 0 || is_unbound(k) || half_life_s(k).is_nan() { continue; }
        if best.map_or(true, |b| half_life_s(k) > half_life_s(b)) { best = Some(k); }
    }
    best
}

/// Neutral-atom mass of the (Z, A) ground state, if listed.
fn ground_mass(z: i32, a: i32) -> Option<f64> {
    if z < 0 || a < z || z > u8::MAX as i32 { return None; }
    find(z as u8, (a - z) as u16).map(mass_u)
}

/// The light atoms mode kind `code` emits (`EMITTED`), checked against
/// `FULL_KINDS` by the tests.
pub fn emitted(code: u8) -> &'static [(u8, u8)] { EMITTED.get(code as usize).copied().unwrap_or(&[]) }

/// Q-value (keV) of mode m of row k from the record masses: (M_parent −
/// M_daughter − Σ M_emitted)·u c² with neutral-atom masses, so β⁺ and EC
/// both have Q_EC and IT is the excitation energy. The daughter is the
/// ground state the kind's (ΔZ, ΔA) leads to (a cluster record: Z − cluster
/// Z, A − cluster A). None for fission, or for a daughter or emitted atom
/// outside the table (the modes flagged `FULL_MODE_NO_Q`).
pub fn q_kev(k: u16, m: u16) -> Option<f64> {
    let code = kind(m);
    let &(_, _, dz, da, fission) = FULL_KINDS.get((code as usize).checked_sub(1)?)?;
    let (z, a) = (z(k) as i32, z(k) as i32 + n(k) as i32);
    let mut rest = if code == FULL_KIND_CLUSTER {
        let (cz, ca) = cluster(m);
        ground_mass(z - cz as i32, a - ca as i32)? + ground_mass(cz as i32, ca as i32)?
    } else if fission {
        return None;
    } else {
        ground_mass(z + dz as i32, a + da as i32)?
    };
    for &(ez, ea) in emitted(code) { rest += ground_mass(ez as i32, ea as i32)?; }
    Some((mass_u(k) - rest) * U_KEV)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rows_are_grouped_by_z_and_found_by_their_key() {
        assert_eq!((rows_of(0).start, rows_of(FULL_MAX_Z).end, FULL_N_NUCLIDES), (0, FULL_N_NUCLIDES, 4378));
        for z in 0..FULL_MAX_Z { assert_eq!(rows_of(z).end, rows_of(z + 1).start, "Z {z}"); }
        for z in 0..=FULL_MAX_Z {
            let (lo, hi) = n_range(z).unwrap();
            for k in rows_of(z).map(|k| k as u16) { assert_eq!(super::z(k), z); }
            for n in 0..=255u16 {
                let inside = (lo as u16..=hi as u16).contains(&n);
                assert_eq!(find(z, n).is_some(), inside, "Z {z} N {n}: the ground states fill the listed range");
            }
        }
        for k in 0..FULL_N_NUCLIDES as u16 { assert_eq!(find_state(z(k), n(k) as u16, isomer(k)), Some(k)); }
        assert_eq!((n_range(53), n_range(118), n_range(119), rows_of(119)), (Some((53, 94)), Some((175, 177)), None, 0..0));
        assert_eq!((find(2, 0), find(53, 95), find(1, 300), find(119, 175)), (None, None, None, None), "²He, ¹⁴⁸I");
    }

    #[test]
    fn rows_read_the_sourced_values() {
        let i127 = find(53, 74).unwrap();
        assert_eq!((mass_u(i127), is_stable(i127), flags(i127) & FULL_FLAG_DETAILED != 0), (126.904472592, true, true));
        let i128 = find(53, 75).unwrap();
        assert_eq!((mass_u(i128), is_stable(i128), half_life_s(i128), n_modes(i128)), (127.905809355, false, 1499.4, 2));
        let (m0, m1) = (first_mode(i128), first_mode(i128) + 1);
        assert_eq!([(kind(m0), branch(m0)), (kind(m1), branch(m1))],
                   [(FULL_KIND_BETA_MINUS, 0.931), (FULL_KIND_BETA_PLUS_EC, 0.069)]);
        let xe128 = find(54, 74).unwrap();
        assert_eq!((mass_u(xe128), is_stable(xe128), abundance(xe128)), (127.90353075341, true, 0.0191));
        let h4 = find(1, 3).unwrap();
        assert!(is_unbound(h4) && !is_stable(h4) && !is_estimated(h4));
        assert!(is_stable(find(82, 126).unwrap()), "²⁰⁸Pb is stable though NUBASE2020 lists an α '?' mode");
        assert_eq!(find_state(35, 44, 1).map(isomer), Some(1), "⁷⁹ᵐBr");
        assert_eq!((most_abundant(82).map(n), longest_lived(84).map(n), most_abundant(84)), (Some(126), Some(125), None));
        assert!(is_estimated(find(118, 177).unwrap()), "²⁹⁵Og's mass is estimated");
    }

    #[test]
    fn q_values_follow_from_the_masses() {
        let q = |z: u8, n: u16, mode: u16| q_kev(find(z, n).unwrap(), first_mode(find(z, n).unwrap()) + mode).unwrap();
        // AME2020 values and uncertainties (reference/nuclides.full.v1.json), within 1 eV plus it.
        for (z, n, mode, want, unc) in [(53u8, 75u16, 0u16, 2122.5041, 3.6211), (53, 75, 1, 1255.7634, 3.6807),
                                        (1, 3, 0, 1600.0, 100.0), (84, 125, 0, 4979.2314, 1.3608),
                                        (84, 125, 1, 1892.5741, 1.5635), (1, 2, 0, 18.59202, 0.00006)] {
            assert!((q(z, n, mode) - want).abs() <= 1e-3 + unc, "Z {z} N {n} mode {mode}: {}", q(z, n, mode));
        }
        let mut with_q = 0;
        for k in 0..FULL_N_NUCLIDES as u16 {
            for m in first_mode(k)..first_mode(k) + n_modes(k) as u16 {
                let no_q = mode_flags(m) & FULL_MODE_NO_Q != 0;
                assert_eq!(q_kev(k, m).is_none(), no_q, "row {k} mode {m} kind {}", kind(m));
                with_q += !no_q as usize;
            }
        }
        assert_eq!(with_q, FULL_N_MODES - 314, "305 fission items and 9 daughters outside the table have no Q");
    }

    #[test]
    fn emitted_atoms_conserve_charge_and_nucleons() {
        for &(code, key, dz, da, fission) in FULL_KINDS.iter() {
            if fission || code == FULL_KIND_CLUSTER { continue; }
            let beta = if key.starts_with("2B-") { 2 } else if key.starts_with("2B+") { -2 }
                       else if key.starts_with("B-") { 1 } else if key.starts_with("B+") || key == "EC" || key == "e+" { -1 }
                       else { 0 };
            let (ez, ea) = emitted(code).iter().fold((0, 0), |(z, a), &(ez, ea)| (z + ez as i32, a + ea as i32));
            assert_eq!((dz as i32, da as i32), (beta - ez, -ea), "{key}");
        }
    }
}
