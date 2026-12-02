import { describe, expect, it } from 'vitest'
import type { GameCommand, GameConfig, Seat, Stone } from '@caro/shared-types'
import { applyCommand, clockAt, createGame, defaultConfig, positionHash } from '../src/index.js'
import type { GameState } from '../src/index.js'

function send(state: GameState, command: GameCommand): GameState {
  const applied = applyCommand(state, command)
  if (!applied.ok) throw new Error(applied.error)
  return applied.state
}

function move(state: GameState, row: number, col: number, at = state.lastEventAt + 1): GameState {
  return send(state, { type: 'place', actor: state.turn!.seat, row, col, at })
}

const swapConfig: GameConfig = { ...defaultConfig, rules: { kind: 'swap2' } }
function firstThree(state = createGame(swapConfig)) {
  for (const col of [4, 5, 6]) state = move(state, 7, col)
  return state
}

describe('game state machine', () => {
  it('rejects invalid configuration, time, turn, position, and phase without changing state', () => {
    const state = createGame(defaultConfig, 5)
    expect(() => createGame(defaultConfig, -1)).toThrow(RangeError)
    expect(() => createGame({ ...defaultConfig, randomSeed: -1 })).toThrow()
    for (const [at, actor, row, error] of [
      [4, 'first', 5, 'invalid-time'], [Infinity, 'first', 5, 'invalid-time'],
      [5, 'second', 5, 'wrong-turn'], [5, 'first', 15, 'out-of-bounds'],
    ] as const) {
      expect(applyCommand(state, { type: 'place', at, actor, row, col: 5 })).toEqual({ ok: false, error })
    }
    expect(applyCommand(state, { type: 'choose-color', at: 6, actor: 'first', stone: 1 })).toEqual({ ok: false, error: 'wrong-phase' })
    expect(applyCommand(state, { type: 'extend-opening', at: 6, actor: 'first' })).toEqual({ ok: false, error: 'wrong-phase' })
    expect(state.moves).toHaveLength(0)
  })

  it('stops after five, preserves earlier snapshots and tracks indexed moves', () => {
    const initial = createGame()
    let state = initial
    for (let i = 0; i < 4; i += 1) {
      state = move(state, 0, i)
      state = move(state, 14, i)
    }
    const won = move(state, 0, 4)
    expect(won.outcome).toMatchObject({ kind: 'win', reason: 'five', winner: 'first', line: { length: 5 } })
    expect(won.moves[8]).toEqual({ moveIndex: 9, row: 0, col: 4, player: 1, actor: 'first', timestamp: 9, remainingTimeMs: null })
    expect(won.turn).toBeNull()
    expect(won.drawOffer).toBeNull()
    expect(applyCommand(won, { type: 'tick', at: 10 })).toEqual({ ok: false, error: 'finished' })
    expect(state.board.stoneAt(0, 4)).toBe(0)
    expect(initial.board.stoneAt(0, 0)).toBe(0)
    expect(positionHash(won)).not.toBe(positionHash(state))
  })

  it('draws when all 225 intersections fill without creating a line', () => {
    const positions = { 1: [] as [number, number][], 2: [] as [number, number][] }
    for (let row = 0; row < 15; row += 1) {
      for (let col = 0; col < 15; col += 1) {
        const stone = (Math.floor(col / 2) + row) % 2 === 0 ? 1 : 2
        positions[stone].push([row, col])
      }
    }
    let state = createGame({ ...defaultConfig, rules: { kind: 'freestyle' } })
    for (const [index, [row, col]] of positions[1].entries()) {
      state = move(state, row, col)
      const reply = positions[2][index]
      if (reply) state = move(state, ...reply)
    }
    expect(state.board.occupied).toBe(225)
    expect(state.outcome).toEqual({ kind: 'draw', reason: 'full' })
  })

  it('settles draw offers by agreement or clears the offer after the opponent moves', () => {
    let state = createGame()
    expect(applyCommand(state, { type: 'accept-draw', actor: 'first', at: 0 })).toEqual({ ok: false, error: 'no-draw-offer' })
    state = send(state, { type: 'offer-draw', actor: 'first', at: 1 })
    expect(applyCommand(state, { type: 'offer-draw', actor: 'second', at: 1 })).toEqual({ ok: false, error: 'draw-pending' })
    expect(applyCommand(state, { type: 'accept-draw', actor: 'first', at: 1 })).toEqual({ ok: false, error: 'no-draw-offer' })
    const draw = send(state, { type: 'accept-draw', actor: 'second', at: 2 })
    expect(draw.outcome).toEqual({ kind: 'draw', reason: 'agreement' })
    const stillOffered = move(state, 4, 4)
    expect(stillOffered.drawOffer).toBe('first')
    expect(move(stillOffered, 5, 5).drawOffer).toBeNull()
  })
})

describe('Swap2', () => {
  it.each([1, 2] as const)('lets second player choose color %i after three stones', (stone) => {
    const opening = firstThree()
    expect(opening.moves.map(({ actor, player }) => [actor, player])).toEqual([
      ['first', 1], ['first', 2], ['first', 1],
    ])
    expect(opening.turn).toEqual({ seat: 'second', stone: null })
    expect(applyCommand(opening, { type: 'place', actor: 'second', row: 6, col: 6, at: 4 })).toEqual({ ok: false, error: 'wrong-phase' })
    const state = send(opening, { type: 'choose-color', actor: 'second', stone, at: 4 })
    expect(state.firstStone).toBe(stone === 1 ? 2 : 1)
    expect(state.phase).toBe('playing')
    expect(state.turn).toEqual({ seat: stone === 1 ? 'first' : 'second', stone: 2 })
    expect(positionHash(state)).not.toBe(positionHash(opening))
  })

  it.each([1, 2] as const)('lets first choose color %i after second places two more stones', (stone: Stone) => {
    const opening = firstThree()
    expect(applyCommand(opening, { type: 'offer-draw', actor: 'first', at: 4 })).toEqual({ ok: false, error: 'wrong-phase' })
    const extended = send(opening, { type: 'extend-opening', actor: 'second', at: 4 })
    const five = move(move(extended, 8, 8), 8, 9)
    expect(five.moves.slice(3).map(({ actor, player }) => [actor, player])).toEqual([['second', 2], ['second', 1]])
    expect(five.phase).toBe('first-choice')
    const state = send(five, { type: 'choose-color', actor: 'first', stone, at: 7 })
    const whiteSeat: Seat = stone === 2 ? 'first' : 'second'
    expect(state.firstStone).toBe(stone)
    expect(state.turn).toEqual({ seat: whiteSeat, stone: 2 })
    expect(move(state, 9, 9).board.stoneAt(9, 9)).toBe(2)
  })
})

describe('clocks', () => {
  it('charges elapsed time, gives Fischer increments, and adjudicates exact timeouts', () => {
    const initial = createGame({ ...defaultConfig, clock: { kind: 'fischer', initialMs: 100, incrementMs: 25 } }, 100)
    expect(clockAt(initial, 'first', 30)).toBe(100)
    expect(clockAt(initial, 'first', 130)).toBe(70)
    expect(clockAt(initial, 'second', 130)).toBe(100)
    const state = move(initial, 5, 5, 130)
    expect(state.clock).toEqual({ first: 95, second: 100 })
    expect(state.moves[0]?.remainingTimeMs).toBe(95)
    expect(applyCommand(state, { type: 'tick', at: 229 })).toEqual({ ok: false, error: 'clock-running' })
    expect(applyCommand(state, { type: 'place', actor: 'second', row: 5, col: 6, at: 230 })).toEqual({ ok: false, error: 'clock-expired' })
    const timed = send(state, { type: 'tick', at: 232 })
    expect(timed.outcome).toEqual({ kind: 'win', winner: 'first', reason: 'timeout', line: null })
    expect(timed.lastEventAt).toBe(232)
    expect(timed.turnStartedAt).toBe(230)
    expect(clockAt(timed, 'second', 250)).toBe(0)
  })

  it('resets each per-turn clock and keeps it running during a multi-stone opening', () => {
    const clock = { kind: 'per-turn', durationMs: 10, onTimeout: 'lose' } as const
    const state = createGame({ ...defaultConfig, clock })
    const next = move(state, 7, 7, 8)
    expect(next.clock).toEqual({ first: 2, second: 10 })
    expect(move(next, 7, 8, 11).clock).toEqual({ first: 10, second: 7 })
    const a = move(createGame({ ...swapConfig, clock }), 7, 7, 4)
    expect(clockAt(a, 'first', 6)).toBe(4)
    expect(a.moves[0]?.remainingTimeMs).toBe(6)
    expect(send(a, { type: 'tick', at: 10 }).outcome).toMatchObject({ reason: 'timeout', winner: 'second' })
  })

  it('makes a repeatable legal random move and renews a same-seat opening turn', () => {
    const clock = { kind: 'per-turn', durationMs: 10, onTimeout: 'random-move' } as const
    const state = createGame({ ...defaultConfig, clock, randomSeed: 24 })
    const timed = send(state, { type: 'tick', at: 13 })
    expect(timed.moves[0]).toMatchObject({ timestamp: 10, player: 1, remainingTimeMs: 0 })
    expect(send(state, { type: 'tick', at: 13 }).moves).toEqual(timed.moves)
    expect(timed.turn).toEqual({ seat: 'second', stone: 2 })

    const opening = send(createGame({ ...swapConfig, clock }), { type: 'tick', at: 12 })
    expect(opening.turn).toEqual({ seat: 'first', stone: 2 })
    expect(clockAt(opening, 'first', 12)).toBe(8)
    expect(opening.moves[0]?.remainingTimeMs).toBe(0)
    const choice = firstThree(createGame({ ...swapConfig, clock }))
    expect(send(choice, { type: 'tick', at: 13 }).outcome).toMatchObject({ reason: 'timeout', winner: 'first' })
  })

  it('skips a fallback cell that would exceed the expansion limit', () => {
    const state = createGame({
      ...defaultConfig,
      board: { kind: 'expanding', size: 15, maxCells: 400 },
      clock: { kind: 'per-turn', durationMs: 10, onTimeout: 'random-move' },
      randomSeed: 10,
    })
    const timed = send(state, { type: 'tick', at: 10 })
    expect(timed.moves[0]).toMatchObject({ row: 0, col: 3 })
    expect(timed.outcome).toBeNull()
  })

  it('records a timeout loss when a capped board has no legal fallback cell', () => {
    let state = createGame({
      ...defaultConfig,
      board: { kind: 'expanding', size: 20, maxCells: 400 },
      clock: { kind: 'per-turn', durationMs: 10, onTimeout: 'random-move' },
    })
    const positions = { 1: [] as [number, number][], 2: [] as [number, number][] }
    for (let row = 3; row <= 16; row += 1) {
      for (let col = 3; col <= 16; col += 1) {
        const stone = (Math.floor(col / 2) + row) % 2 === 0 ? 1 : 2
        positions[stone].push([row, col])
      }
    }
    for (const [index, point] of positions[1].entries()) {
      state = move(state, ...point)
      state = move(state, ...positions[2][index]!)
    }
    const timed = send(state, { type: 'tick', at: state.lastEventAt + 10 })
    expect(timed.outcome).toMatchObject({ reason: 'timeout', winner: 'second' })
  })
})
