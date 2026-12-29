import { describe, it, expect } from 'vitest'
import { Timeline } from '@caro/game-core'
import { reviewGame, mistake } from '../src/review.js'

function game(cells: string) {
  const game = new Timeline()
  for (const cell of cells.split(' ')) {
    const col = cell.charCodeAt(0) - 65
    const row = Number(cell.slice(1)) - 1
    const result = game.dispatch({ type: 'place', row, col, actor: game.state.turn!.seat, at: game.index + 1 })
    expect(result.ok).toBe(true)
  }
  return game.record()
}

describe('game review', () => {
  it('finds a late block, points to the safer move, and rates the actual winner', () => {
    const record = game('H8 H9 G9 I9 G8 I8 G6 G7 I7 F10 J6 J7 F7 F8 K5')
    const ratings = reviewGame(record)
    expect(ratings).toHaveLength(15)
    expect(ratings[13]).toMatchObject({ grade: 'blunder', reason: 'late', alternative: { row: 4, col: 10 } })
    expect(ratings[14]).toMatchObject({ grade: 'best', reason: 'win', alternative: null })
    expect(ratings[14]!.advantage).toBeGreaterThan(0)
    expect(mistake(ratings[13]!)).toBe(true)
    expect(mistake(ratings[14]!)).toBe(false)
  })
  it('does not label an unstoppable attack as a preventable mistake', () => {
    const result = reviewGame(game('D8 A1 E8 A2 F8 B1 G8 C8'))
    expect(result.at(-1)).toMatchObject({ grade: 'forced', alternative: null })
    expect(result[6]).toMatchObject({ reason: 'fork', grade: 'excellent' })
  })
  it('separates missed wins from other errors and respects a correct block', () => {
    expect(reviewGame(game('D8 A1 E8 A2 F8 B1 G8 C8 H1')).at(-1)).toMatchObject({
      grade: 'missed', alternative: { row: 7, col: 7 },
    })
    expect(reviewGame(game('H8 H9 G9 I9 G8 I8 G6 G7 I7 F10 J6 J7 F7 K5')).at(-1))
      .toMatchObject({ grade: 'excellent', reason: 'block' })
  })
  it('rejects invalid records instead of scoring them', () => {
    const record = game('H8')
    expect(() => reviewGame({ ...record, commands: [...record.commands, ...record.commands] })).toThrow()
  })
})
