import { isDay } from '../core/dates'
import { isInStoreCode } from '../core/gtin'
import { findIssues, missingNutrients, NUTRIENT_LABELS, NUTRIENTS } from '../core/nutrition'
import { scale } from '../core/totals'
import { db, MEALS, newId, type Meal, type Portion, type Product } from '../data/db'
import { changePrefs, deleteFood, getPrefs, type Food } from '../data/foods'
import { button, choice, confirmButton, field, h, numberInput, readNumber, toInput } from './dom'
import { formatAmount, header, issueBox, MEAL_LABELS, nutrientTable, perLabel, SOURCE_LABELS } from './labels'
import { back, backTo, refresh, type View } from './router'
import type { Target } from './target'

export interface FoodActions { edit(): void; photo(): void; reload(): void }

/** Shows a food, takes the amount and puts it into the diary or a recipe. */
export async function foodView(food: Food, target: Target, product: Product | null, actions: FoodActions | null): Promise<View> {
  const prefs = await getPrefs(food.key)
  const missing = missingNutrients(food.per)
  const empty = missing.length === NUTRIENTS.length
  const issues = product ? findIssues(product.nutrients, product.basis, product) : []
  const start = prefs.lastAmount ?? (food.unit === 'portion' ? 1 : null)
  const form = target.form?.key === food.key ? target.form : null
  let meal: Meal = form?.meal ?? (target.kind === 'diary' ? target.meal : 'snack')
  let saving = false

  const result = h('div', { 'aria-live': 'polite' })
  const amount = numberInput('amount', start, { value: form?.amount ?? toInput(start), oninput: () => update(), enterKeyHint: 'done' })
  const maximum = food.unit === 'portion' ? 100 : 10_000
  const add = button(target.kind === 'diary' ? 'Ins Tagebuch' : 'Zum Rezept', () => void save(), 'primary')
  const date = h('input', { id: 'date', type: 'date', value: form?.date ?? (target.kind === 'diary' ? target.date : ''), required: true })
  const keepForm = () => { target.form = { key: food.key, amount: amount.value, meal, date: date.value } }

  function update(): void {
    const value = readNumber(amount, 0, maximum)
    add.disabled = !value
    result.replaceChildren(value
      ? nutrientTable(`In ${formatAmount(value, food.unit)}`, scale(food.per, food.unit, value))
      : h('p', { className: 'muted' }, value === undefined ? `Bitte eine Zahl bis ${maximum.toLocaleString('de-DE')} eingeben.` : 'Gib die Menge ein.'))
  }
  update()

  async function save(): Promise<void> {
    const value = readNumber(amount, 0, maximum)
    if (!value || saving) return
    if (target.kind === 'diary' && !isDay(date.value)) return date.focus()
    saving = true
    if (target.kind === 'diary') {
      await db.entries.add({ id: newId(), date: date.value, meal, key: food.key, name: food.name, unit: food.unit, amount: value, per: food.per, createdAt: Date.now() })
    } else target.add({ key: food.key, name: food.name, unit: food.unit, amount: value, per: food.per })
    await changePrefs(food.key, { lastAmount: value, lastUsed: Date.now() })
    target.form = undefined
    backTo(target.depth)
  }

  const chip = (portion: Portion, own: boolean) => h('span', { className: 'chip' },
    button(`${portion.label} (${formatAmount(portion.amount, food.unit)})`, () => { amount.value = toInput(portion.amount); update() }),
    own && h('button', { type: 'button', className: 'chip-remove', 'aria-label': `${portion.label} entfernen`, onclick: async () => {
      await changePrefs(food.key, { portions: prefs.portions.filter((item) => item !== portion) })
      keepForm()
      refresh()
    } }, '×'))

  const portionName = h('input', { id: 'portion-name', autocomplete: 'off', placeholder: 'z. B. Scheibe', maxLength: 40 })
  const portionAmount = numberInput('portion-amount', null)
  const addPortion = async () => {
    const value = readNumber(portionAmount, 0, maximum)
    if (!portionName.value.trim()) return portionName.focus()
    if (!value) return portionAmount.focus()
    await changePrefs(food.key, { portions: [...prefs.portions, { label: portionName.value.trim(), amount: value }] })
    keepForm()
    refresh()
  }

  const star = h('button', { type: 'button', className: 'star', 'aria-pressed': String(prefs.favorite === 1), 'aria-label': 'Favorit', onclick: async () => {
    prefs.favorite = prefs.favorite ? 0 : 1
    star.setAttribute('aria-pressed', String(prefs.favorite === 1))
    star.textContent = prefs.favorite ? '★' : '☆'
    await changePrefs(food.key, { favorite: prefs.favorite })
  } }, prefs.favorite ? '★' : '☆')
  const top = header(food.name || 'Ohne Namen', back)
  top.append(star)

  const leaveTo = (action: () => void) => () => { keepForm(); action() }
  const own = product?.code.startsWith('own:')
  const source = food.kind === 'bls' ? 'Bundeslebensmittelschlüssel 4.0, Max Rubner-Institut' : food.kind === 'recipe' ? 'Eigenes Rezept' : product ? SOURCE_LABELS[product.source] : ''

  return {
    element: h('main', {}, top,
      h('p', { className: 'muted' }, [food.brand, own || !product ? '' : product.code].filter(Boolean).join(' · ')),
      product && isInStoreCode(product.code) && h('p', { className: 'notice' }, 'Diese Nummer vergibt der Markt selbst, oft mit eingerechnetem Gewicht. Prüfe, ob das Produkt stimmt.'),
      empty && actions && h('div', { className: 'notice warn' },
        h('strong', {}, 'Noch keine Nährwerte'),
        h('p', {}, product?.source === 'off'
          ? 'Open Food Facts kennt dieses Produkt, aber dort hat noch niemand die Nährwerte eingetragen. Übernimm sie einmal von der Packung, danach sind sie gespeichert.'
          : 'Übernimm die Werte einmal von der Packung, danach sind sie gespeichert.'),
        h('div', { className: 'stack' }, button('Tabelle fotografieren', leaveTo(actions.photo), 'primary'), button('Werte eintippen', leaveTo(actions.edit)))),
      !empty && missing.length > 0 && h('div', { className: 'notice warn' },
        h('strong', {}, 'Angaben fehlen'), h('p', {}, `Unbekannt: ${missing.map((key) => NUTRIENT_LABELS[key].replace('davon ', '')).join(', ')}.`),
        actions && button('Tabelle fotografieren', leaveTo(actions.photo))),
      issueBox(issues),
      h('section', { className: 'amount' },
        h('label', { htmlFor: 'amount' }, 'Menge'), h('div', { className: 'amount-row' }, amount, h('span', {}, food.unit === 'portion' ? 'Portionen' : food.unit)),
        h('div', { className: 'chips' }, ...food.portions.map((portion) => chip(portion, false)), ...prefs.portions.map((portion) => chip(portion, true))),
        !empty && result,
        target.kind === 'diary' && choice('Mahlzeit', MEALS.map((key) => [key, MEAL_LABELS[key]]), meal, (value) => { meal = value }),
        target.kind === 'diary' && h('div', { className: 'date-row' }, h('label', { htmlFor: 'date' }, 'Tag'), date),
        add),
      food.unit !== 'portion' && h('details', {}, h('summary', {}, 'Eigene Portionsgröße anlegen'),
        h('div', { className: 'text-field' }, h('label', { htmlFor: 'portion-name' }, 'Bezeichnung'), portionName),
        field('Menge', portionAmount, food.unit), button('Portionsgröße speichern', () => void addPortion())),
      !empty && nutrientTable(perLabel(food.unit), food.per, issues),
      ...(product?.notes ?? []).map((note) => h('p', { className: 'muted' }, note)),
      h('p', { className: 'muted' }, `Quelle: ${source}${product?.edited && product.source === 'off' ? ', von dir geändert' : ''}.`),
      actions && product && h('div', { className: 'stack' },
        !empty && button('Werte ändern', leaveTo(actions.edit)),
        missing.length === 0 && button('Tabelle fotografieren', leaveTo(actions.photo)),
        !own && (product.edited
          ? confirmButton('Online-Werte neu laden', 'Deine Änderungen ersetzen?', actions.reload)
          : button('Online-Werte neu laden', actions.reload, 'quiet')),
        confirmButton('Vom Gerät löschen', 'Wirklich löschen? Tagebucheinträge bleiben.', () => void deleteFood(product.code).then(back)))),
  }
}
