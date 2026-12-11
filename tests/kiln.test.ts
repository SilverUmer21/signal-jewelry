declare const process: { exit(code?: number): never };
// Every order must be winnable, and must teach what it says it teaches.
// Run with: npx tsx tests/kiln.test.ts
import { LEVELS } from '../src/kiln/levels';
import { makeLevel, checkLevel, scoreOf, Run, WIN, FLUSH } from '../src/kiln/rules';
import { solve, playPlan } from '../src/kiln/solver';

let failed = 0;
const check = (ok: boolean, msg: string) => { if (!ok) { failed++; console.log('  FAIL ' + msg); } };

// what each order is meant to ask of the player
const design: Record<string, { plainOrder: boolean; minFlush?: number; spare?: number }> = {
  'first-coat': { plainOrder: true, spare: 3 },
  'one-more-lap': { plainOrder: true, spare: 3 },
  'three-shades': { plainOrder: true, spare: 3 },
  'dont-burn-it': { plainOrder: true, spare: 3 },
  'kiln-cools': { plainOrder: true, spare: 1 },
  'gold-heat': { plainOrder: false, minFlush: 2 },
  'little-wheels': { plainOrder: true, spare: 2 },
  'your-choice': { plainOrder: true },
  'bridal-set': { plainOrder: true },
  'nawab': { plainOrder: false, minFlush: 2 },
  // chapter 2: gold leaf orders need at least one gold tap per leaf
  'gold-leaf': { plainOrder: false, minFlush: 1 },
  'leaf-on-deep': { plainOrder: false, minFlush: 1 },
  'twin-leaves': { plainOrder: false, minFlush: 2 },
  'small-leaf': { plainOrder: false, minFlush: 2 },
  'jharokha': { plainOrder: false, minFlush: 1 },
  'lamp-oil': { plainOrder: false, minFlush: 4 },
  'basant': { plainOrder: false, minFlush: 1 },
  'mehndi-night': { plainOrder: false, minFlush: 2 },
  'fountain': { plainOrder: false, minFlush: 2 },
  'begum': { plainOrder: false, minFlush: 4 },
  // chapter 3: matched pairs and coat totals
  'earrings': { plainOrder: true, spare: 2 },
  'mirror': { plainOrder: true },
  'by-the-coat': { plainOrder: true },
  'set-of-four': { plainOrder: true },
  'court-jeweller': { plainOrder: false, minFlush: 1 },
  'two-sets': { plainOrder: true },
  'diwan': { plainOrder: false, minFlush: 2 },
  'peacock': { plainOrder: false, minFlush: 2 },
  'vizier': { plainOrder: false, minFlush: 2 },
  'shahi': { plainOrder: false, minFlush: 3 },
};

console.log('order                 plain order   fewest gold taps   best run (waits per petal)   heat left');
for (const spec of LEVELS) {
  const L = makeLevel(spec);
  const probs = checkLevel(L);
  check(probs.length === 0, `${spec.name}: layout ${probs.join('; ')}`);
  const r = solve(L);
  const d = design[spec.id] ?? { plainOrder: !spec.leaf && (r.orderPlain !== null), minFlush: r.minFlush };
  check(r.seatPlain, `${spec.name}: a plain run with no waiting must reach the stone`);
  check(!!r.perfect && r.perfect.stars === 3, `${spec.name}: three stars must be possible`);
  check(!!r.orderPlain === d.plainOrder, `${spec.name}: plain taps ${d.plainOrder ? 'should' : 'should not'} meet the order`);
  if (d.minFlush !== undefined) check(r.minFlush === d.minFlush, `${spec.name}: needs ${d.minFlush} gold taps, solver says ${r.minFlush}`);
  if (d.spare !== undefined) check(r.spareLaps >= d.spare, `${spec.name}: wants ${d.spare} spare laps, has ${r.spareLaps}`);
  console.log(`${spec.name.padEnd(22)}${(r.orderPlain ? 'yes' : 'no').padEnd(14)}${String(r.minFlush).padEnd(19)}${r.perfect!.stays.join(' ').padEnd(29)}${r.perfect!.endHeat.toFixed(0)}`);
}

// the choice orders: the smart pick must be the cheap one
{
  const L = makeLevel(LEVELS.find((s) => s.id === 'your-choice')!);
  const plain = Array(L.np).fill(false);
  check(playPlan(L, [0, 1, 0, 1, 0], plain).order, 'Your Choice: both small rings deep works with plain taps');
  check(!playPlan(L, [2, 0, 2, 0, 0], plain).won, 'Your Choice: two big rings deep goes cold with plain taps');
  check(!playPlan(L, [2, 1, 0, 0, 0], plain).won, 'Your Choice: one big and one small goes cold with plain taps');
}

// the cheap route must be the one that works
{
  const L = makeLevel(LEVELS.find((s) => s.id === 'set-of-four')!);
  const need = Array(L.np).fill(false);
  check(playPlan(L, [0, 1, 0, 0, 1], need).order, 'Set of Four: deep small pair works with plain taps');
  check(!playPlan(L, [2, 0, 0, 2, 0], need).won, 'Set of Four: deep big pair goes cold with plain taps');
  const F = makeLevel(LEVELS.find((s) => s.id === 'fountain')!);
  const lf = Array.from({ length: F.np }, (_, k) => k === 0 || k === 3);
  check(playPlan(F, [0, 1, 0, 1, 0, 1], lf).order, 'Fountain: the three small rings deep works with gold on the leaves only');
  check(!playPlan(F, [2, 1, 0, 1, 0, 0], lf).order, 'Fountain: a big ring deep needs more gold than the leaves');
}

// gold leaf, pairs and totals in the score
{
  const s = LEVELS.find((x) => x.id === 'set-of-four')!;
  const ok = scoreOf(s, [1, 3, 1, 1, 3], [false, false, false, false, false], [false, false, false, false, false], true);
  check(ok.order && ok.total === 9, 'Set of Four: 1 3 1 1 3 is a good order');
  const bad = scoreOf(s, [2, 3, 1, 1, 3], [false, false, false, false, false], [], true);
  check(!bad.order && bad.pairMiss?.[0] === 0, 'Set of Four: an unmatched pair fails');
  const g = LEVELS.find((x) => x.id === 'gold-leaf')!;
  check(!scoreOf(g, [1, 2, 1, 1], [false, false, false, false], [true, false, true, true], true).order, 'Gold Leaf: no gold on the leaf fails');
  check(scoreOf(g, [1, 2, 1, 1], [false, false, false, false], [false, true, false, false], true).order, 'Gold Leaf: gold on the leaf is enough');
}

// rules
{
  const L = makeLevel(LEVELS[1]);
  const Lc = makeLevel(LEVELS.find((s) => s.id === 'kiln-cools')!);
  const run = new Run(L);
  // waiting on a big ring: coats 1, 2, 3, then burnt
  run.tap(run.nextExit); // leave petal 0 with 1 coat
  check(run.coats[0] === 1, 'leaving at the first meeting gives 1 coat');
  const b = run.nextExit;
  run.advance(b + 2.5 * L.P);
  check(run.coats[1] === 3 && !run.burnt[1], 'a big ring holds 3 coats after two missed meetings');
  run.advance(b + 3 * L.P);
  check(run.burnt[1], 'the fourth lap burns the petal');
  // a small ring pours two coats per wait
  const S = makeLevel(LEVELS.find((s) => s.id === 'little-wheels')!);
  const r2 = new Run(S);
  r2.tap(r2.nextExit + S.P); // petal 0: 2 coats
  check(r2.coats[0] === 2, 'big ring left after one wait has 2 coats');
  const t1 = r2.nextExit + S.P;
  r2.tap(t1);
  check(r2.coats[1] === 3, 'small ring left after one wait has 3 coats');
  // tap timing: inside the window passes, outside costs heat
  const r3 = new Run(Lc);
  const h0 = r3.heat;
  check(r3.tap(r3.nextExit - WIN - 0.05).kind === 'miss' && r3.heat < h0, 'an early tap misses and costs heat');
  check(new Run(L).tap(0.1).kind === 'miss' && new Run(L).heat === 100, 'before the kiln matters, a miss costs nothing');
  check(r3.tap(r3.nextExit - FLUSH + 0.01).kind === 'pass' && r3.flush[0], 'a tap close to the meeting is flush');
  // cold and stoke
  const r4 = new Run(Lc);
  r4.advance(1000);
  check(r4.cold, 'the kiln goes cold if nobody taps');
  check(r4.stoke(1000) && !r4.over && r4.heat === 40, 'stoking once brings it back');
  r4.advance(2000);
  check(!r4.stoke(2000), 'only one stoke per run');
}

console.log(failed ? `\n${failed} problems` : '\nkiln tests ok');
if (failed) process.exit(1);
