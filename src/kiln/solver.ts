// Plays every sensible plan for a level and reports what can be done.
// A plan is how many times to let the meeting pass on each petal (a big ring
// can wait 0 to 2 times, a small ring 0 or 1, since waiting pours two coats
// there), and which taps are flush. Taps are played through the real rules.

import { Level, Run, FLUSH, WIN } from './rules';

export interface PlanResult { stays: number[]; flush: boolean[]; won: boolean; order: boolean; gold: number; stars: number; minHeat: number; endHeat: number; coats: number[] }

export function playPlan(L: Level, stays: number[], flush: boolean[]): PlanResult {
  const run = new Run(L);
  let minHeat = 100;
  for (let k = 0; k < L.np && !run.over; k++) {
    const at = run.nextExit + stays[k] * L.P;
    const t = flush[k] ? at : at + (FLUSH + WIN) / 2;
    run.advance(t);
    minHeat = Math.min(minHeat, run.heat);
    run.tap(t);
  }
  const s = run.score();
  return { stays, flush, won: run.won, order: s.order, gold: s.gold, stars: s.stars, minHeat, endHeat: run.heat, coats: [...run.coats] };
}

function* plans(L: Level): Generator<number[]> {
  const max = L.rings.slice(0, L.np).map((r) => (r.small ? 1 : 2));
  const cur = Array(L.np).fill(0);
  while (true) {
    yield [...cur];
    let i = 0;
    while (i < L.np && cur[i] === max[i]) { cur[i] = 0; i++; }
    if (i === L.np) return;
    cur[i]++;
  }
}

export interface Report {
  seatPlain: boolean;          // a plain-tap run with no waiting gets to the stone
  orderPlain: PlanResult | null;   // best order run with plain taps only
  orderPlans: number;          // how many waiting plans meet the order
  minFlush: number;            // fewest flush taps that make the order possible (-1: never)
  minFlushPlan: PlanResult | null;
  perfect: PlanResult | null;  // order with every tap flush
  spareLaps: number;           // extra laps a plain order run can lose and still finish
}

export function solve(L: Level): Report {
  const np = L.np;
  const plain = Array(np).fill(false), all = Array(np).fill(true);
  const seatPlain = playPlan(L, Array(np).fill(0), plain).won;
  let orderPlain: PlanResult | null = null, perfect: PlanResult | null = null, orderPlans = 0;
  const orderStays: number[][] = [];
  for (const st of plans(L)) {
    const pr = playPlan(L, st, all);
    if (!pr.order) continue;
    orderPlans++; orderStays.push(st);
    if (!perfect || pr.endHeat > perfect.endHeat) perfect = pr;
    const pp = playPlan(L, st, plain);
    if (pp.order && (!orderPlain || pp.minHeat > orderPlain.minHeat)) orderPlain = pp;
  }
  let minFlush = -1, minFlushPlan: PlanResult | null = null;
  for (let m = 0; m <= np && minFlush < 0; m++) {
    for (let mask = 0; mask < 1 << np; mask++) {
      let c = 0; for (let i = 0; i < np; i++) if (mask & (1 << i)) c++;
      if (c !== m) continue;
      const fl = Array.from({ length: np }, (_, i) => !!(mask & (1 << i)));
      for (const st of orderStays) {
        const pr = playPlan(L, st, fl);
        if (pr.order && (!minFlushPlan || pr.minHeat > minFlushPlan.minHeat)) { minFlush = m; minFlushPlan = pr; }
      }
    }
  }
  // how many accidental extra laps (spread anywhere legal) a plain order run survives
  let spareLaps = -1;
  if (orderPlain) {
    const base = orderPlain.stays;
    for (let extra = 1; extra <= 6; extra++) {
      // put the extra laps on the last petal that can take them without changing the order... simplest: time only
      const run = new Run(L);
      let ok = true;
      for (let k = 0; k < np; k++) {
        const add = k === np - 1 ? extra : 0;
        const t = run.nextExit + (base[k] + add) * L.P + (FLUSH + WIN) / 2;
        run.advance(t);
        if (run.over) { ok = false; break; }
        run.tap(t);
      }
      if (!ok || !run.won) break;
      spareLaps = extra;
    }
    if (spareLaps < 0) spareLaps = 0;
  }
  return { seatPlain, orderPlain, orderPlans, minFlush, minFlushPlan, perfect, spareLaps };
}
