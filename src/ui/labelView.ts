import { log } from '../data/db'
import { loadImage } from '../scan/decoder'
import { parseLabel, type LabelReading } from '../ocr/parseLabel'
import { prepareImage, recognise, releaseOcr, type Crop } from '../ocr/recognise'
import { h, pickImage } from './dom'
import { header } from './labels'
import { back, type View } from './router'

/** Photo, crop, text recognition. Hands over the reading; nothing is saved here. */
export function labelView(onRead: (reading: LabelReading) => void, onManual: () => void): View {
  let source: HTMLCanvasElement | null = null
  let gone = false
  const crop: Crop = { x: 0.05, y: 0.05, width: 0.9, height: 0.9 }
  const status = h('p', { role: 'status' }, 'Fotografiere die Tabelle gerade, nah und ohne Spiegelung. Das Bild verlässt dein Gerät nicht.')
  const box = h('div', { className: 'crop-box' }, ...['nw', 'ne', 'sw', 'se'].map((corner) => h('span', { className: `handle ${corner}`, 'data-corner': corner })))
  const stage = h('div', { className: 'crop-stage', hidden: true })
  const actions = h('div', { className: 'stack', hidden: true })

  const placeBox = () => Object.assign(box.style, {
    left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.width * 100}%`, height: `${crop.height * 100}%`,
  })

  let drag: { corner: string | undefined; startX: number; startY: number; from: Crop } | null = null
  box.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    box.setPointerCapture(event.pointerId)
    drag = { corner: (event.target as HTMLElement).dataset.corner, startX: event.clientX, startY: event.clientY, from: { ...crop } }
  })
  box.addEventListener('pointermove', (event) => {
    if (!drag) return
    const area = stage.getBoundingClientRect()
    const dx = (event.clientX - drag.startX) / area.width
    const dy = (event.clientY - drag.startY) / area.height
    const { from, corner } = drag
    const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
    if (!corner) {
      crop.x = clamp(from.x + dx, 0, 1 - from.width)
      crop.y = clamp(from.y + dy, 0, 1 - from.height)
    } else {
      const right = from.x + from.width
      const bottom = from.y + from.height
      if (corner.includes('w')) { crop.x = clamp(from.x + dx, 0, right - 0.1); crop.width = right - crop.x }
      else crop.width = clamp(from.width + dx, 0.1, 1 - from.x)
      if (corner.includes('n')) { crop.y = clamp(from.y + dy, 0, bottom - 0.05); crop.height = bottom - crop.y }
      else crop.height = clamp(from.height + dy, 0.05, 1 - from.y)
    }
    placeBox()
  })
  for (const type of ['pointerup', 'pointercancel'] as const) box.addEventListener(type, () => { drag = null })

  const show = (canvas: HTMLCanvasElement) => {
    source = canvas
    Object.assign(crop, { x: 0.05, y: 0.05, width: 0.9, height: 0.9 })
    placeBox()
    stage.replaceChildren(canvas, box)
    stage.hidden = actions.hidden = false
    status.textContent = 'Ziehe den Rahmen eng um die Tabelle. Die Schrift soll waagrecht stehen.'
  }

  const load = async (file: File) => {
    status.textContent = 'Foto wird geladen …'
    try {
      const image = await loadImage(file)
      // Keeps the canvas below the memory limit of older iPhones.
      const scale = Math.min(1, 3200 / Math.max(image.naturalWidth, image.naturalHeight))
      const canvas = h('canvas', { width: Math.round(image.naturalWidth * scale), height: Math.round(image.naturalHeight * scale) })
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
      show(canvas)
    } catch {
      status.textContent = 'Dieses Bild ließ sich nicht öffnen. Bitte ein anderes wählen.'
    }
  }

  const rotate = () => {
    if (!source) return
    const canvas = h('canvas', { width: source.height, height: source.width })
    const context = canvas.getContext('2d')!
    context.translate(canvas.width, 0)
    context.rotate(Math.PI / 2)
    context.drawImage(source, 0, 0)
    show(canvas)
  }

  const read = async () => {
    if (!source) return
    readButton.disabled = true
    status.textContent = 'Text wird gelesen …'
    const startedAt = performance.now()
    try {
      const text = await recognise(prepareImage(source, crop), (progress) => { status.textContent = `Text wird gelesen … ${Math.round(progress * 100)} %` })
      if (gone) return
      const reading = parseLabel(text)
      const count = Object.values(reading.nutrients).filter((value) => value !== null).length
      void log(`Tabellenfoto: ${count} von 6 Werten in ${((performance.now() - startedAt) / 1000).toFixed(1)} s\n${text.trim()}`)
      if (count > 0) return onRead(reading)
      status.textContent = 'Es wurden keine Nährwerte erkannt. Versuche ein schärferes Foto oder tippe die Werte ein.'
    } catch (error) {
      void log(`Texterkennung Fehler: ${String(error)}`)
      status.textContent = 'Die Texterkennung ließ sich nicht starten. Du kannst die Werte eintippen.'
    }
    readButton.disabled = false
  }

  const camera = pickImage(true, (file) => void load(file))
  const gallery = pickImage(false, (file) => void load(file))
  const readButton = h('button', { type: 'button', className: 'primary', onclick: () => void read() }, 'Werte auslesen')
  actions.append(readButton, h('button', { type: 'button', onclick: rotate }, 'Bild drehen'))

  return {
    element: h('main', {}, header('Nährwerttabelle', back), status, stage, actions,
      h('div', { className: 'stack' },
        h('button', { type: 'button', onclick: () => camera.click() }, 'Foto aufnehmen'),
        h('button', { type: 'button', onclick: () => gallery.click() }, 'Bild aus Galerie'),
        h('button', { type: 'button', className: 'quiet', onclick: onManual }, 'Werte eintippen')), camera, gallery),
    leave() { gone = true; void releaseOcr() },
  }
}
