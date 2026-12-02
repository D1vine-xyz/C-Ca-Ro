import type { GameState, Point } from '@caro/game-core'
import type { Stone } from '@caro/shared-types'
import { levels } from './levels.js'
import type { Difficulty } from './levels.js'
import { bookMove } from './opening.js'
import { orderMoves } from './order.js'
import type { Rated } from './order.js'
import { MATE } from './patterns.js'
import { other, samePoint, SearchPosition } from './position.js'
import type { Candidate } from './position.js'
import { proveThreat } from './threat-search.js'

export type AiAction = ({ readonly type: 'place' } & Point)
  | { readonly type: 'choose-color'; readonly stone: Stone }
export interface SearchOptions {
  readonly difficulty: Difficulty
  readonly timeBudgetMs?: number
  readonly randomSeed?: number
  readonly now?: () => number
  readonly shouldStop?: () => boolean
}
export interface Hint extends Point {
  readonly score: number
  readonly estimatedWinChance: number
}
export interface SearchResult {
  readonly action: AiAction | null
  readonly hints: readonly Hint[]
  readonly heatmap: readonly Hint[]
  readonly depth: number
  readonly nodes: number
  readonly cacheHits: number
  readonly proofAttempts: number
  readonly elapsedMs: number
  readonly gpuMs?: number | undefined
  readonly stop: 'completed' | 'deadline' | 'cancelled'
  readonly source: 'search' | 'book' | 'threat-search' | 'swap2' | 'fallback' | 'terminal' | 'cuda'
  readonly forcedWin: boolean
}

interface Entry {
  readonly depth: number
  readonly score: number
  readonly flag: 'exact' | 'lower' | 'upper'
  readonly best: Candidate
}
interface Scored {
  readonly move: Rated
  readonly score: number
}

const DEADLINE = Symbol('deadline')
const CANCELLED = Symbol('cancelled')
const PROOF_LIMIT = Symbol('proof-limit')
const mateBand = MATE - 128
const maxTableSize = 50_000

function scoreHint({ move, score }: Scored): Hint {
  const chance = score >= mateBand ? 1 : score <= -mateBand ? 0 : 1 / (1 + Math.exp(-score / 12_000))
  return { row: move.point.row, col: move.point.col, score, estimatedWinChance: chance }
}

function placement({ row, col }: Point): AiAction {
  return { type: 'place', row, col }
}

function compare(left: Scored, right: Scored): number {
  return right.score - left.score || right.move.priority - left.move.priority
    || left.move.point.row - right.move.point.row || left.move.point.col - right.move.point.col
}

function normalizeMate(score: number, ply: number): number {
  return Math.abs(score) >= mateBand ? score + Math.sign(score) * ply : score
}

function forecast(rated: readonly Rated[]): number {
  let attack = 0
  let defense = 0
  for (const item of rated) {
    attack = Math.max(attack, item.attack.score)
    defense = Math.max(defense, item.defense.score)
  }
  return Math.max(-MATE / 4, Math.min(MATE / 4, attack - 1.1 * defense))
}

export function search(state: GameState, options: SearchOptions): SearchResult {
  const level = levels[options.difficulty]
  const requested = options.timeBudgetMs ?? level.timeBudgetMs
  if (!Number.isFinite(requested) || requested <= 0) throw new RangeError('timeBudgetMs must be positive and finite')
  const budget = Math.min(requested, level.timeBudgetMs)
  const now = options.now ?? Date.now
  const started = now()
  const deadline = started + budget
  const guard = (): void => {
    if (options.shouldStop?.()) throw CANCELLED
    if (now() >= deadline) throw DEADLINE
  }

  let nodes = 0
  let cacheHits = 0
  let proofAttempts = 0
  let depth = 0
  let stop: SearchResult['stop'] = 'completed'
  let source: SearchResult['source'] = 'fallback'
  let forcedWin = false
  let action: AiAction | null = null
  let scored: Scored[] = []
  const result = (): SearchResult => ({
    action, hints: scored.slice(0, 3).map(scoreHint), heatmap: scored.slice(0, 64).map(scoreHint),
    nodes, cacheHits, proofAttempts, depth,
    elapsedMs: Math.max(0, now() - started), stop, source, forcedWin,
  })

  const active = state.turn
  if (active === null) {
    source = 'terminal'
    return result()
  }
  const position = new SearchPosition(state)
  const cache = new Map<string, Entry>()

  function negamax(stone: Stone, remaining: number, ply: number, lower: number, upper: number): number {
    guard()
    nodes += 1
    const key = level.cache ? position.key(stone) : ''
    const cached = cache.get(key)
    if (cached && cached.depth >= remaining) {
      cacheHits += 1
      const score = normalizeMate(cached.score, -ply)
      if (cached.flag === 'exact') return score
      if (cached.flag === 'lower') lower = Math.max(lower, score)
      else upper = Math.min(upper, score)
      if (lower >= upper) return score
    }
    const originalLower = lower
    const originalUpper = upper

    const { moves, forcedLoss } = orderMoves(position, stone, false, guard, undefined, cached?.best)
    const first = moves[0]
    if (!first) return 0
    if (first.attack.win) return MATE - ply
    if (forcedLoss) return -MATE + ply + 1
    if (remaining <= 0) return forecast(moves)

    let best = first.point
    let value = -Infinity
    const width = Math.max(5, level.width - ply)
    for (const item of moves.slice(0, width)) {
      const score = position.withStone(item.point, stone, true,
        () => -negamax(other(stone), remaining - 1, ply + 1, -upper, -lower))
      if (score > value) {
        best = item.point
        value = score
      }
      lower = Math.max(lower, value)
      if (lower >= upper) break
    }
    if (level.cache && cache.size < maxTableSize && (!cached || remaining >= cached.depth)) {
      const flag = value <= originalLower ? 'upper' : value >= originalUpper ? 'lower' : 'exact'
      cache.set(key, { depth: remaining, score: normalizeMate(value, ply), flag, best })
    }
    return value
  }

  try {
    if (active.stone === null) {
      action = { type: 'choose-color', stone: 2 }
      source = 'swap2'
      guard()
      const black = orderMoves(position, 1, false, guard).moves
      const white = orderMoves(position, 2, false, guard).moves
      const blackScore = forecast(black)
      const whiteScore = forecast(white) + 150
      action = { type: 'choose-color', stone: blackScore > whiteScore ? 1 : 2 }
      return result()
    }

    const first = position.nearby()[0] ?? position.legalCells(guard).next().value
    if (first) action = placement(first)
    guard()
    const stone = active.stone
    const noise = options.difficulty === 'novice'
      ? ({ row, col }: Candidate) => {
          const seed = options.randomSeed ?? state.config.randomSeed
          const mixed = Math.imul(row ^ seed, 73_856_093) ^ Math.imul(col + 37, 19_349_663)
          return (mixed >>> 0) % 5000 - 2500
        }
      : undefined
    const { moves, forcedLoss } = orderMoves(
      position, stone, options.difficulty !== 'novice' && state.phase === 'playing', guard, noise,
    )
    const best = moves[0]
    if (!best) return result()
    scored = moves.map((move) => ({ move, score: move.priority }))
    action = placement(best.point)
    source = 'search'

    if (options.difficulty === 'grandmaster') {
      const book = bookMove(state, position)
      const line = book && scored.find(({ move }) => samePoint(move.point, book))
      if (book && line) {
        action = placement(book)
        scored = [line, ...scored.filter((item) => item !== line)]
        source = 'book'
        return result()
      }
    }

    if (state.phase !== 'playing') {
      source = 'swap2'
      return result()
    }
    if (best.attack.win || forcedLoss) {
      forcedWin = best.attack.win
      scored = scored.map(({ move }) => ({ move, score: forcedWin ? MATE : -MATE + 1 }))
      return result()
    }
    if (moves.length === 1) {
      nodes = 1
      depth = 1
      return result()
    }

    if (level.threatDepth > 0) {
      const proofDeadline = Math.min(deadline, started + budget * 0.25)
      const proofGuard = (): void => {
        guard()
        if (now() >= proofDeadline) throw PROOF_LIMIT
      }
      try {
        const allowOpenThree = options.difficulty === 'grandmaster'
        const forcing = moves.filter(({ attack }) => attack.fours > 0 || (allowOpenThree && attack.openThrees > 0))
        for (const candidate of forcing.slice(0, 5)) {
          proofGuard()
          proofAttempts += 1
          if (proveThreat(position, stone, candidate.point, level.threatDepth, allowOpenThree, proofGuard)) {
            action = placement(candidate.point)
            scored = [{ move: candidate, score: MATE - 2 }, ...scored.filter(({ move }) => move !== candidate)]
            forcedWin = true
            source = 'threat-search'
            return result()
          }
        }
      } catch (error) {
        if (error !== PROOF_LIMIT) throw error
      }
    }

    if (options.difficulty === 'novice') {
      nodes = moves.length
      depth = 1
      return result()
    }

    let ordered = moves.slice(0, Math.max(3, level.width))
    for (let currentDepth = 1; currentDepth <= level.maxDepth; currentDepth += 1) {
      const evaluated: Scored[] = []
      for (const move of ordered) {
        guard()
        const score = position.withStone(move.point, stone, true,
          () => -negamax(other(stone), currentDepth - 1, 1, -Infinity, Infinity))
        evaluated.push({ move, score: score + (Math.abs(score) < mateBand ? move.priority * 0.001 : 0) })
      }
      scored = evaluated.sort(compare)
      action = placement(scored[0]!.move.point)
      depth = currentDepth
      ordered = scored.map(({ move }) => move)
      if (Math.abs(scored[0]!.score) >= mateBand) break
    }
  } catch (error) {
    if (error !== CANCELLED && error !== DEADLINE) throw error
    stop = error === CANCELLED ? 'cancelled' : 'deadline'
  }

  return result()
}
