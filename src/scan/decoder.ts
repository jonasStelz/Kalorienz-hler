import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'
import { parseCode, type CodeKind } from '../core/gtin'

// The library loads its WASM from a CDN by default; use the file shipped with the app.
prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) } })

const KINDS: Record<string, CodeKind> = { EAN13: 'EAN-13', EAN8: 'EAN-8', UPCA: 'UPC-A', UPCE: 'UPC-E' }

export interface Decoded { key: string; kind: CodeKind }

export async function decode(image: ImageData): Promise<Decoded | null> {
  const results = await readBarcodes(image, {
    formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'],
    tryHarder: true, tryRotate: true, tryInvert: false, tryDownscale: true, maxNumberOfSymbols: 1,
  })
  for (const result of results) {
    const kind = KINDS[result.format]
    if (!result.isValid || !kind) continue
    // UPC-E is reported either as its 8 printed digits or already expanded.
    const parsed = parseCode(result.text, result.text.length === 8 ? kind : undefined)
    if (parsed.ok) return { key: parsed.key, kind }
  }
  return null
}

/** Reads a barcode from a still photo, trying two sizes. */
export async function decodeFile(file: Blob): Promise<Decoded | null> {
  const image = await loadImage(file)
  for (const maxSide of [1600, 3000]) {
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.naturalWidth * scale)
    canvas.height = Math.round(image.naturalHeight * scale)
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const hit = await decode(context.getImageData(0, 0, canvas.width, canvas.height))
    if (hit || scale === 1) return hit
  }
  return null
}

/** Loads through an <img>, which applies the EXIF rotation of phone photos. */
export async function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}
