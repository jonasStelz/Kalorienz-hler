import { computeGoals, KCAL_PER_KG, MIN_KCAL, PAL_LEVELS, SATURATED_PERCENT, type Goals, type Profile } from '../core/goals'
import { IN_GOAL } from '../core/status'
import { getGoals } from '../data/days'
import { db, getSetting, setSetting } from '../data/db'
import { choice, confirmButton, field, formatNumber, h, numberInput, readNumber, toInput } from './dom'
import { header } from './labels'
import { back, type View } from './router'

export async function goalsView(): Promise<View> {
  const [goals, saved, weight] = await Promise.all([getGoals(), getSetting<Partial<Profile>>('profile', {}), db.weights.orderBy('date').last()])
  const inputs = {
    kcal: numberInput('goal-kcal', goals.kcal), carbs: numberInput('goal-carbs', goals.carbs), protein: numberInput('goal-protein', goals.protein),
    fat: numberInput('goal-fat', goals.fat), water: numberInput('goal-water', goals.water),
  }
  const addActivity = h('input', { id: 'add-activity', type: 'checkbox', checked: goals.addActivity })
  const message = h('p', { className: 'error', role: 'alert' })
  const energyHint = h('p', { className: 'muted', 'aria-live': 'polite' })
  const checkEnergy = () => {
    const [kcal, carbs, protein, fat] = [inputs.kcal, inputs.carbs, inputs.protein, inputs.fat].map((input) => readNumber(input))
    energyHint.textContent = kcal && carbs != null && protein != null && fat != null
      ? `Die Makros ergeben zusammen ${formatNumber(carbs * 4 + protein * 4 + fat * 9, 0)} kcal.` : ''
  }
  for (const input of Object.values(inputs)) input.addEventListener('input', checkEnergy)
  checkEnergy()

  const save = async (event: Event) => {
    event.preventDefault()
    const next = { addActivity: addActivity.checked } as Goals
    for (const key of ['kcal', 'carbs', 'protein', 'fat', 'water'] as const) {
      const value = readNumber(inputs[key], 1, key === 'water' ? 10_000 : key === 'kcal' ? 10_000 : 1500)
      if (value === undefined) return void (message.textContent = 'Bitte die markierten Felder prüfen.')
      next[key] = value
    }
    await setSetting('goals', next)
    back()
  }

  let sex: Profile['sex'] = saved.sex ?? 'f'
  const birthYear = numberInput('birth-year', saved.birthYear, { inputMode: 'numeric' })
  const heightCm = numberInput('height', saved.heightCm)
  const weightKg = numberInput('profile-weight', weight?.kg ?? saved.weightKg)
  const pal = h('select', { id: 'pal' }, ...PAL_LEVELS.map(([value, text]) => h('option', { value: String(value), selected: value === (saved.pal ?? 1.4) }, `${text} (${formatNumber(value, 1)})`)))
  const weeklyKg = h('select', { id: 'weekly' }, ...[-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5].map((value) =>
    h('option', { value: String(value), selected: value === (saved.weeklyKg ?? 0) }, value === 0 ? 'Gewicht halten' : `${formatNumber(Math.abs(value), 2)} kg pro Woche ${value < 0 ? 'abnehmen' : 'zunehmen'}`)))
  const carbsPercent = numberInput('percent-carbs', saved.carbsPercent ?? 50)
  const proteinPercent = numberInput('percent-protein', saved.proteinPercent ?? 20)
  const fatPercent = numberInput('percent-fat', saved.fatPercent ?? 30)
  const outcome = h('div', { 'aria-live': 'polite' })
  const compute = async (event: Event) => {
    event.preventDefault()
    const read = (input: HTMLInputElement) => readNumber(input) ?? NaN
    const profile: Profile = {
      sex, birthYear: read(birthYear), heightCm: read(heightCm), weightKg: read(weightKg), pal: Number(pal.value), weeklyKg: Number(weeklyKg.value),
      fatPercent: read(fatPercent), carbsPercent: read(carbsPercent), proteinPercent: read(proteinPercent),
    }
    const answer = computeGoals(profile, new Date().getFullYear(), goals)
    if ('error' in answer) return outcome.replaceChildren(h('p', { className: 'error' }, answer.error))
    await setSetting('profile', profile)
    for (const key of ['kcal', 'carbs', 'protein', 'fat'] as const) inputs[key].value = toInput(answer.goals[key])
    checkEnergy()
    outcome.replaceChildren(
      h('p', {}, `Ruheumsatz ${formatNumber(answer.resting, 0)} kcal, Gesamtumsatz ${formatNumber(answer.total, 0)} kcal, Tagesziel ${formatNumber(answer.goals.kcal!, 0)} kcal.`),
      ...answer.notes.map((note) => h('p', { className: 'notice warn' }, note)),
      h('p', { className: 'muted' }, 'Oben übernommen. Jetzt speichern.'))
    message.textContent = ''
  }

  return {
    element: h('main', {}, header('Ziele', back),
      h('form', { noValidate: true, onsubmit: (event: Event) => void save(event) },
        h('section', { className: 'card fields' }, field('Energie', inputs.kcal, 'kcal'), field('Kohlenhydrate', inputs.carbs, 'g'), field('Eiweiß', inputs.protein, 'g'), field('Fett', inputs.fat, 'g'), field('Wasser', inputs.water, 'ml')), energyHint,
        h('label', { className: 'check-row' }, addActivity, h('span', {}, 'Sport zum Tagesziel dazurechnen')),
        message, h('button', { type: 'submit', className: 'primary' }, 'Ziele speichern')),
      h('h2', { className: 'group' }, 'Aus Körperdaten berechnen'), h('section', { className: 'card' },
        h('form', { noValidate: true, onsubmit: (event: Event) => void compute(event) },
          choice('Geschlecht für die Formel', [['f', 'Frau'], ['m', 'Mann']], sex, (value) => { sex = value }),
          field('Geburtsjahr', birthYear), field('Größe', heightCm, 'cm'), field('Gewicht', weightKg, 'kg'),
          h('div', { className: 'text-field' }, h('label', { htmlFor: 'pal' }, 'Alltag'), pal),
          h('div', { className: 'text-field' }, h('label', { htmlFor: 'weekly' }, 'Wunsch'), weeklyKg),
          h('p', {}, 'Verteilung der Energie'),
          field('Kohlenhydrate', carbsPercent, '%'), field('Eiweiß', proteinPercent, '%'), field('Fett', fatPercent, '%'),
          h('button', { type: 'submit' }, 'Berechnen')), outcome,
        h('details', {}, h('summary', {}, 'So wird gerechnet'),
          h('p', {}, 'Ruheumsatz nach Mifflin und St Jeor (1990):'),
          h('p', { className: 'formula' }, '10 × Gewicht in kg + 6,25 × Größe in cm − 5 × Alter + 5 (Mann) oder − 161 (Frau)'),
          h('p', {}, 'Gesamtumsatz = Ruheumsatz × Aktivitätsfaktor. Der Faktor steht bei der Auswahl in Klammern. Das Alter ist das laufende Jahr minus Geburtsjahr.'),
          h('p', {}, `Für 1 kg Körpergewicht werden ${formatNumber(KCAL_PER_KG, 0)} kcal angesetzt. 0,5 kg pro Woche sind also 550 kcal am Tag.`),
          h('p', {}, 'Gramm: Kohlenhydrate und Eiweiß 4 kcal/g, Fett 9 kcal/g.'),
          h('p', {}, `Grenze für gesättigte Fettsäuren: ${SATURATED_PERCENT} % der Energie des Tagesziels, nach der WHO.`),
          h('p', {}, `Untergrenze für den Vorschlag: ${formatNumber(MIN_KCAL.f, 0)} kcal (Frau), ${formatNumber(MIN_KCAL.m, 0)} kcal (Mann).`),
          h('p', {}, 'Sport ist im Faktor schon enthalten. Rechne ihn nur dazu, wenn du deinen Alltag ohne Sport gewählt hast.'),
          h('p', {}, `Als „im Ziel“ zählt ein Tag mit ${IN_GOAL.from * 100} bis ${IN_GOAL.to * 100} % des Tagesziels.`),
          h('p', {}, 'Das ist eine Schätzung, einzelne Menschen weichen deutlich ab. Sie gilt nicht in Schwangerschaft und Stillzeit und ersetzt keinen ärztlichen Rat.'))),
      goals.kcal !== null && confirmButton('Ziele löschen', 'Wirklich löschen?', () => void db.settings.delete('goals').then(back))),
  }
}
