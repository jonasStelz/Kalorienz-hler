import { dayTitle } from '../core/dates'
import { parseCode } from '../core/gtin'
import { log } from '../data/db'
import { quickFoods, searchFoods, type Food } from '../data/foods'
import { button, h } from './dom'
import { openCode, openFood, openNewFood, openScanner } from './flow'
import { formatNutrient, header, MEAL_LABELS, perLabel } from './labels'
import { mealPhotoView } from './mealPhotoView'
import { back, onNewDay, open, refresh, type View } from './router'
import type { Target } from './target'

const CODE_ERRORS = {
  format: 'Bitte nur Ziffern eingeben.',
  length: 'Ein Strichcode hat 8, 12 oder 13 Ziffern.',
  checksum: 'Die Prüfziffer passt nicht. Bitte die Nummer noch einmal vergleichen.',
}
const KIND_LABELS: Record<Food['kind'], string> = { product: '', own: 'Eigenes Lebensmittel', recipe: 'Rezept', bls: '' }

export const foodList = (foods: Food[], onChoose: (food: Food) => void) =>
  h('ul', { className: 'products' }, ...foods.map((food) => h('li', {},
    h('button', { type: 'button', onclick: () => onChoose(food) },
      h('span', {}, food.name, (food.brand || KIND_LABELS[food.kind]) && h('small', {}, food.brand || KIND_LABELS[food.kind])),
      h('span', { className: 'kcal' }, formatNutrient('kcal', food.per.kcal), h('small', {}, perLabel(food.unit).replace('J', 'j')))))))

// Survives going back from a food to the results.
let lastQuery = { target: null as Target | null, text: '' }

/** Finds a food by name, number, camera, favourites or recent use. */
export async function addView(target: Target): Promise<View> {
  const withRecipes = target.kind === 'diary'
  const quick = await quickFoods(withRecipes)
  const choose = (food: Food) => openFood(food.key, target)
  const results = h('div', { 'aria-live': 'polite' })
  if (lastQuery.target !== target) lastQuery = { target, text: '' }
  const query = h('input', { id: 'query', type: 'search', autocomplete: 'off', placeholder: 'Name oder Strichcode-Nummer', enterKeyHint: 'search', value: lastQuery.text, oninput: () => schedule() })

  const section = (title: string, foods: Food[]) => (foods.length > 0 ? [h('h2', {}, title), foodList(foods, choose)] : [])
  const showQuick = () => results.replaceChildren(...section('Favoriten', quick.favorites), ...section('Zuletzt verwendet', quick.recent),
    ...(quick.favorites.length + quick.recent.length === 0 ? [h('p', { className: 'muted' }, 'Suche nach Obst, Gemüse, Brot und vielem mehr oder scanne eine Packung.')] : []))

  let timer = 0
  let run = 0
  const schedule = () => { clearTimeout(timer); timer = window.setTimeout(() => void find(), 150) }
  const find = async () => {
    const text = query.value.trim()
    lastQuery.text = text
    const token = ++run
    if (text.length < 2) return showQuick()
    if (/^[\d\s-]{6,}$/.test(text)) {
      const parsed = parseCode(text)
      results.replaceChildren(parsed.ok
        ? button(`Nummer ${parsed.key} suchen`, () => { void log(`Eingetippt ${parsed.key} (${parsed.kind})`); openCode(parsed.key, target) }, 'primary')
        : h('p', { className: 'error' }, CODE_ERRORS[parsed.reason]))
      return
    }
    const found = await searchFoods(text, withRecipes)
    if (token !== run) return
    const nothing = found.own.length + found.bls.length === 0
    results.replaceChildren(
      ...(found.failed ? [h('p', { className: 'notice warn' }, 'Die eingebaute Lebensmittelliste ließ sich nicht laden. Öffne die App einmal mit Internet.')] : []),
      ...section('Eigene und gescannte', found.own), ...section('Grundlebensmittel', found.bls),
      ...(nothing ? [h('p', {}, 'Nichts gefunden. Versuche ein kürzeres Wort oder die Einzahl.')] : []),
      button(`„${text}“ selbst anlegen`, () => openNewFood(text, target)))
  }
  if (lastQuery.text) void find()
  else showQuick()

  // The title may say "Heute", which is wrong after midnight.
  const stopDayCheck = onNewDay(refresh)
  const title = target.kind === 'diary' ? `${MEAL_LABELS[target.meal]}, ${dayTitle(target.date)}` : 'Zutat wählen'
  return {
    element: h('main', {}, header(title, back),
      h('form', { className: 'code-form', noValidate: true, onsubmit: (event: Event) => { event.preventDefault(); void find(); query.blur() } },
        h('label', { htmlFor: 'query' }, 'Lebensmittel suchen'), query),
      h('div', { className: 'row' }, button('Strichcode scannen', () => openScanner(target), 'primary grow'), button('Neu anlegen', () => openNewFood('', target))),
      target.kind === 'diary' && button('Essen fotografieren', () => open(() => mealPhotoView(target))),
      results),
    leave: () => { clearTimeout(timer); run++; stopDayCheck() },
  }
}
