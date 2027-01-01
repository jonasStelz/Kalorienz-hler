import { getKey } from '../data/gemini'
import { loadImage } from '../scan/decoder'
import { h, iconButton, pickImage } from './dom'
import { estimateView, estimator, type DiaryTarget } from './estimateView'
import { keyView } from './keyView'
import { header } from './labels'
import { back, replace, type View } from './router'

const MAX_SIDE = 1280

/** Takes a photo of a meal and has it estimated. The photo is only kept in memory and never stored. */
export function mealPhotoView(target: DiaryTarget): View {
  const key = getKey()
  if (!key) return keyView(() => replace(() => mealPhotoView(target)))
  let gone = false
  let loading = 0
  let photo: HTMLCanvasElement | null = null
  const stage = h('div', { className: 'photo-stage' })
  const { status, cancel, retry, run, stop } = estimator(key, 'Ganzen Teller schräg von oben', stage, (items, dish) => {
    const canvas = photo!
    replace(() => estimateView(canvas, items, dish, target))
  })
  const load = async (file: File) => {
    const token = ++loading
    stop('Foto wird geladen …')
    try {
      const image = await loadImage(file)
      if (gone || token !== loading) return
      const factor = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight))
      // Redrawing also drops the metadata of the file, such as the place it was taken.
      const canvas = h('canvas', { className: 'meal-photo', width: Math.round(image.naturalWidth * factor), height: Math.round(image.naturalHeight * factor) })
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
      photo = canvas
      stage.replaceChildren(canvas)
    } catch {
      if (token === loading) status.textContent = 'Dieses Bild ließ sich nicht öffnen. Bitte ein anderes wählen.'
      return
    }
    await run({ jpeg: photo.toDataURL('image/jpeg', 0.85).split(',')[1]! })
  }
  const camera = pickImage(true, (file) => void load(file))
  const gallery = pickImage(false, (file) => void load(file))
  return {
    element: h('main', {}, header('Essen fotografieren', back), stage, status, cancel, retry,
      h('div', { className: 'stack' }, iconButton('camera', 'Foto aufnehmen', () => camera.click(), 'primary'), iconButton('image', 'Galerie', () => gallery.click())),
      h('p', { className: 'muted' }, 'Foto und Korrekturen gehen an Google.'), camera, gallery),
    leave() { gone = true; stop() },
  }
}
