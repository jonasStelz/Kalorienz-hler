import { choice } from './dom'

const SHARES = { 0.25: '¼', 0.5: '½', 0.75: '¾', 1: '1', 1.5: '1½', 2: '2' }

/** How much of what was estimated was eaten: half of it, or a second helping. */
export function shareButtons(share: number, onChoose: (share: number) => void): { element: HTMLElement; show: (share: number) => void } {
  const keys = Object.keys(SHARES).sort((a, b) => Number(a) - Number(b))
  const element = choice('Gegessene Portionen', keys.map((key) => [key, SHARES[key as unknown as keyof typeof SHARES]]), String(share), (key) => onChoose(Number(key)))
  const show = (value: number) => [...element.children].forEach((item, index) => item.setAttribute('aria-pressed', String(Number(keys[index]) === value)))
  return { element, show }
}
