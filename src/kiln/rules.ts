// Kiln laps: the rules, with no drawing and no wall clock. Every answer comes
// from a game time in seconds since the run began, so a tap's result depends
// only on when it happened, never on the frame rate.
//
// The brooch is a chain of brass rings that all turn clockwise on one clock.
// Neighbours in the chain meet once per big lap. At each meeting you choose:
// tap to move the spark on, or let it pass and ride on. Every lap the spark
// starts on a ring pours one more coat of enamel there. A fourth coat burns
// the petal. The kiln cools all the time; taps warm it, gold (flush) taps
// warm it more. The run ends when the spark reaches the stone ring.

import type { LevelSpec } from './levels';

export interface Vec { x: number; y: number }

export const WIN = 0.22;        // half width of the tap window around a meeting
export const FLUSH = 0.075;     // half width of the flush (gold bead) part
export const MAX_COATS = 3;     // the fourth lap burns the petal
export const HEAT_PASS = 3, HEAT_FLUSH = 9, MISS_HEAT = 4, STOKE = 40;
export const BIG_R = 38, SMALL_R = 19;
export const HW = 8.5, WIRE = 1.7;   // channel half width, wall wire radius
export const OUTER = HW + WIRE;      // from a ring's centreline to its outer edge
export const LINK_GAP = 22;     // centreline gap where linked rings meet
export const APART_GAP = 32;    // the least gap between rings that do not meet
export const BOARD_R = 172;     // ring work must stay inside this

const TAU = Math.PI * 2;
export const mod = (a: number, m: number) => ((a % m) + m) % m;
const deg = (d: number) => (d * Math.PI) / 180;

export interface Ring {
  c: Vec; r: number; small: boolean;
  lap: number;      // seconds per lap
  w: number;        // radians per second (clockwise on screen)
  phi: number;      // angle at t = 0
  entry: number;    // angle where the spark boards it
  exit: number;     // angle where it meets the next ring
}

export interface Junction { from: number; to: number; at: Vec; bead: Vec; ang: number }

export interface Level {
  spec: LevelSpec;
  rings: Ring[];    // petals, then the stone ring last
  np: number;       // number of petals
  P: number;        // big lap: rings meet once every P seconds
  T: number[];      // first possible exit from each petal on a run with no stays
  ride: number[];   // boarding to first exit, per petal
  junctions: Junction[];
  pips: Vec[][];    // three coat cups per petal
  scale: number;    // fit factor already applied to the layout
}

/** Lays the chain out, sets every ring's phase so neighbours meet on time. */
export function makeLevel(spec: LevelSpec): Level {
  const sizes = [...spec.rings.split('').map((ch) => ch === 's'), false];  // stone ring is big
  const n = sizes.length;
  const rad = sizes.map((s) => (s ? SMALL_R : BIG_R));
  const P = spec.period;
  const centres: Vec[] = [{ x: 0, y: 0 }];
  for (let k = 0; k < n - 1; k++) {
    const a = deg(spec.headings[k]);
    const d = rad[k] + rad[k + 1] + LINK_GAP;
    centres.push({ x: centres[k].x + d * Math.cos(a), y: centres[k].y + d * Math.sin(a) });
  }
  // centre the work on the brooch: the point that keeps the farthest ring closest
  const reach = (ox: number, oy: number) => Math.max(...centres.map((c, i) => Math.hypot(c.x - ox, c.y - oy) + rad[i]));
  let ox = centres.reduce((a, c) => a + c.x, 0) / n, oy = centres.reduce((a, c) => a + c.y, 0) / n;
  for (let step = 64; step > 0.05; step /= 2) {
    for (let moved = true; moved;) {
      moved = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (reach(ox + dx * step, oy + dy * step) < reach(ox, oy) - 1e-9) { ox += dx * step; oy += dy * step; moved = true; }
      }
    }
  }
  ox += spec.shift?.[0] ?? 0; oy += spec.shift?.[1] ?? 0;
  centres.forEach((c) => { c.x -= ox; c.y -= oy; });

  const exitAng = spec.headings.map(deg);
  const ride: number[] = [spec.lead];
  const rings: Ring[] = [];
  for (let k = 0; k < n; k++) {
    const lap = sizes[k] ? P / 2 : P;
    const entry = k === 0 ? exitAng[0] - (TAU / lap) * spec.lead : exitAng[k - 1] + Math.PI;
    const exit = k < n - 1 ? exitAng[k] : entry;
    rings.push({ c: centres[k], r: rad[k], small: sizes[k], lap, w: TAU / lap, phi: 0, entry: mod(entry, TAU), exit: mod(exit, TAU) });
  }
  for (let k = 1; k < n - 1; k++) ride.push(mod(rings[k].exit - rings[k].entry, TAU) / rings[k].w);
  const T: number[] = [];
  for (let k = 0; k < n - 1; k++) T.push(k === 0 ? ride[0] : T[k - 1] + ride[k]);
  // phases: ring k sits on its exit at T[k]; the stone ring meets the last petal then
  for (let k = 0; k < n; k++) {
    const r = rings[k];
    r.phi = k < n - 1 ? mod(r.exit - r.w * T[k], TAU) : mod(r.entry - r.w * T[k - 1], TAU);
  }

  const junctions: Junction[] = [];
  for (let k = 0; k < n - 1; k++) {
    const a = rings[k];
    const u = { x: Math.cos(exitAng[k]), y: Math.sin(exitAng[k]) };
    const at = { x: a.c.x + u.x * (a.r + LINK_GAP / 2), y: a.c.y + u.y * (a.r + LINK_GAP / 2) };
    junctions.push({ from: k, to: k + 1, at, bead: at, ang: exitAng[k] });
  }
  const level: Level = { spec, rings, np: n - 1, P, T, ride, junctions, pips: [], scale: 1 };
  placeBeads(level);
  placePips(level);
  return level;
}

export function ringAngle(r: Ring, t: number) { return r.phi + r.w * t; }
export function ringPos(r: Ring, t: number): Vec {
  const a = ringAngle(r, t);
  return { x: r.c.x + r.r * Math.cos(a), y: r.c.y + r.r * Math.sin(a) };
}

// ---------------------------------------------------------------- placement
export function clearance(level: Level, p: Vec, skipRings: number[] = []) {
  let d = BOARD_R + 2 - Math.hypot(p.x, p.y);
  level.rings.forEach((r, i) => {
    if (skipRings.includes(i)) return;
    d = Math.min(d, Math.abs(Math.hypot(p.x - r.c.x, p.y - r.c.y) - r.r) - OUTER);
  });
  return d;
}

/** Each meeting gets a gold bead cup beside it, on the side with more room. */
function placeBeads(level: Level) {
  for (const J of level.junctions) {
    const nx = -Math.sin(J.ang), ny = Math.cos(J.ang);
    let best = J.at, bestC = -Infinity;
    for (const s of [1, -1]) for (const d of [30, 34, 38]) {
      const p = { x: J.at.x + nx * d * s, y: J.at.y + ny * d * s };
      const others = level.junctions.filter((o) => o !== J && o.bead !== o.at);
      let c = clearance(level, p);
      for (const o of others) c = Math.min(c, Math.hypot(p.x - o.bead.x, p.y - o.bead.y) - 14);
      if (c > bestC + 0.5) { bestC = c; best = p; }
    }
    J.bead = best;
  }
}

/** Three coat cups per petal: inside a big ring, outside a small one. */
function placePips(level: Level) {
  level.pips = [];
  for (let k = 0; k < level.np; k++) {
    const r = level.rings[k];
    if (!r.small) {
      level.pips.push([0, 1, 2].map((i) => {
        const a = deg(-90 + 120 * i);
        return { x: r.c.x + 20 * Math.cos(a), y: r.c.y + 20 * Math.sin(a) };
      }));
      continue;
    }
    // small ring: an arc of three cups on the freest side
    let bestA = 0, bestC = -Infinity;
    for (let a = 0; a < 360; a += 5) {
      let c = Infinity;
      for (const da of [-17, 0, 17]) {
        const aa = deg(a + da);
        const p = { x: r.c.x + 44 * Math.cos(aa), y: r.c.y + 44 * Math.sin(aa) };
        c = Math.min(c, clearance(level, p));
        level.junctions.forEach((J, j) => { c = Math.min(c, Math.hypot(p.x - J.bead.x, p.y - J.bead.y) - ((level.spec.leaf ?? []).includes(j) ? 18 : 11)); });
      }
      if (c > bestC) { bestC = c; bestA = a; }
    }
    level.pips.push([-17, 0, 17].map((da) => {
      const aa = deg(bestA + da);
      return { x: r.c.x + 44 * Math.cos(aa), y: r.c.y + 44 * Math.sin(aa) };
    }));
  }
}

/** Problems with a layout, empty when it is fine. */
export function checkLevel(level: Level): string[] {
  const out: string[] = [];
  const R = level.rings;
  R.forEach((r, i) => {
    const reach = Math.hypot(r.c.x, r.c.y) + r.r + OUTER;
    if (reach > BOARD_R) out.push(`ring ${i} reaches ${reach.toFixed(1)} > ${BOARD_R}`);
    R.forEach((q, j) => {
      if (j <= i) return;
      const gap = Math.hypot(r.c.x - q.c.x, r.c.y - q.c.y) - r.r - q.r;
      if (j === i + 1) { if (Math.abs(gap - LINK_GAP) > 0.01) out.push(`link ${i}-${j} gap ${gap}`); }
      else if (gap < APART_GAP) out.push(`rings ${i} and ${j} too close (${gap.toFixed(1)})`);
    });
  });
  for (let k = 1; k < level.np; k++) {
    const turn = mod(level.rings[k].exit - level.rings[k].entry, TAU);
    if (turn < Math.PI * 0.5 - 1e-6 || turn > Math.PI * 1.5 + 1e-6) out.push(`ride angle on ring ${k} is ${(turn * 180 / Math.PI).toFixed(0)} deg`);
  }
  level.junctions.forEach((J, k) => {
    const c = clearance(level, J.bead);
    if (c < 7) out.push(`bead ${k} cramped (${c.toFixed(1)})`);
  });
  level.pips.forEach((ps, k) => ps.forEach((p, i) => {
    if (!level.rings[k].small) return;
    const c = clearance(level, p);
    if (c < 4.5) out.push(`pip ${k}.${i} cramped (${c.toFixed(1)})`);
  }));
  if (level.spec.targets) {
    level.spec.targets.forEach((t, k) => {
      if (level.rings[k].small && t === 2) out.push(`petal ${k} is small, so 2 coats is impossible`);
    });
  }
  const sp = level.spec;
  for (const k of sp.leaf ?? []) if (k < 0 || k >= level.np) out.push(`leaf ${k} is not a petal`);
  for (const [a, b] of sp.pairs ?? []) if (a === b || a >= level.np || b >= level.np) out.push(`pair ${a}-${b} is not two petals`);
  if (sp.pick && (sp.pairs || sp.total !== undefined)) out.push('pick orders do not mix with pairs or totals');
  return out;
}

// ---------------------------------------------------------------- the run
export type RunEvent =
  | { kind: 'coat'; time: number; ring: number; coats: number }
  | { kind: 'burn'; time: number; ring: number }
  | { kind: 'stay'; time: number; ring: number }
  | { kind: 'cold'; time: number };

export type TapResult =
  | { kind: 'pass'; from: number; to: number; flush: boolean; time: number; coats: number; ev: RunEvent[] }
  | { kind: 'seat'; from: number; flush: boolean; time: number; coats: number; ev: RunEvent[] }
  | { kind: 'miss'; ev: RunEvent[] }
  | { kind: 'ignored'; ev: RunEvent[] };

export class Run {
  L: Level;
  ring = 0; boardT = 0; nextExit = 0; laps = 1;
  coats: number[] = []; burnt: boolean[] = []; flush: boolean[] = []; passT: number[] = [];
  heat = 100; lastT = 0;
  over = false; won = false; cold = false; stoked = false;
  seatAt = -1; coldAt = -1;

  constructor(L: Level) { this.L = L; this.reset(); }

  reset() {
    const np = this.L.np;
    this.ring = 0; this.boardT = 0; this.laps = 1; this.nextExit = this.L.T[0];
    this.coats = Array(np).fill(0); this.coats[0] = 1;
    this.burnt = Array(np).fill(false); this.flush = []; this.passT = [];
    this.heat = this.L.spec.heat0 ?? 100; this.lastT = 0;
    this.over = false; this.won = false; this.cold = false; this.stoked = false;
    this.seatAt = -1; this.coldAt = -1;
  }

  heatAt(t: number) { return Math.max(0, this.heat - this.L.spec.drain * (t - this.lastT)); }
  private lapTime() { return this.L.rings[this.ring].lap; }

  /** Move the rules on to time t and say what happened on the way. */
  advance(t: number): RunEvent[] {
    const out: RunEvent[] = [];
    while (!this.over) {
      const tCold = this.L.spec.drain > 0 ? this.lastT + this.heat / this.L.spec.drain : Infinity;
      const tWin = this.nextExit + WIN;
      const tLap = this.burnt[this.ring] ? Infinity : this.boardT + this.laps * this.lapTime();
      const next = Math.min(tCold, tWin, tLap);
      if (next > t) break;
      this.heat = this.heatAt(next); this.lastT = next;
      const k = this.ring;
      if (next === tCold) {
        this.over = true; this.cold = true; this.coldAt = next; this.heat = 0;
        out.push({ kind: 'cold', time: next });
      } else if (next === tLap) {
        this.laps += 1;
        if (this.laps > MAX_COATS) { this.burnt[k] = true; out.push({ kind: 'burn', time: next, ring: k }); }
        else { this.coats[k] = this.laps; out.push({ kind: 'coat', time: next, ring: k, coats: this.laps }); }
      } else {
        out.push({ kind: 'stay', time: this.nextExit, ring: k });
        this.nextExit += this.L.P;
      }
    }
    if (!this.over && t > this.lastT) { this.heat = this.heatAt(t); this.lastT = t; }
    return out;
  }

  tap(t: number): TapResult {
    const ev = this.advance(t);
    if (this.over || t < 0) return { kind: 'ignored', ev };
    const d = Math.abs(t - this.nextExit);
    if (d > WIN) {
      if (this.L.spec.drain <= 0) return { kind: 'miss', ev };
      this.heat = Math.max(0, this.heat - MISS_HEAT);
      if (this.heat <= 0) { this.over = true; this.cold = true; this.coldAt = t; ev.push({ kind: 'cold', time: t }); }
      return { kind: 'miss', ev };
    }
    const k = this.ring, flush = d <= FLUSH, at = this.nextExit;
    // the coat count is fixed by the meeting, not by how early the tap was
    const laps = Math.ceil((at - this.boardT) / this.lapTime() - 1e-6);
    if (!this.burnt[k]) this.coats[k] = Math.min(laps, MAX_COATS);
    this.flush.push(flush); this.passT.push(at);
    this.heat = Math.min(100, this.heat + (flush ? HEAT_FLUSH : HEAT_PASS));
    if (k === this.L.np - 1) {
      this.ring = k + 1; this.over = true; this.won = true; this.seatAt = at;
      return { kind: 'seat', from: k, flush, time: at, coats: this.coats[k], ev };
    }
    this.ring = k + 1; this.boardT = at; this.laps = 1; this.coats[k + 1] = 1;
    this.nextExit = at + this.L.ride[k + 1];
    return { kind: 'pass', from: k, to: k + 1, flush, time: at, coats: this.coats[k], ev };
  }

  /** The rewarded-ad continue: once per run, after the kiln goes cold. */
  stoke(t: number) {
    if (!this.cold || this.stoked) return false;
    this.stoked = true; this.cold = false; this.over = false; this.heat = STOKE; this.lastT = t;
    // the spark kept riding while the kiln was cold: catch the rules up
    while (this.nextExit + WIN < t) this.nextExit += this.L.P;
    while (!this.burnt[this.ring] && this.boardT + this.laps * this.lapTime() <= t) {
      this.laps += 1;
      if (this.laps > MAX_COATS) this.burnt[this.ring] = true; else this.coats[this.ring] = this.laps;
    }
    return true;
  }

  score() { return scoreOf(this.L.spec, this.coats, this.burnt, this.flush, this.won); }
}

export interface Score {
  order: boolean; good: boolean[]; gold: number; stars: number; deep: number;
  leafMiss: number;                  // first gold leaf petal left without a gold tap, -1 if none
  pairMiss: [number, number] | null; // first matched pair that does not match
  total: number;                     // coats on the whole brooch
  totalOk: boolean;
}

/** Stars: 1 for seating the stone, 1 for the customer's order, 1 for gold beads. */
export function scoreOf(spec: LevelSpec, coats: number[], burnt: boolean[], flush: boolean[], won: boolean): Score {
  const np = coats.length;
  let good: boolean[], deepOk = true, deep = 0;
  if (spec.targets) {
    good = spec.targets.map((n, k) => !burnt[k] && (n === 0 ? coats[k] >= 1 : coats[k] === n));
  } else {
    const p = spec.pick!;
    good = [];
    for (let k = 0; k < np; k++) {
      const fixed = p.fixed?.[k];
      const ok = !burnt[k] && (fixed !== undefined ? coats[k] === fixed : coats[k] === p.deep || coats[k] === p.rest);
      if (fixed === undefined && !burnt[k] && coats[k] === p.deep) deep++;
      good.push(ok);
    }
    deepOk = deep === p.n;
  }
  let leafMiss = -1;
  for (const k of spec.leaf ?? []) if (!flush[k]) { good[k] = false; if (leafMiss < 0) leafMiss = k; }
  let pairMiss: [number, number] | null = null;
  for (const [a, b] of spec.pairs ?? []) {
    if (burnt[a] || burnt[b] || coats[a] !== coats[b]) { good[a] = false; good[b] = false; if (!pairMiss) pairMiss = [a, b]; }
  }
  let total = 0;
  for (let k = 0; k < np; k++) if (!burnt[k]) total += coats[k];
  const totalOk = spec.total === undefined || total === spec.total;
  const order = good.every(Boolean) && deepOk && totalOk;
  const gold = flush.filter(Boolean).length;
  const stars = won ? 1 + (order ? 1 : 0) + (gold >= spec.gold ? 1 : 0) : 0;
  return { order: won && order, good, gold, stars, deep, leafMiss, pairMiss, total, totalOk };
}
