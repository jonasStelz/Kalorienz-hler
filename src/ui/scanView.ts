import { log } from '../data/db'
import { CameraScanner, type CameraError } from '../scan/camera'
import { decodeFile, type Decoded } from '../scan/decoder'
import { h, iconButton, pickImage } from './dom'
import { icon } from './icons'
import { back, type View } from './router'

const ERRORS: Record<CameraError, string> = {
  insecure: 'Die Kamera geht nur über eine sichere Adresse (https).',
  denied: 'Der Kamerazugriff wurde abgelehnt. iPhone: Einstellungen, Apps, Safari, Kamera. Android: Schloss neben der Adresse oder App-Info, Berechtigungen.',
  none: 'Es wurde keine Kamera gefunden.',
  busy: 'Die Kamera wird gerade von einer anderen App benutzt.',
  interrupted: 'Die Kamera wurde unterbrochen.',
  failed: 'Die Kamera ließ sich nicht starten.',
}

export function scanView(onCode: (hit: Decoded) => void, onType: () => void): View {
  const video = h('video', { muted: true, autoplay: true, playsInline: true })
  video.setAttribute('playsinline', '')
  const status = h('p', { className: 'scan-status', role: 'status' }, 'Kamera startet …')
  const controls = h('div', { className: 'scan-controls' })

  const scanner = new CameraScanner(video, {
    onCode(hit, milliseconds) {
      navigator.vibrate?.(60)
      void log(`Scan ${hit.key} (${hit.kind}) nach ${(milliseconds / 1000).toFixed(1)} s`)
      onCode(hit)
    },
    onReady({ width, height, torch, zoom }) {
      status.textContent = 'Strichcode in den Rahmen halten'
      void log(`Kamera ${width}×${height}, Licht ${torch ? 'ja' : 'nein'}, Zoom ${zoom ? `bis ${zoom.max}` : 'nein'}`)
      controls.replaceChildren()
      if (torch) {
        let on = false
        const button = h('button', { type: 'button', onclick: () => {
          on = !on
          button.setAttribute('aria-pressed', String(on))
          void scanner.apply({ torch: on })
        }, 'aria-pressed': 'false', className: 'with-icon' }, icon('bulb'), 'Licht')
        controls.append(button)
      }
      if (zoom) {
        const max = Math.min(zoom.max, zoom.min * 5)
        controls.append(h('label', {}, 'Zoom', h('input', {
          type: 'range', min: String(zoom.min), max: String(max), step: '0.1', value: String(zoom.min),
          oninput: (event: Event) => void scanner.apply({ zoom: Number((event.target as HTMLInputElement).value) }),
        })))
      }
    },
    onError(error, detail) {
      status.textContent = `${ERRORS[error]}`
      controls.replaceChildren(h('button', { type: 'button', onclick: () => void scanner.start() }, 'Kamera neu starten'))
      void log(`Kamera-Fehler ${detail}`)
    },
  })

  const photo = pickImage(true, (file) => void (async () => {
    status.textContent = 'Foto wird gelesen …'
    const hit = await decodeFile(file).catch(() => null)
    void log(hit ? `Strichcode-Foto ${hit.key} (${hit.kind})` : 'Strichcode-Foto: nichts erkannt')
    if (hit) { scanner.stop(); onCode(hit) }
    else { status.textContent = 'Auf dem Foto wurde kein Strichcode erkannt.'; void scanner.start() }
  })(), () => void scanner.start())

  // Phones cut the camera in the background, so restart it when the app is visible again.
  const onVisibility = () => { if (document.hidden) scanner.stop(); else void scanner.start() }
  document.addEventListener('visibilitychange', onVisibility)
  void scanner.start()

  return {
    element: h('main', { className: 'scan' }, video, h('div', { className: 'scan-frame', 'aria-hidden': 'true' }),
      h('div', { className: 'scan-panel' }, status, controls,
        h('div', { className: 'row' },
          iconButton('close', 'Abbrechen', back),
          iconButton('camera', 'Foto', () => { scanner.stop(); photo.click() }),
          iconButton('keypad', 'Nummer', onType)), photo)),
    leave() {
      document.removeEventListener('visibilitychange', onVisibility)
      scanner.stop()
    },
  }
}
