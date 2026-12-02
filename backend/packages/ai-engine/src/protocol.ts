import { z } from 'zod'
import { gameRecordSchema, stoneSchema } from '@caro/shared-types'
import type { GameRecord } from '@caro/shared-types'
import { RecordError, replay } from '@caro/game-core'
import { difficulties } from './levels.js'
import type { Difficulty } from './levels.js'
import { search } from './search.js'
import type { SearchResult } from './search.js'

const idSchema = z.string().min(1).max(128)
const count = z.int().nonnegative()

export interface AiRequest {
  readonly requestId: string
  readonly record: GameRecord
  readonly difficulty: Difficulty
  readonly timeBudgetMs?: number
  readonly randomSeed?: number
}

export const aiRequestSchema = z.strictObject({
  requestId: idSchema,
  record: gameRecordSchema,
  difficulty: z.enum(difficulties),
  timeBudgetMs: z.int().min(1).max(3000).optional(),
  randomSeed: z.int().min(0).max(0xffff_ffff).optional(),
})

const point = { row: z.int(), col: z.int() }
const hintSchema = z.strictObject({
  ...point, score: z.number(), estimatedWinChance: z.number().min(0).max(1),
})
const resultSchema = z.strictObject({
  action: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('place'), ...point }),
    z.strictObject({ type: z.literal('choose-color'), stone: stoneSchema }),
  ]).nullable(),
  hints: z.array(hintSchema).max(3),
  heatmap: z.array(hintSchema).max(64),
  depth: count,
  nodes: count,
  cacheHits: count,
  proofAttempts: count,
  elapsedMs: z.number().nonnegative(),
  gpuMs: z.number().nonnegative().optional(),
  stop: z.enum(['completed', 'deadline', 'cancelled']),
  source: z.enum(['search', 'book', 'threat-search', 'swap2', 'fallback', 'terminal', 'cuda']),
  forcedWin: z.boolean(),
})

const errorCode = z.enum(['invalid-request', 'invalid-record', 'search-failed'])
export type AiErrorCode = z.infer<typeof errorCode>
export type AiResponse =
  | { readonly type: 'result'; readonly requestId: string; readonly result: SearchResult }
  | { readonly type: 'error'; readonly requestId: string | null; readonly code: AiErrorCode }

export const aiResponseSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('result'), requestId: idSchema, result: resultSchema }),
  z.strictObject({ type: z.literal('error'), requestId: idSchema.nullable(), code: errorCode }),
])

function responseId(input: unknown): string | null {
  if (typeof input !== 'object' || input === null || !('requestId' in input)) return null
  const parsed = idSchema.safeParse(input.requestId)
  return parsed.success ? parsed.data : null
}

export function handleAiRequest(input: unknown, now: () => number): AiResponse {
  const parsed = aiRequestSchema.safeParse(input)
  if (!parsed.success) return { type: 'error', requestId: responseId(input), code: 'invalid-request' }
  const { requestId, record, difficulty, timeBudgetMs, randomSeed } = parsed.data
  try {
    const state = replay(record)
    return {
      type: 'result',
      requestId,
      result: search(state, {
        difficulty, now,
        ...(timeBudgetMs === undefined ? {} : { timeBudgetMs }),
        ...(randomSeed === undefined ? {} : { randomSeed }),
      }),
    }
  } catch (error) {
    return {
      type: 'error', requestId, code: error instanceof RecordError ? 'invalid-record' : 'search-failed',
    }
  }
}
