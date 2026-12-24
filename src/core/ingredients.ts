import { normalise } from './search'

/** Grams (or ml) of one unit. "ml" is the weight of a millilitre, also used for spoons. */
export type Weights = Partial<Record<'ml' | 'stk' | 'zehe' | 'scheibe' | 'bund' | 'pkg' | 'dose' | 'glas' | 'becher', number>>
export interface Known { /** Several codes: the person has to choose. */ codes: string[]; can?: string; weights: Weights }

type Row = [names: string, codes: string, weights?: Weights, can?: string]

/**
 * Everyday ingredient names and their entry in the built-in food table. The names of the table do not
 * tell which entry a recipe means ("Mais roh" is dry grain), so this list is made by hand.
 * The weights are usual household values, not measured ones. The app marks what is calculated with them.
 */
export const ROWS: Row[] = [
  // Vegetables
  ['Karotte, Karotten, Möhre, Möhren', 'G620100', { stk: 80, bund: 400 }],
  ['Zwiebel, Zwiebeln, Speisezwiebel, gelbe Zwiebel, rote Zwiebel, rote Zwiebeln, weiße Zwiebel', 'G480100', { stk: 90 }],
  ['Schalotte, Schalotten', 'G485100', { stk: 30 }],
  ['Frühlingszwiebel, Frühlingszwiebeln, Jungzwiebel, Jungzwiebeln, Lauchzwiebel, Lauchzwiebeln', 'G482100', { stk: 20, bund: 120 }],
  ['Knoblauch, Knoblauchzehe, Knoblauchzehen', 'G490100', { stk: 4, zehe: 4, ml: 0.6 }],
  ['Kartoffel, Kartoffeln, Erdapfel, Erdäpfel, festkochende Kartoffeln, mehlige Kartoffeln, festkochende Erdäpfel, mehlige Erdäpfel, speckige Erdäpfel', 'K110100', { stk: 100 }],
  ['Süßkartoffel, Süßkartoffeln', 'K420100', { stk: 250 }],
  ['Tomate, Tomaten, Paradeiser, Fleischtomate, Fleischtomaten', 'G561100', { stk: 100, dose: 400 }, 'G568900'],
  ['Cherrytomate, Cherrytomaten, Cocktailtomaten, Kirschtomaten, Cocktailparadeiser', 'G561100', { stk: 15 }],
  ['Dosentomaten, geschälte Tomaten, stückige Tomaten, gehackte Tomaten, geschälte Paradeiser', 'G568900', { dose: 400, pkg: 400 }],
  ['Paprika, Paprikas, Paprikaschote, Paprikaschoten, rote Paprika, roter Paprika', 'G543100', { stk: 160 }],
  ['grüne Paprika, grüner Paprika', 'G541100', { stk: 160 }],
  ['gelbe Paprika, gelber Paprika', 'G542100', { stk: 160 }],
  ['Zucchini', 'G582100', { stk: 200 }],
  ['Aubergine, Auberginen, Melanzani', 'G510100', { stk: 250 }],
  ['Gurke, Salatgurke', 'G520100', { stk: 400 }],
  ['Lauch, Porree', 'G470100', { stk: 200 }],
  ['Knollensellerie', 'G660100', {}],
  ['Stangensellerie, Staudensellerie, Selleriestange, Selleriestangen', 'G220100', { stk: 40 }],
  ['Sellerie', 'G660100 G220100', {}],
  ['Brokkoli, Broccoli', 'G312100', { stk: 400 }],
  ['Karfiol, Blumenkohl', 'G311100', { stk: 700 }],
  ['Spinat, Blattspinat, Babyspinat', 'G211100', {}],
  ['Champignon, Champignons, braune Champignons', 'K701100', { stk: 18 }, 'K701902'],
  ['Kürbis, Hokkaido, Hokkaidokürbis', 'G581000', {}],
  ['Kohlrabi', 'G331100', { stk: 250 }],
  ['Rotkraut, Rotkohl', 'G341100', {}],
  ['Weißkraut, Weißkohl, Kraut', 'G342100', {}],
  ['Fisolen, grüne Bohnen', 'G710100', {}, 'G710902'],
  ['Erbsen, grüne Erbsen, TK Erbsen', 'G760100', { ml: 0.65 }, 'G760902'],
  ['Mais, Maiskörner, Zuckermais', 'G570902', { ml: 0.65 }, 'G570902'],
  ['Ingwer', 'R211200', { ml: 0.6 }],
  ['Tomatenmark, Paradeismark', 'R160000', { ml: 1.1 }],
  ['passierte Tomaten, Tomaten passiert, Passata, passierte Paradeiser', 'R161200', { ml: 1.03, dose: 400 }],
  ['Suppengrün, Suppengemüse', 'G093100', {}],
  // Fruit
  ['Zitrone, Zitronen, Biozitrone', 'F601100', { stk: 80 }],
  ['Zitronensaft', 'F601600', { ml: 1.02 }],
  ['Limette, Limetten', 'F602100', { stk: 60 }],
  ['Limettensaft', 'F602600', { ml: 1.02 }],
  ['Orange, Orangen', 'F603100', { stk: 170 }],
  ['Orangensaft', 'F603600', { ml: 1.04 }],
  ['Apfel, Äpfel', 'F110100', { stk: 160 }],
  ['Birne, Birnen', 'F130100', { stk: 160 }],
  ['Banane, Bananen', 'F503100', { stk: 120 }],
  ['Avocado, Avocados', 'F502100', { stk: 160 }],
  ['Marille, Marillen, Aprikose, Aprikosen', 'F201100', { stk: 45 }],
  ['Zwetschke, Zwetschken, Zwetschge, Zwetschgen', 'F223100', { stk: 30 }],
  ['Erdbeere, Erdbeeren', 'F301100', { stk: 15 }],
  ['Heidelbeeren, Blaubeeren', 'F304100', {}],
  ['Himbeeren', 'F302100', {}],
  ['Rosinen', 'F840100', { ml: 0.65 }],
  // Pulses, grain, pasta
  ['rote Linsen, rote Linse', 'H730000', { ml: 0.8 }],
  ['Linsen, braune Linsen, grüne Linsen, Berglinsen, Tellerlinsen, Belugalinsen', 'H725100', { ml: 0.8, dose: 240, glas: 240 }, 'H730902'],
  ['Kichererbsen', 'H720902 G770400', { ml: 0.7, dose: 240, glas: 240 }, 'H720902'],
  ['Kidneybohnen, rote Bohnen', 'H742902 H742100', { ml: 0.7, dose: 240, glas: 240 }, 'H742902'],
  ['weiße Bohnen', 'H740902 H739400', { ml: 0.7, dose: 240, glas: 240 }, 'H740902'],
  ['Reis, Basmatireis, Jasminreis, Langkornreis, Rundkornreis, Risottoreis, Milchreis, weißer Reis', 'C352000', { ml: 0.85 }],
  ['Vollkornreis, Naturreis, brauner Reis', 'C351000', { ml: 0.85 }],
  ['Nudeln, Spaghetti, Penne, Pasta, Fusilli, Farfalle, Tagliatelle, Makkaroni, Rigatoni, Linguine', 'E401000', {}],
  ['Eiernudeln, Bandnudeln, Suppennudeln', 'E432000', {}],
  ['Vollkornnudeln, Vollkornspaghetti', 'E510000', {}],
  ['Reisnudeln', 'C559000', {}],
  ['Couscous', 'C119200', { ml: 0.75 }],
  ['Bulgur', 'C119100', { ml: 0.75 }],
  ['Quinoa', 'C118000', { ml: 0.75 }],
  ['Hirse', 'C332000', { ml: 0.8 }],
  ['Polenta, Maisgrieß', 'C346000', { ml: 0.7 }],
  ['Weichweizengrieß', 'C218000', { ml: 0.7 }],
  ['Hartweizengrieß', 'C219300', { ml: 0.7 }],
  ['Grieß, Weizengrieß', 'C218000', { ml: 0.7 }],
  ['Haferflocken, feine Haferflocken, zarte Haferflocken, grobe Haferflocken, kernige Haferflocken', 'C133000', { ml: 0.4 }],
  ['Mehl, glattes Mehl, griffiges Mehl, universal Mehl, Universalmehl, Weizenmehl, glattes Weizenmehl, griffiges Weizenmehl', 'C214100', { ml: 0.6 }],
  ['Dinkelmehl', 'C234000', { ml: 0.6 }],
  ['Vollkornmehl, Weizenvollkornmehl', 'C211000', { ml: 0.6 }],
  ['Dinkelvollkornmehl', 'C235000', { ml: 0.6 }],
  ['Speisestärke, Maisstärke, Stärke, Maizena', 'C446000', { ml: 0.6 }],
  ['Semmelbrösel, Brösel, Paniermehl', 'B821000', { ml: 0.5 }],
  // Eggs and dairy
  ['Ei, Eier, Hühnerei, Hühnereier', 'E111100', { stk: 55 }],
  ['Eigelb, Eidotter, Dotter', 'E112100', { stk: 18 }],
  ['Eiklar, Eiweiß', 'E113100', { stk: 35 }],
  ['Milch, Vollmilch', 'M111300', { ml: 1.03 }],
  ['Buttermilch', 'M150000', { ml: 1.03, becher: 500 }],
  ['Butter, Süßrahmbutter', 'Q630000', { ml: 0.95 }],
  ['Butterschmalz, Ghee', 'Q683000', { ml: 0.9 }],
  ['Schlagobers, Obers, Schlagsahne, Sahne, Schlagrahm', 'M173900', { ml: 1, becher: 250 }],
  ['Sauerrahm, saure Sahne', 'M172500 M172700', { ml: 1.03, becher: 250 }],
  ['Schmand', 'M172700', { ml: 1.03, becher: 200 }],
  ['Creme fraiche, Crème fraîche', 'M176800 M172900', { ml: 1, becher: 125 }],
  ['Joghurt, Naturjoghurt', 'M141300', { ml: 1.03, becher: 250 }],
  ['Magertopfen, Magerquark', 'M713100', { ml: 1.05, becher: 250, pkg: 250 }],
  ['Topfen, Quark, Speisetopfen', 'M713100 M713300 M713500', { ml: 1.05, becher: 250, pkg: 250 }],
  ['Skyr', 'M710100', { ml: 1.05 }],
  ['Frischkäse', 'M710800 M710700 M820200', { ml: 1, becher: 175, pkg: 175 }],
  ['Mascarpone', 'M7A6800', { ml: 1, becher: 250, pkg: 250 }],
  ['Ricotta', 'M741600', { ml: 1.03, becher: 250, pkg: 250 }],
  ['Mozzarella', 'M032100', { stk: 125, pkg: 125 }],
  ['Feta', 'M012200', { stk: 200, pkg: 200 }],
  ['Parmesan', 'M306400', { ml: 0.4 }],
  ['Emmentaler', 'M304600', { ml: 0.4, scheibe: 25 }],
  ['Bergkäse', 'M302600', { ml: 0.4, scheibe: 25 }],
  ['Gouda', 'M402600', { ml: 0.4, scheibe: 25 }],
  ['Käse, Reibkäse, Reibekäse', 'M402600 M304600 M302600', { ml: 0.4, scheibe: 25 }],
  // Meat, fish, tofu
  ['Faschiertes, gemischtes Faschiertes, Hackfleisch, gemischtes Hackfleisch', 'U050100', {}],
  ['Rinderfaschiertes, Rinderhackfleisch, Rindsfaschiertes, Rinderhack', 'U010100', {}],
  ['Schweinefaschiertes, Schweinehackfleisch', 'U020100', {}],
  ['Hühnerbrust, Hühnerbrustfilet, Hühnerfilet, Hähnchenbrust, Hähnchenbrustfilet, Hähnchenfilet, Hendlbrust', 'V416100', { stk: 160 }],
  ['Putenbrust, Putenbrustfilet, Putenfilet', 'V486100', {}],
  ['Rindsgulasch, Gulaschfleisch, Rindergulasch', 'U151100', {}],
  ['Schweinsfilet, Schweinefilet, Schweinslungenbraten', 'U611100', {}],
  ['Schweinsschnitzel, Schweineschnitzel', 'U541100', { stk: 150 }],
  ['Schweinebauch, Schweinsbauch, Bauchfleisch', 'U642100', {}],
  ['Speck, Speckwürfel, Bauchspeck, Frühstücksspeck, Hamburgerspeck, Bacon', 'W411300', { scheibe: 12 }],
  ['Schinken, Kochschinken, Beinschinken, Pressschinken', 'W424000', { scheibe: 25 }],
  ['Lachs, Lachsfilet', 'T410100', { stk: 150 }],
  ['Räucherlachs', 'T410600', {}],
  ['Thunfisch', 'T121902 T121702 T121100', {}],
  ['Garnelen, Shrimps', 'T753100', {}],
  ['Tofu, Naturtofu', 'H861000', {}],
  // Oils, sugar, sauces
  ['Öl, Pflanzenöl, neutrales Öl, Speiseöl, Rapsöl, Bratöl', 'Q180000', { ml: 0.92 }],
  ['Olivenöl', 'Q120000', { ml: 0.92 }],
  ['Sonnenblumenöl', 'Q320000', { ml: 0.92 }],
  ['Sesamöl', 'Q230000', { ml: 0.92 }],
  ['Kürbiskernöl, Kernöl', 'Q250000', { ml: 0.92 }],
  ['Kokosöl, Kokosfett', 'Q550000', { ml: 0.92 }],
  ['Zucker, Kristallzucker, Feinkristallzucker, weißer Zucker', 'S111000', { ml: 0.85 }],
  ['brauner Zucker, Rohrzucker, Rohrohrzucker', 'S112000', { ml: 0.85 }],
  ['Staubzucker, Puderzucker', 'S111100', { ml: 0.55 }],
  ['Vanillezucker', 'S114000', { ml: 0.85, pkg: 8 }],
  ['Honig', 'S120000', { ml: 1.4 }],
  ['Ahornsirup', 'S151100', { ml: 1.32 }],
  ['Sojasauce, Sojasoße', 'R143000', { ml: 1.15 }],
  ['Senf, scharfer Senf, Dijonsenf, Estragonsenf, mittelscharfer Senf', 'R132000', { ml: 1.05 }],
  ['süßer Senf', 'R135000', { ml: 1.1 }],
  ['Ketchup, Tomatenketchup', 'R141100', { ml: 1.15 }],
  ['Mayonnaise', 'Q991000', { ml: 0.95 }],
  ['Essig, Weinessig, Weißweinessig, Rotweinessig', 'R121000', { ml: 1.01 }],
  ['Apfelessig', 'R123100', { ml: 1.01 }],
  ['Balsamico, Balsamicoessig, Balsamessig', 'R125000', { ml: 1.06 }],
  ['Kokosmilch', 'H154000', { ml: 1, dose: 400 }],
  ['Weißwein, trockener Weißwein', 'P210000', { ml: 0.99 }],
  ['Rotwein, trockener Rotwein', 'P2A3000', { ml: 0.99 }],
  ['Gemüsesuppe, Gemüsebrühe, Suppe, Gemüsefond', 'X416243', { ml: 1 }],
  ['Hühnersuppe, Hühnerbrühe, Hühnerfond', 'X411243', { ml: 1 }],
  ['Rindsuppe, Rinderbrühe, Fleischbrühe, Rinderfond', 'X412053', { ml: 1 }],
  ['Suppenwürfel, Gemüsesuppenwürfel, Brühwürfel', 'R821000', { stk: 10 }],
  ['Suppenpulver, Gemüsesuppenpulver, Gemüsebrühe Pulver, Suppenwürze', 'R821000', { ml: 0.7 }],
  // Baking, nuts
  ['Backpulver', 'R421100', { ml: 0.9, pkg: 16 }],
  ['Germ, frische Germ, Hefe, frische Hefe', 'R459000', { pkg: 42, stk: 42 }],
  ['Trockengerm, Trockenhefe', 'R458000', { ml: 0.65, pkg: 7 }],
  ['Kakao, Kakaopulver, Backkakao', 'S713000 S711000', { ml: 0.45 }],
  ['Zartbitterschokolade, dunkle Schokolade, Kochschokolade', 'S560000', {}],
  ['Mandeln', 'H210100', { ml: 0.6 }],
  ['gemahlene Mandeln, geriebene Mandeln', 'H210400', { ml: 0.45 }],
  ['Walnüsse, Walnuss', 'H120100', { ml: 0.45, stk: 5 }],
  ['Haselnüsse', 'H130100', { ml: 0.55 }],
  ['gemahlene Haselnüsse, geriebene Haselnüsse', 'H130400', { ml: 0.45 }],
  ['Sesam', 'H420100', { ml: 0.6 }],
  ['Leinsamen', 'H410100', { ml: 0.65 }],
  ['Erdnussbutter, Erdnussmus', 'H880200', { ml: 1.05 }],
  ['Salz, Meersalz, Speisesalz', 'R111000', { ml: 1.2 }],
  ['Kräutersalz', 'R115000', { ml: 1.1 }],
]

/** Hardly any energy in usual amounts. Left out of the calculation, but shown to the person. */
const TRACE = new Set(`salz pfeffer meersalz muskat muskatnuss zimt zimtstange kummel kreuzkummel kurkuma curry currypulver garam masala
oregano thymian rosmarin majoran lorbeer lorbeerblatt lorbeerblatter basilikum petersilie schnittlauch dill koriander minze salbei liebstockel krauter
krautersalz chili chilis chilipulver chiliflocken chilischote cayennepfeffer paprikapulver edelsuss rosenscharf nelken gewurznelken kardamom anis sternanis wacholderbeeren
piment safran bohnenkraut estragon knoblauchpulver zwiebelpulver ingwerpulver vanille vanilleschote vanilleextrakt natron italienische provence zitronenschale zitronenabrieb orangenschale schale zitronenzesten
pfefferkorner weisser schwarzer weisse schwarze getrocknet getrocknete getrockneter getrockneten gemahlen gemahlene gemahlener blatter zweig zweige bund prise`.split(/\s+/))
const WATER = new Set(['wasser', 'heisses wasser', 'kaltes wasser', 'warmes wasser', 'lauwarmes wasser', 'kochendes wasser', 'nudelwasser', 'kochwasser', 'eiswurfel', 'mineralwasser'])

/** Words that do not change which food is meant. "getrocknet" or "gekocht" do and are not listed. */
const FILLER = /^(frisch|gross|klein|mittelgross|mittler|gehackt|gerieben|gewurfelt|geschnitten|geschalt|gepresst|zerdruckt|fein|grob|bio|etwas|ganz|reif|weich|kalt|warm|zerlassen|flussig|gehobelt|gewaschen|entkernt|halbiert|geviertelt|geraspelt|nativ|extra|verquirlt|zimmerwarm)(e|er|es|en|em)?$|^(und|oder|zum|zur|fur|den|die|das|der|anbraten|braten|bestreuen|garnieren|servieren|bestauben|bestreichen|abschmecken|nach|geschmack|belieben|bedarf|in|wurfel|wurfeln|scheiben|ringe|ringen|streifen|stucke|stucken|fettfrei|ca)$/
const CAN = new Set(['dose', 'dosen', 'konserve', 'aus', 'der', 'abgetropft', 'glas'])

const KNOWN = new Map<string, Known>()
for (const [names, codes, weights = {}, can] of ROWS)
  for (const name of names.split(', ')) KNOWN.set(normalise(name), { codes: codes.split(' '), weights, can })

export interface Meaning { /** What to search for. */ name: string; /** Too little to count. */ trace: boolean; known: Known | null }

/** Finds out which food an ingredient name means. Unknown words lead to no result, not to a guess. */
export function understand(text: string, unit: string, amount: number | null): Meaning {
  const words = normalise(text).split(' ').filter(Boolean)
  const full = words.join(' ')
  const name = words.filter((word) => !FILLER.test(word)).join(' ') || full
  if (WATER.has(full) || WATER.has(name)) return { name, trace: true, known: { codes: ['N110000'], weights: { ml: 1 } } }
  const little = amount === null || unit === 'prise' || unit === 'msp' || unit === 'tl' || (unit === 'el' && amount <= 3)
    || ((unit === 'stk' || unit === 'bund' || unit === 'other') && amount <= 5) || (unit === 'g' && amount <= 10)
  const parts = name.split(' ')
  // Paprika is a vegetable, but "Paprika edelsüß" and "1 TL Paprika" are the spice.
  const isTrace = parts.every((word) => TRACE.has(word) || (word === 'paprika' && (parts.length > 1 || ['tl', 'el', 'prise', 'msp'].includes(unit))))
  // A given amount of salt is counted: the app shows salt.
  const trace = isTrace && little && !(name.endsWith('salz') && amount !== null)
  let known = KNOWN.get(full) ?? KNOWN.get(name) ?? null
  if (!known) {
    const rest = name.split(' ').filter((word) => !CAN.has(word)).join(' ')
    const canned = rest === name ? undefined : KNOWN.get(rest)
    if (canned?.can) return { name: rest, trace: false, known: { ...canned, codes: [canned.can] } }
  }
  if (known?.can && (unit === 'dose' || unit === 'glas')) known = { ...known, codes: [known.can] }
  return { name, trace, known: isTrace && parts.includes('paprika') ? null : known }
}
