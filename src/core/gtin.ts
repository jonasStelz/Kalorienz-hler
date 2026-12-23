/** GS1 check digit for a digit string without its check digit. */
export function checkDigit(body: string): number {
  let sum = 0
  for (let i = 0; i < body.length; i++) {
    const digit = body.charCodeAt(body.length - 1 - i) - 48
    sum += i % 2 === 0 ? digit * 3 : digit
  }
  return (10 - (sum % 10)) % 10
}

export function hasValidCheckDigit(code: string): boolean {
  return /^\d{8,14}$/.test(code) && checkDigit(code.slice(0, -1)) === Number(code.at(-1))
}

/** Expands a UPC-E code (8 digits incl. number system and check digit) to UPC-A, or null. */
export function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null
  const ns = code[0]!
  const d = code.slice(1, 7)
  const last = Number(d[5])
  let body: string
  if (last <= 2) body = d.slice(0, 2) + last + '0000' + d.slice(2, 5)
  else if (last === 3) body = d.slice(0, 3) + '00000' + d.slice(3, 5)
  else if (last === 4) body = d.slice(0, 4) + '00000' + d[4]
  else body = d.slice(0, 5) + '0000' + last
  const upcA = ns + body + code[7]
  return hasValidCheckDigit(upcA) ? upcA : null
}

export type CodeKind = 'EAN-8' | 'EAN-13' | 'UPC-A' | 'UPC-E'

export type ParsedCode =
  | { ok: true; /** Storage and lookup key: 8 digits (EAN-8) or 13 digits. */ key: string; kind: CodeKind }
  | { ok: false; reason: 'format' | 'length' | 'checksum' }

/**
 * Validates a code and maps it to one key per product, so that a UPC-A, its
 * zero-suppressed UPC-E form and the EAN-13 form with leading zero are the same product.
 */
export function parseCode(raw: string, kind?: CodeKind): ParsedCode {
  const code = raw.replace(/[\s-]/g, '')
  if (!/^\d+$/.test(code)) return { ok: false, reason: 'format' }

  if (code.length === 13 || code.length === 12) {
    if (!hasValidCheckDigit(code)) return { ok: false, reason: 'checksum' }
    const key = code.padStart(13, '0')
    return { ok: true, key, kind: key.startsWith('0') ? 'UPC-A' : 'EAN-13' }
  }
  if (code.length === 8) {
    const upcA = expandUpcE(code)
    const ean8 = hasValidCheckDigit(code)
    // Eight typed digits can be either format. EAN-8 numbers starting with 0 are reserved
    // for in-store use, so a valid UPC-E wins there; otherwise EAN-8 wins.
    const useUpcE = kind === 'UPC-E' || (kind !== 'EAN-8' && upcA !== null && (!ean8 || code[0] === '0'))
    if (useUpcE) return upcA ? { ok: true, key: '0' + upcA, kind: 'UPC-E' } : { ok: false, reason: 'checksum' }
    return ean8 ? { ok: true, key: code, kind: 'EAN-8' } : { ok: false, reason: 'checksum' }
  }
  return { ok: false, reason: 'length' }
}

/** EAN-13 codes starting with 2 are assigned by the shop itself, often with the weight encoded. */
export function isInStoreCode(key: string): boolean {
  return key.length === 13 && key.startsWith('2')
}
