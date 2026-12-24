import { missingNutrients, NUTRIENT_LABELS, NUTRIENTS } from '../core/nutrition'
import { perPortion, scale } from '../core/totals'
import { db, newId, type Recipe } from '../data/db'
import { deleteFood, fromRecipe, getFood } from '../data/foods'
import { addView, foodList } from './addView'
import { button, confirmButton, field, h, iconButton, numberInput, readNumber } from './dom'
import { openFood } from './flow'
import { icon } from './icons'
import { formatNutrient, header, nutrientTable } from './labels'
import { startImport } from './recipeImportView'
import { back, depth, open, refresh, type View } from './router'
import { diaryNow } from './target'

// Changes that were not saved survive leaving the view by accident.
let unsaved: { draft: Recipe; exists: boolean } | null = null

export async function recipesView(): Promise<View> {
  const recipes = await db.recipes.toArray()
  recipes.sort((a, b) => a.name.localeCompare(b.name, 'de'))
  return {
    element: h('main', {}, header('Rezepte', back),
      unsaved && h('div', { className: 'notice warn' }, h('strong', {}, `Nicht gespeichert: ${unsaved.draft.name || 'neues Rezept'}`),
        h('div', { className: 'row' },
          button('Weiter bearbeiten', () => { const { draft, exists } = unsaved!; open(() => recipeView(draft, exists)) }, 'primary'),
          button('Verwerfen', () => { unsaved = null; refresh() }))),
      h('div', { className: 'stack' }, iconButton('plus', 'Neues Rezept', () => { const draft: Recipe = { id: newId(), name: '', portions: 2, ingredients: [], updatedAt: 0 }; open(() => recipeView(draft, false)) }, unsaved ? '' : 'primary'),
      iconButton('paste', 'Importieren', () => void startImport())),
      recipes.length === 0
        ? h('p', { className: 'empty-state' }, 'Noch leer')
        : foodList(recipes.map(fromRecipe), (food) => void openRecipe(food.key.slice(7)))),
  }
}

async function openRecipe(id: string): Promise<void> {
  const draft = await db.recipes.get(id)
  if (!draft) return
  // Values that were unknown when the ingredient was added may be known by now.
  let filled = false
  for (const item of draft.ingredients) {
    if (missingNutrients(item.per).length === 0) continue
    const food = await getFood(item.key).catch(() => null)
    if (!food || food.unit !== item.unit) continue
    for (const key of NUTRIENTS) if (item.per[key] === null && food.per[key] !== null) { item.per[key] = food.per[key]; filled = true }
  }
  if (filled) await db.recipes.update(id, { ingredients: draft.ingredients })
  open(() => recipeView(draft, true))
}

function recipeView(draft: Recipe, exists: boolean): View {
  // The draft outlives this view, so it survives choosing ingredients in other views.
  const changed = () => { unsaved = { draft, exists } }
  const amounts: HTMLInputElement[] = []
  const error = h('p', { className: 'error', role: 'alert' })
  const result = h('div', { 'aria-live': 'polite' })
  const name = h('input', { id: 'name', value: draft.name, autocomplete: 'off', maxLength: 120, oninput: () => { draft.name = name.value; changed() } })
  const portions = numberInput('portions', draft.portions, { oninput: () => {
    const value = readNumber(portions, 0.1, 1000)
    if (value) { draft.portions = value; changed(); update() }
  } })

  function update(): void {
    if (draft.ingredients.length === 0) return result.replaceChildren()
    const per = perPortion(draft.ingredients, draft.portions)
    const gaps = missingNutrients(per).map((key) => {
      const names = draft.ingredients.filter((item) => item.per[key] === null).map((item) => item.name)
      return h('li', {}, `${NUTRIENT_LABELS[key].replace('davon ', '')}: fehlt bei ${names.join(', ')}`)
    })
    result.replaceChildren(h('section', { className: 'card' }, nutrientTable('Je Portion', per)),
      ...(gaps.length > 0 ? [h('div', { className: 'notice warn' }, h('strong', {}, 'Angaben fehlen'), h('ul', {}, ...gaps))] : []))
  }
  update()

  /** Stores the recipe, or shows what is missing and returns false. */
  const save = async (): Promise<boolean> => {
    const refuse = (text: string, input?: HTMLInputElement) => { error.textContent = text; input?.focus(); return false }
    if (!draft.name.trim()) return refuse('Bitte einen Namen eingeben.', name)
    if (!readNumber(portions, 0.1, 1000)) return refuse('Bitte die Anzahl der Portionen eingeben.', portions)
    if (draft.ingredients.length === 0) return refuse('Bitte mindestens eine Zutat hinzufügen.')
    const wrong = amounts.find((input) => !(Number(readNumber(input)) > 0) || input.getAttribute('aria-invalid') === 'true')
    if (wrong) return refuse('Bitte bei jeder Zutat eine Menge eingeben.', wrong)
    await db.recipes.put({ ...draft, name: draft.name.trim(), updatedAt: Date.now() })
    unsaved = null
    return true
  }

  const addIngredient = () => {
    const target = { kind: 'recipe' as const, depth: depth(), add: (item: Recipe['ingredients'][number]) => { draft.ingredients.push(item); changed() } }
    open(() => addView(target))
  }

  return {
    element: h('main', {}, header(exists ? 'Rezept ändern' : 'Neues Rezept', back),
      draft.image && h('img', { className: 'recipe-image', src: draft.image, alt: '' }),
      h('form', { noValidate: true, onsubmit: async (event: Event) => { event.preventDefault(); if (await save()) back() } },
        h('div', { className: 'text-field' }, h('label', { htmlFor: 'name' }, 'Name'), name),
        h('section', { className: 'card fields' }, field('Ergibt', portions, 'Port.')),
        h('h2', { className: 'group' }, 'Zutaten'),
        h('ul', { className: 'ingredients card', hidden: draft.ingredients.length === 0 }, ...draft.ingredients.map((item) => {
          const maximum = item.unit === 'portion' ? 100 : 100_000
          const amount = numberInput(`amount-${draft.ingredients.indexOf(item)}`, item.amount, { 'aria-label': `Menge ${item.name}`, oninput: () => {
            const value = readNumber(amount, 0, maximum)
            if (value) { item.amount = value; changed(); energy.textContent = kcal(); update() }
          } })
          amounts.push(amount)
          const kcal = () => formatNutrient('kcal', scale(item.per, item.unit, item.amount).kcal)
          const energy = h('small', {}, kcal())
          return h('li', {}, h('span', {}, item.name, energy), amount, h('span', {}, item.unit),
            h('button', { type: 'button', className: 'chip-remove', 'aria-label': `${item.name} entfernen`, onclick: () => { draft.ingredients.splice(draft.ingredients.indexOf(item), 1); changed(); refresh() } }, icon('close')))
        })),
        iconButton('plus', 'Zutat', addIngredient),
        draft.skipped && h('p', { className: 'muted' }, `Nicht gerechnet: ${draft.skipped.join(', ')}`), result,
        error, h('button', { type: 'submit', className: 'primary' }, 'Speichern')),
      exists && h('div', { className: 'stack' },
        iconButton('diary', 'Ins Tagebuch', async () => { if (await save()) openFood(`recipe:${draft.id}`, diaryNow()) }),
        confirmButton('Löschen', 'Wirklich löschen?', () => { unsaved = null; void deleteFood(`recipe:${draft.id}`).then(back) }))),
  }
}
