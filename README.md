# Kalorientracker

Installable calorie and fasting PWA for Android and iOS. All entries stay on the device.
Diary with barcode scan and food search, goals, fasting timer, recipes, sports, training plan, evaluation, backup file.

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
- `src/core/recipeImport.ts`, `ingredients.ts`: recipes copied from the recipe app as JSON (format in `parseRecipe`), and the hand-made list of ingredient names
- `src/ui`: views, no framework; `icons.ts` has all drawings, `motion.ts` the animations, `router.ts` views and bottom sheets
- `src/core/synonyms.ts`: Austrian and everyday food names and what the food table calls them
- `src/core/drinks.ts`: which drinks among the entries count as water
- `src/core/caffeine.ts`: estimated caffeine of drinks among the entries, by name (serving sizes from EFSA), and the daily limit
- `src/core/forecast.ts`: weight forecast for a daily deficit at constant food, slowing down as the body gets lighter (Hall et al., Lancet 2011)
- `src/core/sports.ts`: energy of sports from distance, duration, climb, effort and weight, always without resting energy. `namedEffort` finds values for own sports by their name
- `src/core/training.ts`: training plan: exercises with the equipment they need, spreading sports over the week, rebuilding without losing manual changes, progression. `src/data/training.ts` stores workouts; each has exactly one activity with the same id
- `src/core/share.ts`, `sealed.ts`, `src/data/friends.ts`: values shared with friends. Each pair has one secret, passed on as the invite code; states are sealed with it before they leave the device. `mailbox` is where they are kept, null as long as there is no such place
- `src/theme.css`: all colours

The IndexedDB schema is versioned in `src/data/db.ts`. Published versions are never changed, only followed by an upgrade.
Raise `BACKUP_FORMAT` when a backup file can no longer be read by older versions.

## Data and licences

Product data: [Open Food Facts](https://world.openfoodfacts.org), ODbL, no warranty.
The API v2 is marked as deprecated but still supported; field names are only used in `mapProduct`.
Browsers cannot set `User-Agent`, so the app identifies itself with `X-User-Agent`.
Meal photos and descriptions: `src/data/gemini.ts` asks the Gemini API with the person's own key, which is typed in the app and kept in
localStorage. The latest corrections of estimates go along as a hint (`src/data/corrections.ts`). Never put a key into this repository. Google's terms require
the paid tier when an app is made available to users in the EEA, Switzerland or the UK: read them before offering this to others.
Basic foods (`public/bls.json`, made by `scripts/build-bls.py`): Max Rubner-Institut (2025), Bundeslebensmittelschlüssel (BLS) 4.0,
[DOI 10.25826/Data20251217-134202-0](https://doi.org/10.25826/Data20251217-134202-0), CC BY 4.0, reduced to seven values and rounded.
Sports: MET values from the [2024 Adult Compendium of Physical Activities](https://pacompendium.com), climbing from the ACSM metabolic equations.
Bundled: zxing-wasm (MIT), Tabler Icons for the sports (MIT), tesseract.js, tesseract.js-core and Dexie (Apache-2.0), Figtree (OFL-1.1), German Tesseract data (`@tesseract.js-data/deu`).
