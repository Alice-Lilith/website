import projects from './projects.js'
import { createScene, palettes } from './scene.js'

const hero = document.querySelector('.hero')
const stage = hero.querySelector('.scene')
const controls = hero.querySelector('.controls')
const motion = document.getElementById('motion')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const introDuration = 5.4

if (projects.length) renderProjects()
const themeButton = document.getElementById('theme')
// The theme button cycles through the skies and remembers the choice.
// ?sky=crimson or ?sky=moonlight opens a theme directly.
const themes = ['today', 'crimson', 'moonlight']
const themeNames = { today: 'Original', crimson: 'Crimson', moonlight: 'Moonlight' }
const preview = new URLSearchParams(location.search).get('sky')
const saved = storage('theme')
let theme = themes.includes(preview) ? preview : themes.includes(saved) ? saved : 'today'
showTheme()
const first = await loadImages(theme)
place(first)
const scene = createScene(stage, palettes[theme], first)
let shown = theme

const pointer = { x: 0.5, y: 0.5, strength: 0 }
const target = { x: 0.5, y: 0.5, lastMove: -10 }
const pulse = { x: 0.5, y: 0.5, start: -10 }
let time = reduced.matches ? introDuration : 0
let paused, lastFrame, frameId
let holding = false
let speed = 0
let dive = 0

function draw() {
  const t = Math.min(1, time / introDuration)
  scene.draw(time, t * t * (3 - 2 * t), dive, pointer, pulse)
}

function frame(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000)
  lastFrame = now
  time += dt

  const follow = 1 - Math.exp(-6 * dt)
  pointer.x += (target.x - pointer.x) * follow
  pointer.y += (target.y - pointer.y) * follow
  const active = holding || time - target.lastMove < 2
  pointer.strength += ((active ? 1 : 0) - pointer.strength) * (active ? follow : dt)

  // Short taps send a wave. A sustained press accelerates the camera through it.
  const diving = holding && time - pulse.start > 0.12
  const ease = 1 - Math.exp(-2.8 * dt)
  speed += ((diving ? 1 : 0) - speed) * ease
  dive += (speed - dive) * ease
  if (!diving && dive < 0.0001 && speed < 0.0001) dive = speed = 0
  draw()
  frameId = requestAnimationFrame(frame)
}

function setPaused(value) {
  paused = value
  cancelAnimationFrame(frameId)
  holding = false
  // A still sky shows the arriving theme straight away.
  if (paused) scene.finish()
  controls.classList.toggle('paused', paused)
  motion.title = paused ? 'Play motion' : 'Pause motion'
  motion.setAttribute('aria-label', motion.title)
  if (!paused) {
    lastFrame = document.timeline.currentTime
    frameId = requestAnimationFrame(frame)
  }
}

function move(event) {
  if (paused || !event.isPrimary) return
  const bounds = stage.getBoundingClientRect()
  target.x = (event.clientX - bounds.left) / bounds.width
  target.y = (event.clientY - bounds.top) / bounds.height
  target.lastMove = time
}

function press() {
  holding = true
  pulse.x = target.x
  pulse.y = target.y
  pulse.start = time
}

function release() {
  holding = false
}

hero.addEventListener('pointermove', move)
hero.addEventListener('pointerdown', event => {
  if (paused || !event.isPrimary || event.button !== 0 || event.target.closest('a, .playback')) return
  event.target.setPointerCapture(event.pointerId)
  move(event)
  press()
})
hero.addEventListener('lostpointercapture', release)
window.addEventListener('blur', release)
window.addEventListener('keydown', event => {
  if (paused || event.code !== 'Space' || event.target !== document.body) return
  event.preventDefault()
  if (!event.repeat) press()
})
window.addEventListener('keyup', event => {
  if (event.code === 'Space') release()
})

motion.addEventListener('click', () => setPaused(!paused))
document.getElementById('replay').addEventListener('click', () => {
  time = dive = speed = pointer.strength = 0
  pulse.start = target.lastMove = -10
  setPaused(false)
})
let switching = false
themeButton.addEventListener('click', async () => {
  pickTheme(nextTheme())
  if (switching) return
  switching = true
  stage.setAttribute('aria-busy', 'true')
  // Presses during a load or an arrival pick a newer sky, so keep going until the
  // sky matches the button. If a load fails, the button returns to the sky shown.
  // The current sky keeps moving while the next one loads.
  while (shown !== theme) {
    const name = theme
    themeButton.classList.add('loading')
    const images = await loadImages(name).catch(() => null)
    themeButton.classList.remove('loading')
    if (name !== theme) continue
    if (!images) {
      pickTheme(shown)
      continue
    }
    const bounds = stage.getBoundingClientRect()
    const swatch = themeButton.getBoundingClientRect()
    const from = { x: swatch.left + swatch.width / 2 - bounds.left, y: swatch.top + swatch.height / 2 - bounds.top }
    const instant = paused || reduced.matches
    // Crimson's shockwave also sends a wave through the light and dust.
    if (name === 'crimson' && !instant) Object.assign(pulse, { x: from.x / bounds.width, y: from.y / bounds.height, start: time })
    await scene.change(palettes[name], images, from, instant)
    place(images)
    shown = name
    draw()
  }
  stage.removeAttribute('aria-busy')
  switching = false
})
reduced.addEventListener('change', () => setPaused(reduced.matches))
function resize() {
  scene.resize()
  draw()
}
window.addEventListener('resize', resize)
resize()
controls.hidden = false
setPaused(reduced.matches)

// Decode a theme's images off screen, so a failed or outdated load leaves the sky as it is.
// Each image starts empty: a copy of a loaded image can keep its old picture until the new file
// arrives, and Firefox resolves decode() with that old picture.
async function loadImages(name) {
  const folder = name === 'today' ? 'assets' : `assets/palettes/${name}`
  const images = [...stage.querySelectorAll('img')].map(image => {
    const fresh = new Image()
    fresh.id = image.id
    fresh.alt = ''
    fresh.hidden = image.hidden
    fresh.src = `${folder}/${image.id}.webp`
    return fresh
  })
  await Promise.all(images.map(image => image.decode()))
  return images
}

// The page's images back the sky when WebGL is unavailable.
function place(images) {
  stage.querySelectorAll('img').forEach((image, i) => image.replaceWith(images[i]))
}

function nextTheme() {
  return themes[(themes.indexOf(theme) + 1) % themes.length]
}

function pickTheme(name) {
  theme = name
  storage('theme', name)
  showTheme()
}

function showTheme() {
  document.documentElement.dataset.theme = theme
  themeButton.title = `${themeNames[theme]} theme. Switch to ${themeNames[nextTheme()]}`
  themeButton.setAttribute('aria-label', themeButton.title)
}

function storage(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key)
    localStorage.setItem(key, value)
  } catch {}
}

function renderProjects() {
  const list = document.getElementById('project-list')
  document.getElementById('projects').hidden = false
  document.getElementById('projects-link').hidden = false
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
