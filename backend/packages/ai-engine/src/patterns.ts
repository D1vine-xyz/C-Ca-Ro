import { containsPoint } from '@caro/game-core'
import type { Stone } from '@caro/shared-types'
import type { Candidate, SearchPosition } from './position.js'
import { axes } from './position.js'

export const MATE = 10_000_000
const weights = { openFour: 74_000, four: 13_000, openThree: 2400, two: 85, doubleThreat: 12_000 }
export interface ThreatProfile {
  readonly win: boolean
  readonly fours: number
  readonly openFours: number
  readonly openThrees: number
  readonly twos: number
  readonly score: number
}

function bitCount(bits: number): number {
  let count = 0
  for (let mask = bits; mask !== 0; mask &= mask - 1) count += 1
  return count
}

function* offsets(bits: number): IterableIterator<number> {
  for (let mask = bits; mask !== 0; mask &= mask - 1) {
    yield 31 - Math.clz32(mask & -mask) - 4
  }
}

export function analyze(position: SearchPosition, move: Candidate, stone: Stone): ThreatProfile {
  if (position.winsAt(move, stone)) {
    return { win: true, fours: 0, openFours: 0, openThrees: 0, twos: 0, score: MATE }
  }

  return position.withStone(move, stone, false, () => {
    let fours = 0
    let openFours = 0
    let openThrees = 0
    let twos = 0
    for (const [dr, dc] of axes) {
      let friend = 1 << 4
      let empty = 0
      for (let offset = -4; offset <= 4; offset += 1) {
        if (offset === 0) continue
        const row = move.row + dr * offset
        const col = move.col + dc * offset
        const occupant = position.at(row, col)
        if (occupant === stone) friend |= 1 << (offset + 4)
        else if (occupant === 0 && containsPoint(position.bounds, row, col)) empty |= 1 << (offset + 4)
      }
      if (friend === 1 << 4) continue

      let wins = 0
      const extensions = new Map<number, number>()
      let two = false
      for (let start = 0; start <= 4; start += 1) {
        const window = 31 << start
        if (((friend | empty) & window) !== window) continue
        const gaps = window & empty
        const friendly = bitCount(window & friend)
        if (friendly === 4) {
          wins |= gaps
        } else if (friendly === 3) {
          for (const extension of offsets(gaps)) {
            const finish = gaps ^ (1 << (extension + 4))
            extensions.set(extension, (extensions.get(extension) ?? 0) | finish)
          }
        } else if (friendly === 2) {
          two = true
        }
      }

      const along = (offset: number) => position.candidate(move.row + dr * offset, move.col + dc * offset)
      const legalWin = (offset: number): boolean => {
        const finish = along(offset)
        return finish !== null && position.winsOnAxis(finish, stone, dr, dc)
      }
      let legalWins = 0
      for (const offset of offsets(wins)) {
        if (legalWin(offset)) legalWins += 1
      }

      if (legalWins > 0) {
        fours += 1
        if (legalWins > 1) openFours += 1
      } else {
        if (two) twos += 1
        for (const [extension, completions] of extensions) {
          if (bitCount(completions) < 2) continue
          const candidate = along(extension)
          if (!candidate) continue
          const open = position.withStone(candidate, stone, false, () => {
            let legal = 0
            for (const offset of offsets(completions)) {
              if (legalWin(offset)) legal += 1
              if (legal > 1) return true
            }
            return false
          })
          if (open) {
            openThrees += 1
            break
          }
        }
      }
    }
    const score = openFours * weights.openFour
      + (fours - openFours) * weights.four
      + openThrees * weights.openThree
      + twos * weights.two
      + (fours + openThrees > 1 ? weights.doubleThreat : 0)
    return { win: false, fours, openFours, openThrees, twos, score }
  })
}
