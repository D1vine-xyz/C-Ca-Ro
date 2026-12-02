import { gameConfigSchema } from '@caro/shared-types'
import type { GameCommand, GameConfig, Seat, Stone } from '@caro/shared-types'
import { Board } from './board.js'
import type { BoardError, Point, WinningLine } from './board.js'
import { hashText } from './zobrist.js'

export type Phase = 'opening-three' | 'second-choice' | 'opening-two' | 'first-choice' | 'playing'
export type Outcome =
  | { readonly kind: 'win'; readonly winner: Seat; readonly reason: 'five' | 'timeout'; readonly line: WinningLine | null }
  | { readonly kind: 'draw'; readonly reason: 'full' | 'agreement' }

export interface Turn {
  readonly seat: Seat
  readonly stone: Stone | null
}

export interface MoveRecord extends Point {
  readonly moveIndex: number
  readonly actor: Seat
  readonly player: Stone
  readonly timestamp: number
  readonly remainingTimeMs: number | null
}

type ClockBank = Readonly<Record<Seat, number | null>>
export interface GameState {
  readonly config: GameConfig
  readonly board: Board
  readonly phase: Phase
  readonly turn: Turn | null
  readonly firstStone: Stone | null
  readonly moves: readonly MoveRecord[]
  readonly outcome: Outcome | null
  readonly drawOffer: Seat | null
  readonly clock: ClockBank
  readonly turnStartedAt: number
  readonly lastEventAt: number
}

export type GameError = BoardError
  | 'invalid-time' | 'finished' | 'wrong-turn' | 'wrong-phase'
  | 'clock-expired' | 'clock-running' | 'no-draw-offer' | 'draw-pending'
export type GameResult =
  | { readonly ok: true; readonly state: GameState }
  | { readonly ok: false; readonly error: GameError }

export const defaultConfig: GameConfig = Object.freeze({
  board: Object.freeze({ kind: 'fixed', size: 15 }),
  rules: Object.freeze({ kind: 'caro-vietnamese', overline: false, edgeBlocks: false }),
  clock: Object.freeze({ kind: 'unlimited' }),
  randomSeed: 0,
})

function validTime(at: number): boolean {
  return Number.isSafeInteger(at) && at >= 0
}

function otherSeat(seat: Seat): Seat {
  return seat === 'first' ? 'second' : 'first'
}

function otherStone(stone: Stone): Stone {
  return stone === 1 ? 2 : 1
}

function bankFor(config: GameConfig['clock']): ClockBank {
  switch (config.kind) {
    case 'unlimited': return Object.freeze({ first: null, second: null })
    case 'fischer': return Object.freeze({ first: config.initialMs, second: config.initialMs })
    case 'per-turn': return Object.freeze({ first: config.durationMs, second: config.durationMs })
  }
}

export function createGame(config: GameConfig = defaultConfig, startedAt = 0): GameState {
  const validated = gameConfigSchema.parse(config)
  if (!validTime(startedAt)) throw new RangeError('Invalid start time')
  const frozenConfig = Object.freeze({
    board: Object.freeze(validated.board),
    rules: Object.freeze(validated.rules),
    clock: Object.freeze(validated.clock),
    randomSeed: validated.randomSeed,
  })
  const swap = frozenConfig.rules.kind === 'swap2'
  return Object.freeze({
    config: frozenConfig,
    board: Board.create(frozenConfig.board),
    phase: swap ? 'opening-three' : 'playing',
    turn: Object.freeze({ seat: 'first', stone: 1 }),
    firstStone: swap ? null : 1,
    moves: Object.freeze([]),
    outcome: null,
    drawOffer: null,
    clock: bankFor(frozenConfig.clock),
    turnStartedAt: startedAt,
    lastEventAt: startedAt,
  })
}

export function clockAt(state: GameState, seat: Seat, at: number): number | null {
  const bank = state.clock[seat]
  if (state.turn?.seat !== seat || bank === null) return bank
  return Math.max(0, bank - Math.max(0, at - state.turnStartedAt))
}

export function positionHash(state: GameState): bigint {
  const { board, phase, turn, firstStone } = state
  const { minRow, minCol, width, height } = board.bounds
  return board.hash ^ hashText(JSON.stringify([
    minRow, minCol, width, height, state.config.board, state.config.rules,
    phase, turn?.seat, turn?.stone, firstStone,
  ]))
}

function success(state: GameState, changes: Partial<GameState>): Extract<GameResult, { ok: true }> {
  return { ok: true, state: Object.freeze({ ...state, ...changes }) }
}

function fail(error: GameError): GameResult {
  return { ok: false, error }
}

function endTurn(
  state: GameState,
  active: Turn,
  at: number,
  next: Turn | null,
  awardIncrement: boolean,
): Pick<GameState, 'turn' | 'clock' | 'turnStartedAt'> {
  const { config } = state
  let remaining = clockAt(state, active.seat, at)
  if (remaining !== null && awardIncrement && config.clock.kind === 'fischer') {
    remaining = Math.min(Number.MAX_SAFE_INTEGER, remaining + config.clock.incrementMs)
  }
  return {
    turn: next && Object.freeze(next),
    clock: Object.freeze({
      ...state.clock,
      [active.seat]: remaining,
      ...(next && config.clock.kind === 'per-turn' ? { [next.seat]: config.clock.durationMs } : {}),
    }),
    turnStartedAt: at,
  }
}

function finish(
  state: GameState, active: Turn, at: number, outcome: Outcome,
): Extract<GameResult, { ok: true }> {
  return success(state, {
    ...endTurn(state, active, at, null, false),
    lastEventAt: at,
    outcome: Object.freeze(outcome),
    drawOffer: null,
  })
}

function advanceOpening(state: GameState, turn: Turn & { readonly stone: Stone }): { phase: Phase; turn: Turn } {
  if (state.phase === 'opening-three') {
    if (state.moves.length === 2) return { phase: 'second-choice', turn: { seat: 'second', stone: null } }
    return { phase: 'opening-three', turn: { seat: 'first', stone: otherStone(turn.stone) } }
  }
  if (state.moves.length === 4) return { phase: 'first-choice', turn: { seat: 'first', stone: null } }
  return { phase: 'opening-two', turn: { seat: 'second', stone: 1 } }
}

function place(
  state: GameState, active: Turn, at: number, point: Point, increment: boolean,
): GameResult {
  if (active.stone === null) return fail('wrong-phase')
  const { stone, seat } = active
  const applied = state.board.place(point, stone, state.config.rules)
  if (!applied.ok) return fail(applied.error)

  let outcome: Outcome | null = null
  let phase = state.phase
  let next: Turn | null
  if (phase === 'playing') {
    if (applied.winningLine) {
      outcome = Object.freeze({ kind: 'win', winner: seat, reason: 'five', line: applied.winningLine })
    } else if (applied.board.full) {
      outcome = Object.freeze({ kind: 'draw', reason: 'full' })
    }
    next = outcome ? null : { seat: otherSeat(seat), stone: otherStone(stone) }
  } else {
    const opening = advanceOpening(state, { seat, stone })
    phase = opening.phase
    next = opening.turn
  }

  const advances = next === null || next.seat !== seat
  const turnState = advances
    ? endTurn(state, active, at, next, increment)
    : { turn: Object.freeze(next), clock: state.clock, turnStartedAt: state.turnStartedAt }
  const recordedTime = advances ? turnState.clock[seat] : clockAt(state, seat, at)
  const move = Object.freeze({
    row: point.row, col: point.col,
    moveIndex: state.moves.length + 1, actor: seat, player: stone, timestamp: at, remainingTimeMs: recordedTime,
  })

  return success(state, {
    ...turnState,
    phase,
    board: applied.board,
    outcome,
    moves: Object.freeze([...state.moves, move]),
    lastEventAt: at,
    drawOffer: outcome || state.drawOffer === otherSeat(seat) ? null : state.drawOffer,
  })
}

function timeout(state: GameState, active: Turn, at: number): GameResult {
  const deadline = state.turnStartedAt + state.clock[active.seat]!
  const clock = state.config.clock
  if (clock.kind === 'per-turn' && clock.onTimeout === 'random-move' && active.stone !== null) {
    const { board } = state
    const { width, height, minRow, minCol } = board.bounds
    const area = width * height
    const seed = BigInt(state.config.randomSeed) ^ BigInt(deadline)
    const firstIndex = Number((board.hash ^ seed) % BigInt(area))
    for (let offset = 0; offset < area; offset += 1) {
      const index = (firstIndex + offset) % area
      const point = { row: minRow + Math.floor(index / width), col: minCol + index % width }
      if (board.stoneAt(point.row, point.col) !== 0) continue
      const moved = place(state, active, deadline, point, false)
      if (!moved.ok) continue

      // During a multi-stone opening, a timeout renews the same seat's per-turn clock.
      const resumed = moved.state
      return success(resumed, {
        lastEventAt: at,
        ...(resumed.turn?.seat === active.seat ? {
          clock: Object.freeze({ ...resumed.clock, [active.seat]: clock.durationMs }),
          turnStartedAt: deadline,
        } : {}),
      })
    }
  }
  const finished = finish(state, active, deadline, {
    kind: 'win', winner: otherSeat(active.seat), reason: 'timeout', line: null,
  })
  return success(finished.state, { lastEventAt: at })
}

export function applyCommand(state: GameState, command: GameCommand): GameResult {
  const { at } = command
  if (!validTime(at) || at < state.lastEventAt) return fail('invalid-time')
  const active = state.turn
  if (active === null) return fail('finished')
  const expired = clockAt(state, active.seat, at) === 0
  if (command.type === 'tick') return expired ? timeout(state, active, at) : fail('clock-running')
  if (expired) return fail('clock-expired')

  const { actor } = command
  if (command.type === 'offer-draw' || command.type === 'accept-draw') {
    if (state.phase !== 'playing') return fail('wrong-phase')
    if (command.type === 'offer-draw') {
      if (state.drawOffer) return fail('draw-pending')
      return success(state, { drawOffer: actor, lastEventAt: at })
    }
    if (state.drawOffer !== otherSeat(actor)) return fail('no-draw-offer')
    return finish(state, active, at, { kind: 'draw', reason: 'agreement' })
  }

  if (actor !== active.seat) return fail('wrong-turn')
  if (command.type === 'place') return place(state, active, at, command, true)
  if (command.type === 'extend-opening') {
    if (state.phase !== 'second-choice') return fail('wrong-phase')
    return success(state, {
      phase: 'opening-two', turn: Object.freeze({ seat: 'second', stone: 2 }), lastEventAt: at,
    })
  }
  if (state.phase !== 'second-choice' && state.phase !== 'first-choice') return fail('wrong-phase')

  const firstStone = actor === 'first' ? command.stone : otherStone(command.stone)
  const whiteSeat = firstStone === 2 ? 'first' : 'second'
  return success(state, {
    ...endTurn(state, active, at, { seat: whiteSeat, stone: 2 }, true),
    phase: 'playing',
    firstStone,
    lastEventAt: at,
  })
}
