import type { GameState } from '@caro/game-core'
import type { Candidate, SearchPosition } from './position.js'

// Four-move sequences in relative coordinates. Symmetries are matched against the actual record.
const lines = [
  [[0, 0], [1, 1], [-1, 0], [1, 0]],
  [[0, 0], [1, 0], [-1, 1], [-1, 0]],
  [[0, 0], [2, 0], [-1, 1], [1, -1]],
  [[0, 0], [2, 1], [-1, 1], [1, 0]],
] as const

export function bookMove(state: GameState, position: SearchPosition): Candidate | null {
  if (state.moves.length >= 4 || (state.phase === 'playing' && state.moves.length % 2 === 0 && state.turn?.stone !== 1)) {
    return null
  }
  const center = position.center
  for (const line of lines) {
    for (const transpose of [false, true]) {
      for (const rowSign of [1, -1]) {
        for (const colSign of [1, -1]) {
          const points = line.map(([r, c]) => ({
            row: center + rowSign * (transpose ? c : r),
            col: center + colSign * (transpose ? r : c),
          }))
          const matches = state.moves.every((move, index) =>
            move.player === (index % 2 === 0 ? 1 : 2)
            && move.row === points[index]?.row && move.col === points[index]?.col)
          if (!matches) continue
          const next = points[state.moves.length]!
          const candidate = position.candidate(next.row, next.col)
          if (candidate) return candidate
        }
      }
    }
  }
  return null
}
