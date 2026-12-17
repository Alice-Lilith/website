// Move the two sheets of light independently. Computing refraction on a mesh
// leaves just two texture lookups and a blend for each screen pixel.
const vertexSource = `
attribute vec2 position;
uniform vec2 screen;
uniform vec4 camera;
uniform vec4 touch;
uniform vec3 wave;
uniform float dive;
varying vec2 deepUV, nearUV;
varying vec3 light;

vec2 current(vec2 p, float t) {
  vec2 fold = sin(p.yx * 13.0 + vec2(0.31, -0.26) * t + sin(9.0 * p - 0.18 * t));
  vec2 detail = cos(39.0 * p.yx + 2.0 * fold + 0.38 * t);
  return 0.011 * fold + 0.0023 * detail;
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
  light.x = (blend + 0.22 * wide) * (1.0 - 0.72 * dive);
  light.y = 1.0 + 0.054 * sin(0.65 * t - 22.0 * length(q)) + 0.12 * pull + 0.42 * ripple;
  light.y *= 1.0 - 0.14 * wide - dive * (0.11 + dot(p, p) * 1.5);
  light.z = 1.0 + 0.7 * wide + 0.8 * ripple;
}
`

const fragmentSource = `
precision mediump float;
uniform sampler2D rift, veil;
uniform vec3 haze;
varying vec2 deepUV, nearUV;
varying vec3 light;
void main() {
  vec3 a = texture2D(rift, deepUV).rgb;
  vec3 b = texture2D(veil, nearUV).rgb;
  gl_FragColor = vec4(mix(a, b, light.x) * light.y + haze * light.z, 1.0);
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
  const textures = images.map((image, i) => {
    const texture = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
    gl.uniform1i(uniform(image.id), i)
    return texture
  })
  const screen = uniform('screen')
  const camera = uniform('camera')
  const touch = uniform('touch')
  const wave = uniform('wave')
  const depth = uniform('dive')
  gl.uniform3fv(uniform('haze'), haze)
  let budget = 1_500_000
  let last = 0
  let slow = 0

  return {
    // Each theme builds a new sky, so free the old one's full-size textures.
    dispose() {
      textures.forEach(texture => gl.deleteTexture(texture))
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
    },
    resize(w, h) {
      const scale = Math.min(devicePixelRatio, Math.sqrt(budget / (w * h)))
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
      gl.viewport(0, 0, canvas.width, canvas.height)
      const diagonal = Math.hypot(w, h)
      gl.uniform2f(screen, w / diagonal, h / diagonal)
    },
    draw(x, y, zoom, angle, pointer, pulse, time, dive) {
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
      gl.uniform4f(touch, pointer.x, pointer.y, pointer.strength, time)
      gl.uniform3f(wave, pulse.x, pulse.y, time - pulse.start)
      gl.uniform1f(depth, dive)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, grid.length / 2)
    },
  }
}
