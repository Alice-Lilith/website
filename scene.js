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

const ice = glow('#cae1ff')
const violet = glow('#e37cff')
const jade = glow('#63ffbc')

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

export function createScene(stage) {
  const plates = stage.querySelector('.plates')
  const skyCanvas = stage.querySelector('#sky')
  const canvas = stage.querySelector('#foreground')
  const ctx = canvas.getContext('2d')
  const fragments = stage.querySelector('#fragments')
  const tile = fragments.naturalWidth / 3
  let sky = createSky(skyCanvas, [...plates.children])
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

  function rock(sprite, x, y, size, rotation) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(rotation)
    ctx.drawImage(fragments, sprite % 3 * tile, Math.floor(sprite / 3) * tile, tile, tile,
      -size / 2, -size / 2, size, size)
    ctx.restore()
  }

  function draw(time, approach, dive, pointer, pulse) {
    const lookX = (pointer.x - 0.5) * pointer.strength
    const lookY = (pointer.y - 0.5) * pointer.strength
    const panX = w * (0.061 * lookX + 0.009 * sin(0.35 * time))
    const panY = h * (0.066 * lookY + 0.01 * cos(0.42 * time))
    const roll = 0.04 * sin(time * 0.22) - 0.1 * lookX - 0.14 * (1 - approach) - 0.16 * dive
    const angle = portrait * 0.33 + roll
    const zoom = (0.57 + 0.46 * approach + 0.041 * sin(time * 0.32)) * (1 + 1.22 * dive)
    if (sky) {
      sky.draw(panX / diagonal, panY / diagonal, zoom, angle, pointer, pulse, time, dive)
    } else {
      plates.style.setProperty('--wide', 1 - approach)
      plates.style.transform = `translate(-50%, -50%) translate(${-panX}px, ${-panY}px) rotate(${-angle}rad) scale(${zoom})`
    }

    ctx.clearRect(0, 0, w, h)
    const count = Math.min(stars.length, Math.ceil(148 + w * h / 4100))
    for (let i = 0; i < count; i++) {
      const star = stars[i]
      const z = star.depth
      const distance = 0.92 + z * (zoom - 0.6) * 0.53
      const x = w * (0.5 + star.x * distance) - z * panX * 1.7 + 7 * sin(star.phase + time * 0.19)
      const y = h * (0.48 + star.y * distance) - z * panY * 1.7 + 7 * cos(star.phase + time * 0.23)
      const size = star.size * (4.6 + 4.4 * z) * (0.74 + 0.18 * zoom)
      const sprite = star.size < 1.6 ? ice : star.x < 0 ? violet : jade
      ctx.globalAlpha = 0.46 + 0.33 * sin(star.phase + time * (0.6 + z))
      ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size)
    }

    // Progressively larger, nearer fragments overtake the camera. Fade at the
    // two ends of the path so each one can start again at the seam.
    const age = time - pulse.start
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
      ctx.globalAlpha = Math.min(1, z * 8, (1 - z) * 7) * (0.73 + z * 0.27) * (1 - dive * 0.8)
      rock(stone.sprite, x, y, size, stone.angle + time * stone.spin)
    }

    ctx.globalAlpha = 1
    const projection = (1 + 4 * dive) / (1 + 1.8 * (1 - approach))
    for (const piece of foreground) {
      const phase = time * 0.21 + piece.sprite
      const x = w * (0.5 + projection * (piece.x + sin(phase) * 0.027)) - panX * 4.8
      const y = h * (0.48 + projection * (piece.y + cos(phase) * 0.036)) - panY * 4.8
      rock(piece.sprite, x, y, unit * piece.size * projection, phase)
    }
  }

  return { resize, draw }
}
