import { toDay } from '../core/dates'

/** A view returns its element and an optional cleanup (e.g. switching off the camera). */
export interface View { element: HTMLElement; leave?: () => void }
export type ViewFactory = () => View | Promise<View>

const stack: ViewFactory[] = []
let current: View | null = null
let rendering = 0

async function render(keepScroll = false): Promise<void> {
  const token = ++rendering
  const scroll = keepScroll ? window.scrollY : 0
  if (!keepScroll) { current?.leave?.(); current = null }
  const view = await stack.at(-1)!()
  if (token !== rendering) return view.leave?.()
  current?.leave?.()
  current = view
  document.getElementById('app')!.replaceChildren(view.element)
  // Screen readers announce the new view.
  const title = keepScroll ? null : view.element.querySelector('h1')
  if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }) }
  window.scrollTo(0, scroll)
}

// The URL never changes: iOS asks for camera permission again after URL changes.
export function open(factory: ViewFactory): void {
  stack.push(factory)
  history.pushState({ depth: stack.length }, '')
  void render()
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
    const wanted = (event.state as { depth?: number } | null)?.depth ?? 1
    // Forward navigation to a closed view is not possible, so undo it.
    if (wanted > stack.length) return history.go(stack.length - wanted)
    if (wanted === stack.length) return
    stack.length = wanted
    void render()
  })
  void render()
}
