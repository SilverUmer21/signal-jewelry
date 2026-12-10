import { Level, shuttlePos, deadEndTime } from './level';
import { dist } from './geometry';

// The game rules, with no rendering and no wall clock. Every question is
// answered from a time in seconds since the run began, so the result of a
// tap depends only on when it happened, never on the frame rate.

export type TapResult =
  | { kind: 'transfer'; junction: number; flush: boolean }
  | { kind: 'miss' }        // early or late: a small pulse, nothing else
  | { kind: 'ignored' };    // run over, or not started

export type SimEvent =
  | { kind: 'deadEnd'; time: number; rail: number }
  | { kind: 'seated'; time: number };

export class Sim {
  readonly level: Level;
  rail = 0;                  // rail the spark is riding
  over = false;
  won = false;
  failed = false;
  flushes: boolean[] = [];
  transferTimes: number[] = [];
  private lastTime = 0;

  constructor(level: Level) { this.level = level; }

  reset() {
    this.rail = 0; this.over = false; this.won = false; this.failed = false;
    this.flushes = []; this.transferTimes = []; this.lastTime = 0;
  }

  socketDistance(j: number, t: number) {
    const J = this.level.junctions[j];
    const a = shuttlePos(this.level.rails[J.from], t).p;
    const b = shuttlePos(this.level.rails[J.to], t).p;
    return dist(a, b);
  }

  /** The time the current shuttle hits its dead end (or the stone). */
  endOfRide(): number { return deadEndTime(this.level.rails[this.rail]); }

  /** Advance to time t and report what happened on the way. */
  advance(t: number): SimEvent[] {
    const out: SimEvent[] = [];
    if (this.over) return out;
    const end = this.endOfRide();
    if (t >= end) {
      this.over = true;
      if (this.rail === this.level.rails.length - 1) { this.won = true; out.push({ kind: 'seated', time: end }); }
      else { this.failed = true; out.push({ kind: 'deadEnd', time: end, rail: this.rail }); }
    }
    this.lastTime = Math.max(this.lastTime, Math.min(t, end));
    return out;
  }

  /** A tap at time t. Taps must be fed in time order, after advance() to that time. */
  tap(t: number): TapResult {
    // Settle any dead end that happened before this tap.
    this.advance(t);
    if (this.over || t < 0) return { kind: 'ignored' };
    const j = this.rail;                     // junction index leaving this rail
    if (j >= this.level.junctions.length) return { kind: 'miss' };
    const J = this.level.junctions[j];
    const d = this.socketDistance(j, t);
    if (d <= J.readyDist) {
      const flush = d <= J.flushDist;
      this.rail = J.to;
      this.flushes.push(flush);
      this.transferTimes.push(t);
      return { kind: 'transfer', junction: j, flush };
    }
    return { kind: 'miss' };
  }
}
