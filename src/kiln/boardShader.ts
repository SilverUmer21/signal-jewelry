// The Kiln laps board: the same brass, enamel, stone and single light as
// First Setting, with this level's rings, coat cups, bead cups and leaves
// written in as constants. It runs only when a level loads (or the screen
// resizes) and bakes three textures: the bare board, the finished board and a
// region map. See compositeShader.ts for the cheap per-frame part.

import { Level, HW, WIRE } from './rules';
import { COMMON } from '../render/glsl';
import { decorate, PIP_R, BEAD_CUP_R, STONE_R, LEAF_HALO } from './decor';
import type { Hue } from './levels';

const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : n.toFixed(4));
const v2 = (x: number, y: number) => `vec2(${f(x)}, ${f(y)})`;

// mid shade (two coats) of each enamel, in the board's linear colour
export const HUES: Record<Hue, [number, number, number]> = {
  jade: [0.05, 0.36, 0.27],
  turquoise: [0.06, 0.42, 0.46],
  ruby: [0.52, 0.05, 0.08],
  saffron: [0.66, 0.36, 0.05],
  ivory: [0.70, 0.72, 0.64],
  rose: [0.66, 0.20, 0.30],
};
const STONE_HUE = HUES.ivory;

/** Region ids in the map: rings, then coat cups, then bead cups, then the stone. */
export function regionIds(L: Level) {
  const nr = L.rings.length;
  return { pip: (k: number, i: number) => nr + 3 * k + i, bead: (k: number) => nr + 3 * L.np + k, stone: nr + 4 * L.np, count: nr + 4 * L.np + 1 };
}

export function kilnBoardFragment(L: Level): string {
  const ids = regionIds(L);
  const { leaves, clusters } = decorate(L);
  const spec = L.spec;
  const hueOf = (i: number) => (i < L.np ? HUES[spec.hues[i] ?? 'jade'] : STONE_HUE);
  const targetOf = (k: number) => spec.targets ? spec.targets[k] : spec.pick?.fixed?.[k] ?? 0;

  const rings = L.rings.map((r, i) => `
  {
    vec2 q = p - ${v2(r.c.x, r.c.y)};
    float Lq = length(q);
    float off = Lq - ${f(r.r)};
    float aw = abs(off);
    if (aw < HW + WR * 2.0 + 1.0) {
      float g = smoothstep(HW + aa, HW - aa, aw);
      if (g > groove) { groove = g; railS = mod(atan(q.y, q.x), TAU) * ${f(r.r)}; railOff = off; railId = ${i}.0; hue = vec3(${HUES ? hueOf(i).map(f).join(', ') : ''}); }
      float rw = abs(aw - (HW + WR));
      wire = max(wire, WR * dome(rw / WR) * (1.0 - g));
      wireDist = min(wireDist, rw - WR);
    } else wireDist = min(wireDist, abs(aw - (HW + WR)) - WR);
    ${i < L.np ? '' : '/* stone ring */'}
  }`).join('\n');

  // three coat cups per petal; the order's coats have gold rims
  const pips = L.pips.map((ps, k) => ps.map((pp, i) => {
    const gold = i < targetOf(k);
    const rw = gold ? 1.35 : 0.9;
    return `
  {
    vec2 q = p - ${v2(pp.x, pp.y)};
    float r = length(q);
    if (r < ${f(PIP_R + 2.5)}) {
      float cup = ${f(rw)} * dome(abs(r - ${f(PIP_R)}) / ${f(rw)});
      ${gold ? 'goldWire = max(goldWire, (cup + 0.35) * step(abs(r - ' + f(PIP_R) + '), ' + f(rw) + '));' : 'wire = max(wire, cup);'}
      float inCup = smoothstep(${f(PIP_R - 0.6)} + aa, ${f(PIP_R - 0.6)} - aa, r);
      pitFloor = max(pitFloor, inCup);
      if (inCup > regCov) { regCov = inCup; regId = ${ids.pip(k, i)}.0; regHue = vec3(${hueOf(k).map(f).join(', ')}); }
      float eh = (0.6 + 0.75 * dome(r / ${f(PIP_R - 0.5)})) * step(r, ${f(PIP_R - 0.5)});
      pipH = max(pipH, eh * uFull);
    }
    wireDist = min(wireDist, abs(r - ${f(PIP_R)}) - ${f(rw)});
  }`;
  }).join('')).join('\n');

  const beads = L.junctions.map((J, k) => `
  {
    vec2 q = p - ${v2(J.bead.x, J.bead.y)};
    float r = length(q);
    if (r < ${f(BEAD_CUP_R + 2.5)}) {
      float cup = 1.15 * dome(abs(r - ${f(BEAD_CUP_R)}) / 1.15);
      wire = max(wire, cup);
      float inCup = smoothstep(4.6 + aa, 4.6 - aa, r);
      cupFloor = max(cupFloor, inCup);
      float inBead = smoothstep(5.0 + aa, 5.0 - aa, r);
      if (inBead > regCov) { regCov = inBead; regId = ${ids.bead(k)}.0; }
      float gh = (0.45 + 3.6 * dome(r / 4.3)) * step(r, 4.3) * uFull;
      goldH = max(goldH, gh);
    }
    wireDist = min(wireDist, abs(r - ${f(BEAD_CUP_R)}) - 1.15);${(spec.leaf ?? []).includes(k) ? `
    // gold leaf: a ring of six gilt leaves round the cup, so this one needs a gold tap
    if (r < ${f(LEAF_HALO + 4.5)}) {
      float cell = TAU / 6.0;
      float a = mod(atan(q.y, q.x) + cell * 0.5 + ${f(J.ang)}, cell) - cell * 0.5;
      vec2 lq = vec2(a * ${f(LEAF_HALO)}, r - ${f(LEAF_HALO)});
      float d = sdVesica(lq * 5.4, 29.0, 21.0) / 5.4;
      float ins = smoothstep(aa, -aa, d);
      goldWire = max(goldWire, ins * (0.75 + 0.85 * dome(clamp(1.0 + d / 1.2, 0.0, 1.0))));
      wireDist = min(wireDist, d);
    }` : ''}
  }`).join('\n');

  // a gold granule in the middle of each petal ring
  // matched pairs carry the same gold mark in the middle: diamond, ring or triangle
  const pairOf = (k: number) => (spec.pairs ?? []).findIndex((pr) => pr.includes(k));
  const hubs = L.rings.slice(0, L.np).map((r, k) => {
    const pi = pairOf(k);
    const S = r.small ? 6.0 : 8.5;
    const sd = pi === 0 ? `(abs(q.x) + abs(q.y)) * 0.7071 - ${f(S * 0.92)}` : pi === 1 ? `length(q) - ${f(S * 0.85)}` : `sdTri(vec2(q.x, -q.y), ${f(S * 0.8)})`;
    return `
  {
    vec2 q = p - ${v2(r.c.x, r.c.y)};
    float rq = length(q);
    if (rq < 4.0) { float gg = 2.0 * dome(rq / 2.5) * step(rq, 2.5); goldWire = max(goldWire, gg + 0.6); }
    wireDist = min(wireDist, rq - 2.5);${pi >= 0 ? `
    if (rq < ${f(S + 3.0)}) {
      float sd = ${sd};
      float wd = abs(sd);
      goldWire = max(goldWire, (1.05 * dome(wd / 1.05) + 0.6) * step(wd, 1.05));
      wireDist = min(wireDist, wd - 1.05);
    }` : ''}
  }`;
  }).join('\n');

  const leafCode = leaves.map((lf) => {
    const s = lf.size / 20;    // the base vesica is 40 long
    const ca = Math.cos(-lf.ang + Math.PI / 2), sa = Math.sin(-lf.ang + Math.PI / 2);
    return `
  {
    vec2 q = p - ${v2(lf.c.x, lf.c.y)};
    if (dot(q, q) < ${f((lf.size + 3) ** 2)}) {
      q = vec2(${f(ca)} * q.x - ${f(sa)} * q.y, ${f(sa)} * q.x + ${f(ca)} * q.y) / ${f(s)};
      float d = sdVesica(q, 29.0, 21.0) * ${f(s)};
      leaf = max(leaf, smoothstep(aa, -aa, d));
      float wd = abs(d);
      float rib = length(vec2(q.x, q.y - clamp(q.y, -13.0, 6.0))) * ${f(s)};
      wire = max(wire, 1.05 * dome(wd / 1.05));
      wire = max(wire, 0.8 * dome(rib / 0.8) * smoothstep(0.0, -1.0, d));
      wireDist = min(wireDist, min(wd - 1.05, rib - 0.8));
    }
  }`;
  }).join('\n');

  const clusterCode = clusters.map((cl) => {
    const g = cl.r > 5 ? 1.8 : 1.4;
    const rr = cl.r - g;
    const pts = [0, 1, 2].map((i) => { const a = (i * 2 * Math.PI) / 3 - Math.PI / 2; return [cl.c.x + rr * Math.cos(a) * 0.62, cl.c.y + rr * Math.sin(a) * 0.62]; });
    return `
  {
    vec2 q = p - ${v2(cl.c.x, cl.c.y)};
    if (dot(q, q) < ${f((cl.r + 2) ** 2)}) {
${pts.map(([x, y]) => `      { float rq = length(p - ${v2(x, y)}); goldWire = max(goldWire, (${f(g)} * dome(rq / ${f(g)}) + 0.7) * step(rq, ${f(g)})); }`).join('\n')}
    }
  }`;
  }).join('\n');

  const st = L.rings[L.np].c;

  return `${COMMON}
in vec2 vPos;
out vec4 finalColor;

uniform vec2 uCenter;
uniform float uScale;
uniform float uAA;
uniform float uFull;   // 0 bare board, 1 finished board
uniform float uMode;   // 0 colour, 1 region map

#define HW ${f(HW)}
#define WR ${f(WIRE)}
#define RIM_R 190.0

float sdTri(vec2 p, float r) {
  const float k = 1.7320508;
  p.x = abs(p.x) - r;
  p.y = p.y + r / k;
  if (p.x + k * p.y > 0.0) p = vec2(p.x - k * p.y, -k * p.x - p.y) / 2.0;
  p.x -= clamp(p.x, -2.0 * r, 0.0);
  return -length(p) * sign(p.y);
}

float sdVesica(vec2 p, float r, float d) {
  p = abs(p);
  float b = sqrt(r * r - d * d);
  return ((p.y - b) * d > p.x * b) ? length(p - vec2(0.0, b)) : length(p - vec2(-d, 0.0)) - r;
}

struct Surf {
  float h;
  vec4 wA;   // brass, cobalt field, bare groove, enamel
  vec4 wB;   // gold, coral stone, ruby leaf, table
  float rim;
  vec2 chan;
  vec3 hue;
  vec4 info;
};

Surf scene(vec2 p) {
  float aa = uAA * 0.9;
  float r = length(p);
  float th = atan(p.y, p.x);
  float Rout = RIM_R + 2.4 * cos(12.0 * th) - 1.2 * cos(24.0 * th);
  float d0 = r - Rout;

  float groove = 0.0, railS = 0.0, railOff = 0.0, railId = -1.0;
  vec3 hue = vec3(0.0);
  float pitFloor = 0.0, wire = 0.0, wireDist = 99.0, goldWire = 0.0, leaf = 0.0, cupFloor = 0.0, goldH = 0.0, pipH = 0.0;
  float regCov = 0.0, regId = -1.0;
  vec3 regHue = vec3(0.0);
${rings}
${pips}
${beads}
${hubs}
${leafCode}
${clusterCode}

  // stone setting in the middle of the stone ring
  vec2 sq = p - ${v2(st.x, st.y)};
  float sr = length(sq);
  float bez = 2.3 * dome(abs(sr - ${f(STONE_R + 2.2)}) / 2.3);
  float prong = 0.0;
  {
    float a = mod(atan(sq.y, sq.x) + TAU / 12.0, TAU / 6.0) - TAU / 12.0;
    vec2 q = vec2(sr - ${f(STONE_R + 4.6)}, a * ${f(STONE_R + 4.6)});
    prong = (2.0 * dome(length(q) / 2.0) + 0.8) * step(length(q), 2.0);
  }
  float cavity = smoothstep(${f(STONE_R)} + aa, ${f(STONE_R)} - aa, sr);

  Surf s;
  s.rim = 0.0;
  float inside = smoothstep(aa, -aa, d0);
  float h = mix(0.0, 0.3, inside);
  vec4 wA = vec4(inside, 0.0, 0.0, 0.0);
  vec4 wB = vec4(0.0, 0.0, 0.0, 1.0 - inside);

  float field = smoothstep(-16.0 + aa, -16.0 - aa, d0);
  float fieldH = 1.15 + 0.03 * (fbm(p * 0.05) - 0.5);
  h = mix(h, fieldH, field);
  wA = mix(wA, vec4(0.0, 1.0, 0.0, 0.0), field);
  wB = mix(wB, vec4(0.0), field);
  float lf = leaf * field;
  wA = mix(wA, vec4(0.0), lf);
  wB = mix(wB, vec4(0.0, 0.0, 1.0, 0.0), lf);

  // channels: bare brushed brass, or filled with this ring's enamel
  h = mix(h, 0.32, groove);
  wA = mix(wA, vec4(0.0, 0.0, 1.0, 0.0), groove);
  wB = mix(wB, vec4(0.0), groove);
  float fill = groove * uFull;
  h = mix(h, 1.18, fill);
  wA = mix(wA, vec4(0.0, 0.0, 0.0, 1.0), fill);
  vec3 enamel = hue;

  // cups: brass floors; in the finished board the coat cups hold an enamel dot
  h = mix(h, 0.5, cupFloor);
  wA = mix(wA, vec4(1.0, 0.0, 0.0, 0.0), cupFloor);
  wB = mix(wB, vec4(0.0), cupFloor);
  h = mix(h, 0.35, pitFloor);
  wA = mix(wA, vec4(0.0, 0.55, 0.45, 0.0), pitFloor);
  wB = mix(wB, vec4(0.0), pitFloor);
  if (pipH > 0.0 && pipH > h - 0.6) {
    float c = smoothstep(0.0, 0.25, pipH);
    h = max(h, pipH); wA = mix(wA, vec4(0.0, 0.0, 0.0, 1.0), c); wB = mix(wB, vec4(0.0), c);
    enamel = regHue;
  }
  if (goldH > h) { float c = smoothstep(h, h + 0.2, goldH); h = goldH; wA *= 1.0 - c; wB = mix(wB, vec4(1.0, 0.0, 0.0, 0.0), c); }

  float men = 0.22 * exp(-max(wireDist, 0.0) / 0.9) * (wA.y + wA.w + wB.z);
  h += men;
  h -= 0.16 * (1.0 - exp(-max(wireDist, 0.0) / 5.0)) * (wA.y + wB.z);

  h = mix(h, 0.25, cavity);
  wA = mix(wA, vec4(0.0, 0.0, 1.0, 0.0), cavity);
  wB = mix(wB, vec4(0.0), cavity);
  float stoneH = 0.4 + 7.5 * uFull * dome(sr / ${f(STONE_R)});
  float stn = cavity * step(0.001, uFull);
  if (stn > 0.0) { h = mix(h, stoneH, stn); wA = mix(wA, vec4(0.0), stn); wB = mix(wB, vec4(0.0, 1.0, 0.0, 0.0), stn); }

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
  // gold wire: target rims on the coat cups, hub and cluster granules
  if (goldWire > h + 0.001) {
    float c = smoothstep(h, h + 0.15, goldWire);
    h = mix(h, goldWire, c);
    wA *= 1.0 - c;
    wB = mix(wB, vec4(1.0, 0.0, 0.0, 0.0), c);
  }
  s.rim = rimCov * step(abs(d0 + 5.8), 5.8);
  s.chan = vec2(railS, railOff);
  s.hue = enamel;
  s.info = vec4(-1.0, 0.0, 0.0, 0.0);
  if (groove > 0.0) s.info = vec4(railId, groove, railS, 0.0);
  if (regCov > 0.0) s.info = vec4(regId, regCov, 0.0, 0.0);
  float stoneCov = smoothstep(${f(STONE_R + 1.0)} + aa, ${f(STONE_R + 1.0)} - aa, sr);
  if (stoneCov > 0.0) s.info = vec4(${ids.stone}.0, stoneCov, 0.0, 0.0);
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

  float th = atan(p.y, p.x);
  float rr = length(p);
  float grain = vnoise(vec2(th * rr * 0.9, rr * 9.0)) * 0.6 + vnoise(vec2(th * rr * 0.25, rr * 3.1)) * 0.4;
  vec3 brassTint = vec3(0.80, 0.62, 0.36) * (0.92 + 0.16 * fbm(p * 0.06));
  vec3 cBrass = metal(N, brassTint, grain, mix(0.45, 0.85, s.rim), occl);
  float brush = vnoise(vec2(s.chan.x * 0.06, s.chan.y * 5.0)) * 0.55 + vnoise(vec2(s.chan.x * 0.015, s.chan.y * 1.3)) * 0.45;
  vec3 Ng = normalize(N + 0.05 * vec3(brush - 0.5, 0.5 - brush, 0.0));
  vec3 cGroove = metal(Ng, vec3(0.74, 0.56, 0.31) * (0.86 + 0.2 * brush), brush, 0.3, occl) * 0.8;
  float cr = smoothstep(0.035, 0.0, crackle(p * 0.11)) * 0.6 + smoothstep(0.02, 0.0, crackle(p * 0.27 + 7.0)) * 0.4;
  float tone = fbm(p * 0.035);
  vec3 cobalt = vec3(0.062, 0.16, 0.42) * (0.8 + 0.4 * tone);
  vec3 enamelC = s.hue * (0.82 + 0.36 * fbm(p * 0.05 + 3.0));
  vec3 ruby = vec3(0.50, 0.045, 0.075) * (0.85 + 0.3 * fbm(p * 0.08 + 9.0));
  float pit = smoothstep(0.93, 1.0, hash12(floor(p * 3.0))) * smoothstep(0.6, 0.2, length(fract(p * 3.0) - 0.5));
  vec3 cCobalt = glaze(N, cobalt, cr, occl, 0.0) * (1.0 - 0.35 * pit);
  vec3 cEnamel = glaze(N, enamelC, cr * 0.45, occl, 0.0);
  vec3 cRuby = glaze(N, ruby, cr, occl, 0.0);
  vec3 cGold = metal(N, vec3(1.0, 0.78, 0.36), 0.5, 1.0, occl) * 1.08;
  vec3 cCoral = coralStone(N, dome(length(p - ${v2(st.x, st.y)}) / ${f(STONE_R)}), occl, 0.0);
  vec3 cTable = tableColor(p);

  vec3 col = cBrass * s.wA.x + cCobalt * s.wA.y + cGroove * s.wA.z + cEnamel * s.wA.w
           + cGold * s.wB.x + cCoral * s.wB.y + cRuby * s.wB.z + cTable * s.wB.w;
  finalColor = vec4(toneMap(col), 1.0);
}
`;
}
