import type { Stone } from '@caro/shared-types'
import type { Candidate, SearchPosition } from './position.js'
import { other, pointKey } from './position.js'
import { analyze } from './patterns.js'

function immediateWins(position: SearchPosition, stone: Stone, guard: () => void): Candidate[] {
  const result: Candidate[] = []
  for (const point of position.nearby()) {
    guard()
    if (position.winsAt(point, stone)) result.push(point)
  }
  return result
}

function* defensiveCells(
  position: SearchPosition, danger: Candidate, openThree: boolean, guard: () => void,
): IterableIterator<Candidate> {
  const distance = (point: Candidate) => Math.max(Math.abs(point.row - danger.row), Math.abs(point.col - danger.col))
  const nearby = position.nearby().sort((left, right) => distance(left) - distance(right))
  yield* nearby
  if (!openThree) return

  // For a three, a remote reply can interfere with a later threat. Prove all such replies
  // as well. In the four case a remote reply cannot win now or block a current completion.
  const tested = new Set(nearby.map(({ row, col }) => pointKey(row, col)))
  for (const candidate of position.legalCells(guard)) {
    if (!tested.has(pointKey(candidate.row, candidate.col))) yield candidate
  }
}

export function proveThreat(
  position: SearchPosition, attacker: Stone, first: Candidate, rounds: number,
  allowOpenThree: boolean, guard: () => void,
): boolean {
  if (position.winsAt(first, attacker)) return true
  return position.withStone(first, attacker, true, () => {
    const defender = other(attacker)
    const wins = immediateWins(position, attacker, guard)
    const openThree = wins.length === 0
    if (openThree && (!allowOpenThree || rounds <= 1)) return false
    if (immediateWins(position, defender, guard).length > 0) return false
    let hasReply = false
    for (const reply of defensiveCells(position, first, openThree, guard)) {
      guard()
      hasReply = true
      const holds = position.withStone(reply, defender, true, () => {
        for (const { row, col } of wins) {
          const finish = position.candidate(row, col)
          if (finish && position.winsAt(finish, attacker)) return true
        }
        if (rounds <= 1) return false
        const forcing: { point: Candidate; score: number }[] = []
        for (const point of position.nearby()) {
          guard()
          const pattern = analyze(position, point, attacker)
          if (pattern.win) return true
          if (pattern.fours > 0) forcing.push({ point, score: pattern.score })
        }
        forcing.sort((left, right) => right.score - left.score)
        return forcing.slice(0, 6).some(({ point }) => proveThreat(position, attacker, point, rounds - 1, false, guard))
      })
      if (!holds) return false
    }
    return hasReply
  })
}
