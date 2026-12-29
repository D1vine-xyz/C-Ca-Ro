import { gameRecordSchema } from '@caro/shared-types'
import type { GameRecord } from '@caro/shared-types'
import { z } from 'zod'
import type { Evaluation } from '@caro/ai-engine/review'

const item = z.object({
  record: gameRecordSchema,
  errors: z.array(z.object({
    move: z.int().positive(), grade: z.enum(['mistake', 'blunder', 'missed']), fixed: z.boolean(),
  })),
})
const bookSchema = z.array(item).max(12)
export type Book = z.infer<typeof bookSchema>
type Saved = Book[number]

const storageKey = (owner: string) => 'caro-review-v1:' + owner
const sameGame = (entry: Saved, record: GameRecord) =>
  entry.record.startedAt === record.startedAt && JSON.stringify(entry.record) === JSON.stringify(record)

export function readBook(owner: string): Book {
  return bookSchema.parse(JSON.parse(localStorage.getItem(storageKey(owner)) ?? '[]') as unknown)
}

export function saveMistakes(owner: string, source: GameRecord, items: Evaluation[]) {
  const record = gameRecordSchema.parse(source)
  const book = readBook(owner)
  const previous = book.find(entry => sameGame(entry, record))
  const errors = items.flatMap(({ grade, move }) => {
    if (grade !== 'mistake' && grade !== 'blunder' && grade !== 'missed') return []
    const fixed = previous?.errors.some(error => error.move === move.moveIndex && error.fixed) ?? false
    return [{ move: move.moveIndex, grade, fixed }]
  })
  if (!errors.length) return
  const next = [{ record, errors }, ...book.filter(entry => entry !== previous)].slice(0, 12)
  localStorage.setItem(storageKey(owner), JSON.stringify(next))
}

export function toggleFixed(owner: string, source: GameRecord, index: number) {
  const record = gameRecordSchema.parse(source)
  const book = readBook(owner)
  const error = book.find(entry => sameGame(entry, record))?.errors.find(entry => entry.move === index)
  if (error) {
    error.fixed = !error.fixed
    localStorage.setItem(storageKey(owner), JSON.stringify(book))
  }
  return book
}
