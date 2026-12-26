import { h } from './dom'
import { openAddSheet } from './addSheet'
import { diaryDay, diaryView } from './diaryView'
import { fastingView } from './fastingView'
import { icon, type IconName } from './icons'
import { moreView } from './moreView'
import { replace, type View, type ViewFactory } from './router'
import { trainingTab } from './trainingView'
import { toDay } from '../core/dates'

const TABS: [label: string, icon: IconName, factory: () => View | Promise<View>][] = [
  ['Tagebuch', 'diary', diaryView],
  ['Training', 'dumbbell', trainingTab],
  ['Fasten', 'clock', fastingView],
  ['Mehr', 'menu', moreView],
]

/** Adds the bottom navigation to a main view. Sub-views have a back button instead. */
export const tab = (index: number): ViewFactory => async () => {
  const view = await TABS[index]![2]()
  view.element.classList.add('with-tabs')
  const items = TABS.map(([label, name], position) =>
    h('button', { type: 'button', 'aria-current': position === index ? 'page' : undefined, onclick: () => replace(tab(position)) }, h('span', { className: 'tab-icon' }, icon(name)), label))
  // The round button adds to the day on screen, elsewhere to today.
  items.splice(2, 0, h('button', { type: 'button', className: 'tab-add', 'aria-label': 'Eintragen', onclick: () => openAddSheet(index === 0 ? diaryDay() : toDay()) }, h('span', {}, icon('plus'))))
  return { ...view, element: h('div', {}, view.element, h('nav', { className: 'tabs' }, ...items)) }
}
