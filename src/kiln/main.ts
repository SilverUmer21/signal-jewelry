import 'pixi.js/unsafe-eval';
import { Application, Container, Geometry, Matrix, Mesh, RenderTexture, Shader, Sprite, Texture } from 'pixi.js';
import { makeLevel, ringAngle, ringPos, Run, Level, Vec, WIN, FLUSH, MAX_COATS, mod } from './rules';
import { LEVELS, LevelSpec } from './levels';
import { kilnBoardFragment, regionIds } from './boardShader';
import { kilnCompositeFragment } from './compositeShader';
import { VERTEX } from '../render/glsl';
import { PIECE_FRAGMENT } from '../render/pieceShader';
import { Sound, haptic } from '../audio';
import {
  CHAPTERS, AD_EVERY, GATE, save, persist, starsOf, chapterOf, chapterStars, chapterOpen, orderOpen, nextOrder,
  totalStars, recordWin, setThumb, lessonSeen, markLesson, resetProgress,
} from './progress';
import { chipsHTML, askHTML, starText, shade, LESSONS, buildMap, buildCabinet } from './screens';
import { loadAds, TARGET } from '../ads';
import { loadStore, type Store } from '../store';
import '@fontsource/cormorant-garamond/latin-500.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/cormorant-garamond/latin-700.css';
import '@fontsource/cormorant-garamond/latin-500-italic.css';
import '@fontsource/cormorant-garamond/latin-600-italic.css';

const TAU = Math.PI * 2;
const BOARD_SPAN = 396;
const PIECE = 0.7;
const sound = new Sound();
sound.muted = !save.sound;
const buzz = (p: number | number[]) => { if (save.haptics) haptic(p); };

// ads and the one purchase, per build: stand-ins on the web, AdMob in the app, the SDK on CrazyGames
const ads = await loadAds();
void ads.init({ adStart: () => { sound.muted = true; }, adEnd: () => { sound.muted = !save.sound; } });
const setPlaying = (on: boolean) => ads.gameplay(on);
let store: Store | null = null;
void loadStore().then(async (s) => {
  store = s;
  if (s && !save.noAds && await s.restore()) { save.noAds = true; persist(); }
});
let adBusy = false;

const $ = (id: string) => document.getElementById(id)!;
const B = (id: string) => $(id) as HTMLButtonElement;
const ui = {
  hud: $('hud'), order: $('order'), orderTag: $('orderTag'), orderLine: $('orderLine'), orderChips: $('orderChips'), orderAsk: $('orderAsk'),
  hint: $('hint'), start: $('start'), coach: $('coach'), coachText: $('coachText'),
  tally: $('tally'), heat: $('heat'), heatFill: $('heatFill'), beads: $('beads'), pauseBtn: B('pauseBtn'),
  result: $('result'), resTag: $('resTag'), resStars: $('resStars'), resTitle: $('resTitle'), resRows: $('resRows'), resNote: $('resNote'),
  again: B('again'), next: B('next'), toMap: B('toMap'),
  cold: $('cold'), stoke: B('stoke'), restart: B('restart'), stokeNote: $('stokeNote'),
  lesson: $('lesson'), lessonTag: $('lessonTag'), lessonTitle: $('lessonTitle'), lessonPic: $('lessonPic'), lessonText: $('lessonText'), lessonOk: B('lessonOk'),
  pause: $('pause'), pauseName: $('pauseName'), resume: B('resume'), pRestart: B('pRestart'), pMap: B('pMap'), pHome: B('pHome'), pSound: B('pSound'),
  home: $('home'), homeChapter: $('homeChapter'), cont: B('cont'), contL1: $('contL1'), contL2: $('contL2'),
  goMap: B('goMap'), goCab: B('goCab'), goSet: B('goSet'), homeStars: $('homeStars'),
  map: $('map'), mapBack: B('mapBack'), mapStars: $('mapStars'), mapScroll: $('mapScroll'), mapInner: $('mapInner'),
  cabinet: $('cabinet'), cabBack: B('cabBack'), cabCount: $('cabCount'), cabInner: $('cabInner'),
  piece: $('piece'), pieceImg: $('pieceImg') as HTMLImageElement, pieceTag: $('pieceTag'), pieceName: $('pieceName'), pieceLine: $('pieceLine'),
  pieceStars: $('pieceStars'), pieceClose: B('pieceClose'), piecePlay: B('piecePlay'),
  settings: $('settings'), sSound: B('sSound'), sBuzz: B('sBuzz'), sLessons: B('sLessons'), sReset: B('sReset'), sClose: B('sClose'),
  sNoAds: B('sNoAds'), sRestore: B('sRestore'), sPrivacy: B('sPrivacy'), sAdNote: $('sAdNote'),
  fade: $('fade'),
};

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

// ------------------------------------------------------------------ state
type Screen = 'home' | 'bench' | 'map' | 'cabinet';
type Phase = 'intro' | 'lesson' | 'play' | 'coach' | 'cold' | 'won' | 'paused';
let screen: Screen = 'home';
let phase: Phase = 'intro';
let pausedFrom: Phase = 'intro';

let LI = -1;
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
let runStart = 0, frozenAt = 0;

let boardAt: number[] = [], leaveAt: number[] = [], burnAt: number[] = [];
let beadAt: number[] = [], beadFlush: boolean[] = [];
let snapStart = -1, snapFrom = 0, snapTo = 0;
let missAt = -10, receiveAt: number[] = [];
let lastTally = -1;

// the first two orders hold the clock at each meeting and say what to do
let coaching = false, coachKind: 'tap' | 'wait' = 'tap', coachSkip = -1, coachCount = 0;
// a between-orders ad is due when the result card is left
let adDue = false;

/** Compiles an order's shaders and sets its pieces. Layout and bake follow. */
function buildLevel(i: number) {
  if (i === LI && boardShader) return;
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
  piecesLayer.addChild(spark.mesh);
  warmed = false;
}

// ------------------------------------------------------------------ layout and bake
let W = 0, H = 0, scale = 1, center: Vec = { x: 0, y: 0 }, aa = 1;
const toScreen = (p: Vec): Vec => ({ x: center.x + p.x * scale, y: center.y + p.y * scale });

/** Where the brooch sits: between the order card and the footer, or under the title on home. */
function frameBox() {
  W = app.screen.width; H = app.screen.height;
  if (screen === 'home') {
    const mast = ui.home.querySelector('.mast')!.getBoundingClientRect();
    const foot = ui.home.querySelector('.homefoot')!.getBoundingClientRect();
    return { top: mast.bottom + 8, bottom: H - foot.top + 14, bias: 0.5, pad: 28 };
  }
  const card = ui.order.getBoundingClientRect();
  // room under the brooch for one line of hint above the footer
  const foot = $('foot').getBoundingClientRect();
  const footTop = foot.height > 0 ? foot.top : H - 70;
  return { top: Math.max(card.bottom + 6, H * 0.1), bottom: Math.max(H - footTop + 34, 84), bias: 0.15, pad: 8 };
}

function layout() {
  if (!boardShader || !compShader) return;
  const { top, bottom, bias, pad } = frameBox();
  const avail = H - top - bottom;
  scale = Math.max(0.3, Math.min((W - pad) / BOARD_SPAN, avail / BOARD_SPAN));
  const span = BOARD_SPAN * scale;
  center = { x: W / 2, y: top + span / 2 + Math.max(0, avail - span) * bias };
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
  if (phase === 'coach') placeCoach();
  if (!warmed) warm();
}
// the start prompt lives in the footer, so the brooch leaves room for it
$('foot').prepend(ui.start);
ui.start.classList.add('on');
document.fonts?.ready.then(() => { if (screen === 'home' || screen === 'bench') layout(); });
let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => { if (screen === 'home' || screen === 'bench') layout(); }, 150);
});

// compile the shaders now, so nothing compiles in the middle of a run
let warmed = false;
function warm() {
  const t = RenderTexture.create({ width: 4, height: 4 });
  sweep.visible = true;
  app.renderer.render({ container: app.stage, target: t, clear: true });
  sweep.visible = false;
  t.destroy(true);
  warmed = true;
}

// ------------------------------------------------------------------ screens
let fading = false;
function go(f: () => void) {
  if (fading) return;
  setPlaying(false);
  fading = true;
  ui.fade.classList.add('on');
  window.setTimeout(() => {
    f();
    requestAnimationFrame(() => requestAnimationFrame(() => { ui.fade.classList.remove('on'); fading = false; }));
  }, 230);
}

function hideAll() {
  [ui.home, ui.hud, ui.map, ui.cabinet, ui.result, ui.cold, ui.lesson, ui.pause, ui.settings, ui.piece].forEach((e) => { e.hidden = true; });
  ui.coach.hidden = true;
  showHint('', false);
}

function setScreen(s: Screen) {
  screen = s;
  const opaque = s === 'map' || s === 'cabinet';
  if (opaque) app.ticker.stop(); else app.ticker.start();
  app.canvas.style.visibility = opaque ? 'hidden' : 'visible';
}

function openHome() {
  hideAll();
  const i = nextOrder();
  const any = totalStars() > 0;
  ui.contL1.textContent = any ? 'Continue' : 'Begin';
  ui.contL2.textContent = `Order ${i + 1} · ${LEVELS[i].name}`;
  ui.homeChapter.textContent = CHAPTERS[chapterOf(i)].name;
  ui.homeStars.textContent = any ? `${totalStars()} ★` : '';
  ui.home.hidden = false;
  setScreen('home');
  buildLevel(i);
  piecesLayer.visible = false;
  layout();
  homeT0 = performance.now();
}

function openMap() {
  hideAll();
  ui.map.hidden = false;
  setScreen('map');
  const { curY, stars } = buildMap(ui.mapInner, (i) => go(() => openBench(i)));
  ui.mapStars.textContent = `${stars} of ${LEVELS.length * 3} ★`;
  ui.mapScroll.scrollTop = Math.max(0, curY - ui.mapScroll.clientHeight * 0.55);
}

function openCabinet() {
  hideAll();
  ui.cabinet.hidden = false;
  setScreen('cabinet');
  const made = buildCabinet(ui.cabInner, openPiece);
  ui.cabCount.textContent = `${made} of ${LEVELS.length}`;
}

function openPiece(i: number) {
  const s = LEVELS[i];
  const img = save.thumbs[s.id];
  ui.pieceImg.hidden = !img;
  if (img) ui.pieceImg.src = img;
  ui.pieceTag.textContent = `Order ${i + 1} · ${CHAPTERS[chapterOf(i)].name}`;
  ui.pieceName.textContent = s.name;
  ui.pieceLine.textContent = `“${s.line}”`;
  ui.pieceStars.innerHTML = starText(starsOf(i));
  ui.piecePlay.onclick = (e) => { e.stopPropagation(); go(() => openBench(i)); };
  ui.piece.hidden = false;
}

function openSettings() {
  ui.sSound.classList.toggle('on', save.sound);
  ui.sBuzz.classList.toggle('on', save.haptics);
  ui.sReset.textContent = 'Reset progress';
  ui.sReset.dataset.armed = '';
  ui.settings.hidden = false;
  void refreshShop();
}

/** The Remove ads, Restore and privacy rows of the settings sheet. */
async function refreshShop(msg?: string) {
  ui.sPrivacy.hidden = !ads.privacyOptionsRequired();
  const s = store;
  ui.sNoAds.hidden = ui.sRestore.hidden = !s || save.noAds;
  if (!s) { ui.sAdNote.textContent = msg ?? ads.note; return; }
  if (save.noAds) { ui.sAdNote.textContent = msg ?? 'Ads between orders are off. Thank you for supporting the game.'; return; }
  ui.sAdNote.textContent = msg ?? 'Remove ads turns off the ads between orders. The ad you can choose to watch to stoke a cold kiln stays.';
  ui.sNoAds.disabled = false;
  const p = await s.price();
  if (!save.noAds) ui.sNoAds.textContent = p ? `Remove ads · ${p}` : 'Remove ads';
}

// ------------------------------------------------------------------ the bench
function openBench(i: number) {
  hideAll();
  ui.hud.hidden = false;
  setScreen('bench');
  buildLevel(i);
  piecesLayer.visible = true;
  ui.orderTag.textContent = `Order ${i + 1} · ${spec.name}`;
  ui.orderLine.textContent = spec.line;
  ui.orderChips.innerHTML = chipsHTML(spec);
  const ask = askHTML(spec, i);
  ui.orderAsk.innerHTML = ask;
  ui.orderAsk.hidden = !ask;
  ui.heat.hidden = spec.drain <= 0;
  ui.tally.hidden = spec.total === undefined;
  ui.tally.innerHTML = `Coats <b>0</b> / ${spec.total ?? 0}`;
  const leaf = new Set(spec.leaf ?? []);
  ui.beads.innerHTML = L.junctions.map((_, k) => `<i class="cup${leaf.has(k) ? ' lf' : ''}"></i>`).join('');
  layout();
  resetRun();
  const lesson = LESSONS[spec.id];
  if (lesson && !lessonSeen(lesson.key)) showLesson(lesson.key);
  else toIntro();
}

function showLesson(key: string) {
  const l = Object.values(LESSONS).find((x) => x.key === key)!;
  phase = 'lesson';
  ui.lessonTag.textContent = l.tag;
  ui.lessonTitle.textContent = l.title;
  ui.lessonPic.innerHTML = l.pic;
  ui.lessonText.textContent = l.text;
  ui.lesson.hidden = false;
  ui.start.style.visibility = 'hidden';
  ui.lessonOk.onclick = (e) => { e.stopPropagation(); sound.unlock(); markLesson(key); ui.lesson.hidden = true; toIntro(); };
}

function toIntro() {
  phase = 'intro';
  ui.order.style.opacity = '1';
  ui.start.style.visibility = 'visible';
  showHint(spec.teach, true);
}

const now = () => performance.now();
const gameTime = (stamp = now()) => (phase === 'cold' || phase === 'coach' || phase === 'paused' ? frozenAt : (stamp - runStart) / 1000);

function resetRun() {
  run.reset();
  boardAt = Array(NR).fill(Infinity); boardAt[0] = 0;
  leaveAt = Array(NR).fill(Infinity); burnAt = Array(NR).fill(Infinity);
  beadAt = Array(NB).fill(Infinity); beadFlush = Array(NB).fill(false);
  receiveAt = Array(NR).fill(-10);
  snapStart = -1; missAt = -10; lastTally = -1;
  sweep.visible = false;
  ui.result.hidden = true; ui.cold.hidden = true; ui.coach.hidden = true;
  [...ui.beads.children].forEach((c) => c.classList.remove('on'));
  setHeat(run.heat);
  coaching = LI <= 1 && !lessonSeen(`coach-${spec.id}`);
  coachSkip = -1; coachCount = 0;
  adDue = false;
}

function startRun() {
  resetRun();
  phase = 'play';
  runStart = now();
  setPlaying(true);
  ui.order.style.opacity = '0.6';
  ui.start.style.visibility = 'hidden';
  showHint(LI < 4 && !coaching ? spec.teach : '', false);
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

/** Which meeting on the current petal this is: 0 for the first. */
const meetingIndex = () => Math.round((run.nextExit - (run.boardT + L.ride[run.ring])) / L.P);

function enterCoach(t: number) {
  const k = run.ring;
  const want = spec.targets?.[k] ?? 1;
  const coats = meetingIndex() + 1;
  coachKind = coats < want ? 'wait' : 'tap';
  frozenAt = t;
  phase = 'coach';
  const first = coachCount === 0;
  ui.coachText.innerHTML = coachKind === 'tap'
    ? `Tap now${first ? '<small>The rings meet here</small>' : ''}`
    : `Let this one pass<small>This petal wants ${shade(want)}. Tap to watch it ride on.</small>`;
  coachCount++;
  placeCoach();
  ui.coach.hidden = false;
}

function placeCoach() {
  const j = L.junctions[Math.min(run.ring, NB - 1)];
  const p = toScreen(j.at);
  ui.coach.style.left = `${p.x}px`;
  ui.coach.style.top = `${p.y}px`;
  // the words sit under the brooch, clear of the rings; the ring marks the meeting
  const bubble = ui.coachText;
  bubble.classList.add('below');
  bubble.style.setProperty('--bx', `${W / 2 - p.x}px`);
  bubble.style.setProperty('--by', `${center.y + 194 * scale + 8 - p.y}px`);
}

function coachTap() {
  ui.coach.hidden = true;
  const t = frozenAt;
  if (coachKind === 'wait') {
    coachSkip = run.nextExit;
    phase = 'play';
    runStart = now() - t * 1000;
    return;
  }
  phase = 'play';
  runStart = now() - t * 1000;
  playTap(t);
}

function onTap(stamp: number) {
  sound.unlock();
  if (screen !== 'bench') return;
  if (phase === 'intro') { startRun(); return; }
  if (phase === 'coach') { coachTap(); return; }
  if (phase !== 'play') return;
  const t = gameTime(stamp);
  // after a "let it pass", the same meeting's window is not a tap
  if (coaching && coachSkip >= 0 && t < coachSkip + WIN) return;
  playTap(t);
}

function playTap(t: number) {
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
    buzz(r.flush ? [10, 30, 6] : 10);
    if (r.flush) ui.beads.children[k]?.classList.add('on');
    if (r.kind === 'seat') {
      phase = 'won';
      leaveAt[NP] = r.time + 0.35;
      sound.seat(0.18);
    }
  } else if (r.kind === 'miss') {
    missAt = t;
    sound.miss();
  }
}

function handleEvents(ev: ReturnType<Run['advance']>) {
  for (const e of ev) {
    if (e.kind === 'coat') sound.tink(0);
    else if (e.kind === 'burn') { burnAt[e.ring] = e.time; sound.fade(); buzz([20, 40, 20]); }
    else if (e.kind === 'cold') {
      phase = 'cold'; frozenAt = e.time;
      sound.fade();
      setPlaying(false);
      ui.stoke.hidden = !ads.rewardOffered();
      ui.stoke.disabled = run.stoked;
      ui.stokeNote.textContent = run.stoked ? 'Already stoked once on this try.'
        : ads.rewardOffered() ? 'Watch a short ad to carry on. Once per try.' : 'Start the order again to keep going.';
      ui.cold.hidden = false;
      showHint('', false);
    }
  }
}

function pauseGame() {
  if (screen !== 'bench' || phase === 'paused' || phase === 'won') return;
  pausedFrom = phase;
  if (phase === 'play') frozenAt = gameTime();
  phase = 'paused';
  setPlaying(false);
  ui.pauseName.textContent = `Order ${LI + 1} · ${spec.name}`;
  ui.pSound.textContent = `Sound: ${save.sound ? 'on' : 'off'}`;
  ui.pause.hidden = false;
}
function resumeGame() {
  ui.pause.hidden = true;
  phase = pausedFrom;
  if (phase === 'play') { runStart = now() - frozenAt * 1000; setPlaying(true); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'bench' && (phase === 'play' || phase === 'coach')) pauseGame(); });

// ------------------------------------------------------------------ result
function showResult() {
  const sc = run.score();
  const before = starsOf(LI);
  const c = chapterOf(LI);
  const nextWasOpen = c + 1 < CHAPTERS.length && chapterOpen(c + 1);
  const first = recordWin(LI, sc.stars);
  if (LI <= 1) markLesson(`coach-${spec.id}`);
  if (sc.stars > before || !save.thumbs[spec.id]) captureThumb();
  adDue = c >= 1 && save.wins % AD_EVERY === 0 && !run.stoked && !save.noAds;
  setPlaying(false);
  if (sc.stars === 3 && before < 3) ads.happytime();

  ui.resTag.textContent = `Order ${LI + 1} · ${spec.name}`;
  ui.resStars.innerHTML = starText(sc.stars);
  ui.resTitle.textContent = sc.stars === 3 ? 'Exactly what they asked for.' : sc.order ? 'The customer is happy.' : 'Set, but not quite the order.';
  const rows: [boolean, string][] = [[true, 'Stone set']];
  if (sc.order) rows.push([true, 'Order matched']);
  else rows.push([false, whyMissed(sc)]);
  rows.push([sc.gold >= spec.gold, `Gold beads: ${sc.gold} of ${spec.gold} for the third star`]);
  ui.resRows.innerHTML = rows.map(([ok, s]) => `<li class="${ok ? '' : 'no'}">${s}</li>`).join('');

  // the note: what this finish opened or added
  let note = '';
  const opened = c + 1 < CHAPTERS.length && !nextWasOpen && chapterOpen(c + 1);
  if (opened) note = `Chapter ${['two', 'three'][c]} is open: ${CHAPTERS[c + 1].name}.`;
  else if (LI === LEVELS.length - 1 && first) note = 'The court is pleased. Every order is done.';
  else if ((LI + 1) % 10 === 0 && c + 1 < CHAPTERS.length && !chapterOpen(c + 1)) {
    note = `${GATE - chapterStars(c)} more ★ in ${CHAPTERS[c].name} opens ${CHAPTERS[c + 1].name}.`;
  } else if (first) note = 'Added to your cabinet.';
  else if (sc.stars > before) note = 'Your cabinet piece is updated.';
  ui.resNote.textContent = note;

  const n = LI + 1;
  if (n >= LEVELS.length) { ui.next.hidden = true; }
  else if (orderOpen(n)) { ui.next.hidden = false; ui.next.textContent = 'Next order'; ui.next.dataset.go = 'next'; }
  else { ui.next.hidden = false; ui.next.textContent = 'The road'; ui.next.dataset.go = 'map'; }
  ui.toMap.hidden = ui.next.dataset.go === 'map' && !ui.next.hidden;
  ui.result.hidden = false;
  ui.order.style.opacity = '1';
  showHint('', false);
  sound.melody(run.flush, 0.2);
}

function whyMissed(sc: ReturnType<Run['score']>) {
  const bad = sc.good.findIndex((g) => !g);
  if (bad >= 0 && run.burnt[bad]) return `Petal ${bad + 1} burnt on a fourth lap`;
  if (sc.leafMiss >= 0) return `Petal ${sc.leafMiss + 1} has gold leaf and needed a gold tap`;
  if (sc.pairMiss) {
    const [a, b] = sc.pairMiss;
    return `Petals ${a + 1} and ${b + 1} should match: ${run.coats[a]} and ${run.coats[b]} coats`;
  }
  if (bad >= 0 && spec.targets) return `Petal ${bad + 1} wanted ${shade(spec.targets[bad])}, got ${shade(run.coats[bad])}`;
  if (!sc.totalOk) return `The coats came to ${sc.total}, they asked for ${spec.total}`;
  if (spec.pick) return `They wanted ${spec.pick.n} more ${shade(spec.pick.deep)} petals, got ${sc.deep}`;
  return 'Order missed';
}

/** A small picture of the finished brooch for the cabinet, taken off the bench. */
function captureThumb() {
  try {
    const R = 192 * scale, size = 168;
    const rt = RenderTexture.create({ width: size, height: size, resolution: 1 });
    const m = new Matrix().translate(-(center.x - R), -(center.y - R)).scale(size / (2 * R), size / (2 * R));
    const pv = piecesLayer.visible, sv = sweep.visible;
    piecesLayer.visible = false; sweep.visible = false;
    app.renderer.render({ container: app.stage, target: rt, clear: true, transform: m });
    piecesLayer.visible = pv; sweep.visible = sv;
    const canvas = app.renderer.extract.canvas(rt) as HTMLCanvasElement;
    setThumb(LI, canvas.toDataURL('image/jpeg', 0.84));
    rt.destroy(true);
  } catch { /* a missing picture is fine */ }
}

/** Leaving the result card: a between-orders ad first, when one is due. */
function leaveResult(f: () => void) {
  if (adDue && !save.noAds) { adDue = false; ui.result.hidden = true; void ads.break().then(() => go(f)); }
  else go(f);
}

// ------------------------------------------------------------------ input
for (const ev of ['touchend', 'click']) window.addEventListener(ev, () => sound.unlock(), { passive: true });
app.canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); onTap(e.timeStamp); });
window.addEventListener('keydown', (e) => {
  if (screen !== 'bench') return;
  if (e.code === 'Escape') { if (phase === 'paused') resumeGame(); else pauseGame(); return; }
  if ((e.code === 'Space' || e.code === 'Enter') && (phase === 'intro' || phase === 'play' || phase === 'coach')) { e.preventDefault(); onTap(e.timeStamp); }
});
const btn = (b: HTMLElement, f: () => void) => b.addEventListener('click', (e) => { e.stopPropagation(); sound.unlock(); f(); });

btn(ui.again, () => leaveResult(() => openBench(LI)));
btn(ui.next, () => { const i = LI; leaveResult(() => (ui.next.dataset.go === 'map' ? openMap() : openBench(i + 1))); });
btn(ui.toMap, () => leaveResult(openMap));
btn(ui.restart, () => startRun());
btn(ui.stoke, async () => {
  if (run.stoked || adBusy) return;
  adBusy = true;
  ui.cold.hidden = true;
  const r = await ads.reward();
  adBusy = false;
  if (phase !== 'cold') return;            // left the bench while the ad ran
  if ((r === 'rewarded' || r === 'free') && run.stoke(frozenAt)) {
    phase = 'play';
    runStart = now() - frozenAt * 1000;
    setHeat(run.heat);
    setPlaying(true);
    return;
  }
  ui.cold.hidden = false;
  ui.stokeNote.textContent = r === 'skipped' ? 'The ad closed early, so the kiln is still cold.'
    : 'No ad is ready just now. Try again in a moment, or start the order again.';
});
btn(ui.pauseBtn, pauseGame);
btn(ui.resume, resumeGame);
btn(ui.pRestart, () => { ui.pause.hidden = true; resetRun(); toIntro(); });
btn(ui.pMap, () => go(openMap));
btn(ui.pHome, () => go(openHome));
btn(ui.pSound, () => { save.sound = !save.sound; sound.muted = !save.sound; persist(); ui.pSound.textContent = `Sound: ${save.sound ? 'on' : 'off'}`; });

btn(ui.cont, () => go(() => openBench(nextOrder())));
btn(ui.goMap, () => go(openMap));
btn(ui.goCab, () => go(openCabinet));
btn(ui.goSet, openSettings);
btn(ui.mapBack, () => go(openHome));
btn(ui.cabBack, () => go(openHome));
btn(ui.pieceClose, () => { ui.piece.hidden = true; });
ui.piece.addEventListener('click', (e) => { if (e.target === ui.piece) ui.piece.hidden = true; });

btn(ui.sNoAds, async () => {
  if (!store || save.noAds) return;
  ui.sNoAds.disabled = true;
  const r = await store.buy();
  if (r === 'bought') { save.noAds = true; persist(); void refreshShop(); return; }
  void refreshShop(r === 'pending' ? 'Your payment is pending. The ads stop once Google Play confirms it.' : 'The purchase did not go through.');
});
btn(ui.sRestore, async () => {
  if (!store) return;
  ui.sRestore.disabled = true;
  const has = await store.restore();
  ui.sRestore.disabled = false;
  if (has) { save.noAds = true; persist(); }
  void refreshShop(has ? undefined : 'No Remove ads purchase was found on this Google account.');
});
btn(ui.sPrivacy, () => { void ads.showPrivacyOptions().then(() => refreshShop()); });
btn(ui.sSound, () => { save.sound = !save.sound; sound.muted = !save.sound; persist(); ui.sSound.classList.toggle('on', save.sound); });
btn(ui.sBuzz, () => { save.haptics = !save.haptics; persist(); ui.sBuzz.classList.toggle('on', save.haptics); if (save.haptics) haptic(12); });
btn(ui.sLessons, () => {
  save.lessons = []; persist();
  ui.sLessons.textContent = 'Lessons will show again';
  window.setTimeout(() => { ui.sLessons.textContent = 'Show the lessons again'; }, 1800);
});
btn(ui.sReset, () => {
  if (ui.sReset.dataset.armed !== '1') { ui.sReset.dataset.armed = '1'; ui.sReset.textContent = 'Tap again to erase every star'; return; }
  resetProgress();
  ui.settings.hidden = true;
  go(openHome);
});
btn(ui.sClose, () => { ui.settings.hidden = true; if (screen === 'home') openHome(); });
ui.settings.addEventListener('click', (e) => { if (e.target === ui.settings) ui.settings.hidden = true; });

// ------------------------------------------------------------------ frame
const ease = (x: number) => 1 - Math.pow(1 - Math.min(Math.max(x, 0), 1), 3);
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
let homeT0 = 0;

function placeQuad(m: Piece, p: Vec, size = 1) {
  const sx = center.x + p.x * scale, sy = center.y + p.y * scale, h = m.half * scale * size;
  setQuad(m.geom, sx - h, sy - h, sx + h, sy + h);
}

/** Home: the next order as it will look when it is done, with a slow light sweep. */
function showcaseFrame() {
  const cu = compShader!.resources.c.uniforms;
  const free = spec.targets ? 0 : spec.pick!.n;
  let used = 0;
  for (let k = 0; k < NR; k++) {
    let coat = 2;
    if (k < NP) {
      const tg = spec.targets ? spec.targets[k] : spec.pick!.fixed?.[k];
      if (tg) coat = tg;
      else if (spec.pick && !spec.pick.fixed?.[k]) coat = used++ < free ? spec.pick.deep : spec.pick.rest;
    }
    const len = TAU * L.rings[k].r;
    cu.uRing[k * 4] = 0; cu.uRing[k * 4 + 1] = k === NP ? 0 : coat * len; cu.uRing[k * 4 + 2] = 1; cu.uRing[k * 4 + 3] = 0;
    cu.uCoat[k] = coat;
    if (k < NP) for (let i = 0; i < 3; i++) cu.uPip[3 * k + i] = i < coat ? 1 : 0;
  }
  for (let j = 0; j < NB; j++) cu.uBead[j] = 1;
  cu.uStone = 1;
  cu.uActive = -1;
  const sw = ((performance.now() - homeT0) / 1000 - 0.6) % 5.2 / 2.2;
  sweepU.uSweep = sw > 0 && sw < 1 ? -0.95 + sw * 1.9 : -2;
  sweep.visible = sw > 0 && sw < 1;
}

function frame() {
  if (!compShader || !L) return;
  if (screen === 'home') { showcaseFrame(); return; }
  if (screen !== 'bench') return;
  let t = phase === 'intro' || phase === 'lesson' ? 0 : gameTime();
  if (phase === 'play' && coaching && t >= run.nextExit && run.nextExit !== coachSkip) {
    t = run.nextExit;
    enterCoach(t);
  }
  if (phase === 'play' || phase === 'coach') handleEvents(run.advance(t));
  if (phase === 'play' && spec.drain > 0) setHeat(run.heatAt(t));
  if (spec.total !== undefined) {
    let n = 0;
    for (let k = 0; k <= Math.min(run.ring, NP - 1); k++) if (!run.burnt[k] && boardAt[k] <= t) n += run.coats[k];
    if (n !== lastTally) {
      lastTally = n;
      ui.tally.innerHTML = `Coats <b>${n}</b> / ${spec.total}`;
      ui.tally.classList.toggle('over', n > spec.total);
    }
  }

  const cu = compShader.resources.c.uniforms;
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
  cu.uActive = phase === 'play' || phase === 'cold' || phase === 'coach' ? run.ring : -1;
  for (let k = 0; k < NP; k++) {
    for (let i = 0; i < 3; i++) cu.uPip[3 * k + i] = run.burnt[k] && t >= burnAt[k] ? 2 : (run.coats[k] ?? 0) > i && boardAt[k] <= t ? 1 : 0;
  }
  for (let j = 0; j < NB; j++) cu.uBead[j] = beadFlush[j] ? clamp01((t - beadAt[j]) / 0.3) : 0;

  const seatT = run.won ? run.seatAt : -1;
  if ((phase === 'won' || run.won) && seatT >= 0) {
    cu.uStone = clamp01((t - seatT - 0.25) / 0.3);
    const sw = (t - seatT - 1.4) / 1.9;
    sweepU.uSweep = sw > 0 && sw < 1 ? -0.95 + sw * 1.9 : -2;
    sweep.visible = sw > 0 && sw < 1;
    if (phase === 'won' && t - seatT > 1.2 && ui.result.hidden && !resultShown) { resultShown = true; showResult(); }
  } else { cu.uStone = 0; sweep.visible = false; resultShown = false; }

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
    if ((phase === 'play' || phase === 'intro' || phase === 'coach' || phase === 'lesson') && i === next) {
      const lead = tNext - t;
      u.uRing[0] = 1;
      u.uRing[1] = lead <= WIN ? 1 : clamp01(1 - (lead - WIN) / 0.75);
      u.uRing[2] = Math.abs(lead) <= FLUSH ? 1 : 0;
      u.uRing[3] = 1;
    } else u.uRing[3] = 0;
  });

  {
    const u = spark.shader.resources.p.uniforms;
    const cur = ringPos(L.rings[Math.min(run.ring, NR - 1)], t);
    let p = cur;
    if (snapStart >= 0 && t - snapStart < 0.11) {
      const a = ringPos(L.rings[snapFrom], t), c = ringPos(L.rings[snapTo], t);
      const k = ease((t - snapStart) / 0.11);
      p = { x: a.x + (c.x - a.x) * k, y: a.y + (c.y - a.y) * k };
    }
    if (run.won && seatT >= 0) {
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
let resultShown = false;

app.ticker.add(frame);
const q = new URLSearchParams(location.search).get('order');
if (q) openBench(Math.max(0, Math.min(LEVELS.length - 1, (+q || 1) - 1)));
else if (TARGET === 'crazygames' && totalStars() === 0) openBench(0);   // CrazyGames: new players land in the first order
else openHome();
ads.loaded();

// Android Back: close what is open, pause a run, step back through the menus, leave from Home
if (TARGET === 'android') {
  void import('@capacitor/app').then(({ App }) => App.addListener('backButton', () => {
    if (adBusy || fading) return;
    if (!ui.piece.hidden) { ui.piece.hidden = true; return; }
    if (!ui.settings.hidden) { ui.settings.hidden = true; if (screen === 'home') openHome(); return; }
    if (screen === 'bench') {
      if (!ui.result.hidden) { leaveResult(openMap); return; }
      if (phase === 'paused') { resumeGame(); return; }
      if (phase === 'play' || phase === 'coach') { pauseGame(); return; }
      go(openMap);
      return;
    }
    if (screen !== 'home') { go(openHome); return; }
    void App.exitApp();
  })).catch(() => { /* no Back handling */ });
}

// test hooks for screenshots and checks
(window as unknown as { __kiln: unknown }).__kiln = {
  get L() { return L; }, get run() { return run; }, get phase() { return phase; }, get screen() { return screen; }, LEVELS, save,
  load(i: number) { openBench(i); },
  start() { if (phase === 'lesson') { ui.lesson.hidden = true; } startRun(); },
  setTime(t: number) { if (phase === 'intro' || phase === 'lesson') { ui.lesson.hidden = true; startRun(); } runStart = now() - t * 1000; },
  tapAt(t: number) { playTap(t); },
  coachTap,
  pause() { app.ticker.stop(); }, resume() { app.ticker.start(); }, frame,
  render() { frame(); app.render(); },
  home: openHome, map: openMap, cabinet: openCabinet, settings: openSettings, piece: openPiece,
  lesson: (k: string) => showLesson(k), ad: (k: 'reward' | 'break') => (k === 'reward' ? ads.reward() : ads.break()),
  win(i: number, s: number) { recordWin(i, s); },
  regionIds: () => regionIds(L),
};
