import { boundsAfterPlacement, containsPoint, isWinningRun, zobristStone } from '@caro/game-core'
import type { Bounds, GameState, Point } from '@caro/game-core'
import type { GameConfig, Rules, Stone } from '@caro/shared-types'

export interface Candidate extends Point {
  readonly bounds: Bounds
}
interface Occupied extends Point {
  readonly stone: Stone
}

export const axes = [[0, 1], [1, 0], [1, 1], [1, -1]] as const
export const other = (stone: Stone): Stone => stone === 1 ? 2 : 1
export const pointKey = (row: number, col: number): number => row * 67_108_864 + col
export const samePoint = (left: Point, right: Point): boolean => left.row === right.row && left.col === right.col

export class SearchPosition {
  readonly #placed = new Map<number, Occupied>()
  readonly #keys = new Map<number, readonly [bigint, bigint]>()
  readonly #boardConfig: GameConfig['board']
  readonly rules: Rules
  readonly center: number
  bounds: Bounds
  hash: bigint

  constructor(state: GameState) {
    const { board } = state
    this.bounds = board.bounds
    this.hash = board.hash
    this.rules = state.config.rules
    this.#boardConfig = state.config.board
    this.center = Math.floor((state.config.board.size - 1) / 2)
    for (const { row, col, player: stone } of state.moves) {
      this.#placed.set(pointKey(row, col), { row, col, stone })
    }
  }

  at(row: number, col: number): 0 | Stone {
    return this.#placed.get(pointKey(row, col))?.stone ?? 0
  }

  candidate(row: number, col: number): Candidate | null {
    if (!containsPoint(this.bounds, row, col) || this.at(row, col) !== 0) return null
    const bounds = boundsAfterPlacement(this.bounds, { row, col }, this.#boardConfig)
    return bounds && { row, col, bounds }
  }

  *legalCells(guard: () => void = () => {}): IterableIterator<Candidate> {
    const { minRow, minCol, height, width } = this.bounds
    for (let row = minRow; row < minRow + height; row += 1) {
      for (let col = minCol; col < minCol + width; col += 1) {
        guard()
        const candidate = this.candidate(row, col)
        if (candidate) yield candidate
      }
    }
  }

  nearby(): Candidate[] {
    if (this.#placed.size === 0) {
      const center = this.candidate(this.center, this.center)
      return center ? [center] : []
    }
    const visited = new Set<number>()
    const result: Candidate[] = []
    for (const stone of this.#placed.values()) {
      for (let row = stone.row - 2; row <= stone.row + 2; row += 1) {
        for (let col = stone.col - 2; col <= stone.col + 2; col += 1) {
          const key = pointKey(row, col)
          if (visited.has(key)) continue
          visited.add(key)
          const candidate = this.candidate(row, col)
          if (candidate) result.push(candidate)
        }
      }
    }
    return result
  }

  withStone<T>(point: Candidate, stone: Stone, trackHash: boolean, visit: () => T): T {
    const key = pointKey(point.row, point.col)
    const { bounds, hash } = this
    this.#placed.set(key, { row: point.row, col: point.col, stone })
    this.bounds = point.bounds
    if (trackHash) {
      let values = this.#keys.get(key)
      if (!values) {
        values = [zobristStone(point.row, point.col, 1), zobristStone(point.row, point.col, 2)]
        this.#keys.set(key, values)
      }
      this.hash ^= values[stone - 1]!
    }
    try {
      return visit()
    } finally {
      this.#placed.delete(key)
      this.bounds = bounds
      this.hash = hash
    }
  }

  winsAt(point: Candidate, stone: Stone): boolean {
    return axes.some(([dr, dc]) => this.winsOnAxis(point, stone, dr, dc))
  }

  winsOnAxis({ row, col, bounds }: Candidate, stone: Stone, dr: number, dc: number): boolean {
    let start = -1
    let end = 1
    while (this.at(row + start * dr, col + start * dc) === stone) start -= 1
    while (this.at(row + end * dr, col + end * dc) === stone) end += 1
    const length = end - start - 1
    if (length < 5) return false
    const wall = this.rules.kind === 'caro-vietnamese' && this.rules.edgeBlocks
    const blocked = (offset: number): boolean => {
      const r = row + offset * dr
      const c = col + offset * dc
      return containsPoint(bounds, r, c) ? this.at(r, c) === other(stone) : wall
    }
    return isWinningRun(this.rules, length, blocked(start), blocked(end))
  }

  key(stone: Stone): string {
    const { minRow, minCol, height, width } = this.bounds
    return this.hash.toString(16) + ':' + [stone, minRow, minCol, height, width].join(',')
  }
}
