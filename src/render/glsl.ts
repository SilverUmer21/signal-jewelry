// GLSL shared by the board and the moving pieces, so both are lit by the
// same light, the same studio reflections and the same materials.

export const VERTEX = /* glsl */ `
in vec2 aPosition;
out vec2 vPos;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vPos = aPosition;
}`;

export const COMMON = /* glsl */ `
precision highp float;
#define TAU 6.28318530718
// One key light from the upper left, a little above the table.
const vec3 LIGHT = vec3(-0.5145, -0.6860, 0.5145);
// View direction. A shader sets gV per pixel from a camera a little above the
// table, so reflections slide across flat enamel the way they do on a real piece.
vec3 gV = vec3(0.0, 0.0, 1.0);
vec3 viewAt(vec2 p) { return normalize(vec3(-p / 620.0, 1.0)); }

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}
// Fine crackle lines in fired enamel: distance to the nearest cell edge.
float crackle(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = vec2(hash12(i + g), hash12(i + g + 19.7));
    vec2 r = g + o - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
  }
  return sqrt(d2) - sqrt(d1);
}
float dome(float x) { x = clamp(x, 0.0, 1.0); return sqrt(1.0 - x * x); }

// A jeweller's light tent: a big soft box upper left, a thin warm strip on the
// right, a dim floor. Metals and glazes reflect this.
vec3 studio(vec3 R) {
  float box = smoothstep(0.50, 0.93, dot(R, normalize(vec3(-0.55, -0.70, 0.75))));
  float strip = smoothstep(0.86, 0.985, dot(R, normalize(vec3(0.85, -0.10, 0.52))));
  float low = smoothstep(0.6, 1.0, dot(R, normalize(vec3(0.3, 0.9, 0.4))));
  float base = 0.10 + 0.22 * clamp(R.z, 0.0, 1.0);
  return vec3(base) + vec3(1.0, 0.96, 0.90) * box * 1.55 + vec3(1.0, 0.86, 0.68) * strip * 0.55 + vec3(0.25, 0.32, 0.55) * low * 0.25;
}

// Brushed or polished yellow metal.
vec3 metal(vec3 N, vec3 tint, float grain, float polish, float occl) {
  vec3 R = reflect(-gV, N);
  vec3 env = studio(R);
  float ndl = max(dot(N, LIGHT), 0.0);
  vec3 H = normalize(LIGHT + gV);
  float spec = pow(max(dot(N, H), 0.0), mix(24.0, 140.0, polish));
  vec3 c = tint * (env * (0.78 + 0.34 * grain) + ndl * 0.28);
  c += mix(tint, vec3(1.0, 0.95, 0.85), 0.55) * spec * mix(0.35, 1.25, polish) * occl;
  return c * mix(0.55, 1.0, occl);
}

// Fired enamel: coloured glass over metal.
vec3 glaze(vec3 N, vec3 base, float crack, float occl, float wet) {
  float ndl = max(dot(N, LIGHT), 0.0);
  // light goes through the glass, hits the metal under it and comes back tinted
  vec3 c = base * (0.26 + 0.86 * ndl * occl) + base * base * 0.55 * occl;
  c *= 1.0 - 0.22 * crack;
  vec3 R = reflect(-gV, N);
  float fres = 0.04 + 0.96 * pow(1.0 - clamp(N.z, 0.0, 1.0), 5.0);
  c += studio(R) * (0.035 + fres * 0.55 + wet * 0.10) * vec3(0.92, 0.96, 1.0) * mix(0.4, 1.0, occl);
  vec3 H = normalize(LIGHT + gV);
  c += vec3(1.0) * pow(max(dot(N, H), 0.0), mix(260.0, 520.0, wet)) * (1.1 + wet * 1.6) * occl;
  return c;
}

// Polished coral cabochon with light scattering inside.
vec3 coralStone(vec3 N, float depth, float occl, float glow) {
  vec3 base = vec3(0.92, 0.27, 0.22);
  float ndl = max(dot(N, LIGHT), 0.0);
  vec3 c = base * (0.42 + 0.62 * ndl) * mix(0.75, 1.0, occl);
  c += base * vec3(1.0, 0.75, 0.6) * depth * 0.35;       // inner glow toward the centre
  c += vec3(1.0, 0.55, 0.45) * glow;
  vec3 R = reflect(-gV, N);
  float fres = 0.04 + 0.96 * pow(1.0 - clamp(N.z, 0.0, 1.0), 5.0);
  c += studio(R) * (0.05 + fres * 0.5);
  vec3 H = normalize(LIGHT + gV);
  c += vec3(1.0) * pow(max(dot(N, H), 0.0), 300.0) * 1.6;
  return c;
}

vec3 toneMap(vec3 c) {
  c = max(c, 0.0);
  c = c / (1.0 + 0.18 * c);       // gentle shoulder so highlights stay metallic
  return pow(c, vec3(1.0 / 1.08));
}
`;
