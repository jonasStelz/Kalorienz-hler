// Copies the Tesseract worker, WASM cores and German language data into public/ocr,
// so they are served from our own origin and precached. Nothing is loaded from a CDN.
import { copyFileSync, mkdirSync, rmSync } from 'node:fs'

const out = 'public/ocr'
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

const files = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  // The .wasm.js builds embed the WASM binary, so one file per variant is enough.
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'core-simd.js'],
  ['node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', 'core-plain.js'],
  ['node_modules/@tesseract.js-data/deu/4.0.0_best_int/deu.traineddata.gz', 'deu.traineddata.gz'],
]
for (const [from, to] of files) copyFileSync(from, `${out}/${to}`)
