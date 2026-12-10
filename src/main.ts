import 'pixi.js/unsafe-eval';
import { Application, Container, Geometry, Mesh, RenderTexture, Shader, Sprite, Texture } from 'pixi.js';
import { buildFirstSetting, shuttlePos, Level } from './level';
import { Sim } from './sim';
import { VERTEX } from './render/glsl';
import { boardFragment } from './render/boardShader';
import { PIECE_FRAGMENT } from './render/pieceShader';
import { compositeFragment } from './render/compositeShader';
import { Sound, haptic } from './audio';
import type { Vec } from './geometry';

const level: Level = buildFirstSetting();
const sim = new Sim(level);
const sound = new Sound();
const NR = level.rails.length, NJ = level.junctions.length;
const BOARD_SPAN = 396; // board units that must fit across the screen

const $ = (id: string) => document.getElementById(id)!;
const ui = {
  order: $('order'), hint: $('hint'), count: $('count'), beads: $('beads'),
  result: $('result'), resBeads: $('resBeads'), resNote: $('resNote'), again: $('again') as HTMLButtonElement,
  mute: $('mute') as HTMLButtonElement,
};
ui.beads.innerHTML = level.junctions.map(() => '<i class="cup"></i>').join('');

type Phase = 'intro' | 'play' | 'dead' | 'won';
let phase: Phase = 'intro';
let runStart = 0;            // performance.now() at t = 0
let hintShown = false;
let deadAt = 0;

// --- per-run animation state (all keyed to game time) ---
interface Pour { rail: number; s0: number; s1: number; start: number; dur: number; tinked: boolean; flush: boolean; junction: number }
let pours: Pour[] = [];
let snapStart = -1, snapFrom = 0, snapTo = 0;
let ringDrawStart = 0;
let missAt = -10;
let seatAt = -1;
let settleAt: number[] = [];

function freshFills() {
  return Array.from({ length: NR }, () => [1, 0] as [number, number]);
}

// ------------------------------------------------------------------ pixi
const app = new Application();
await app.init({
  resizeTo: window,
  resolution: Math.min(window.devicePixelRatio || 1, 2),
  autoDensity: true,
  antialias: false,
  background: '#101924',
  preference: 'webgl',
});
$('stage').appendChild(app.canvas);

const quad = (x0: number, y0: number, x1: number, y1: number) => new Float32Array([x0, y0, x1, y0, x1, y1, x0, y1]);

function makeBoardShader() {
  return Shader.from({
    gl: { vertex: VERTEX, fragment: boardFragment(level), name: 'board' },
    resources: {
      b: {
        uCenter: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
        uScale: { value: 1, type: 'f32' },
        uAA: { value: 1, type: 'f32' },
        uFill: { value: new Float32Array(NR * 2), type: 'vec2<f32>', size: NR },
        uWet: { value: new Float32Array(NR), type: 'f32', size: NR },
        uBead: { value: new Float32Array(NJ), type: 'f32', size: NJ },
        uStone: { value: 0, type: 'f32' },
        uSweep: { value: -2, type: 'f32' },
        uTime: { value: 0, type: 'f32' },
        uMode: { value: 0, type: 'f32' },
      },
    },
  });
}

const boardShader = makeBoardShader();
const newQuadGeom = () => new Geometry({ attributes: { aPosition: quad(0, 0, 1, 1) }, indexBuffer: [0, 1, 2, 0, 2, 3] });
function setQuad(g: Geometry, x0: number, y0: number, x1: number, y1: number) {
  const buf = g.getAttribute('aPosition').buffer;
  const d = buf.data as Float32Array;
  d[0] = x0; d[1] = y0; d[2] = x1; d[3] = y0; d[4] = x1; d[5] = y1; d[6] = x0; d[7] = y1;
  buf.update();
}
// the heavy board shader only ever draws into these textures, at load and on resize
const screenGeom = newQuadGeom();
const screenMesh = new Mesh({ geometry: screenGeom, shader: boardShader });
const squareGeom = newQuadGeom();
const squareMesh = new Mesh({ geometry: squareGeom, shader: boardShader });
let bareRT: RenderTexture | null = null, fullRT: RenderTexture | null = null, infoRT: RenderTexture | null = null;
const boardSprite = new Sprite();
const piecesLayer = new Container();

const compShader = Shader.from({
  gl: { vertex: VERTEX, fragment: compositeFragment(NR, NJ), name: 'composite' },
  resources: {
    uBare: Texture.WHITE.source, uFull: Texture.WHITE.source, uInfo: Texture.WHITE.source,
    c: {
      uScreen: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
      uSqO: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
      uSqS: { value: 1, type: 'f32' },
      uFill: { value: new Float32Array(NR * 2), type: 'vec2<f32>', size: NR },
      uWet: { value: new Float32Array(NR), type: 'f32', size: NR },
      uBead: { value: new Float32Array(NJ), type: 'f32', size: NJ },
      uStone: { value: 0, type: 'f32' },
    },
  },
});
const cu = compShader.resources.c.uniforms;
const compGeom = newQuadGeom();
const compMesh = new Mesh({ geometry: compGeom, shader: compShader });

// Polish sweep at the end: one band of light crosses the finished brooch. It
// reads the finished board, so metal gleams and enamel only glints.
const sweepShader = Shader.from({
  gl: { vertex: VERTEX, name: 'sweep', fragment: `
precision highp float;
in vec2 vPos;
out vec4 finalColor;
uniform sampler2D uTex;
uniform vec2 uSqO;
uniform float uSqS;
uniform vec2 uCenter;
uniform float uScale;
uniform float uSweep;
void main() {
  vec2 p = (vPos - uCenter) / uScale;
  float inside = smoothstep(193.0, 186.0, length(p));
  vec3 c = texture(uTex, (vPos - uSqO) / uSqS).rgb;
  float lum = dot(c, vec3(0.3, 0.55, 0.15));
  float band = dot(p, normalize(vec2(1.0, 0.7))) / 260.0 - uSweep;
  float k = exp(-band * band * 70.0) * inside;
  finalColor = vec4(vec3(1.0, 0.95, 0.86) * k * (0.05 + 1.1 * lum * lum), 0.0);
}` },
  resources: {
    uTex: Texture.WHITE.source,
    s: {
      uSqO: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
      uSqS: { value: 1, type: 'f32' },
      uCenter: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
      uScale: { value: 1, type: 'f32' },
      uSweep: { value: -2, type: 'f32' },
    },
  },
});
const sweepGeom = newQuadGeom();
const sweep = new Mesh({ geometry: sweepGeom, shader: sweepShader });
sweep.blendMode = 'add';
sweep.visible = false;
const sweepU = sweepShader.resources.s.uniforms;
app.stage.addChild(boardSprite, compMesh, sweep, piecesLayer);

function pieceMesh(mode: number, half: number) {
  const shader = Shader.from({
    gl: { vertex: VERTEX, fragment: PIECE_FRAGMENT, name: 'piece' },
    resources: {
      p: {
        uPos: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
        uScale: { value: 1, type: 'f32' },
        uAA: { value: 1, type: 'f32' },
        uMode: { value: mode, type: 'f32' },
        uRing: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
        uSettle: { value: 1, type: 'f32' },
        uAlpha: { value: 1, type: 'f32' },
        uPulse: { value: 0, type: 'f32' },
        uGlow: { value: 1, type: 'f32' },
      },
    },
  });
  const geom = newQuadGeom();
  const mesh = new Mesh({ geometry: geom, shader });
  piecesLayer.addChild(mesh);
  return { mesh, geom, shader, half };
}
const shuttles = level.rails.map(() => pieceMesh(0, 22));
const spark = pieceMesh(1, 24);

// ------------------------------------------------------------------ layout
let W = 0, H = 0, scale = 1, center: Vec = { x: 0, y: 0 }, aa = 1;
const toScreen = (p: Vec): Vec => ({ x: center.x + p.x * scale, y: center.y + p.y * scale });

function layout() {
  W = app.screen.width; H = app.screen.height;
  const top = Math.max(86, H * 0.12), bottom = Math.max(78, H * 0.1);
  const avail = H - top - bottom;
  scale = Math.min((W - 10) / BOARD_SPAN, avail / BOARD_SPAN);
  center = { x: W / 2, y: top + avail / 2 };
  const res = app.renderer.resolution;
  aa = 1 / (scale * res);
  const S = Math.ceil(400 * scale);
  const sq = { x: center.x - S / 2, y: center.y - S / 2 };

  bareRT?.destroy(true); fullRT?.destroy(true); infoRT?.destroy(true);
  bareRT = RenderTexture.create({ width: W, height: H, resolution: res });
  fullRT = RenderTexture.create({ width: S, height: S, resolution: res });
  infoRT = RenderTexture.create({ width: S, height: S, resolution: res, scaleMode: 'nearest' });

  // bake: bare board on the whole screen, then the finished board and the region map
  const b = boardShader.resources.b.uniforms;
  b.uScale = scale; b.uAA = aa; b.uSweep = -2; b.uWet.fill(0);
  setQuad(screenGeom, 0, 0, W, H);
  b.uCenter[0] = center.x; b.uCenter[1] = center.y;
  for (let i = 0; i < NR; i++) { b.uFill[i * 2] = 1; b.uFill[i * 2 + 1] = 0; }
  b.uBead.fill(0); b.uStone = 0; b.uMode = 0;
  app.renderer.render({ container: screenMesh, target: bareRT, clear: true });
  setQuad(squareGeom, 0, 0, S, S);
  b.uCenter[0] = S / 2; b.uCenter[1] = S / 2;
  for (let i = 0; i < NR; i++) { b.uFill[i * 2] = -10; b.uFill[i * 2 + 1] = 1e4; }
  b.uBead.fill(1); b.uStone = 1;
  app.renderer.render({ container: squareMesh, target: fullRT, clear: true });
  b.uMode = 1;
  app.renderer.render({ container: squareMesh, target: infoRT, clear: true });
  b.uMode = 0;

  boardSprite.texture = bareRT;
  compShader.resources.uBare = bareRT.source;
  compShader.resources.uFull = fullRT.source;
  compShader.resources.uInfo = infoRT.source;
  cu.uScreen[0] = W; cu.uScreen[1] = H; cu.uSqO[0] = sq.x; cu.uSqO[1] = sq.y; cu.uSqS = S;
  setQuad(compGeom, sq.x, sq.y, sq.x + S, sq.y + S);

  sweepShader.resources.uTex = fullRT.source;
  sweepU.uSqO[0] = sq.x; sweepU.uSqO[1] = sq.y; sweepU.uSqS = S;
  sweepU.uCenter[0] = center.x; sweepU.uCenter[1] = center.y; sweepU.uScale = scale;
  setQuad(sweepGeom, sq.x, sq.y, sq.x + S, sq.y + S);
  ui.hint.style.top = `${center.y + 200 * scale + 4}px`;
}
let resizeTimer = 0;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = window.setTimeout(layout, 150); });

// ------------------------------------------------------------------ run control
const now = () => performance.now();
const gameTime = (stamp = now()) => (stamp - runStart) / 1000;

function resetRun() {
  sim.reset();
  pours = []; snapStart = -1; missAt = -10; seatAt = -1; settleAt = level.rails.map(() => -10);
  ringDrawStart = 0;
  const fills = freshFills();
  fills.forEach((f, i) => { cu.uFill[i * 2] = f[0]; cu.uFill[i * 2 + 1] = f[1]; });
  cu.uWet.fill(0); cu.uBead.fill(0); cu.uStone = 0;
  sweep.visible = false;
  ui.result.hidden = true;
  [...ui.beads.children].forEach((c) => { c.className = 'cup'; });
  ui.count.textContent = '00 / 06';
}

function startRun() {
  resetRun();
  phase = 'play';
  runStart = now();
  ui.order.style.opacity = '0.55';
  if (!hintShown) { ui.hint.textContent = 'Tap when the rings meet'; ui.hint.classList.add('on'); }
}

function onTap(stamp: number) {
  sound.unlock();
  if (phase === 'intro') { startRun(); return; }
  if (phase === 'dead') { if (now() - deadAt > 180) startRun(); return; }
  if (phase !== 'play') return;
  const t = gameTime(stamp);
  const r = sim.tap(t);
  if (r.kind === 'transfer') {
    const J = level.junctions[r.junction];
    snapStart = t; snapFrom = J.from; snapTo = J.to;
    settleAt[J.to] = t;
    const s0 = J.from === 0 ? 0 : level.junctions[J.from - 1].sBoard;
    pours.push({ rail: J.from, s0, s1: shuttlePos(level.rails[J.from], t).s, start: t + 0.16, dur: 0.8, tinked: false, flush: r.flush, junction: r.junction });
    sound.click(0, r.flush ? 1.1 : 0.9);
    sound.note(J.note, 0.012, 0.15, r.flush);
    haptic(r.flush ? [10, 30, 6] : 10);
    ui.count.textContent = `${String(r.junction + 1).padStart(2, '0')} / 06`;
    ringDrawStart = t + 0.12;
    if (!hintShown) { hintShown = true; ui.hint.classList.remove('on'); }
  } else if (r.kind === 'miss') {
    missAt = t;
    sound.miss();
  }
}

// iOS only starts audio from some gestures, so try on these too
for (const ev of ['touchend', 'click']) window.addEventListener(ev, () => sound.unlock(), { passive: true });
app.canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); onTap(e.timeStamp); });
window.addEventListener('keydown', (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); onTap(e.timeStamp); } });
ui.again.addEventListener('click', (e) => { e.stopPropagation(); sound.unlock(); startRun(); });
ui.mute.addEventListener('click', (e) => {
  e.stopPropagation(); sound.muted = !sound.muted;
  ui.mute.classList.toggle('off', sound.muted);
  ui.mute.setAttribute('aria-label', sound.muted ? 'Sound off' : 'Sound on');
});

// ------------------------------------------------------------------ frame
const ease = (x: number) => 1 - Math.pow(1 - Math.min(Math.max(x, 0), 1), 3);
const springIn = (x: number) => { x = Math.min(Math.max(x, 0), 1); return 1 + Math.sin(x * Math.PI) * 0.35 * (1 - x) - (1 - x) * 0 ; };

function placeQuad(m: { geom: Geometry; half: number }, p: Vec) {
  const sx = center.x + p.x * scale, sy = center.y + p.y * scale, h = m.half * scale;
  setQuad(m.geom, sx - h, sy - h, sx + h, sy + h);
}

function frame() {
  const t = phase === 'intro' ? 0 : gameTime();
  // rules
  if (phase === 'play') {
    for (const ev of sim.advance(t)) {
      if (ev.kind === 'deadEnd') {
        phase = 'dead'; deadAt = now(); sound.fade();
        ui.hint.textContent = 'The spark faded. Tap to try again';
        ui.hint.classList.add('on');
      } else if (ev.kind === 'seated') {
        phase = 'won'; seatAt = ev.time;
        const last = NR - 1, J = level.junctions[NJ - 1];
        pours.push({ rail: last, s0: J.sBoard, s1: level.rails[last].rail.length, start: ev.time + 0.35, dur: 0.9, tinked: false, flush: false, junction: -1 });
        sound.seat(0.18);
      }
    }
  }

  // enamel pours, beads, stone: only uniforms change, the textures stay as baked
  for (const P of pours) {
    const k = ease((t - P.start) / P.dur);
    cu.uFill[P.rail * 2] = P.s0;
    cu.uFill[P.rail * 2 + 1] = t < P.start ? P.s0 : P.s0 + (P.s1 - P.s0) * k;
    const sinceEnd = t - (P.start + P.dur);
    cu.uWet[P.rail] = t < P.start ? 0 : Math.max(0, 1 - Math.max(sinceEnd, 0) / 1.6);
    if (P.flush && P.junction >= 0) cu.uBead[P.junction] = Math.max(0, Math.min(1, (t - P.start - P.dur + 0.1) / 0.35));
    if (!P.tinked && sinceEnd >= 0) {
      P.tinked = true; sound.tink();
      if (P.flush && P.junction >= 0) ui.beads.children[P.junction].className = 'on';
    }
  }
  if (phase === 'won' && seatAt >= 0) {
    cu.uStone = Math.max(0, Math.min(1, (t - seatAt - 0.18) / 0.28));
    const sw = (t - seatAt - 1.6) / 1.9;
    sweepU.uSweep = sw > 0 && sw < 1 ? -0.95 + sw * 1.9 : -2;
    sweep.visible = sw > 0 && sw < 1;
    if (t - seatAt > 1.3 && ui.result.hidden) showResult();
  } else sweep.visible = false;

  // shuttles
  const jNext = sim.rail < NJ ? sim.rail : -1;
  level.rails.forEach((run, i) => {
    const m = shuttles[i];
    const p = shuttlePos(run, t).p;
    placeQuad(m, p);
    const u = m.shader.resources.p.uniforms;
    u.uScale = scale; u.uAA = aa;
    const s = toScreen(p); u.uPos[0] = s.x; u.uPos[1] = s.y;
    const st = t - settleAt[i];
    u.uSettle = st >= 0 && st < 0.3 ? 1 - 0.07 * Math.sin((st / 0.3) * Math.PI) : 1;
    // the next receiver shows its ring
    if (phase !== 'won' && jNext >= 0 && level.junctions[jNext].to === i && sim.rail === level.junctions[jNext].from) {
      const J = level.junctions[jNext];
      const d = sim.socketDistance(jNext, t);
      const close = d <= J.readyDist ? 1 : Math.max(0, 1 - (d - J.readyDist) / (J.readyDist * 2.2));
      u.uRing[0] = Math.min(1, Math.max(0, (t - ringDrawStart) / 0.55));
      u.uRing[1] = close;
      u.uRing[2] = d <= J.flushDist ? 1 : 0;
      u.uRing[3] = 1;
    } else { u.uRing[3] = 0; }
  });

  // spark
  {
    const u = spark.shader.resources.p.uniforms;
    let p: Vec;
    const cur = shuttlePos(level.rails[sim.rail], t).p;
    if (snapStart >= 0 && t - snapStart < 0.11) {
      const a = shuttlePos(level.rails[snapFrom], t).p, c = shuttlePos(level.rails[snapTo], t).p;
      const k = ease((t - snapStart) / 0.11);
      p = { x: a.x + (c.x - a.x) * k, y: a.y + (c.y - a.y) * k };
    } else p = cur;
    if (phase === 'won' && seatAt >= 0) {
      const k = ease((t - seatAt) / 0.22);
      p = { x: cur.x + (level.stone.x - cur.x) * k, y: cur.y + (level.stone.y - cur.y) * k };
      u.uAlpha = 1 - Math.max(0, Math.min(1, (t - seatAt - 0.2) / 0.12));
    } else if (phase === 'dead') {
      u.uAlpha = Math.max(0, 1 - (now() - deadAt) / 380);
    } else u.uAlpha = 1;
    placeQuad(spark, p);
    const s = toScreen(p); u.uPos[0] = s.x; u.uPos[1] = s.y;
    u.uScale = scale; u.uAA = aa;
    const mp = (t - missAt) / 0.32;
    u.uPulse = phase === 'play' && mp >= 0 && mp < 1 ? Math.max(mp, 0.001) : 0;
  }
}

function showResult() {
  const gold = sim.flushes.filter(Boolean).length;
  ui.resBeads.textContent = `${gold} of 6 gold beads`;
  ui.resNote.textContent = gold === 6 ? 'Every seat flush. The customer will love it.' : 'Tap right as the rings close to set a gold bead.';
  ui.result.hidden = false;
  ui.hint.classList.remove('on');
  ui.order.style.opacity = '1';
  sound.melody(sim.flushes, 0.2);
}

layout();
// compile every shader now, so nothing compiles in the middle of a run
{
  const warm = RenderTexture.create({ width: 4, height: 4 });
  sweep.visible = true;
  app.renderer.render({ container: app.stage, target: warm, clear: true });
  sweep.visible = false;
  warm.destroy(true);
}
resetRun();
ui.hint.textContent = 'Tap to begin';
ui.hint.classList.add('on');
app.ticker.add(frame);

// test hooks for screenshots
(window as unknown as { __sj: unknown }).__sj = {
  level, sim,
  setTime(t: number) { if (phase === 'intro') startRun(); runStart = now() - t * 1000; },
  tapAt(t: number) { onTap(runStart + t * 1000); },
  pause() { app.ticker.stop(); }, resume() { app.ticker.start(); }, frame,
  render() { frame(); app.render(); },
};
void springIn;
