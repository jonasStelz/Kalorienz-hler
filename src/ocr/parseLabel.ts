import { emptyNutrients, kcalFromMacros, KJ_PER_KCAL, NUTRIENTS, type Basis, type Nutrient, type Nutrients } from '../core/nutrition'

export interface LabelReading {
  nutrients: Nutrients
  basis: Basis
  /** Fields that were read with low certainty and need a second look. */
  uncertain: Nutrient[]
  /** False if no "100 g" or "100 ml" was found, so the values may be per portion. */
  basisFound: boolean
  notes: string[]
}

const LABELS: [Exclude<Nutrient, 'kcal'>, RegExp][] = [
  // Not "ungesättigt", "unsaturated" or "insaturés".
  ['saturated', /(?<!un)ges.tt|(?<!un|in)satur/i],
  ['sugar', /zucker|sugars?\b|sucres|zuccheri/i],
  ['carbs', /kohlen\s?h[yv]drat|carboh[yv]drate|glucides|carboidrati/i],
  ['protein', /eiwei|protein|prot[ée]ines/i],
  ['salt', /\bsalz|\bsalt\b|\bsel\b|\bsale\b/i],
  ['fat', /\bfett\b|\bfat\b|mati[èe]res grasses|\bgrassi\b/i],
]
/** Rows that mention a nutrient word but are not that nutrient. */
const NOT_FAT = /ges.tt|satur|fetts.ur/i
const UNSATURATED = /unges.tt|(?:un|in)satur/i

interface Cell {
  value: number
  /** Value if a trailing 9 is really a misread "g". */
  alternative: number | null
  /** The digits were corrected, so the person should compare them. */
  corrected: boolean
}

/** Fixes character mix-ups that OCR makes inside numbers. */
function normalise(line: string): string {
  return line
    .replace(/(?<=\d[.,]?)[oO](?=[\d\s.,]|$)/g, '0')
    .replace(/(?<![A-Za-zÄÖÜäöüß])[oO](?=[.,]\s?\d)/g, '0')
    .replace(/(?<=\d)[.,]\s(?=\d)/g, ',')
    .replace(/(?<=\d)\s[.,](?=\d)/g, ',')
    .replace(/(?<![A-Za-z\d])[lI|](?=[.,]\d)/g, '1')
}

/**
 * Tesseract often reads the unit "g" as 9: "6,3 g" becomes "6,39" or "6,39g".
 * Labels print at most one decimal for macros and at most three for salt, so longer ones are misreads.
 */
function readCells(text: string, key: Nutrient): Cell[] {
  const maxDecimals = key === 'salt' ? 3 : 1
  const cells: Cell[] = []
  // Percentages are reference intakes, not amounts.
  const cleaned = text.replace(/\d+(?:[.,]\d+)?\s?%/g, ' ')
  for (const match of cleaned.matchAll(/(\d+(?:[.,]\d+)?)(\s?m?g\b)?(\s9g?(?![\d.,]))?/g)) {
    if (/m/.test(match[2] ?? '')) {
      cells.push({ value: Number(match[1]!.replace(',', '.')) / 1000, alternative: null, corrected: true })
      continue
    }
    const digits = match[1]!.replace(',', '.')
    const decimals = digits.split('.')[1]?.length ?? 0
    const shorter = Number(digits.slice(0, -1))
    if (digits.endsWith('9') && decimals > maxDecimals) {
      cells.push({ value: shorter, alternative: null, corrected: true })
    } else if (decimals === 0 && Number(digits) > 100 && digits.length === 3) {
      // More than 100 g per 100 g: the decimal comma was lost.
      cells.push({ value: Number(digits) / 10, alternative: null, corrected: true })
    } else {
      const misread = !match[2] && !match[3] && digits.endsWith('9') && digits.length > 1 && decimals !== 1
      cells.push({ value: Number(digits), alternative: misread ? shorter : null, corrected: false })
    }
  }
  return cells
}

function readEnergy(lines: string[], column: number, expected: number | null): { kcal: number | null; certain: boolean; note?: string } {
  const start = lines.findIndex((line) => /energie|brennwert|energy|[ée]nergie/i.test(line))
  const numbers: number[] = []
  const kcal: number[] = []
  const kj: number[] = []
  lines.forEach((line, index) => {
    const nearLabel = start >= 0 && index >= start && index <= start + 2
    if (!/k\s?[ck]a[l1I|]|\bk\s?[jJ]\b/i.test(line) && !nearLabel) return
    if (index > start && LABELS.some(([, pattern]) => pattern.test(line))) return
    // A thousands separator would otherwise split "2.252 kJ" into a decimal.
    const text = line.replace(/\b(\d)\s(\d{3})(?=\s*k\s?j)/gi, '$1$2').replace(/\b(\d)\.(\d{3})\b/g, '$1$2').replace(/(\d)\.(?=\d)/g, '$1,').replace(/\d+\s?%/g, ' ').replace(/100\s?(g|ml)\b/gi, ' ')
    for (const m of text.matchAll(/(\d+(?:,\d+)?)/g)) numbers.push(Number(m[1]!.replace(',', '.')))
    for (const m of text.matchAll(/(\d+(?:,\d+)?)\s*k\s?[ck]a[l1I|]/gi)) kcal.push(Number(m[1]!.replace(',', '.')))
    for (const m of text.matchAll(/(\d+(?:,\d+)?)\s*k\s?j/gi)) kj.push(Number(m[1]!.replace(',', '.')))
  })

  // Strongest evidence: two numbers whose ratio is kJ/kcal. It also works if units were misread.
  const pairs: number[] = []
  const used = new Set<number>()
  numbers.forEach((a, i) => {
    if (used.has(i)) return
    for (let j = 0; j < numbers.length; j++) {
      if (j === i || used.has(j) || numbers[j]! < 1) continue
      const small = numbers[j]!
      if (a >= 20 && Math.abs(a - small * KJ_PER_KCAL) <= Math.max(3, 0.03 * a)) {
        pairs.push(small)
        used.add(i).add(j)
        break
      }
    }
  })
  // If the macros are known, they show which number is the 100 g value.
  const fitting = [...pairs, ...kcal].find((value) => expected !== null && Math.abs(value - expected) <= Math.max(10, 0.12 * expected))
  if (fitting !== undefined) return { kcal: fitting, certain: true }
  if (pairs.length > 0) return { kcal: pairs[Math.min(column, pairs.length - 1)]!, certain: true }
  if (kcal.length > 0) return { kcal: kcal[Math.min(column, kcal.length - 1)]!, certain: false }
  if (kj.length > 0) {
    const value = kj[Math.min(column, kj.length - 1)]!
    return { kcal: Math.round(value / KJ_PER_KCAL), certain: false, note: `Nur kJ gelesen, kcal aus ${value} kJ umgerechnet.` }
  }
  return { kcal: null, certain: false }
}

/** Reads a nutrition table from OCR text. Unreadable values stay null. */
export function parseLabel(text: string): LabelReading {
  const lines = text.split('\n').map((line) => normalise(line.trim())).filter(Boolean)
  const nutrients = emptyNutrients()
  const uncertain = new Set<Nutrient>()
  const notes: string[] = []

  const basisMatch = /100\s?(ml|m1|mI|g|9)(?![a-z\d])/i.exec(lines.join('\n'))
  const basis: Basis = basisMatch && /^m/i.test(basisMatch[1]!) ? 'ml' : 'g'

  // The 100 g column is usually first. If a header names a portion before it, use the second.
  const header = lines.find((line) => /100\s?(ml|m1|g|9)(?![a-z\d])/i.test(line)) ?? ''
  const portionAt = header.search(/portion|serving|st[üu]ck|riegel|glas|(?<![\d.,])(?!100)\d+\s?(g|ml)\b/i)
  const column = portionAt >= 0 && portionAt < header.search(/100/) && !/portionen/i.test(header) ? 1 : 0

  const found: Partial<Record<Nutrient, Cell>> = {}
  lines.forEach((line, index) => {
    for (const [key, pattern] of LABELS) {
      if (found[key]) continue
      const match = pattern.exec(line)
      if (!match || (key === 'fat' && NOT_FAT.test(line.slice(0, match.index + 20)))) continue
      let cells = readCells(line.slice(match.index), key)
      const next = lines[index + 1]
      // Long multilingual labels wrap: take the numbers from the next line if it has no own label.
      if (cells.length === 0 && next && !LABELS.some(([, p]) => p.test(next)) && !(key === 'saturated' ? UNSATURATED : NOT_FAT).test(next)) cells = readCells(next, key)
      const cell = cells[Math.min(column, cells.length - 1)]
      if (!cell) continue
      found[key] = cell
      if (column >= cells.length || cell.corrected) uncertain.add(key)
      break
    }
  })

  for (const key of ['fat', 'saturated', 'carbs', 'protein', 'sugar', 'salt'] as const) nutrients[key] = found[key]?.value ?? null
  const energy = readEnergy(lines, column, kcalFromMacros(nutrients))
  nutrients.kcal = energy.kcal
  if (energy.kcal !== null && !energy.certain) uncertain.add('kcal')
  if (energy.note) notes.push(energy.note)

  // A trailing "g" is often read as 9 ("6,39" for "6,3 g"). Pick the reading that fits the energy.
  const macros = ['fat', 'carbs', 'protein'] as const
  if (energy.kcal !== null && macros.every((key) => found[key])) {
    let best = Infinity
    for (let mask = 0; mask < 8; mask++) {
      const trial = { ...nutrients }
      let valid = true
      macros.forEach((key, bit) => {
        if (!(mask & (1 << bit))) return
        const alternative = found[key]!.alternative
        if (alternative === null) valid = false
        else trial[key] = alternative
      })
      const difference = valid ? Math.abs(kcalFromMacros(trial)! - energy.kcal) : Infinity
      if (difference < best) {
        best = difference
        for (const key of macros) nutrients[key] = trial[key]
      }
    }
  }
  for (const key of ['fat', 'saturated', 'carbs', 'protein', 'sugar', 'salt'] as const) if (found[key]?.alternative != null) uncertain.add(key)
  const { sugar, carbs, saturated, fat } = nutrients
  if (saturated !== null && fat !== null && saturated > fat && found.saturated!.alternative !== null) nutrients.saturated = found.saturated!.alternative
  if (sugar !== null && carbs !== null && sugar > carbs && found.sugar!.alternative !== null) nutrients.sugar = found.sugar!.alternative

  return {
    nutrients, basis, basisFound: basisMatch !== null, notes,
    uncertain: NUTRIENTS.filter((key) => uncertain.has(key)),
  }
}
