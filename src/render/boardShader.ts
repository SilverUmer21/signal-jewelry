import { Level, CHANNEL_HALF, WIRE_R } from '../level';
import { COMMON } from './glsl';

const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : n.toFixed(5));

/** Builds the board's fragment shader with this level's rails written in as constants. */
export function boardFragment(level: Level): string {
  const railCode: string[] = [];
  level.rails.forEach((run, i) => {
    const arcs = run.rail.arcs;
    const parts: string[] = [];
    arcs.forEach((a, j) => {
      const first = j === 0, last = j === arcs.length - 1;
      parts.push(`
    {
      vec4 ai = arcInfo(p, vec2(${f(a.cx)}, ${f(a.cy)}), ${f(a.r)}, ${f(a.a0)}, ${f(a.sw)}, ${f(run.rail.offsets[j])});
      // ai: radial offset, along-before-start, along-after-end, s
      float sa = ${first ? 'ai.y' : 'ai.y - 4.0'};
      float ea = ${last ? 'ai.z' : 'ai.z - 4.0'};
      float inRange = step(sa, 0.0) * step(ea, 0.0);
      float g = smoothstep(HW + aa, HW - aa, abs(ai.x)) * inRange;
      if (g > rg) { rg = g; rs = ai.w; ro = ai.x; }
      float ext = step(sa, WR) * step(ea, WR);
      rw = min(rw, abs(abs(ai.x) - (HW + WR)) + (1.0 - ext) * 99.0);
      ${first ? 'rw = min(rw, length(vec2(ai.y, max(abs(ai.x) - (HW + WR), 0.0))));' : ''}
      ${last ? 'rw = min(rw, length(vec2(ai.z, max(abs(ai.x) - (HW + WR), 0.0))));' : ''}
    }`);
    });
    railCode.push(`
  // rail ${i}
  {
    float rg = 0.0, rs = 0.0, ro = 0.0, rw = 99.0;
    ${parts.join('\n')}
    vec2 fill = uFill[${i}];
    float fA = clamp((rs - fill.x) / 3.0, 0.0, 1.0);
    float fB = clamp((fill.y - rs) / 3.0, 0.0, 1.0);
    float jade = sqrt(fA * fB) * step(fill.x, fill.y);
    if (rg > 0.0) {
      groove = max(groove, rg);
      jadeAmt = max(jadeAmt, jade * rg);
      if (jade * rg > 0.01) wet = max(wet, uWet[${i}]);
      railS = rs; railOff = ro; railId = ${i}.0;
    }
    // walls never stand inside this rail's own groove
    float wh = WR * dome(rw / WR) * (1.0 - rg);
    wire = max(wire, wh);
    wireDist = min(wireDist, rw - WR);
  }`);
  });

  const beads = level.junctions.map((J, k) => `
  {
    vec2 q = p - vec2(${f(J.bead.x)}, ${f(J.bead.y)});
    float r = length(q);
    // a small brass cup waits for each gold bead
    float cup = 1.15 * dome(abs(r - 5.4) / 1.15);
    wire = max(wire, cup);
    wireDist = min(wireDist, abs(r - 5.4) - 1.15);
    float inCup = smoothstep(4.6 + aa, 4.6 - aa, r);
    cupFloor = max(cupFloor, inCup);
    float inBead = smoothstep(5.0 + aa, 5.0 - aa, r);
    if (inBead > beadCov) { beadCov = inBead; beadId = ${k}.0; }
    float gb = uBead[${k}];
    float gh = (0.45 + 3.6 * gb * dome(r / max(4.3 * gb, 0.001))) * step(r, 4.3 * gb);
    if (gb > 0.0 && gh > goldH) { goldH = gh; }
  }`).join('\n');

  // Six leaves between the petals, pointing to the centre.
  const leaves = [0, 1, 2, 3, 4, 5].map((k) => {
    const a = (-90 + 60 * k + 30) * Math.PI / 180;
    const c = { x: 142 * Math.cos(a), y: 142 * Math.sin(a) };
    // rotate so the leaf's long axis (local y) points along a
    const ca = Math.cos(-a + Math.PI / 2), sa = Math.sin(-a + Math.PI / 2);
    return `
  {
    vec2 q = p - vec2(${f(c.x)}, ${f(c.y)});
    q = vec2(${f(ca)} * q.x - ${f(sa)} * q.y, ${f(sa)} * q.x + ${f(ca)} * q.y);
    float d = sdVesica(q, 29.0, 21.0);
    leaf = max(leaf, smoothstep(aa, -aa, d));
    float wd = abs(d);
    // midrib from the base toward the tip
    float rib = length(vec2(q.x, q.y - clamp(q.y, -13.0, 6.0)));
    float wr2 = 1.15;
    wire = max(wire, wr2 * dome(wd / wr2));
    wire = max(wire, 0.85 * dome(rib / 0.85) * smoothstep(0.0, -1.0, d));
    wireDist = min(wireDist, min(wd - wr2, rib - 0.85));
  }`;
  }).join('\n');

  return `${COMMON}
in vec2 vPos;
out vec4 finalColor;

uniform vec2 uCenter;      // screen position of the brooch centre (css px)
uniform float uScale;      // css px per board unit
uniform float uAA;         // board units per device pixel
uniform vec2 uFill[${level.rails.length}];
uniform float uWet[${level.rails.length}];
uniform float uBead[${level.junctions.length}];
uniform float uStone;
uniform float uSweep;      // polish sweep across the finished brooch
uniform float uTime;
uniform float uMode;       // 0 colour, 1 region info

#define HW ${f(CHANNEL_HALF)}
#define WR ${f(WIRE_R)}
#define RIM_R 190.0

float sdVesica(vec2 p, float r, float d) {
  p = abs(p);
  float b = sqrt(r * r - d * d);
  return ((p.y - b) * d > p.x * b) ? length(p - vec2(0.0, b)) : length(p - vec2(-d, 0.0)) - r;
}

// Distances for one arc: radial offset, how far before its start, how far
// after its end (both measured along the arc, positive outside) and arc length.
vec4 arcInfo(vec2 p, vec2 c, float r, float a0, float sw, float s0) {
  vec2 q = p - c;
  float L = length(q);
  float t = mod(atan(q.y, q.x) - a0, TAU);
  float before, after, s;
  if (t <= sw) { before = -t * r; after = -(sw - t) * r; s = s0 + t * r; }
  else {
    float past = (t - sw) * r, pre = (TAU - t) * r;
    if (past < pre) { after = past; before = -sw * r; s = s0 + sw * r; }
    else { before = pre; after = -sw * r; s = s0; }
  }
  return vec4(L - r, before, after, s);
}

struct Surf {
  float h;        // height above the table
  vec4 wA;        // weights: brass, cobalt, bare groove, jade
  vec4 wB;        // weights: gold, coral, lapis, table
  float wet;
  float rim;      // 1 on the outer rim (polished), 0 elsewhere
  vec2 chan;      // along and across the channel, for brushing
  vec4 info;      // region id, coverage and s, for the cheap live composite
};

Surf scene(vec2 p) {
  float aa = uAA * 0.9;
  float r = length(p);
  float th = atan(p.y, p.x);
  float Rout = RIM_R + 2.4 * cos(12.0 * th) - 1.2 * cos(24.0 * th);
  float d0 = r - Rout;

  float groove = 0.0, jadeAmt = 0.0, wet = 0.0, railS = 0.0, railOff = 0.0, railId = -1.0;
  float wire = 0.0, wireDist = 99.0, leaf = 0.0, cupFloor = 0.0, goldH = 0.0, beadCov = 0.0, beadId = -1.0;
${railCode.join('\n')}
${beads}
${leaves}

  // gold granulation: a ring of six beads and one in the middle of every petal
  for (int k = 0; k < 6; k++) {
    float ang = -1.5707963 + float(k) * 1.0471976;
    vec2 q = p - vec2(cos(ang), sin(ang)) * ${f(level.rosette.necklace)};
    float rq = length(q);
    float aq = mod(atan(q.y, q.x) + TAU / 12.0, TAU / 6.0) - TAU / 12.0;
    vec2 gq = vec2(rq - 9.5, aq * 9.5);
    float g1 = 1.6 * dome(length(gq) / 1.9) * step(length(gq), 1.9);
    float g0 = 2.0 * dome(rq / 2.6) * step(rq, 2.6);
    float gg = max(g1, g0);
    if (gg > 0.0) { wire = max(wire, gg + 0.9); }
    wireDist = min(wireDist, min(length(gq) - 1.9, rq - 2.6));
  }

  // central bezel with six prongs
  float bez = 2.5 * dome(abs(r - 21.6) / 2.5);
  float prong = 0.0;
  {
    float a = mod(th + TAU / 12.0, TAU / 6.0) - TAU / 12.0;
    vec2 q = vec2(r - 24.2, a * 24.2);
    prong = 2.1 * dome(length(q) / 2.1) + 0.8;
    prong *= step(length(q), 2.1);
  }
  float cavity = smoothstep(19.4 + aa, 19.4 - aa, r);

  // ---- assemble, back to front ----
  Surf s;
  s.wet = 0.0; s.rim = 0.0;
  float inside = smoothstep(aa, -aa, d0);
  float tableH = 0.0;
  // base plate
  float h = mix(tableH, 0.3, inside);
  vec4 wA = vec4(inside, 0.0, 0.0, 0.0);
  vec4 wB = vec4(0.0, 0.0, 0.0, 1.0 - inside);

  // enamel field inside the inner wire
  float field = smoothstep(-16.0 + aa, -16.0 - aa, d0);
  float fieldH = 1.15 + 0.03 * (fbm(p * 0.05) - 0.5);
  h = mix(h, fieldH, field);
  wA = mix(wA, vec4(0.0, 1.0, 0.0, 0.0), field);
  wB = mix(wB, vec4(0.0), field);
  // leaves are lapis enamel
  float lf = leaf * field;
  wA = mix(wA, vec4(0.0), lf);
  wB = mix(wB, vec4(0.0, 0.0, 1.0, 0.0), lf);

  // channels: bare brass grooves, filled with jade where the spark has ridden
  float jadeTop = 1.18;
  h = mix(h, 0.32, groove);
  wA = mix(wA, vec4(0.0, 0.0, 1.0, 0.0), groove);
  wB = mix(wB, vec4(0.0), groove);
  h = mix(h, mix(0.32, jadeTop, 1.0), jadeAmt);
  wA = mix(wA, vec4(0.0, 0.0, 0.0, 1.0), jadeAmt);
  s.wet = wet * jadeAmt;

  // bead cups and gold beads
  h = mix(h, 0.5, cupFloor);
  wA = mix(wA, vec4(1.0, 0.0, 0.0, 0.0), cupFloor);
  wB = mix(wB, vec4(0.0), cupFloor);
  if (goldH > h) { float c = smoothstep(h, h + 0.2, goldH); h = goldH; wA *= 1.0 - c; wB = mix(wB, vec4(1.0, 0.0, 0.0, 0.0), c); }

  // enamel rises a little against every wire (meniscus)
  float men = 0.22 * exp(-max(wireDist, 0.0) / 0.9) * (wA.y + wA.w + wB.z);
  h += men;
  h -= 0.16 * (1.0 - exp(-max(wireDist, 0.0) / 5.0)) * (wA.y + wB.z);

  // stone cavity and seated stone
  h = mix(h, 0.25, cavity);
  wA = mix(wA, vec4(0.0, 0.0, 1.0, 0.0), cavity);
  wB = mix(wB, vec4(0.0), cavity);
  float stoneH = 0.4 + 8.5 * uStone * dome(r / 19.4);
  float st = cavity * step(0.001, uStone);
  if (st > 0.0) { h = mix(h, stoneH, st); wA = mix(wA, vec4(0.0), st); wB = mix(wB, vec4(0.0, 1.0, 0.0, 0.0), st); }

  // all raised wire work, rim and bezel
  float rimBead = 0.35 + 2.45 * dome(abs(d0 + 5.8) / 5.8);
  float rimCov = smoothstep(aa, -aa, d0) * step(-11.6, d0);
  float mg = 0.0;
  {
    float rr = Rout - 13.4;
    float n = floor(TAU * rr / 3.7);
    float cell = TAU / n;
    float a = mod(th + cell * 0.5, cell) - cell * 0.5;
    vec2 q = vec2(r - rr, a * rr);
    mg = 0.4 + 1.45 * dome(length(q) / 1.55) * step(length(q), 1.55);
  }
  float innerWire = 0.25 + 1.05 * dome(abs(d0 + 16.4) / 1.05);
  float raised = max(max(wire + 0.3, bez + 0.35), max(prong, max(mg, innerWire)));
  raised = max(raised, rimBead * rimCov) * inside;
  if (raised > h + 0.001) {
    float c = smoothstep(h, h + 0.18, raised);
    h = mix(h, raised, c);
    wA = mix(wA, vec4(1.0, 0.0, 0.0, 0.0), c);
    wB = mix(wB, vec4(0.0), c);
  }
  s.rim = rimCov * step(abs(d0 + 5.8), 5.8);
  s.chan = vec2(railS, railOff);
  // which animated region this point belongs to: rail 0..6, bead 7..12, stone 13
  s.info = vec4(-1.0, 0.0, 0.0, 0.0);
  if (groove > 0.0) s.info = vec4(railId, groove, railS, 0.0);
  if (beadCov > 0.0) s.info = vec4(7.0 + beadId, beadCov, 0.0, 0.0);
  float stoneCov = smoothstep(20.6 + aa, 20.6 - aa, r);
  if (stoneCov > 0.0) s.info = vec4(13.0, stoneCov, 0.0, 0.0);
  s.h = h; s.wA = wA; s.wB = wB;
  return s;
}

float heightAt(vec2 p) { return scene(p).h; }

vec3 tableColor(vec2 p) {
  vec2 ld = normalize(LIGHT.xy);
  vec2 sp = p - ld * 9.0;
  float rS = length(sp);
  float thS = atan(sp.y, sp.x);
  float dS = rS - (RIM_R + 2.4 * cos(12.0 * thS));
  float shadow = 1.0 - 0.72 * exp(-max(dS, 0.0) / 10.0) * smoothstep(-30.0, 0.0, dS + 30.0);
  float leather = fbm(p * 0.5) * 0.6 + vnoise(p * 2.3) * 0.4;
  vec2 uvV = (vPos - uCenter) / max(uScale * 260.0, 1.0);
  float vign = 1.0 - 0.35 * dot(uvV, uvV);
  return vec3(0.063, 0.098, 0.141) * (0.85 + 0.22 * leather) * shadow * vign;
}

void main() {
  vec2 p = (vPos - uCenter) / uScale;
  // the table needs none of the brooch's work
  if (length(p) > 197.0) {
    finalColor = uMode > 0.5 ? vec4(0.0) : vec4(toneMap(tableColor(p)), 1.0);
    return;
  }
  if (uMode > 0.5) {
    vec4 inf = scene(p).info;
    float s16 = clamp(floor(inf.z * 64.0 + 0.5), 0.0, 65535.0);
    finalColor = vec4((inf.x + 1.0) / 255.0, floor(s16 / 256.0) / 255.0, mod(s16, 256.0) / 255.0, inf.y);
    return;
  }
  gV = viewAt(p);
  Surf s = scene(p);
  float e = max(uAA * 0.75, 0.35);
  float hx = heightAt(p + vec2(e, 0.0));
  float hy = heightAt(p + vec2(0.0, e));
  vec3 N = normalize(vec3(-(hx - s.h) / e, -(hy - s.h) / e, 1.0));

  // soft shadow toward the light, plus a little ambient occlusion
  vec2 ld = normalize(LIGHT.xy);
  float slope = LIGHT.z / length(LIGHT.xy);
  float sh = 1.0;
  for (int i = 1; i <= 4; i++) {
    float dd = float(i) * 0.9;
    float hh = heightAt(p + ld * dd);
    sh = min(sh, 1.0 - clamp((hh - s.h - dd * slope) * 1.3, 0.0, 1.0) * 0.55);
  }
  float ao = 0.0;
  ao += heightAt(p + vec2(2.2, 0.0)) + heightAt(p - vec2(2.2, 0.0));
  ao += heightAt(p + vec2(0.0, 2.2)) + heightAt(p - vec2(0.0, 2.2));
  ao = 1.0 - clamp((ao * 0.25 - s.h) * 0.45, 0.0, 0.45);
  float occl = sh * ao;

  // circular brushing on the brass, like a piece turned on a lathe
  float th = atan(p.y, p.x);
  float rr = length(p);
  float grain = vnoise(vec2(th * rr * 0.9, rr * 9.0)) * 0.6 + vnoise(vec2(th * rr * 0.25, rr * 3.1)) * 0.4;
  vec3 brassTint = vec3(0.80, 0.62, 0.36) * (0.92 + 0.16 * fbm(p * 0.06));
  vec3 cBrass = metal(N, brassTint, grain, mix(0.45, 0.85, s.rim), occl);
  // bare channel floor: matt, sand-finished, darker
  // channel floor: straight-line brushing along the channel, a little duller than the wires
  float brush = vnoise(vec2(s.chan.x * 0.06, s.chan.y * 5.0)) * 0.55 + vnoise(vec2(s.chan.x * 0.015, s.chan.y * 1.3)) * 0.45;
  vec3 Ng = normalize(N + vec3(0.0, 0.0, 0.0) + 0.05 * vec3(brush - 0.5, 0.5 - brush, 0.0));
  vec3 cGroove = metal(Ng, vec3(0.74, 0.56, 0.31) * (0.86 + 0.2 * brush), brush, 0.3, occl) * 0.8;
  float cr = smoothstep(0.035, 0.0, crackle(p * 0.11)) * 0.6 + smoothstep(0.02, 0.0, crackle(p * 0.27 + 7.0)) * 0.4;
  float tone = fbm(p * 0.035);
  vec3 cobalt = vec3(0.062, 0.16, 0.42) * (0.8 + 0.4 * tone);
  vec3 jadeC = vec3(0.05, 0.36, 0.27) * (0.8 + 0.4 * fbm(p * 0.05 + 3.0));
  vec3 lapis = vec3(0.50, 0.045, 0.075) * (0.85 + 0.3 * fbm(p * 0.08 + 9.0)); // ruby red leaves
  // tiny pits in fired enamel
  float pit = smoothstep(0.93, 1.0, hash12(floor(p * 3.0))) * smoothstep(0.6, 0.2, length(fract(p * 3.0) - 0.5));
  vec3 cCobalt = glaze(N, cobalt, cr, occl, 0.0) * (1.0 - 0.35 * pit);
  vec3 cJade = glaze(N, jadeC, cr * 0.45, occl, s.wet);
  vec3 cLapis = glaze(N, lapis, cr, occl, 0.0);
  vec3 cGold = metal(N, vec3(1.0, 0.78, 0.36), 0.5, 1.0, occl) * 1.08;
  float stoneDepth = dome(rr / 19.4);
  vec3 cCoral = coralStone(N, stoneDepth, occl, 0.0);

  vec3 cTable = tableColor(p);

  vec3 col = cBrass * s.wA.x + cCobalt * s.wA.y + cGroove * s.wA.z + cJade * s.wA.w
           + cGold * s.wB.x + cCoral * s.wB.y + cLapis * s.wB.z + cTable * s.wB.w;

  // polish sweep: one soft band of light moves across the finished piece
  if (uSweep > -1.5) {
    float band = dot(p, normalize(vec2(1.0, 0.7))) / 260.0 - uSweep;
    float k = exp(-band * band * 90.0) * (1.0 - s.wB.w) * (0.35 + 0.65 * max(dot(N, normalize(vec3(-0.3, -0.2, 1.0))), 0.0));
    col += vec3(1.0, 0.95, 0.85) * k * 0.55;
  }

  finalColor = vec4(toneMap(col), 1.0);
}
`;
}
