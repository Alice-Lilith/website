import projects from './projects.js'
import { vertexSource, fragmentSource } from './shader.js'

const INTRO_MS = 4200
const STILL_TIME = 37 // the nebula frame shown when motion is reduced

const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)')
let reduced = reducedQuery.matches

const wordmarkEl = document.querySelector('.wordmark a')
const cueEl = document.querySelector('.scroll-cue')
const nebulaCanvas = document.getElementById('nebula')
const debrisCanvas = document.getElementById('debris')

renderProjects()

const nebula = createNebula(nebulaCanvas)
const debris = createDebris(debrisCanvas)

// Pointer state. Positions are normalized to -1..1 with +y up.
const pointer = { x: 0, y: 0, tx: 0, ty: 0, px: innerWidth / 2, py: innerHeight / 2, swirl: 0, lastInput: -1e9 }
const pulse = { x: 0, y: 0, start: -1e9 }

function onPointer(clientX, clientY, isTouch) {
  const nx = (clientX / innerWidth) * 2 - 1
  const ny = -((clientY / innerHeight) * 2 - 1)
  const moved = Math.hypot(clientX - pointer.px, clientY - pointer.py)
  pointer.tx = nx
  pointer.ty = ny
  pointer.px = clientX
  pointer.py = clientY
  pointer.swirl = Math.min(1, pointer.swirl + moved / (isTouch ? 120 : 260))
  pointer.lastInput = performance.now()
}

function onTap(clientX, clientY) {
  if (reduced) return
  pulse.x = clientX
  pulse.y = clientY
  pulse.start = performance.now()
  debris.shock(clientX, clientY)
}

addEventListener('pointermove', (e) => onPointer(e.clientX, e.clientY, e.pointerType === 'touch'), { passive: true })
addEventListener('touchmove', (e) => onPointer(e.touches[0].clientX, e.touches[0].clientY, true), { passive: true })
addEventListener('touchstart', (e) => onPointer(e.touches[0].clientX, e.touches[0].clientY, true), { passive: true })
addEventListener('pointerdown', (e) => {
  if (e.target.closest('a, button')) return
  onTap(e.clientX, e.clientY)
})

let startTime = performance.now()
let last = startTime
let prevIntro = 0
let prevScroll = 0
let dirty = true

function setReduced(value) {
  reduced = value
  dirty = true
  pointer.tx = pointer.ty = pointer.x = pointer.y = 0
  pointer.swirl = 0
  startTime = performance.now() - INTRO_MS
}
reducedQuery.addEventListener('change', (e) => setReduced(e.matches))
addEventListener('resize', () => {
  nebula.resize()
  debris.resize()
  dirty = true
})
addEventListener('scroll', () => { dirty = true }, { passive: true })

requestAnimationFrame(frame)

function frame(now) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now

  const scroll = clamp(scrollY / innerHeight, 0, 1.5)

  if (reduced) {
    // Still scene: redraw only when the layout or scroll position changes.
    if (!dirty) return
    dirty = false
    updateOverlay({ wordmark: 1, cue: 1 - scroll * 3 })
    nebula.draw({ time: STILL_TIME, pointer: [0, 0], touch: [0, 0, 0], zoom: 1, pulse: [0, 0, 99], dim: Math.min(scroll, 1), fade: 1 })
    debris.update(0, { speed: 0, px: 0, py: 0 })
    debris.draw()
    return
  }

  const elapsed = now - startTime
  const intro = easeInOutCubic(clamp((elapsed - 250) / INTRO_MS, 0, 1))
  const t = elapsed / 1000

  // Without input for a while, the view drifts on its own so the scene keeps breathing.
  const idle = now - pointer.lastInput > 3500
  const tx = idle ? Math.sin(t * 0.13) * 0.35 : pointer.tx
  const ty = idle ? Math.cos(t * 0.11) * 0.25 : pointer.ty
  const k = 1 - Math.exp(-dt * (idle ? 0.8 : 3.2))
  pointer.x += (tx - pointer.x) * k
  pointer.y += (ty - pointer.y) * k
  pointer.swirl = Math.max(0, pointer.swirl - dt * 0.9)

  // The camera dollies in during the intro and keeps flying forward as you scroll.
  const introVelocity = (intro - prevIntro) / Math.max(dt, 1e-3)
  const scrollVelocity = (scroll - prevScroll) / Math.max(dt, 1e-3)
  prevIntro = intro
  prevScroll = scroll
  const breathe = 1 + 0.035 * Math.sin(t * 0.25)
  const zoom = lerp(0.5, 1, intro) * breathe * (1 + scroll * 0.9)

  updateOverlay({
    wordmark: smoothstep(0.7, 1, intro),
    cue: smoothstep(0.85, 1, intro) * (1 - scroll * 3),
  })

  const mn = Math.min(innerWidth, innerHeight)
  const toScene = (x, y) => [(x - innerWidth / 2) / mn, -(y - innerHeight / 2) / mn]
  const pulseAge = (now - pulse.start) / 1000
  const mouseSwirl = idle ? 0 : 0.25

  nebula.draw({
    time: t + 20,
    pointer: [pointer.x, pointer.y],
    touch: [...toScene(pointer.px, pointer.py), Math.min(1, pointer.swirl + mouseSwirl)],
    zoom,
    pulse: [...toScene(pulse.x, pulse.y), pulseAge],
    dim: Math.min(scroll, 1),
    fade: smoothstep(0, 1400, elapsed),
  })

  debris.update(dt, {
    speed: 0.12 + introVelocity * 2.4 + Math.max(0, scrollVelocity) * 3,
    px: pointer.x,
    py: pointer.y,
  })
  debris.draw(smoothstep(0, 1200, elapsed) * (1 - smoothstep(0.6, 1.2, scroll) * 0.7))
}

function updateOverlay({ wordmark, cue }) {
  wordmarkEl.style.setProperty('--wordmark-opacity', wordmark.toFixed(3))
  cueEl.style.setProperty('--cue-opacity', clamp(cue, 0, 1).toFixed(3))
}

function createNebula(canvas) {
  const gl = canvas.getContext('webgl', { antialias: false, depth: false, alpha: false, powerPreference: 'high-performance' })
  if (!gl) {
    canvas.remove()
    return { draw() {}, resize() {} }
  }

  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader))
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  gl.useProgram(program)

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const aPos = gl.getAttribLocation(program, 'aPos')
  gl.enableVertexAttribArray(aPos)
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

  const u = {}
  for (const name of ['uRes', 'uTime', 'uPointer', 'uTouch', 'uZoom', 'uPulse', 'uDim', 'uFade']) {
    u[name] = gl.getUniformLocation(program, name)
  }

  // The clouds are soft, so render below screen resolution and lower the
  // pixel budget further when frames run slow.
  const coarse = matchMedia('(pointer: coarse)').matches
  let budget = coarse ? 420_000 : 720_000
  let slowFrames = 0
  let lastDraw = 0

  function resize() {
    const w = innerWidth
    const h = innerHeight
    const scale = Math.min(devicePixelRatio || 1, Math.sqrt(budget / (w * h)))
    canvas.width = Math.max(1, Math.round(w * scale))
    canvas.height = Math.max(1, Math.round(h * scale))
    gl.viewport(0, 0, canvas.width, canvas.height)
  }
  resize()

  function draw({ time, pointer, touch, zoom, pulse, dim, fade }) {
    const now = performance.now()
    if (lastDraw && now - lastDraw > 24 && now - lastDraw < 1000) slowFrames++
    else slowFrames = Math.max(0, slowFrames - 1)
    lastDraw = now
    if (slowFrames > 30 && budget > 120_000) {
      budget *= 0.7
      slowFrames = 0
      resize()
    }

    gl.uniform2f(u.uRes, canvas.width, canvas.height)
    gl.uniform1f(u.uTime, time)
    gl.uniform2f(u.uPointer, pointer[0], pointer[1])
    gl.uniform3f(u.uTouch, touch[0], touch[1], touch[2])
    gl.uniform1f(u.uZoom, zoom)
    gl.uniform3f(u.uPulse, pulse[0], pulse[1], pulse[2])
    gl.uniform1f(u.uDim, dim)
    gl.uniform1f(u.uFade, fade)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  return { draw, resize }
}

// Rocks and glowing motes in 3D, flying toward the camera.
function createDebris(canvas) {
  const ctx = canvas.getContext('2d')
  const NEAR = 0.3
  const FAR = 9
  let w = 0
  let h = 0
  let dpr = 1
  let focal = 1
  let items = []

  const moteColors = ['255,110,200', '120,255,170', '150,170,255', '190,140,255']
  const sprites = moteColors.map((rgb) => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, `rgba(${rgb},1)`)
    grad.addColorStop(0.2, `rgba(${rgb},0.55)`)
    grad.addColorStop(1, `rgba(${rgb},0)`)
    g.fillStyle = grad
    g.fillRect(0, 0, 64, 64)
    return c
  })

  function spawn(item, anywhere) {
    item.z = anywhere ? NEAR + Math.random() * (FAR - NEAR) : FAR - Math.random() * 1.5
    // Spawn inside a cone a bit wider than the view, so rocks fill any aspect ratio.
    // Half of them cluster around the core, the rest fill the view.
    const spread = Math.random() < 0.5 ? 0.4 : 1.25
    item.x = (Math.random() * 2 - 1) * (w / 2 / focal) * item.z * spread
    item.y = (Math.random() * 2 - 1) * (h / 2 / focal) * item.z * spread
    item.vx = 0
    item.vy = 0
    return item
  }

  function makeRock() {
    const n = 6 + Math.floor(Math.random() * 4)
    const shape = []
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.5
      const r = 0.6 + Math.random() * 0.4
      shape.push([Math.cos(a) * r, Math.sin(a) * r])
    }
    return spawn({
      kind: 'rock',
      shape,
      size: 0.012 + Math.pow(Math.random(), 3) * 0.05,
      rot: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.8,
      drift: 0.6 + Math.random() * 0.8,
    }, true)
  }

  function makeMote() {
    return spawn({
      kind: 'mote',
      sprite: sprites[Math.floor(Math.random() * sprites.length)],
      size: 0.006 + Math.random() * 0.01,
      phase: Math.random() * 10,
      drift: 0.8 + Math.random() * 0.6,
    }, true)
  }

  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2)
    w = innerWidth
    h = innerHeight
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    focal = 0.55 * Math.max(w, h)
    const area = (w * h) / (1440 * 900)
    const rocks = Math.round(clamp(170 * area, 80, 200))
    const motes = Math.round(rocks * 0.35)
    items = []
    for (let i = 0; i < rocks; i++) items.push(makeRock())
    for (let i = 0; i < motes; i++) items.push(makeMote())
  }
  resize()

  let camX = 0
  let camY = 0
  let clock = 0

  function project(item) {
    const s = focal / item.z
    return [w / 2 + (item.x - camX) * s, h / 2 - (item.y - camY) * s, s]
  }

  function update(dt, { speed, px, py }) {
    clock += dt
    camX = px * 0.35
    camY = py * 0.25
    const damp = Math.exp(-dt * 1.6)
    for (const item of items) {
      item.z -= speed * item.drift * dt
      item.x += item.vx * dt
      item.y += item.vy * dt
      item.vx *= damp
      item.vy *= damp
      if (item.rot !== undefined) item.rot += item.spin * dt
      if (item.z < NEAR) spawn(item, false)
    }
  }

  function shock(sx, sy) {
    for (const item of items) {
      const [x, y, s] = project(item)
      const dx = x - sx
      const dy = y - sy
      const d = Math.hypot(dx, dy) + 1
      const force = Math.min(1, 220 / d) * 1.6 / Math.max(item.z, 0.6)
      item.vx += (dx / d) * force
      item.vy -= (dy / d) * force
    }
  }

  function draw(alpha = 1) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    if (alpha <= 0) return
    items.sort((a, b) => b.z - a.z)
    const lightX = w / 2
    const lightY = h / 2
    for (const item of items) {
      const [x, y, s] = project(item)
      const r = item.size * s
      if (x < -r * 2 || x > w + r * 2 || y < -r * 2 || y > h + r * 2) continue
      // Fade in far away, fade out as the object rushes past the camera.
      const depthFade = smoothstep(FAR, FAR - 2, item.z) * smoothstep(NEAR + 0.2, 1.5, item.z)
      const a = depthFade * alpha
      if (a <= 0.01) continue

      if (item.kind === 'mote') {
        const twinkle = 0.6 + 0.4 * Math.sin(clock * 2 + item.phase)
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = a * twinkle * 0.8
        const size = Math.max(3, r * 6)
        ctx.drawImage(item.sprite, x - size / 2, y - size / 2, size, size)
        ctx.globalCompositeOperation = 'source-over'
        continue
      }

      // Rocks are dark silhouettes with a rim lit from the nebula core.
      const fog = item.z / FAR
      const shade = `rgb(${Math.round(6 + fog * 40)},${Math.round(7 + fog * 38)},${Math.round(22 + fog * 80)})`
      ctx.globalAlpha = a
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(item.rot)
      ctx.scale(r, r)
      ctx.beginPath()
      item.shape.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
      ctx.closePath()
      if (r > 5) {
        const ang = Math.atan2(lightY - y, lightX - x) - item.rot
        ctx.fillStyle = `rgba(150,160,255,${0.55 - fog * 0.3})`
        ctx.fill()
        ctx.clip()
        ctx.translate(-Math.cos(ang) * 0.16, -Math.sin(ang) * 0.16)
        ctx.beginPath()
        item.shape.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
        ctx.closePath()
      }
      ctx.fillStyle = shade
      ctx.fill()
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  return { resize, update, draw, shock }
}

function renderProjects() {
  const list = document.getElementById('project-list')
  document.getElementById('project-empty').hidden = projects.length > 0
  for (const project of projects) {
    const li = document.createElement('li')
    const card = document.createElement(project.url ? 'a' : 'div')
    card.className = 'project-card'
    if (project.url) card.href = project.url
    const title = document.createElement('h3')
    title.textContent = project.title
    card.append(title)
    if (project.description) {
      const p = document.createElement('p')
      p.textContent = project.description
      card.append(p)
    }
    if (project.tags?.length) {
      const tags = document.createElement('ul')
      tags.className = 'project-tags'
      for (const tag of project.tags) {
        const t = document.createElement('li')
        t.textContent = tag
        tags.append(t)
      }
      card.append(tags)
    }
    li.append(card)
    list.append(li)
  }
}

function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)) }
function lerp(a, b, t) { return a + (b - a) * t }
function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2 }
