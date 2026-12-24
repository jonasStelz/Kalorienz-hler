import { forgetCorrections } from '../data/corrections'
import { button, h } from './dom'

let current: { element: HTMLElement; timer: number } | null = null

/** Short message with one action, for example to undo. */
export function showToast(text: string, label: string, action: () => void): void {
  hideToast()
  const element = h('div', { className: 'toast', role: 'status' }, h('span', {}, text), button(label, () => { hideToast(); action() }))
  document.body.append(element)
  current = { element, timer: window.setTimeout(hideToast, 6000) }
}

export function hideToast(): void {
  if (!current) return
  clearTimeout(current.timer)
  current.element.remove()
  current = null
}

/** Says that corrected estimates help with the next photo, and lets the person refuse that. */
export function showLearned(ids: string[]): void {
  if (ids.length > 0) showToast('Fürs nächste Foto gemerkt', 'Nicht merken', () => void forgetCorrections(ids))
}
