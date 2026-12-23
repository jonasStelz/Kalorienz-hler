# Kalorientracker

Installable calorie and fasting PWA for Android and iOS. All entries stay on the device.
Current state: step 1, scan prototype.

## Development

    npm ci
    npm run assets   # copies OCR worker, WASM and language data to public/ocr
    npm run dev
    npm test
    npm run build    # static site in dist/, works under any path

The camera needs HTTPS or localhost.

## Deployment

`.github/workflows/deploy.yml` tests, builds and publishes on every push to `main`.
In the repository settings, set Pages > Source to "GitHub Actions" once.

## Structure

- `src/core`: check digits, UPC-E expansion, nutrition maths, plausibility checks
- `src/data`: IndexedDB (Dexie) and Open Food Facts client
- `src/scan`: camera and barcode decoding (zxing-wasm)
- `src/ocr`: image clean-up, Tesseract, table row reconstruction, label parser
- `src/ui`: views, no framework

## Data and licences

Product data: [Open Food Facts](https://world.openfoodfacts.org), ODbL, no warranty.
The API v2 is marked as deprecated but still supported; field names are only used in `mapProduct`.
Browsers cannot set `User-Agent`, so the app identifies itself with `X-User-Agent`.
Bundled: zxing-wasm (MIT), tesseract.js, tesseract.js-core and Dexie (Apache-2.0), German Tesseract data (`@tesseract.js-data/deu`).
