# Kalorientracker

Installable calorie and fasting PWA for Android and iOS. All entries stay on the device.
Diary with barcode scan and food search, goals, fasting timer, recipes, evaluation, backup file.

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

- `src/core`: pure logic without browser access: codes, nutrition maths, goals, fasting, dates, search, statistics
- `src/data`: IndexedDB (Dexie), foods, backup and Open Food Facts client
- `src/scan`: camera and barcode decoding (zxing-wasm)
- `src/ocr`: image clean-up, Tesseract, table row reconstruction, label parser
- `src/ui`: views, no framework
- `src/theme.css`: all colours

The IndexedDB schema is versioned in `src/data/db.ts`. Published versions are never changed, only followed by an upgrade.
Raise `BACKUP_FORMAT` when a backup file can no longer be read by older versions.

## Data and licences

Product data: [Open Food Facts](https://world.openfoodfacts.org), ODbL, no warranty.
The API v2 is marked as deprecated but still supported; field names are only used in `mapProduct`.
Browsers cannot set `User-Agent`, so the app identifies itself with `X-User-Agent`.
Basic foods (`public/bls.json`, made by `scripts/build-bls.py`): Max Rubner-Institut (2025), Bundeslebensmittelschlüssel (BLS) 4.0,
[DOI 10.25826/Data20251217-134202-0](https://doi.org/10.25826/Data20251217-134202-0), CC BY 4.0, reduced to six values and rounded.
Bundled: zxing-wasm (MIT), tesseract.js, tesseract.js-core and Dexie (Apache-2.0), German Tesseract data (`@tesseract.js-data/deu`).
