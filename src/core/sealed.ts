/**
 * Two friends share one random secret, passed on as the invite code. Everything else comes from it: the key,
 * and for each side the address of its box and the token that allows writing there. Whoever stores the boxes
 * sees only random addresses and sealed content.
 */
export type Side = 'a' | 'b'
export interface Box { address: string; token: string }
export interface Channel { key: CryptoKey; mine: Box; theirs: Box }

const PREFIX = 'KT1-'
const bytes = (text: string) => new TextEncoder().encode(text)
const toText = (data: Uint8Array) => btoa(String.fromCharCode(...data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromText = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0))

export const newSecret = () => toText(crypto.getRandomValues(new Uint8Array(16)))
export const inviteCode = (secret: string) => PREFIX + secret
/** Finds the code also inside a pasted message. */
export const readInvite = (text: string): string | null => /KT1-([\w-]{22})(?![\w-])/.exec(text)?.[1] ?? null

export async function openChannel(secret: string, side: Side): Promise<Channel> {
  const base = await crypto.subtle.importKey('raw', fromText(secret), 'HKDF', false, ['deriveKey', 'deriveBits'])
  const from = (info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: bytes(`kalorientracker ${info}`) })
  const bits = async (info: string) => toText(new Uint8Array(await crypto.subtle.deriveBits(from(info), base, 192)))
  const box = async (of: Side): Promise<Box> => ({ address: await bits(`box ${of}`), token: await bits(`token ${of}`) })
  const [key, mine, theirs] = await Promise.all([
    crypto.subtle.deriveKey(from('key'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']), box(side), box(side === 'a' ? 'b' : 'a'),
  ])
  return { key, mine, theirs }
}

/** The address is authenticated too, so content cannot be moved to the other box. */
export async function seal(key: CryptoKey, address: string, content: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bytes(address) }, key, bytes(JSON.stringify(content))))
  const out = new Uint8Array(iv.length + sealed.length)
  out.set(iv)
  out.set(sealed, iv.length)
  return toText(out)
}

/** null: damaged, or not written by someone with the secret. */
export async function unseal(key: CryptoKey, address: string, text: string): Promise<unknown> {
  try {
    const data = fromText(text)
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12), additionalData: bytes(address) }, key, data.slice(12))))
  } catch { return null }
}
