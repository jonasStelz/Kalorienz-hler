import { getKey } from '../data/gemini'
import { loadImage } from '../scan/decoder'
import { h, iconButton, pickImage } from './dom'
import { estimateView, estimator, type DiaryTarget } from './estimateView'
import { keyView } from './keyView'
import { header } from './labels'
import { wordsField } from './mealTextView'
import { back, open, replace, type View } from './router'

const MAX_SIDE = 1280
const HINT = 'Ganzen Teller schräg von oben'

/** Photo and words stay when the person comes back from the estimate to add something. */
export interface MealPhoto { text: string; photo: HTMLCanvasElement | null }

/** Takes a photo of a meal, offers to add a few words and has it estimated. The photo is only kept in memory and never stored. */
export function mealPhotoView(target: DiaryTarget, draft: MealPhoto): View {
  const key = getKey()
  if (!key) return keyView(() => replace(() => mealPhotoView(target, draft)))
  let gone = false
  let loading = 0
  const stage = h('div', { className: 'photo-stage' })
  const { status, cancel, retry, run, stop } = estimator(key, HINT, stage, (items, dish) => {
    const words = draft.text.trim()
    open(() => estimateView(h('div', {}, draft.photo, words && h('p', { className: 'meal-words' }, `„${words}“`)), items, dish, target))
  })
  const note = wordsField(draft, { className: 'meal-text photo-note', rows: 2, placeholder: 'Notiz, z. B. mit viel Butter', 'aria-label': 'Etwas zum Foto dazuschreiben (freiwillig)' }, () => update(), () => estimate())
  const go = iconButton('check', 'Schätzen', () => estimate(), 'primary')
  // Another photo or text needs another estimate, so the old one and its failure no longer count.
  const update = (text = '') => {
    stop(text)
    note.hidden = go.hidden = !draft.photo
    go.disabled = false
    takePhoto.classList.toggle('primary', !draft.photo)
    if (draft.photo && draft.photo.parentElement !== stage) stage.replaceChildren(draft.photo)
  }
  const estimate = () => {
    if (!draft.photo || go.disabled) return
    note.blur()
    // Cancelling and trying again have their own buttons.
    go.hidden = true
    void run({ jpeg: draft.photo.toDataURL('image/jpeg', 0.85).split(',')[1]!, note: draft.text.trim() })
  }
  const load = async (file: File) => {
    const token = ++loading
    update('Foto wird geladen …')
    go.disabled = true
    try {
      const image = await loadImage(file)
      if (gone || token !== loading) return
      const factor = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight))
      // Redrawing also drops the metadata of the file, such as the place it was taken.
      const canvas = h('canvas', { className: 'meal-photo', width: Math.round(image.naturalWidth * factor), height: Math.round(image.naturalHeight * factor) })
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
      draft.photo = canvas
      update()
    } catch { if (!gone && token === loading) update('Dieses Bild ließ sich nicht öffnen. Bitte ein anderes wählen.') }
  }
  const camera = pickImage(true, (file) => void load(file))
  const gallery = pickImage(false, (file) => void load(file))
  const takePhoto = iconButton('camera', 'Foto aufnehmen', () => camera.click())
  update(draft.photo ? '' : HINT)
  return {
    element: h('main', {}, header('Essen fotografieren', back), stage, note, status, cancel, retry,
      h('div', { className: 'stack' }, go, takePhoto, iconButton('image', 'Galerie', () => gallery.click())),
      h('p', { className: 'muted' }, 'Foto, Text und Korrekturen gehen an Google.'), camera, gallery),
    leave() { gone = true; stop() },
  }
}
