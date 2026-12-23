import Dexie, { type EntityTable } from 'dexie'
import type { Basis, Extras, Nutrients } from '../core/nutrition'

export type Source = 'off' | 'label' | 'manual'

export interface Product extends Extras {
  /** 8 or 13 digits, see parseCode. */
  code: string
  name: string
  brand: string
  basis: Basis
  nutrients: Nutrients
  /** Where the values came from first. */
  source: Source
  /** True once the person has changed values, so a refresh must not silently replace them. */
  edited: boolean
  notes: string[]
  lastAmount: number | null
  savedAt: number
}

/** Prototype-only log that can be copied into a test report. */
export interface LogEntry { id: number; at: number; text: string }

// The database keeps the app's first working title: renaming it would lose stored entries.
export const db = new Dexie('krume') as Dexie & {
  products: EntityTable<Product, 'code'>
  log: EntityTable<LogEntry, 'id'>
}
db.version(1).stores({ products: 'code, savedAt', log: '++id' })

export async function log(text: string): Promise<void> {
  await db.log.add({ at: Date.now(), text } as LogEntry)
}
