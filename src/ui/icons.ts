import { SPORT_LINES } from './sportIcons'

const NS = 'http://www.w3.org/2000/svg'

/** Line icons on a 24 px grid, drawn for this app. */
const LINES = {
  diary: 'M6 3.5h12a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 19V5A1.5 1.5 0 0 1 6 3.5zM8.5 8.5h7M8.5 12h7M8.5 15.5h4',
  clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2',
  forecast: 'M4 6l5.5 5.5 3.5-3.5L20 15M20 10v5h-5M4 20h16',
  chart: 'M5 20v-7M12 20V4M19 20v-10',
  menu: 'M4.5 7h15M4.5 12h15M4.5 17h15',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M18 6L6 18',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20',
  barcode: 'M3.5 8V5.5a2 2 0 0 1 2-2H8M16 3.5h2.5a2 2 0 0 1 2 2V8M20.5 16v2.5a2 2 0 0 1-2 2H16M8 20.5H5.5a2 2 0 0 1-2-2V16M7.5 8v8M10.5 8v8M13.5 8v8M16.5 8v8',
  camera: 'M4.5 7.5h3l1.5-2.5h6l1.5 2.5h3A1.5 1.5 0 0 1 21 9v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18V9a1.5 1.5 0 0 1 1.5-1.5zM12 9.7a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2z',
  drop: 'M12 3.5c3.5 4 6 7 6 10.3a6 6 0 0 1-12 0C6 10.5 8.5 7.5 12 3.5z',
  coffee: 'M5 9h11v5.5a4.5 4.5 0 0 1-4.5 4.5h-2A4.5 4.5 0 0 1 5 14.5zM16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8.5 6c0-1 1-1 1-2.2M12 6c0-1 1-1 1-2.2',
  espresso: 'M7 12h8v3a3.5 3.5 0 0 1-3.5 3.5h-1A3.5 3.5 0 0 1 7 15zM15 13h1a1.7 1.7 0 0 1 0 3.4h-1.2M5.5 20.5h12M11 9c0-1 1-1 1-2.2',
  cappuccino: 'M4 10.5h13V14a5.5 5.5 0 0 1-5.5 5.5h-2A5.5 5.5 0 0 1 4 14zM17 12h1.2a2.4 2.4 0 0 1 0 4.8h-1.8M5 10.5c-.8-3 2-4 3.2-3 .8-2 4-2 4.8 0 1.6-1 4 .2 3 3',
  scale: 'M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4zM8 10.5a5.5 5.5 0 0 1 8 0l-2.5 2.5h-3zM12 10.5l1-2',
  steps: 'M8 4c1.7 0 2.5 1.8 2.5 4S10 12 9.5 13h-3C6 12 5.5 10.5 5.5 8S6.3 4 8 4zM6.7 15.5h2.8c0 1.5-.4 2.5-1.4 2.5s-1.4-1-1.4-2.5zM16 6c1.7 0 2.5 1.5 2.5 4s-.5 4-1 5h-3c-.5-1-1-2.8-1-5S14.3 6 16 6zM14.5 17.5h2.8c0 1.5-.4 2.5-1.4 2.5s-1.4-1-1.4-2.5z',
  flame: 'M12 3.5c.5 3 5.5 5 5.5 10a5.5 5.5 0 0 1-11 0c0-2 1-3.5 2-4.5.3 1.5 1 2 1.8 2.3C10 8.5 10.5 5.5 12 3.5z',
  target: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 11.9v.2',
  pot: 'M5 10h14v6.5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM2.5 12H5M19 12h2.5M9 7c0-1.5 1-1.5 1-3M14 7c0-1.5 1-1.5 1-3',
  apple: 'M12 8c-1.5-1.2-6.5-1.5-6.5 4.5 0 4 2.5 7.5 4.5 7.5 1 0 1.2-.5 2-.5s1 .5 2 .5c2 0 4.5-3.5 4.5-7.5 0-6-5-5.7-6.5-4.5zM12 8c0-2 .8-3.8 3-4.5',
  save: 'M12 4v10M8 10.5l4 4 4-4M4.5 16v2.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V16',
  pulse: 'M3 12h4l2.5-6 4.5 12 2.5-6H21',
  info: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 11v5M12 7.9v.2',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1',
  star: 'M12 4l2.5 5.1 5.6.8-4 4 .9 5.6-5-2.6-5 2.6.9-5.6-4-4 5.6-.8z',
  trash: 'M5 7h14M10 7V4.5h4V7M7 7l.8 12a1.5 1.5 0 0 0 1.5 1.5h5.4a1.5 1.5 0 0 0 1.5-1.5L17 7M10.5 11v5.5M13.5 11v5.5',
  reload: 'M19.5 12a7.5 7.5 0 1 1-2.3-5.4M19.5 3.5v4h-4',
  undo: 'M8.5 5L4.5 9l4 4M4.5 9h9a5.5 5.5 0 0 1 0 11H9',
  keypad: 'M6 5.5v.1M12 5.5v.1M18 5.5v.1M6 12v.1M12 12v.1M18 12v.1M6 18.5v.1M12 18.5v.1M18 18.5v.1',
  image: 'M5 4.5h14A1.5 1.5 0 0 1 20.5 6v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V6A1.5 1.5 0 0 1 5 4.5zM4 17l5-5 4 4 2.5-2.5L20 18M15.5 8.5v.1',
  bulb: 'M9 17.5h6M10 20.5h4M12 3.5a6 6 0 0 0-3.5 10.8c.6.5 1 1.2 1 2V17h5v-.7c0-.8.4-1.5 1-2A6 6 0 0 0 12 3.5z',
  paste: 'M9 5H6.5A1.5 1.5 0 0 0 5 6.5v12A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-12A1.5 1.5 0 0 0 17.5 5H15M9 3.5h6v3H9zM12 10v6M9.5 13.5L12 16l2.5-2.5',
  speech: 'M5.5 4.5h13A1.5 1.5 0 0 1 20 6v9a1.5 1.5 0 0 1-1.5 1.5H12L7.5 20v-3.5h-2A1.5 1.5 0 0 1 4 15V6a1.5 1.5 0 0 1 1.5-1.5zM8 8.7h8M8 12.3h5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  swap: 'M7 4.5L3.5 8 7 11.5M3.5 8H18M17 12.5l3.5 3.5-3.5 3.5M20.5 16H6',
  up: 'M12 19V5M6 11l6-6 6 6',
  trophy: 'M8 4.5h8v5a4 4 0 0 1-8 0zM8 6H4.5v1.5A3 3 0 0 0 8 10.4M16 6h3.5v1.5a3 3 0 0 1-3.5 2.9M12 13.5V17M8.5 19.5h7M10 17h4v2.5h-4z',
  play: 'M8 5.5v13l10.5-6.5z',
  plan: 'M5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-12A1.5 1.5 0 0 1 5.5 5zM4 9.5h16M8 3v3.5M16 3v3.5M8.5 14.5l2.5 2.5 4.5-4.5',
  dumbbell: SPORT_LINES['strength']!,
  grip: 'M9 6v.1M15 6v.1M9 12v.1M15 12v.1M9 18v.1M15 18v.1',
  friends: 'M9 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM3 19.5c0-3.3 2.5-5.5 6-5.5s6 2.2 6 5.5M15.5 5a3.5 3.5 0 0 1 0 6.3M17.5 14.4c2.1.7 3.5 2.5 3.5 5.1',
  send: 'M12 15V4M8 8l4-4 4 4M6 11.5v7A1.5 1.5 0 0 0 7.5 20h9a1.5 1.5 0 0 0 1.5-1.5v-7',
  pencil: 'M4.5 19.5l1-4L16 5l3 3L8.5 18.5zM14 7l3 3',
} as const
export type IconName = keyof typeof LINES

export function svg(tag: string, attributes: Record<string, string | number>, ...children: (SVGElement | string)[]): SVGElement {
  const element = document.createElementNS(NS, tag)
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value))
  element.append(...children)
  return element
}

export const icon = (name: IconName) => svg('svg', { viewBox: '0 0 24 24', class: `icon icon-${name}`, 'aria-hidden': 'true' }, svg('path', { d: LINES[name] }))

/** Picture of a sport. Own sports get a flame. */
export const sportIcon = (id?: string | null) => svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, svg('path', { d: SPORT_LINES[id ?? ''] ?? LINES.flame }))

/** A figure with the trained part filled. */
const BODY = {
  shoulders: 'M7.4 8.2h9.2v2.2H7.4z', chest: 'M8.8 9h6.4v3.2H8.8z', back: 'M8.8 9h6.4v5.6H8.8z', core: 'M9 12.4h6v3.4H9z',
  arms: 'M5.4 9.2h2.4v7H5.4zM16.2 9.2h2.4v7h-2.4z', legs: 'M8.9 16h2.8v6.2H8.9zM12.3 16h2.8v6.2h-2.8z',
} as const
export const bodyIcon = (group: keyof typeof BODY) => svg('svg', { viewBox: '0 0 24 24', class: 'icon body', 'aria-hidden': 'true' },
  svg('path', { class: 'figure', d: 'M12 1.8a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8zM7.5 8h9A2.1 2.1 0 0 1 18.6 10v6.2h-2.4v-5h-1v11h-2.7v-6h-1v6H8.8v-11h-1v5H5.4V10A2.1 2.1 0 0 1 7.5 8z' }),
  svg('path', { class: 'part', d: BODY[group] }))

/** Small coloured pictures, one per meal. Colours are fixed so they look the same in both themes. */
const PICTURES = {
  breakfast: [['#f6c453', 'M20 10a10 10 0 0 1 10 10H10a10 10 0 0 1 10-10z'], ['#e58f2a', 'M19 3h2v4h-2zM7.3 8.7l1.4-1.4 2.8 2.8-1.4 1.4zM31.3 7.3l1.4 1.4-2.8 2.8-1.4-1.4z'], ['#ffffff', 'M8 21h21v5a8 8 0 0 1-8 8h-5a8 8 0 0 1-8-8z'], ['#c9d6cc', 'M29 23h1.5a4 4 0 0 1 0 8H28v-2.5h2.5a1.5 1.5 0 0 0 0-3H29zM8 21h21v2.5H8z']],
  lunch: [['#5fae57', 'M10 18c-1-6 4-9 7-6 1-5 8-5 9 0 4-2 7 2 5 6z'], ['#e4573d', 'M13 12.5a4 4 0 1 1 0 7 4 4 0 0 1 0-7z'], ['#f6c453', 'M24 13a3.5 3.5 0 1 1 0 6z'], ['#ffffff', 'M5 18h30a15 13 0 0 1-9 14.5H14A15 13 0 0 1 5 18z'], ['#c9d6cc', 'M5 18h30l-.2 2.5H5.2z']],
  dinner: [['#ffffff', 'M20 6a14 14 0 1 0 0 28 14 14 0 0 0 0-28z'], ['#c9d6cc', 'M20 9.5a10.5 10.5 0 1 0 0 21 10.5 10.5 0 0 0 0-21zm0 1.5a9 9 0 1 1 0 18 9 9 0 0 1 0-18z'], ['#ee8a6a', 'M13 20c1-5 8-7 12-3 2 2 1 5-2 5-4 0-6 3-8 2-1.5-.7-2.3-2-2-4z'], ['#5fae57', 'M20 27c0-3 4-4 6.5-3-.5 3-3.5 5-6.5 3z']],
  snack: [['#e4573d', 'M20 13c-3-2.5-12-2.5-12 8 0 7 4.5 13 8 13 1.8 0 2.2-1 4-1s2.2 1 4 1c3.5 0 8-6 8-13 0-10.5-9-10.5-12-8z'], ['#f08a72', 'M12 20c0-3 1.5-5 4-5-1.5 1.5-2.3 3-2.3 5.5z'], ['#5fae57', 'M20 11c0-4 3-6.5 7.5-6.5C27.5 9 24.5 11 20 11z']],
} as const
export const mealPicture = (meal: keyof typeof PICTURES) =>
  svg('svg', { viewBox: '0 0 40 40', class: 'meal-picture', 'aria-hidden': 'true' }, ...PICTURES[meal].map(([fill, d]) => svg('path', { fill, d })))

/** A ring that fills clockwise. Set returns nothing and may be called every second. */
export function ring(share: number, width = 10, className = ''): { element: SVGElement; set(share: number): void } {
  const r = 50 - width / 2
  const fill = svg('circle', { cx: 50, cy: 50, r, class: 'ring-fill', pathLength: 100, 'stroke-width': width, transform: 'rotate(-90 50 50)' })
  const set = (value: number) => {
    const part = Math.min(1, Math.max(0, value)) * 100
    fill.setAttribute('stroke-dasharray', `${part} 200`)
    // A round cap would show a dot at zero.
    fill.setAttribute('stroke-opacity', part === 0 ? '0' : '1')
  }
  set(share)
  return { element: svg('svg', { viewBox: '0 0 100 100', class: `ring ${className}`, 'aria-hidden': 'true' }, svg('circle', { cx: 50, cy: 50, r, class: 'ring-track', 'stroke-width': width }), fill), set }
}
