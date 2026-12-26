import { addDays, dayTitle, fromDay, type Day } from '../core/dates'
import { daysInGoal, runs, smoothPath, streak, type CurvePoint } from '../core/status'
import { choice, formatNumber, h } from './dom'
import { icon, svg, type IconName } from './icons'
import { wantsMotion } from './motion'
import { openStats } from './statsView'

const WIDTH = 340
const HEIGHT = 132
const TOP = 14
const BOTTOM = 24
const SIDE = 8

const RANGES = { '7': '7 Tage', '30': '30 Tage' }
type Range = keyof typeof RANGES
let range: Range = '7'
let drawn = ''
const openCurve = () => openStats('kcal', range === '7' ? 'week' : 'month')

/** Calories per day as a curve. Drag to read a day, tap to open the evaluation. */
function curve(points: CurvePoint[], today: Day, readout: HTMLElement): SVGElement {
  const top = Math.max(1, ...points.flatMap((point) => [point.kcal ?? 0, point.goal ?? 0])) * 1.08
  const x = (index: number) => SIDE + (index / (points.length - 1)) * (WIDTH - 2 * SIDE)
  const y = (value: number) => HEIGHT - BOTTOM - (value / top) * (HEIGHT - BOTTOM - TOP)
  const base = HEIGHT - BOTTOM
  const root = svg('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'curve', role: 'img', 'aria-label': `Kalorienkurve, letzte ${points.length} Tage` },
    svg('defs', {}, svg('linearGradient', { id: 'curve-fill', x1: 0, y1: 0, x2: 0, y2: 1 }, svg('stop', { offset: 0, class: 'fill-top' }), svg('stop', { offset: 1, class: 'fill-end' }))))

  if (points.some((point) => point.goal !== null)) {
    const line = points.map((point, index) => [x(index), y(point.goal ?? 0)] as [number, number])
    root.append(svg('path', { d: `M${line.map((point) => point.join(' ')).join('L')}`, class: 'goal' }),
      svg('text', { x: SIDE, y: line[0]![1] - 5, class: 'goal-text' }, `Ziel ${formatNumber(points[0]!.goal ?? 0, 0)}`))
  }
  // Without the running day, whose value still grows, the solid line shows only finished days.
  const finished = points.map((point) => (point.day === today ? null : point.kcal))
  for (const [first, last] of runs(finished)) {
    const line = points.slice(first, last + 1).map((point, index) => [x(first + index), y(point.kcal!)] as [number, number])
    if (first === last) { root.append(svg('circle', { cx: line[0]![0], cy: line[0]![1], r: 3, class: 'dot' })); continue }
    const path = smoothPath(line)
    root.append(svg('path', { d: `${path}L${x(last)} ${base}L${x(first)} ${base}Z`, class: 'area' }), svg('path', { d: path, class: 'line', pathLength: 1 }))
  }
  const now = points.at(-1)!
  if (now.kcal !== null) {
    const before = points.at(-2)
    if (before && before.kcal !== null) root.append(svg('path', { d: `M${x(points.length - 2)} ${y(before.kcal)}L${x(points.length - 1)} ${y(now.kcal)}`, class: 'line open' }))
    root.append(svg('circle', { cx: x(points.length - 1), cy: y(now.kcal), r: 5, class: 'now' }))
  }
  const step = points.length > 10 ? 7 : 1
  points.forEach((point, index) => {
    if ((points.length - 1 - index) % step !== 0) return
    const text = point.day === today ? 'Heute' : fromDay(point.day).toLocaleDateString('de-DE', step === 1 ? { weekday: 'short' } : { day: 'numeric', month: 'numeric' })
    root.append(svg('text', { x: x(index), y: HEIGHT - 6, 'text-anchor': index === points.length - 1 ? 'end' : index === 0 ? 'start' : 'middle' }, text))
  })

  const marker = svg('g', { class: 'marker', visibility: 'hidden' }, svg('line', { y1: TOP - 6, y2: base }), svg('circle', { r: 5 }))
  root.append(marker)
  const select = (event: PointerEvent) => {
    const box = root.getBoundingClientRect()
    const index = Math.min(points.length - 1, Math.max(0, Math.round((((event.clientX - box.left) / box.width) * WIDTH - SIDE) / ((WIDTH - 2 * SIDE) / (points.length - 1)))))
    const point = points[index]!
    marker.setAttribute('visibility', 'visible')
    marker.setAttribute('transform', `translate(${x(index)} 0)`)
    marker.lastElementChild!.setAttribute('cy', String(y(point.kcal ?? 0)))
    marker.lastElementChild!.setAttribute('visibility', point.kcal === null ? 'hidden' : 'inherit')
    readout.replaceChildren(`${dayTitle(point.day)}: `, h('strong', {}, point.kcal === null ? 'nichts eingetragen' : `${point.partial ? 'mind. ' : ''}${formatNumber(point.kcal, 0)} kcal`), point.goal !== null && point.kcal !== null ? ` von ${formatNumber(point.goal, 0)}` : '')
  }
  let startX: number | null = null
  let dragged = false
  root.addEventListener('pointerdown', (event) => { startX = (event as PointerEvent).clientX; dragged = false })
  root.addEventListener('pointermove', (event) => {
    const { clientX, pointerType } = event as PointerEvent
    if (startX !== null && Math.abs(clientX - startX) > 6) dragged = true
    if (dragged || pointerType === 'mouse') select(event as PointerEvent)
  })
  root.addEventListener('click', () => { if (!dragged) openCurve() })
  return root
}

export interface StatusData {
  today: Day
  /** The last 30 days, today last. */
  points: CurvePoint[]
  recorded: Set<Day>
  /** Weights of the last 30 days, oldest first. */
  weights: { kg: number }[]
}

/** How the person is doing: curve, series, days in the goal and weight. */
export function statusCard({ today, points, recorded, weights }: StatusData): HTMLElement {
  const series = streak(recorded, today)
  const week = daysInGoal(points.slice(-7), today)
  const change = weights.length > 1 ? Math.round((weights.at(-1)!.kg - weights[0]!.kg) * 10) / 10 : null

  const title = series >= 2 ? `${series} Tage in Folge dabei` : recorded.has(today) ? 'Guter Anfang für heute' : recorded.size === 0 ? 'Bereit für den ersten Tag' : 'Heute wieder einsteigen'

  const readout = h('span', { className: 'readout', 'aria-live': 'polite' })
  const stage = h('div', { className: 'curve-stage' })
  const draw = () => {
    const part = points.slice(-Number(range))
    const known = part.filter((point) => point.kcal !== null && point.day !== today)
    readout.replaceChildren(...(known.length === 0 ? ['Deine Kalorienkurve'] : [known.some((point) => point.partial) ? 'Schnitt mind. ' : 'Schnitt ', h('strong', {}, `${formatNumber(known.reduce((sum, point) => sum + point.kcal!, 0) / known.length, 0)} kcal`), ' pro Tag']))
    // Drawn once per state, not again on every refresh.
    const state = range + today + JSON.stringify(part)
    stage.classList.toggle('draw', wantsMotion() && state !== drawn)
    drawn = state
    stage.replaceChildren(curve(part, today, readout))
  }
  draw()

  const fact = (name: IconName, value: string, label: string, onclick: () => void) => h('button', { type: 'button', onclick }, icon(name), h('strong', {}, value), h('span', {}, label))
  return h('section', { className: 'card status' },
    h('div', { className: 'status-head' }, h('h2', {}, title),
      choice('Zeitraum der Kurve', Object.entries(RANGES) as [Range, string][], range, (value) => { range = value; draw() })),
    h('button', { type: 'button', className: 'link readout-row', onclick: openCurve }, readout, icon('next')), stage,
    h('div', { className: 'facts' },
      fact('flame', String(series), series === 1 ? 'Tag Serie' : 'Tage Serie', () => openStats('kcal', 'month')),
      fact('target', week.of === 0 ? '–' : `${week.met}/${week.of}`, 'Tage im Ziel', () => openStats('kcal', 'week')),
      fact('scale', change === null ? '–' : `${change > 0 ? '+' : change < 0 ? '−' : ''}${formatNumber(Math.abs(change), 1)} kg`, 'in 30 Tagen', () => openStats('weight', 'month'))))
}

export const statusStart = (today: Day): Day => addDays(today, -29)
