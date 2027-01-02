import { dayTitle } from '../core/dates'
import { parseCode } from '../core/gtin'
import { db, log, newId } from '../data/db'
import { changePrefs, getPrefs, ownFoods, quickFoods, searchFoods, type Food } from '../data/foods'
import { button, choice, h, iconButton } from './dom'
import { openCode, openFood, openNewFood, openScanner } from './flow'
import { icon } from './icons'
import { formatAmount, formatNutrient, header, MEAL_LABELS, perLabel } from './labels'
import { mealPhotoView } from './mealPhotoView'
import { mealTextView } from './mealTextView'
import { back, onNewDay, open, refresh, type View } from './router'
import type { Target } from './target'
import { showToast } from './toast'

const CODE_ERRORS = {
  format: 'Bitte nur Ziffern eingeben.',
  length: 'Ein Strichcode hat 8, 12 oder 13 Ziffern.',
  checksum: 'Die Prüfziffer passt nicht. Bitte die Nummer noch einmal vergleichen.',
}
const KIND_LABELS: Record<Food['kind'], string> = { product: '', own: 'Eigenes Lebensmittel', recipe: 'Rezept', bls: '' }

/** With onAdd, each food also gets a button that takes it over with one tap. */
export const foodList = (foods: Food[], onChoose: (food: Food) => void, onAdd?: (food: Food) => void) =>
  h('ul', { className: 'products card' }, ...foods.map((food) => h('li', {},
    h('button', { type: 'button', onclick: () => onChoose(food) },
      food.image && h('img', { className: 'thumb', src: food.image, alt: '' }),
      h('span', { className: 'grow' }, food.name, (food.brand || KIND_LABELS[food.kind]) && h('small', {}, food.brand || KIND_LABELS[food.kind])),
      h('span', { className: 'kcal' }, formatNutrient('kcal', food.per.kcal), h('small', {}, perLabel(food.unit).replace('J', 'j')))),
    onAdd && h('button', { type: 'button', className: 'round add', 'aria-label': `${food.name}: gleich eintragen`, onclick: () => onAdd(food) }, icon('plus')))))

type Shelf = 'recent' | 'favorites' | 'own' | 'recipes'
let shelf: Shelf = 'recent'

// Survives going back from a food to the results.
let lastQuery = { target: null as Target | null, text: '' }

/** Finds a food by name, number, camera, favourites or recent use. */
export async function addView(target: Target): Promise<View> {
  const withRecipes = target.kind === 'diary'
  const [quick, stored] = await Promise.all([quickFoods(withRecipes), ownFoods()])
  const byName = (foods: Food[]) => foods.sort((a, b) => a.name.localeCompare(b.name, 'de'))
  const shelves: Record<Shelf, { label: string; foods: Food[]; empty: string }> = {
    recent: { label: 'Zuletzt', foods: quick.recent, empty: 'Noch leer' },
    favorites: { label: 'Favoriten', foods: quick.favorites, empty: 'Noch keine Favoriten' },
    own: { label: 'Meine', foods: byName(stored.filter((food) => food.kind !== 'recipe')), empty: 'Noch leer' },
    recipes: { label: 'Rezepte', foods: byName(stored.filter((food) => food.kind === 'recipe')), empty: 'Noch keine Rezepte' },
  }
  if (!withRecipes && shelf === 'recipes') shelf = 'recent'
  const choose = (food: Food) => openFood(food.key, target)
  const describe = (text: string) => {
    if (target.kind !== 'diary') return
    const draft = { text, start: text !== '' }
    open(() => mealTextView(target, draft))
  }
  const results = h('div', { 'aria-live': 'polite' })
  if (lastQuery.target !== target) lastQuery = { target, text: (target.kind === 'recipe' && target.query) || '' }
  const query = h('input', { id: 'query', type: 'search', autocomplete: 'off', placeholder: 'Suchen', 'aria-label': 'Lebensmittel suchen', enterKeyHint: 'search', value: lastQuery.text, oninput: () => schedule() })

  /** Takes the amount used last time. Without one, the person has to enter it. */
  const addNow = async (food: Food) => {
    if (target.kind !== 'diary') return choose(food)
    const amount = (await getPrefs(food.key)).lastAmount ?? (food.unit === 'portion' ? 1 : null)
    if (amount === null) return choose(food)
    const id = newId()
    await db.entries.add({ id, date: target.date, meal: target.meal, key: food.key, name: food.name, unit: food.unit, amount, per: food.per, createdAt: Date.now() })
    await changePrefs(food.key, { lastAmount: amount, lastUsed: Date.now() })
    showToast(`${food.name}, ${formatAmount(amount, food.unit)} eingetragen`, 'Rückgängig', () => void db.entries.delete(id))
  }
  const list = (foods: Food[]) => foodList(foods, choose, withRecipes ? (food) => void addNow(food) : undefined)
  const section = (title: string, foods: Food[]) => (foods.length > 0 ? [h('h2', { className: 'group' }, title), list(foods)] : [])
  const showQuick = () => {
    const names = (Object.keys(shelves) as Shelf[]).filter((name) => withRecipes || name !== 'recipes')
    const { foods, empty } = shelves[shelf]
    results.replaceChildren(choice('Auswahl', names.map((name) => [name, shelves[name].label]), shelf, (name) => { shelf = name; showQuick() }),
      foods.length === 0 ? h('p', { className: 'empty-state' }, empty) : list(foods))
  }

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
      ...(nothing ? [h('p', { className: 'empty-state' }, 'Nichts gefunden')] : []),
      h('div', { className: 'stack' }, target.kind === 'diary' && iconButton('speech', `„${text}“ schätzen`, () => describe(text)),
        iconButton('plus', `„${text}“ anlegen`, () => openNewFood(text, target))))
  }
  if (lastQuery.text) void find()
  else showQuick()

  // The title may say "Heute", which is wrong after midnight.
  const stopDayCheck = onNewDay(refresh)
  const title = target.kind === 'diary' ? `${MEAL_LABELS[target.meal]}, ${dayTitle(target.date)}` : 'Zutat wählen'
  return {
    element: h('main', {}, header(title, back),
      h('form', { className: 'search', role: 'search', noValidate: true, onsubmit: (event: Event) => { event.preventDefault(); void find(); query.blur() } }, icon('search'), query),
      h('div', { className: 'tile-row' },
        h('button', { type: 'button', className: 'tile strong', onclick: () => openScanner(target) }, h('span', {}, icon('barcode')), 'Strichcode'),
        target.kind === 'diary' && h('button', { type: 'button', className: 'tile strong', onclick: () => { const draft = { text: '', photo: null }; open(() => mealPhotoView(target, draft)) } }, h('span', {}, icon('camera')), 'Foto'),
        target.kind === 'diary' && h('button', { type: 'button', className: 'tile strong', onclick: () => describe('') }, h('span', {}, icon('speech')), 'Text'),
        h('button', { type: 'button', className: 'tile strong', onclick: () => openNewFood('', target) }, h('span', {}, icon('pencil')), 'Neu')),
      results),
    leave: () => { clearTimeout(timer); run++; stopDayCheck() },
  }
}
