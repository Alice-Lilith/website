// Move the two sheets of light independently. Computing refraction on a mesh
// leaves just two texture lookups and a blend for each screen pixel.
const vertexSource = `
attribute vec2 position;
uniform vec2 screen;
uniform vec4 camera;
uniform vec4 touch;
uniform vec3 wave;
uniform float dive;
uniform float swell;
varying vec2 deepUV, nearUV;
varying vec3 light;

// The gas billows further while a theme takes hold.
vec2 current(vec2 p, float t) {
  vec2 fold = sin(p.yx * 13.0 + vec2(0.31, -0.26) * t + sin(9.0 * p - 0.18 * t));
  vec2 detail = cos(39.0 * p.yx + 2.0 * fold + 0.38 * t);
  return (0.011 * fold + 0.0023 * detail) * (1.0 + 0.9 * swell);
}

void main() {
  gl_Position = vec4(position * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
  vec2 p = (position - vec2(0.5, 0.48)) * screen;
  float t = touch.w;

  vec2 delta = (position - touch.xy) * screen;
  float pull = touch.z * exp(-dot(delta, delta) * 36.0);
  p -= (0.28 * delta + 0.14 * vec2(-delta.y, delta.x)) * pull;

  vec2 ray = (position - wave.xy) * screen;
  float d = length(ray);
  float front = (d - 0.55 * wave.z) * 23.0;
  float ripple = exp(-front * front - 1.8 * wave.z);
  p -= 0.039 * ripple * ray / (0.03 + d);

  float c = cos(camera.w), s = sin(camera.w);
  mat2 lens = mat2(c, s, -s, c) * (0.85 / camera.z);
  float wide = 1.0 - smoothstep(0.55, 1.0, camera.z);
  vec2 q = lens * (p + camera.xy) * (1.0 + 0.31 * dive);
  const vec2 aspect = vec2(1.0, 2160.0 / 1680.0);
  deepUV = 0.5 + aspect * (q + current(q, t));
  vec2 near = lens * (p + 1.8 * camera.xy) * (0.98 - 0.39 * wide - 0.31 * dive + 0.06 * sin(0.23 * t));
  nearUV = 0.5 + aspect * (near + 1.35 * current(q.yx + 1.0, -0.87 * t));

  float blend = 0.32 + 0.15 * sin(11.0 * q.x - 7.0 * q.y - 0.29 * t) + 0.07 * sin(0.45 * t + 19.0 * q.y);
  light.x = (blend + 0.22 * wide + 0.1 * swell) * (1.0 - 0.72 * dive);
  light.y = 1.0 + 0.054 * sin(0.65 * t - 22.0 * length(q)) + 0.12 * pull + 0.42 * ripple;
  light.y *= 1.0 - 0.14 * wide - dive * (0.11 + dot(p, p) * 1.5);
  light.z = 1.0 + 0.7 * wide + 0.8 * ripple;
}
`

// A theme takes hold in the gas itself. Every theme is a recolouring of the same clouds, so
// each point of gas changes colour in place, at a moment set by how brightly it glows and
// where it lies. Original seeps in from both wings along the bright filaments. Crimson
// catches in the core and burns outwards, brightest gas first. Moonlight cools the faint
// outer wisps first and reaches the core last, shedding glitter as the colour drains.
// The two sheets turn a moment apart, so the change passes through the depth of the cloud.
const fragmentSource = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D rift, veil, nextRift, nextVeil;
uniform vec3 haze, nextHaze;
uniform vec3 morph;
varying vec2 deepUV, nearUV;
varying vec3 light;

float peak(vec3 c) {
  return max(c.r, max(c.g, c.b));
}

// How far a point of gas has turned, given its glow and its place on the plate.
// Each order is spread evenly over the gas in view, so the sky turns at a steady pace.
float turned(float glow, vec2 uv, float progress) {
  float lit = clamp((glow - 0.08) / 0.75, 0.0, 1.0);
  float reach = min(1.0, length(uv - 0.5) * 2.4);
  float grain = 0.5 + 0.25 * sin(23.0 * uv.x + 11.0 * uv.y) + 0.25 * sin(-13.0 * uv.x + 29.0 * uv.y + 1.7);
  float order = 0.4 * reach + 0.4 * (1.0 - lit) + 0.2 * grain;
  if (morph.y < 0.5) order = 0.55 * (1.0 - min(1.0, abs(uv.x - 0.5) * 2.8)) + 0.25 * (1.0 - lit) + 0.2 * grain;
  else if (morph.y > 1.5) order = 0.42 * lit + 0.38 * (1.0 - reach) + 0.2 * grain;
  return smoothstep(order - 0.17, order + 0.17, mix(-0.17, 1.17, progress));
}

void main() {
  vec3 deep = texture2D(rift, deepUV).rgb;
  vec3 near = texture2D(veil, nearUV).rgb;
  vec3 mist = haze;
  if (morph.x >= 0.0) {
    vec3 deepNext = texture2D(nextRift, deepUV).rgb;
    vec3 nearNext = texture2D(nextVeil, nearUV).rgb;
    float a = turned(max(peak(deep), peak(deepNext)), deepUV, morph.x);
    float b = turned(max(peak(near), peak(nearNext)), nearUV, max(0.0, morph.x * 1.08 - 0.08));
    // Gas glows from within at the moment it turns.
    float stirA = 4.0 * a * (1.0 - a);
    float stirB = 4.0 * b * (1.0 - b);
    float heat = morph.y > 1.5 ? 0.25 : morph.y > 0.5 ? 0.55 : 0.45;
    deep = mix(deep, deepNext, a);
    near = mix(near, nearNext, b);
    // Less so where it is already bright, so the core never whites out behind the lettering.
    deep *= 1.0 + heat * stirA * (1.0 - 0.6 * peak(deep));
    near *= 1.0 + heat * stirB * (1.0 - 0.6 * peak(near));
    if (morph.y > 1.5) {
      // Moonlight sheds glitter where the colour drains: a few grains, each on its own twinkle.
      float grain = fract(sin(dot(floor(deepUV * 1300.0), vec2(12.9898, 78.233))) * 43758.5453);
      float flash = pow(max(0.0, sin(400.0 * grain + morph.z * (2.0 + 5.0 * fract(17.0 * grain)))), 10.0);
      deep += vec3(0.8, 0.84, 1.0) * 1.4 * stirA * step(0.94, grain) * flash;
    }
    mist = mix(haze, nextHaze, morph.x);
  }
  gl_FragColor = vec4(mix(deep, near, light.x) * light.y + mist * light.z, 1.0);
}
`

export function createSky(canvas, images, haze) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false })
  if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE) < images[0].naturalWidth) return null

  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn(gl.getProgramInfoLog(program))
    return null
  }
  gl.useProgram(program)

  // Walk alternate rows backwards to connect the grid in a single strip.
  const grid = []
  const steps = 72
  for (let row = 0; row < steps; row++) {
    for (let col = 0; col <= steps; col++) {
      const x = (row % 2 ? steps - col : col) / steps
      grid.push(x, row / steps, x, (row + 1) / steps)
    }
  }
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(grid), gl.STATIC_DRAW)
  const position = gl.getAttribLocation(program, 'position')
  gl.enableVertexAttribArray(position)
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

  const uniform = name => gl.getUniformLocation(program, name)
  // Units 0 and 1 hold the sky shown; units 2 and 3 the sky arriving, or the same one again.
  const bind = (textures, unit) => textures.forEach((texture, i) => {
    gl.activeTexture(gl.TEXTURE0 + unit + i)
    gl.bindTexture(gl.TEXTURE_2D, texture)
  })
  const upload = (images, unit) => images.map((image, i) => {
    const texture = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit + i)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
    return texture
  })
  ;['rift', 'veil', 'nextRift', 'nextVeil'].forEach((name, i) => gl.uniform1i(uniform(name), i))
  let shown = upload(images, 0)
  let arriving = null
  bind(shown, 2)
  const screen = uniform('screen')
  const camera = uniform('camera')
  const touch = uniform('touch')
  const wave = uniform('wave')
  const depth = uniform('dive')
  const swell = uniform('swell')
  const morph = uniform('morph')
  let nextHaze = haze
  gl.uniform3fv(uniform('haze'), haze)
  let budget = 1_500_000
  let last = 0
  let slow = 0

  return {
    // Upload the arriving theme beside the current one.
    prepare(images, haze) {
      arriving?.forEach(texture => gl.deleteTexture(texture))
      arriving = upload(images, 2)
      nextHaze = haze
      gl.uniform3fv(uniform('nextHaze'), haze)
    },
    // Make the arriving sky the shown one and free the old full-size textures.
    commit() {
      shown.forEach(texture => gl.deleteTexture(texture))
      shown = arriving
      arriving = null
      bind(shown, 0)
      gl.uniform3fv(uniform('haze'), nextHaze)
    },
    resize(w, h) {
      const scale = Math.min(devicePixelRatio, Math.sqrt(budget / (w * h)))
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
      gl.viewport(0, 0, canvas.width, canvas.height)
      const diagonal = Math.hypot(w, h)
      gl.uniform2f(screen, w / diagonal, h / diagonal)
    },
    // flow is the gas's own clock, which runs ahead of time while a theme takes hold.
    // change is the arriving theme's progress, spread and swell, or nothing when the sky is settled.
    draw(x, y, zoom, angle, pointer, pulse, time, flow, dive, change) {
      // On slower GPUs lower only the resolution of the diffuse light.
      if (budget > 480_000) {
        slow = Math.max(0, slow + (time - last > 0.034 ? 1 : -1))
        last = time
        if (slow >= 12) {
          budget = 480_000
          this.resize(canvas.clientWidth, canvas.clientHeight)
        }
      }
      gl.uniform4f(camera, x, y, zoom, angle)
      gl.uniform4f(touch, pointer.x, pointer.y, pointer.strength, flow)
      gl.uniform3f(wave, pulse.x, pulse.y, time - pulse.start)
      gl.uniform1f(depth, dive)
      gl.uniform1f(swell, change ? change.swell : 0)
      gl.uniform3f(morph, change ? change.progress : -1, change ? change.spread : 0, time)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, grid.length / 2)
    },
  }
}
