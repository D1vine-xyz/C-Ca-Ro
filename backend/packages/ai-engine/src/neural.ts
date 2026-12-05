import type { GameState } from '@caro/game-core'
import { z } from 'zod'
import { neuralLimits } from './levels.js'
import type { Difficulty } from './levels.js'

export function usesNeuralEngine(difficulty: Difficulty): difficulty is keyof typeof neuralLimits {
  return difficulty in neuralLimits
}

export function neuralRule(game: GameState, difficulty: Difficulty): number | null {
  if (!usesNeuralEngine(difficulty)) return null
  const { board, rules } = game.config
  if (game.phase !== 'playing' || !game.turn?.stone || board.kind !== 'fixed') return null
  if (board.size === 20 && rules.kind === 'freestyle') return 0
  if (board.size !== 15) return null
  if (rules.kind === 'caro-vietnamese') return rules.edgeBlocks ? null : rules.overline ? 8 : 9
  return rules.kind === 'freestyle' ? 0 : 1
}

export const neuralReply = z.strictObject({
  engine: z.literal('AlphaGomoku-CUDA'), requestId: z.string(),
  action: z.strictObject({ type: z.literal('place'), row: z.int().nonnegative(), col: z.int().nonnegative() }),
})
