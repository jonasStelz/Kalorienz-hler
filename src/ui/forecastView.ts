import { addDays, fromDay, toDay, type Day } from '../core/dates'
import { DEFICIT_STEP, daysToLose, lossAfter, lowestWeight, maxDeficit } from '../core/forecast'
import { bodyError, energyNeed, KCAL_PER_KG, MIN_KCAL, PAL_LEVELS, type Body, type Profile } from '../core/goals'
import type { Point } from '../core/stats'
import { getGoals } from '../data/days'
import { db, getSetting, setSetting } from '../data/db'
import { openWeightSheet } from './addSheet'
import { chart } from './chart'
import { choice, field, formatNumber, h, numberInput, readNumber } from './dom'
import { icon } from './icons'
import { header } from './labels'
import { back, refresh, type View } from './router'

interface Saved { deficit: number | null; targetKg: number | null }
const MONTHS = { '3': '3 Monate', '6': '6 Monate', '12': '1 Jahr' }
type Months = keyof typeof MONTHS
let months: Months = '6'

const SMALLEST = 100
const COMPARED = [250, 500, 750, 1000]
const daysOf = (count: number) => Math.round((count * 365) / 12)
const kilos = (value: number) => `${formatNumber(value, 1)} kg`
const date = (day: Day, options: Intl.DateTimeFormatOptions) => fromDay(day).toLocaleDateString('de-DE', options)

/** Asks for what the formula needs. The weight comes from the diary once there is one. */
function bodyForm(saved: Partial<Profile>, recordedKg: number | undefined, today: Day): HTMLElement {
  let sex = saved.sex
  const birthYear = numberInput('birth-year', saved.birthYear, { inputMode: 'numeric' })
  const heightCm = numberInput('height', saved.heightCm)
  const weightKg = numberInput('profile-weight', recordedKg ?? saved.weightKg)
  const pal = h('select', { id: 'pal' }, ...PAL_LEVELS.map(([value, text]) => h('option', { value: String(value), selected: value === (saved.pal ?? 1.4) }, text)))
  const error = h('p', { className: 'error', role: 'alert' })
  const save = async (event: Event) => {
    event.preventDefault()
    if (!sex) return void (error.textContent = 'Bitte Frau oder Mann wählen.')
    const read = (input: HTMLInputElement) => readNumber(input) ?? NaN
    const body: Body = { sex, birthYear: read(birthYear), heightCm: read(heightCm), weightKg: recordedKg ?? read(weightKg), pal: Number(pal.value) }
    const problem = bodyError(body, new Date().getFullYear())
    if (problem) return void (error.textContent = problem)
    await setSetting('profile', { weeklyKg: 0, carbsPercent: 50, proteinPercent: 20, fatPercent: 30, ...saved, ...body })
    refresh()
  }
  return h('form', { noValidate: true, onsubmit: (event: Event) => void save(event) },
    choice<Profile['sex'] | ''>('Geschlecht für die Formel', [['f', 'Frau'], ['m', 'Mann']], sex ?? '', (value) => { if (value) sex = value }),
    field('Geburtsjahr', birthYear), field('Größe', heightCm, 'cm'),
    recordedKg === undefined ? field('Gewicht', weightKg, 'kg')
      : h('button', { type: 'button', className: 'with-icon', onclick: () => void openWeightSheet(today) }, icon('scale'), `Gewicht ${kilos(recordedKg)}`),
    h('div', { className: 'text-field' }, h('label', { htmlFor: 'pal' }, 'Alltag'), pal),
    error, h('button', { type: 'submit', className: 'primary' }, 'Berechnen'))
}

const explanation = () => h('details', {}, h('summary', {}, 'So wird gerechnet'),
  h('p', {}, 'Dein Bedarf kommt aus Geschlecht, Alter, Größe, Gewicht und Alltag, wie bei den Zielen.'),
  h('p', {}, `Für 1 kg werden ${formatNumber(KCAL_PER_KG, 0)} kcal angesetzt. Je leichter du wirst, desto weniger brauchst du, etwa 24 kcal am Tag je kg. Bei gleichem Essen wird die Abnahme deshalb langsamer.`),
  h('p', {}, `Untergrenze beim Essen: ${formatNumber(MIN_KCAL.f, 0)} kcal (Frau), ${formatNumber(MIN_KCAL.m, 0)} kcal (Mann). Gerechnet wird bis zum Normalgewicht (BMI 18,5) und höchstens 3 Jahre weit.`),
  h('p', {}, 'Das ist eine Schätzung. In den ersten Wochen schwankt das Gewicht durch Wasser, und einzelne Menschen weichen deutlich ab. Sie gilt nicht in Schwangerschaft und Stillzeit und ersetzt keinen ärztlichen Rat.'))

/** When how much weight would be lost with which daily deficit. */
export async function forecastView(): Promise<View> {
  const [profile, stored, goals, weight] = await Promise.all([
    getSetting<Partial<Profile>>('profile', {}), getSetting<Saved>('forecast', { deficit: null, targetKg: null }), getGoals(), db.weights.orderBy('date').last()])
  const today = toDay()
  const year = new Date().getFullYear()
  const body = { ...profile, weightKg: weight?.kg ?? profile.weightKg } as Body
  const form = bodyForm(profile, weight?.kg, today)
  const page = (...content: (Node | false)[]): View => ({ element: h('main', {}, header('Prognose', back), ...content) })
  if (!body.sex || bodyError(body, year) !== null) return page(h('section', { className: 'card' }, h('h2', {}, 'Körperdaten'), form))

  const bodyCard = h('section', { className: 'card' }, h('details', {},
    h('summary', {}, `${body.sex === 'm' ? 'Mann' : 'Frau'}, ${year - body.birthYear} Jahre, ${formatNumber(body.heightCm, 0)} cm, ${kilos(body.weightKg)}`), form))
  const most = maxDeficit(body, year)
  if (most < SMALLEST) return page(h('p', { className: 'notice warn' }, body.weightKg <= lowestWeight(body.heightCm) ? 'Dein Gewicht liegt an der Grenze zum Untergewicht. Abnehmen wird deshalb nicht berechnet.'
    : `Dein Bedarf liegt schon nahe an der Untergrenze von ${formatNumber(MIN_KCAL[body.sex], 0)} kcal. Ein Defizit wird deshalb nicht berechnet.`), bodyCard)

  const { total } = energyNeed(body, year)
  const lowest = lowestWeight(body.heightCm)
  const room = body.weightKg - lowest
  // Without an own choice the deficit of the daily goal is the best guess.
  const fromGoal = goals.kcal !== null && total - goals.kcal >= SMALLEST ? total - goals.kcal : 500
  let deficit = Math.min(most, Math.max(SMALLEST, Math.round((stored.deficit ?? fromGoal) / DEFICIT_STEP) * DEFICIT_STEP))
  let targetKg = stored.targetKg
  const save = () => void setSetting('forecast', { deficit, targetKg } satisfies Saved)

  const hero = h('section', { className: 'hero forecast-hero', 'aria-live': 'polite' })
  const stage = h('div')
  const table = h('div')
  const amount = h('strong')
  const food = h('p', { className: 'muted' })
  const slider = h('input', { type: 'range', className: 'slider', min: String(SMALLEST), max: String(most), step: String(DEFICIT_STEP), 'aria-label': 'Defizit am Tag in kcal' })
  slider.value = String(deficit)
  const target = numberInput('target-weight', targetKg)
  const error = h('p', { className: 'error', role: 'alert' })

  const draw = () => {
    const goalKg = targetKg !== null && targetKg < body.weightKg ? targetKg : null
    const end = daysOf(Number(months))
    const lost = Math.min(room, lossAfter(deficit, end))
    slider.setAttribute('aria-valuetext', `${deficit} kcal`)
    amount.textContent = `${formatNumber(deficit, 0)} kcal`
    food.replaceChildren('Essen: ', h('strong', {}, `${formatNumber(Math.round((total - deficit) / 10) * 10, 0)} kcal`), ` am Tag, Bedarf ${formatNumber(Math.round(total / 10) * 10, 0)} kcal`)

    const reach = goalKg === null ? null : daysToLose(body.weightKg - goalKg, deficit)
    hero.replaceChildren(h('p', {}, `in ${months === '12' ? '1 Jahr' : `${months} Monaten`}`), h('p', { className: 'big' }, `−${kilos(lost)}`),
      h('p', {}, 'ca. ', h('strong', {}, kilos(body.weightKg - lost)), ` am ${date(addDays(today, end), { day: 'numeric', month: 'long', year: 'numeric' })}`),
      targetKg !== null && goalKg === null ? h('p', { className: 'reach' }, icon('check'), `${kilos(targetKg)} erreicht`) : '',
      ...(goalKg === null ? [] : [h('p', { className: 'reach' }, icon('target'), reach === null ? `${kilos(goalKg)}: mehr Defizit nötig` : `${kilos(goalKg)} ca. am ${date(addDays(today, reach), { day: 'numeric', month: 'short', year: 'numeric' })}`)]))

    const points = Array.from({ length: 13 }, (_, index): Point => {
      const days = Math.round((end * index) / 12)
      const day = addDays(today, days)
      return { day, label: date(day, { day: 'numeric', month: 'numeric' }), title: date(day, { day: 'numeric', month: 'long', year: 'numeric' }), value: body.weightKg - Math.min(room, lossAfter(deficit, days)), partial: false }
    })
    stage.replaceChildren(chart(points, { kind: 'line', goal: goalKg, format: kilos, name: 'Gewicht laut Prognose' }))

    const columns = goalKg === null ? [1, 3, 6, 12] : [3, 6, 12]
    const rows = [...new Set([...COMPARED.filter((value) => value <= most), deficit])].sort((a, b) => a - b)
    table.replaceChildren(h('table', { className: 'compare' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'kcal'), ...columns.map((count) => h('th', { scope: 'col' }, count === 12 ? '1 Jahr' : `${count} Mon.`)), goalKg !== null && h('th', { scope: 'col' }, kilos(goalKg)))),
      h('tbody', {}, ...rows.map((value) => {
        const days = goalKg === null ? null : daysToLose(body.weightKg - goalKg, value)
        return h('tr', { className: value === deficit ? 'chosen' : '' }, h('th', { scope: 'row' }, `−${formatNumber(value, 0)}`),
          ...columns.map((count) => h('td', {}, `−${formatNumber(Math.min(room, lossAfter(value, daysOf(count))), 1)}`)),
          goalKg !== null && h('td', {}, days === null ? '–' : date(addDays(today, days), { month: 'short', year: '2-digit' })))
      }))))
  }
  slider.addEventListener('input', () => { deficit = Number(slider.value); draw() })
  slider.addEventListener('change', save)
  target.addEventListener('input', () => {
    const value = readNumber(target, lowest, body.weightKg)
    if (value !== undefined) error.textContent = ''
    targetKg = value ?? null
    if (value !== undefined) save()
    draw()
  })
  // Only once the number is complete, not after its first digit.
  target.addEventListener('change', () => {
    if (readNumber(target, lowest, body.weightKg) === undefined) error.textContent = `Bitte ${formatNumber(Math.ceil(lowest * 10) / 10, 1)} bis ${kilos(body.weightKg)} eingeben.`
  })
  draw()

  return page(hero,
    h('section', { className: 'card' },
      h('div', { className: 'card-head slider-head' }, h('h2', {}, 'Defizit am Tag'), amount), slider, food,
      field('Zielgewicht', target, 'kg'), error),
    h('section', { className: 'card' }, choice('Zeitraum', Object.entries(MONTHS) as [Months, string][], months, (value) => { months = value; draw() }), stage),
    h('section', { className: 'card' }, h('div', { className: 'card-head' }, h('h2', {}, 'Defizite im Vergleich'), h('span', { className: 'muted' }, 'in kg')), table),
    bodyCard, explanation())
}
