import { z } from 'zod'

export const seatSchema = z.enum(['first', 'second'])
export const stoneSchema = z.literal([1, 2])
export const boardSizeSchema = z.literal([15, 19, 20])
const integer = z.int()
const timeMs = z.int().nonnegative()
const durationMs = z.int().min(1).max(86_400_000)

export const rulesSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('caro-vietnamese'), overline: z.boolean(), edgeBlocks: z.boolean() }),
  z.strictObject({ kind: z.literal('freestyle') }),
  z.strictObject({ kind: z.literal('standard') }),
  z.strictObject({ kind: z.literal('swap2') }),
])

export const gameConfigSchema = z.strictObject({
  board: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('fixed'), size: boardSizeSchema }),
    z.strictObject({
      kind: z.literal('expanding'), size: boardSizeSchema,
      maxCells: z.int().min(400).max(16_777_216).optional(),
    }),
  ]),
  rules: rulesSchema,
  clock: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('unlimited') }),
    z.strictObject({
      kind: z.literal('fischer'),
      initialMs: durationMs,
      incrementMs: timeMs.max(86_400_000),
    }),
    z.strictObject({
      kind: z.literal('per-turn'),
      durationMs,
      onTimeout: z.enum(['lose', 'random-move']),
    }),
  ]),
  randomSeed: z.int().min(0).max(0xffff_ffff),
})

const playerCommand = { actor: seatSchema, at: timeMs }
export const gameCommandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('place'), ...playerCommand, row: integer, col: integer }),
  z.strictObject({ type: z.literal('choose-color'), ...playerCommand, stone: stoneSchema }),
  z.strictObject({ type: z.literal('extend-opening'), ...playerCommand }),
  z.strictObject({ type: z.literal('offer-draw'), ...playerCommand }),
  z.strictObject({ type: z.literal('accept-draw'), ...playerCommand }),
  z.strictObject({ type: z.literal('tick'), at: timeMs }),
])

export const sequencedCommandSchema = z.strictObject({
  seqId: z.int().positive(),
  command: gameCommandSchema,
})

export const gameRecordSchema = z.strictObject({
  version: z.literal(1),
  config: gameConfigSchema,
  startedAt: timeMs,
  commands: z.array(gameCommandSchema),
})

export const signedRecordSchema = z.strictObject({
  record: gameRecordSchema,
  keyId: z.string().min(1).max(128),
  signature: z.string().min(1).max(4096),
})

export type Seat = z.infer<typeof seatSchema>
export type Stone = z.infer<typeof stoneSchema>
export type BoardSize = z.infer<typeof boardSizeSchema>
export type Rules = Readonly<z.infer<typeof rulesSchema>>
export type GameCommand = Readonly<z.infer<typeof gameCommandSchema>>
export type GameConfig = {
  readonly [Key in keyof z.infer<typeof gameConfigSchema>]: Readonly<z.infer<typeof gameConfigSchema>[Key]>
}
export interface GameRecord {
  readonly version: 1
  readonly config: GameConfig
  readonly startedAt: number
  readonly commands: readonly GameCommand[]
}

export function eloDelta(rating: number, opponent: number, score: 0 | 0.5 | 1, k = 32): number {
  const expected = 1 / (1 + 10 ** ((opponent - rating) / 400))
  const change = k * (score - expected)
  return Math.sign(change) * Math.round(Math.abs(change)) || 0
}

export { dailyInputSchema, dailyResultSchema } from './daily.js'
export { achievementSchema, equipSchema } from './achievements.js'
