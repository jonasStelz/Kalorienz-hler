import { getKey } from '../data/gemini'
import { NUTRIENT_LABELS } from '../core/nutrition'
import { getGoals } from '../data/days'
import { getSetting } from '../data/db'
import { ownFoods } from '../data/foods'
import { foodList } from './addView'
import { backupView } from './backupView'
import { diagnosticsView } from './diagnosticsView'
import { button, choice, formatNumber, h, iconButton } from './dom'
import { openFood, openNewFood } from './flow'
import { forecastView } from './forecastView'
import { goalsView } from './goalsView'
import { icon, type IconName } from './icons'
import { header, MACROS } from './labels'
import { keyView } from './keyView'
import { friendsRow } from './friendsView'
import { recipesView } from './recipeView'
import { statsView } from './statsView'
import { back, open, type View, type ViewFactory } from './router'
import { diaryNow } from './target'
import { getTheme, setTheme, THEMES, type Theme } from './theme'

async function foodsView(): Promise<View> {
  const foods = (await ownFoods()).filter((food) => food.kind !== 'recipe').sort((a, b) => a.name.localeCompare(b.name, 'de'))
  return { element: h('main', {}, header('Meine Lebensmittel', back), iconButton('plus', 'Neu', () => openNewFood('', diaryNow()), 'primary'),
    foods.length === 0 ? h('p', { className: 'empty-state' }, 'Noch leer') : foodList(foods, (food) => openFood(food.key, diaryNow()))) }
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
    h('h2', {}, 'Koffein'),
    h('p', {}, 'Richtwerte je Tasse und Grenze von 400 mg am Tag für gesunde Erwachsene nach der ', link('EFSA', 'https://www.efsa.europa.eu/en/topics/topic/caffeine'), ', die Werte laut ', link('AGES', 'https://www.ages.at/mensch/ernaehrung-lebensmittel/rueckstaende-kontaminanten-von-a-bis-z/koffein'), '. In Schwangerschaft und Stillzeit gelten 200 mg.'),
    h('p', { className: 'muted' }, 'Erkannt am Namen: Kaffee, Schwarz- und Grüntee, Eistee, Cola und Energydrinks. Kaffee mit viel Milch ist mit einem Espresso von 30 ml gerechnet. Die echte Menge schwankt stark.'),
    h('h2', {}, 'Essen per Foto und Text'),
    h('p', {}, 'Geschätzt von Google Gemini, nur mit deinem eigenen Schlüssel und nur, wenn du ein Foto oder einen Text auswerten lässt. Die Schätzung kann deutlich danebenliegen.'),
    h('h2', {}, 'Sport'),
    h('p', {}, 'Verbrauch geschätzt nach dem ', link('Compendium of Physical Activities 2024', 'https://pacompendium.com'), ', Höhenmeter nach den Formeln des American College of Sports Medicine.'),
    h('p', { className: 'formula' }, '(MET − 1) × Gewicht in kg × Stunden'),
    h('p', { className: 'muted' }, 'Der Ruheumsatz ist abgezogen, er steckt schon im Tagesziel. Uhren zeigen deshalb oft mehr.'),
    h('h2', {}, 'Prognose'),
    h('p', {}, 'Abnahme nach ', link('Hall und andere, Lancet 2011', 'https://doi.org/10.1016/S0140-6736(11)60812-X'), ', vereinfacht: Je Kilogramm weniger Gewicht verbraucht der Körper etwa 24 kcal am Tag weniger.'),
    h('h2', {}, 'Fitnessplan'),
    h('p', {}, 'Grundregel nach dem ', link('American College of Sports Medicine (2026)', 'https://acsm.org/resistance-training-guidelines-update-2026/'), ': jede große Muskelgruppe mindestens zweimal pro Woche. Übungsauswahl, Wiederholungen und Steigerung sind Faustregeln dieser App und ersetzen keine Beratung.'),
    h('h2', {}, 'Software'),
    h('p', {}, 'zxing-cpp, zxing-wasm, Tesseract, tesseract.js, Dexie, Workbox, Tabler Icons und die Schrift Figtree. Danke an alle, die daran arbeiten.'),
    button('Lizenztexte anzeigen', () => open(licensesView))),
})

export async function moreView(): Promise<View> {
  const [last, goals, friends] = await Promise.all([getSetting<number | null>('lastBackup', null), getGoals(), friendsRow()])
  const old = last !== null && Date.now() - last > 30 * 86_400_000
  const row = (name: IconName, title: string, view: ViewFactory, warning = '') => h('li', {},
    h('button', { type: 'button', onclick: () => open(view) }, h('span', { className: 'menu-icon' }, icon(name)), h('span', { className: 'grow' }, title, warning && h('small', { className: 'warn-text' }, warning)), icon('next')))
  const group = (title: string, ...rows: HTMLElement[]) => [h('h2', { className: 'group' }, title), h('ul', { className: 'products card menu' }, ...rows)]
  const macros = MACROS.filter((key) => goals[key] !== null).map((key) => `${NUTRIENT_LABELS[key]} ${goals[key]} g`).join(', ')
  return { element: h('main', {}, header('Mehr'),
    h('button', { type: 'button', className: 'card goal-card', onclick: () => open(goalsView) }, h('span', { className: 'grow' }, 'Mein Tagesziel',
      h('strong', {}, goals.kcal === null ? 'Festlegen' : `${formatNumber(goals.kcal, 0)} kcal`), h('small', {}, macros || 'Energie, Makros und Wasser')), icon('next')),
    h('ul', { className: 'products card menu' }, row('forecast', 'Prognose', forecastView), row('chart', 'Auswertung', statsView), ...(friends ? [row('friends', 'Freunde', friends)] : [])),
    ...group('Essen',
      row('pot', 'Rezepte', recipesView),
      row('apple', 'Meine Lebensmittel', foodsView),
      row('camera', 'Essen per Foto und Text', () => keyView(), getKey() ? '' : 'Noch nicht eingerichtet')),
    h('h2', { className: 'group' }, 'Darstellung'),
    choice('Darstellung', Object.entries(THEMES) as [Theme, string][], getTheme(), setTheme),
    ...group('Daten und App',
      row('save', 'Sicherung', backupView, last === null ? 'Noch keine Sicherung' : old ? 'Älter als 30 Tage' : ''),
      row('pulse', 'Test und Diagnose', diagnosticsView),
      row('info', 'Quellen und Lizenzen', sourcesView))) }
}
