import { isDay } from '../core/dates'
import { isInStoreCode } from '../core/gtin'
import { findIssues, missingNutrients, FULL_LABELS, NUTRIENTS } from '../core/nutrition'
import { scale } from '../core/totals'
import { db, MEALS, newId, type Meal, type Portion, type Product } from '../data/db'
import { changePrefs, deleteFood, getPrefs, type Food } from '../data/foods'
import { button, choice, confirmButton, field, h, iconButton, numberInput, readNumber, toInput } from './dom'
import { icon } from './icons'
import { formatAmount, header, issueBox, MEAL_LABELS, nutrientSummary, nutrientTable, perLabel, SOURCE_LABELS } from './labels'
import { back, backTo, refresh, type View } from './router'
import type { Target } from './target'
import { showToast } from './toast'

export interface FoodActions { edit(focus?: string): void; photo(): void; reload(): void }

/** Shows a food, takes the amount and puts it into the diary or a recipe. */
export async function foodView(food: Food, target: Target, product: Product | null, actions: FoodActions | null): Promise<View> {
  const prefs = await getPrefs(food.key)
  const missing = missingNutrients(food.per)
  const empty = missing.length === NUTRIENTS.length
  const issues = product ? findIssues(product.nutrients, product.basis, product) : []
  const start = (target.kind === 'recipe' ? target.amountOf?.(food) : null) ?? prefs.lastAmount ?? (food.unit === 'portion' ? 1 : null)
  const form = target.form?.key === food.key ? target.form : null
  let meal: Meal = form?.meal ?? (target.kind === 'diary' ? target.meal : 'snack')
  let saving = false

  const result = h('div', { 'aria-live': 'polite' })
  const amount = numberInput('amount', start, { 'aria-label': 'Menge', value: form?.amount ?? toInput(start), oninput: () => update(), enterKeyHint: 'done' })
  const maximum = food.unit === 'portion' ? 100 : 10_000
  const add = button(target.kind === 'diary' ? 'Ins Tagebuch' : 'Zum Rezept', () => void save(), 'primary')
  const date = h('input', { id: 'date', type: 'date', value: form?.date ?? (target.kind === 'diary' ? target.date : ''), required: true })
  const keepForm = () => { target.form = { key: food.key, amount: amount.value, meal, date: date.value } }

  function update(): void {
    const value = readNumber(amount, 0, maximum)
    add.disabled = !value
    result.replaceChildren(value
      ? nutrientSummary(scale(food.per, food.unit, value), ` in ${formatAmount(value, food.unit)}`)
      : value === undefined ? h('p', { className: 'error' }, `Höchstens ${maximum.toLocaleString('de-DE')}`) : '')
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

  const step = (by: number) => {
    amount.value = toInput(Math.min(maximum, Math.max(0, (readNumber(amount, 0, maximum) ?? 0) + by)))
    update()
  }
  const size = food.unit === 'portion' ? 0.5 : 10
  const chip = (portion: Portion, own: boolean) => h('span', { className: 'chip' },
    button(`${portion.label} (${formatAmount(portion.amount, food.unit)})`, () => { amount.value = toInput(portion.amount); update() }),
    own && h('button', { type: 'button', className: 'chip-remove', 'aria-label': `${portion.label} entfernen`, onclick: async () => {
      await changePrefs(food.key, { portions: prefs.portions.filter((item) => item !== portion) })
      keepForm()
      refresh()
    } }, icon('close')))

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

  const star = h('button', { type: 'button', className: 'round star', 'aria-pressed': String(prefs.favorite === 1), 'aria-label': 'Favorit', onclick: async () => {
    prefs.favorite = prefs.favorite ? 0 : 1
    star.setAttribute('aria-pressed', String(prefs.favorite === 1))
    showToast(prefs.favorite ? 'Zu den Favoriten hinzugefügt' : 'Aus den Favoriten entfernt', 'OK', () => undefined)
    await changePrefs(food.key, { favorite: prefs.favorite })
  } }, icon('star'))
  const top = header(food.name || 'Ohne Namen', back)
  top.append(star)

  const leaveTo = (action: () => void) => () => { keepForm(); action() }
  const wantsAlcohol = product?.basis === 'ml' && product.alcohol == null && issues.some((issue) => issue.fields.includes('kcal'))
  const own = product?.code.startsWith('own:')
  const source = food.kind === 'bls' ? 'Bundeslebensmittelschlüssel 4.0, Max Rubner-Institut' : food.kind === 'recipe' ? 'Eigenes Rezept' : product ? SOURCE_LABELS[product.source] : ''

  return {
    element: h('main', {}, top,
      food.image && h('img', { className: 'recipe-image', src: food.image, alt: '' }),
      h('p', { className: 'muted' }, [food.brand, own || !product ? '' : product.code].filter(Boolean).join(' · ')),
      product && isInStoreCode(product.code) && h('p', { className: 'notice' }, 'Nummer vom Markt selbst. Stimmt das Produkt?'),
      empty && actions && h('div', { className: 'notice warn' },
        h('strong', {}, 'Noch keine Nährwerte'),
        h('div', { className: 'stack' }, iconButton('camera', 'Tabelle fotografieren', leaveTo(actions.photo), 'primary'), iconButton('pencil', 'Eintippen', leaveTo(() => actions.edit())))),
      !empty && missing.length > 0 && h('div', { className: 'notice warn' },
        h('strong', {}, `Fehlt: ${missing.map((key) => FULL_LABELS[key]).join(', ')}`),
        actions && product?.source === 'off' && !product.edited && iconButton('reload', 'Neu laden', actions.reload),
        actions && iconButton('camera', 'Tabelle fotografieren', leaveTo(actions.photo))),
      issueBox(issues,
        wantsAlcohol && actions !== null && iconButton('plus', 'Alkohol eintragen', leaveTo(() => actions.edit('alcohol')), 'primary'),
        actions !== null && iconButton('pencil', 'Ändern', leaveTo(() => actions.edit()))),
      h('section', { className: 'amount' },
        !empty && result,
        h('div', { className: 'stepper' },
          h('button', { type: 'button', className: 'round', 'aria-label': 'Weniger', onclick: () => step(-size) }, icon('minus')),
          h('label', {}, amount, h('span', {}, food.unit === 'portion' ? 'Portionen' : food.unit)),
          h('button', { type: 'button', className: 'round', 'aria-label': 'Mehr', onclick: () => step(size) }, icon('plus'))),
        h('div', { className: 'chips' }, ...food.portions.map((portion) => chip(portion, false)), ...prefs.portions.map((portion) => chip(portion, true))),
        target.kind === 'diary' && choice('Mahlzeit', MEALS.map((key) => [key, MEAL_LABELS[key]]), meal, (value) => { meal = value }),
        target.kind === 'diary' && h('div', { className: 'date-row' }, h('label', { htmlFor: 'date' }, 'Tag'), date)),
      h('div', { className: 'dock' }, add),
      food.unit !== 'portion' && h('details', {}, h('summary', {}, 'Portion anlegen'),
        h('div', { className: 'text-field' }, h('label', { htmlFor: 'portion-name' }, 'Bezeichnung'), portionName),
        field('Menge', portionAmount, food.unit), iconButton('plus', 'Portion', () => void addPortion(), 'primary')),
      !empty && h('section', { className: 'card' }, nutrientTable(perLabel(food.unit), food.per, issues)),
      ...(product?.notes ?? []).map((note) => h('p', { className: 'muted' }, note)),
      h('p', { className: 'muted' }, `Quelle: ${source}${product?.edited && product.source === 'off' ? ', von dir geändert' : ''}.`),
      actions && product && h('div', { className: 'actions' },
        !empty && iconButton('pencil', 'Ändern', leaveTo(() => actions.edit())),
        missing.length === 0 && iconButton('camera', 'Tabelle', leaveTo(actions.photo)),
        !own && (product.edited
          ? confirmButton('Neu laden', 'Änderungen ersetzen?', actions.reload, 'reload')
          : iconButton('reload', 'Neu laden', actions.reload)),
        confirmButton('Löschen', 'Wirklich löschen?', () => void deleteFood(product.code).then(back)))),
  }
}
