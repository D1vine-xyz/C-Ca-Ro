import { describe, expect, it } from 'vitest'
import { Timeline, defaultConfig, replay } from '@caro/game-core'
import type { GameConfig } from '@caro/shared-types'
import { findTurnPuzzle, inspectTurnPosition, tryTurnMove, winningPoints } from '../src/turn-tables.js'

const point = (label: string) => ({ row: Number(label.slice(1)) - 1, col: label.charCodeAt(0) - 65 })
const sample = 'H8 E4 J9 E5 H10 E6 K5 E7 M12 E8'

function record(labels: string, config: GameConfig = defaultConfig) {
  const line = new Timeline(config)
  for (const label of labels.split(' ')) {
    const actor = line.state.turn!.seat
    const at = line.index + 1
    const move = label === 'swap' ? line.dispatch({ type: 'choose-color', actor, at, stone: 1 })
      : line.dispatch({ type: 'place', actor, at, ...point(label) })
    if (!move.ok) throw new Error(move.error)
  }
  return line.record()
}

describe('Turn the Tables', () => {
  it('rewinds beyond the lost four and proves the E3 response when E8 is blocked', () => {
    const finished = record(sample)
    const before = JSON.stringify(finished)
    const puzzle = findTurnPuzzle(finished)!
    expect(puzzle).toMatchObject({ moveIndex: 7, original: point('K5'), goal: 'fork' })
    expect(puzzle.prefix.commands).toHaveLength(6)
    expect(puzzle.solutions).toEqual(['E7', 'E3', 'E2', 'E8'].map(point))
    expect(inspectTurnPosition(puzzle.prefix)).toEqual({ ...puzzle, original: null })
    for (const solution of puzzle.solutions) {
      expect(tryTurnMove(puzzle.prefix, solution)).toMatchObject({ verdict: 'blocked', reply: null })
    }
    const original = tryTurnMove(puzzle.prefix, point('K5'))!
    expect(original).toMatchObject({ verdict: 'threat', reply: point('E7'), threats: [point('E3'), point('E8')] })
    expect(winningPoints(replay(original.record), 2)).toEqual(original.threats)
    expect(inspectTurnPosition(original.record)).toBeNull()
    const lost = tryTurnMove(original.record, point('E8'))!
    expect(lost.reply).toEqual(point('E3'))
    expect(replay(lost.record).outcome).toMatchObject({ winner: 'second', reason: 'five' })
    expect(JSON.stringify(finished)).toEqual(before)
    expect(tryTurnMove(puzzle.prefix, point('E4'))).toBeNull()
    expect(tryTurnMove(puzzle.prefix, point('Z1'))).toBeNull()
  })

  it('permits a counterwin instead of a doomed defense', () => {
    const prefix = record('H8 E4 I8 E5 J8 E6 K8 E7')
    const puzzle = inspectTurnPosition(prefix)!
    expect(puzzle.goal).toBe('win')
    expect(puzzle.solutions).toEqual([point('G8'), point('L8')])
    const choice = tryTurnMove(prefix, point('G8'))!
    expect(choice.verdict).toBe('win')
    expect(replay(choice.record).outcome).toMatchObject({ winner: 'first' })
  })

  it('keeps command, color and player indexes separate through Swap2', () => {
    const end = record('H8 E4 J9 swap E5 H10 E6 K5 E7 M12 E8', { ...defaultConfig, rules: { kind: 'swap2' } })
    const puzzle = findTurnPuzzle(end)!
    expect(puzzle.prefix.commands).toHaveLength(7)
    expect(puzzle.moveIndex).toBe(7)
    expect(puzzle.solutions).toEqual([point('E7'), point('E3')])
    expect(replay(puzzle.prefix).turn).toEqual({ seat: 'second', stone: 1 })
  })

  it('uses both-end and wall rules, including a block on the far side of the win', () => {
    const labels = 'A5 A1 B5 B1 C5 C1 F1 D1'
    const prefix = record(labels)
    expect(inspectTurnPosition(prefix)).toMatchObject({ goal: 'block', solutions: [point('E1')] })
    const wall = record(labels, { ...defaultConfig, rules: { kind: 'caro-vietnamese', overline: false, edgeBlocks: true } })
    expect(winningPoints(replay(wall), 2)).toEqual([])
    expect(inspectTurnPosition(wall)).toBeNull()
    const open = record('A5 B1 B5 C1 C5 D1 F5 E1 A1 G6')
    expect(tryTurnMove(open, point('G1'))).toMatchObject({ verdict: 'blocked' })
    const freestyle = { ...open, config: { ...defaultConfig, rules: { kind: 'freestyle' } as const } }
    expect(tryTurnMove(freestyle, point('G1'))).toMatchObject({ verdict: 'threat', reply: point('F1') })
  })

  it('validates gaps and overlines against each ruleset', () => {
    const open = record('A1 C1 A3 D1 A5 F1 A7 G1 A9 H1')
    for (const kind of ['standard', 'freestyle'] as const) {
      const state = replay({ ...open, config: { ...defaultConfig, rules: { kind } } })
      expect(winningPoints(state, 2).some(p => p.col === 4)).toBe(kind === 'freestyle')
    }
  })

  it('ignores missing evidence, invalid records, draws and timeout wins', () => {
    expect(findTurnPuzzle(record('A1 A2'))).toBeNull()
    expect(inspectTurnPosition(record('A1 C1 B5 D7 E8 G9'))).toBeNull()
    const end = record(sample)
    expect(findTurnPuzzle({ ...end, commands: [...end.commands, ...end.commands] })).toBeNull()
    const prefix = { ...end, config: { ...defaultConfig, clock: { kind: 'per-turn', durationMs: 100, onTimeout: 'lose' } as const },
      commands: end.commands.slice(0, 9) }
    const timeout = Timeline.fromRecord(prefix)
    timeout.dispatch({ type: 'tick', at: 200 })
    expect(findTurnPuzzle(timeout.record())).toBeNull()
    const draw = Timeline.fromRecord(prefix)
    draw.dispatch({ type: 'offer-draw', actor: 'second', at: 10 })
    draw.dispatch({ type: 'accept-draw', actor: 'first', at: 11 })
    expect(findTurnPuzzle(draw.record())).toBeNull()
  })
})
