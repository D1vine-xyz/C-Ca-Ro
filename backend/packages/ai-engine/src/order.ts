import type { Stone } from '@caro/shared-types'
import type { Candidate, SearchPosition } from './position.js'
import { other, samePoint } from './position.js'
import { analyze } from './patterns.js'
import type { ThreatProfile } from './patterns.js'

export interface Rated {
  readonly point: Candidate
  readonly attack: ThreatProfile
  readonly defense: ThreatProfile
  readonly priority: number
}
export interface Ordered {
  readonly moves: readonly Rated[]
  readonly forcedLoss: boolean
}

function defensiveReplies(
  position: SearchPosition,
  moves: readonly Rated[],
  threats: readonly Rated[],
  stone: Stone,
  isPromotion: boolean,
  guard: () => void,
): Rated[] {
  const opponent = other(stone)
  let least = threats.length + 1
  let best: Rated[] = []
  for (const move of moves) {
    guard()
    const survivors = position.withStone(move.point, stone, false, () => {
      let count = 0
      for (const { point } of threats) {
        const reply = position.candidate(point.row, point.col)
        if (!reply) continue
        if (isPromotion ? analyze(position, reply, opponent).openFours > 0 : position.winsAt(reply, opponent)) count += 1
        if (count > least) break
      }
      return count
    })
    if (survivors < least) {
      least = survivors
      best = [move]
    } else if (survivors === least) {
      best.push(move)
    }
  }
  return best
}

// Beginners notice simple lines. Wins and compulsory blocks are still filtered below.
function beginnerPriority(row: number, col: number, seed: number, attack: ThreatProfile, defense: ThreatProfile): number {
  const hash = Math.imul(row ^ seed, 73_856_093) ^ Math.imul(col + 37, 19_349_663)
  const line = Math.min(1, attack.fours) * 1800 + Math.min(1, attack.openThrees) * 550
  return line + (attack.twos + defense.twos) * 75 + (hash >>> 0) % 1700
}

export function orderMoves(
  position: SearchPosition,
  stone: Stone,
  protectThrees: boolean,
  guard: () => void,
  beginnerSeed: number | undefined = undefined,
  preferred: Candidate | undefined = undefined,
): Ordered {
  const candidates = position.nearby()
  if (candidates.length === 0) {
    const candidate = position.legalCells(guard).next().value
    if (candidate) candidates.push(candidate)
  }

  const opponent = other(stone)
  const scored: Rated[] = []
  for (const point of candidates) {
    guard()
    const attack = analyze(position, point, stone)
    const defense = analyze(position, point, opponent)
    const distance = Math.abs(point.row - position.center) + Math.abs(point.col - position.center)
    const pattern = beginnerSeed === undefined ? attack.score + 0.88 * defense.score
      : beginnerPriority(point.row, point.col, beginnerSeed, attack, defense)
    const priority = pattern - 2 * distance
    scored.push({ point, attack, defense, priority })
  }
  scored.sort((left, right) => right.priority - left.priority
    || left.point.row - right.point.row || left.point.col - right.point.col)

  const winning = scored.filter(({ attack }) => attack.win)
  if (winning.length > 0) return { moves: winning, forcedLoss: false }

  const opponentWins = scored.filter(({ defense }) => defense.win)
  let moves: readonly Rated[] = scored
  let forcedLoss = false
  if (opponentWins.length > 0) {
    moves = defensiveReplies(position, scored, opponentWins, stone, false, guard)
    const reply = moves[0]
    forcedLoss = reply !== undefined && position.withStone(reply.point, stone, false, () => opponentWins.some(({ point }) => {
      const threat = position.candidate(point.row, point.col)
      return threat !== null && position.winsAt(threat, opponent)
    }))
  } else if (protectThrees) {
    const promotions = scored.filter(({ defense }) => defense.openFours > 0)
    if (promotions.length > 0) moves = defensiveReplies(position, scored, promotions, stone, true, guard)
  }

  const principal = preferred && moves.find(({ point }) => samePoint(point, preferred))
  return {
    moves: principal ? [principal, ...moves.filter((move) => move !== principal)] : moves,
    forcedLoss,
  }
}
