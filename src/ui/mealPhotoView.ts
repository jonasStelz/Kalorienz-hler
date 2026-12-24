import { isDay } from '../core/dates'
import { MAX_GRAMS, type Estimate, type Guess } from '../core/estimate'
import { dishParts, nameDish } from '../core/dish'
import { drinkUnit } from '../core/drinks'
import { emptyNutrients, findIssues, NUTRIENT_LABELS, NUTRIENTS } from '../core/nutrition'
import { addUp, scale } from '../core/totals'
import { correctionOf, latestCorrections } from '../data/corrections'
import { db, log, MEALS, newId, type Entry } from '../data/db'
import { estimateMeal, getKey } from '../data/gemini'
import { loadImage } from '../scan/decoder'
import { button, choice, field, h, iconButton, numberInput, pickImage, readNumber, toInput } from './dom'
import { FAILURES, keyView } from './keyView'
import { formatTotal, header, issueBox, MEAL_LABELS } from './labels'
import { back, backTo, replace, type View } from './router'
import type { Target } from './target'
import { showLearned } from './toast'

type DiaryTarget = Extract<Target, { kind: 'diary' }>

const MAX_SIDE = 1280

/** Takes a photo of a meal and has it estimated. The photo is only kept in memory and never stored. */
export function mealPhotoView(target: DiaryTarget): View {
  const key = getKey()
  if (!key) return keyView(() => replace(() => mealPhotoView(target)))
  let gone = false
  let request: AbortController | null = null
  let photo: HTMLCanvasElement | null = null
  const status = h('p', { role: 'status' }, 'Ganzen Teller schräg von oben')
  const stage = h('div', { className: 'photo-stage' })
  const retry = h('div', { className: 'stack', hidden: true })

  const review = (items: Estimate[], dish = '') => { const canvas = photo!; replace(() => estimateView(canvas, items, dish, target)) }
  const estimate = async () => {
    const current = request = new AbortController()
    retry.hidden = true
    cancel.hidden = false
    stage.classList.add('busy')
    const startedAt = performance.now()
    const showTime = () => {
      const seconds = Math.floor((performance.now() - startedAt) / 1000)
      status.textContent = `Wird geschätzt … ${seconds} s`
    }
    showTime()
    const clock = setInterval(showTime, 1000)
    const result = await latestCorrections().catch(() => [])
      .then((latest) => estimateMeal(photo!.toDataURL('image/jpeg', 0.85).split(',')[1]!, key, latest.map((item) => item.correction), current.signal))
      .catch((error: unknown) => ({ failure: 'answer' as const, detail: String(error) }))
      .finally(() => clearInterval(clock))
    const seconds = ((performance.now() - startedAt) / 1000).toFixed(1)
    void log('items' in result ? `Essensfoto: ${result.items.length} Speisen in ${seconds} s, ${result.model}` : `Essensfoto: ${result.failure} nach ${seconds} s ${result.detail}`)
    if (gone || current !== request) return
    cancel.hidden = true
    stage.classList.remove('busy')
    if ('items' in result) return review(result.items, result.dish)
    status.textContent = FAILURES[result.failure]
    retry.hidden = false
  }
  const load = async (file: File) => {
    request?.abort()
    request = null
    retry.hidden = true
    cancel.hidden = true
    stage.classList.remove('busy')
    status.textContent = 'Foto wird geladen …'
    try {
      const image = await loadImage(file)
      const factor = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight))
      // Redrawing also drops the metadata of the file, such as the place it was taken.
      const canvas = h('canvas', { className: 'meal-photo', width: Math.round(image.naturalWidth * factor), height: Math.round(image.naturalHeight * factor) })
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
      photo = canvas
      stage.replaceChildren(canvas)
    } catch {
      status.textContent = 'Dieses Bild ließ sich nicht öffnen. Bitte ein anderes wählen.'
      return
    }
    await estimate()
  }
  const cancel = button('Abbrechen', () => request?.abort())
  cancel.hidden = true
  retry.append(button('Noch einmal versuchen', () => void estimate(), 'primary'), button('Selbst eintragen', () => review([])))
  const camera = pickImage(true, (file) => void load(file))
  const gallery = pickImage(false, (file) => void load(file))
  return {
    element: h('main', {}, header('Essen fotografieren', back), stage, status, cancel, retry,
      h('div', { className: 'stack' }, iconButton('camera', 'Foto aufnehmen', () => camera.click(), 'primary'), iconButton('image', 'Galerie', () => gallery.click())),
      h('p', { className: 'muted' }, 'Foto und Korrekturen gehen an Google.'), camera, gallery),
    leave() { gone = true; request?.abort() },
  }
}

/** Every estimated food is checked and corrected here before it goes into the diary. */
function estimateView(photo: HTMLCanvasElement, items: Estimate[], dishName: string, target: DiaryTarget): View {
  let { meal } = target
  let saving = false
  const list = h('div')
  const total = h('p', { className: 'hero', 'aria-live': 'polite' })
  const error = h('p', { className: 'error', role: 'alert' })
  const date = h('input', { id: 'date', type: 'date', value: target.date, required: true })
  // Reads all fields of one food again and returns the first one that is not usable.
  const checks = new Map<Estimate, () => HTMLInputElement | null>()

  // Two or more foods become one dish. Drinks stay beside it.
  const parts = () => dishParts(items.map((item) => ({ ...item, amount: item.grams })))
  const dish = h('input', { id: 'dish', value: dishName, autocomplete: 'off', maxLength: 200 })
  const dishField = h('div', { className: 'text-field' }, h('label', { htmlFor: 'dish' }, 'Gericht'), dish)

  const update = () => { dishField.hidden = items.length < 2 || parts().length < 2; dish.placeholder = nameDish(parts()); total.replaceChildren(formatTotal('kcal', addUp(items.map((item) => scale(item.per, item.unit, item.grams))).kcal), h('small', {}, ' geschätzt')) }

  function card(item: Estimate, index: number): HTMLElement {
    const id = (name: string) => `${name}-${index}`
    const name = h('input', { id: id('name'), value: item.name, autocomplete: 'off', maxLength: 200, oninput: () => { item.name = name.value } })
    const grams = numberInput(id('grams'), item.grams || null, { oninput: () => {
      const value = readNumber(grams, 0.1, MAX_GRAMS)
      if (!value) return
      // The values belong to the amount, so they change with it.
      item.grams = value
      showValues()
      update()
    } })
    const problems = h('div')
    const inputs = NUTRIENTS.map((key) => {
      const input = numberInput(id(key), null, { placeholder: 'unbekannt', oninput: () => {
        const value = readNumber(input, 0, 50_000)
        if (value === undefined) return
        item.per[key] = value === null || !item.grams ? null : (value / item.grams) * 100
        showProblems()
        update()
      } })
      return [key, input] as const
    })
    const showProblems = () => problems.replaceChildren(...[issueBox(findIssues(item.per, item.unit))].filter((box) => box !== null))
    const showValues = () => {
      const values = scale(item.per, item.unit, item.grams)
      for (const [key, input] of inputs) input.value = toInput(values[key], key === 'kcal' ? 0 : key === 'salt' ? 2 : 1)
      showProblems()
    }
    showValues()
    checks.set(item, () => {
      if (!name.value.trim()) return name
      if (!readNumber(grams, 0.1, MAX_GRAMS)) return grams
      return inputs.find(([, input]) => readNumber(input, 0, 50_000) === undefined)?.[1] ?? null
    })
    const [energy, ...others] = inputs.map(([key, input]) => field(NUTRIENT_LABELS[key], input, key === 'kcal' ? 'kcal' : 'g'))
    return h('section', { className: 'card' },
      h('div', { className: 'text-field' }, h('label', { htmlFor: id('name') }, 'Speise'), name),
      field('Menge', grams, item.unit), energy!,
      h('details', {}, h('summary', {}, 'Weitere Nährwerte'), ...others), problems,
      iconButton('trash', 'Entfernen', () => { items.splice(items.indexOf(item), 1); show() }, 'quiet'))
  }

  function show(): void {
    checks.clear()
    list.replaceChildren(...items.map(card))
    update()
  }
  const guesses = new Map(items.map((item): [Estimate, Guess] => [item, { name: item.name, grams: item.grams, kcal: item.per.kcal }]))
  if (items.length === 0) items.push({ name: '', grams: 0, unit: 'g', per: emptyNutrients() })
  show()

  const save = async () => {
    if (saving) return
    if (items.length === 0) return void (error.textContent = 'Bitte mindestens eine Speise eintragen.')
    for (const item of items) {
      const wrong = checks.get(item)!()
      if (!wrong) continue
      error.textContent = 'Bitte bei jeder Speise Name und Menge prüfen.'
      wrong.closest('details')?.setAttribute('open', '')
      return wrong.focus()
    }
    if (!isDay(date.value)) return date.focus()
    saving = true
    const now = Date.now()
    const inDish = parts().length > 1 ? { id: newId(), name: dish.value.trim() || nameDish(parts()) } : null
    const entries = items.map((item, index): Entry => ({
      id: newId(), date: date.value, meal, key: `photo:${newId()}`, name: item.name.trim(), unit: drinkUnit(item), amount: item.grams, per: item.per, createdAt: now + index, estimated: true, guess: guesses.get(item) ?? null,
      ...(inDish && drinkUnit(item) !== 'ml' && { dish: inDish }),
    }))
    await db.entries.bulkAdd(entries)
    backTo(target.depth)
    showLearned(entries.filter(correctionOf).map((entry) => entry.id))
  }

  return {
    element: h('main', {}, header('Schätzung prüfen', back), photo, total,
      h('p', { className: 'notice warn' }, 'Nur geschätzt. Mengen bitte prüfen.'),
      dishField, list, iconButton('plus', 'Speise', () => { items.push({ name: '', grams: 0, unit: 'g', per: emptyNutrients() }); show() }),
      choice('Mahlzeit', MEALS.map((key) => [key, MEAL_LABELS[key]]), meal, (value) => { meal = value }),
      h('div', { className: 'date-row' }, h('label', { htmlFor: 'date' }, 'Tag'), date),
      error, h('div', { className: 'stack' }, button('Ins Tagebuch', () => void save(), 'primary'))),
  }
}
