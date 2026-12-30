export type Prize = { t: string; w?: number }
export type Link = { v: 1; id: string; prizes: Prize[] }
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })
export const characters = (text: string) => Array.from(text).length
function base64(bytes: Uint8Array) {
  return btoa(Array.from(bytes, (x) => String.fromCharCode(x)).join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}
// A typo check for creator links. Anyone with the URL can still author a new link.
function checksum(id: string, prizes: Prize[]) {
  let hash = 2166136261
  for (const byte of encoder.encode(JSON.stringify([id, prizes]))) hash = Math.imul(hash ^ byte, 16777619)
  return (hash >>> 0).toString(36)
}
export function createLink(prizes: Prize[]): Link {
  const nonce = base64(crypto.getRandomValues(new Uint8Array(12)))
  return { v: 1, id: 'p1.' + nonce + '.' + checksum(nonce, prizes), prizes }
}
export function encode(data: Link) {
  return '#p=' + base64(encoder.encode(JSON.stringify(data)))
}
export function decode(hash: string): Link | null {
  if (hash.length > 16000 || !/^#p=[\w-]+$/.test(hash)) return null
  try {
    const b = hash.slice(3)
    const bytes = Uint8Array.from(atob(b.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
    if (base64(bytes) !== b) return null
    const d = JSON.parse(decoder.decode(bytes))
    if (
      d?.v !== 1 ||
      typeof d.id !== 'string' ||
      !d.id.trim() ||
      d.id.length > 256 ||
      Object.keys(d).length !== 3 ||
      !Array.isArray(d.prizes) ||
      d.prizes.length < 1 ||
      d.prizes.length > 10
    )
      return null
    for (const p of d.prizes) {
      if (
        typeof p?.t !== 'string' ||
        !p.t.trim() ||
        characters(p.t) > 80 ||
        Object.keys(p).some((k) => k !== 't' && k !== 'w') ||
        (p.w !== undefined && (!Number.isFinite(p.w) || p.w <= 0))
      )
        return null
    }
    if (d.id.startsWith('p1.')) {
      const [, nonce, sum, ...extra] = d.id.split('.')
      if (extra.length || !/^[-\w]{16}$/.test(nonce) || sum !== checksum(nonce, d.prizes)) return null
    }
    return d
  } catch {
    return null
  }
}
