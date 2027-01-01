const HOLD = 320
/** Movement before the hold is over means scrolling. */
const SLACK = 8
const EDGE = 110

/**
 * Lets a person pick up an element by holding it, and drop it on one of several rows.
 * With a mouse, moving is enough. A short tap stays a click, and scrolling still works.
 */
export function holdToDrag(element: HTMLElement, rows: () => HTMLElement[], allowed: (row: number) => boolean, onDrop: (row: number) => void): void {
  let waiting: number | undefined
  let drag: { ghost: HTMLElement; dx: number; dy: number; over: number; frame: number } | null = null
  let pointer = { id: -1, x: 0, y: 0, startX: 0, startY: 0 }
  let ended = new AbortController()

  const place = () => {
    if (!drag) return
    drag.ghost.style.translate = `${pointer.x - drag.dx}px ${pointer.y - drag.dy}px`
    const list = rows()
    const boxes = list.map((row) => row.getBoundingClientRect())
    // Outside the list nothing is chosen, so a drop there changes nothing.
    drag.over = boxes.findIndex((box) => pointer.y >= box.top && pointer.y < box.bottom)
    list.forEach((row, index) => {
      row.classList.toggle('drop', index === drag!.over && allowed(index))
      row.classList.toggle('no-drop', index === drag!.over && !allowed(index))
    })
  }
  const scroll = () => {
    if (!drag) return
    const by = pointer.y < EDGE ? pointer.y - EDGE : pointer.y > innerHeight - EDGE ? pointer.y - innerHeight + EDGE : 0
    if (by !== 0) { window.scrollBy(0, by / 8); place() }
    drag.frame = requestAnimationFrame(scroll)
  }
  const pickUp = () => {
    clearTimeout(waiting)
    const box = element.getBoundingClientRect()
    const ghost = element.cloneNode(true) as HTMLElement
    ghost.classList.add('ghost')
    ghost.setAttribute('aria-hidden', 'true')
    ghost.style.width = `${box.width}px`
    document.body.append(ghost)
    element.classList.add('lifted')
    drag = { ghost, dx: pointer.startX - box.left, dy: pointer.startY - box.top, over: -1, frame: 0 }
    navigator.vibrate?.(15)
    place()
    drag.frame = requestAnimationFrame(scroll)
  }
  const end = (drop: boolean) => {
    clearTimeout(waiting)
    ended.abort()
    if (!drag) return
    const { ghost, over, frame } = drag
    drag = null
    cancelAnimationFrame(frame)
    ghost.remove()
    element.classList.remove('lifted')
    for (const row of rows()) row.classList.remove('drop', 'no-drop')
    // The browser sends a click after the drop, which must not open anything.
    const stop = (event: Event) => { event.stopPropagation(); event.preventDefault() }
    addEventListener('click', stop, { capture: true, once: true })
    setTimeout(() => removeEventListener('click', stop, { capture: true }), 50)
    if (drop && over >= 0 && allowed(over)) onDrop(over)
  }

  element.addEventListener('pointerdown', (event) => {
    if (drag || event.button !== 0 || !event.isPrimary) return
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY }
    ended = new AbortController()
    const { signal } = ended
    addEventListener('pointermove', (move) => {
      if (move.pointerId !== pointer.id) return
      pointer.x = move.clientX
      pointer.y = move.clientY
      if (drag) return place()
      if (Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) <= SLACK) return
      if (move.pointerType === 'mouse') pickUp()
      else end(false)
    }, { signal })
    addEventListener('pointerup', (up) => { if (up.pointerId === pointer.id) end(true) }, { signal })
    addEventListener('pointercancel', (cancel) => { if (cancel.pointerId === pointer.id) end(false) }, { signal })
    addEventListener('popstate', () => end(false), { signal })
    if (event.pointerType !== 'mouse') waiting = window.setTimeout(pickUp, HOLD)
  })
  // Has to be there before the touch starts, or iOS scrolls the page under the finger.
  element.addEventListener('touchmove', (event) => { if (drag) event.preventDefault() }, { passive: false })
  // Android opens a menu on holding.
  element.addEventListener('contextmenu', (event) => event.preventDefault())
}
