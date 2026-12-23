/** Lower case, without accents, so that "muesli", "Müsli" and "musli" find each other. */
export function normalise(text: string): string {
  return text.toLowerCase().replace(/ß/g, 'ss').replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
}

/**
 * Every query word has to occur. Lower is better: whole first word, start of the name,
 * start of a word, inside a word. Short names win, they are usually the plain food.
 */
export function rank(name: string, query: string): number | null {
  const words = query.split(' ')
  let score = 0
  for (const word of words) {
    const at = name.indexOf(word)
    if (at < 0) return null
    const wordStart = ` ${name}`.indexOf(` ${word}`)
    const whole = ` ${name} `.includes(` ${word} `)
    if (wordStart === 0) score += whole ? 0 : 20
    else if (wordStart > 0) score += whole ? 30 : 45
    else score += 80
  }
  return score + name.length / 10
}

export function search<T>(items: T[], nameOf: (item: T) => string, input: string, limit: number): T[] {
  const query = normalise(input)
  if (query.length < 2) return []
  const hits: { item: T; score: number }[] = []
  for (const item of items) {
    const score = rank(nameOf(item), query)
    if (score !== null) hits.push({ item, score })
  }
  return hits.sort((a, b) => a.score - b.score).slice(0, limit).map((hit) => hit.item)
}
