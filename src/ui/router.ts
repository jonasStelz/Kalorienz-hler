/** A view returns its element and an optional cleanup (e.g. switching off the camera). */
export interface View { element: HTMLElement; leave?: () => void }
export type ViewFactory = () => View | Promise<View>

const stack: ViewFactory[] = []
let current: View | null = null
let rendering = 0

async function render(): Promise<void> {
  const token = ++rendering
  current?.leave?.()
  current = null
  const view = await stack.at(-1)!()
  if (token !== rendering) return view.leave?.()
  current = view
  document.getElementById('app')!.replaceChildren(view.element)
  window.scrollTo(0, 0)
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

export const back = () => history.back()

export function startRouter(home: ViewFactory): void {
  history.replaceState({ depth: 1 }, '')
  stack.push(home)
  addEventListener('popstate', (event) => {
    const depth = (event.state as { depth?: number } | null)?.depth ?? 1
    // Forward navigation to a closed view is not possible, stay where we are.
    stack.length = Math.max(1, Math.min(depth, stack.length))
    void render()
  })
  void render()
}
