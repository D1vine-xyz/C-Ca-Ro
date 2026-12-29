import { Timeline } from '@caro/game-core'
import type { GameState, MoveRecord, Point } from '@caro/game-core'
import type { GameRecord } from '@caro/shared-types'
import { orderMoves } from './order.js'
import { analyze, MATE } from './patterns.js'
import { other, samePoint, SearchPosition } from './position.js'
import type { Candidate } from './position.js'

export type Grade = 'opening' | 'forced' | 'excellent' | 'best' | 'good' | 'inaccurate' | 'mistake' | 'blunder' | 'missed'
export interface Evaluation {
  grade: Grade
  move: MoveRecord
  advantage: number
  alternative: Point | null
  reason: 'win' | 'missed' | 'late' | 'fork' | 'block' | 'pattern' | 'opening' | 'forced'
  reply: Point | null
}
export function mistake(item: Evaluation) {
  return item.grade === 'blunder' || item.grade === 'mistake' || item.grade === 'missed'
}

const noop = () => {}
const plain = ({row, col}: Point) => ({row, col})

// Compare the actual move and the strongest pattern candidates with the same
// deterministic reply search. Scores are tactical weights, never probabilities.
export function evaluateMove(state: GameState, move: MoveRecord): Evaluation {
  if (state.phase !== 'playing') {
    return { grade: 'opening', move, advantage: 0, alternative: null, reason: 'opening', reply: null }
  }
  const position = new SearchPosition(state)
  const actual = position.candidate(move.row, move.col)
  if (!actual || move.player !== state.turn?.stone) throw new Error('Invalid review move')
  const stone = move.player
  const enemy = other(stone)
  const root = orderMoves(position, stone, false, noop)
  const threats = position.nearby().filter(p => position.winsAt(p, enemy))
  function assess(point: Candidate) {
    const attack = analyze(position, point, stone)
    if (attack.win) return { point, score: MATE, reply: null, fork: false }
    return position.withStone(point, stone, false, () => {
      const replies = orderMoves(position, enemy, false, noop)
      const best = replies.moves[0]
      if (best?.attack.win) return { point, score: -MATE, reply: plain(best.point), fork: false }
      if (replies.forcedLoss) return { point, score: MATE / 2, reply: null, fork: true }
      // Four and double-three weights already include the attacking tempo.
      // Only legal replies that handle any immediate win can counter it.
      const counter = replies.moves.reduce((value, reply) =>
        Math.max(value, reply.attack.score), 0)
      return { point, score: attack.score - counter, reply: null, fork: false }
    })
  }

  const played = assess(actual)
  let best = played
  for (const option of root.moves.slice(0, 6)) {
    if (samePoint(option.point, move)) continue
    const tested = assess(option.point)
    if (tested.score > best.score) best = tested
    if (best.score === MATE) break
  }
  const gap = best.score - played.score
  const alternative = gap > 0 ? plain(best.point) : null
  const advantage = played.score * (stone === 1 ? 1 : -1)
  const base = { move, alternative, advantage, reply: played.reply }
  if (played.score === MATE) return { ...base, grade: 'best', reason: 'win' }
  if (best.score === MATE) return { ...base, grade: 'missed', reason: 'missed' }
  if (played.reply) return alternative
    ? { ...base, grade: 'blunder', reason: 'late' }
    : { ...base, grade: 'forced', reason: 'forced' }
  if (played.fork) return { ...base, grade: 'excellent', reason: 'fork' }
  if (threats.length && !alternative) return { ...base, grade: 'excellent', reason: 'block' }
  const grade = gap >= 74_000 ? 'blunder' : gap >= 12_000 ? 'mistake'
    : gap >= 2_400 ? 'inaccurate' : gap > 0 ? 'good' : 'best'
  return { ...base, grade, reason: best.fork ? 'fork' : 'pattern' }
}

export function reviewGame(record: GameRecord, progress?: (count: number) => void): Evaluation[] {
  const timeline = new Timeline(record.config, record.startedAt)
  const ratings: Evaluation[] = []
  for (const command of record.commands) {
    const before = timeline.state
    const result = timeline.dispatch(command)
    if (!result.ok) throw new Error('Invalid review record')
    const move = result.state.moves[before.moves.length]
    if (!move) continue
    ratings.push(evaluateMove(before, move))
    if (ratings.length % 8 === 0) progress?.(ratings.length)
  }
  return ratings
}
