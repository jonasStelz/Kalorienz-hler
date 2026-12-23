import { axis, type Point } from '../core/stats'
import { formatNumber, h } from './dom'

const WIDTH = 340
const HEIGHT = 190
const LEFT = 40
const TOP = 18
const BOTTOM = 22

function svg(tag: string, attributes: Record<string, string | number>, text = ''): SVGElement {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value))
  element.textContent = text
  return element
}

/** Column with rounded top and square base. */
function column(x: number, y: number, width: number, bottom: number): string {
  const r = Math.min(4, width / 2, Math.max(0, bottom - y))
  return `M${x} ${bottom}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + width - r}Q${x + width} ${y} ${x + width} ${y + r}V${bottom}Z`
}

/** One series: columns from zero, or a line with its own range (weight). Tap or arrow keys show a value. */
export function chart(points: Point[], options: { kind: 'columns' | 'line'; goal: number | null; format: (value: number) => string; name: string }): HTMLElement {
  const values = points.flatMap((point) => (point.value === null ? [] : [point.value]))
  const all = options.goal === null ? values : [...values, options.goal]
  const ticks = options.kind === 'line' ? axis(Math.min(...all), Math.max(...all)) : axis(0, Math.max(...all, 1))
  const [low, high] = [ticks[0]!, ticks.at(-1)!]
  const plotBottom = HEIGHT - BOTTOM
  const yOf = (value: number) => plotBottom - ((value - low) / (high - low || 1)) * (plotBottom - TOP)
  const slot = (WIDTH - LEFT - 4) / points.length
  const xOf = (index: number) => LEFT + slot * (index + 0.5)

  const root = svg('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'chart', role: 'group', 'aria-label': options.name })
  for (const tick of ticks) {
    root.append(svg('line', { x1: LEFT, x2: WIDTH - 4, y1: yOf(tick), y2: yOf(tick), class: 'grid' }),
      svg('text', { x: LEFT - 6, y: yOf(tick) + 3.5, class: 'tick', 'text-anchor': 'end' }, tick >= 10_000 ? `${formatNumber(tick / 1000, 1)} T` : formatNumber(tick, 1)))
  }
  const step = Math.ceil(points.length / 12)
  points.forEach((point, index) => {
    if (index % step === 0) root.append(svg('text', { x: xOf(index), y: HEIGHT - 6, class: 'tick', 'text-anchor': 'middle' }, point.label))
  })

  const marks = new Map<number, SVGElement>()
  if (options.kind === 'columns') {
    const width = Math.min(24, Math.max(2, slot - 2))
    points.forEach((point, index) => {
      if (point.value === null) return
      const mark = svg('path', { d: column(xOf(index) - width / 2, yOf(point.value), width, plotBottom), class: point.partial ? 'bar partial' : 'bar' })
      marks.set(index, mark)
      root.append(mark)
    })
  } else {
    const known = points.flatMap((point, index) => (point.value === null ? [] : [`${xOf(index)} ${yOf(point.value)}`]))
    root.append(svg('path', { d: `M${known.join('L')}`, class: 'line' }))
    points.forEach((point, index) => {
      if (point.value === null) return
      const mark = svg('circle', { cx: xOf(index), cy: yOf(point.value), r: 4, class: 'dot' })
      marks.set(index, mark)
      root.append(mark)
    })
  }
  if (options.goal !== null) {
    root.append(svg('line', { x1: LEFT, x2: WIDTH - 4, y1: yOf(options.goal), y2: yOf(options.goal), class: 'goal' }),
      svg('text', { x: WIDTH - 4, y: yOf(options.goal) - 5, class: 'goal-text', 'text-anchor': 'end' }, `Ziel ${options.format(options.goal)}`))
  }

  const describe = (point: Point) => `${point.title}: ${point.value === null ? 'nichts eingetragen' : (point.partial ? 'mind. ' : '') + options.format(point.value)}`
  const readout = h('p', { className: 'readout', 'aria-live': 'polite' }, 'Tippe auf einen Wert.')
  const select = (index: number) => {
    readout.textContent = describe(points[index]!)
    for (const [position, mark] of marks) mark.classList.toggle('faded', position !== index)
  }
  points.forEach((point, index) => {
    const area = svg('rect', { x: LEFT + slot * index, y: 0, width: slot, height: HEIGHT, class: 'hit', tabindex: point.value === null ? -1 : 0, role: 'img', 'aria-label': describe(point) })
    area.addEventListener('pointerdown', () => select(index))
    area.addEventListener('pointerenter', (event) => { if ((event as PointerEvent).pointerType === 'mouse') select(index) })
    area.addEventListener('focus', () => select(index))
    root.append(area)
  })
  return h('figure', {}, readout, root)
}
