import { z } from 'zod'
import { gameRecordSchema } from './index.js'

const day = z.iso.date()
const level = z.union([z.literal(1), z.literal(2), z.literal(3)])
const cell = z.int().min(0).max(224)
const count = z.int().nonnegative()
const performance = { attempts: count, elapsedMs: count, score: count }
export const dailyInputSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('start'), level }),
  z.strictObject({ type: z.literal('pick'), level, day, cell, expected: count }),
])

export const dailyResultSchema = z.strictObject({
  day, level, ...performance,
  refreshMs: count,
  goal: z.enum(['win', 'block', 'fork', 'defuse']),
  record: z.lazy(() => gameRecordSchema),
  lastCell: cell.nullable(),
  solved: z.boolean(),
  leaders: z.array(z.strictObject({ username: z.string(), ...performance })).max(10),
  history: z.array(z.strictObject({ day, level, ...performance })).max(30),
})
