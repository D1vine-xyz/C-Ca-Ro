import { parentPort, workerData } from 'node:worker_threads'
import { findTurnPuzzle } from '@caro/ai-engine/turn-tables'
import type { TurnAttempt } from '@caro/ai-engine/turn-tables'
import { replay } from '@caro/game-core'
import type { GameRecord } from '@caro/shared-types'

export interface PreparedTurn {
  prefix: GameRecord
  answers: Map<string, TurnAttempt['verdict']>
}

// A single search prepares both players' choices. No per-pick analysis,
// timing differences between answers, or solution list in the public state.
function prepare(record: GameRecord): PreparedTurn | null {
  const puzzle = findTurnPuzzle(record)
  if (!puzzle) return null
  const { board, turn, config } = replay(puzzle.prefix)
  if (!turn?.stone) return null
  const { minRow, minCol, height, width } = board.bounds
  const solutions = new Set(puzzle.solutions.map(p => p.row + ',' + p.col))
  const answers: PreparedTurn['answers'] = new Map()
  for (let row = minRow; row < minRow + height; row++) {
    for (let col = minCol; col < minCol + width; col++) {
      const result = board.place({ row, col }, turn.stone, config.rules)
      if (!result.ok) continue
      const key = row + ',' + col
      answers.set(key, result.winningLine ? 'win' : solutions.has(key) ? 'blocked' : 'threat')
    }
  }
  return { prefix: puzzle.prefix, answers }
}

parentPort?.postMessage(prepare(workerData as GameRecord))
