import type { Meal } from '../data/db'
import { getKey } from '../data/gemini'
import { h, iconButton } from './dom'
import { estimateView, estimator, type DiaryTarget } from './estimateView'
import { keyView } from './keyView'
import { header } from './labels'
import { back, open, replace, type View } from './router'

const MAX_LENGTH = 500

const EXAMPLES: Record<Meal, string[]> = {
  breakfast: ['2 Eier mit Schnittlauchbrot', 'Müsli mit Joghurt und Banane', 'Topfenbrot und ein Häferl Kakao'],
  lunch: ['Schnitzel mit Erdäpfelsalat', 'großer Teller Spaghetti Bolognese', 'Käsespätzle mit grünem Salat'],
  dinner: ['2 Scheiben Brot mit Käse und Gurkerl', 'halbe Pizza Salami', 'Erdäpfelsuppe mit einer Semmel'],
  snack: ['Apfel und eine Handvoll Nüsse', '3 Kekse und ein Cappuccino', 'ein Stück Apfelstrudel'],
}

/** Writes one example after the other into the empty field. Returns the cleanup. */
function showExamples(field: HTMLTextAreaElement, examples: string[]): () => void {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  let index = Math.floor(Math.random() * examples.length)
  let length = 0
  let timer = 0
  const step = () => {
    const example = examples[index]!
    length = still ? example.length : length + 1
    field.placeholder = example.slice(0, length)
    const done = length >= example.length
    if (done) { index = (index + 1) % examples.length; length = 0 }
    timer = window.setTimeout(step, done ? 2600 : 45)
  }
  step()
  return () => clearTimeout(timer)
}

/** The words hop one after the other while they are estimated. */
const hoppingWords = (text: string) => text.split(/\s+/).flatMap((word, index) => {
  const element = h('span', {}, word)
  element.style.animationDelay = `${(index % 12) * 0.13}s`
  return [element, ' ']
})

/** The words stay when the person comes back from the estimate to change them. */
export interface MealText { text: string; /** Estimate at once, without another tap. */ start?: boolean }

/** Has a meal estimated from a description such as "halbe Semmel mit Butter und Marmelade". */
export function mealTextView(target: DiaryTarget, draft: MealText = { text: '' }): View {
  const key = getKey()
  if (!key) return keyView(() => replace(() => mealTextView(target, draft)))
  const text = h('textarea', {
    className: 'meal-text', rows: 3, maxLength: MAX_LENGTH, value: draft.text, 'aria-label': 'Was hast du gegessen?', enterKeyHint: 'go', 'data-focus': draft.text === '',
    oninput: () => { draft.text = text.value; update() },
    onkeydown: (event: KeyboardEvent) => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); estimate() } },
  })
  const words = h('div', { className: 'hopping', 'aria-hidden': 'true' })
  const stage = h('div', { className: 'text-stage' }, text, words)
  const { status, cancel, retry, run, stop } = estimator(key, '', stage, (items, dish) => open(() => estimateView(h('p', { className: 'meal-words' }, `„${draft.text.trim()}“`), items, dish, target)))
  const go = iconButton('check', 'Schätzen', () => estimate(), 'primary')
  // Another text needs another estimate, so the old one and its failure no longer count.
  const update = () => { stop(); go.hidden = false; go.disabled = draft.text.trim().length < 2 }
  const estimate = () => {
    if (go.disabled) return
    text.blur()
    words.replaceChildren(...hoppingWords(draft.text.trim()))
    // Cancelling and trying again have their own buttons.
    go.hidden = true
    void run({ text: draft.text.trim() })
  }
  update()
  if (draft.start) { draft.start = false; estimate() }
  const stopExamples = showExamples(text, EXAMPLES[target.meal])
  return {
    element: h('main', {}, header('Essen beschreiben', back), stage, status, cancel, retry,
      h('div', { className: 'stack' }, go), h('p', { className: 'muted' }, 'Text und Korrekturen gehen an Google.')),
    leave: () => { stopExamples(); stop() },
  }
}
