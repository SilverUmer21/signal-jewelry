import 'pixi.js/unsafe-eval';
import { Application, Container, Geometry, Mesh, RenderTexture, Shader, Sprite, Texture } from 'pixi.js';
import { buildFirstSetting, shuttlePos, Level } from './level';
import { Sim } from './sim';
import { VERTEX } from './render/glsl';
import { boardFragment } from './render/boardShader';
import { PIECE_FRAGMENT } from './render/pieceShader';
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
interface Pour { rail: number; s0: number; s1: number; start: number; dur: number; tinked: boolean; flush: boolean; junction: number; baked?: boolean; bakeNow?: boolean }
let pours: Pour[] = [];
let snapStart = -1, snapFrom = 0, snapTo = 0;
let ringDrawStart = 0;
let missAt = -10;
let seatAt = -1;
let settleAt: number[] = [];
let stoneBaked = false;
const bakes: { x0: number; y0: number; x1: number; y1: number }[] = [];
const STONE_BOX = { x0: -30, y0: -30, x1: 30, y1: 30 };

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
      },
    },
  });
}

const boardShader = makeBoardShader();
const boardGeom = new Geometry({ attributes: { aPosition: quad(0, 0, 1, 1) }, indexBuffer: [0, 1, 2, 0, 2, 3] });
const boardMesh = new Mesh({ geometry: boardGeom, shader: boardShader });
const liveGeom = new Geometry({ attributes: { aPosition: quad(0, 0, 1, 1) }, indexBuffer: [0, 1, 2, 0, 2, 3] });
const liveMesh = new Mesh({ geometry: liveGeom, shader: boardShader });
liveMesh.visible = false;

const bakeGeom = new Geometry({ attributes: { aPosition: quad(0, 0, 1, 1) }, indexBuffer: [0, 1, 2, 0, 2, 3] });
const bakeMesh = new Mesh({ geometry: bakeGeom, shader: boardShader });
let boardRT: RenderTexture | null = null;
const boardSprite = new Sprite();
const piecesLayer = new Container();

// Polish sweep at the end: one band of light crosses the finished brooch. It
// reads the baked board, so metal gleams and enamel only glints.
const sweepShader = Shader.from({
  gl: { vertex: VERTEX, name: 'sweep', fragment: `
precision highp float;
in vec2 vPos;
out vec4 finalColor;
uniform sampler2D uTex;
uniform vec2 uSize;
uniform vec2 uCenter;
uniform float uScale;
uniform float uSweep;
void main() {
  vec2 p = (vPos - uCenter) / uScale;
  float inside = smoothstep(193.0, 186.0, length(p));
  vec3 c = texture(uTex, vPos / uSize).rgb;
  float lum = dot(c, vec3(0.3, 0.55, 0.15));
  float band = dot(p, normalize(vec2(1.0, 0.7))) / 260.0 - uSweep;
  float k = exp(-band * band * 70.0) * inside;
  finalColor = vec4(vec3(1.0, 0.95, 0.86) * k * (0.05 + 1.1 * lum * lum), 0.0);
}` },
  resources: {
    uTex: Texture.WHITE.source,
    s: {
      uSize: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
      uCenter: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
      uScale: { value: 1, type: 'f32' },
      uSweep: { value: -2, type: 'f32' },
    },
  },
});
const sweepGeom = new Geometry({ attributes: { aPosition: quad(0, 0, 1, 1) }, indexBuffer: [0, 1, 2, 0, 2, 3] });
const sweep = new Mesh({ geometry: sweepGeom, shader: sweepShader });
sweep.blendMode = 'add';
sweep.visible = false;
const sweepU = sweepShader.resources.s.uniforms;
app.stage.addChild(boardSprite, liveMesh, sweep, piecesLayer);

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
  const geom = new Geometry({ attributes: { aPosition: quad(0, 0, 1, 1) }, indexBuffer: [0, 1, 2, 0, 2, 3] });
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
  aa = 1 / (scale * app.renderer.resolution);
  const b = boardShader.resources.b.uniforms;
  b.uCenter[0] = center.x; b.uCenter[1] = center.y; b.uScale = scale; b.uAA = aa;
  (boardGeom.getAttribute('aPosition').buffer).data = quad(0, 0, W, H);
  boardRT?.destroy(true);
  boardRT = RenderTexture.create({ width: W, height: H, resolution: app.renderer.resolution });
  boardSprite.texture = boardRT;
  sweepShader.resources.uTex = boardRT.source;
  sweepU.uSize[0] = W; sweepU.uSize[1] = H; sweepU.uCenter[0] = center.x; sweepU.uCenter[1] = center.y; sweepU.uScale = scale;
  const sa = toScreen({ x: -200, y: -200 }), sb = toScreen({ x: 200, y: 200 });
  sweepGeom.getAttribute('aPosition').buffer.data = quad(sa.x, sa.y, sb.x, sb.y);
  ui.hint.style.top = `${center.y + 200 * scale + 4}px`;
  dirtyBoard = true;
}
let dirtyBoard = true;
window.addEventListener('resize', () => requestAnimationFrame(layout));

function bakeBoard() {
  app.renderer.render({ container: boardMesh, target: boardRT!, clear: true });
  dirtyBoard = false;
}

type Box = { x0: number; y0: number; x1: number; y1: number };
/** Re-bakes only one part of the board, so finishing a pour never stalls a frame. */
function bakeBox(box: Box) {
  const a = toScreen({ x: box.x0, y: box.y0 }), b = toScreen({ x: box.x1, y: box.y1 });
  bakeGeom.getAttribute('aPosition').buffer.data = quad(Math.floor(a.x) - 2, Math.floor(a.y) - 2, Math.ceil(b.x) + 2, Math.ceil(b.y) + 2);
  app.renderer.render({ container: bakeMesh, target: boardRT!, clear: false });
}

/** Shows the live board shader only over the area that is animating. */
function setLiveRect(boardRects: { x0: number; y0: number; x1: number; y1: number } | null) {
  if (!boardRects) { liveMesh.visible = false; return; }
  const a = toScreen({ x: boardRects.x0, y: boardRects.y0 }), b = toScreen({ x: boardRects.x1, y: boardRects.y1 });
  const pad = 2;
  liveGeom.getAttribute('aPosition').buffer.data = quad(Math.floor(a.x) - pad, Math.floor(a.y) - pad, Math.ceil(b.x) + pad, Math.ceil(b.y) + pad);
  liveMesh.visible = true;
}

function railBox(i: number) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const a of level.rails[i].rail.arcs) {
    x0 = Math.min(x0, a.cx - a.r); y0 = Math.min(y0, a.cy - a.r);
    x1 = Math.max(x1, a.cx + a.r); y1 = Math.max(y1, a.cy + a.r);
  }
  const m = 16;
  return { x0: x0 - m, y0: y0 - m, x1: x1 + m, y1: y1 + m };
}
const union = (a: ReturnType<typeof railBox>, b: ReturnType<typeof railBox>) => ({
  x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1),
});

// ------------------------------------------------------------------ run control
const now = () => performance.now();
const gameTime = (stamp = now()) => (stamp - runStart) / 1000;

function resetRun() {
  sim.reset();
  pours = []; stoneBaked = false; bakes.length = 0; snapStart = -1; missAt = -10; seatAt = -1; settleAt = level.rails.map(() => -10);
  ringDrawStart = 0;
  const b = boardShader.resources.b.uniforms;
  const fills = freshFills();
  fills.forEach((f, i) => { b.uFill[i * 2] = f[0]; b.uFill[i * 2 + 1] = f[1]; });
  b.uWet.fill(0); b.uBead.fill(0); b.uStone = 0; b.uSweep = -2;
  dirtyBoard = true;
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
  const s = toScreen(p), h = m.half * scale;
  m.geom.getAttribute('aPosition').buffer.data = quad(s.x - h, s.y - h, s.x + h, s.y + h);
}

function frame() {
  const t = phase === 'intro' ? 0 : gameTime();
  const b = boardShader.resources.b.uniforms;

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

  // enamel pours, beads, stone
  let live: ReturnType<typeof railBox> | null = null;
  for (const P of pours) {
    const k = ease((t - P.start) / P.dur);
    b.uFill[P.rail * 2] = P.s0;
    b.uFill[P.rail * 2 + 1] = t < P.start ? P.s0 : P.s0 + (P.s1 - P.s0) * k;
    const sinceEnd = t - (P.start + P.dur);
    b.uWet[P.rail] = t < P.start ? 0 : Math.max(0, 1 - Math.max(sinceEnd, 0) / 1.6);
    if (P.flush && P.junction >= 0) b.uBead[P.junction] = Math.max(0, Math.min(1, (t - P.start - P.dur + 0.1) / 0.35));
    if (!P.tinked && sinceEnd >= 0) {
      P.tinked = true; sound.tink();
      if (P.flush && P.junction >= 0) ui.beads.children[P.junction].className = 'on';
    }
    const active = t >= P.start - 0.05 && sinceEnd < 1.7;
    if (active) {
      let box = railBox(P.rail);
      if (P.junction >= 0) { const bd = level.junctions[P.junction].bead; box = union(box, { x0: bd.x - 8, y0: bd.y - 8, x1: bd.x + 8, y1: bd.y + 8 }); }
      live = live ? union(live, box) : box;
    }
    if (sinceEnd >= 1.7 && !P.baked) { P.baked = true; P.bakeNow = true; }
  }
  if (phase === 'won' && seatAt >= 0) {
    b.uStone = Math.max(0, Math.min(1, (t - seatAt - 0.18) / 0.28));
    if (t - seatAt < 0.75) live = live ? union(live, STONE_BOX) : STONE_BOX;
    else if (!stoneBaked) { stoneBaked = true; bakes.push(STONE_BOX); }
    const sw = (t - seatAt - 1.6) / 1.9;
    sweepU.uSweep = sw > 0 && sw < 1 ? -0.95 + sw * 1.9 : -2;
    sweep.visible = sw > 0 && sw < 1;
    if (t - seatAt > 1.3 && ui.result.hidden) showResult();
  } else sweep.visible = false;
  b.uTime = t;
  if (dirtyBoard) bakeBoard();
  for (const P of pours) if (P.bakeNow) {
    P.bakeNow = false;
    let box = railBox(P.rail);
    if (P.junction >= 0) { const bd = level.junctions[P.junction].bead; box = union(box, { x0: bd.x - 8, y0: bd.y - 8, x1: bd.x + 8, y1: bd.y + 8 }); }
    bakes.push(box);
  }
  while (bakes.length) bakeBox(bakes.pop()!);
  setLiveRect(live);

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
