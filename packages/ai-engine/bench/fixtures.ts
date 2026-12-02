import { Timeline, defaultConfig } from '@caro/game-core'
import type { GameState, Point } from '@caro/game-core'
import type { GameConfig } from '@caro/shared-types'

type Coordinate = readonly [number, number]

export function fromMoves(black: readonly Coordinate[], white: readonly Coordinate[], config: GameConfig = defaultConfig): Timeline {
  const timeline = new Timeline(config)
  for (let index = 0; index < Math.max(black.length, white.length); index += 1) {
    for (const [actor, point] of [['first', black[index]], ['second', white[index]]] as const) {
      if (!point) continue
      const [row, col] = point
      const result = timeline.dispatch({ type: 'place', actor, row, col, at: timeline.length + 1 })
      if (!result.ok) throw new Error('Invalid fixture: ' + result.error)
    }
  }
  return timeline
}

const spare = [[1, 1], [2, 5], [12, 2], [13, 12], [4, 1], [9, 12]] as const
export const defensiveFixtures = [
  {
    name: 'straight four, one end blocked',
    state: fromMoves([[7, 4], ...spare.slice(0, 3)], [[7, 5], [7, 6], [7, 7], [7, 8]]).state,
    answers: [[7, 9]],
  },
  {
    name: 'broken four',
    state: fromMoves(spare.slice(0, 4), [[7, 4], [7, 5], [7, 7], [7, 8]]).state,
    answers: [[7, 6]],
  },
  {
    name: 'straight open three',
    state: fromMoves(spare.slice(0, 3), [[7, 6], [7, 7], [7, 8]]).state,
    answers: [[7, 5], [7, 9]],
  },
  {
    name: 'broken open three',
    state: fromMoves(spare.slice(0, 3), [[7, 5], [7, 6], [7, 8]]).state,
    answers: [[7, 4], [7, 7], [7, 9]],
  },
  {
    name: 'diagonal four, one end blocked',
    state: fromMoves([[4, 4], ...spare.slice(0, 3)], [[5, 5], [6, 6], [7, 7], [8, 8]]).state,
    answers: [[9, 9]],
  },
  {
    name: 'anti-diagonal four, one end blocked',
    state: fromMoves([[4, 9], ...spare.slice(0, 3)], [[5, 8], [6, 7], [7, 6], [8, 5]]).state,
    answers: [[9, 4]],
  },
] as const satisfies readonly { name: string; state: GameState; answers: readonly Coordinate[] }[]

export const quietMiddle = fromMoves(
  [[7, 7], [8, 7], [6, 6], [9, 6], [7, 9], [5, 7], [8, 5], [11, 8]],
  [[6, 7], [8, 8], [7, 6], [8, 6], [6, 9], [9, 7], [10, 9], [4, 6]],
).state

export function isAnswer(point: Point, answers: readonly Coordinate[]): boolean {
  return answers.some(([row, col]) => point.row === row && point.col === col)
}
