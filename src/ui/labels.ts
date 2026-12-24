import type { Issue, Nutrient, Nutrients } from '../core/nutrition'
import { NUTRIENT_LABELS, NUTRIENTS } from '../core/nutrition'
import type { Total, Totals, Unit } from '../core/totals'
import type { Meal } from '../data/db'
import { formatNumber, h } from './dom'
import { icon } from './icons'

export const SOURCE_LABELS = { off: 'Open Food Facts', label: 'Foto der Nährwerttabelle', manual: 'Eigene Eingabe' }
export const MEAL_LABELS: Record<Meal, string> = { breakfast: 'Frühstück', lunch: 'Mittagessen', dinner: 'Abendessen', snack: 'Snacks' }

export const formatAmount = (amount: number, unit: Unit) =>
  unit === 'portion' ? `${formatNumber(amount, 2)} ${amount === 1 ? 'Portion' : 'Portionen'}` : `${formatNumber(amount, 1)} ${unit}`
export const perLabel = (unit: Unit) => (unit === 'portion' ? 'Je Portion' : `Je 100 ${unit}`)

export function formatNutrient(key: Nutrient, value: number | null): string {
  if (value === null) return 'unbekannt'
  return key === 'kcal' ? `${formatNumber(value, 0)} kcal` : `${formatNumber(value, key === 'salt' ? 2 : 1)} g`
}

/** A sum with unknown parts is a lower bound and says so. */
export const formatTotal = (key: Nutrient, total: Total) => (total.partial ? 'mind. ' : '') + formatNutrient(key, total.value)

export function nutrientTable(caption: string, nutrients: Nutrients, issues: Issue[] = []): HTMLTableElement {
  const flagged = new Set(issues.flatMap((issue) => issue.fields))
  return h('table', { className: 'nutrients' },
    h('caption', {}, caption),
    h('tbody', {}, ...NUTRIENTS.map((key) =>
      h('tr', { className: [key, nutrients[key] === null ? 'unknown' : '', flagged.has(key) ? 'flagged' : ''].join(' ') },
        h('th', { scope: 'row' }, NUTRIENT_LABELS[key]),
        h('td', {}, formatNutrient(key, nutrients[key]), flagged.has(key) && ' (prüfen)')))))
}

export const totalsTable = (caption: string, totals: Totals) =>
  h('table', { className: 'nutrients' }, h('caption', {}, caption),
    h('tbody', {}, ...NUTRIENTS.map((key) => h('tr', { className: key }, h('th', { scope: 'row' }, NUTRIENT_LABELS[key]), h('td', {}, formatTotal(key, totals[key]))))))

export function issueBox(issues: Issue[], ...actions: (HTMLElement | false)[]): HTMLElement | null {
  if (issues.length === 0) return null
  return h('div', { className: 'notice warn', role: 'status' },
    h('strong', {}, 'Werte bitte prüfen'), h('ul', {}, ...issues.map((issue) => h('li', {}, issue.text))), ...actions)
}

export const header = (title: string, onBack?: () => void) =>
  h('header', { className: onBack ? 'sub' : 'main' }, onBack && h('button', { className: 'round', type: 'button', onclick: onBack, 'aria-label': 'Zurück' }, icon('back')), h('h1', {}, title))

export const MACROS = ['carbs', 'protein', 'fat'] as const

/** Energy in large type and the three macros in their colours. */
export const nutrientSummary = (values: Nutrients, note = '') =>
  h('div', { className: 'nutrient-summary' },
    h('p', { className: 'big' }, values.kcal === null ? 'unbekannt' : formatNumber(values.kcal, 0), h('small', {}, values.kcal === null ? ' Energie' : ' kcal'), note && h('small', {}, note)),
    h('dl', { className: 'macro-tiles' }, ...MACROS.map((key) => h('div', { className: key }, h('dt', {}, NUTRIENT_LABELS[key]), h('dd', {}, formatNutrient(key, values[key]))))))
