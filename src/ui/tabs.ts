import { h } from './dom'
import { diaryView } from './diaryView'
import { fastingView } from './fastingView'
import { moreView } from './moreView'
import { replace, type View, type ViewFactory } from './router'
import { statsView } from './statsView'

const TABS: [label: string, icon: string, factory: () => View | Promise<View>][] = [
  ['Tagebuch', 'M5 4h11l3 3v13H5zM8 10h8M8 14h8', diaryView],
  ['Fasten', 'M12 7v5l3 3M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', fastingView],
  ['Auswertung', 'M5 20V11M12 20V5M19 20v-6', statsView],
  ['Mehr', 'M5 7h14M5 12h14M5 17h14', moreView],
]

function icon(path: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  line.setAttribute('d', path)
  svg.append(line)
  return svg
}

/** Adds the bottom navigation to a main view. Sub-views have a back button instead. */
export const tab = (index: number): ViewFactory => async () => {
  const view = await TABS[index]![2]()
  view.element.classList.add('with-tabs')
  const bar = h('nav', { className: 'tabs' }, ...TABS.map(([label, path], position) =>
    h('button', { type: 'button', 'aria-current': position === index ? 'page' : undefined, onclick: () => replace(tab(position)) }, icon(path), label)))
  return { ...view, element: h('div', {}, view.element, bar) }
}
