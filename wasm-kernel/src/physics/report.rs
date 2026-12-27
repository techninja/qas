// QAS physics — Bond_Reporter (Req 9).
//
// The reporter turns continuous BO(r) into the reported bond list with
// hysteresis: an unreported pair is reported once BO > cfg.report_on, and a
// reported pair stays reported until BO < cfg.report_off. Each pair has a
// reported flag in `st.reported` (upper-triangle bitset). Unreported pairs with
// report_off ≤ BO ≤ report_on are Transition_Pairs, written to `st.transitions`.
//
// The reporter writes only `bonds`, `events`, and `transitions` (plus its own
// bitsets). Force code never reads any of them (Req 9.6).
use super::types::*;
use super::forces::cell_pair_list;

/// A bond event for one pair.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Event { Formed, Broken }

impl Event {
    /// Kind code in the `events` buffer: 1 = formed, −1 = broken.
    pub fn kind(self) -> i32 { match self { Event::Formed => 1, Event::Broken => -1 } }
}

/// Pure hysteresis step for one pair: the new reported flag and the event, if any.
/// Unreported → reported when `bo > on` (FORMED); reported → unreported when
/// `bo < off` (BROKEN); otherwise the flag keeps its value.
#[inline]
pub fn report_step(prev: bool, bo: f64, on: f64, off: f64) -> (bool, Option<Event>) {
    if prev {
        if bo < off { (false, Some(Event::Broken)) } else { (true, None) }
    } else if bo > on {
        (true, Some(Event::Formed))
    } else {
        (false, None)
    }
}

#[inline]
fn bit_index(i: usize, j: usize) -> (usize, u64) {
    let (a, b) = if i < j { (i, j) } else { (j, i) };
    (a * PAIR_WORDS + b / 64, 1u64 << (b & 63))
}

/// Whether the pair (i, j) is currently reported.
pub fn is_reported(st: &State, i: usize, j: usize) -> bool {
    if i >= MAX_ATOMS || j >= MAX_ATOMS { return false; }
    let (w, m) = bit_index(i, j);
    st.reported[w] & m != 0
}

/// Add a pre-set bond (scene load, `wasm_seed_bond`) to the reported list,
/// without an event. Returns the bond buffer index used.
pub fn seed_bond(st: &mut State, i: usize, j: usize, de: f64, r0: f64, alpha: f64) -> usize {
    let b = (0..MAX_BONDS).find(|&k| k >= st.n_bonds || st.bonds[k*BOND_STRIDE+6] < 0.5).unwrap_or(0);
    st.bonds[b*BOND_STRIDE  ] = i as f64;
    st.bonds[b*BOND_STRIDE+1] = j as f64;
    st.bonds[b*BOND_STRIDE+2] = de;
    st.bonds[b*BOND_STRIDE+3] = r0;
    st.bonds[b*BOND_STRIDE+4] = alpha;
    st.bonds[b*BOND_STRIDE+5] = 1.0;
    st.bonds[b*BOND_STRIDE+6] = 1.0;
    if b >= st.n_bonds { st.n_bonds = b + 1; }
    if i < MAX_ATOMS && j < MAX_ATOMS {
        let (w, m) = bit_index(i, j);
        st.reported[w] |= m;
    }
    b
}

/// Drop every reported pair involving `slot` without events (atom removed).
pub fn forget_atom(st: &mut State, slot: usize) {
    if slot >= MAX_ATOMS { return; }
    for b in 0..st.n_bonds {
        let i = st.bonds[b*BOND_STRIDE  ] as usize;
        let j = st.bonds[b*BOND_STRIDE+1] as usize;
        if i == slot || j == slot {
            st.bonds[b*BOND_STRIDE+5] = 0.0;
            st.bonds[b*BOND_STRIDE+6] = 0.0;
        }
    }
    for w in 0..PAIR_WORDS { st.reported[slot*PAIR_WORDS + w] = 0; }
    let m = !(1u64 << (slot & 63));
    for a in 0..slot { st.reported[a*PAIR_WORDS + slot/64] &= m; }
}

/// Break a pair outside the hysteresis rule (plasma break, Req 9.7). Emits
/// BROKEN and clears the flag only if the pair is currently reported, so a
/// pair's events keep alternating. Returns whether the pair was reported.
pub fn force_break(st: &mut State, i: usize, j: usize) -> bool {
    if !is_reported(st, i, j) { return false; }
    let (w, m) = bit_index(i, j);
    st.reported[w] &= !m;
    for b in 0..st.n_bonds {
        let bi = st.bonds[b*BOND_STRIDE  ] as usize;
        let bj = st.bonds[b*BOND_STRIDE+1] as usize;
        if (bi == i && bj == j) || (bi == j && bj == i) {
            st.bonds[b*BOND_STRIDE+5] = 0.0;
            st.bonds[b*BOND_STRIDE+6] = 0.0;
        }
    }
    st.push_event(i, j, Event::Broken.kind());
    true
}

/// Rebuild the reported bond list, bond events, and Transition_Pairs from BO(r).
///
/// FORMED events are emitted in pair-list order, then BROKEN events in
/// ascending (min slot, max slot) order. Reported pairs that left the pair list,
/// or whose atoms became noble pairs, count as BO = 0.
pub fn compute_bond_list(st: &mut State) {
    let (on, off) = (st.cfg.report_on, st.cfg.report_off);
    let prev = std::mem::take(&mut st.reported);
    let mut next = std::mem::take(&mut st.report_next);
    next.iter_mut().for_each(|w| *w = 0);
    for b in 0..st.n_bonds {
        st.bonds[b*BOND_STRIDE+5] = 0.0;
        st.bonds[b*BOND_STRIDE+6] = 0.0;
    }
    st.n_bonds = 0;
    st.n_transitions = 0;
    cell_pair_list(st);
    let pair_list = std::mem::take(&mut st.scratch.pair_list);
    for &(i, j) in &pair_list {
        let (i, j) = (i as usize, j as usize);
        let ei = st.el_idx[i]; let ej = st.el_idx[j];
        let (de, r0, alpha, noble, r_pi, p_bo3, p_bo4) = pair_params(st, ei, ej);
        if noble { continue; }
        let dx_raw = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
        let dy_raw = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
        let dz     = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
        let (dx, dy, dz) = mic(dx_raw, dy_raw, dz, st.width_pm, st.height_pm, st.depth_pm);
        let r = (dx*dx+dy*dy+dz*dz).sqrt().max(1.0);
        let bo = bond_order_total(r, r0, r_pi, p_bo3, p_bo4);
        let (w, m) = bit_index(i, j);
        let (now, ev) = report_step(prev[w] & m != 0, bo, on, off);
        if now && st.n_bonds < MAX_BONDS {
            let b = st.n_bonds;
            st.bonds[b*BOND_STRIDE  ] = i as f64;
            st.bonds[b*BOND_STRIDE+1] = j as f64;
            st.bonds[b*BOND_STRIDE+2] = de;
            st.bonds[b*BOND_STRIDE+3] = r0;
            st.bonds[b*BOND_STRIDE+4] = alpha;
            st.bonds[b*BOND_STRIDE+5] = 1.0;
            st.bonds[b*BOND_STRIDE+6] = 1.0;
            st.n_bonds += 1;
            next[w] |= m;
            if ev == Some(Event::Formed) { st.push_event(i, j, Event::Formed.kind()); }
        } else if bo >= off && bo <= on {
            // Unreported (or dropped at bond-buffer capacity) in-between pair.
            if st.n_transitions < MAX_TRANSITIONS {
                let t = st.n_transitions * TRANSITION_STRIDE;
                st.transitions[t  ] = i as f64;
                st.transitions[t+1] = j as f64;
                st.transitions[t+2] = bo;
                st.n_transitions += 1;
            } else {
                st.overflow += 1;
            }
        }
    }
    // BROKEN: reported last frame, not reported now, both atoms still active.
    for a in 0..MAX_ATOMS {
        if !st.active[a] { continue; }
        for w in 0..PAIR_WORDS {
            let mut bits = prev[a*PAIR_WORDS + w] & !next[a*PAIR_WORDS + w];
            while bits != 0 {
                let other = w * 64 + bits.trailing_zeros() as usize;
                bits &= bits - 1;
                if other >= MAX_ATOMS || !st.active[other] { continue; }
                st.push_event(a, other, Event::Broken.kind());
            }
        }
    }
    st.scratch.pair_list = pair_list;
    st.reported = next;
    st.report_next = prev;
    st.angles_dirty = true; // angle list always needs rebuild after bond list changes
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn report_step_hysteresis() {
        let (on, off) = (0.40, 0.10);
        assert_eq!(report_step(false, 0.41, on, off), (true, Some(Event::Formed)));
        assert_eq!(report_step(false, 0.40, on, off), (false, None));
        assert_eq!(report_step(false, 0.20, on, off), (false, None));
        assert_eq!(report_step(true, 0.20, on, off), (true, None));
        assert_eq!(report_step(true, 0.10, on, off), (true, None));
        assert_eq!(report_step(true, 0.09, on, off), (false, Some(Event::Broken)));
    }

    #[test]
    fn force_break_emits_only_for_reported_pairs() {
        let mut st = State::new();
        st.active[3] = true; st.active[70] = true;
        st.rebuild_slots();
        seed_bond(&mut st, 70, 3, 400.0, 100.0, 1.9);
        assert!(is_reported(&st, 3, 70));
        assert!(force_break(&mut st, 70, 3));
        assert!(!is_reported(&st, 3, 70));
        assert!(!force_break(&mut st, 3, 70));
        assert_eq!(st.n_events, 1);
        assert_eq!(&st.events[..3], &[70, 3, -1]);
        assert_eq!(st.bonds[6], 0.0);
    }

    #[test]
    fn forget_atom_clears_row_and_column() {
        let mut st = State::new();
        for s in [1, 5, 9] { st.active[s] = true; }
        seed_bond(&mut st, 1, 5, 1.0, 1.0, 1.0);
        seed_bond(&mut st, 5, 9, 1.0, 1.0, 1.0);
        seed_bond(&mut st, 1, 9, 1.0, 1.0, 1.0);
        forget_atom(&mut st, 5);
        assert!(!is_reported(&st, 1, 5) && !is_reported(&st, 9, 5));
        assert!(is_reported(&st, 1, 9));
    }
}
