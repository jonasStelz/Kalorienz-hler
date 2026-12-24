import { ImportError, parseRecipe } from '../core/recipeImport'
import { perPortion, scale } from '../core/totals'
import { db, log } from '../data/db'
import type { Food } from '../data/foods'
import { draftFrom, isOpen, saveImport, setFood, toIngredients, type ImportDraft, type ImportLine } from '../data/recipeImport'
import { addView } from './addView'
import { button, choice, field, h, iconButton, numberInput, readNumber, toInput } from './dom'
import { openFood } from './flow'
import { icon } from './icons'
import { formatNutrient, header, nutrientSummary } from './labels'
import { back, backTo, depth, open, refresh, replace, type View } from './router'
import { diaryNow } from './target'
import { showToast } from './toast'

const IMAGE_SIDE = 320

/** Pasting the same text again continues where the person left the view. */
let latest: { text: string; draft: ImportDraft } | null = null

/** One tap when the browser hands out the copied text, otherwise a field to paste it. */
export async function startImport(): Promise<void> {
  const text = await navigator.clipboard?.readText().catch(() => '') ?? ''
  const draft = await read(text).catch(() => null)
  open(() => (draft ? reviewView(draft) : pasteView()))
}

async function read(text: string): Promise<ImportDraft> {
  if (latest?.text === text) return latest.draft
  const recipe = parseRecipe(text)
  const draft = await draftFrom({ ...recipe, image: recipe.image && await shrink(recipe.image) })
  latest = { text, draft }
  return draft
}

/** Draws the picture again, so that only a small and readable JPEG is stored. */
async function shrink(source: string): Promise<string | null> {
  try {
    const image = new Image()
    image.src = source
    await image.decode()
    const factor = Math.min(1, IMAGE_SIDE / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = h('canvas', { width: Math.max(1, Math.round(image.naturalWidth * factor)), height: Math.max(1, Math.round(image.naturalHeight * factor)) })
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.8)
  } catch { return null }
}

function pasteView(): View {
  const error = h('p', { className: 'error', role: 'alert' })
  const go = async () => {
    error.textContent = ''
    try {
      const draft = await read(text.value.trim())
      replace(() => reviewView(draft))
    } catch (reason) {
      if (!(reason instanceof ImportError)) void log(`Rezeptimport: ${String(reason)}`)
      error.textContent = reason instanceof ImportError ? reason.message : 'Das Rezept ließ sich nicht übernehmen.'
    }
  }
  // Pasting is the only thing to do here, so it needs no second tap.
  const text = h('textarea', { rows: 6, placeholder: 'Kopiertes Rezept hier einfügen', 'aria-label': 'Kopiertes Rezept', autocomplete: 'off', spellcheck: false, onpaste: () => setTimeout(() => void go()) })
  return { element: h('main', {}, header('Rezept importieren', back), text, error, h('div', { className: 'stack' }, button('Weiter', () => void go(), 'primary'))) }
}

/** Shows what the app made of each ingredient. Saving needs a food and an amount for everything that counts. */
async function reviewView(draft: ImportDraft): Promise<View> {
  const existing = (await db.recipes.toArray()).find((recipe) => recipe.name.toLowerCase() === draft.name.trim().toLowerCase())
  let replaces = existing?.id ?? null
  let saving = false
  const inputs = new Map<ImportLine, HTMLInputElement>()
  const error = h('p', { className: 'error', role: 'alert' })
  const result = h('div', { 'aria-live': 'polite' })
  const name = h('input', { id: 'name', value: draft.name, autocomplete: 'off', maxLength: 120, oninput: () => { draft.name = name.value } })
  const portions = numberInput('portions', draft.portions, { oninput: () => { draft.portions = readNumber(portions, 0.1, 1000) || null; update() } })

  const showOpen = () => {
    const line = draft.lines.find(isOpen)
    if (!line) return
    const input = inputs.get(line)
    document.getElementById(`line-${draft.lines.indexOf(line)}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    input?.focus({ preventScroll: true })
  }
  function update(): void {
    const missing = draft.lines.filter(isOpen).length
    const ingredients = toIngredients(draft)
    result.replaceChildren(
      ...(ingredients.length > 0 && draft.portions ? [h('section', { className: 'card' }, nutrientSummary(perPortion(ingredients, draft.portions), missing > 0 ? ' je Portion bisher' : ' je Portion'))] : []),
      ...(missing > 0 ? [h('button', { type: 'button', className: 'notice warn open-lines', onclick: showOpen }, h('strong', {}, missing === 1 ? '1 Zutat noch offen' : `${missing} Zutaten noch offen`), icon('next'))] : []))
  }

  const choose = (line: ImportLine) => {
    const target = {
      kind: 'recipe' as const, depth: depth(), query: line.query,
      amountOf: (food: Food) => { const copy = { ...line }; setFood(copy, food); return copy.amount },
      add: (item: { key: string; name: string; unit: Food['unit']; amount: number; per: Food['per'] }) => {
        const usual = target.amountOf({ ...item, brand: '', portions: [], kind: 'product' })
        line.food = { key: item.key, name: item.name, unit: item.unit, per: item.per, brand: '', portions: [], kind: 'product' }
        line.rough = line.quantity.measure !== 'g' && usual === item.amount
        line.amount = item.amount
        line.chosen = true
      },
    }
    open(() => addView(target))
  }
  const take = (line: ImportLine, food: Food) => { setFood(line, food); line.chosen = true; refresh() }

  function row(line: ImportLine): HTMLElement {
    const { raw, food } = line
    const original = [raw.amount === null ? '' : toInput(raw.amount, 2), raw.unit ?? '', raw.name, raw.optional ? '(optional)' : ''].filter(Boolean).join(' ')
    const id = `line-${draft.lines.indexOf(line)}`
    const leaveOut = h('button', { type: 'button', className: 'chip-remove', 'aria-label': `${raw.name} weglassen`, onclick: () => { line.skipped = true; refresh() } }, icon('close'))
    if (!food) {
      return h('li', { id, className: 'open' }, h('span', {}, original), leaveOut,
        h('div', { className: 'chips' }, ...line.suggestions.map((item) => button(item.name, () => take(line, item))), iconButton('search', 'Suchen', () => choose(line))))
    }
    const energy = h('small')
    const amount = numberInput(`${id}-amount`, line.amount, { 'aria-label': `Menge ${food.name}`, placeholder: '?', oninput: () => {
      line.amount = readNumber(amount, 0, 100_000) || null
      line.rough = false
      line.chosen = true
      show()
      update()
    } })
    const show = () => {
      energy.textContent = [original, line.amount ? `${line.rough ? 'ca. ' : ''}${formatNutrient('kcal', scale(food.per, food.unit, line.amount).kcal)}` : 'Menge fehlt'].join(' · ')
      element.classList.toggle('open', isOpen(line))
    }
    inputs.set(line, amount)
    const element = h('li', { id }, h('button', { type: 'button', className: 'food-name', 'aria-label': `${food.name} ändern`, onclick: () => choose(line) }, food.name, energy), amount, h('span', {}, food.unit), leaveOut)
    show()
    return element
  }

  const save = async () => {
    if (saving) return
    if (!draft.name.trim()) { error.textContent = 'Bitte einen Namen eingeben.'; return name.focus() }
    if (!draft.portions || !readNumber(portions, 0.1, 1000)) { error.textContent = 'Bitte die Anzahl der Portionen eingeben.'; return portions.focus() }
    if (draft.lines.some(isOpen)) { error.textContent = 'Bitte die offenen Zutaten ergänzen oder weglassen.'; return showOpen() }
    if (toIngredients(draft).length === 0) return void (error.textContent = 'Es ist keine Zutat übrig.')
    saving = true
    try {
      const id = await saveImport(draft, replaces)
      latest = null
      backTo(depth() - 1)
      showToast('Rezept gespeichert', 'Eintragen', () => openFood(`recipe:${id}`, diaryNow()))
    } catch (reason) {
      saving = false
      error.textContent = `Speichern fehlgeschlagen: ${String(reason)}`
    }
  }

  update()
  const skipped = draft.lines.filter((line) => line.skipped)
  return {
    element: h('main', {}, header('Rezept prüfen', back),
      draft.image && h('img', { className: 'recipe-image', src: draft.image, alt: '' }),
      h('div', { className: 'text-field' }, h('label', { htmlFor: 'name' }, 'Name'), name),
      h('section', { className: 'card fields' }, field('Ergibt', portions, 'Port.')),
      result,
      h('h2', { className: 'group' }, 'Zutaten'),
      h('ul', { className: 'ingredients card import' }, ...draft.lines.filter((line) => !line.skipped).map(row)),
      skipped.length > 0 && h('h2', { className: 'group' }, 'Nicht gerechnet'),
      skipped.length > 0 && h('div', { className: 'chips' }, ...skipped.map((line) => iconButton('plus', line.raw.name, () => { line.skipped = false; refresh() }))),
      existing && choice('Rezept gibt es schon', [['replace', 'Ersetzen'], ['new', 'Zusätzlich speichern']], 'replace', (value) => { replaces = value === 'replace' ? existing.id : null }),
      error, h('div', { className: 'dock' }, button('Speichern', () => void save(), 'primary'))),
  }
}
