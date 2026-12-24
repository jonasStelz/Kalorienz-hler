const reduced = matchMedia('(prefers-reduced-motion: reduce)')
export const wantsMotion = () => !reduced.matches

// Last shown values, so a number or ring moves from where it was, also after leaving and coming back.
const shown = new Map<string, number>()
const running = new Map<string, number>()

/** Moves a value from its last state to the new one. */
export function glide(key: string, to: number, show: (value: number) => void, milliseconds = 700): void {
  cancelAnimationFrame(running.get(key) ?? 0)
  const from = shown.get(key) ?? 0
  shown.set(key, to)
  if (from === to || !wantsMotion() || document.hidden) return show(to)
  show(from)
  const start = performance.now()
  const frame = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - start) / milliseconds))
    show(t === 1 ? to : from + (to - from) * (1 - (1 - t) ** 4))
    if (t < 1) running.set(key, requestAnimationFrame(frame))
  }
  running.set(key, requestAnimationFrame(frame))
}

type Direction = 'forward' | 'back' | 'swap'

/** Changes the page with a short transition where the browser supports it. */
export function transition(direction: Direction, change: () => void): void {
  if (!wantsMotion() || !('startViewTransition' in document) || document.hidden) return change()
  document.documentElement.dataset.move = direction
  // The promises reject when the next change comes first, which is fine.
  const run = document.startViewTransition(change)
  run.ready.catch(() => undefined)
  run.finished.catch(() => undefined)
}
