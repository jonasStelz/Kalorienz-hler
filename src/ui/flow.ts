import { emptyNutrients, NUTRIENTS } from '../core/nutrition'
import { db, log, newId, type Product } from '../data/db'
import { changePrefs, fromProduct, getFood } from '../data/foods'
import { lookUpProduct } from '../data/openFoodFacts'
import type { LabelReading } from '../ocr/parseLabel'
import { addView } from './addView'
import { h } from './dom'
import { editView, type Draft } from './editView'
import { foodView } from './foodView'
import { labelView } from './labelView'
import { header } from './labels'
import { failureView, loadingView } from './lookupView'
import { back, open, replace, type View } from './router'
import { scanView } from './scanView'
import type { Target } from './target'

const blank = (code: string): Product => ({
  code, name: '', brand: '', basis: 'g', nutrients: emptyNutrients(), source: 'manual', edited: false, notes: [], savedAt: Date.now(),
})

export const openScanner = (target: Target) => open(() => scanView((hit) => replace(() => showCode(hit.key, target)), () => replace(() => addView(target))))
export const openCode = (code: string, target: Target) => open(() => showCode(code, target))

/** Opens any food by key: product, own food, built-in food or recipe. */
export const openFood = (key: string, target: Target) => open(async () => {
  if (/^\d+$/.test(key) || key.startsWith('own:')) return showCode(key, target)
  const food = await getFood(key)
  return food ? foodView(food, target, null, null) : { element: h('main', {}, header('Nicht mehr vorhanden', back), h('p', {}, 'Dieses Lebensmittel gibt es nicht mehr.')) }
})

/** Creates an own food and then offers it for the target. */
export function openNewFood(name: string, target: Target): void {
  const draft = { ...blank(`own:${newId()}`), name }
  open(() => editView(draft, () => replace(() => showCode(draft.code, target)), 'Eigenes Lebensmittel'))
}

/** Local first, then online. A saved product never needs the network again. */
async function showCode(code: string, target: Target): Promise<View> {
  const saved = await db.products.get(code)
  if (!saved) return onlineView(code, target)
  return foodView(fromProduct(saved), target, saved, {
    edit: (focus) => open(() => editView(saved, back, 'Werte ändern', focus)),
    photo: () => openLabel(saved, back),
    reload: () => replace(() => onlineView(code, target)),
  })
}

/** Shows a waiting view and replaces it with the product or the reason why there is none. */
function onlineView(code: string, target: Target): View {
  let left = false
  void (async () => {
    const result = await lookUpProduct(code)
    void log(`Online ${code}: ${result.status}${result.status === 'found' ? ` ${result.product.name} ${JSON.stringify(result.product.nutrients)}` : ''}`)
    if (left) return
    if (result.status === 'found') {
      await db.products.put({ ...blank(code), ...result.product, source: 'off' })
      await changePrefs(code, { lastUsed: Date.now() })
      if (!left) replace(() => showCode(code, target))
      return
    }
    const saved = await db.products.get(code)
    const product = saved ?? blank(code)
    let savedByHand = false
    const onSaved = () => { savedByHand = true; back() }
    replace(() => (savedByHand ? showCode(code, target) : failureView(code, result, {
      retry: () => replace(() => onlineView(code, target)),
      photo: () => openLabel(product, onSaved),
      manual: () => open(() => editView(product, onSaved)),
      saved: saved && (() => replace(() => showCode(code, target))),
    })))
  })()
  return { ...loadingView(code), leave: () => { left = true } }
}

function openLabel(product: Product, onSaved: () => void): void {
  open(() => labelView(
    (reading) => replace(() => editView(mergeReading(product, reading), onSaved)),
    () => replace(() => editView(product, onSaved)),
  ))
}

function mergeReading(product: Product, reading: LabelReading): Draft {
  // The label is the better source, but an unread value must not erase a known one.
  const nutrients = { ...product.nutrients }
  for (const key of NUTRIENTS) nutrients[key] = reading.nutrients[key] ?? nutrients[key]
  const hint = [
    'Vergleiche jeden Wert mit der Packung.',
    reading.basisFound ? '' : 'Die Angabe „100 g“ oder „100 ml“ wurde nicht gelesen. Achte darauf, dass die Werte nicht pro Portion gelten.',
    ...reading.notes,
  ].filter(Boolean).join(' ')
  return { ...product, nutrients, basis: reading.basisFound ? reading.basis : product.basis, source: product.source === 'off' ? 'off' : 'label', check: reading.uncertain, hint }
}
