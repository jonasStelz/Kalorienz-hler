// Collects the licence texts of all shipped third-party code in public/licenses.txt.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

// The last ones are bundled inside the Tesseract worker.
const PACKAGES = ['dexie', 'zxing-wasm', 'tesseract.js', 'tesseract.js-core', 'workbox-window', 'vite-plugin-pwa',
  'wasm-feature-detect', 'regenerator-runtime', 'zlibjs', 'bmp-js', 'is-url', 'idb-keyval', '@fontsource-variable/figtree']

const MIT = readFileSync('node_modules/zxing-wasm/LICENSE', 'utf8').replace(/^[\s\S]*?(?=Permission is hereby)/, '')
const BSD3 = `Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.
3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
`

const sections = PACKAGES.map((name) => {
  const folder = `node_modules/${name}`
  const texts = readdirSync(folder).filter((file) => /^(licen[cs]e|notice)/i.test(file)).map((file) => readFileSync(`${folder}/${file}`, 'utf8').trim())
  if (texts.length === 0) throw new Error(`No licence text found for ${name}`)
  return [name, texts.join('\n\n')]
})
sections.push(
  ['zxing-cpp (inside zxing-wasm)', 'Copyright ZXing authors and the zxing-cpp contributors\nApache License 2.0, full text under dexie.'],
  ['zint (inside zxing-wasm)', `Copyright (C) Robin Stuart and the zint contributors\n\n${BSD3}`],
  ['Tesseract language data, German', 'Copyright Google Inc.\nApache License 2.0, full text under dexie.'],
  ['Tabler Icons (sport pictures)', `Copyright (c) 2020-2026 Paweł Kuna\n\n${MIT}`],
  ['buffer', `Copyright (c) Feross Aboukhadijeh and other contributors\n\n${MIT}`],
  ['ieee754', `Copyright 2008 Fair Oaks Labs, Inc.\n\n${BSD3}`],
)
writeFileSync('public/licenses.txt', sections.map(([name, text]) => `==== ${name} ====\n\n${text}\n`).join('\n'))
