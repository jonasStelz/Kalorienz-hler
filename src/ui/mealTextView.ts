import { getKey } from '../data/gemini'
import { h, iconButton } from './dom'
import { estimateView, estimator, type DiaryTarget } from './estimateView'
import { keyView } from './keyView'
import { header } from './labels'
import { back, open, replace, type View } from './router'

const MAX_LENGTH = 500

/** The words hop one after the other while they are estimated. */
const hoppingWords = (text: string) => text.split(/\s+/).flatMap((word, index) => {
  const element = h('span', {}, word)
  element.style.animationDelay = `${(index % 12) * 0.13}s`
  return [element, ' ']
})

/** The words stay when the person comes back from the estimate to change them. */
export interface MealText { text: string; /** Estimate at once, without another tap. */ start?: boolean }

/** A field for the person's own words. Enter estimates. */
export const wordsField = (draft: { text: string }, props: Record<string, unknown>, onChange: () => void, onEnter: () => void): HTMLTextAreaElement => {
  const field = h('textarea', {
    maxLength: MAX_LENGTH, value: draft.text, enterKeyHint: 'go', ...props,
    oninput: () => { draft.text = field.value; onChange() },
    onkeydown: (event: KeyboardEvent) => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); onEnter() } },
  })
  return field
}

/** Has a meal estimated from a description such as "halbe Semmel mit Butter und Marmelade". */
export function mealTextView(target: DiaryTarget, draft: MealText = { text: '' }): View {
  const key = getKey()
  if (!key) return keyView(() => replace(() => mealTextView(target, draft)))
  const text = wordsField(draft, { className: 'meal-text', rows: 3, placeholder: 'z. B. Nudeln mit Tomatensoße', 'aria-label': 'Was hast du gegessen?', 'data-focus': draft.text === '' }, () => update(), () => estimate())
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
  return {
    element: h('main', {}, header('Essen beschreiben', back), stage, status, cancel, retry,
      h('div', { className: 'stack' }, go), h('p', { className: 'muted' }, 'Text und Korrekturen gehen an Google.')),
    leave: () => stop(),
  }
}
