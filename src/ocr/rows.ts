export interface Cell { text: string; x0: number; y0: number; x1: number; y1: number }

/**
 * Joins separately recognised cells to table rows. Each cell is compared with the nearest
 * cell to its left, so rows may climb or fall slightly across a tilted photo.
 */
export function joinRows(cells: Cell[]): string {
  const middle = (cell: Cell) => (cell.y0 + cell.y1) / 2
  const height = (cell: Cell) => cell.y1 - cell.y0
  const rows: Cell[][] = []
  for (const cell of cells.filter((c) => c.text !== '').sort((a, b) => a.x0 - b.x0)) {
    let best: Cell[] | null = null
    let bestDistance = Infinity
    for (const row of rows) {
      const last = row.at(-1)!
      const distance = Math.abs(middle(last) - middle(cell))
      const overlaps = cell.x0 < last.x1 - height(cell)
      if (!overlaps && distance < 0.6 * Math.max(height(last), height(cell)) && distance < bestDistance) {
        best = row
        bestDistance = distance
      }
    }
    if (best) best.push(cell)
    else rows.push([cell])
  }
  return rows
    .sort((a, b) => middle(a[0]!) - middle(b[0]!))
    .map((row) => row.map((cell) => cell.text).join('  '))
    .join('\n')
}
