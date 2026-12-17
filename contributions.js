// Draws Alice's GitHub contribution calendar for the last year over the bottom of the sky.
// The API mirrors the calendar on her GitHub profile. If it fails, the section stays hidden.
const user = 'Alice-Lilith'
const source = `https://github-contributions-api.jogruber.de/v4/${user}?y=last`

const section = document.getElementById('contributions')
const grid = document.getElementById('contribution-grid')
const tip = document.getElementById('contribution-tip')
const live = document.getElementById('contribution-live')
const dayFormat = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

try {
  const response = await fetch(source)
  if (!response.ok) throw new Error(`GitHub contributions responded ${response.status}`)
  render(await response.json())
} catch (error) {
  console.warn(error)
}

function render({ total, contributions: days }) {
  if (!days?.length) return
  const cells = []
  // Each column is a week starting on Sunday, like GitHub's calendar.
  const lead = new Date(`${days[0].date}T00:00Z`).getUTCDay()
  for (let i = 0; i < lead; i++) grid.append(document.createElement('span'))
  for (const [i, day] of days.entries()) {
    const cell = document.createElement('span')
    cell.className = 'day'
    cell.dataset.level = day.level
    cell.style.setProperty('--week', Math.floor((lead + i) / 7))
    cell.dataset.label = describe(day)
    cells.push(cell)
  }
  grid.append(...cells)
  grid.style.setProperty('--weeks', Math.ceil((lead + days.length) / 7))

  const count = total.lastYear ?? days.reduce((sum, day) => sum + day.count, 0)
  document.getElementById('contribution-total').textContent = count.toLocaleString('en')
  grid.setAttribute('aria-label', `Contribution calendar, ${count.toLocaleString('en')} contributions in the last year. Use arrow keys to read each day.`)
  section.hidden = false

  let active = cells.length - 1

  function show(index, announce, touch) {
    const cell = cells[index]
    active = index
    tip.textContent = cell.dataset.label
    tip.hidden = false
    const box = grid.getBoundingClientRect()
    const at = cell.getBoundingClientRect()
    const x = at.left + at.width / 2 - box.left
    // Keep the label inside the grid near its edges. Below the top rows it clears the heading,
    // except under a finger, which would hide it.
    const half = tip.offsetWidth / 2
    const below = !touch && at.top - box.top < box.height / 4
    tip.classList.toggle('below', below)
    tip.style.left = `${Math.min(Math.max(x, half), box.width - half)}px`
    tip.style.top = `${(below ? at.bottom : at.top) - box.top}px`
    grid.querySelector('.active')?.classList.remove('active')
    cell.classList.add('active')
    if (announce) live.textContent = cell.dataset.label
  }

  function hide() {
    tip.hidden = true
    grid.querySelector('.active')?.classList.remove('active')
  }

  // Hovering, tapping or dragging a finger along the squares reads out each day.
  function point(event) {
    const cell = document.elementFromPoint(event.clientX, event.clientY)
    const index = cells.indexOf(cell)
    if (index >= 0 && (index !== active || tip.hidden)) show(index, false, event.pointerType === 'touch')
  }

  grid.addEventListener('pointerdown', event => {
    // Reading a day shouldn't also send a wave through the sky behind it.
    event.stopPropagation()
    point(event)
  })
  grid.addEventListener('pointermove', point)
  grid.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse' && !grid.matches(':focus-visible')) hide()
  })
  document.addEventListener('pointerdown', event => {
    if (!grid.contains(event.target)) hide()
  })
  grid.addEventListener('focus', () => {
    if (grid.matches(':focus-visible')) show(active, true)
  })
  grid.addEventListener('blur', hide)
  grid.addEventListener('keydown', event => {
    const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7, Home: -Infinity, End: Infinity }[event.key]
    if (step === undefined) return
    event.preventDefault()
    const next = active + step
    if (next >= 0 && next < cells.length) show(next, true)
    else if (Math.abs(step) === Infinity) show(step < 0 ? 0 : cells.length - 1, true)
    else show(active, true)
  })
}

function describe({ date, count }) {
  const when = dayFormat.format(new Date(`${date}T00:00Z`))
  if (!count) return `no contributions on ${when}`
  return `${count.toLocaleString('en')} contribution${count === 1 ? '' : 's'} on ${when}`
}
