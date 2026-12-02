import { randomUUID } from 'node:crypto'
import { createClient } from 'redis'

export interface QueueIndex {
  add(id: string, rating: number): Promise<void>
  remove(id: string): Promise<void>
  between(minimum: number, maximum: number): Promise<readonly string[]>
  close(): Promise<void>
}

export async function openQueue(url: string | undefined): Promise<QueueIndex> {
  if (!url) {
    const scores = new Map<string, number>()
    return {
      async add(id, rating) { scores.set(id, rating) },
      async remove(id) { scores.delete(id) },
      async between(minimum, maximum) {
        return [...scores].filter(([, rating]) => rating >= minimum && rating <= maximum).map(([id]) => id)
      },
      async close() {},
    }
  }
  const client = createClient({ url, socket: { connectTimeout: 5000, reconnectStrategy: (attempt) => Math.min(1000 * (attempt + 1), 5000) } })
  client.on('error', (error: Error) => console.error('Redis queue:', error.message))
  // Keep every server instance's live queue isolated. Expiry cleans up entries after crashes.
  const key = 'caro:matchmaking:' + randomUUID()
  const requireConnection = (): void => { if (!client.isReady) throw new Error('Redis queue unavailable') }
  try {
    const connecting = client.connect()
    const timeout = setTimeout(() => { if (!client.isReady && client.isOpen) void client.disconnect() }, 6000)
    try { await connecting } finally { clearTimeout(timeout) }
  } catch {
    throw new Error('Could not connect to the Redis queue')
  }
  return {
    async add(id, rating) {
      requireConnection()
      await client.multi().zAdd(key, { score: rating, value: id }).expire(key, 86400).exec()
    },
    async remove(id) { requireConnection(); await client.zRem(key, id) },
    async between(minimum, maximum) {
      requireConnection()
      return client.zRangeByScore(key, minimum, maximum)
    },
    async close() {
      if (client.isReady) {
        try { await client.del(key) } finally { await client.quit() }
      } else if (client.isOpen) {
        await client.disconnect()
      }
    },
  }
}
