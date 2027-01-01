import { COFFEES } from '../core/caffeine'
import type { Day } from '../core/dates'
import { db, newId, type Meal } from '../data/db'
import { changePrefs, getFood } from '../data/foods'
import { h } from './dom'
import { icon } from './icons'
import { refresh } from './router'
import { showToast } from './toast'

/** One button per coffee. A tap puts it into the diary with its usual size. */
export function coffeeTiles(day: Day, mealOf: () => Meal, done: () => void): HTMLElement {
  const add = async ({ key, name, ml }: (typeof COFFEES)[number]) => {
    const food = await getFood(key).catch(() => null)
    if (!food) return showToast('Lebensmittelliste fehlt. Einmal mit Internet öffnen.', 'OK', () => undefined)
    const id = newId()
    await db.entries.add({ id, date: day, meal: mealOf(), key, name, unit: 'ml', amount: ml, per: food.per, createdAt: Date.now() })
    await changePrefs(key, { lastAmount: ml, lastUsed: Date.now() })
    done()
    showToast(`${name}, ${ml} ml eingetragen`, 'Rückgängig', () => void db.entries.delete(id).then(refresh))
  }
  return h('div', { className: 'tile-row' }, ...COFFEES.map((coffee) =>
    h('button', { type: 'button', className: 'tile coffee', onclick: () => void add(coffee) }, h('span', {}, icon(coffee.icon)), coffee.name, h('small', {}, `${coffee.ml} ml`))))
}
