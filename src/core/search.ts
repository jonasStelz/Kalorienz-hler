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

// Everyday words and what the table calls them, both normalised.
const WORDS: Record<string, string> = {
  nudel: 'teigwaren', nudeln: 'teigwaren', pasta: 'teigwaren', spaghetti: 'teigwaren', penne: 'teigwaren',
  ei: 'huhnerei', eier: 'huhnerei', huhn: 'hahnchen', huhnchen: 'hahnchen', huhnerfleisch: 'hahnchen',
  // Austrian names
  topfen: 'speisequark', paradeiser: 'tomate', erdapfel: 'kartoffel', marille: 'aprikose', marillen: 'aprikose', karfiol: 'blumenkohl', fisolen: 'bohnen',
  schlagobers: 'schlagsahne', obers: 'sahne', semmel: 'brotchen', semmeln: 'brotchen', faschiertes: 'hackfleisch', kren: 'meerrettich', ribisel: 'johannisbeere',
  melanzani: 'aubergine', vogerlsalat: 'feldsalat', eierschwammerl: 'pfifferling', zwetschke: 'pflaume', zwetschken: 'pflaume',
}
const PREFIXES: [string, string][] = [['rinder', 'rind'], ['schweine', 'schwein'], ['puten', 'pute'], ['huhner', 'hahnchen'], ['kalbs', 'kalb']]

/** Other ways to say a query: everyday words, "Rinder-" for "Rind", singular for plural. */
function variants(query: string): string[] {
  const map = (change: (word: string) => string) => query.split(' ').map(change).join(' ').trim()
  return [...new Set([
    map((word) => WORDS[word] ?? word),
    map((word) => { const prefix = PREFIXES.find(([from]) => word.startsWith(from) && word.length > from.length); return prefix ? prefix[1] + word.slice(prefix[0].length) : word }),
    map((word) => (word.length > 4 ? word.replace(/(?<=nuss)e$|n$/, '') : word)),
  ])].filter((text) => text !== query)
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
  const hits: { item: T; score: number }[] = []
  for (const item of items) {
    let best = Infinity
    for (const name of namesOf(item)) {
      best = Math.min(best, rank(name, query) ?? Infinity)
      for (const other of others) best = Math.min(best, (rank(name, other) ?? Infinity) + 5)
    }
    if (best < Infinity) hits.push({ item, score: best })
  }
  return hits.sort((a, b) => a.score - b.score).slice(0, limit).map((hit) => hit.item)
}
