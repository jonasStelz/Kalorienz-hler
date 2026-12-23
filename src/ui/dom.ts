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

/** Opens a native picker. With capture, phones go straight to the rear camera. */
export function pickImage(capture: boolean, onFile: (file: File) => void): HTMLInputElement {
  return h('input', {
    type: 'file', accept: 'image/*', className: 'visually-hidden', capture: capture ? 'environment' : undefined,
    onchange: (event: Event) => {
      const input = event.target as HTMLInputElement
      const file = input.files?.[0]
      input.value = ''
      if (file) onFile(file)
    },
  })
}
