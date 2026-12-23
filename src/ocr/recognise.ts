import { createWorker, OEM, PSM, type Worker } from 'tesseract.js'
import { simd } from 'wasm-feature-detect'
import { joinRows } from './rows'

const asset = (name: string) => new URL(`./ocr/${name}`, document.baseURI).href

let worker: Promise<Worker> | null = null
let report: (progress: number) => void = () => {}

function getWorker(): Promise<Worker> {
  worker ??= (async () => {
    const created = await createWorker('deu', OEM.LSTM_ONLY, {
      workerPath: asset('worker.min.js'),
      corePath: asset((await simd()) ? 'core-simd.js' : 'core-plain.js'),
      langPath: asset('').replace(/\/$/, ''),
      workerBlobURL: false,
      // The service worker already keeps the language file offline.
      cacheMethod: 'none',
      logger: (message) => { if (message.status === 'recognizing text') report(message.progress) },
    })
    // Sparse mode finds every cell on its own. Block modes dropped whole rows near ruled lines.
    await created.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })
    return created
  })()
  worker.catch(() => { worker = null })
  return worker
}

export async function recognise(image: HTMLCanvasElement, onProgress: (progress: number) => void): Promise<string> {
  report = onProgress
  const { data } = await (await getWorker()).recognize(image, { rotateAuto: true }, { text: false, blocks: true })
  const cells = (data.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines))
  return joinRows(cells.map((line) => ({ text: line.text.trim(), ...line.bbox })))
}

/** Frees the OCR memory (about 100 MB), which matters on older phones. */
export async function releaseOcr(): Promise<void> {
  const current = worker
  worker = null
  await (await current?.catch(() => null))?.terminate()
}

export interface Crop { x: number; y: number; width: number; height: number }

/** Cuts out the table (crop in 0..1 of the rotated image), evens out lighting, returns dark text on white. */
export function prepareImage(source: CanvasImageSource & { width: number; height: number }, crop: Crop): HTMLCanvasElement {
  const sourceWidth = crop.width * source.width
  const sourceHeight = crop.height * source.height
  const scale = Math.min(2200 / Math.max(sourceWidth, sourceHeight), Math.max(1, 1400 / sourceWidth))
  const width = Math.max(1, Math.round(sourceWidth * scale))
  const height = Math.max(1, Math.round(sourceHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, crop.x * source.width, crop.y * source.height, sourceWidth, sourceHeight, 0, 0, width, height)

  const image = context.getImageData(0, 0, width, height)
  const pixels = image.data
  const grey = new Uint8Array(width * height)
  for (let i = 0; i < grey.length; i++) grey[i] = (pixels[i * 4]! * 77 + pixels[i * 4 + 1]! * 150 + pixels[i * 4 + 2]! * 29) >> 8

  // Local mean and deviation from integral images; the difference to the mean removes shadows.
  const stride = width + 1
  const sum = new Float64Array(stride * (height + 1))
  const squares = new Float64Array(stride * (height + 1))
  for (let y = 0; y < height; y++) {
    let row = 0
    let rowSquares = 0
    for (let x = 0; x < width; x++) {
      const value = grey[y * width + x]!
      row += value
      rowSquares += value * value
      sum[(y + 1) * stride + x + 1] = sum[y * stride + x + 1]! + row
      squares[(y + 1) * stride + x + 1] = squares[y * stride + x + 1]! + rowSquares
    }
  }
  const radius = Math.max(15, Math.round(width / 40))
  const contrast = new Float32Array(grey.length)
  let skew = 0
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - radius) * stride
    const bottom = Math.min(height, y + radius + 1) * stride
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - radius)
      const right = Math.min(width, x + radius + 1)
      const area = ((bottom - top) / stride) * (right - left)
      const mean = (sum[bottom + right]! - sum[top + right]! - sum[bottom + left]! + sum[top + left]!) / area
      const meanSquare = (squares[bottom + right]! - squares[top + right]! - squares[bottom + left]! + squares[top + left]!) / area
      const deviation = Math.sqrt(Math.max(0, meanSquare - mean * mean))
      const value = (grey[y * width + x]! - mean) / Math.max(12, deviation)
      contrast[y * width + x] = value
      skew += value * value * value
    }
  }
  // Text covers less area than its background. Bright text on dark therefore skews positive.
  const sign = skew > 0 ? -1 : 1
  for (let i = 0; i < grey.length; i++) {
    const value = Math.max(0, Math.min(255, 215 + sign * contrast[i]! * 90))
    pixels[i * 4] = pixels[i * 4 + 1] = pixels[i * 4 + 2] = value
  }
  context.putImageData(image, 0, 0)
  return canvas
}
