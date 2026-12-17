import { replay } from '@caro/game-core'
import type { GameRecord } from '@caro/shared-types'
import { gameRecordSchema } from '@caro/shared-types'

const maxEncoded = 16_000
const maxRecord = 256_000
const key = 'caro-challenge'

export function challengeToken(hash: string): string | null {
  return new URLSearchParams(hash.slice(1)).get(key)
}

export function challengeUrl(base: string, token: string): URL {
  const url = new URL(base)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid link')
  url.search = ''
  url.hash = new URLSearchParams({[key]: token}).toString()
  return url
}

export async function encodeChallenge(record: GameRecord): Promise<string> {
  const raw = JSON.stringify(record)
  const bytes = new TextEncoder().encode(raw)
  if (bytes.byteLength > maxRecord) throw new Error('Thế cờ quá dài để chia sẻ.')
  const packed = new Uint8Array(await new Response(new Blob([bytes]).stream()
    .pipeThrough(new CompressionStream('deflate'))).arrayBuffer())
  let binary = ''
  for (const byte of packed) binary += String.fromCharCode(byte)
  const token = btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  if (token.length > maxEncoded) throw new Error('Thế cờ quá dài để chia sẻ.')
  return token
}

export async function decodeRecord(token: string) {
  if (!token.length || token.length > maxEncoded || !/^[a-zA-Z0-9_-]+$/.test(token)) throw new Error('Invalid challenge')
  const bytes = Uint8Array.from(atob(token.replaceAll('-', '+').replaceAll('_', '/')), x => x.charCodeAt(0))
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0
  let json = ''
  try {
    for (;;) {
      const {done, value} = await reader.read()
      if (done) break
      size += value.length
      if (size > maxRecord) throw new Error('Challenge is too large')
      json += decoder.decode(value, {stream: true})
    }
  } finally { await reader.cancel() }
  return gameRecordSchema.parse(JSON.parse(json + decoder.decode()) as unknown)
}

export async function decodeChallenge(token: string) {
  const record = await decodeRecord(token)
  const game = replay(record)
  if (game.phase !== 'playing' || !game.turn?.stone || game.outcome) throw new Error('Challenge needs an active turn')
  return {record, game}
}
