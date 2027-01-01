import { MISLEADING, PARTS, SYNONYMS } from './synonyms'

/** Lower case, without accents, so that "muesli", "Müsli" and "musli" find each other. */
export function normalise(text: string): string {
  return text.toLowerCase().replace(/ß/g, 'ss').replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
}

/** The table splits compounds ("Hafer Flocken", "Rind Hackfleisch"), people write one word. */
export function spellings(name: string): string[] {
  const text = normalise(name)
  const joined = text.replace(/^([a-z]{3,}) ([a-z]{3,})/, '$1$2')
  return joined === text ? [text] : [text, joined]
}

const WORDS = new Map(SYNONYMS.flatMap(([names, table]) => {
  const targets = table.split('; ').map(normalise)
  return names.split(', ').map((name) => [normalise(name), targets] as const)
}))
const WORD_PARTS = PARTS.map((part) => part.map(normalise) as [string, string])
const OTHER_MEANING = new Set(MISLEADING.map(normalise))
/** "Halbe Semmel" means the same food as "Semmel". */
const COUNTS = /^(ein|eine|einen|halb|halbe|halber|halbes|kleine?|grosse?)$/
const PREFIXES: [string, string][] = [['rinder', 'rind'], ['schweine', 'schwein'], ['puten', 'pute'], ['huhner', 'hahnchen'], ['kalbs', 'kalb']]

/** The query with Austrian and everyday names replaced, best match first. */
function translations(words: string[], meant: (word: string) => string[] | undefined): string[] {
  const parts: string[][] = []
  for (let i = 0; i < words.length; i++) {
    const pair = WORDS.get(`${words[i]} ${words[i + 1]}`)
    if (pair) i++
    parts.push(pair ?? meant(words[i]!) ?? [words[i]!])
  }
  const count = Math.max(...parts.map((targets) => targets.length))
  return Array.from({ length: count }, (_, i) => parts.map((targets) => targets[i] ?? targets.at(-1)!).join(' '))
}
const wholeWord = (word: string) => WORDS.get(word) ?? (/.marmelade$/.test(word) ? WORDS.get('marmelade') : undefined)
/** While a longer word is being typed, its beginning is enough. The shortest name is the plain food. */
const begunWord = (word: string) => wholeWord(word) ?? (word.length < 5 ? undefined
  : [...WORDS].filter(([name]) => name.startsWith(word)).sort(([a], [b]) => a.length - b.length)[0]?.[1])

/** Other ways to say a query: everyday words, "Rinder-" for "Rind", singular for plural. With the points each one costs. */
function variants(query: string): [text: string, cost: number][] {
  const all = query.split(' ')
  const words = all.filter((word) => !COUNTS.test(word))
  if (words.length === 0) return []
  const map = (change: (word: string) => string) => words.map(change).join(' ')
  const found: [string, number][] = [
    ...translations(words, wholeWord).map((text, i): [string, number] => [text, 1 + 4 * i]),
    ...translations(words, begunWord).map((text, i): [string, number] => [text, 25 + 4 * i]),
    [map((word) => WORDS.has(word) ? word : WORD_PARTS.reduce((text, [from, to]) => text.replace(from, to), word)), 5],
    [map((word) => { const prefix = PREFIXES.find(([from]) => word.startsWith(from) && word.length > from.length); return prefix ? prefix[1] + word.slice(prefix[0].length) : word }), 5],
    [map((word) => (word.length > 4 ? word.replace(/(?<=nuss)e$|n$/, '') : word)), 5],
  ]
  return found.filter(([text]) => text !== query)
}

/**
 * Every query word has to occur. Lower is better: whole first word, start of the name,
 * start of a word, inside a word. Raw foods and short names win, they are usually the plain food.
 */
export function rank(name: string, query: string): number | null {
  let score = 0
  for (const word of query.split(' ')) {
    if (!name.includes(word)) return null
    const wordStart = ` ${name}`.indexOf(` ${word}`)
    const whole = ` ${name} `.includes(` ${word} `)
    if (wordStart === 0) score += whole ? 0 : 20
    else if (wordStart > 0) score += whole ? 30 : 45
    else score += 80
  }
  return score + name.length / 10 - (/ roh\b/.test(name) ? 2 : 0)
}

export function search<T>(items: T[], namesOf: (item: T) => string[], input: string, limit: number): T[] {
  const query = normalise(input)
  if (query.length < 2) return []
  const others = variants(query)
  const literal = OTHER_MEANING.has(query) ? 40 : 0
  const hits: { item: T; score: number }[] = []
  for (const item of items) {
    let best = Infinity
    for (const name of namesOf(item)) {
      best = Math.min(best, (rank(name, query) ?? Infinity) + literal)
      for (const [other, cost] of others) best = Math.min(best, (rank(name, other) ?? Infinity) + cost)
    }
    if (best < Infinity) hits.push({ item, score: best })
  }
  return hits.sort((a, b) => a.score - b.score).slice(0, limit).map((hit) => hit.item)
}
