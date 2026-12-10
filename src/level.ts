import { Rail, Arc, Vec, deg, dir, dist } from './geometry';

// First Setting: a meenakari rosette. Six brass rings sit around a central
// ring like petals. Every ring runs clockwise, so where two rings almost touch
// their shuttles pass each other in opposite directions: that pass is a
// handoff. The spark visits the petals in order and then curls into the stone.

export interface Junction {
  from: number;          // rail the spark leaves
  to: number;            // rail that receives it
  at: Vec;               // midpoint of the two sockets at the pass
  time: number;          // when the sockets are closest
  sLeave: number;        // arc length on `from` at the pass
  sBoard: number;        // arc length on `to` at the pass
  readyDist: number;     // socket distance that opens the tap window
  flushDist: number;     // socket distance for a flush seat (gold bead)
  bead: Vec;             // where its gold bead sits
  note: number;          // pentatonic note index
}

export interface RailRun {
  rail: Rail;
  depart: number;        // time the shuttle leaves its start cap
  speed: number;         // board units per second
}

export interface Level {
  id: string;
  name: string;
  order: string;         // the customer's order card line
  rails: RailRun[];
  junctions: Junction[];
  stone: Vec;
  stoneRadius: number;
  finishTime: number;    // clean-run time the spark reaches the stone
  window: number;        // tap window in seconds
  flushWindow: number;   // middle part of the window
  // geometry the renderer needs
  rosette: { ring: number; necklace: number; centers: Vec[] };
}

export const CHANNEL_HALF = 10;      // groove half width
export const WIRE_R = 1.7;           // brass wire radius
export const SOCKET_GAP = 26;        // centerline gap where rings pass

export function shuttlePos(run: RailRun, t: number): { p: Vec; s: number } {
  const s = Math.min(Math.max((t - run.depart) * run.speed, 0), run.rail.length);
  return { p: run.rail.point(s), s };
}

export const deadEndTime = (run: RailRun) => run.depart + run.rail.length / run.speed;

function socketDistance(a: RailRun, b: RailRun, t: number) {
  return dist(shuttlePos(a, t).p, shuttlePos(b, t).p);
}

/** Distance threshold whose window (time with distance <= threshold) lasts `span` seconds. */
function thresholdFor(a: RailRun, b: RailRun, T: number, span: number) {
  const step = 0.0005;
  const samples: number[] = [];
  for (let t = T - 1; t <= T + 1; t += step) samples.push(socketDistance(a, b, t));
  let lo = Math.min(...samples), hi = lo + 200;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const covered = samples.filter((d) => d <= mid).length * step;
    if (covered < span) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export function buildFirstSetting(): Level {
  const R = 44;                       // petal ring radius
  const Rb = 2 * R + SOCKET_GAP;      // necklace radius (114)
  const psi = [0, 1, 2, 3, 4, 5].map((k) => deg(-90 + 60 * k));
  const C: Vec[] = psi.map((a) => ({ x: Rb * Math.cos(a), y: Rb * Math.sin(a) }));
  const origin = { x: 0, y: 0 };
  const angTo = (a: Vec, b: Vec) => Math.atan2(b.y - a.y, b.x - a.x);
  const norm = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

  const arcs: Arc[][] = [];
  for (let k = 0; k < 6; k++) {
    const aNext = k < 5 ? angTo(C[k], C[k + 1]) : angTo(C[k], origin);
    const aPrev = k > 0 ? angTo(C[k], C[k - 1]) : null;
    let start: number, end: number;
    // Rails end in flat brass stops (dead ends), 12 degrees apart.
    if (k === 0) { end = aNext + deg(35); start = end + deg(12); }
    else if (k === 5) { end = aNext + deg(28); start = (aPrev as number) - deg(20); }
    else { end = aNext + deg(35); start = (aPrev as number) - deg(73); }
    const sw = norm(end - start);
    arcs.push([{ cx: C[k].x, cy: C[k].y, r: R, a0: norm(start), sw }]);
  }
  // Central ring: starts near the fourth petal, passes the sixth petal at
  // 210 degrees, then curls in toward the stone.
  const curlAt = deg(430);
  const P = { x: R * Math.cos(curlAt), y: R * Math.sin(curlAt) };
  arcs.push([
    { cx: 0, cy: 0, r: R, a0: deg(160), sw: curlAt - deg(160) },
    { cx: P.x / 2, cy: P.y / 2, r: R / 2, a0: norm(curlAt), sw: deg(55) },
  ]);
  const rails = arcs.map((a) => new Rail(a));

  // Pass points: on rail k toward rail k+1, and back.
  const T = [4.2, 8.0, 11.5, 14.9, 18.4, 22.0];
  const finishTime = 25.0;
  const sLeave: number[] = [], sBoard: number[] = [];
  for (let k = 0; k < 6; k++) {
    const nextC = k < 5 ? C[k + 1] : origin;
    sLeave.push(rails[k].sAtAngle(0, angTo(C[k], nextC)));
    sBoard.push(rails[k + 1].sAtAngle(0, angTo(nextC, C[k])));
  }

  const runs: RailRun[] = [];
  runs.push({ rail: rails[0], depart: 0, speed: sLeave[0] / T[0] });
  for (let k = 1; k <= 6; k++) {
    const leave = k < 6 ? sLeave[k] : rails[6].length;
    const tEnd = k < 6 ? T[k] : finishTime;
    const speed = (leave - sBoard[k - 1]) / (tEnd - T[k - 1]);
    runs.push({ rail: rails[k], depart: T[k - 1] - sBoard[k - 1] / speed, speed });
  }

  const window = 0.45, flushWindow = 0.15;
  const beadAngles = [0, 1, 2, 3, 4, 5].map((k) => psi[k] + deg(30));
  const beadR = Rb / Math.sqrt(3); // centroid of each inner triangle
  const junctions: Junction[] = [];
  for (let k = 0; k < 6; k++) {
    const a = runs[k], b = runs[k + 1];
    const pa = shuttlePos(a, T[k]).p, pb = shuttlePos(b, T[k]).p;
    junctions.push({
      from: k, to: k + 1,
      at: { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 },
      time: T[k], sLeave: sLeave[k], sBoard: sBoard[k],
      readyDist: thresholdFor(a, b, T[k], window),
      flushDist: thresholdFor(a, b, T[k], flushWindow),
      bead: { x: beadR * Math.cos(beadAngles[k]), y: beadR * Math.sin(beadAngles[k]) },
      note: k,
    });
  }

  return {
    id: 'first-setting', name: 'First Setting',
    order: 'A wedding brooch, jade and gold.',
    rails: runs, junctions,
    stone: origin, stoneRadius: 19,
    finishTime, window, flushWindow,
    rosette: { ring: R, necklace: Rb, centers: C },
  };
}

export { dir };
