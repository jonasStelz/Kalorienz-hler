/**
 * Energy of sports, from the 2024 Adult Compendium of Physical Activities (pacompendium.com, codes in the comments).
 * 1 MET is 1 kcal per kg and hour. One MET is always taken off, because the daily goal already contains resting energy.
 * Climbing is added with the slope part of the ACSM equations for running, walking and cycling, at 5 kcal per litre of oxygen.
 */

/** Middle of the speed range in km/h and its MET value. */
type Pace = [kmh: number, met: number]

interface Moving {
  /** Unit of the distance field. */
  distance: 'km' | 'm'
  paces: Pace[]
  /** Used while distance or duration is missing, in km/h. */
  usual: number
  /** Faster than this is a typing error. */
  fastest: number
  /** kcal per kg of body weight and metre climbed. Absent: climbing is not asked for. */
  climb?: number
  /** Slower than the slowest pace takes as much energy per hour, because of rests or staying afloat. */
  floor?: boolean
}
interface Timed { /** MET per effort, from easy to hard. */ levels: number[] }
export interface Sport { id: string; name: string; energy: Moving | Timed }

const RUN: Pace[] = [[5.1, 3.3], [6.6, 6.5], [7.3, 7.8], [8.2, 8.5], [9.1, 9], [9.9, 9.3], [10.8, 10.5], [11.3, 11], [12.1, 11.8], [12.9, 12], [13.8, 12.5], [14.5, 13], [15.2, 14.8], [16.1, 14.8], [17.7, 16.8], [19.3, 18.5], [20.9, 19.8], [22.5, 23]] // 12026 to 12135
const WALK: Pace[] = [[3.5, 2.8], [4, 3], [5, 3.8], [6, 4.8], [6.8, 5.5], [7.6, 7], [8.4, 8.5]] // 17152 to 17231

export const SPORTS: Sport[] = [
  { id: 'run', name: 'Laufen', energy: { distance: 'km', paces: RUN, usual: 9, fastest: 25, climb: 0.0045 } },
  { id: 'walk', name: 'Gehen', energy: { distance: 'km', paces: WALK, usual: 5, fastest: 12, climb: 0.009 } },
  { id: 'hike', name: 'Wandern', energy: { distance: 'km', paces: WALK, usual: 4, fastest: 12, climb: 0.009 } },
  // 01018, 01019, 01020, 01030, 01040, 01050, 01060
  { id: 'bike', name: 'Radfahren', energy: { distance: 'km', paces: [[8.9, 3.5], [15.1, 5.8], [17.6, 6.8], [20.8, 8], [24.1, 10], [28.2, 12], [33, 16.8]], usual: 18, fastest: 60, climb: 0.009 } },
  // 18292, 18290, 18280, 18294
  { id: 'swim', name: 'Schwimmen', energy: { distance: 'm', paces: [[2.1, 5.8], [2.7, 8], [4.1, 10.5], [4.9, 14.5]], usual: 2, fastest: 8, floor: true } },
  { id: 'strength', name: 'Krafttraining', energy: { levels: [3.5, 5, 6] } }, // 02054, 02052, 02050
  { id: 'interval', name: 'HIIT', energy: { levels: [7, 11] } }, // 02210, 02214
  { id: 'ergometer', name: 'Heimtrainer', energy: { levels: [4, 6, 8] } }, // 01214, 01220, 01228
  { id: 'elliptical', name: 'Crosstrainer', energy: { levels: [5, 9] } }, // 02048, 02049
  { id: 'rowing', name: 'Rudergerät', energy: { levels: [5, 7.5, 11] } }, // 02071, 02072, 02073
  { id: 'yoga', name: 'Yoga', energy: { levels: [2.3, 4] } }, // 02175, 02160
  { id: 'dance', name: 'Tanzen', energy: { levels: [3, 6] } }, // 03040, 03042
  { id: 'football', name: 'Fußball', energy: { levels: [7, 9.5] } }, // 15610, 15605
  { id: 'basketball', name: 'Basketball', energy: { levels: [6, 7.5, 8] } }, // 15050, 15055, 15040
  { id: 'volleyball', name: 'Volleyball', energy: { levels: [3, 4, 6] } }, // 15720, 15710, 15711
  { id: 'tennis', name: 'Tennis', energy: { levels: [5, 6.8, 8] } }, // 15695, 15675, 15676
  { id: 'badminton', name: 'Badminton', energy: { levels: [5.5, 7, 9] } }, // 15030, 15020, 15025
  { id: 'tabletennis', name: 'Tischtennis', energy: { levels: [4] } }, // 15660
  { id: 'climbing', name: 'Klettern', energy: { levels: [5.8, 7.3] } }, // 15537, 15535
  { id: 'martial', name: 'Kampfsport', energy: { levels: [5.3, 10.3] } }, // 15425, 15430
  { id: 'rope', name: 'Seilspringen', energy: { levels: [8.3, 11.8, 12.3] } }, // 15552, 15551, 15550
  { id: 'inline', name: 'Inlineskaten', energy: { levels: [7.5, 9.8, 12.3] } }, // 15591, 15592, 15593
  { id: 'ski', name: 'Skifahren', energy: { levels: [4.3, 6.3, 8] } }, // 19150, 19160, 19170
  // 19080, 19090, 19100, 19110, 19112
  { id: 'crosscountry', name: 'Langlaufen', energy: { distance: 'km', paces: [[4, 6.8], [7.2, 8.5], [10.4, 11.3], [16, 14], [22.5, 16]], usual: 8, fastest: 35 } },
  { id: 'skating', name: 'Eislaufen', energy: { levels: [5.5, 7, 9] } }, // 19020, 19030, 19040
]

export const isMoving = (energy: Sport['energy']): energy is Moving => 'paces' in energy
/** By id, or by name for activities typed in before there was a list. */
export const findSport = (activity: { sport?: string | null; name: string }): Sport | undefined =>
  SPORTS.find((sport) => (activity.sport ? sport.id === activity.sport : sport.name.toLowerCase() === activity.name.trim().toLowerCase()))

export const LEVEL_NAMES: Record<number, string[]> = { 2: ['Locker', 'Hart'], 3: ['Locker', 'Mittel', 'Hart'] }
export const usualLevel = (energy: Timed) => (energy.levels.length === 3 ? 1 : 0)

/** MET above rest at a speed, linear between the known paces. Outside them the energy per km stays the same. */
function effort({ paces, floor }: Moving, kmh: number): number {
  const [first, last] = [paces[0]!, paces.at(-1)!]
  if (kmh <= first[0]) return (first[1] - 1) * (floor ? 1 : kmh / first[0])
  if (kmh >= last[0]) return ((last[1] - 1) * kmh) / last[0]
  const next = paces.findIndex(([speed]) => speed > kmh)
  const [a, b] = [paces[next - 1]!, paces[next]!]
  return a[1] - 1 + ((b[1] - a[1]) * (kmh - a[0])) / (b[0] - a[0])
}

export interface SportInput { kg: number | null; minutes: number | null; km: number | null; climb: number | null; level: number }
export interface SportResult {
  /** Energy on top of resting. null: something is missing. */
  kcal: number | null
  kmh: number | null
  /** The speed is the usual one, because distance or duration is missing. */
  assumed: boolean
  tooFast: boolean
}

export function sportEnergy({ energy }: Sport, { kg, minutes, km, climb, level }: SportInput): SportResult {
  const none: SportResult = { kcal: null, kmh: null, assumed: false, tooFast: false }
  if (!isMoving(energy)) return { ...none, kcal: kg && minutes ? (kg * (energy.levels[level] ?? energy.levels[usualLevel(energy)]!) - kg) * (minutes / 60) : null }
  if (!minutes && !km) return none
  const assumed = !minutes || !km
  const kmh = assumed ? energy.usual : km / (minutes / 60)
  if (kmh > energy.fastest) return { ...none, kmh, tooFast: true }
  const hours = minutes ? minutes / 60 : km! / kmh
  return { kcal: kg ? kg * (effort(energy, kmh) * hours + (energy.climb ?? 0) * (climb ?? 0)) : null, kmh, assumed, tooFast: false }
}

/** Assumed while no body weight is known, so that there is always a suggestion. */
export const USUAL_KG = 75

/** Sports and work that are not in the list, by what people call them. The first match counts, so longer words come first. */
const WORDS: [words: RegExp, met: number[]][] = [
  [/e-?bike|pedelec|elektro(fahr)?rad/, [4, 6, 6.8]], // 01088, 01084, 01080
  [/mountain-?bike|\bmtb\b/, [8.5]], // 01009
  [/spinning/, [9]], // 01270
  [/schneeschuh/, [5.3, 10]], // 19190, 19192
  [/schnee ?(schaufeln|schippen|räumen)/, [5.3, 6, 7.5]], // 19252, 08200, 19254
  [/snowboard/, [7.5]], // 19201
  [/rodel|schlitten/, [7]], // 19180
  [/(?<!wind|kite)surfen|wellenreiten/, [3, 5]], // 18220, 18222
  [/stand-?up|\bsup\b/, [3.8, 5, 6.5]], // 18226, 18227, 18224
  [/kajak|kanu|paddeln/, [3.5, 5, 5.8]], // 18070, 18100, 18050
  [/aqua|wassergymnastik/, [5.5, 7.5]], // 18355, 18358
  [/skateboard|longboard/, [5, 6]], // 15580, 15582
  [/reiten/, [5.5]], // 15370
  [/minigolf/, [3.5]], // 15270
  [/golf/, [4.5]], // 15255
  [/bowling|kegeln/, [3, 3.8]], // 15090, 15092
  [/eishockey/, [8, 10]], // 15360, 15362
  [/hockey/, [7.8]], // 15350
  [/handball/, [8, 12]], // 15330, 15320
  [/football/, [8]], // 15210
  [/rugby/, [6.3, 8.3]], // 15562, 15560
  [/baseball|softball/, [5]], // 15620
  [/squash/, [7.3, 12]], // 15652, 15650
  [/frisbee/, [3, 8]], // 15240, 15250
  [/trampolin/, [6.3, 10.3]], // 15700, 15702
  [/fechten/, [6, 9.8]], // 15200, 15203
  [/bogenschießen/, [4.3]], // 15010
  [/billard|\bdart/, [2.5]], // 15080, 15180
  [/tai ?chi|qi ?gong/, [3.3]], // 15670
  [/boxen|boxsack/, [5.8, 7.8, 12.3]], // 15110, 15120, 15100
  [/pilates/, [1.8, 2.8]], // 02103, 02105
  [/dehnen|stretch/, [2.3]], // 02101
  [/aerobic|zumba/, [4.8, 7.3, 8]], // 02005, 02000, 02006
  [/zirkel|circuit/, [3.5, 5, 7.5]], // 02034, 02035, 02040
  [/liegestütz|calisthenics|eigengewicht|klimmz|sit-?ups/, [2.8, 3.8, 7.5]], // 02024, 02022, 02020
  [/turnen|gymnastik/, [3.8]], // 15300
  [/stiegen|treppe/, [4.5, 6.8, 9.3]], // 17133, 17131, 17134
  [/rasen ?mäh/, [4.5, 5, 6]], // 08125, 08120, 08110
  [/umgraben|graben/, [3.5, 5, 7.3]], // 08045, 08050, 08052
  [/holz ?(hacken|spalten|machen)/, [4.5, 6.5]], // 08019, 08020
  [/garten/, [2, 3.8]], // 08066, 08245
  [/putzen|hausarbeit|staubsaugen/, [2.5, 3.3]], // 05040, 05030
  [/umzug|möbel/, [5.8, 9]], // 05120, 05150
  [/hund|gassi/, [3]], // 17165
]

/** Other names of the sports in the list. Endings such as -laufen come last, so Eislaufen is not running. */
const ALIASES: [words: RegExp, sport: string][] = [
  [/langlauf/, 'crosscountry'], [/eislauf|schlittschuh/, 'skating'], [/inline|rollerblad|rollschuh|skaten/, 'inline'],
  [/heimtrainer|ergometer|hometrainer/, 'ergometer'], [/crosstrainer|ellip/, 'elliptical'], [/ruder/, 'rowing'],
  [/(?<!motor)rad(\b|fahr|tour|el)|fahrrad|(?<!motor)bike|biken|cycling/, 'bike'],
  [/schwimm/, 'swim'], [/kraft|gewichte|hantel|fitness|\bgym\b|workout/, 'strength'], [/hiit|intervall|tabata|crossfit/, 'interval'],
  [/yoga/, 'yoga'], [/tanz/, 'dance'], [/fu(ß|ss)ball|kicken/, 'football'], [/basketball/, 'basketball'], [/volleyball/, 'volleyball'],
  [/tischtennis|ping ?pong/, 'tabletennis'], [/tennis|padel|pickleball/, 'tennis'], [/badminton|federball/, 'badminton'],
  [/kletter|boulder/, 'climbing'], [/kampf|karate|judo|taekwondo|ringen|kick-?box|jiu/, 'martial'], [/seil ?(spring|hüpf)|schnur ?spring/, 'rope'],
  [/\bski/, 'ski'], [/wander|bergsteig|bergtour/, 'hike'], [/spazier|\bgehen|walk/, 'walk'],
  [/lauf|jogg|renn|marathon|sprint/, 'run'],
]

/** Nothing known about it: light, moderate and vigorous in the sense of the Compendium. */
const ANY = [3, 5, 8]

/** MET per effort of anything the person types. Known is false if only the effort counts. */
export function namedEffort(name: string): { levels: number[]; known: boolean } {
  const text = name.trim().toLowerCase()
  const met = WORDS.find(([words]) => words.test(text))?.[1]
  if (met) return { levels: met, known: true }
  const id = ALIASES.find(([words]) => words.test(text))?.[1]
  const energy = (findSport({ name: text }) ?? SPORTS.find((sport) => sport.id === id))?.energy
  if (!energy) return { levels: ANY, known: false }
  // Without a distance the effort stands for a speed around the usual one.
  return { levels: isMoving(energy) ? [0.8, 1, 1.25].map((part) => effort(energy, energy.usual * part) + 1) : energy.levels, known: true }
}
