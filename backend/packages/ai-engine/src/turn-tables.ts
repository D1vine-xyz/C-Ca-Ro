import { Timeline } from '@caro/game-core'
import type { GameState, Point } from '@caro/game-core'
import { gameRecordSchema } from '@caro/shared-types'
import type { GameRecord, Stone } from '@caro/shared-types'
import { SearchPosition, other, samePoint } from './position.js'
import type { Candidate } from './position.js'
import { analyze } from './patterns.js'

export interface TurnPuzzle {
  readonly prefix: GameRecord
  readonly moveIndex: number
  readonly original: Point | null
  readonly solutions: Point[]
  readonly goal: 'win' | 'block' | 'fork'
  readonly threats: Point[]
}

export interface TurnAttempt {
  readonly verdict: 'win' | 'blocked' | 'threat'
  readonly move: Point
  readonly reply: Point | null
  readonly threats: Point[]
  readonly record: GameRecord
}

const plain = ({ row, col }: Point): Point => ({ row, col })

// A shared position can be untrusted. Bound both replay and the exhaustive
// two-reply search. Larger expanding boards can still use ordinary review.
function read(record: GameRecord): Timeline | null {
  if (!Array.isArray(record?.commands) || record.commands.length > 512) return null
  const parsed = gameRecordSchema.safeParse(record)
  if (!parsed.success) return null
  const timeline = new Timeline(parsed.data.config, parsed.data.startedAt)
  for (const command of parsed.data.commands) {
    const next = timeline.dispatch(command)
    if (!next.ok) return null
    const bounds = next.state.board.bounds
    if (bounds.width * bounds.height > 1024) return null
  }
  return timeline
}

function wins(position: SearchPosition, stone: Stone): Point[] {
  // A winning stone must be adjacent to a stone of the same color.
  return position.nearby().filter(p => position.winsAt(p, stone)).map(plain)
}

export function winningPoints(state: GameState, stone: Stone): Point[] {
  return state.phase === 'playing' && !state.outcome ? wins(new SearchPosition(state), stone) : []
}

interface Attack { reply: Point; ends: Point[] }

function available(position: SearchPosition, stone: Stone, point: Point): boolean {
  const cell = position.candidate(point.row, point.col)
  return !!cell && position.winsAt(cell, stone)
}

// The defender cannot create a new line for the attacker by placing a stone.
// Cache potential forks once, then recheck both endpoints under each defense.
function forks(position: SearchPosition, stone: Stone): Attack[] {
  const plans: Attack[] = []
  for (const move of position.nearby()) {
    const { fours, openFours } = analyze(position, move, stone)
    if (fours < 2 && !openFours) continue
    const ends = position.withStone(move, stone, false, () => wins(position, stone))
    if (ends.length >= 2) plans.push({ reply: plain(move), ends })
  }
  return plans.sort((a, b) => b.ends.length - a.ends.length || b.reply.row - a.reply.row || b.reply.col - a.reply.col)
}

// Two completion points need not mean a forced win. Under Vietnamese rules
// even a move beyond one of the ends can block both. Also allow a counterwin.
function forced(position: SearchPosition, attacker: Stone, plan: Attack): Attack | null {
  const reply = position.candidate(plan.reply.row, plan.reply.col)
  if (!reply) return null
  return position.withStone(reply, attacker, false, () => {
    const ends = plan.ends.filter(p => available(position, attacker, p))
    if (ends.length < 2) return null
    for (const move of position.legalCells()) {
      if (position.winsAt(move, other(attacker))) return null
      const escaped = position.withStone(move, other(attacker), false, () =>
        !ends.some(p => available(position, attacker, p)))
      if (escaped) return null
    }
    return { reply: plan.reply, ends }
  })
}

function positionFor(state: GameState) {
  const defender = state.turn?.stone
  if (!defender || state.phase !== 'playing' || state.moves.length < 5) return null
  const position = new SearchPosition(state)
  const attacker = other(defender)
  const direct = wins(position, attacker)
  const plans = direct.length ? [] : forks(position, attacker)
  const threats = direct.length ? direct : plans.filter(plan => forced(position, attacker, plan)).map(plan => plan.reply)
  if (!threats.length) return null

  const response = (move: Candidate): Attack | null =>
    position.withStone(move, defender, false, () => {
      if (direct.length) {
        const ends = direct.filter(point => available(position, attacker, point))
        return ends.length ? { reply: ends[0]!, ends } : null
      }
      for (const plan of plans) {
        const attack = forced(position, attacker, plan)
        if (attack) return attack
      }
      return null
    })
  return { defender, position, direct, threats, response }
}

function puzzle(timeline: Timeline, original: Point | null): TurnPuzzle | null {
  const problem = positionFor(timeline.state)
  if (!problem) return null
  const { position, defender, threats, direct, response } = problem
  const winning: Point[] = []
  const blocks: Point[] = []
  let goal: TurnPuzzle['goal'] = 'win'
  for (const move of position.legalCells()) {
    if (position.winsAt(move, defender)) winning.push(plain(move))
    else {
      if (response(move)) continue
      goal = direct.length ? 'block' : 'fork'
      blocks.push(plain(move))
    }
  }
  // Show wins and direct blocks before indirect defensive resources.
  const rank = (p: Point) => {
    const i = threats.findIndex(cell => samePoint(cell, p))
    return i < 0 ? threats.length : i
  }
  const solutions = [...winning, ...blocks.sort((a, b) => rank(a) - rank(b))]
  if (!solutions.length || (original && solutions.some(cell => samePoint(cell, original)))) return null
  return { prefix: timeline.record(), original, moveIndex: timeline.state.moves.length + 1, threats, solutions, goal }
}

export function inspectTurnPosition(prefix: GameRecord): TurnPuzzle | null {
  const timeline = read(prefix)
  return timeline ? puzzle(timeline, null) : null
}

export function findTurnPuzzle(record: GameRecord): TurnPuzzle | null {
  const timeline = read(record)
  const result = timeline?.state.outcome
  if (!timeline || result?.kind !== 'win' || result.reason !== 'five') return null
  // Search backward from the finish. Command indexes, unlike move indexes,
  // include Swap2 choices, draw offers and clock events.
  let examined = 0
  for (let i = record.commands.length - 1; i >= 0 && examined < 6; i--) {
    const command = record.commands[i]!
    if (command.type !== 'place' || command.actor === result.winner) continue
    examined++
    timeline.seek(i)
    const found = puzzle(timeline, plain(command))
    if (found) return found
  }
  return null
}

export function tryTurnMove(prefix: GameRecord, move: Point): TurnAttempt | null {
  const timeline = read(prefix)
  if (!timeline || !move) return null
  const problem = positionFor(timeline.state)
  const cell = problem?.position.candidate(move.row, move.col)
  if (!problem || !cell) return null
  const place = (point: Point) => {
    const { turn, lastEventAt } = timeline.state
    return !!turn && timeline.dispatch({ type: 'place', ...plain(point), actor: turn.seat, at: lastEventAt }).ok
  }
  if (!place(move)) return null
  const won = timeline.state.outcome?.kind === 'win'
  const answer = won ? null : problem.response(cell)
  if (answer && !place(answer.reply)) return null
  return {
    verdict: won ? 'win' : answer ? 'threat' : 'blocked',
    move: plain(move), reply: answer?.reply ?? null, threats: answer?.ends ?? [], record: timeline.record(),
  }
}
