// Fullscreen nebula: lumpy clouds lit from the core, glowing vein networks, a bright
// crossed core, twinkling stars, plus pointer swirl and tap shockwaves.

export const vertexSource = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`

export const fragmentSource = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2 uRes;
uniform float uTime;
uniform vec2 uPointer;  // smoothed pointer, -1..1
uniform vec3 uTouch;    // pointer position in scene space, swirl strength
uniform float uZoom;    // camera dolly: < 1 is far away, > 1 is close
uniform vec3 uPulse;    // shockwave origin and age in seconds
uniform float uDim;     // darkens the scene behind content
uniform float uFade;    // fade in from black

vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

const mat2 ROT = mat2(0.8, 0.6, -0.6, 0.8);

float fbm(vec2 p) {
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 5; i++) {
    s += a * snoise(p);
    p = ROT * p * 2.03 + 1.7;
    a *= 0.5;
  }
  return s;
}

// Low-octave noise for warping. Fine octaves in a warp field fold the
// clouds into tight marble-like contours instead of soft smoke.
float fbmLow(vec2 p) {
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 3; i++) {
    s += a * snoise(p);
    p = ROT * p * 2.03 + 1.7;
    a *= 0.5;
  }
  return s;
}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float stars(vec2 uv, float scale, float seed) {
  vec2 g = uv * scale;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float h = hash(id + seed);
  vec2 o = vec2(hash(id + seed + 1.3), hash(id + seed + 2.7)) - 0.5;
  float d = length(f - o * 0.7);
  float twinkle = 0.55 + 0.45 * sin(uTime * (0.8 + h * 2.5) + h * 40.0);
  return step(0.93, h) * smoothstep(0.09, 0.0, d) * twinkle;
}

vec2 hash2(vec2 p) {
  return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
}

// Distance-like value to the nearest cell wall. Thresholding it gives a
// network of thin connected veins.
float cellEdge(vec2 x, float t) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash2(n + g);
      o = 0.5 + 0.4 * sin(t * 0.25 + 6.2831 * o);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
  }
  return sqrt(d2) - sqrt(d1);
}

// Cloud density: a few large lobes broken up by soft noise.
float cloud(vec2 x, vec2 w) {
  vec2 y = x + w * 0.12;
  vec2 a = (y - vec2(-0.5, -0.12)) * vec2(0.8, 1.2);
  vec2 b = (y - vec2(0.55, 0.28)) * vec2(0.9, 1.3);
  vec2 c = (y - vec2(0.15, -0.6)) * vec2(0.6, 1.4);
  float shape = exp(-dot(a, a) * 4.0) + exp(-dot(b, b) * 4.5) + 0.8 * exp(-dot(c, c) * 3.5);
  float n = fbm(y * 1.6 + 3.0);
  return smoothstep(0.15, 0.95, shape * 0.75 + n * 0.75);
}

mat2 rot(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y);
  float t = uTime;

  // Pointer swirl: drag the gas around the pointer.
  vec2 dt = uv - uTouch.xy;
  float sw = uTouch.z * exp(-dot(dt, dt) * 6.0);

  // Tap shockwave: an expanding ring that pushes the gas outward.
  vec2 dp = uv - uPulse.xy;
  float pr = length(dp);
  float ring = exp(-pow((pr - uPulse.z * 0.85) * 12.0, 2.0)) * exp(-uPulse.z * 1.3);

  vec2 p = uv / uZoom;
  p += uPointer * vec2(0.07, 0.05);
  p += (vec2(-dt.y, dt.x) * 0.45 + dt * 0.12) * sw;
  p += (dp / (pr + 1e-4)) * ring * 0.12;
  p = rot(t * 0.012) * p;

  // A slow, large-scale warp keeps shapes drifting without marbling them.
  vec2 w = vec2(fbmLow(p * 0.6 + vec2(0.0, t * 0.02)), fbmLow(p * 0.6 + vec2(5.2, 1.3) - t * 0.017));

  // The light sits at the core. Comparing density one step toward it tells
  // which side of each lump faces the light, which makes the clouds look solid.
  vec2 toLight = -normalize(p + 1e-4);
  float d0 = cloud(p, w);
  float d1 = cloud(p + toLight * 0.06, w);
  float lit = smoothstep(-0.25, 0.35, d0 - d1);
  float glow = exp(-length(p * vec2(1.0, 1.3)) * 2.0);

  // A bright core with two crossing beams of light.
  vec2 pc = p * vec2(1.0, 1.5);
  float core = exp(-dot(pc, pc) * 3.0);
  float beamA = exp(-abs(p.y + p.x * 0.42 + 0.15 * w.x) * 6.0) * exp(-abs(p.x) * 1.1);
  float beamB = exp(-abs(p.x - p.y * 0.22 + 0.2 * w.y) * 8.0) * exp(-abs(p.y) * 1.3);

  // Regions: green up and to the right, magenta low, violet and blue elsewhere.
  float greenMask = smoothstep(-0.15, 0.55, p.x * 0.8 + p.y * 0.7 + w.x * 0.6);
  float magentaMask = smoothstep(-0.05, 0.45, -p.y * 0.7 + p.x * 0.35 + w.y * 0.8);

  vec3 navy = vec3(0.012, 0.016, 0.06);
  vec3 base = mix(vec3(0.07, 0.12, 0.8), vec3(0.32, 0.12, 0.9), smoothstep(-0.3, 0.4, w.y - p.x * 0.4));
  base = mix(base, vec3(0.06, 0.6, 0.32), greenMask * 0.85);
  vec3 lightCol = mix(vec3(0.6, 0.68, 1.0), vec3(0.5, 1.0, 0.65), greenMask * 0.6);

  // Light glows through the gaps; clouds in front have dark undersides and
  // bright rims on the side that faces the core.
  vec3 bg = navy + base * glow * 0.18 + lightCol * glow * glow * 0.35;
  vec3 cloudCol = base * (0.06 + 0.8 * lit) * (0.35 + 0.8 * glow)
                + lightCol * pow(lit, 3.0) * (0.08 + glow) * 0.8;
  vec3 col = mix(bg, cloudCol, d0 * 0.92);

  // Glowing veins: a cell network that shows only in patches over the clouds.
  // Small-scale jitter turns smooth cell walls into crackled veins.
  vec2 jitter = vec2(snoise(p * 9.0 + 2.0), snoise(p * 9.0 + 7.0)) * 0.12;
  vec2 vc = p * 3.4 + w * 0.6 + jitter;
  float e1 = cellEdge(vc, t);
  float e2 = cellEdge(vc * 2.2 + 4.0, t);
  float lines = smoothstep(0.03, 0.0, e1) + 0.6 * smoothstep(0.025, 0.0, e2);
  float halo = exp(-e1 * 22.0) * 0.3 + exp(-e2 * 28.0) * 0.12;
  float veinMask = smoothstep(0.15, 0.6, d0) * smoothstep(-0.05, 0.3, fbmLow(p * 1.3 + 9.0 + w));
  vec3 veinCol = mix(mix(vec3(0.4, 0.55, 1.0), vec3(0.4, 1.0, 0.5), greenMask), vec3(1.0, 0.25, 0.65), magentaMask);
  col += veinCol * (lines * 0.9 + halo) * veinMask * (0.3 + glow) * (0.4 + lit);

  col += vec3(0.55, 0.6, 1.0) * (core * 0.8 + (beamA * 0.6 + beamB * 0.45) * 0.55);

  // Stars sit on separate parallax layers behind the clouds.
  vec2 su = uv / sqrt(uZoom);
  float s = stars(su + uPointer * 0.015, 40.0, 1.0) * 0.9
          + stars(su + uPointer * 0.03, 22.0, 7.0) * 0.7
          + stars(su + uPointer * 0.05, 12.0, 3.0) * 0.6;
  col += vec3(0.75, 0.8, 1.0) * s * (1.0 - d0 * 0.8);

  col += vec3(0.5, 0.55, 1.0) * ring * 1.1;
  col += vec3(0.3, 0.35, 1.0) * sw * 0.18 * d0;

  float vig = smoothstep(1.45, 0.15, length(uv * vec2(0.85, 1.1)));
  col *= mix(0.22, 1.0, vig);
  col *= (1.0 - uDim * 0.5) * uFade;
  col = mix(vec3(dot(col, vec3(0.3, 0.59, 0.11))), col, 1.45);
  col = 1.0 - exp(-max(col, 0.0) * 1.35);
  gl_FragColor = vec4(col, 1.0);
}
`
