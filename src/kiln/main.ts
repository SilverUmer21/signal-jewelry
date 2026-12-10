import 'pixi.js/unsafe-eval';
import { Application, Container, Geometry, Mesh, RenderTexture, Shader, Sprite, Texture } from 'pixi.js';
import { makeLevel, ringAngle, ringPos, Run, Level, Vec, WIN, FLUSH, MAX_COATS, mod } from './rules';
import { LEVELS, LevelSpec } from './levels';
import { kilnBoardFragment, regionIds } from './boardShader';
import { kilnCompositeFragment } from './compositeShader';
import { VERTEX } from '../render/glsl';
import { PIECE_FRAGMENT } from '../render/pieceShader';
import { Sound, haptic } from '../audio';

const TAU = Math.PI * 2;
const BOARD_SPAN = 396;
const PIECE = 0.7;        // shuttles are a little smaller than in First Setting
const sound = new Sound();

const $ = (id: string) => document.getElementById(id)!;
const ui = {
  orderTag: $('orderTag'), orderLine: $('orderLine'), orderAsk: $('orderAsk'), order: $('order'),
  hint: $('hint'), heat: $('heat'), heatFill: $('heatFill'), beads: $('beads'),
  result: $('result'), resTag: $('resTag'), resStars: $('resStars'), resTitle: $('resTitle'), resRows: $('resRows'),
  again: $('again') as HTMLButtonElement, next: $('next') as HTMLButtonElement, toMenu: $('toMenu') as HTMLButtonElement,
  cold: $('cold'), stoke: $('stoke') as HTMLButtonElement, restart: $('restart') as HTMLButtonElement, stokeNote: $('stokeNote'),
  menu: $('menu'), menuList: $('menuList'), menuBtn: $('menuBtn') as HTMLButtonElement, mute: $('mute') as HTMLButtonElement,
};

// ------------------------------------------------------------------ saved stars
const SAVE = 'sj-kiln-stars';
const stars: Record<string, number> = (() => { try { return JSON.parse(localStorage.getItem(SAVE) || '{}'); } catch { return {}; } })();
function saveStars(id: string, n: number) {
  if ((stars[id] ?? 0) >= n) return;
  stars[id] = n;
  try { localStorage.setItem(SAVE, JSON.stringify(stars)); } catch { /* private mode */ }
}
const starText = (n: number) => '★★★'.split('').map((s, i) => (i < n ? s : `<span class="off">${s}</span>`)).join('');

// ------------------------------------------------------------------ pixi
const app = new Application();
await app.init({
  resizeTo: window,
  resolution: Math.min(window.devicePixelRatio || 1, 2),
  autoDensity: true, antialias: false, background: '#101924', preference: 'webgl',
});
$('stage').appendChild(app.canvas);

const quad = (x0: number, y0: number, x1: number, y1: number) => new Float32Array([x0, y0, x1, y0, x1, y1, x0, y1]);
const newQuadGeom = () => new Geometry({ attributes: { aPosition: quad(0, 0, 1, 1) }, indexBuffer: [0, 1, 2, 0, 2, 3] });
function setQuad(g: Geometry, x0: number, y0: number, x1: number, y1: number) {
  const buf = g.getAttribute('aPosition').buffer;
  const d = buf.data as Float32Array;
  d[0] = x0; d[1] = y0; d[2] = x1; d[3] = y0; d[4] = x1; d[5] = y1; d[6] = x0; d[7] = y1;
  buf.update();
}

const boardSprite = new Sprite();
const compLayer = new Container();
const piecesLayer = new Container();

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
app.stage.addChild(boardSprite, compLayer, sweep, piecesLayer);

interface Piece { mesh: Mesh<Geometry, Shader>; geom: Geometry; shader: Shader; half: number }
function pieceMesh(mode: number, half: number): Piece {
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
const shuttlePool: Piece[] = [];
let shuttles: Piece[] = [];
const spark = pieceMesh(1, 24);

// ------------------------------------------------------------------ level state
let LI = 0;
let L: Level;
let spec: LevelSpec;
let run: Run;
let NR = 0, NP = 0, NB = 0;
let boardShader: Shader | null = null;
let compShader: Shader | null = null;
let compMesh: Mesh<Geometry, Shader> | null = null;
const compGeom = newQuadGeom();
const screenGeom = newQuadGeom(), squareGeom = newQuadGeom();
let bareRT: RenderTexture | null = null, fullRT: RenderTexture | null = null, infoRT: RenderTexture | null = null;

type Phase = 'menu' | 'intro' | 'play' | 'cold' | 'won';
let phase: Phase = 'menu';
let runStart = 0, frozenAt = 0;

// per-ring paint state, in game seconds
let boardAt: number[] = [], leaveAt: number[] = [], burnAt: number[] = [];
let beadAt: number[] = [], beadFlush: boolean[] = [];
let snapStart = -1, snapFrom = 0, snapTo = 0;
let missAt = -10, receiveAt: number[] = [];

function buildLevel(i: number) {
  LI = i; spec = LEVELS[i]; L = makeLevel(spec); run = new Run(L);
  NR = L.rings.length; NP = L.np; NB = L.junctions.length;

  boardShader?.destroy();
  boardShader = Shader.from({
    gl: { vertex: VERTEX, fragment: kilnBoardFragment(L), name: `kboard${i}` },
    resources: {
      b: {
        uCenter: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
        uScale: { value: 1, type: 'f32' },
        uAA: { value: 1, type: 'f32' },
        uFull: { value: 0, type: 'f32' },
        uMode: { value: 0, type: 'f32' },
      },
    },
  });
  if (compMesh) { compLayer.removeChild(compMesh); compMesh.destroy(); }
  compShader?.destroy();
  compShader = Shader.from({
    gl: { vertex: VERTEX, fragment: kilnCompositeFragment(NR, 3 * NP, NB), name: `kcomp${i}` },
    resources: {
      uBare: Texture.WHITE.source, uFull: Texture.WHITE.source, uInfo: Texture.WHITE.source,
      c: {
        uScreen: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
        uSqO: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
        uSqS: { value: 1, type: 'f32' },
        uRing: { value: new Float32Array(NR * 4), type: 'vec4<f32>', size: NR },
        uCoat: { value: new Float32Array(NR), type: 'f32', size: NR },
        uLen: { value: new Float32Array(L.rings.map((r) => TAU * r.r)), type: 'f32', size: NR },
        uActive: { value: -1, type: 'f32' },
        uPip: { value: new Float32Array(3 * NP), type: 'f32', size: 3 * NP },
        uBead: { value: new Float32Array(NB), type: 'f32', size: NB },
        uStone: { value: 0, type: 'f32' },
      },
    },
  });
  compMesh = new Mesh({ geometry: compGeom, shader: compShader });
  compLayer.addChild(compMesh);

  while (shuttlePool.length < NR) shuttlePool.push(pieceMesh(0, 22));
  shuttles = shuttlePool.slice(0, NR);
  shuttlePool.forEach((p, k) => { p.mesh.visible = k < NR; });
  piecesLayer.addChild(spark.mesh);   // spark on top

  // order card
  ui.orderTag.textContent = `Order ${i + 1} · ${spec.name}`;
  ui.orderLine.textContent = spec.line;
  ui.orderAsk.innerHTML = askText(spec);
  ui.heat.hidden = spec.drain <= 0;
  ui.beads.innerHTML = L.junctions.map(() => '<i class="cup"></i>').join('');
  layout();
  warm();
  resetRun();
  phase = 'intro';
  showHint(spec.teach, true);
}

function askText(s: LevelSpec) {
  const word = (n: number) => ['', 'pale', 'rich', 'deep'][n] ?? `${n}`;
  if (s.targets) return `Coats: ${s.targets.map((n) => `<b>${n}</b>`).join(' · ')} <span style="opacity:.7">(${s.targets.map(word).join(', ')})</span>`;
  const p = s.pick!;
  const fixed = Object.entries(p.fixed ?? {}).map(([k, n]) => `petal ${+k + 1} ${word(n)}`).join(', ');
  return `${fixed ? `${fixed}, then ` : ''}any <b>${p.n}</b> more ${word(p.deep)} (<b>${p.deep}</b>), the rest ${word(p.rest)} (<b>${p.rest}</b>)`;
}

// ------------------------------------------------------------------ layout and bake
let W = 0, H = 0, scale = 1, center: Vec = { x: 0, y: 0 }, aa = 1;
const toScreen = (p: Vec): Vec => ({ x: center.x + p.x * scale, y: center.y + p.y * scale });

function layout() {
  if (!boardShader || !compShader) return;
  W = app.screen.width; H = app.screen.height;
  const top = Math.max(118, H * 0.15), bottom = Math.max(70, H * 0.09);
  const avail = H - top - bottom;
  scale = Math.min((W - 8) / BOARD_SPAN, avail / BOARD_SPAN);
  // keep the brooch near the order card, so the result card leaves it in view
  const span = BOARD_SPAN * scale;
  center = { x: W / 2, y: top + span / 2 + Math.max(0, avail - span) * 0.15 };
  const res = app.renderer.resolution;
  aa = 1 / (scale * res);
  const S = Math.ceil(400 * scale);
  const sq = { x: center.x - S / 2, y: center.y - S / 2 };

  const old = [bareRT, fullRT, infoRT];
  bareRT = RenderTexture.create({ width: W, height: H, resolution: res });
  fullRT = RenderTexture.create({ width: S, height: S, resolution: res });
  infoRT = RenderTexture.create({ width: S, height: S, resolution: res, scaleMode: 'nearest' });

  const b = boardShader.resources.b.uniforms;
  b.uScale = scale; b.uAA = aa;
  const screenMesh = new Mesh({ geometry: screenGeom, shader: boardShader });
  const squareMesh = new Mesh({ geometry: squareGeom, shader: boardShader });
  setQuad(screenGeom, 0, 0, W, H);
  b.uCenter[0] = center.x; b.uCenter[1] = center.y; b.uFull = 0; b.uMode = 0;
  app.renderer.render({ container: screenMesh, target: bareRT, clear: true });
  setQuad(squareGeom, 0, 0, S, S);
  b.uCenter[0] = S / 2; b.uCenter[1] = S / 2; b.uFull = 1;
  app.renderer.render({ container: squareMesh, target: fullRT, clear: true });
  b.uMode = 1;
  app.renderer.render({ container: squareMesh, target: infoRT, clear: true });
  b.uMode = 0; b.uFull = 0;
  screenMesh.destroy(); squareMesh.destroy();

  boardSprite.texture = bareRT;
  compShader.resources.uBare = bareRT.source;
  compShader.resources.uFull = fullRT.source;
  compShader.resources.uInfo = infoRT.source;
  const cu = compShader.resources.c.uniforms;
  cu.uScreen[0] = W; cu.uScreen[1] = H; cu.uSqO[0] = sq.x; cu.uSqO[1] = sq.y; cu.uSqS = S;
  setQuad(compGeom, sq.x, sq.y, sq.x + S, sq.y + S);

  sweepShader.resources.uTex = fullRT.source;
  sweepU.uSqO[0] = sq.x; sweepU.uSqO[1] = sq.y; sweepU.uSqS = S;
  sweepU.uCenter[0] = center.x; sweepU.uCenter[1] = center.y; sweepU.uScale = scale;
  setQuad(sweepGeom, sq.x, sq.y, sq.x + S, sq.y + S);
  old.forEach((rt) => rt?.destroy(true));
  ui.hint.style.top = `${center.y + 194 * scale + 2}px`;
}
let resizeTimer = 0;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = window.setTimeout(layout, 150); });

// compile the shaders now, so nothing compiles in the middle of a run
function warm() {
  const t = RenderTexture.create({ width: 4, height: 4 });
  sweep.visible = true;
  app.renderer.render({ container: app.stage, target: t, clear: true });
  sweep.visible = false;
  t.destroy(true);
}

// ------------------------------------------------------------------ run control
const now = () => performance.now();
const gameTime = (stamp = now()) => (phase === 'cold' ? frozenAt : (stamp - runStart) / 1000);

function resetRun() {
  run.reset();
  boardAt = Array(NR).fill(Infinity); boardAt[0] = 0;
  leaveAt = Array(NR).fill(Infinity); burnAt = Array(NR).fill(Infinity);
  beadAt = Array(NB).fill(Infinity); beadFlush = Array(NB).fill(false);
  receiveAt = Array(NR).fill(-10);
  snapStart = -1; missAt = -10;
  sweep.visible = false;
  ui.result.hidden = true; ui.cold.hidden = true;
  [...ui.beads.children].forEach((c) => { c.className = 'cup'; });
  setHeat(run.heat);
}

function startRun() {
  resetRun();
  phase = 'play';
  runStart = now();
  ui.order.style.opacity = '0.6';
  showHint(LI < 4 ? spec.teach : '', false);
}

let hintTimer = 0;
function showHint(text: string, stay: boolean) {
  clearTimeout(hintTimer);
  ui.hint.textContent = text || '';
  ui.hint.classList.toggle('on', !!text);
  if (text && !stay) hintTimer = window.setTimeout(() => ui.hint.classList.remove('on'), 5200);
}

function setHeat(h: number) {
  (ui.heatFill as HTMLElement).style.transform = `scaleX(${Math.max(0, h) / 100})`;
  ui.heat.classList.toggle('low', h < 25);
}

function onTap(stamp: number) {
  sound.unlock();
  if (phase === 'intro') { startRun(); return; }
  if (phase !== 'play') return;
  const t = gameTime(stamp);
  const r = run.tap(t);
  handleEvents(r.ev);
  if (r.kind === 'pass' || r.kind === 'seat') {
    const k = r.from;
    leaveAt[k] = t;
    snapStart = t; snapFrom = k; snapTo = k + 1;
    boardAt[k + 1] = r.time;
    receiveAt[k + 1] = t;
    beadAt[k] = t + 0.12; beadFlush[k] = r.flush;
    sound.click(0, r.flush ? 1.1 : 0.9);
    sound.note(k, 0.012, 0.15, r.flush);
    haptic(r.flush ? [10, 30, 6] : 10);
    if (r.flush) ui.beads.children[k].className = 'on';
    if (r.kind === 'seat') {
      phase = 'won';
      leaveAt[NP] = r.time + 0.35;
      sound.seat(0.18);
      saveStars(spec.id, run.score().stars);
    }
  } else if (r.kind === 'miss') {
    missAt = t;
    sound.miss();
  }
}

function handleEvents(ev: ReturnType<Run['advance']>) {
  for (const e of ev) {
    if (e.kind === 'coat') sound.tink(0);
    else if (e.kind === 'burn') { burnAt[e.ring] = e.time; sound.fade(); haptic([20, 40, 20]); }
    else if (e.kind === 'cold') {
      phase = 'cold'; frozenAt = e.time;
      sound.fade();
      ui.stoke.disabled = run.stoked;
      ui.stokeNote.textContent = run.stoked ? 'Already stoked once on this try.' : 'Stand-in for a rewarded ad. Once per try.';
      ui.cold.hidden = false;
      showHint('', false);
    }
  }
}

for (const ev of ['touchend', 'click']) window.addEventListener(ev, () => sound.unlock(), { passive: true });
app.canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); onTap(e.timeStamp); });
window.addEventListener('keydown', (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); onTap(e.timeStamp); } });
const btn = (b: HTMLElement, f: () => void) => b.addEventListener('click', (e) => { e.stopPropagation(); sound.unlock(); f(); });
btn(ui.again, () => startRun());
btn(ui.next, () => { ui.result.hidden = true; buildLevel(Math.min(LI + 1, LEVELS.length - 1)); });
btn(ui.toMenu, () => openMenu());
btn(ui.menuBtn, () => openMenu());
btn(ui.restart, () => startRun());
btn(ui.stoke, () => {
  if (!run.stoke(frozenAt)) return;
  ui.cold.hidden = true;
  phase = 'play';
  runStart = now() - frozenAt * 1000;
  setHeat(run.heat);
});
btn(ui.mute, () => {
  sound.muted = !sound.muted;
  ui.mute.classList.toggle('off', sound.muted);
  ui.mute.setAttribute('aria-label', sound.muted ? 'Sound off' : 'Sound on');
});

function openMenu() {
  phase = 'menu';
  ui.result.hidden = true; ui.cold.hidden = true; showHint('', false);
  ui.menuList.innerHTML = LEVELS.map((s, i) => `<li><button type="button" data-i="${i}"><span class="n">${i + 1}</span><span class="nm">${s.name}</span><span class="st">${starText(stars[s.id] ?? 0)}</span></button></li>`).join('');
  ui.menu.hidden = false;
}
ui.menuList.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b) return;
  e.stopPropagation(); sound.unlock();
  ui.menu.hidden = true;
  buildLevel(+b.dataset.i!);
});

// ------------------------------------------------------------------ frame
const ease = (x: number) => 1 - Math.pow(1 - Math.min(Math.max(x, 0), 1), 3);
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);

function placeQuad(m: Piece, p: Vec, size = 1) {
  const sx = center.x + p.x * scale, sy = center.y + p.y * scale, h = m.half * scale * size;
  setQuad(m.geom, sx - h, sy - h, sx + h, sy + h);
}

function frame() {
  if (!compShader || phase === 'menu' && !L) return;
  const t = phase === 'intro' || phase === 'menu' ? 0 : gameTime();
  if (phase === 'play') handleEvents(run.advance(t));
  if (phase === 'play' && spec.drain > 0) setHeat(run.heatAt(t));

  const cu = compShader.resources.c.uniforms;
  // enamel on each ring: where the spark has been, how many times
  for (let k = 0; k < NR; k++) {
    const R = L.rings[k], len = TAU * R.r;
    const b0 = boardAt[k];
    let sE = 0, d = 0;
    if (b0 < Infinity) {
      sE = mod(ringAngle(R, b0), TAU) * R.r;
      const until = Math.min(t, leaveAt[k]);
      d = Math.min(Math.max(0, (until - b0) * Math.abs(R.w) * R.r), MAX_COATS * len + 2);
    }
    const isStone = k === NP;
    const settle = isStone ? ease((t - leaveAt[k]) / 0.7) : ease((t - leaveAt[k] - 0.05) / 0.45);
    const coat = isStone ? 2 : Math.min(run.coats[k] ?? 0, MAX_COATS);
    cu.uRing[k * 4] = sE; cu.uRing[k * 4 + 1] = isStone ? 0 : d;
    cu.uRing[k * 4 + 2] = leaveAt[k] < Infinity ? settle : 0;
    cu.uRing[k * 4 + 3] = clamp01((t - burnAt[k]) / 0.6);
    cu.uCoat[k] = coat;
  }
  cu.uActive = phase === 'play' || phase === 'cold' ? run.ring : -1;
  for (let k = 0; k < NP; k++) {
    for (let i = 0; i < 3; i++) cu.uPip[3 * k + i] = run.burnt[k] && t >= burnAt[k] ? 2 : (run.coats[k] ?? 0) > i && boardAt[k] <= t ? 1 : 0;
  }
  for (let j = 0; j < NB; j++) cu.uBead[j] = beadFlush[j] ? clamp01((t - beadAt[j]) / 0.3) : 0;

  const seatT = run.won ? run.seatAt : -1;
  if (phase === 'won' && seatT >= 0) {
    cu.uStone = clamp01((t - seatT - 0.25) / 0.3);
    const sw = (t - seatT - 1.4) / 1.9;
    sweepU.uSweep = sw > 0 && sw < 1 ? -0.95 + sw * 1.9 : -2;
    sweep.visible = sw > 0 && sw < 1;
    if (t - seatT > 1.2 && ui.result.hidden) showResult();
  } else { cu.uStone = 0; sweep.visible = false; }

  // shuttles: every ring's carriage keeps turning
  const next = run.ring + 1;
  const tNext = run.nextExit;
  L.rings.forEach((R, i) => {
    const m = shuttles[i];
    const p = ringPos(R, t);
    placeQuad(m, p, PIECE);
    const u = m.shader.resources.p.uniforms;
    u.uScale = scale * PIECE; u.uAA = aa / PIECE;
    const s = toScreen(p); u.uPos[0] = s.x; u.uPos[1] = s.y;
    const st = t - receiveAt[i];
    u.uSettle = st >= 0 && st < 0.3 ? 1 - 0.07 * Math.sin((st / 0.3) * Math.PI) : 1;
    if ((phase === 'play' || phase === 'intro') && i === next) {
      const lead = tNext - t;
      u.uRing[0] = 1;
      u.uRing[1] = lead <= WIN ? 1 : clamp01(1 - (lead - WIN) / 0.75);
      u.uRing[2] = Math.abs(lead) <= FLUSH ? 1 : 0;
      u.uRing[3] = 1;
    } else u.uRing[3] = 0;
  });

  // spark
  {
    const u = spark.shader.resources.p.uniforms;
    const cur = ringPos(L.rings[Math.min(run.ring, NR - 1)], t);
    let p = cur;
    if (snapStart >= 0 && t - snapStart < 0.11) {
      const a = ringPos(L.rings[snapFrom], t), c = ringPos(L.rings[snapTo], t);
      const k = ease((t - snapStart) / 0.11);
      p = { x: a.x + (c.x - a.x) * k, y: a.y + (c.y - a.y) * k };
    }
    if (phase === 'won' && seatT >= 0) {
      const st = L.rings[NP].c, k = ease((t - seatT - 0.05) / 0.25);
      p = { x: cur.x + (st.x - cur.x) * k, y: cur.y + (st.y - cur.y) * k };
      u.uAlpha = 1 - clamp01((t - seatT - 0.28) / 0.12);
    } else u.uAlpha = phase === 'cold' ? 0.45 : 1;
    placeQuad(spark, p, PIECE);
    const s = toScreen(p); u.uPos[0] = s.x; u.uPos[1] = s.y;
    u.uScale = scale * PIECE; u.uAA = aa / PIECE;
    const mp = (t - missAt) / 0.32;
    u.uPulse = phase === 'play' && mp >= 0 && mp < 1 ? Math.max(mp, 0.001) : 0;
    u.uGlow = spec.drain > 0 ? 0.55 + 0.45 * run.heatAt(t) / 100 : 1;
  }
}

function showResult() {
  const sc = run.score();
  const word = (n: number) => ['none', 'pale', 'rich', 'deep'][n] ?? `${n}`;
  ui.resTag.textContent = `Order ${LI + 1} · ${spec.name}`;
  ui.resStars.innerHTML = starText(sc.stars);
  ui.resTitle.textContent = sc.stars === 3 ? 'Exactly what they asked for.' : sc.order ? 'The customer is happy.' : 'Set, but not quite the order.';
  const rows: [boolean, string][] = [[true, 'Stone set']];
  if (sc.order) rows.push([true, 'Order matched']);
  else {
    const bad = sc.good.findIndex((g) => !g);
    if (bad >= 0 && run.burnt[bad]) rows.push([false, `Petal ${bad + 1} burnt on a fourth lap`]);
    else if (bad >= 0 && spec.targets) rows.push([false, `Petal ${bad + 1} wanted ${word(spec.targets[bad])}, got ${word(run.coats[bad])}`]);
    else if (spec.pick) rows.push([false, `They wanted ${spec.pick.n} more ${word(spec.pick.deep)} petals, got ${sc.deep}`]);
    else rows.push([false, 'Order missed']);
  }
  rows.push([sc.gold >= spec.gold, `Gold beads: ${sc.gold} (${spec.gold} for the third star)`]);
  ui.resRows.innerHTML = rows.map(([ok, s]) => `<li class="${ok ? '' : 'no'}">${s}</li>`).join('');
  ui.next.hidden = LI >= LEVELS.length - 1;
  ui.result.hidden = false;
  ui.order.style.opacity = '1';
  showHint('', false);
  sound.melody(run.flush, 0.2);
}

app.ticker.add(frame);
const start = Math.max(0, Math.min(LEVELS.length - 1, (+(new URLSearchParams(location.search).get('order') ?? '1') || 1) - 1));
buildLevel(start);

// test hooks for screenshots and checks
(window as unknown as { __kiln: unknown }).__kiln = {
  get L() { return L; }, get run() { return run; }, LEVELS,
  load(i: number) { ui.menu.hidden = true; buildLevel(i); },
  setTime(t: number) { if (phase === 'intro') startRun(); runStart = now() - t * 1000; },
  tapAt(t: number) { onTap(runStart + t * 1000); },
  pause() { app.ticker.stop(); }, resume() { app.ticker.start(); }, frame,
  render() { frame(); app.render(); },
  menu: openMenu, regionIds: () => regionIds(L),
};
