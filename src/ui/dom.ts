import { parseDecimal } from '../core/nutrition'
import { icon, type IconName } from './icons'

type Child = Node | string | null | false | undefined
type Props = Record<string, unknown>

/** Creates an element. Text always goes through text nodes, so remote data cannot inject markup. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue
    if (key.startsWith('on')) element.addEventListener(key.slice(2), value as EventListener)
    else if (key in element && !key.includes('-') && key !== 'list') (element as unknown as Props)[key] = value
    else element.setAttribute(key, value === true ? '' : String(value))
  }
  element.append(...children.filter((child): child is Node | string => child !== null && child !== false && child !== undefined && child !== ''))
  return element
}

export const formatNumber = (value: number, digits: number) => value.toLocaleString('de-DE', { maximumFractionDigits: digits })
/** For input fields: decimal comma, no thousands separator. */
export const toInput = (value: number | null | undefined, digits = 3) =>
  value === null || value === undefined ? '' : value.toLocaleString('de-DE', { maximumFractionDigits: digits, useGrouping: false })

export const button = (label: string, onclick: (event: Event) => void, className = '') =>
  h('button', { type: 'button', className, onclick }, label)

/** A button with a picture before its word. */
export const iconButton = (name: IconName, label: string, onclick: (event: Event) => void, className = '') =>
  h('button', { type: 'button', className: `with-icon ${className}`, onclick }, icon(name), h('span', {}, label))

/** Asks once more on the same button before something is lost. */
export function confirmButton(label: string, question: string, onConfirm: () => void, name: IconName = 'trash'): HTMLButtonElement {
  let armed = false
  const element = iconButton(name, label, () => {
    if (armed) return onConfirm()
    armed = true
    element.lastElementChild!.textContent = question
    element.classList.add('danger')
    setTimeout(() => { armed = false; element.lastElementChild!.textContent = label; element.classList.remove('danger') }, 4000)
  }, 'quiet')
  return element
}

/** Reads a number field. Returns undefined and marks the field if the input is not usable. */
export function readNumber(input: HTMLInputElement, min = 0, max = 1e6): number | null | undefined {
  const value = parseDecimal(input.value)
  const bad = value !== null && (Number.isNaN(value) || value < min || value > max)
  input.setAttribute('aria-invalid', String(bad))
  return bad ? undefined : value
}

export const numberInput = (id: string, value: number | null | undefined, props: Props = {}) =>
  h('input', { id, inputMode: 'decimal', autocomplete: 'off', value: toInput(value), ...props })

export const field = (label: string, input: HTMLElement, unit = '', hint = '') =>
  h('div', { className: 'field' }, h('label', { htmlFor: input.id }, label, hint && h('small', {}, hint)), input, h('span', {}, unit))

/** Runs once the element is on the page and has its size. */
export function onLayout(element: HTMLElement, callback: () => void): void {
  const observer = new ResizeObserver(() => { if (element.clientWidth > 0) { observer.disconnect(); callback() } })
  observer.observe(element)
}

/** A row of buttons of which one is chosen. */
export function choice<T extends string>(label: string, options: [T, string][], chosen: T, onChoose: (value: T) => void): HTMLElement {
  return h('div', { className: 'segments', role: 'group', 'aria-label': label }, ...options.map(([value, text]) =>
    h('button', { type: 'button', 'aria-pressed': String(value === chosen), onclick: (event: Event) => {
      const self = event.currentTarget as HTMLElement
      for (const other of self.parentElement!.children) other.setAttribute('aria-pressed', String(other === self))
      onChoose(value)
    } }, text)))
}

/** Opens a native picker. With capture, phones go straight to the rear camera. */
export function pickImage(capture: boolean, onFile: (file: File) => void, onCancel?: () => void): HTMLInputElement {
  return h('input', {
    type: 'file', accept: 'image/*', className: 'visually-hidden', capture: capture ? 'environment' : undefined, oncancel: onCancel,
    onchange: (event: Event) => {
      const input = event.target as HTMLInputElement
      const file = input.files?.[0]
      input.value = ''
      if (file) onFile(file)
    },
  })
}
