import { z } from 'zod'
import { gameRecordSchema } from '@caro/shared-types'
import type { GameRecord } from '@caro/shared-types'
import { difficulties } from '@caro/ai-engine'
import { themeNames } from '@caro/ui-kit'

export const savedSchema = z.strictObject({
  record: gameRecordSchema,
  revision: z.int().nonnegative().optional(),
  cursor: z.int().nonnegative().optional(),
  clockOffset: z.int().optional(),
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

type PreferencePatch = Partial<Pick<SavedMatch, 'theme' | 'sound' | 'confirmTouch'>>
export class MatchConflict extends Error {}

export async function saveMatch(key: string, match: WritableMatch, revision: number, prefs?: PreferencePatch): Promise<void> {
  const database = await db()
  return new Promise((resolve, reject) => {
    const tx = database.transaction('matches', 'readwrite')
    const store = tx.objectStore('matches')
    const previous = store.get(key)
    let conflict = false
    previous.onsuccess = () => {
      const current = savedSchema.safeParse(previous.result as unknown).data
      if (prefs) {
        store.put({ ...(current ?? match), ...prefs }, key)
      } else if ((current?.revision ?? 0) !== revision) {
        conflict = true
      } else {
        const settings = current ?? match
        store.put({ ...match, theme: settings.theme, sound: settings.sound, confirmTouch: settings.confirmTouch,
          revision: revision + 1 }, key)
      }
    }
    tx.oncomplete = () => conflict ? reject(new MatchConflict()) : resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}
