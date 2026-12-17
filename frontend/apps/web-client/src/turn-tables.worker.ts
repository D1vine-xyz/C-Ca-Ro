import { Timeline } from '@caro/game-core'
import type { GameRecord } from '@caro/shared-types'
import { findTurnPuzzle, inspectTurnPosition, tryTurnMove, winningPoints } from '@caro/ai-engine/turn-tables'
import type { TurnLesson, TurnTask } from './turn-tables-client'

// The comparison must show the real reply, even when the engine prefers another one.
// Count stones, not commands (Swap2 choices, draw requests and ticks may be present).
function historicalLine(record: GameRecord, moveIndex: number): TurnLesson['history'] {
  const timeline = new Timeline(record.config, record.startedAt)
  for (const command of record.commands) {
    if (!timeline.dispatch(command).ok) return null
    if (timeline.state.moves.length > moveIndex) break
  }
  const game = timeline.state
  const stone = game.turn?.stone
  const threats = stone && !winningPoints(game, stone).length
    ? winningPoints(game, stone === 1 ? 2 : 1)
    : []
  return { record: timeline.record(), threats }
}

self.onmessage = ({ data }: MessageEvent<TurnTask>) => {
  const { record } = data
  if (data.action === 'try') {
    self.postMessage({ action: 'attempt', value: tryTurnMove(record, data.point) })
    return
  }
  const puzzle = data.action === 'find' ? findTurnPuzzle(record) : inspectTurnPosition(record)
  const value: TurnLesson | null = puzzle && {
    ...puzzle, history: data.action === 'find' ? historicalLine(record, puzzle.moveIndex) : null,
  }
  self.postMessage({ action: 'lesson', value })
}
