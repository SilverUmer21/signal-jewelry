// Rails are made of circular arcs. Angles are in radians, measured with
// screen y pointing down, so a positive sweep runs clockwise on screen.

export interface Vec { x: number; y: number }

export interface Arc {
  cx: number; cy: number; r: number;
  a0: number;   // start angle
  sw: number;   // sweep, > 0 clockwise
}

export const deg = (d: number) => (d * Math.PI) / 180;
export const dir = (a: number): Vec => ({ x: Math.cos(a), y: Math.sin(a) });
export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);

export class Rail {
  readonly arcs: Arc[];
  readonly offsets: number[] = [];
  readonly length: number;

  constructor(arcs: Arc[]) {
    this.arcs = arcs;
    let s = 0;
    for (const a of arcs) { this.offsets.push(s); s += a.r * a.sw; }
    this.length = s;
  }

  /** Point at arc length s (clamped to the rail). */
  point(s: number): Vec {
    const t = Math.min(Math.max(s, 0), this.length);
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      if (t >= this.offsets[i] || i === 0) {
        const a = this.arcs[i];
        const ang = a.a0 + (t - this.offsets[i]) / a.r;
        return { x: a.cx + a.r * Math.cos(ang), y: a.cy + a.r * Math.sin(ang) };
      }
    }
    throw new Error('unreachable');
  }

  /** Arc length of an angle on arc i (angle given in radians, any turn). */
  sAtAngle(i: number, ang: number): number {
    const a = this.arcs[i];
    const t = ((ang - a.a0) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    return this.offsets[i] + t * a.r;
  }
}
