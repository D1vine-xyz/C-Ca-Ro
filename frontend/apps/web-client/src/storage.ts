import { z } from 'zod'
import { gameRecordSchema } from '@caro/shared-types'
import type { GameRecord } from '@caro/shared-types'
import { difficulties } from '@caro/ai-engine'
import { themeNames } from '@caro/ui-kit'

export const savedSchema = z.strictObject({
  record: gameRecordSchema,
  mode: z.enum(['local', 'ai']),
  difficulty: z.enum(difficulties),
  theme: z.enum(themeNames),
  sound: z.boolean(),
  confirmTouch: z.boolean(),
  hintsUsed: z.int().min(0).max(3),
})
export type SavedMatch = z.output<typeof savedSchema>
type WritableMatch = Omit<SavedMatch, 'record'> & { readonly record: GameRecord }

let connection: Promise<IDBDatabase> | undefined
function db(): Promise<IDBDatabase> {
  if (connection) return connection
  const pending = new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('caro-omni', 1)
    let blocked = false
    open.onblocked = () => {
      blocked = true
      reject(new Error('The offline database is blocked by another tab'))
    }
    open.onupgradeneeded = () => open.result.createObjectStore('matches')
    open.onsuccess = () => {
      const database = open.result
      if (blocked) { database.close(); return }
      const forget = () => { if (connection === pending) connection = undefined }
      database.onversionchange = () => { database.close(); forget() }
      database.onclose = forget
      resolve(database)
    }
    open.onerror = () => reject(open.error)
  })
  connection = pending
  void pending.catch(() => { if (connection === pending) connection = undefined })
  return pending
}

export async function loadMatch(key: string): Promise<SavedMatch | undefined> {
  const database = await db()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('matches')
    const read = transaction.objectStore('matches').get(key)
    read.onsuccess = () => {
      const parsed = savedSchema.safeParse(read.result as unknown)
      resolve(parsed.success ? parsed.data : undefined)
    }
    read.onerror = () => reject(read.error)
    transaction.onabort = () => reject(transaction.error)
  })
}

export async function saveMatch(key: string, match: WritableMatch): Promise<void> {
  const database = await db()
  return new Promise((resolve, reject) => {
    const tx = database.transaction('matches', 'readwrite')
    tx.objectStore('matches').put(match, key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}
