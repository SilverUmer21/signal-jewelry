declare const process: { exitCode?: number; exit(code?: number): never };
import { buildFirstSetting } from '../src/level';
import { Sim } from '../src/sim';

let failed = 0;
const check = (name: string, ok: boolean, info = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`);
  if (!ok) failed++;
};

const L = buildFirstSetting();
const T = L.junctions.map((j) => j.time);

// Window length really is ~450 ms, flush ~150 ms, centred on the pass.
for (const [i, J] of L.junctions.entries()) {
  const sim = new Sim(L);
  let open = 0, flush = 0, first = Infinity, last = -Infinity;
  for (let t = J.time - 1; t <= J.time + 1; t += 0.001) {
    const d = sim.socketDistance(i, t);
    if (d <= J.readyDist) { open += 0.001; first = Math.min(first, t); last = Math.max(last, t); }
    if (d <= J.flushDist) flush += 0.001;
  }
  check(`junction ${i + 1} window`, Math.abs(open - 0.45) < 0.01 && Math.abs(flush - 0.15) < 0.01,
    `open ${(open * 1000).toFixed(0)}ms flush ${(flush * 1000).toFixed(0)}ms centre ${(((first + last) / 2 - J.time) * 1000).toFixed(0)}ms ready ${J.readyDist.toFixed(1)} flushD ${J.flushDist.toFixed(1)}`);
}

// A clean run with taps on every pass seats the stone at the finish time.
{
  const sim = new Sim(L);
  for (const t of T) {
    const r = sim.tap(t);
    if (r.kind !== 'transfer' || !r.flush) check('clean tap transfers flush', false, JSON.stringify(r));
  }
  const ev = sim.advance(L.finishTime + 0.01);
  check('clean run wins', sim.won && ev.some((e) => e.kind === 'seated'), `flushes ${sim.flushes.filter(Boolean).length}/6`);
  check('clean run is about 25 s', Math.abs(sim.endOfRide() - 25) < 0.01, sim.endOfRide().toFixed(2));
}

// Early and late taps never transfer and never end the run.
{
  const sim = new Sim(L);
  check('early tap is a miss', sim.tap(T[0] - 0.4).kind === 'miss');
  check('still riding rail 0', sim.rail === 0 && !sim.over);
  check('tap in window still works after a miss', sim.tap(T[0]).kind === 'transfer');
  check('late tap is a miss', sim.tap(T[0] + 0.5).kind === 'miss' && sim.rail === 1);
}

// One tap transfers at most once: a tap at the exact pass moves one rail only.
{
  const sim = new Sim(L);
  sim.tap(T[0]);
  check('one tap, one transfer', sim.rail === 1);
}

// Window edges: just inside transfers, just outside does not.
for (const [i, J] of L.junctions.entries()) {
  const probe = (dt: number) => {
    const sim = new Sim(L);
    for (let k = 0; k < i; k++) sim.tap(T[k]);
    return sim.tap(J.time + dt).kind;
  };
  check(`junction ${i + 1} edges`, probe(0.215) === 'transfer' && probe(-0.215) === 'transfer' && probe(0.24) === 'miss' && probe(-0.24) === 'miss');
}

// No tap: the spark rides into the first dead end.
{
  const sim = new Sim(L);
  const ev = sim.advance(30);
  check('no tap fails at a dead end', sim.failed && ev[0]?.kind === 'deadEnd', ev[0] ? `at ${ev[0].time.toFixed(2)}s` : '');
}

// Frame rate independence: stepping at 30, 60, 144 and 240 Hz with the same
// taps gives the same result, because taps carry their own timestamps.
{
  const results = [30, 60, 144, 240].map((hz) => {
    const sim = new Sim(L);
    const taps = [T[0] + 0.1, T[1] - 0.05, T[2] + 0.2, T[3], T[4] - 0.1, T[5] + 0.06];
    let ti = 0;
    for (let t = 0; t < 27; t += 1 / hz) {
      while (ti < taps.length && taps[ti] <= t) sim.tap(taps[ti++]);
      sim.advance(t);
    }
    return JSON.stringify([sim.won, sim.flushes]);
  });
  check('same result at 30/60/144/240 Hz', new Set(results).size === 1, results[0]);
}

// Retry resets everything.
{
  const sim = new Sim(L);
  sim.tap(T[0]); sim.advance(30);
  sim.reset();
  check('retry resets', sim.rail === 0 && !sim.over && sim.flushes.length === 0);
}

// Dead-end gap after each missed pass is short, so feedback is quick.
for (const [i, run] of L.rails.entries()) {
  if (i === 6) continue;
  const end = run.depart + run.rail.length / run.speed;
  check(`rail ${i} dead end comes ${(end - T[i]).toFixed(2)}s after its pass`, end - T[i] > 0.25 && end - T[i] < 1.2);
}

console.log(L.rails.map((r, i) => `rail ${i}: len ${r.rail.length.toFixed(0)} speed ${r.speed.toFixed(1)} depart ${r.depart.toFixed(2)}`).join('\n'));
if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log('all passed');
