import type { Issue, Nutrient, Nutrients } from '../core/nutrition'
import { NUTRIENT_LABELS, NUTRIENTS } from '../core/nutrition'
import { formatNumber, h } from './dom'

export const SOURCE_LABELS = { off: 'Open Food Facts', label: 'Foto der Nährwerttabelle', manual: 'Eigene Eingabe' }

export function formatNutrient(key: Nutrient, value: number | null): string {
  if (value === null) return 'unbekannt'
  return key === 'kcal' ? `${formatNumber(value, 0)} kcal` : `${formatNumber(value, key === 'salt' ? 2 : 1)} g`
}

export function nutrientTable(caption: string, nutrients: Nutrients, issues: Issue[] = []): HTMLTableElement {
  const flagged = new Set(issues.flatMap((issue) => issue.fields))
  return h('table', { className: 'nutrients' },
    h('caption', {}, caption),
    h('tbody', {}, ...NUTRIENTS.map((key) =>
      h('tr', { className: [key, nutrients[key] === null ? 'unknown' : '', flagged.has(key) ? 'flagged' : ''].join(' ') },
        h('th', { scope: 'row' }, NUTRIENT_LABELS[key]),
        h('td', {}, formatNutrient(key, nutrients[key]), flagged.has(key) && ' (prüfen)')))))
}

export function issueBox(issues: Issue[]): HTMLElement | null {
  if (issues.length === 0) return null
  return h('div', { className: 'notice warn', role: 'status' },
    h('strong', {}, 'Werte bitte prüfen'), h('ul', {}, ...issues.map((issue) => h('li', {}, issue.text))))
}

export const header = (title: string, onBack?: () => void) =>
  h('header', {}, onBack && h('button', { className: 'back', type: 'button', onclick: onBack, 'aria-label': 'Zurück' }, '‹'), h('h1', {}, title))
