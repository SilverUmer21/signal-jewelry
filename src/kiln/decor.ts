// Fills the empty enamel between the rings with ruby leaves and small gold
// granule clusters, so every layout reads as one finished piece.

import { Level, Vec, OUTER, BOARD_R } from './rules';

export interface Leaf { c: Vec; ang: number; size: number }
export interface Cluster { c: Vec; r: number }

export const PIP_R = 5.0;      // coat cup radius
export const BEAD_CUP_R = 5.4;  // gold bead cup radius
export const STONE_R = 16;
export const LEAF_HALO = 9.4;   // radius of the gold leaf ring round a leaf bead cup

export function decorate(L: Level): { leaves: Leaf[]; clusters: Cluster[] } {
  const occupied: { c: Vec; r: number }[] = [];
  L.junctions.forEach((J, k) => occupied.push({ c: J.bead, r: (L.spec.leaf ?? []).includes(k) ? LEAF_HALO + 6 : BEAD_CUP_R + 2.5 }));
  L.pips.forEach((ps, k) => { if (L.rings[k].small) ps.forEach((p) => occupied.push({ c: p, r: PIP_R + 2.5 })); });
  const clear = (p: Vec) => {
    let d = BOARD_R - 4 - Math.hypot(p.x, p.y);
    for (const r of L.rings) d = Math.min(d, Math.abs(Math.hypot(p.x - r.c.x, p.y - r.c.y) - r.r) - OUTER - 2.5);
    for (const o of occupied) d = Math.min(d, Math.hypot(p.x - o.c.x, p.y - o.c.y) - o.r);
    // stay out of ring centres: those hold the coat cups and the stone
    for (const r of L.rings) if (Math.hypot(p.x - r.c.x, p.y - r.c.y) < r.r) d = -1;
    return d;
  };
  const cand: { p: Vec; c: number }[] = [];
  for (let y = -170; y <= 170; y += 3) for (let x = -170; x <= 170; x += 3) {
    const p = { x, y };
    const c = clear(p);
    if (c > 3) cand.push({ p, c });
  }
  cand.sort((a, b) => b.c - a.c);
  const leaves: Leaf[] = [];
  for (const { p } of cand) {
    if (leaves.length >= 12) break;
    const c = clear(p);
    if (c < 9) continue;
    const size = Math.min(c, 17);
    // point the leaf away from the nearest ring, as if it grew from it
    let best = L.rings[0], bd = Infinity;
    for (const r of L.rings) { const d = Math.hypot(p.x - r.c.x, p.y - r.c.y) - r.r; if (d < bd) { bd = d; best = r; } }
    const ang = Math.atan2(p.y - best.c.y, p.x - best.c.x);
    leaves.push({ c: p, ang, size });
    occupied.push({ c: p, r: size + 1.5 });
  }
  const clusters: Cluster[] = [];
  for (const { p } of cand) {
    if (clusters.length >= 18) break;
    const c = clear(p);
    if (c < 4.5) continue;
    const r = Math.min(c - 1, 6.5);
    clusters.push({ c: p, r });
    occupied.push({ c: p, r: r + 5 });
  }
  return { leaves, clusters };
}
