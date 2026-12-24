import { getKey } from '../data/gemini'
import { getSetting } from '../data/db'
import { ownFoods } from '../data/foods'
import { foodList } from './addView'
import { backupView } from './backupView'
import { diagnosticsView } from './diagnosticsView'
import { button, h } from './dom'
import { openFood, openNewFood } from './flow'
import { goalsView } from './goalsView'
import { header } from './labels'
import { keyView } from './keyView'
import { recipesView } from './recipeView'
import { back, open, type View, type ViewFactory } from './router'
import { diaryNow } from './target'
import { getTheme, setTheme, THEMES, type Theme } from './theme'

async function foodsView(): Promise<View> {
  const foods = (await ownFoods()).filter((food) => food.kind !== 'recipe').sort((a, b) => a.name.localeCompare(b.name, 'de'))
  return { element: h('main', {}, header('Meine Lebensmittel', back), button('Neu anlegen', () => openNewFood('', diaryNow()), 'primary'),
    foods.length === 0 ? h('p', { className: 'muted' }, 'Gescannte und selbst angelegte Lebensmittel erscheinen hier.') : foodList(foods, (food) => openFood(food.key, diaryNow()))) }
}

const link = (text: string, href: string) => h('a', { href, target: '_blank', rel: 'noreferrer' }, text)

async function licensesView(): Promise<View> {
  const text = await fetch(new URL('./licenses.txt', document.baseURI)).then((response) => response.text()).catch(() => 'Die Texte ließen sich nicht laden.')
  return { element: h('main', {}, header('Lizenztexte', back), h('pre', { className: 'licenses' }, text)) }
}

const sourcesView = (): View => ({
  element: h('main', {}, header('Quellen und Lizenzen', back),
    h('h2', {}, 'Verpackte Produkte'),
    h('p', {}, link('Open Food Facts', 'https://world.openfoodfacts.org'), ', Lizenz ', link('ODbL', 'https://opendatacommons.org/licenses/odbl/1-0/'), '. Von Freiwilligen erfasst, ohne Gewähr. Beim Nachschlagen wird die Strichcode-Nummer dorthin gesendet, sonst nichts.'),
    h('h2', {}, 'Grundlebensmittel'),
    h('p', {}, 'Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0. Karlsruhe. ', link('DOI 10.25826/Data20251217-134202-0', 'https://doi.org/10.25826/Data20251217-134202-0'), ', Lizenz ', link('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/deed.de'), '.'),
    h('p', { className: 'muted' }, 'Für die App gekürzt auf Name, Energie, Fett, Kohlenhydrate, Zucker, Eiweiß und Salz und gerundet. Spuren unter der Nachweisgrenze sind als 0 geführt, fehlende Werte als unbekannt. Alle Werte gelten je 100 g essbarem Anteil, auch bei Getränken.'),
    h('h2', {}, 'Essen per Foto'),
    h('p', {}, 'Geschätzt von Google Gemini, nur mit deinem eigenen Schlüssel und nur, wenn du ein Foto auswerten lässt. Die Schätzung kann deutlich danebenliegen.'),
    h('h2', {}, 'Software'),
    h('p', {}, 'zxing-cpp, zxing-wasm, Tesseract, tesseract.js, Dexie und Workbox. Danke an alle, die daran arbeiten.'),
    button('Lizenztexte anzeigen', () => open(licensesView))),
})

export async function moreView(): Promise<View> {
  const last = await getSetting<number | null>('lastBackup', null)
  const old = last === null || Date.now() - last > 30 * 86_400_000
  const items: [string, string, ViewFactory][] = [
    ['Ziele', 'Energie, Makros und Wasser', goalsView],
    ['Rezepte', 'Nährwerte pro Portion', recipesView],
    ['Meine Lebensmittel', 'Gescannt und selbst angelegt', foodsView],
    ['Essen per Foto', getKey() ? 'Schlüssel gespeichert' : 'Kostenlosen Google-Schlüssel einrichten', () => keyView()],
    ['Sicherung', old ? 'Seit über 30 Tagen keine Sicherung' : 'Export und Import', backupView],
    ['Test und Diagnose', 'Verbindung, Offline-Stand, Protokoll', diagnosticsView],
    ['Quellen und Lizenzen', 'Woher die Nährwerte kommen', sourcesView],
  ]
  if (last === null) items.find(([title]) => title === 'Sicherung')![1] = 'Noch keine Sicherung angelegt'
  const theme = h('select', { id: 'theme', onchange: () => setTheme(theme.value as Theme) },
    ...Object.entries(THEMES).map(([value, text]) => h('option', { value, selected: value === getTheme() }, text)))
  return { element: h('main', {}, header('Mehr'), h('ul', { className: 'products menu' }, ...items.map(([title, text, view]) => h('li', {},
    h('button', { type: 'button', onclick: () => open(view) }, h('span', {}, title, h('small', {}, text)), h('span', { 'aria-hidden': 'true' }, '›'))))),
    h('div', { className: 'text-field' }, h('label', { htmlFor: 'theme' }, 'Darstellung'), theme)) }
}
