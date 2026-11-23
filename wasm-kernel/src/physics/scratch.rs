// QAS physics — preallocated per-frame work buffers (Req 17.3).
//
// Every buffer is allocated once in `Scratch::new` (from `State::new`) at its
// maximum size. Hot paths only `clear()`, `fill()`, and `push()` within
// capacity, so `step_frame` allocates no heap memory after scene load.
//
// Callers that need `&mut State` while iterating a buffer move it out with
// `std::mem::take` (which does not allocate) and put it back when done.
use super::types::{MAX_ATOMS, MAX_BONDS, PAIR_WORDS};

/// Maximum number of distinct atom pairs: N_max·(N_max−1)/2.
pub const MAX_PAIRS: usize = MAX_ATOMS * (MAX_ATOMS - 1) / 2;

pub struct Scratch {
    /// Cell-list pairs within R_CUT as (min slot, max slot), filled by
    /// `cell_pair_list`. Capacity MAX_PAIRS, so `push` never reallocates.
    pub pair_list:  Vec<(u16, u16)>,
    /// Per-atom σ bond-order sum for ReaxFF overcoordination.
    pub bo_sum:     Vec<f64>,
    /// 1-2 / 1-3 exclusion bitset, symmetric, `PAIR_WORDS` words per atom row.
    pub excl:       Vec<u64>,
    /// Reported pairs snapshot used by the plasma break.
    pub live_pairs: Vec<(u16, u16)>,
    /// Union-find parent per slot (cluster detection over reported bonds).
    pub uf_parent:  Vec<u16>,
    /// Union-find rank per slot.
    pub uf_rank:    Vec<u8>,
    /// Cluster index per slot.
    pub cluster_of: Vec<u16>,
    /// Slots grouped by cluster (capacity MAX_ATOMS).
    pub cluster_atoms: Vec<u16>,
    /// Start offset of each cluster in `cluster_atoms` (capacity MAX_ATOMS + 1).
    pub cluster_start: Vec<u16>,
    /// Per-slot position unwrapped along the bond tree, relative to its
    /// cluster's first slot (Plane_Alignment).
    pub unwrap_pos: Vec<[f64; 3]>,
    /// Per-slot flag: `unwrap_pos` has been set this pass.
    pub unwrap_set: Vec<bool>,
    /// Minimum-image geometry of each `pair_list` entry, same index, computed
    /// once per `accumulate_forces` call (positions do not move inside it).
    pub pair_geom:  Vec<PairGeom>,
    /// CSR adjacency over `pair_list`: the pairs of slot k are the other
    /// slots `pair_nbr[pair_start[k]..pair_start[k+1]]`, in pair-list order.
    pub pair_start: Vec<u32>,
    /// See `pair_start`. Capacity 2·MAX_PAIRS.
    pub pair_nbr:   Vec<u16>,
    /// Indices into `pair_list` of pairs with BO_σ(r, r0_table) > BO_ON
    /// (noble pairs included), in pair-list order: LEPS B–C candidates.
    pub leps_pairs: Vec<u32>,
    /// Per-slot flag: the slot has a non-noble pair with BO_σ > BO_ON.
    pub bonded12:   Vec<bool>,
    /// Reported-and-physical bond bitset for `apply_boundary`, symmetric,
    /// `PAIR_WORDS` words per slot row.
    pub bond_bits:  Vec<u64>,
}

/// Minimum-image displacement j − i of a pair, `r2 = max(|d|², 1)` and
/// `r = sqrt(r2)` (equal to `sqrt(|d|²).max(1.0)` bit for bit).
/// `bo_s_tab` is BO_σ(r, r0) with the pair-table r0 (NaN until the pair
/// loop sets it, and NaN when a Morse override changes r0).
#[derive(Clone, Copy, Default)]
pub struct PairGeom {
    pub dx: f64, pub dy: f64, pub dz: f64,
    pub r2: f64, pub r: f64,
    pub bo_s_tab: f64,
}

impl Scratch {
    pub fn new() -> Self {
        Scratch {
            pair_list:  Vec::with_capacity(MAX_PAIRS),
            bo_sum:     vec![0.0; MAX_ATOMS],
            excl:       vec![0u64; MAX_ATOMS * PAIR_WORDS],
            live_pairs: Vec::with_capacity(MAX_BONDS),
            uf_parent:  vec![0u16; MAX_ATOMS],
            uf_rank:    vec![0u8; MAX_ATOMS],
            cluster_of: vec![0u16; MAX_ATOMS],
            cluster_atoms: Vec::with_capacity(MAX_ATOMS),
            cluster_start: Vec::with_capacity(MAX_ATOMS + 1),
            unwrap_pos: vec![[0.0; 3]; MAX_ATOMS],
            unwrap_set: vec![false; MAX_ATOMS],
            pair_geom:  Vec::with_capacity(MAX_PAIRS),
            pair_start: vec![0u32; MAX_ATOMS + 1],
            pair_nbr:   vec![0u16; 2 * MAX_PAIRS],
            leps_pairs: Vec::with_capacity(MAX_PAIRS),
            bonded12:   vec![false; MAX_ATOMS],
            bond_bits:  vec![0u64; MAX_ATOMS * PAIR_WORDS],
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn capacities_cover_worst_case() {
        let s = Scratch::new();
        assert!(s.pair_list.capacity() >= MAX_PAIRS);
        assert!(s.live_pairs.capacity() >= MAX_BONDS);
        assert_eq!(s.excl.len(), MAX_ATOMS * PAIR_WORDS);
        // u16 slot indices must hold every slot.
        assert!(MAX_ATOMS <= u16::MAX as usize + 1);
    }
    #[test]
    fn stepping_keeps_scratch_buffers_in_place() {
        use crate::physics::{State, step_frame_inner};
        for def in crate::scenes::SCENES.iter() {
            let mut st = State::new();
            crate::scenes::load_scene_def_seeded(&mut st, def, None);
            let ptrs = |st: &State| (
                st.scratch.pair_list.as_ptr() as usize, st.scratch.pair_list.capacity(),
                st.scratch.bo_sum.as_ptr() as usize, st.scratch.excl.as_ptr() as usize,
                st.scratch.live_pairs.as_ptr() as usize, st.cell_list.head.as_ptr() as usize,
            );
            let before = ptrs(&st);
            for _ in 0..5 { step_frame_inner(&mut st); }
            assert_eq!(ptrs(&st), before, "scene {}", def.id);
        }
    }
}
