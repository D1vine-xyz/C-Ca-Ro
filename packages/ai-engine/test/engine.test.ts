import { describe, expect, it } from 'vitest'
import { applyCommand, createGame, defaultConfig } from '@caro/game-core'
import type { GameState } from '@caro/game-core'
import type { GameConfig } from '@caro/shared-types'
import { defensiveFixtures, fromMoves, isAnswer, quietMiddle } from '../bench/fixtures.ts'
import { difficulties, levels, search } from '../src/index.js'
import { analyze } from '../src/patterns.js'
import { SearchPosition } from '../src/position.js'
import { proveThreat } from '../src/threat-search.js'

describe('defensive benchmark positions', () => {
  it.each(difficulties.slice(1))('%s stops the straight and broken open threes and fours', (difficulty) => {
    for (const fixture of defensiveFixtures) {
      const result = search(fixture.state, { difficulty, timeBudgetMs: 300, now: () => performance.now() })
      expect(result.action?.type, fixture.name).toBe('place')
      if (result.action?.type !== 'place') continue
      expect(isAnswer(result.action, fixture.answers), fixture.name).toBe(true)
      expect(applyCommand(fixture.state, {
        ...result.action, actor: 'first', at: fixture.state.lastEventAt + 1,
      }).ok).toBe(true)
    }
  }, 25_000)
})

describe('rules-aware threats', () => {
  it.each([
    [{ kind: 'caro-vietnamese', overline: false, edgeBlocks: false }, false],
    [{ kind: 'freestyle' }, true],
    [{ kind: 'standard' }, true],
  ] as const)('scores blocked five with %j', (rules, expected) => {
    const state = fromMoves(
      [[7, 5], [7, 6], [7, 7], [7, 8]], [[7, 4], [7, 10], [2, 2], [4, 4]],
      { ...defaultConfig, rules },
    ).state
    const position = new SearchPosition(state)
    const point = position.candidate(7, 9)!
    const result = applyCommand(state, { type: 'place', actor: 'first', row: 7, col: 9, at: 9 })
    expect(analyze(position, point, 1).win).toBe(expected)
    expect(result.ok && result.state.outcome?.kind === 'win').toBe(expected)
  })

  it('handles Standard vs Freestyle overlines, negative coordinates, and allocation limits', () => {
    for (const kind of ['standard', 'freestyle'] as const) {
      const state = fromMoves(
        [[7, 3], [7, 4], [7, 5], [7, 7], [7, 8]], [[2, 2], [3, 3], [11, 4], [3, 5], [12, 12]],
        { ...defaultConfig, rules: { kind } },
      ).state
      const position = new SearchPosition(state)
      expect(position.winsAt(position.candidate(7, 6)!, 1)).toBe(kind === 'freestyle')
    }
    const expanded = fromMoves([[0, 7], [-3, 7]], [[-2, 7], [3, 8]], {
      ...defaultConfig, board: { kind: 'expanding', size: 15 },
    }).state
    const position = new SearchPosition(expanded)
    const result = search(expanded, { difficulty: 'novice', randomSeed: 12 })
    expect(position.at(-3, 7)).toBe(1)
    expect(position.at(-2, 7)).toBe(2)
    expect(result.action?.type).toBe('place')
    if (result.action?.type === 'place') {
      expect(expanded.board.place(result.action, 1, expanded.config.rules).ok).toBe(true)
    }
    const capped = new SearchPosition(createGame({
      ...defaultConfig, board: { kind: 'expanding', size: 15, maxCells: 400 },
    }))
    expect(capped.candidate(0, 0)).toBeNull()
  })

  it('recognizes a double-three and a four-three', () => {
    const replies = [[1, 1], [2, 3], [13, 12], [12, 11], [2, 13]] as const
    const initial = [[7, 6], [7, 8], [6, 7], [8, 7]] as const
    const double = new SearchPosition(fromMoves(initial, replies.slice(0, 4)).state)
    const cross = analyze(double, double.candidate(7, 7)!, 1)
    expect(cross.openThrees).toBe(2)
    const mix = new SearchPosition(fromMoves([...initial, [7, 5]], replies).state)
    const combination = analyze(mix, mix.candidate(7, 7)!, 1)
    expect(combination.openFours).toBe(1)
    expect(combination.openThrees).toBe(1)
    expect(combination.score).toBeGreaterThan(cross.score)
  })

  it('proves the double-three line against all replies and rejects a single blockable three', () => {
    const double = new SearchPosition(fromMoves(
      [[7, 6], [7, 8], [6, 7], [8, 7]], [[1, 1], [2, 3], [13, 12], [12, 11]],
    ).state)
    const cross = double.candidate(7, 7)!
    const guard = () => {}
    expect(proveThreat(double, 1, cross, 2, false, guard)).toBe(false)
    expect(proveThreat(double, 1, cross, 2, true, guard)).toBe(true)
    const single = new SearchPosition(fromMoves([[7, 6], [7, 8]], [[1, 1], [2, 3]]).state)
    expect(proveThreat(single, 1, single.candidate(7, 7)!, 2, true, guard)).toBe(false)
  }, 10_000)

  it('proves a forcing four and prioritizes an immediate win ahead of defense', () => {
    const forcing = fromMoves([[7, 6], [7, 7], [7, 8]], [[2, 2], [3, 4], [10, 11]]).state
    const result = search(forcing, { difficulty: 'grandmaster', now: () => performance.now() })
    expect(result.source).toBe('threat-search')
    expect(result.forcedWin).toBe(true)
    expect(result.proofAttempts).toBeGreaterThan(0)
    expect(result.action).toMatchObject({ type: 'place', row: 7 })

    const both = fromMoves([[5, 4], [5, 5], [5, 6], [5, 7]], [[9, 4], [9, 5], [9, 6], [9, 7]]).state
    const instant = search(both, { difficulty: 'casual' })
    expect(instant.action).toMatchObject({ type: 'place', row: 5 })
    expect(instant.hints[0]?.estimatedWinChance).toBe(1)
  })
})

describe('search behavior', () => {
  it('uses the book for four moves and leaves input snapshots unchanged', () => {
    let state = createGame()
    for (let index = 0; index < 4; index += 1) {
      const before = state.board.toCells()
      const result = search(state, { difficulty: 'grandmaster' })
      expect(result.source).toBe('book')
      expect(result.action?.type).toBe('place')
      expect(state.board.toCells()).toEqual(before)
      const applied = applyCommand(state, {
        ...result.action as { type: 'place'; row: number; col: number },
        actor: state.turn!.seat,
        at: index + 1,
      })
      if (!applied.ok) throw new Error(applied.error)
      state = applied.state
    }
    expect(state.moves).toHaveLength(4)
    expect(search(state, { difficulty: 'grandmaster', timeBudgetMs: 50 }).source).not.toBe('book')
  })

  it('returns legal actions for Swap2 placements and color choices', () => {
    const config: GameConfig = { ...defaultConfig, rules: { kind: 'swap2' } }
    let state = createGame(config)
    for (let index = 0; index < 4; index += 1) {
      const result = search(state, { difficulty: 'novice' })
      expect(result.source).toBe('swap2')
      const action = result.action
      if (!action) throw new Error('Expected an opening action')
      expect(action.type).toBe(index < 3 ? 'place' : 'choose-color')
      const applied = applyCommand(state, { ...action, actor: state.turn!.seat, at: index + 1 })
      if (!applied.ok) throw new Error(applied.error)
      state = applied.state
    }
    expect(state.phase).toBe('playing')
    expect(state.turn?.stone).toBe(2)
  })

  it('supports deadlines, cooperative cancellation, and seeded novice choices', () => {
    let ticks = 0
    const interrupted = search(quietMiddle, { difficulty: 'master', timeBudgetMs: 1, now: () => ticks++ })
    expect(interrupted).toMatchObject({ stop: 'deadline', source: 'fallback', action: { type: 'place' } })
    const cancelled = search(quietMiddle, { difficulty: 'novice', shouldStop: () => true })
    expect(cancelled).toMatchObject({ stop: 'cancelled', action: { type: 'place' } })
    const seed = { difficulty: 'novice', randomSeed: 23 } as const
    expect(search(quietMiddle, seed).action).toEqual(search(quietMiddle, seed).action)
    expect(() => search(quietMiddle, { difficulty: 'novice', timeBudgetMs: 0 })).toThrow(RangeError)
  })

  it('returns sorted coaching data, searches multiple plies, and visits transpositions', () => {
    const quiet = fromMoves([[7, 7], [8, 6], [6, 6]], [[8, 7], [6, 7], [8, 8]]).state
    const result = search(quiet, { difficulty: 'master', now: () => performance.now() })
    expect(result.depth).toBeGreaterThanOrEqual(2)
    expect(result.depth).toBeLessThanOrEqual(levels.master.maxDepth)
    expect(result.cacheHits).toBeGreaterThan(0)
    expect(result.hints.length).toBe(3)
    expect(result.hints).toEqual(result.heatmap.slice(0, 3))
    expect(result.action).toMatchObject({ row: result.hints[0]?.row, col: result.hints[0]?.col })
    for (const hint of result.heatmap) expect(hint.estimatedWinChance).toBeGreaterThanOrEqual(0)
  }, 10_000)

  it('handles completed games', () => {
    const finished = fromMoves([[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]], [[2, 1], [3, 3], [4, 5], [5, 7]]).state
    expect(search(finished, { difficulty: 'casual' })).toMatchObject({ source: 'terminal', action: null, hints: [] })
  })
})
