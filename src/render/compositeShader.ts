// The cheap shader that runs every frame. The heavy board shader is drawn only
// once, into three textures: the bare board, the finished board (every channel
// full of jade, every bead and the stone set) and a map that says which rail,
// bead or stone each pixel belongs to. Each frame this shader picks, pixel by
// pixel, between the bare and the finished board, so pours, beads and the stone
// cost three texture reads instead of the full lighting work.

export function compositeFragment(rails: number, beads: number): string {
  return /* glsl */ `
precision highp float;
in vec2 vPos;
out vec4 finalColor;
uniform sampler2D uBare;
uniform sampler2D uFull;
uniform sampler2D uInfo;
uniform vec2 uScreen;     // css px of the bare texture (whole screen)
uniform vec2 uSqO;        // css px of the square textures' top left
uniform float uSqS;       // css px size of the square textures
uniform vec2 uFill[${rails}];
uniform float uWet[${rails}];
uniform float uBead[${beads}];
uniform float uStone;

void main() {
  vec2 suv = (vPos - uSqO) / uSqS;
  vec4 bare = texture(uBare, vPos / uScreen);
  vec4 info = texture(uInfo, suv);
  float id = floor(info.r * 255.0 + 0.5) - 1.0;
  float k = 0.0, wet = 0.0;
  if (id >= 0.0 && id < ${rails}.0) {
    float s = (floor(info.g * 255.0 + 0.5) * 256.0 + floor(info.b * 255.0 + 0.5)) / 64.0;
    vec2 f = vec2(1.0, 0.0);
    for (int j = 0; j < ${rails}; j++) if (float(j) == id) { f = uFill[j]; wet = uWet[j]; }
    float fA = clamp((s - f.x) / 3.0, 0.0, 1.0);
    float fB = clamp((f.y - s) / 3.0, 0.0, 1.0);
    k = sqrt(fA * fB) * step(f.x, f.y);
  } else if (id >= ${rails}.0 && id < ${rails + beads}.0) {
    for (int j = 0; j < ${beads}; j++) if (float(j + ${rails}) == id) k = uBead[j];
  } else if (id == ${rails + beads}.0) {
    k = uStone;
  }
  k *= info.a;
  if (k <= 0.0) { finalColor = bare; return; }
  vec4 full = texture(uFull, suv);
  vec3 c = mix(bare.rgb, full.rgb, k);
  // fresh enamel is still wet: a little brighter and glossier for a moment
  c += wet * k * (c * 0.18 + vec3(0.035, 0.05, 0.05));
  finalColor = vec4(c, 1.0);
}`;
}
