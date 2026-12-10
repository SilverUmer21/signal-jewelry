// The cheap per-frame shader for Kiln laps. The board shader bakes the bare
// board, the finished board (every channel at two coats, every cup full, every
// bead and the stone set) and a region map once per level. Each frame this one
// reads those three textures and, pixel by pixel, decides how many coats the
// spark has laid there, so the lighting work never runs during play.

export function kilnCompositeFragment(nr: number, pips: number, beads: number): string {
  const stone = nr + pips + beads;
  return /* glsl */ `
precision highp float;
in vec2 vPos;
out vec4 finalColor;
uniform sampler2D uBare;
uniform sampler2D uFull;
uniform sampler2D uInfo;
uniform vec2 uScreen;
uniform vec2 uSqO;
uniform float uSqS;
uniform vec4 uRing[${nr}];   // x entry arc, y arc travelled, z settle 0..1, w burn 0..1
uniform float uCoat[${nr}];  // coats the ring settles to
uniform float uLen[${nr}];   // ring length
uniform float uActive;       // ring the spark rides, -1 for none
uniform float uPip[${pips}]; // 0 empty, 1 enamel, 2 burnt
uniform float uBead[${beads}];
uniform float uStone;

// one coat is pale, two is the baked colour, three is deep
vec3 shade(vec3 bare, vec3 c, float lv) {
  vec3 pale = min(c * 1.3 + vec3(0.06, 0.05, 0.04), vec3(1.0));
  vec3 deep = pow(c, vec3(1.6)) * 0.95;
  if (lv <= 1.0) return mix(bare, pale, lv);
  if (lv <= 2.0) return mix(pale, c, lv - 1.0);
  return mix(c, deep, min(lv - 2.0, 1.0));
}

vec3 burnt(vec3 c, vec2 p) {
  float n = fract(sin(dot(floor(p * 0.6), vec2(12.9898, 78.233))) * 43758.5453);
  return c * 0.16 + vec3(0.07, 0.045, 0.03) + vec3(0.05, 0.02, 0.0) * n;
}

void main() {
  vec2 suv = (vPos - uSqO) / uSqS;
  vec4 bare = texture(uBare, vPos / uScreen);
  vec4 info = texture(uInfo, suv);
  float id = floor(info.r * 255.0 + 0.5) - 1.0;
  if (id < 0.0 || info.a <= 0.0) { finalColor = bare; return; }
  vec4 full = texture(uFull, suv);
  vec3 c = bare.rgb;
  if (id < ${nr}.0) {
    vec4 R = vec4(0.0); float coat = 0.0, len = 1.0;
    for (int j = 0; j < ${nr}; j++) if (float(j) == id) { R = uRing[j]; coat = uCoat[j]; len = uLen[j]; }
    float s = (floor(info.g * 255.0 + 0.5) * 256.0 + floor(info.b * 255.0 + 0.5)) / 64.0;
    float o = mod(s - R.x, len);
    float run = R.y - o;
    float lv = clamp(run / 3.0, 0.0, 1.0) + clamp((run - len) / 3.0, 0.0, 1.0) + clamp((run - 2.0 * len) / 3.0, 0.0, 1.0);
    lv = mix(lv, coat, R.z);
    if (lv > 0.0 || R.w > 0.0) {
      c = shade(bare.rgb, full.rgb, lv);
      // fresh enamel just behind the spark is still wet and bright
      if (id == uActive && run > 0.0) {
        float behind = mod(run, len);
        c += exp(-behind / 22.0) * (c * 0.2 + vec3(0.03, 0.045, 0.045));
      }
      c = mix(c, burnt(full.rgb, vPos), R.w);
    }
  } else if (id < ${nr + pips}.0) {
    float st = 0.0;
    for (int j = 0; j < ${pips}; j++) if (float(j + ${nr}) == id) st = uPip[j];
    if (st > 0.0) c = st > 1.5 ? burnt(full.rgb, vPos) : full.rgb;
  } else if (id < ${stone}.0) {
    float k = 0.0;
    for (int j = 0; j < ${beads}; j++) if (float(j + ${nr + pips}) == id) k = uBead[j];
    c = mix(bare.rgb, full.rgb, k);
  } else {
    c = mix(bare.rgb, full.rgb, uStone);
  }
  finalColor = vec4(mix(bare.rgb, c, info.a), 1.0);
}`;
}
