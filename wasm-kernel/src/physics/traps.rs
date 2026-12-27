// QAS physics — Traps: kernel-applied external spring forces (canvas-first-ui
// design "Kernel Traps" and §18, Req 6.2–6.4, 6.7, 10.1, 12.1, 12.7, 27.4).
//
// A Trap pulls one atom (single trap, kind 0) or the centre of mass of a
// group of atoms (group trap, kind 1) toward a target (tx, ty) in the x–y
// plane with the capped, optionally damped spring force
//
//   G = −k·d − c·(v − v_target),
//   F = G             when |G| ≤ cap,
//   F = cap·G/|G|     otherwise,
//
// where d is the minimum image of (x − target) in the periodic box and v the
// atom velocity (single) or the centre-of-mass velocity Σm_i·v_i/M (group).
// z is free. k is in kJ/mol/pm², cap in kJ/mol/pm (1 kJ/mol/pm ≈ 1.66 nN),
// the damping c in u/fs (kJ/mol·fs/pm²), v_target = (vtx, vty) in pm/fs.
// The target does not move between commands; v_target only sets the
// velocity the damping pulls toward. With c = 0 the damping term is skipped
// (no velocity is read, no float operation added), so an undamped trap is
// the capped spring F = clamp(−k·d, cap) bit for bit (Req 12.7).
//
// `baoab_substeps` calls `apply_traps` after zeroing the force accumulators
// and before each `accumulate_forces` call, so the Trap force enters the B
// kicks like any other force. Trapped atoms stay in the B, A and O steps:
// they jitter and are thermostatted. A group trap gives each member the force
// m_i·F/M (m_i = max(mass, 1), the integrator's mass), so every member gets the
// same acceleration F/M, the forces sum to F, and the net internal force is
// zero: the group translates without stressing its bonds.
//
// External_Work (`st.ext_work`, kJ/mol) is the trapezoid estimate of ∫F·dx
// between consecutive applications, ½(F_prev + F)·(x − x_prev), with the
// minimum-image displacement of the atom (single) or the centre of mass
// (group) and F the full damped, capped force, so it counts the damping
// work (Req 27.8). For a fixed target and an undamped, uncapped spring it
// equals −Δ(½k|d|²).
//
// Row layout (`TRAP_STRIDE` f64): kind, k, cap, tx, ty, active, arg0, arg1,
// px, py, fx, fy, c, vtx, vty. Single: arg0 = slot. Group: arg0 = first
// member index in `st.trap_members`, arg1 = member count. (px, py) is the
// previous application point (NaN before the first) and (fx, fy) the force
// applied there. An inactive row is all zero.
//
// Nothing here allocates. With no active trap (`n_traps == 0`) `apply_traps`
// is not called, so the force accumulators and the trajectory are unchanged.
use super::types::*;

pub const TRAP_KIND:   usize = 0;
pub const TRAP_K:      usize = 1;
pub const TRAP_CAP:    usize = 2;
pub const TRAP_TX:     usize = 3;
pub const TRAP_TY:     usize = 4;
pub const TRAP_ACTIVE: usize = 5;
pub const TRAP_ARG0:   usize = 6;
pub const TRAP_ARG1:   usize = 7;
pub const TRAP_PX:     usize = 8;
pub const TRAP_PY:     usize = 9;
pub const TRAP_FX:     usize = 10;
pub const TRAP_FY:     usize = 11;
pub const TRAP_C:      usize = 12;
pub const TRAP_VTX:    usize = 13;
pub const TRAP_VTY:    usize = 14;

pub const KIND_SINGLE: f64 = 0.0;
pub const KIND_GROUP:  f64 = 1.0;

/// The optional damping of a Trap (Req 12.7, 27.4): coefficient `c` in u/fs
/// (kJ/mol·fs/pm²) and the target velocity (`vtx`, `vty`) in pm/fs.
/// `Damping::NONE` is the undamped capped spring.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Damping {
    pub c:   f64,
    pub vtx: f64,
    pub vty: f64,
}

impl Damping {
    /// No damping: c = 0, v_target = 0.
    pub const NONE: Damping = Damping { c: 0.0, vtx: 0.0, vty: 0.0 };
    /// c finite and ≥ 0, target velocity finite.
    fn ok(&self) -> bool {
        self.c.is_finite() && self.c >= 0.0 && self.vtx.is_finite() && self.vty.is_finite()
    }
}

/// k and cap finite and ≥ 0, target finite, damping valid.
fn params_ok(k: f64, cap: f64, tx: f64, ty: f64, damp: &Damping) -> bool {
    k.is_finite() && cap.is_finite() && tx.is_finite() && ty.is_finite() && k >= 0.0 && cap >= 0.0
        && damp.ok()
}

/// Write the row's spring and damping columns and mark it active. A row that
/// already holds the same trap (same kind and atoms) keeps its External_Work
/// bookkeeping, so moving the target does not lose a work segment.
#[allow(clippy::too_many_arguments)]
fn write_row(st: &mut State, trap_id: usize, kind: f64, arg0: f64, arg1: f64, same: bool,
             k: f64, cap: f64, tx: f64, ty: f64, damp: Damping) {
    let b = trap_id * TRAP_STRIDE;
    let r = &mut st.traps[b..b + TRAP_STRIDE];
    r[TRAP_KIND] = kind;
    r[TRAP_K] = k;
    r[TRAP_CAP] = cap;
    r[TRAP_TX] = tx;
    r[TRAP_TY] = ty;
    r[TRAP_ACTIVE] = 1.0;
    r[TRAP_ARG0] = arg0;
    r[TRAP_ARG1] = arg1;
    r[TRAP_C] = damp.c;
    r[TRAP_VTX] = damp.vtx;
    r[TRAP_VTY] = damp.vty;
    if !same {
        r[TRAP_PX] = f64::NAN;
        r[TRAP_PY] = f64::NAN;
        r[TRAP_FX] = 0.0;
        r[TRAP_FY] = 0.0;
    }
    st.n_traps = st.n_traps.max(trap_id + 1);
}

/// Set or update single trap `trap_id` on atom `slot`: spring constant `k`,
/// Force_Cap `cap`, target (tx, ty) in pm, no damping. Returns false and
/// changes nothing when `trap_id ≥ MAX_TRAPS`, the slot is not active, or a
/// parameter is non-finite or negative.
pub fn set_trap(st: &mut State, trap_id: usize, slot: usize, k: f64, cap: f64, tx: f64, ty: f64) -> bool {
    set_trap_damped(st, trap_id, slot, k, cap, tx, ty, Damping::NONE)
}

/// `set_trap` with the damping `damp` (Req 12.7, 27.2). Also returns false,
/// changing nothing, when `damp.c` is negative or a damping value is not
/// finite. `Damping::NONE` is exactly `set_trap`.
#[allow(clippy::too_many_arguments)]
pub fn set_trap_damped(st: &mut State, trap_id: usize, slot: usize, k: f64, cap: f64, tx: f64, ty: f64,
                       damp: Damping) -> bool {
    if trap_id >= MAX_TRAPS || slot >= MAX_ATOMS || !st.active[slot] || !params_ok(k, cap, tx, ty, &damp) {
        return false;
    }
    let b = trap_id * TRAP_STRIDE;
    let same = st.traps[b + TRAP_ACTIVE] != 0.0
        && st.traps[b + TRAP_KIND] == KIND_SINGLE
        && st.traps[b + TRAP_ARG0] == slot as f64;
    write_row(st, trap_id, KIND_SINGLE, slot as f64, 0.0, same, k, cap, tx, ty, damp);
    true
}

/// Set or update group trap `trap_id` on the atoms `member_slots` (a whole
/// molecule): the capped spring acts on their centre of mass and is shared
/// in proportion to mass. Slots that are out of range, inactive, or repeated
/// are dropped, and at most `MAX_TRAP_MEMBERS` are kept. Returns false and
/// changes nothing when no member is left, `trap_id ≥ MAX_TRAPS`, or a
/// parameter is non-finite or negative.
pub fn set_group_trap(st: &mut State, trap_id: usize, member_slots: &[u32], k: f64, cap: f64,
                      tx: f64, ty: f64) -> bool {
    set_group_trap_damped(st, trap_id, member_slots, k, cap, tx, ty, Damping::NONE)
}

/// `set_group_trap` with the damping `damp` on the centre-of-mass velocity
/// (Req 27.3). Also returns false, changing nothing, for an invalid `damp`.
#[allow(clippy::too_many_arguments)]
pub fn set_group_trap_damped(st: &mut State, trap_id: usize, member_slots: &[u32], k: f64, cap: f64,
                             tx: f64, ty: f64, damp: Damping) -> bool {
    if trap_id >= MAX_TRAPS || !params_ok(k, cap, tx, ty, &damp) { return false; }
    let mut buf = [0u32; MAX_TRAP_MEMBERS];
    let mut n = 0;
    for &s in member_slots {
        if n == MAX_TRAP_MEMBERS { break; }
        let i = s as usize;
        if i >= MAX_ATOMS || !st.active[i] || buf[..n].contains(&s) { continue; }
        buf[n] = s;
        n += 1;
    }
    if n == 0 { return false; }
    let start = trap_id * MAX_TRAP_MEMBERS;
    let b = trap_id * TRAP_STRIDE;
    let same = st.traps[b + TRAP_ACTIVE] != 0.0
        && st.traps[b + TRAP_KIND] == KIND_GROUP
        && st.traps[b + TRAP_ARG1] == n as f64
        && st.trap_members[start..start + n] == buf[..n];
    st.trap_members[start..start + n].copy_from_slice(&buf[..n]);
    st.trap_members[start + n..start + MAX_TRAP_MEMBERS].fill(0);
    write_row(st, trap_id, KIND_GROUP, start as f64, n as f64, same, k, cap, tx, ty, damp);
    true
}

/// Clear trap `trap_id` (zero its row and members). Atom positions and
/// velocities are not touched: the atom keeps its current velocity.
pub fn clear_trap(st: &mut State, trap_id: usize) {
    if trap_id >= MAX_TRAPS { return; }
    st.traps[trap_id * TRAP_STRIDE..(trap_id + 1) * TRAP_STRIDE].fill(0.0);
    st.trap_members[trap_id * MAX_TRAP_MEMBERS..(trap_id + 1) * MAX_TRAP_MEMBERS].fill(0);
    while st.n_traps > 0 && st.traps[(st.n_traps - 1) * TRAP_STRIDE + TRAP_ACTIVE] == 0.0 {
        st.n_traps -= 1;
    }
}

/// Drop atom `slot` from every trap (the atom is removed): a single trap on
/// it is cleared, a group trap loses the member (member order kept) and is
/// cleared when no member is left. A group that loses a member restarts its
/// External_Work segment, because its centre of mass jumps. Call it when the
/// slot is deactivated, so an atom later added into the slot never inherits
/// a trap. Does nothing when no trap holds the slot.
pub fn forget_atom(st: &mut State, slot: usize) {
    if slot >= MAX_ATOMS { return; }
    for t in 0..st.n_traps {
        let b = t * TRAP_STRIDE;
        if st.traps[b + TRAP_ACTIVE] == 0.0 { continue; }
        if st.traps[b + TRAP_KIND] == KIND_SINGLE {
            if st.traps[b + TRAP_ARG0] == slot as f64 { clear_trap(st, t); }
            continue;
        }
        let start = st.traps[b + TRAP_ARG0] as usize;
        let n = st.traps[b + TRAP_ARG1] as usize;
        let members = &mut st.trap_members[start..start + n];
        // `set_group_trap` drops repeats, so the slot appears at most once.
        let Some(p) = members.iter().position(|&s| s as usize == slot) else { continue };
        if n == 1 {
            clear_trap(st, t);
            continue;
        }
        members.copy_within(p + 1.., p);
        members[n - 1] = 0;
        let r = &mut st.traps[b..b + TRAP_STRIDE];
        r[TRAP_ARG1] = (n - 1) as f64;
        r[TRAP_PX] = f64::NAN;
        r[TRAP_PY] = f64::NAN;
        r[TRAP_FX] = 0.0;
        r[TRAP_FY] = 0.0;
    }
}

/// Capped spring force toward the target for the displacement (dx, dy) =
/// x − target, taken as its minimum image in the w × h box. It is
/// `capped_damped` with c = 0.
#[inline]
pub fn capped_spring(k: f64, cap: f64, dx: f64, dy: f64, w: f64, h: f64) -> (f64, f64) {
    capped_damped(k, cap, 0.0, (dx, dy), (0.0, 0.0), w, h)
}

/// Capped damped trap force clamp(−k·d − c·dv, cap) for the displacement
/// d = (dx, dy) = x − target (its minimum image in the w × h box) and the
/// velocity difference dv = v − v_target. With c = 0 the damping term is
/// skipped and dv is not read, so the result is the undamped capped spring
/// bit for bit (Req 12.7).
#[inline]
pub fn capped_damped(k: f64, cap: f64, c: f64, d: (f64, f64), dv: (f64, f64), w: f64, h: f64) -> (f64, f64) {
    let (dx, dy, _) = mic(d.0, d.1, 0.0, w, h, 0.0);
    let (mut fx, mut fy) = (-k * dx, -k * dy);
    if c != 0.0 {
        fx -= c * dv.0;
        fy -= c * dv.1;
    }
    let f2 = fx * fx + fy * fy;
    if f2 > cap * cap {
        let s = cap / f2.sqrt();
        (fx * s, fy * s)
    } else {
        (fx, fy)
    }
}

/// Add ½(F_prev + F)·(x − x_prev) to `st.ext_work` (none before the first
/// application) and store (x, F) as the row's previous point.
fn record_work(st: &mut State, b: usize, x: f64, y: f64, fx: f64, fy: f64) {
    let (px, py) = (st.traps[b + TRAP_PX], st.traps[b + TRAP_PY]);
    if !px.is_nan() {
        let (dx, dy, _) = mic(x - px, y - py, 0.0, st.width_pm, st.height_pm, 0.0);
        st.ext_work += 0.5 * ((st.traps[b + TRAP_FX] + fx) * dx + (st.traps[b + TRAP_FY] + fy) * dy);
    }
    st.traps[b + TRAP_PX] = x;
    st.traps[b + TRAP_PY] = y;
    st.traps[b + TRAP_FX] = fx;
    st.traps[b + TRAP_FY] = fy;
}

/// Add every active trap's force to the force accumulators (`atoms[b+6..8]`)
/// and accumulate External_Work. Called by `baoab_substeps` before each
/// `accumulate_forces` call, only when `n_traps > 0`. Inactive atoms are
/// skipped (no force, no work).
pub fn apply_traps(st: &mut State) {
    let (w, h) = (st.width_pm, st.height_pm);
    for t in 0..st.n_traps {
        let b = t * TRAP_STRIDE;
        if st.traps[b + TRAP_ACTIVE] == 0.0 { continue; }
        let (k, cap) = (st.traps[b + TRAP_K], st.traps[b + TRAP_CAP]);
        let (tx, ty) = (st.traps[b + TRAP_TX], st.traps[b + TRAP_TY]);
        // Damping: velocities are read only when c ≠ 0 (Req 12.7).
        let (c, vtx, vty) = (st.traps[b + TRAP_C], st.traps[b + TRAP_VTX], st.traps[b + TRAP_VTY]);
        let damped = c != 0.0;
        if st.traps[b + TRAP_KIND] == KIND_SINGLE {
            let i = st.traps[b + TRAP_ARG0] as usize;
            if i >= MAX_ATOMS || !st.active[i] { continue; }
            let (x, y) = (st.atoms[i * ATOM_STRIDE], st.atoms[i * ATOM_STRIDE + 1]);
            let dv = if damped {
                (st.atoms[i * ATOM_STRIDE + 3] - vtx, st.atoms[i * ATOM_STRIDE + 4] - vty)
            } else {
                (0.0, 0.0)
            };
            let (fx, fy) = capped_damped(k, cap, c, (x - tx, y - ty), dv, w, h);
            st.atoms[i * ATOM_STRIDE + 6] += fx;
            st.atoms[i * ATOM_STRIDE + 7] += fy;
            record_work(st, b, x, y, fx, fy);
        } else {
            let start = st.traps[b + TRAP_ARG0] as usize;
            let n = st.traps[b + TRAP_ARG1] as usize;
            let members = &st.trap_members[start..start + n];
            // Centre of mass from minimum-image offsets to the first active
            // member; its velocity Σm·v / M only for a damped trap.
            let (mut rx, mut ry, mut m_tot, mut sx, mut sy) = (0.0, 0.0, 0.0, 0.0, 0.0);
            let (mut px, mut py) = (0.0, 0.0);
            for &s in members {
                let i = s as usize;
                if !st.active[i] { continue; }
                let (x, y) = (st.atoms[i * ATOM_STRIDE], st.atoms[i * ATOM_STRIDE + 1]);
                if m_tot == 0.0 { (rx, ry) = (x, y); }
                let (dx, dy, _) = mic(x - rx, y - ry, 0.0, w, h, 0.0);
                let m = st.atoms[i * ATOM_STRIDE + 9].max(1.0);
                sx += m * dx;
                sy += m * dy;
                m_tot += m;
                if damped {
                    px += m * st.atoms[i * ATOM_STRIDE + 3];
                    py += m * st.atoms[i * ATOM_STRIDE + 4];
                }
            }
            if m_tot == 0.0 { continue; }
            let (cx, cy) = (rx + sx / m_tot, ry + sy / m_tot);
            let dv = if damped { (px / m_tot - vtx, py / m_tot - vty) } else { (0.0, 0.0) };
            let (fx, fy) = capped_damped(k, cap, c, (cx - tx, cy - ty), dv, w, h);
            let (ax, ay) = (fx / m_tot, fy / m_tot);
            for &s in &st.trap_members[start..start + n] {
                let i = s as usize;
                if !st.active[i] { continue; }
                let m = st.atoms[i * ATOM_STRIDE + 9].max(1.0);
                st.atoms[i * ATOM_STRIDE + 6] += m * ax;
                st.atoms[i * ATOM_STRIDE + 7] += m * ay;
            }
            record_work(st, b, cx, cy, fx, fy);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::{add_impulse, step_frame_inner, total_ke};

    /// Empty State (box 2000 × 1200 pm) with atoms (x, y, mass) in slots 0..n.
    fn atoms_state(atoms: &[(f64, f64, f64)]) -> State {
        let mut st = State::new();
        for (i, &(x, y, m)) in atoms.iter().enumerate() {
            let b = i * ATOM_STRIDE;
            st.atoms[b] = x;
            st.atoms[b + 1] = y;
            st.atoms[b + 9] = m;
            st.active[i] = true;
        }
        st.rebuild_slots();
        st
    }
    fn force(st: &State, i: usize) -> (f64, f64, f64) {
        let b = i * ATOM_STRIDE;
        (st.atoms[b + 6], st.atoms[b + 7], st.atoms[b + 8])
    }
    fn loaded(id: &str) -> State {
        let mut st = State::new();
        assert!(crate::scenes::load_scene_by_id(&mut st, id), "scene {id}");
        st
    }
    fn bits(v: &[f64]) -> Vec<u64> { v.iter().map(|x| x.to_bits()).collect() }

    #[test]
    fn single_trap_force_is_the_capped_spring() {
        // |k·d| = 0.5·10 = 5 ≤ cap: exactly −k·d.
        let mut st = atoms_state(&[(1000.0, 600.0, 1.008)]);
        assert!(set_trap(&mut st, 0, 0, 0.5, 10.0, 1006.0, 592.0));
        apply_traps(&mut st);
        assert_eq!(force(&st, 0), (-0.5 * (1000.0 - 1006.0), -0.5 * (600.0 - 592.0), 0.0));
        // Above the cap: magnitude cap, along −d (targets within half a box).
        for &(tx, ty, cap) in &[(1900.0, 100.0, 0.03), (400.0, 1100.0, 1.5), (1000.0, 1199.0, 0.0)] {
            let mut st = atoms_state(&[(1000.0, 600.0, 1.008)]);
            assert!(set_trap(&mut st, 5, 0, 0.5, cap, tx, ty));
            apply_traps(&mut st);
            let (fx, fy, fz) = force(&st, 0);
            let (dx, dy) = (1000.0 - tx, 600.0 - ty);
            let f = (fx * fx + fy * fy).sqrt();
            assert!(f <= cap * (1.0 + 1e-12) && (f - cap).abs() <= 1e-12 * cap, "|F| {f} cap {cap}");
            assert_eq!(fz, 0.0);
            if cap > 0.0 {
                assert!(fx * dx + fy * dy < 0.0, "F points toward the target");
                assert!((fx * dy - fy * dx).abs() <= 1e-12 * f * (dx * dx + dy * dy).sqrt(), "F parallel to d");
            }
        }
        // Across the x seam the trap pulls toward the nearest image.
        let mut st = atoms_state(&[(50.0, 600.0, 1.008)]);
        assert!(set_trap(&mut st, 0, 0, 0.5, 1000.0, 1950.0, 600.0));
        apply_traps(&mut st);
        assert_eq!(force(&st, 0).0, -0.5 * 100.0);
    }

    #[test]
    fn invalid_trap_arguments_change_nothing() {
        let mut st = atoms_state(&[(1000.0, 600.0, 1.008)]);
        assert!(!set_trap(&mut st, MAX_TRAPS, 0, 0.5, 1.5, 0.0, 0.0));
        assert!(!set_trap(&mut st, 0, 1, 0.5, 1.5, 0.0, 0.0), "inactive slot");
        assert!(!set_trap(&mut st, 0, MAX_ATOMS, 0.5, 1.5, 0.0, 0.0));
        assert!(!set_trap(&mut st, 0, 0, -0.5, 1.5, 0.0, 0.0));
        assert!(!set_trap(&mut st, 0, 0, 0.5, f64::NAN, 0.0, 0.0));
        assert!(!set_trap(&mut st, 0, 0, 0.5, 1.5, f64::INFINITY, 0.0));
        assert!(!set_group_trap(&mut st, 0, &[1, 2, 600], 0.5, 1.5, 0.0, 0.0), "no active member");
        assert_eq!(st.n_traps, 0);
        assert!(st.traps.iter().all(|&x| x == 0.0));
    }

    #[test]
    fn group_trap_is_mass_weighted_with_zero_internal_force() {
        // H, O, C straddling the x seam, plus an atom outside the group.
        let pos = [(1990.0, 600.0, 1.008), (30.0, 610.0, 15.999), (1960.0, 570.0, 12.011), (900.0, 300.0, 39.948)];
        let mut st = atoms_state(&pos);
        // Repeated and inactive slots are dropped.
        assert!(set_group_trap(&mut st, 2, &[0, 1, 1, 2, 7, 600], 0.5, 1.5, 300.0, 900.0));
        assert_eq!(st.traps[2 * TRAP_STRIDE + TRAP_ARG1], 3.0);
        assert_eq!(st.n_traps, 3);
        apply_traps(&mut st);
        let m_tot = 1.008 + 15.999 + 12.011;
        // Expected centre of mass by minimum image from the first member.
        let cx = 1990.0 + (15.999 * 40.0 + 12.011 * -30.0) / m_tot;
        let cy = 600.0 + (15.999 * 10.0 + 12.011 * -30.0) / m_tot;
        let (fx, fy) = capped_spring(0.5, 1.5, cx - 300.0, cy - 900.0, 2000.0, 1200.0);
        assert!(fx > 0.0, "pulled across the seam toward the near image of the target");
        let (sx, sy) = (0..3).fold((0.0, 0.0), |(a, b), i| (a + force(&st, i).0, b + force(&st, i).1));
        assert!((sx - fx).abs() <= 1e-12 && (sy - fy).abs() <= 1e-12, "Σf ({sx}, {sy}) vs F ({fx}, {fy})");
        assert!(((fx * fx + fy * fy).sqrt() - 1.5).abs() <= 1e-12);
        for (i, &(_, _, m)) in pos[..3].iter().enumerate() {
            let (f_x, f_y, f_z) = force(&st, i);
            // Same acceleration F/M for every member: no internal force.
            assert!((f_x / m - fx / m_tot).abs() <= 1e-15 && (f_y / m - fy / m_tot).abs() <= 1e-15, "member {i}");
            assert!((f_x - m * sx / m_tot).abs() <= 1e-14 && (f_y - m * sy / m_tot).abs() <= 1e-14, "member {i}");
            assert_eq!(f_z, 0.0);
        }
        assert_eq!(force(&st, 3), (0.0, 0.0, 0.0), "non-member untouched");
    }

    #[test]
    fn clearing_keeps_position_and_velocity() {
        let mut st = loaded("knallgas");
        let (w, h) = (st.width_pm, st.height_pm);
        let s0 = st.slots[0];
        assert!(set_trap(&mut st, 0, s0, 0.5, 1.5, 0.1 * w, 0.1 * h));
        let group: Vec<u32> = st.slots[1..4].iter().map(|&i| i as u32).collect();
        assert!(set_group_trap(&mut st, 7, &group, 0.5, 1.5, 0.9 * w, 0.9 * h));
        assert_eq!(st.n_traps, 8);
        for _ in 0..10 { step_frame_inner(&mut st); }
        assert!(st.ext_work.is_finite() && st.ext_work != 0.0, "trap work {}", st.ext_work);
        assert_eq!(st.obs[OBS_EXT_WORK], st.ext_work);
        let before = bits(&st.atoms);
        clear_trap(&mut st, 7);
        assert_eq!(st.n_traps, 1);
        clear_trap(&mut st, 0);
        assert_eq!(st.n_traps, 0);
        assert_eq!(bits(&st.atoms), before, "no teleport, no velocity reset");
        assert!(st.traps.iter().all(|&x| x == 0.0) && st.trap_members.iter().all(|&s| s == 0));
        let v = &st.atoms[s0 * ATOM_STRIDE + 3..s0 * ATOM_STRIDE + 6];
        assert!(v.iter().any(|&c| c != 0.0), "released atom keeps a velocity");
    }

    #[test]
    fn no_trap_keeps_ext_work_zero_and_trajectory_unchanged() {
        let mut a = loaded("knallgas");
        let mut b = loaded("knallgas");
        // A trap set and cleared before any step leaves nothing behind.
        let s = b.slots[0];
        assert!(set_trap(&mut b, 3, s, 0.5, 1.5, 10.0, 10.0));
        clear_trap(&mut b, 3);
        for _ in 0..20 {
            step_frame_inner(&mut a);
            step_frame_inner(&mut b);
        }
        assert_eq!(bits(&a.atoms), bits(&b.atoms));
        assert_eq!(bits(&a.obs), bits(&b.obs));
        for st in [&a, &b] {
            assert_eq!((st.n_traps, st.ext_work, st.obs[OBS_EXT_WORK]), (0, 0.0, 0.0));
        }
    }

    #[test]
    fn removed_atom_leaves_no_trap_on_its_slot() {
        let pos = [(1000.0, 600.0, 1.008), (1100.0, 600.0, 15.999), (1200.0, 650.0, 12.011), (900.0, 300.0, 1.008)];
        let mut st = atoms_state(&pos);
        assert!(set_trap(&mut st, 0, 3, 0.5, 1.5, 500.0, 500.0));
        assert!(set_group_trap(&mut st, 4, &[0, 1, 2], 0.5, 1.5, 300.0, 900.0));
        assert!(set_group_trap(&mut st, 9, &[2], 0.5, 1.5, 300.0, 900.0));
        apply_traps(&mut st);
        apply_traps(&mut st); // group 4 now has a previous point
        // Removing a group member drops it, keeps the order, restarts the work segment.
        st.active[1] = false;
        forget_atom(&mut st, 1);
        let g = 4 * TRAP_STRIDE;
        assert_eq!((st.traps[g + TRAP_ACTIVE], st.traps[g + TRAP_ARG1]), (1.0, 2.0));
        assert_eq!(&st.trap_members[4 * MAX_TRAP_MEMBERS..4 * MAX_TRAP_MEMBERS + 3], &[0, 2, 0]);
        assert!(st.traps[g + TRAP_PX].is_nan() && st.traps[g + TRAP_FX] == 0.0);
        // The last member of a group, and a single trap's atom, clear the trap.
        st.active[2] = false;
        forget_atom(&mut st, 2);
        assert_eq!(st.traps[9 * TRAP_STRIDE + TRAP_ACTIVE], 0.0);
        assert_eq!(st.n_traps, 5, "group 4 still active");
        st.active[3] = false;
        forget_atom(&mut st, 3);
        assert_eq!(st.traps[TRAP_ACTIVE], 0.0);
        st.active[0] = false;
        forget_atom(&mut st, 0);
        assert_eq!(st.n_traps, 0);
        assert!(st.traps.iter().all(|&x| x == 0.0) && st.trap_members.iter().all(|&s| s == 0));
        // A new atom in a freed slot feels no force.
        st.active[3] = true;
        st.atoms[3 * ATOM_STRIDE + 6..3 * ATOM_STRIDE + 9].fill(0.0);
        st.rebuild_slots();
        apply_traps(&mut st);
        assert_eq!(force(&st, 3), (0.0, 0.0, 0.0));
    }

    #[test]
    fn scene_load_resets_traps_and_ext_work() {
        let mut st = loaded("knallgas");
        let s = st.slots[0];
        assert!(set_trap(&mut st, 2, s, 0.5, 1.5, 10.0, 10.0));
        let group: Vec<u32> = st.slots[1..4].iter().map(|&i| i as u32).collect();
        assert!(set_group_trap(&mut st, 6, &group, 0.5, 1.5, 900.0, 900.0));
        for _ in 0..3 { step_frame_inner(&mut st); }
        assert!(st.ext_work != 0.0);
        assert!(crate::scenes::load_scene_by_id(&mut st, "knallgas"));
        assert_eq!((st.n_traps, st.ext_work), (0, 0.0));
        assert!(st.traps.iter().all(|&x| x == 0.0) && st.trap_members.iter().all(|&s| s == 0));
    }

    #[test]
    fn impulse_work_is_the_kinetic_energy_change() {
        let mut st = loaded("knallgas");
        for _ in 0..3 { step_frame_inner(&mut st); }
        let s = st.slots[2];
        let ke0 = total_ke(&st);
        add_impulse(&mut st, s, 3.0, -2.0);
        let dke = total_ke(&st) - ke0;
        assert!(dke != 0.0 && (st.ext_work - dke).abs() <= 1e-9 * ke0.abs().max(1.0), "W {} ΔKE {dke}", st.ext_work);
        let w = st.ext_work;
        add_impulse(&mut st, MAX_ATOMS, 3.0, -2.0);
        assert_eq!(st.ext_work, w, "an invalid slot adds no work");
    }
}
