import { missingNutrients, NUTRIENT_LABELS } from '../core/nutrition'
import { perPortion, scale } from '../core/totals'
import { db, newId, type Recipe } from '../data/db'
import { deleteFood, fromRecipe } from '../data/foods'
import { addView, foodList } from './addView'
import { button, confirmButton, field, h, numberInput, readNumber } from './dom'
import { openFood } from './flow'
import { formatNutrient, header, nutrientTable } from './labels'
import { back, depth, open, refresh, type View } from './router'
import { diaryNow } from './target'

export async function recipesView(): Promise<View> {
  const recipes = await db.recipes.toArray()
  recipes.sort((a, b) => a.name.localeCompare(b.name, 'de'))
  return {
    element: h('main', {}, header('Rezepte', back),
      button('Neues Rezept', () => openRecipe(), 'primary'),
      recipes.length === 0
        ? h('p', { className: 'muted' }, 'Ein Rezept rechnet aus den Zutaten die Nährwerte pro Portion aus. Im Tagebuch wählst du es dann wie ein Lebensmittel.')
        : foodList(recipes.map(fromRecipe), (food) => openRecipe(recipes.find((recipe) => `recipe:${recipe.id}` === food.key)))),
  }
}

function openRecipe(recipe?: Recipe): void {
  // The draft lives here, so it survives choosing ingredients in other views.
  const draft: Recipe = recipe ? structuredClone(recipe) : { id: newId(), name: '', portions: 2, ingredients: [], updatedAt: 0 }
  open(() => recipeView(draft, recipe !== undefined))
}

function recipeView(draft: Recipe, exists: boolean): View {
  const error = h('p', { className: 'error', role: 'alert' })
  const result = h('div', { 'aria-live': 'polite' })
  const name = h('input', { id: 'name', value: draft.name, autocomplete: 'off', maxLength: 120, oninput: () => { draft.name = name.value } })
  const portions = numberInput('portions', draft.portions, { oninput: () => {
    const value = readNumber(portions, 0.1, 1000)
    if (value) { draft.portions = value; update() }
  } })

  function update(): void {
    if (draft.ingredients.length === 0) return result.replaceChildren()
    const per = perPortion(draft.ingredients, draft.portions)
    const gaps = missingNutrients(per).map((key) => {
      const names = draft.ingredients.filter((item) => item.per[key] === null).map((item) => item.name)
      return h('li', {}, `${NUTRIENT_LABELS[key].replace('davon ', '')}: fehlt bei ${names.join(', ')}`)
    })
    result.replaceChildren(nutrientTable('Je Portion', per),
      ...(gaps.length > 0 ? [h('div', { className: 'notice warn' }, h('strong', {}, 'Angaben fehlen'), h('ul', {}, ...gaps))] : []))
  }
  update()

  const save = async (event: Event) => {
    event.preventDefault()
    if (!draft.name.trim()) { error.textContent = 'Bitte einen Namen eingeben.'; return name.focus() }
    if (!readNumber(portions, 0.1, 1000)) return void (error.textContent = 'Bitte die Anzahl der Portionen eingeben.')
    if (draft.ingredients.length === 0) return void (error.textContent = 'Bitte mindestens eine Zutat hinzufügen.')
    await db.recipes.put({ ...draft, name: draft.name.trim(), updatedAt: Date.now() })
    back()
  }

  const addIngredient = () => {
    const target = { kind: 'recipe' as const, depth: depth(), add: (item: Recipe['ingredients'][number]) => { draft.ingredients.push(item) } }
    open(() => addView(target))
  }

  return {
    element: h('main', {}, header(exists ? 'Rezept ändern' : 'Neues Rezept', back),
      h('form', { noValidate: true, onsubmit: (event: Event) => void save(event) },
        h('div', { className: 'text-field' }, h('label', { htmlFor: 'name' }, 'Name'), name),
        field('Ergibt', portions, 'Port.'),
        h('h2', {}, 'Zutaten'),
        h('ul', { className: 'ingredients' }, ...draft.ingredients.map((item) => {
          const maximum = item.unit === 'portion' ? 100 : 100_000
          const amount = numberInput(`amount-${draft.ingredients.indexOf(item)}`, item.amount, { 'aria-label': `Menge ${item.name}`, oninput: () => {
            const value = readNumber(amount, 0, maximum)
            if (value) { item.amount = value; energy.textContent = kcal(); update() }
          } })
          const kcal = () => formatNutrient('kcal', scale(item.per, item.unit, item.amount).kcal)
          const energy = h('small', {}, kcal())
          return h('li', {}, h('span', {}, item.name, energy), amount, h('span', {}, item.unit),
            h('button', { type: 'button', className: 'chip-remove', 'aria-label': `${item.name} entfernen`, onclick: () => { draft.ingredients.splice(draft.ingredients.indexOf(item), 1); refresh() } }, '×'))
        })),
        button('Zutat hinzufügen', addIngredient), result,
        h('p', { className: 'muted' }, 'Wiege die Zutaten so, wie sie in der Liste stehen, zum Beispiel Nudeln roh. Wasser, das verdampft, ändert die Nährwerte pro Portion nicht.'),
        error, h('button', { type: 'submit', className: 'primary' }, 'Rezept speichern')),
      exists && h('div', { className: 'stack' },
        button('Ins Tagebuch', () => openFood(`recipe:${draft.id}`, diaryNow())),
        confirmButton('Rezept löschen', 'Wirklich löschen? Tagebucheinträge bleiben.', () => void deleteFood(`recipe:${draft.id}`).then(back)))),
  }
}
