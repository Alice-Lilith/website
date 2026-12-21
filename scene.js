import { createSky } from './shader.js'

const { sin, cos, PI } = Math

function glow(color) {
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 32
  const brush = sprite.getContext('2d')
  const halo = brush.createRadialGradient(16, 16, 0, 16, 16, 16)
  halo.addColorStop(0, '#ffffff')
  halo.addColorStop(0.2, color)
  halo.addColorStop(0.34, color + '67')
  halo.addColorStop(0.6, color + '19')
  halo.addColorStop(1, color + '00')
  brush.fillStyle = halo
  brush.fillRect(0, 0, 32, 32)
  return sprite
}

// A four-point glint: a soft core with a long horizontal and vertical flare.
function sparkle(color) {
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 64
  const brush = sprite.getContext('2d')
  brush.translate(32, 32)
  const halo = brush.createRadialGradient(0, 0, 0, 0, 0, 32)
  halo.addColorStop(0, '#ffffff')
  halo.addColorStop(0.07, color)
  halo.addColorStop(0.2, color + '3a')
  halo.addColorStop(1, color + '00')
  brush.fillStyle = halo
  brush.fillRect(-32, -32, 64, 64)
  for (const [angle, length, width] of [[0, 1, 0.05], [PI / 2, 1, 0.05], [PI / 4, 0.42, 0.04], [-PI / 4, 0.42, 0.04]]) {
    brush.save()
    brush.rotate(angle)
    brush.scale(length, width)
    const ray = brush.createRadialGradient(0, 0, 0, 0, 0, 32)
    ray.addColorStop(0, '#ffffff')
    ray.addColorStop(0.3, color + 'b0')
    ray.addColorStop(1, color + '00')
    brush.fillStyle = ray
    brush.beginPath()
    brush.arc(0, 0, 32, 0, PI * 2)
    brush.fill()
    brush.restore()
  }
  return sprite
}

// Polished metal: a hard white core and thin tapered rays that run through
// steel into a faint pink reflection, like chrome catching the nebula.
function chrome() {
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 64
  const brush = sprite.getContext('2d')
  brush.translate(32, 32)
  for (const [angle, length, width] of [[0, 31, 1.5], [PI / 2, 31, 1.5], [PI / 4, 11, 1], [-PI / 4, 11, 1]]) {
    brush.save()
    brush.rotate(angle)
    const ray = brush.createLinearGradient(-length, 0, length, 0)
    ray.addColorStop(0, '#ff6fa000')
    ray.addColorStop(0.22, '#ff8fb870')
    ray.addColorStop(0.4, '#aeb2c0')
    ray.addColorStop(0.5, '#ffffff')
    ray.addColorStop(0.6, '#aeb2c0')
    ray.addColorStop(0.78, '#ff8fb870')
    ray.addColorStop(1, '#ff6fa000')
    brush.fillStyle = ray
    brush.beginPath()
    brush.moveTo(-length, 0)
    brush.lineTo(0, -width)
    brush.lineTo(length, 0)
    brush.lineTo(0, width)
    brush.fill()
    brush.restore()
  }
  const core = brush.createRadialGradient(0, 0, 0, 0, 0, 5)
  core.addColorStop(0, '#ffffff')
  core.addColorStop(0.55, '#e6e8f0')
  core.addColorStop(1, '#e6e8f000')
  brush.fillStyle = core
  brush.fillRect(-5, -5, 10, 10)
  return sprite
}

// A crisp metal bead for chrome dust, without the soft halo of a star.
function bead() {
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 16
  const brush = sprite.getContext('2d')
  const shine = brush.createRadialGradient(6.5, 6.5, 0, 8, 8, 7)
  shine.addColorStop(0, '#ffffff')
  shine.addColorStop(0.35, '#dfe2ea')
  shine.addColorStop(0.6, '#8d91a0b0')
  shine.addColorStop(0.8, '#ff8fb830')
  shine.addColorStop(1, '#ff8fb800')
  brush.fillStyle = shine
  brush.fillRect(0, 0, 16, 16)
  return sprite
}

// Each palette pairs recoloured plates with matching stars, haze and dust, and the way the
// theme arrives: which reveal (see shader.js), how long it takes and the colour of its front.
export const palettes = {
  today: { stars: ['#cae1ff', '#e37cff', '#63ffbc'], haze: [0.01, 0.017, 0.043], dust: 0, arrival: { kind: 0, seconds: 2.2, rim: [0.46, 0.32, 1] } },
  crimson: { stars: ['#f0f0f6', '#ff4a5e', '#ff7ad0'], haze: [0.012, 0.002, 0.005], dust: 0.5, silver: '#eceef6', chrome: true, arrival: { kind: 1, seconds: 1.5, rim: [1, 0.14, 0.34] } },
  moonlight: { stars: ['#f2f4fb', '#ff9fd0', '#dfe5f5'], haze: [0.016, 0.016, 0.024], dust: 1.3, silver: '#f4f6ff', arrival: { kind: 2, seconds: 2.4, rim: [0.78, 0.82, 1] } },
}

// The shader's reveal(), for the stars, dust and rocks drawn over the sky.
function tide(x, y) {
  return 0.5 * sin(7 * x + 3 * y) + 0.3 * sin(-4 * x + 9 * y + 1.7) + 0.2 * sin(13 * x - 11 * y + 4.1)
}

function reveal(x, y, [t, kind, ox, oy]) {
  const step = (a, b, v) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k) }
  if (kind === 0) {
    const a = Math.atan2(y - oy, x - ox + 0.00001)
    const edge = t * t * (3 - 2 * t) * 0.85 * (1 + 0.1 * sin(5 * a + 4 * t) + 0.05 * sin(11 * a - 6 * t))
    return 1 - step(edge - 0.16, edge, Math.hypot(x - ox, y - oy))
  }
  if (kind === 1) {
    const r = Math.hypot(x - ox, y - oy)
    return 1 - step(t * t * 1.2 - 0.1, t * t * 1.2, r + 0.012 * sin(60 * r - 30 * t))
  }
  const edge = 1.35 * t - 0.15
  return 1 - step(edge - 0.14, edge, 0.85 * y + 0.35 * x + 0.1 * tide(4 * x, 4 * y))
}

// A repeatable field keeps the opening composition and the replay in sync.
let seed = 87
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}

const stars = Array.from({ length: 460 }, () => ({
  x: (random() - 0.5) * 1.32,
  y: (random() - 0.5) * 1.32,
  depth: random(),
  phase: random() * PI * 2,
  size: 0.65 + 2.7 * random() ** 7,
}))

const stones = Array.from({ length: 94 }, (_, i) => ({
  angle: random() * PI * 2,
  depth: random(),
  speed: 0.002 + random() * 0.005,
  spin: (random() - 0.5) * 0.48,
  size: 0.46 + random() ** 2 * 1.43,
  sprite: i % 9,
}))

// Near the lens, a few larger pieces frame the camera's path.
const foreground = [
  { x: -0.36, y: -0.18, size: 0.017, sprite: 4 },
  { x: -0.19, y: -0.07, size: 0.012, sprite: 7 },
  { x: -0.27, y: 0.21, size: 0.023, sprite: 6 },
  { x: -0.48, y: 0.29, size: 0.042, sprite: 1 },
  { x: 0.26, y: 0.23, size: 0.019, sprite: 8 },
  { x: 0.47, y: 0.06, size: 0.031, sprite: 0 },
  { x: 0.12, y: -0.68, size: 0.063, sprite: 3 },
  { x: -0.84, y: -0.09, size: 0.075, sprite: 5 },
]

// Fine silver dust drifting along the rift. Every 7th mote can flare into a glint.
const dust = Array.from({ length: 1100 }, (_, i) => ({
  x: random() * 1.6,
  y: random() * 1.6 - 0.8,
  depth: random(),
  phase: random() * PI * 2,
  drift: 0.006 + random() * 0.014,
  size: 0.6 + random() ** 3 * 2.2,
  glint: i % 7 === 0,
}))

// The stars, dust and rocks of one palette.
function dress(palette, fragments) {
  const [ice, violet, jade] = palette.stars.map(glow)
  return {
    palette,
    fragments,
    tile: fragments.naturalWidth / 3,
    ice,
    violet,
    jade,
    mote: palette.dust && (palette.chrome ? bead() : glow(palette.silver)),
    glint: palette.dust && (palette.chrome ? chrome() : sparkle(palette.silver)),
  }
}

// images are the rift, veil and fragments of the palette's theme.
export function createScene(stage, palette, images) {
  const plates = stage.querySelector('.plates')
  const skyCanvas = stage.querySelector('#sky')
  const canvas = stage.querySelector('#foreground')
  const ctx = canvas.getContext('2d')
  let sky = createSky(skyCanvas, images.slice(0, 2), palette.haze)
  let shown = dress(palette, images[2])
  let arriving = null
  let w, h, diagonal, unit, portrait

  function resize() {
    w = stage.clientWidth
    h = stage.clientHeight
    diagonal = Math.hypot(w, h)
    unit = Math.min(diagonal, w * 2.6, h * 2.6)
    // Roll the light into the long axis of a phone instead of cutting off both wings.
    portrait = Math.min(1, Math.max(0, (1.4 - w / h) / 0.92))
    const scale = Math.min(devicePixelRatio, 2, Math.sqrt(3_000_000 / (w * h)))
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(h * scale)
    ctx.scale(scale, scale)
    sky?.resize(w, h)
    plates.style.width = `${diagonal / 0.85}px`
    plates.hidden = !!sky
    skyCanvas.hidden = !sky
  }

  skyCanvas.addEventListener('webglcontextlost', () => {
    sky = null
    skyCanvas.hidden = true
    plates.hidden = false
  })

  // Bring in another theme. Resolves once it fills the screen; with instant, right away.
  // from is the switch's position, where Crimson's shockwave starts.
  function change(palette, images, from, instant) {
    finish()
    const look = dress(palette, images[2])
    const { kind, seconds, rim } = palette.arrival
    sky?.prepare(images.slice(0, 2), palette.haze, rim)
    if (instant || !sky) {
      sky?.commit()
      shown = look
      return Promise.resolve()
    }
    const [x, y] = kind === 1 ? [from.x, from.y] : [w * 0.5, h * 0.48]
    return new Promise(done => {
      arriving = { look, kind, seconds, x: x / diagonal, y: y / diagonal, start: null, done }
    })
  }

  // Complete a theme that is still arriving.
  function finish() {
    if (!arriving) return
    sky?.commit()
    shown = arriving.look
    const { done } = arriving
    arriving = null
    done()
  }

  function rock(look, sprite, x, y, size, rotation) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(rotation)
    ctx.drawImage(look.fragments, sprite % 3 * look.tile, Math.floor(sprite / 3) * look.tile, look.tile, look.tile,
      -size / 2, -size / 2, size, size)
    ctx.restore()
  }

  function draw(time, approach, dive, pointer, pulse) {
    if (arriving && !sky) finish()
    let swap
    if (arriving) {
      if (arriving.start === null || time < arriving.start) arriving.start = time
      const t = Math.min(1, (time - arriving.start) / arriving.seconds)
      swap = [t, arriving.kind, arriving.x, arriving.y]
    }
    // The camera moves with each arrival: it surges into Original, jolts as Crimson's
    // shockwave lands and drifts back while Moonlight falls.
    const swell = swap ? sin(PI * swap[0]) : 0
    const kind = swap?.[1]
    if (kind === 0) dive += 0.55 * swell * swell
    const jolt = kind === 1 ? swell * swell * sin(time * 47) : 0

    const lookX = (pointer.x - 0.5) * pointer.strength
    const lookY = (pointer.y - 0.5) * pointer.strength
    const panX = w * (0.061 * lookX + 0.009 * sin(0.35 * time) + 0.004 * jolt)
    const panY = h * (0.066 * lookY + 0.01 * cos(0.42 * time) + 0.003 * jolt)
    const roll = 0.04 * sin(time * 0.22) - 0.1 * lookX - 0.14 * (1 - approach) - 0.16 * dive
    const angle = portrait * 0.33 + roll
    const zoom = (0.57 + 0.46 * approach + 0.041 * sin(time * 0.32)) * (1 + 1.22 * dive) * (kind === 2 ? 1 - 0.06 * swell : 1)
    if (sky) {
      sky.draw(panX / diagonal, panY / diagonal, zoom, angle, pointer, pulse, time, dive, swap)
    } else {
      plates.style.setProperty('--wide', 1 - approach)
      plates.style.transform = `translate(-50%, -50%) translate(${-panX}px, ${-panY}px) rotate(${-angle}rad) scale(${zoom})`
    }

    ctx.clearRect(0, 0, w, h)
    const view = { time, approach, dive, pointer, pulse, panX, panY, roll, zoom }
    if (!swap) layer(shown, view, () => 1)
    else {
      const seen = (x, y) => reveal(x / diagonal, y / diagonal, swap)
      layer(shown, view, (x, y) => 1 - seen(x, y))
      layer(arriving.look, view, seen, true)
      if (swap[0] >= 1) finish()
    }
  }

  // Draw one palette's stars, dust and rocks, each faded by weight at its position.
  // The arriving palette's stars also flare as the front passes them.
  function layer(look, { time, approach, dive, pointer, pulse, panX, panY, roll, zoom }, weight, flare) {
    const count = Math.min(stars.length, Math.ceil(148 + w * h / 4100))
    for (let i = 0; i < count; i++) {
      const star = stars[i]
      const z = star.depth
      const distance = 0.92 + z * (zoom - 0.6) * 0.53
      const x = w * (0.5 + star.x * distance) - z * panX * 1.7 + 7 * sin(star.phase + time * 0.19)
      const y = h * (0.48 + star.y * distance) - z * panY * 1.7 + 7 * cos(star.phase + time * 0.23)
      const seen = weight(x, y)
      if (seen < 0.004) continue
      const size = star.size * (4.6 + 4.4 * z) * (0.74 + 0.18 * zoom)
      const sprite = star.size < 1.6 ? look.ice : star.x < 0 ? look.violet : look.jade
      ctx.globalAlpha = (0.46 + 0.33 * sin(star.phase + time * (0.6 + z))) * seen
      ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size)
      const front = flare ? 4 * seen * (1 - seen) : 0
      if (front > 0.08) {
        const s = (14 + 34 * z) * front * (unit / 1600 + 0.4)
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = front
        ctx.drawImage(look.glint || sprite, x - s / 2, y - s / 2, s, s)
        ctx.globalCompositeOperation = 'source-over'
      }
    }

    const age = time - pulse.start

    // Silver dust streams along the rift, swirls around the pointer and
    // glints as it passes. Additive blending lets dense motes build up light.
    if (look.mote) {
      ctx.globalCompositeOperation = 'lighter'
      const px = w * pointer.x
      const py = h * pointer.y
      const reach = 0.15 * diagonal
      const count = Math.min(dust.length, Math.ceil((260 + w * h / 1800) * look.palette.dust))
      for (let i = 0; i < count; i++) {
        const mote_ = dust[i]
        const z = mote_.depth
        const spread = 0.95 + z * (zoom - 0.6) * 0.7 + dive * z * 1.6
        const u = ((mote_.x + time * mote_.drift) % 1.6) - 0.8
        const v = mote_.y - 0.22 * u + 0.05 * sin(mote_.phase + time * 0.3 + 3 * u)
        let x = w * 0.5 + u * spread * diagonal * 0.62 - z * panX * 2.2
        let y = h * 0.48 + v * spread * diagonal * 0.38 - z * panY * 2.2
        const dx = x - px
        const dy = y - py
        const near = pointer.strength * Math.exp(-(dx * dx + dy * dy) / (reach * reach))
        x += (0.35 * dx - 0.5 * dy) * near
        y += (0.35 * dy + 0.5 * dx) * near
        if (age < 1.6) {
          const rx = x - w * pulse.x
          const ry = y - h * pulse.y
          const d = Math.hypot(rx, ry) / diagonal
          const push = 0.06 * Math.exp(-((d - 0.55 * age) ** 2) * 116 - 2 * age) / (d + 0.03)
          x += rx * push
          y += ry * push
        }
        if (x < -20 || x > w + 20 || y < -20 || y > h + 20) continue
        const seen = weight(x, y)
        if (seen < 0.004) continue
        const twinkle = 0.5 + 0.5 * sin(3 * mote_.phase + time * (1.3 + z))
        const size = mote_.size * (1.7 + 2.8 * z) * (1 + 0.8 * near)
        ctx.globalAlpha = Math.min(1, (0.35 + 0.65 * twinkle) * (0.55 + 0.45 * z) + 0.5 * near) * seen
        ctx.drawImage(look.mote, x - size / 2, y - size / 2, size, size)
        if (mote_.glint) {
          const glint = Math.max(0, sin(mote_.phase + time * (0.45 + 0.4 * z))) ** 8 + 0.9 * near
          if (glint > 0.02) {
            const s = (18 + 38 * z) * Math.min(1.4, 0.35 + glint) * (unit / 1600 + 0.4)
            ctx.globalAlpha = Math.min(1, glint) * seen
            ctx.drawImage(look.glint, x - s / 2, y - s / 2, s, s)
          }
        }
      }
      ctx.globalCompositeOperation = 'source-over'
    }
    // Progressively larger, nearer fragments overtake the camera. Fade at the
    // two ends of the path so each one can start again at the seam.
    for (const stone of stones) {
      const z = (stone.depth + time * stone.speed) % 1
      const projection = (0.43 + 0.57 * approach) * (1 + dive * (0.8 + 3 * z))
      const distance = (0.025 + 0.77 * z ** 1.56) * projection
      const direction = stone.angle - roll + time * stone.spin * 0.05
      let x = w * (0.5 + distance * cos(direction)) - (0.85 + 3.1 * z) * panX
      let y = h * (0.48 + distance * sin(direction)) - (0.85 + 3.1 * z) * panY
      const size = unit * (0.0032 + 0.029 * z ** 2.55) * projection * stone.size
      if (x < -size || x > w + size || y < -size || y > h + size) continue
      if (age < 1.6) {
        const dx = x - w * pulse.x
        const dy = y - h * pulse.y
        const d = Math.hypot(dx, dy) / diagonal
        const push = 0.045 * Math.exp(-((d - 0.55 * age) ** 2) * 116 - 2 * age) / (d + 0.03)
        x += dx * push
        y += dy * push
      }
      const seen = weight(x, y)
      if (seen < 0.004) continue
      ctx.globalAlpha = Math.min(1, z * 8, (1 - z) * 7) * (0.73 + z * 0.27) * (1 - dive * 0.8) * seen
      rock(look, stone.sprite, x, y, size, stone.angle + time * stone.spin)
    }

    const projection = (1 + 4 * dive) / (1 + 1.8 * (1 - approach))
    for (const piece of foreground) {
      const phase = time * 0.21 + piece.sprite
      const x = w * (0.5 + projection * (piece.x + sin(phase) * 0.027)) - panX * 4.8
      const y = h * (0.48 + projection * (piece.y + cos(phase) * 0.036)) - panY * 4.8
      ctx.globalAlpha = weight(x, y)
      rock(look, piece.sprite, x, y, unit * piece.size * projection, phase)
    }
    ctx.globalAlpha = 1
  }

  return { resize, draw, change, finish }
}
