import { COMMON } from './glsl';

// One shader for the moving pieces: brass shuttles (with an empty socket or
// the ivory receiver ring) and the coral spark. Same light as the board.
export const PIECE_FRAGMENT = `${COMMON}
in vec2 vPos;
out vec4 finalColor;

uniform vec2 uPos;        // piece centre, css px
uniform float uScale;     // css px per board unit
uniform float uAA;
uniform float uMode;      // 0 shuttle, 1 spark
uniform vec4 uRing;       // x draw-in, y closeness (1 = ready), z flush zone, w shown
uniform float uSettle;    // shuttle press when it receives the spark
uniform float uAlpha;     // spark fade
uniform float uPulse;     // early/late tap ripple, 0..1 (0 = none)
uniform float uGlow;      // spark warmth

float shuttleH(vec2 q, out float lipW, out float ringW, out float sockW) {
  float r = length(q);
  lipW = 0.0; ringW = 0.0; sockW = 0.0;
  if (r > 13.2) return -1.0;
  float h = 2.4;
  if (r > 10.2) h = 0.5 + 1.9 * dome((r - 10.2) / 3.0);
  // raised lip around the socket
  float lip = 2.4 + 0.55 * dome(abs(r - 8.5) / 0.95);
  if (abs(r - 8.5) < 0.95) { h = lip; lipW = 1.0; }
  if (r < 7.55) {
    h = 1.05 + 0.08 * vnoise(q * 3.0);
    sockW = 1.0;
    // ivory receiver ring sitting in the socket
    if (uRing.w > 0.0) {
      float close = uRing.y;
      float tr = mix(0.55, 1.45, close);
      float rr = mix(5.4, 5.0, close);
      float a = atan(q.x, -q.y);                // 0 at the top, clockwise
      float a01 = mod(a, TAU) / TAU;
      float drawn = step(a01, uRing.x);
      // four gaps that close as the other socket arrives
      float seg = mod(a, TAU / 4.0) - TAU / 8.0;   // 0 at each gap centre
      float gap = (1.0 - close) * 0.55;
      float open = gap < 0.002 ? 1.0 : smoothstep(gap - 0.05, gap + 0.05, abs(seg));
      float m = drawn * open * step(abs(r - rr), tr);
      if (m > 0.0) { h = max(h, 1.05 + tr * dome(abs(r - rr) / tr)); ringW = m; }
    }
  }
  return h;
}

void main() {
  vec2 q = (vPos - uPos) / uScale;
  float lipW, ringW, sockW;

  if (uMode < 0.5) {
    vec2 qs = q / uSettle;
    float h = shuttleH(qs, lipW, ringW, sockW);
    // soft shadow on the board
    float rS = length(qs - normalize(LIGHT.xy) * 3.6);
    float shadowA = 0.62 * exp(-max(rS - 11.5, 0.0) / 2.6) * smoothstep(13.0 + 9.0, 13.0, rS);
    if (h < 0.0) { finalColor = vec4(0.0, 0.0, 0.0, shadowA); return; }
    float e = 0.35, a1, a2, a3;
    float hx = shuttleH(qs + vec2(e, 0.0), a1, a2, a3);
    float hy = shuttleH(qs + vec2(0.0, e), a1, a2, a3);
    hx = hx < 0.0 ? 0.0 : hx; hy = hy < 0.0 ? 0.0 : hy;
    vec3 N = normalize(vec3(-(hx - h) / e, -(hy - h) / e, 1.0));
    float r = length(qs);
    // inside the socket, the lip shades the floor on the light side
    float occl = 1.0;
    if (r < 7.55) {
      vec2 ld = normalize(LIGHT.xy);
      float toward = dot(qs / max(r, 0.001), ld);
      occl = mix(1.0, 0.45, smoothstep(4.0, 7.5, r) * smoothstep(-0.2, 0.8, toward));
    }
    float th = atan(qs.y, qs.x);
    float grain = vnoise(vec2(th * r * 1.4, r * 11.0)) * 0.6 + 0.4 * vnoise(qs * 0.7);
    vec3 col = metal(N, vec3(0.80, 0.62, 0.36), grain, 0.75, occl);
    if (sockW > 0.0) col = metal(N, vec3(0.42, 0.31, 0.18), 0.3, 0.1, occl) * 0.55;
    if (ringW > 0.0) {
      vec3 ivory = vec3(0.875, 0.969, 0.953);
      float bright = mix(0.32, 1.0, uRing.y);
      col = glaze(N, ivory * bright, 0.0, 1.0, uRing.y) + ivory * (0.18 + 0.55 * uRing.y * uRing.y) * bright;
    }
    // ready: the socket floor takes a faint ivory light; flush: a bright centre point
    if (sockW > 0.0 && ringW == 0.0 && uRing.w > 0.0) {
      col += vec3(0.875, 0.969, 0.953) * 0.16 * smoothstep(0.98, 1.0, uRing.y);
      col += vec3(1.0) * 0.9 * uRing.z * smoothstep(1.6, 0.9, r);
    }
    // anti-aliased edge
    float edge = smoothstep(13.2, 13.2 - uAA * 1.5, r);
    finalColor = vec4(toneMap(col) * edge, max(edge, shadowA));
    return;
  }

  // ---- spark: a coral cabochon cut as a rounded diamond ----
  float size = 4.55;
  vec2 qa = abs(q);
  float d = (qa.x + qa.y) * 0.70710678 - size;
  float rad = 0.9;
  float dd = d + rad;
  float hh = -1.0;
  if (dd < rad + 0.6) {
    float t = clamp(-d / (size + rad), 0.0, 1.0);
    hh = 1.1 + 3.4 * dome(1.0 - t);
  }
  // ripple for an early or late tap
  float ripple = 0.0;
  if (uPulse > 0.0) {
    float rr = 9.5 + 9.0 * uPulse;
    ripple = (1.0 - uPulse) * smoothstep(0.9, 0.0, abs(length(q) - rr)) * 0.55;
  }
  vec2 ld = normalize(LIGHT.xy);
  vec2 qsh = q - ld * 1.6;
  float dsh = (abs(qsh.x) + abs(qsh.y)) * 0.70710678 - size;
  float shadowA = 0.5 * exp(-max(dsh, 0.0) / 1.2) * step(-99.0, dsh);
  if (d > 0.0) {
    vec3 rc = vec3(1.0, 0.42, 0.37);
    float a = max(shadowA * (1.0 - smoothstep(0.0, 3.0, dsh)), 0.0) * uAlpha;
    finalColor = vec4(rc * ripple, a + ripple);
    return;
  }
  float e = 0.3;
  vec2 qx = q + vec2(e, 0.0), qy = q + vec2(0.0, e);
  float dx = (abs(qx.x) + abs(qx.y)) * 0.70710678 - size;
  float dy = (abs(qy.x) + abs(qy.y)) * 0.70710678 - size;
  float hx = 1.1 + 3.4 * dome(1.0 - clamp(-dx / (size + rad), 0.0, 1.0));
  float hy = 1.1 + 3.4 * dome(1.0 - clamp(-dy / (size + rad), 0.0, 1.0));
  vec3 N = normalize(vec3(-(hx - hh) / e, -(hy - hh) / e, 1.0));
  float depth = clamp(-d / size, 0.0, 1.0);
  vec3 col = coralStone(N, depth, 1.0, uGlow * 0.25 * depth);
  float edge = smoothstep(0.0, -uAA * 1.5, d);
  finalColor = vec4(toneMap(col) * edge * uAlpha, edge * uAlpha);
}
`;
