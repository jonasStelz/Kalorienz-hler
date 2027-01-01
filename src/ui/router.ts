import { toDay } from '../core/dates'
import { h } from './dom'
import { icon } from './icons'
import { transition } from './motion'

/** A view returns its element and an optional cleanup (e.g. switching off the camera). */
export interface View { element: HTMLElement; leave?: () => void }
export type ViewFactory = () => View | Promise<View>

const stack: ViewFactory[] = []
let current: View | null = null
let rendering = 0

/** A panel over the current view. It has its own history entry, so the back gesture closes it. */
let sheet: HTMLDialogElement | null = null
let afterSheet: (() => void) | null = null

function removeSheet(): boolean {
  if (!sheet) return false
  const old = sheet
  sheet = null
  old.close()
  old.remove()
  return true
}

/** Shows a panel, or replaces the content of the open one. */
export function openSheet(title: string, ...content: (Node | false | null)[]): void {
  const inner = h('div', { className: 'sheet-body' },
    h('div', { className: 'sheet-head' }, h('h2', {}, title), h('button', { type: 'button', className: 'round', 'aria-label': 'Schließen', onclick: () => closeSheet() }, icon('close'))), ...content)
  if (sheet) return sheet.replaceChildren(inner)
  const dialog = h('dialog', { className: 'sheet', 'aria-label': title }, inner)
  dialog.addEventListener('click', (event) => { if (event.target === dialog) closeSheet() })
  // The browser closes it on Escape or the Android back gesture.
  dialog.addEventListener('close', () => { if (sheet === dialog) closeSheet() })
  sheet = dialog
  document.body.append(dialog)
  history.pushState({ depth: stack.length }, '')
  dialog.showModal()
}

/** Closes the panel, then runs the callback. */
export function closeSheet(then?: () => void): void {
  if (!sheet) return then?.()
  afterSheet = then ?? null
  history.back()
}

async function render(keepScroll = false, direction: 'forward' | 'back' | 'swap' | 'none' = 'swap'): Promise<void> {
  const token = ++rendering
  const scroll = keepScroll ? window.scrollY : 0
  if (!keepScroll) { current?.leave?.(); current = null }
  const view = await stack.at(-1)!()
  if (token !== rendering) return view.leave?.()
  current?.leave?.()
  current = view
  const show = () => {
    document.getElementById('app')!.replaceChildren(view.element)
    // Screen readers announce the new view.
    const title = keepScroll ? null : view.element.querySelector('h1')
    const field = keepScroll ? null : view.element.querySelector<HTMLElement>('[data-focus]')
    if (field) field.focus({ preventScroll: true })
    else if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }) }
    window.scrollTo(0, scroll)
  }
  if (keepScroll || direction === 'none') show()
  else { if (direction === 'swap') (view.element.querySelector('main') ?? view.element).classList.add('enter'); transition(direction, show) }
}

// The URL never changes: iOS asks for camera permission again after URL changes.
export function open(factory: ViewFactory): void {
  stack.push(factory)
  // The new view takes over the history entry of an open panel.
  if (removeSheet()) history.replaceState({ depth: stack.length }, '')
  else history.pushState({ depth: stack.length }, '')
  void render(false, 'forward')
}

export function replace(factory: ViewFactory): void {
  stack[stack.length - 1] = factory
  void render()
}

/** Shows changed data in the current view without jumping to the top. */
export const refresh = () => void render(true)

/** Calls back once the calendar day has changed since now, also if the app slept meanwhile. Returns the cleanup. */
export function onNewDay(callback: () => void): () => void {
  const day = toDay()
  const check = () => { if (!document.hidden && toDay() !== day) callback() }
  const timer = window.setInterval(check, 20_000)
  document.addEventListener('visibilitychange', check)
  return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check) }
}

export const back = () => history.back()

/** Number of open views. Remember it to return to the current view later with backTo. */
export const depth = () => stack.length
export function backTo(target: number): void {
  if (stack.length > target) history.go(target - stack.length)
  else refresh()
}

export function startRouter(home: ViewFactory): void {
  history.replaceState({ depth: 1 }, '')
  stack.push(home)
  addEventListener('popstate', (event) => {
    if (removeSheet()) {
      const then = afterSheet
      afterSheet = null
      then?.()
    }
    const wanted = (event.state as { depth?: number } | null)?.depth ?? 1
    // Forward navigation to a closed view is not possible, so undo it.
    if (wanted > stack.length) return history.go(stack.length - wanted)
    if (wanted === stack.length) return
    stack.length = wanted
    // The browser may have animated the swipe already.
    void render(false, event.hasUAVisualTransition ? 'none' : 'back')
  })
  void render()
}
